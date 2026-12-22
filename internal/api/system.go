package api

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"pk95proxbackup/internal/core"
)

// Disk health, updates and the backup of the appliance's own configuration.

// ---- disk health ----

func (s *Server) healthView() map[string]any {
	return map[string]any{"disks": s.C.DiskHealths(), "map": s.C.DiskMapInfo(), "watch": s.C.DiskWatchSettings(), "pools": s.C.ZPools()}
}

// zpoolReplace gathers what the guided replacement of a pool disk needs: the old disk, the
// disks that could take its place (read live) and the commands for the shell.
func (s *Server) zpoolReplace(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	q := r.URL.Query()
	info, err := s.C.ZReplaceInfo(ctx, q.Get("pool"), q.Get("dev"))
	if errors.Is(err, core.ErrNoSuchDev) {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, info)
}

// zpoolWipe clears the disk chosen to take the place of a pool disk (password once more).
func (s *Server) zpoolWipe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Pool   string `json:"pool"`
		Dev    string `json:"dev"`
		Disk   string `json:"disk"`
		Serial string `json:"serial"`
	}
	if !decode(w, r, &req) || !s.takeConfirm(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Minute)
	defer cancel()
	info, err := s.C.WipeForReplace(ctx, req.Pool, req.Dev, req.Disk, req.Serial)
	if errors.Is(err, core.ErrNoSuchDev) {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, info)
}

func (s *Server) listHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.healthView())
}

func (s *Server) checkHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	s.C.CheckDisksNow(ctx)
	writeJSON(w, http.StatusOK, s.healthView())
}

// putHealthWatch chooses which disks the appliance watches (the rest is left to another monitoring).
func (s *Server) putHealthWatch(w http.ResponseWriter, r *http.Request) {
	var req core.DiskWatch
	if !decode(w, r, &req) {
		return
	}
	if err := s.C.SetDiskWatch(req); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, s.healthView())
}

func (s *Server) forgetHealth(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("id")
	for _, h := range s.C.DiskHealths() {
		if h.ID != id {
			continue
		}
		if h.Present {
			writeErr(w, http.StatusConflict, "Die Platte ist angeschlossen – sie würde sofort wieder erscheinen.")
			return
		}
		if err := s.C.ForgetDiskHealth(id); err != nil {
			fail(w, err)
			return
		}
		ok(w)
		return
	}
	writeErr(w, http.StatusNotFound, "Nicht gefunden.")
}

// ---- updates ----

func (s *Server) getUpdate(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.C.Update())
}

func (s *Server) putUpdate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		AutoCheck bool `json:"auto_check"`
	}
	if !decode(w, r, &req) {
		return
	}
	if err := s.C.SetUpdateAutoCheck(req.AutoCheck); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, s.C.Update())
}

func (s *Server) checkUpdate(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	info, err := s.C.CheckUpdate(ctx)
	if err != nil {
		writeErr(w, http.StatusBadGateway, "Nachsehen fehlgeschlagen: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, info)
}

func (s *Server) installUpdate(w http.ResponseWriter, r *http.Request) {
	if err := s.C.InstallUpdate(); err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.C.Update())
}

// ---- configuration backup ----

func (s *Server) getSelfBackup(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.C.SelfBackup())
}

func (s *Server) putSelfBackup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Enabled  bool   `json:"enabled"`
		Password string `json:"password"`
		Repeat   string `json:"repeat"`
	}
	if !decode(w, r, &req) {
		return
	}
	if req.Password != "" {
		if m := core.ValidRecoveryPassword(req.Password); m != "" {
			fieldErrs(w, map[string]string{"password": m})
			return
		}
		if req.Password != req.Repeat {
			fieldErrs(w, map[string]string{"repeat": "Die beiden Eingaben stimmen nicht überein."})
			return
		}
	}
	before := s.C.SelfBackup()
	if err := s.C.SetSelfBackup(req.Enabled, req.Password); err != nil {
		fieldErrs(w, map[string]string{"password": err.Error()})
		return
	}
	if req.Password != "" && before.HasKey {
		s.C.Event("info", "Appliance", "Wiederherstellungs-Passwort geändert", "Ältere Sicherungen der Konfiguration lassen sich weiterhin nur mit dem bisherigen Passwort öffnen.")
	}
	// Switched on (or a new password): write a first backup right away.
	if req.Enabled && (!before.Enabled || req.Password != "") {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
			defer cancel()
			_ = s.C.RunSelfBackup(ctx)
		}()
	}
	writeJSON(w, http.StatusOK, s.C.SelfBackup())
}

// getSelfBackupTargets lists the datastores the backup of the appliance can go to.
func (s *Server) getSelfBackupTargets(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, map[string]any{"choices": s.C.SelfBackupChoices(ctx), "dest": s.C.SelfBackup().Dest})
}

// putSelfBackupTargets stores the chosen datastores (none: automatic) and, when the backup is
// on, writes one right away so the page shows where it landed.
func (s *Server) putSelfBackupTargets(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Dest []string `json:"dest"`
	}
	if !decode(w, r, &req) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	if err := s.C.SetSelfBackupDest(ctx, req.Dest); err != nil {
		fieldErrs(w, map[string]string{"dest": err.Error()})
		return
	}
	if sb := s.C.SelfBackup(); sb.Enabled {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
			defer cancel()
			_ = s.C.RunSelfBackup(ctx)
		}()
	}
	writeJSON(w, http.StatusOK, s.C.SelfBackup())
}

// getLocalPBS tells whether the appliance has its own Backup Server and how a change goes.
func (s *Server) getLocalPBS(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	s.C.LocalPBSStatus(ctx) // fresh log while one runs
	writeJSON(w, http.StatusOK, s.C.LocalPBSState(ctx))
}

func (s *Server) installLocalPBS(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	if _, err := s.C.StartLocalPBSInstall(ctx, currentUser(r).Username); err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.C.LocalPBSState(ctx))
}

// localPBSRemoval lists what still uses the Backup Server of the appliance.
func (s *Server) localPBSRemoval(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	chk, err := s.C.LocalPBSRemovalCheck(ctx)
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, chk)
}

func (s *Server) removeLocalPBS(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Confirm string `json:"confirm"`
	}
	if !decode(w, r, &req) || !s.takeConfirm(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	if _, err := s.C.StartLocalPBSRemoval(ctx, currentUser(r).Username, req.Confirm); err != nil {
		fieldErrs(w, map[string]string{"confirm": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, s.C.LocalPBSState(ctx))
}

func (s *Server) runSelfBackup(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Minute)
	defer cancel()
	if err := s.C.RunSelfBackup(ctx); err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.C.SelfBackup())
}

func (s *Server) downloadSelfBackup(w http.ResponseWriter, r *http.Request) {
	data, man, err := s.C.ExportConfig()
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	name := fmt.Sprintf("pk95proxbackup-%s-%s.pk95cfg", safeName(man.Host), time.Unix(man.Created, 0).Format("2006-01-02-1504"))
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

func safeName(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' {
			b.WriteRune(r)
		}
	}
	if b.Len() == 0 {
		return "appliance"
	}
	return b.String()
}

func (s *Server) foundSelfBackups(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	writeJSON(w, http.StatusOK, map[string]any{"backups": s.C.FindConfigBackups(ctx)})
}

const maxConfigUpload = 300 << 20

// readRestore reads the backup and the recovery password: a file upload (multipart) or a
// backup in a datastore ({server_id, store, time}).
func (s *Server) readRestore(w http.ResponseWriter, r *http.Request) (data []byte, password string, ok bool) {
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		r.Body = http.MaxBytesReader(w, r.Body, maxConfigUpload)
		if err := r.ParseMultipartForm(32 << 20); err != nil {
			writeErr(w, http.StatusBadRequest, "Datei zu groß oder unvollständig übertragen.")
			return nil, "", false
		}
		// r may be a copy made by auth (WithContext): the server removes only the temporary
		// files of the request it handed out, so they are removed here.
		defer func() { _ = r.MultipartForm.RemoveAll() }()
		password = r.FormValue("password")
		f, _, err := r.FormFile("file")
		if err != nil {
			fieldErrs(w, map[string]string{"file": "Bitte die Sicherungsdatei (.pk95cfg) wählen."})
			return nil, "", false
		}
		defer f.Close()
		data, err = io.ReadAll(f)
		if err != nil {
			writeErr(w, http.StatusBadRequest, "Datei nicht lesbar.")
			return nil, "", false
		}
		return data, password, true
	}
	var req struct {
		ServerID string `json:"server_id"`
		Store    string `json:"store"`
		Time     int64  `json:"time"`
		Password string `json:"password"`
	}
	if !decode(w, r, &req) {
		return nil, "", false
	}
	if req.Password == "" {
		fieldErrs(w, map[string]string{"password": "Wiederherstellungs-Passwort angeben."})
		return nil, "", false
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	data, err := s.C.LoadConfigBackup(ctx, req.ServerID, req.Store, req.Time)
	if err != nil {
		fail(w, fmt.Errorf("Sicherung laden: %w", err))
		return nil, "", false
	}
	return data, req.Password, true
}

func (s *Server) restoreSelfBackup(w http.ResponseWriter, r *http.Request) {
	data, password, ok := s.readRestore(w, r)
	if !ok {
		return
	}
	s.doRestore(w, r, data, password)
}

// setupRestore sets up a new appliance from a backup instead of creating an account.
func (s *Server) setupRestore(w http.ResponseWriter, r *http.Request) {
	ip := s.clientIP(r)
	done, allowed := s.attempt(ip)
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return
	}
	bad := false
	defer func() { done(!bad) }()
	if n, _ := s.C.St.UserCount(); n > 0 {
		writeErr(w, http.StatusConflict, "Die Einrichtung ist bereits abgeschlossen. Wiederherstellen unter Einstellungen.")
		return
	}
	data, password, codeOK, ok := s.readSetupRestore(w, r)
	if !ok {
		return
	}
	if !codeOK {
		bad = true
		fieldErrs(w, map[string]string{"code": "Einrichtungscode stimmt nicht. Er steht auf der Konsole der VM."})
		return
	}
	s.doRestore(w, r, data, password)
}

// readSetupRestore reads the upload of setupRestore part by part. The setup code comes before
// the file (as the page sends it) and is checked first: without it, the file is not read, so
// nobody can make the appliance take in 300 MB before the setup code is known.
func (s *Server) readSetupRestore(w http.ResponseWriter, r *http.Request) (data []byte, password string, codeOK, ok bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxConfigUpload)
	mr, err := r.MultipartReader()
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Bitte eine Datei hochladen.")
		return nil, "", false, false
	}
	field := func(p io.Reader) string {
		b, _ := io.ReadAll(io.LimitReader(p, 4<<10))
		return string(b)
	}
	broken := func() (data []byte, password string, codeOK, ok bool) {
		writeErr(w, http.StatusBadRequest, "Datei zu groß oder unvollständig übertragen.")
		return nil, "", false, false
	}
	for {
		p, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return broken()
		}
		switch p.FormName() {
		case "code":
			want := s.setupCode()
			codeOK = want != "" && subtle.ConstantTimeCompare([]byte(strings.ToUpper(strings.TrimSpace(field(p)))), []byte(want)) == 1
			if !codeOK {
				return nil, "", false, true
			}
		case "password":
			password = field(p)
		case "file":
			if !codeOK {
				return nil, "", false, true
			}
			if data, err = io.ReadAll(p); err != nil {
				return broken()
			}
		}
		p.Close()
	}
	if !codeOK {
		return nil, "", false, true
	}
	if data == nil {
		fieldErrs(w, map[string]string{"file": "Bitte die Sicherungsdatei (.pk95cfg) wählen."})
		return nil, "", false, false
	}
	return data, password, true, true
}

func (s *Server) doRestore(w http.ResponseWriter, r *http.Request, data []byte, password string) {
	if password == "" {
		fieldErrs(w, map[string]string{"password": "Wiederherstellungs-Passwort angeben."})
		return
	}
	if s.C.Restart == nil {
		writeErr(w, http.StatusConflict, "Diese Installation kann sich nicht selbst neu starten.")
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 5*time.Minute)
	defer cancel()
	man, err := s.C.RestoreConfig(ctx, data, password)
	if err != nil {
		if strings.Contains(err.Error(), "Passwort") {
			s.failed(s.clientIP(r))
			fieldErrs(w, map[string]string{"password": err.Error()})
			return
		}
		writeErr(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"host": man.Host, "created": man.Created, "version": man.Version, "pbs": man.PBS})
}

// ---- state of the Backup Servers ----

func (s *Server) listServerHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"servers": s.C.ServerHealths()})
}

func (s *Server) checkServerHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Minute)
	defer cancel()
	h, err := s.C.CheckServerHealth(ctx, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, h)
}

func (s *Server) reloadServer(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	h, err := s.C.ReloadServerServices(ctx, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, h)
}

// ---- system updates of the Backup Servers ----

func (s *Server) listSysUpdates(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"servers": s.C.SystemUpdates()})
}

func (s *Server) refreshPackages(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Minute)
	defer cancel()
	h, err := s.C.RefreshPackages(ctx, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, h)
}

func (s *Server) startUpgrade(w http.ResponseWriter, r *http.Request) {
	u, err := s.C.StartUpgrade(r.Context(), r.PathValue("id"), currentUser(r).Username)
	if errors.Is(err, core.ErrNoShell) {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func (s *Server) upgradeStatus(w http.ResponseWriter, r *http.Request) {
	u, err := s.C.UpgradeStatus(r.Context(), r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func (s *Server) rebootServer(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Force bool `json:"force"`
	}
	if !decode(w, r, &req) {
		return
	}
	busy, err := s.C.RebootServer(r.Context(), r.PathValue("id"), currentUser(r).Username, req.Force)
	if errors.Is(err, core.ErrBusy) {
		writeJSON(w, http.StatusConflict, map[string]any{"error": "Es läuft gerade noch etwas.", "busy": busy})
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

// setSelfAutoUpdate stores the plan for installing new versions of the appliance itself.
func (s *Server) setSelfAutoUpdate(w http.ResponseWriter, r *http.Request) {
	var req core.AutoUpdate
	if !decode(w, r, &req) {
		return
	}
	errs, err := s.C.SetSelfAutoUpdate(req)
	if err != nil {
		fail(w, err)
		return
	}
	if fieldErrs(w, errs) {
		return
	}
	ok(w)
}

func (s *Server) setAutoUpdate(w http.ResponseWriter, r *http.Request) {
	var req core.AutoUpdate
	if !decode(w, r, &req) {
		return
	}
	errs, err := s.C.SetAutoUpdate(r.PathValue("id"), req)
	if err != nil {
		fail(w, err)
		return
	}
	if fieldErrs(w, errs) {
		return
	}
	ok(w)
}
