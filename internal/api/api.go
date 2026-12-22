// Package api serves the JSON API and the embedded web UI.
package api

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io/fs"
	"mime"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/passkey"
	"pk95proxbackup/internal/store"
)

const (
	cookieName = "pk95pb_session"
	// sessionTTL bounds every session; the setting (core.SessionPolicy) ends them sooner.
	sessionTTL = 7 * 24 * time.Hour
)

// Server is the HTTP API.
type Server struct {
	C      *core.Core
	Web    fs.FS
	Secure bool // cookies only over HTTPS
	// Proxies are the reverse proxies of PK95_TRUSTED_PROXIES, next to those of the settings.
	Proxies []netip.Prefix
	// Demo is the public demo: everything can be looked at, nothing changed (see demo.go).
	Demo bool

	mux      *http.ServeMux
	patterns []string // all routes of the API, as registered

	limMu    sync.Mutex
	fails    map[string][]time.Time
	granted  map[string]bool           // read access given to PVE storages (see readAccess)
	tickets  map[string]*loginTicket   // password checked, TOTP code still missing
	confirms map[string]*confirmTicket // password given again (to delete backups)
	spent    map[string]time.Time      // passkey challenges already used

	rotMu sync.Mutex // read-modify-write of the rotation sets

	challenges *passkey.Challenger
}

// New builds the handler.
func New(c *core.Core, web fs.FS, secure bool) *Server {
	s := &Server{C: c, Web: web, Secure: secure, mux: http.NewServeMux(), fails: map[string][]time.Time{}, granted: map[string]bool{}, tickets: map[string]*loginTicket{}, confirms: map[string]*confirmTicket{},
		spent: map[string]time.Time{}, challenges: passkey.NewChallenger()}
	s.routes()
	c.EnsureStorage = s.ensurePVEStorage
	c.MonthlyHTML = func(rep core.MonthlyReport) []byte { return s.renderMonthly(rep, false) }
	c.MonthlyPDF = s.renderMonthlyPDF
	c.ReportHTML = func(run core.RestoreTestRun, images func(string) (string, []byte)) []byte {
		b, _ := s.renderReport(run, images, false)
		return b
	}
	return s
}

type ctxKey struct{}

// noteProxy remembers a reverse proxy in front of the appliance. Only administrators' requests
// count: the noted address can become the link base in invitation mails and notifications,
// so a visitor or a lower role must not be able to choose it.
func (s *Server) noteProxy(r *http.Request, role string) {
	if s.Demo || role != "admin" { // one visitor must not change what the next one sees
		return
	}
	if r.Header.Get("X-Forwarded-For") == "" {
		return
	}
	host := r.Header.Get("X-Forwarded-Host")
	if host == "" {
		host = r.Host
	}
	s.C.NoteProxy(remoteIP(r), strings.ToLower(r.Header.Get("X-Forwarded-Proto")), host)
}

// ServeHTTP implements http.Handler.
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Referrer-Policy", "same-origin")
	if !strings.HasPrefix(r.URL.Path, "/api/") {
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
	}
	if s.Demo && !s.demoAllows(r) {
		writeErr(w, http.StatusForbidden, errDemo.Error())
		return
	}
	s.mux.ServeHTTP(w, r)
}

func (s *Server) routes() {
	m := s.mux
	pub := func(pattern string, h http.HandlerFunc) {
		s.patterns = append(s.patterns, pattern)
		if strings.HasPrefix(pattern, "POST ") {
			h = ownPage(h)
		}
		m.HandleFunc(pattern, h)
	}
	pub("GET /api/session", s.getSession)
	pub("POST /api/login", s.login)
	pub("POST /api/login/totp", s.loginTOTP)
	pub("POST /api/login/passkey/start", s.startPasskeyLogin)
	pub("POST /api/login/passkey", s.loginPasskey)
	pub("POST /api/invite/check", s.checkInvite)
	pub("POST /api/invite/accept", s.acceptInvite)
	pub("POST /api/logout", s.logout)
	pub("POST /api/setup", s.setup)
	pub("POST /api/setup/restore", s.setupRestore)
	// monitoring: an API token or a session (checked in the handler)
	pub("GET /api/status", s.getStatus)

	a := func(pattern string, h http.HandlerFunc) {
		s.patterns = append(s.patterns, pattern)
		m.Handle(pattern, s.auth(pattern, h))
	}

	// Accounts and audit log
	a("GET /api/users", s.listUsers)
	a("POST /api/users", s.createUser)
	a("PUT /api/users/{id}", s.updateUser)
	a("DELETE /api/users/{id}", s.deleteUser)
	a("POST /api/users/{id}/password", s.setUserPassword)
	a("POST /api/users/{id}/invite", s.inviteUser)
	a("POST /api/users/{id}/totp-reset", s.resetUserTOTP)
	a("DELETE /api/users/{id}/passkeys", s.resetUserPasskeys)
	a("GET /api/audit", s.listAudit)
	a("GET /api/apitokens", s.listAPITokens)
	a("POST /api/apitokens", s.createAPIToken)
	a("DELETE /api/apitokens/{id}", s.deleteAPIToken)

	a("GET /api/overview", s.overview)
	a("GET /api/overview/jobs", s.overviewJobs)
	a("GET /api/overview/next", s.overviewNext)
	a("GET /api/zeitplan", s.timeline)
	a("GET /api/zeitplan/preview", s.timelinePreview)
	a("GET /api/zeitplan/vorschlag", s.timelineSuggest)
	a("PUT /api/zeitplan/arbeitszeit", s.setWorkHours)
	a("PUT /api/zeitplan", s.setTimeline)
	a("GET /api/proof", s.proofDocument)
	a("GET /api/tasks", s.taskList)
	a("GET /api/events", s.events)
	a("GET /api/running", s.running)
	a("GET /api/system", s.system)
	a("GET /api/settings", s.getSettings)
	a("PUT /api/settings", s.putSettings)
	a("POST /api/settings/test", s.testNotify)
	a("DELETE /api/settings/notify-failures/{channel}", s.clearNotifyFailure)
	a("PUT /api/settings/channels", s.putChannels)
	a("POST /api/settings/telegram/chats", s.telegramChats)
	a("GET /api/settings/preview", s.previewMail)
	a("PUT /api/settings/access", s.putAccess)
	a("PUT /api/settings/sessions", s.putSessions)
	a("POST /api/account/password", s.changePassword)
	a("GET /api/account/totp", s.getTOTP)
	a("POST /api/account/totp/setup", s.setupTOTP)
	a("POST /api/account/totp/enable", s.enableTOTP)
	a("POST /api/account/totp/disable", s.disableTOTP)
	a("POST /api/account/totp/recovery", s.newRecoveryCodes)
	a("GET /api/account/passkeys", s.listPasskeys)
	a("POST /api/account/passkeys/start", s.startPasskey)
	a("POST /api/account/passkeys", s.addPasskey)
	a("DELETE /api/account/passkeys/{id}", s.deletePasskey)
	a("GET /api/health", s.listHealth)
	a("POST /api/health/check", s.checkHealth)
	a("DELETE /api/health", s.forgetHealth)
	a("PUT /api/health/watch", s.putHealthWatch)
	a("GET /api/health/replace", s.zpoolReplace)
	a("POST /api/health/replace/wipe", s.zpoolWipe)
	a("GET /api/update", s.getUpdate)
	a("PUT /api/update", s.putUpdate)
	a("POST /api/update/check", s.checkUpdate)
	a("POST /api/update/install", s.installUpdate)
	a("PUT /api/update/auto", s.setSelfAutoUpdate)
	a("GET /api/handbook", s.getHandbook)
	a("PUT /api/handbook", s.putHandbook)
	a("POST /api/handbook/printed", s.handbookPrinted)
	a("GET /api/handbook/document", s.handbookDocument)
	a("GET /api/network", s.getNetwork)
	a("POST /api/network/check", s.checkNetwork)
	a("GET /api/hostbackup", s.getHostBackups)
	a("PUT /api/hostbackup/{cluster}", s.putHostBackup)
	a("POST /api/hostbackup/{cluster}/run", s.runHostBackup)
	a("POST /api/hostbackup/{cluster}/check", s.checkHostBackup)
	a("GET /api/linuxservers", s.getLinuxServers)
	a("POST /api/linuxservers", s.postLinuxServer)
	a("GET /api/linuxservers/preset/{pbs}", s.linuxPreset)
	a("PUT /api/linuxservers/{id}", s.putLinuxServer)
	a("DELETE /api/linuxservers/{id}", s.deleteLinuxServer)
	a("POST /api/linuxservers/{id}/check", s.checkLinuxServer)
	a("POST /api/linuxservers/{id}/install", s.installLinuxClient)
	a("POST /api/linuxservers/{id}/run", s.runLinuxServer)
	a("GET /api/selfbackup", s.getSelfBackup)
	a("PUT /api/selfbackup", s.putSelfBackup)
	a("POST /api/selfbackup/run", s.runSelfBackup)
	a("GET /api/selfbackup/targets", s.getSelfBackupTargets)
	a("GET /api/localpbs", s.getLocalPBS)
	a("POST /api/localpbs/install", s.installLocalPBS)
	a("GET /api/localpbs/removal", s.localPBSRemoval)
	a("POST /api/localpbs/remove", s.removeLocalPBS)
	a("PUT /api/selfbackup/targets", s.putSelfBackupTargets)
	a("GET /api/selfbackup/download", s.downloadSelfBackup)
	a("GET /api/selfbackup/found", s.foundSelfBackups)
	a("POST /api/selfbackup/restore", s.restoreSelfBackup)

	// Backup Servers
	a("POST /api/probe", s.probe)
	a("GET /api/pbs", s.listPBS)
	a("POST /api/pbs", s.savePBS)
	a("PUT /api/pbs/{id}", s.savePBS)
	a("DELETE /api/pbs/{id}", s.deletePBS)
	a("POST /api/pbs/{id}/test-ssh", s.testSSH)
	a("POST /api/pbs/{id}/ssh", s.enableSSH)
	a("GET /api/serverhealth", s.listServerHealth)
	a("GET /api/report/monthly", s.monthlyReport)
	a("GET /api/report/monthly.pdf", s.monthlyPDF)
	a("GET /api/report/monthly/logo", s.getLogo)
	a("PUT /api/report/monthly/logo", s.putLogo)
	a("DELETE /api/report/monthly/logo", s.deleteLogo)
	a("POST /api/report/monthly/send", s.sendMonthly)
	a("POST /api/report/monthly/test", s.testMonthly)
	a("GET /api/report/monthly/settings", s.getMonthly)
	a("PUT /api/report/monthly/settings", s.putMonthly)
	a("POST /api/pbs/{id}/health", s.checkServerHealth)
	a("POST /api/pbs/{id}/reload", s.reloadServer)
	a("GET /api/sysupdates", s.listSysUpdates)
	a("POST /api/pbs/{id}/packages", s.refreshPackages)
	a("POST /api/pbs/{id}/upgrade", s.startUpgrade)
	a("GET /api/pbs/{id}/upgrade", s.upgradeStatus)
	a("POST /api/pbs/{id}/reboot", s.rebootServer)
	a("PUT /api/pbs/{id}/autoupdate", s.setAutoUpdate)
	a("GET /api/anomalies", s.listAnomalies)
	a("POST /api/anomalies/{id}/ack", s.ackAnomaly)
	a("GET /api/anomalies/rules", s.getAnomalyRules)
	a("PUT /api/anomalies/rules", s.putAnomalyRules)
	a("PUT /api/anomalies/rules/{type}/{vmid}", s.putGuestAnomalyRule)
	a("GET /api/pbs/{id}/datastores", s.listDatastores)
	a("POST /api/pbs/{id}/datastores", s.createDatastore)
	a("PUT /api/pbs/{id}/datastores/{store}", s.updateDatastore)
	a("DELETE /api/pbs/{id}/datastores/{store}", s.deleteDatastore)
	a("GET /api/pbs/{id}/datastores/{store}/space", s.getSpace)
	a("POST /api/pbs/{id}/datastores/{store}/space", s.startSpace)
	a("GET /api/pbs/{id}/datastores/{store}/grow", s.planGrow)
	a("POST /api/pbs/{id}/datastores/{store}/grow", s.growDatastore)
	a("POST /api/pbs/{id}/datastores/{store}/{action}", s.datastoreAction)
	a("GET /api/pbs/{id}/datastores/{store}/snapshots", s.snapshots)
	a("DELETE /api/pbs/{id}/datastores/{store}/snapshots", s.deleteSnapshot)
	a("POST /api/pbs/{id}/datastores/{store}/prune-preview", s.prunePreview)
	a("PUT /api/pbs/{id}/datastores/{store}/protected", s.protectSnapshot)
	a("GET /api/pbs/{id}/datastores/{store}/namespaces", s.listNamespaces)
	a("POST /api/pbs/{id}/datastores/{store}/namespaces", s.createNamespace)
	a("DELETE /api/pbs/{id}/datastores/{store}/namespaces", s.deleteNamespace)
	a("GET /api/protect", s.getProtect)
	a("PUT /api/protect", s.putProtect)
	a("POST /api/protect/run", s.runProtect)
	a("PUT /api/protect/storages/{cluster}/{storage}", s.putStorageGuard)
	a("GET /api/pbs/{id}/disks", s.disks)
	a("POST /api/pbs/{id}/disks/prepare", s.prepareDisk)
	a("GET /api/pbs/{id}/s3", s.listS3)
	a("POST /api/pbs/{id}/s3", s.createS3)
	a("DELETE /api/pbs/{id}/s3/{ep}", s.deleteS3)
	a("POST /api/pbs/{id}/s3/{ep}/check", s.checkS3)
	a("PUT /api/pbs/{id}/s3/{ep}/limit", s.limitS3)
	a("GET /api/pbs/{id}/traffic", s.listTraffic)
	a("POST /api/pbs/{id}/traffic", s.saveTraffic)
	a("PUT /api/pbs/{id}/traffic/{name}", s.saveTraffic)
	a("DELETE /api/pbs/{id}/traffic/{name}", s.deleteTraffic)
	a("GET /api/pbs/{id}/sync", s.listSync)
	a("POST /api/pbs/{id}/sync", s.saveSync)
	a("POST /api/pbs/{id}/sync/check", s.checkSyncSource)
	a("PUT /api/pbs/{id}/sync/{job}", s.saveSync)
	a("DELETE /api/pbs/{id}/sync/{job}", s.deleteSync)
	a("POST /api/pbs/{id}/sync/{job}/run", s.runSync)
	a("GET /api/tasks/log", s.taskLog)

	// Proxmox VE
	a("GET /api/pve", s.listPVE)
	a("POST /api/pve", s.savePVE)
	a("PUT /api/pve/{id}", s.savePVE)
	a("DELETE /api/pve/{id}", s.deletePVE)
	a("GET /api/pve/{id}/storages", s.pveStorages)
	a("POST /api/pve/{id}/storages", s.addPVEStorage)
	a("DELETE /api/pve/{id}/storages/{storage}", s.deletePVEStorage)
	a("PUT /api/pve/{id}/storages/{storage}/key", s.setStorageKey)
	a("GET /api/enckeys", s.listEncKeys)
	a("POST /api/enckeys", s.addEncKey)
	a("GET /api/enckeys/{key}", s.getEncKey)
	a("PUT /api/enckeys/{key}", s.putEncKey)
	a("GET /api/enckeys/{key}/paper", s.paperEncKey)
	a("POST /api/enckeys/{key}/delete", s.deleteEncKey)
	a("GET /api/pve/{id}/nodes/{node}/storages", s.nodeStorages)
	a("GET /api/pve/{id}/nodes/{node}/bridges", s.nodeBridges)
	a("GET /api/pve/{id}/jobs", s.listJobs)
	a("GET /api/pve/{id}/mail", s.getPVEMail)
	a("PUT /api/pve/{id}/mail", s.putPVEMail)
	a("POST /api/pve/{id}/jobs", s.saveJob)
	a("PUT /api/pve/{id}/jobs/{job}", s.saveJob)
	a("DELETE /api/pve/{id}/jobs/{job}", s.deleteJob)
	a("POST /api/pve/{id}/jobs/{job}/run", s.runJob)
	a("GET /api/guests", s.guests)
	a("GET /api/rto", s.getRTO)
	a("PUT /api/rto", s.putRTO)
	a("PUT /api/rto/guests/{cluster}/{vmid}", s.putRTOGuest)
	a("PUT /api/guests/nobackup/{cluster}/{vmid}", s.putNoBackup)
	a("POST /api/guests/backup", s.backupGuest)
	a("GET /api/guests/snapshots", s.guestSnapshots)
	a("GET /api/guests/backups", s.guestBackups)
	a("POST /api/account/confirm", s.confirmPassword)
	a("DELETE /api/guests/backups", s.deleteGuestBackups)
	a("POST /api/restore", s.restore)
	a("GET /api/restore/files", s.restoreFiles)
	a("POST /api/restore/disk", s.restoreDisk)
	a("GET /api/restore/disk/{id}", s.restoreDiskJob)
	a("GET /api/restoretests", s.listRestoreTests)
	a("POST /api/restoretests", s.saveRestoreTest)
	a("POST /api/restoretests/cancel", s.cancelRestoreTest)
	a("POST /api/restoretests/schedule", s.previewSchedule)
	a("GET /api/restoretests/screenshot", s.restoreTestScreenshot)
	a("GET /api/restoretests/report", s.restoreTestReport)
	a("PUT /api/restoretests/{id}", s.saveRestoreTest)
	a("DELETE /api/restoretests/{id}", s.deleteRestoreTest)
	a("POST /api/restoretests/{id}/run", s.runRestoreTest)
	a("POST /api/restoretests/{id}/kept/delete", s.deleteKept)
	a("GET /api/restore/sources", s.restoreSources)
	a("GET /api/disaster", s.listDisaster)
	a("GET /api/disaster/guests", s.disasterGuests)
	a("POST /api/disaster", s.startDisaster)
	a("POST /api/disaster/cancel", s.cancelDisaster)
	a("GET /api/restore/source", s.restoreSourceGuests)
	a("GET /api/restore/download", s.restoreDownload)
	a("GET /api/restore/writeback", s.writebackInfo)
	a("POST /api/restore/writeback", s.writeback)
	a("GET /api/restore/writeback/{id}", s.writebackJob)

	// Shares
	a("GET /api/shares", s.listShares)
	a("POST /api/shares", s.saveShare)
	a("PUT /api/shares/{id}", s.saveShare)
	a("DELETE /api/shares/{id}", s.deleteShare)
	a("POST /api/shares/test", s.testShare)
	a("POST /api/shares/{id}/{action}", s.shareAction)

	// Rotation
	a("GET /api/maintenance", s.getMaintenance)
	a("GET /api/maintenance/plans", s.listMaintPlans)
	a("POST /api/maintenance/plans", s.saveMaintPlan)
	a("DELETE /api/maintenance/plans/{id}", s.deleteMaintPlan)
	a("POST /api/maintenance", s.startMaintenance)
	a("DELETE /api/maintenance", s.endMaintenance)
	a("GET /api/rotations", s.listRotations)
	a("GET /api/rotations/{id}/space", s.rotationSpace)
	a("POST /api/rotations/space", s.rotationSpacePreview)
	a("POST /api/rotations", s.saveRotation)
	a("PUT /api/rotations/{id}", s.saveRotation)
	a("DELETE /api/rotations/{id}", s.deleteRotation)
	a("PUT /api/rotations/{id}/plan", s.saveRotationPlan)
	a("POST /api/rotations/{id}/disks", s.addRotationDisk)
	a("DELETE /api/rotations/{id}/disks/{key}", s.removeRotationDisk)
	a("POST /api/rotations/{id}/disks/{key}/{action}", s.rotationDiskAction)
	a("GET /api/archives", s.listArchives)
	a("POST /api/archives", s.createArchive)
	a("PUT /api/archives/{id}", s.updateArchive)
	a("DELETE /api/archives/{id}", s.deleteArchive)
	a("POST /api/archives/{id}/check", s.checkArchive)
	a("POST /api/archives/{id}/eject", s.ejectArchive)
	a("POST /api/archives/import", s.importArchive)
	a("GET /api/pbs/{id}/foreign", s.foreignPartitions)
	a("GET /api/pbs/{id}/foreign/scan", s.scanForeign)
	a("GET /api/passthrough", s.passthroughInfo)
	a("POST /api/passthrough", s.passthrough)

	m.Handle("/", s.static())
}

// ---- helpers ----

// ownPage guards the public POST routes (sign-in, sign-out, invitation, setup), which have no
// session to check: the request must carry X-PK95 or a JSON body. A form of another site can
// send neither without a CORS preflight, so it cannot sign a browser in or out.
func ownPage(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-PK95") != "1" && !jsonBody(r) {
			writeErr(w, http.StatusForbidden, "Anfrage abgelehnt.")
			return
		}
		h(w, r)
	}
}

func jsonBody(r *http.Request) bool {
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	return err == nil && mt == "application/json"
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]any{"error": msg})
}

func fieldErrs(w http.ResponseWriter, errs map[string]string) bool {
	if len(errs) == 0 {
		return false
	}
	writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "Bitte die markierten Felder prüfen.", "fields": errs})
	return true
}

func fail(w http.ResponseWriter, err error) {
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusNotFound, "Nicht gefunden.")
		return
	}
	if errors.Is(err, errDemo) {
		writeErr(w, http.StatusForbidden, errDemo.Error())
		return
	}
	writeErr(w, http.StatusBadGateway, err.Error())
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeErr(w, http.StatusBadRequest, "Ungültige Anfrage: "+err.Error())
		return false
	}
	return true
}

func ok(w http.ResponseWriter) { writeJSON(w, http.StatusOK, map[string]any{"ok": true}) }

func randomToken(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// ---- auth ----

func currentUser(r *http.Request) store.User {
	u, _ := r.Context().Value(ctxKey{}).(store.User)
	return u
}

// SetupCodePath is the file holding the one-time setup code.
func SetupCodePath(dataDir string) string { return filepath.Join(dataDir, "setup-code") }

func (s *Server) setupCode() string {
	b, err := os.ReadFile(SetupCodePath(s.C.DataDir))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}

func (s *Server) getSession(w http.ResponseWriter, r *http.Request) {
	n, _ := s.C.St.UserCount()
	has, _ := s.C.St.HasPasskeys("")
	resp := map[string]any{"setup": n == 0, "version": s.C.Version, "passkeys": has}
	if s.Demo {
		resp["demo"] = map[string]string{"username": DemoUser, "password": DemoPassword} // shown on the login page
	}
	if c, err := r.Cookie(cookieName); err == nil {
		// Check first, renew afterwards: touching first would bring back a session that ended
		// for inactivity (the first request after a night carries X-PK95-Active).
		lim := s.C.SessionLimits()
		ss, err := s.C.St.Session(c.Value, lim)
		if err == nil && userActive(r) {
			_ = s.C.St.TouchSession(c.Value, lim)
			ss, err = s.C.St.Session(c.Value, lim)
		}
		if err == nil {
			u := ss.User
			resp["user"], resp["role"], resp["totp_required"] = u.Username, u.Role, s.mustSetUpTOTP(u)
			resp["session"] = map[string]any{"left": ss.Left, "idle_left": ss.IdleLeft, "max": ss.Max, "idle_minutes": s.C.Sessions().IdleMinutes}
		}
	}
	writeJSON(w, http.StatusOK, resp)
}

// userActive reports a request the person caused (a change, or a read while they were using
// the page), as opposed to the page polling in the background. Only these keep a session
// from ending for inactivity.
func userActive(r *http.Request) bool {
	return r.Method != http.MethodGet || r.Header.Get("X-PK95-Active") == "1"
}

// attempt reserves one try of ip before a credential is checked, so requests running at the
// same time count against the limit as well. done(true) gives the try back (success or no
// check made); done(false) keeps it as failure. allowed is false when the limit is reached.
func (s *Server) attempt(ip string) (done func(ok bool), allowed bool) {
	ip = s.limitKey(ip)
	s.limMu.Lock()
	defer s.limMu.Unlock()
	var keep []time.Time
	for _, t := range s.fails[ip] {
		if time.Since(t) < 15*time.Minute {
			keep = append(keep, t)
		}
	}
	if len(keep) >= 10 {
		s.fails[ip] = keep
		return func(bool) {}, false
	}
	mark := time.Now()
	s.fails[ip] = append(keep, mark)
	var once sync.Once
	return func(ok bool) {
		once.Do(func() {
			if !ok {
				return
			}
			s.limMu.Lock()
			defer s.limMu.Unlock()
			list := s.fails[ip]
			for i, t := range list {
				if t.Equal(mark) {
					s.fails[ip] = append(list[:i:i], list[i+1:]...)
					break
				}
			}
		})
	}, true
}

func (s *Server) failed(ip string) {
	ip = s.limitKey(ip)
	s.limMu.Lock()
	s.fails[ip] = append(s.fails[ip], time.Now())
	s.limMu.Unlock()
}

func (s *Server) startSession(w http.ResponseWriter, r *http.Request, userID int64) error {
	tok := randomToken(32)
	if err := s.C.St.CreateSession(tok, userID, sessionTTL); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: tok, Path: "/", HttpOnly: true, Secure: s.overHTTPS(r),
		SameSite: http.SameSiteStrictMode, MaxAge: int(sessionTTL.Seconds())})
	return nil
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	ip := s.clientIP(r)
	done, allowed := s.attempt(ip)
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return
	}
	bad := false
	defer func() { done(!bad) }()
	var req struct{ Username, Password string }
	if !decode(w, r, &req) {
		return
	}
	u, err := s.C.St.UserByName(strings.TrimSpace(req.Username))
	hash := u.Hash
	if err != nil {
		hash = dummyHash() // an unknown name takes as long as a wrong password
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil || err != nil {
		bad = true
		s.addAudit(store.AuditEntry{TS: time.Now().Unix(), User: strings.TrimSpace(req.Username), IP: ip, Action: "Anmeldung fehlgeschlagen", Status: http.StatusUnauthorized})
		time.Sleep(400 * time.Millisecond)
		writeErr(w, http.StatusUnauthorized, "Benutzername oder Passwort falsch.")
		return
	}
	st, err := readTOTP(s.C.St, u.ID)
	if err != nil { // unreadable second factor: refuse, never sign in with the password alone
		fail(w, err)
		return
	}
	if st.Enabled {
		writeJSON(w, http.StatusOK, map[string]any{"totp": true, "ticket": s.newTicket(u.ID)})
		return
	}
	if err := s.startSession(w, r, u.ID); err != nil {
		fail(w, err)
		return
	}
	s.loggedIn(r, u, "Anmeldung")
	writeJSON(w, http.StatusOK, map[string]any{"user": u.Username, "role": u.Role, "totp_required": s.mustSetUpTOTP(u)})
}

// dummyHash is a bcrypt hash of a random password, compared when the user name is unknown.
var dummyHash = sync.OnceValue(func() string {
	h, _ := bcrypt.GenerateFromPassword([]byte(randomToken(16)), 12)
	return string(h)
})

// loggedIn notes a sign-in.
func (s *Server) loggedIn(r *http.Request, u store.User, how string) {
	if s.Demo {
		return
	}
	_ = s.C.St.NoteLogin(u.ID)
	s.addAudit(store.AuditEntry{TS: time.Now().Unix(), User: u.Username, IP: s.clientIP(r), Action: how, Status: http.StatusOK})
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		if u, err := s.C.St.SessionUser(c.Value, s.C.SessionLimits()); err == nil {
			s.addAudit(store.AuditEntry{TS: time.Now().Unix(), User: u.Username, IP: s.clientIP(r), Action: "Abmeldung", Status: http.StatusOK})
		}
		_ = s.C.St.DeleteSession(c.Value)
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, Secure: s.overHTTPS(r), SameSite: http.SameSiteStrictMode})
	ok(w)
}

func validPassword(pw string) string {
	if len([]rune(pw)) < 10 {
		return "Mindestens 10 Zeichen."
	}
	if len(pw) > 72 { // the limit of bcrypt, in bytes
		return "Höchstens 72 Zeichen (Umlaute zählen doppelt)."
	}
	return ""
}

func (s *Server) setup(w http.ResponseWriter, r *http.Request) {
	ip := s.clientIP(r)
	done, allowed := s.attempt(ip)
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return
	}
	bad := false
	defer func() { done(!bad) }()
	n, _ := s.C.St.UserCount()
	if n > 0 {
		writeErr(w, http.StatusConflict, "Die Einrichtung ist bereits abgeschlossen.")
		return
	}
	var req struct{ Code, Username, Password string }
	if !decode(w, r, &req) {
		return
	}
	code := s.setupCode()
	if code == "" || subtle.ConstantTimeCompare([]byte(strings.ToUpper(strings.TrimSpace(req.Code))), []byte(code)) != 1 {
		bad = true
		fieldErrs(w, map[string]string{"code": "Einrichtungscode stimmt nicht. Er steht auf der Konsole der VM."})
		return
	}
	errs := map[string]string{}
	req.Username = strings.TrimSpace(req.Username)
	if len(req.Username) < 3 || strings.ContainsAny(req.Username, " \t") {
		errs["username"] = "Mindestens 3 Zeichen, ohne Leerzeichen."
	}
	if m := validPassword(req.Password); m != "" {
		errs["password"] = m
	}
	if fieldErrs(w, errs) {
		return
	}
	hash, _ := bcrypt.GenerateFromPassword([]byte(req.Password), 12)
	id, err := s.C.St.CreateUser(req.Username, string(hash))
	if err != nil {
		fail(w, err)
		return
	}
	_ = os.Remove(SetupCodePath(s.C.DataDir))
	_ = s.startSession(w, r, id)
	s.C.Event("info", "Appliance", "Einrichtung abgeschlossen", "Konto „"+req.Username+"“ angelegt.")
	writeJSON(w, http.StatusOK, map[string]any{"user": req.Username})
}

func (s *Server) changePassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Current string `json:"current"`
		New     string `json:"new"`
	}
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	if !s.checkPassword(w, r, u, req.Current, "current") {
		return
	}
	if m := validPassword(req.New); m != "" {
		fieldErrs(w, map[string]string{"new": m})
		return
	}
	hash, _ := bcrypt.GenerateFromPassword([]byte(req.New), 12)
	c, _ := r.Cookie(cookieName)
	if err := s.C.St.SetPassword(u.ID, string(hash), c.Value); err != nil {
		fail(w, err)
		return
	}
	s.dropTickets(u.ID)
	ok(w)
}

// ---- static ----

func (s *Server) static() http.Handler {
	files := http.FileServerFS(s.Web)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			writeErr(w, http.StatusNotFound, "Unbekannter Pfad.")
			return
		}
		p := strings.TrimPrefix(r.URL.Path, "/")
		if p == "" || !strings.Contains(p, ".") {
			// SPA: every page path serves index.html
			r2 := r.Clone(r.Context())
			r2.URL.Path = "/"
			w.Header().Set("Cache-Control", "no-cache")
			files.ServeHTTP(w, r2)
			return
		}
		if strings.HasPrefix(p, "fonts/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
}
