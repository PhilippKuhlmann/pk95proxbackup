package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/shares"
	"pk95proxbackup/internal/store"
)

var (
	authIDRe = regexp.MustCompile(`^[^\s@!]+@[A-Za-z0-9._-]+![A-Za-z0-9._-]+$`)
	storeRe  = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{2,31}$`)
	hostRe   = regexp.MustCompile(`^[A-Za-z0-9.\-:\[\]]+$`)
	pathRe   = regexp.MustCompile(`^/[A-Za-z0-9._/\-]+$`)
	schedRe  = regexp.MustCompile(`^[A-Za-z0-9 :*,./\-]*$`)
	// windowEndRe is a time of day like 06:30.
	windowEndRe = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
)

func (s *Server) probe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Host string `json:"host"`
		Port int    `json:"port"`
	}
	if !decode(w, r, &req) {
		return
	}
	req.Host = strings.TrimSpace(req.Host)
	if !hostRe.MatchString(req.Host) {
		fieldErrs(w, map[string]string{"host": "Adresse oder Hostname angeben."})
		return
	}
	fp, err := prox.FetchFingerprint(r.Context(), strings.Trim(req.Host, "[]"), req.Port)
	if err != nil {
		fieldErrs(w, map[string]string{"host": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"fingerprint": fp})
}

func (s *Server) listPBS(w http.ResponseWriter, r *http.Request) {
	list, err := s.C.Servers()
	if err != nil {
		fail(w, err)
		return
	}
	for i := range list {
		list[i].Secret = ""
	}
	writeJSON(w, http.StatusOK, map[string]any{"servers": list, "ssh_key": hostexec.PublicKey(s.C.Signer), "local_pbs": s.C.HasPBS()})
}

func (s *Server) savePBS(w http.ResponseWriter, r *http.Request) {
	var req core.PBSServer
	if !decode(w, r, &req) {
		return
	}
	id := r.PathValue("id")
	var cur core.PBSServer
	if id != "" {
		var err error
		if cur, err = s.C.Server(id); err != nil {
			fail(w, err)
			return
		}
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Host = strings.TrimSpace(req.Host)
	req.AuthID = strings.TrimSpace(req.AuthID)
	req.PublicHost = strings.TrimSpace(req.PublicHost)
	errs := map[string]string{}
	if req.Name == "" {
		errs["name"] = "Bitte einen Namen angeben."
	}
	if req.PublicHost != "" && !hostRe.MatchString(req.PublicHost) {
		errs["public_host"] = "Ungültige Adresse."
	}
	if cur.Local {
		// Only name and public address of the built-in server can change.
		if fieldErrs(w, errs) {
			return
		}
		cur.Name, cur.PublicHost = req.Name, req.PublicHost
		if err := s.C.St.Put(core.KindPBS, cur.ID, cur); err != nil {
			fail(w, err)
			return
		}
		s.C.RequestRefresh()
		ok(w)
		return
	}
	if !hostRe.MatchString(req.Host) {
		errs["host"] = "Adresse oder Hostname angeben."
	}
	if req.Port == 0 {
		req.Port = 8007
	}
	if !authIDRe.MatchString(req.AuthID) {
		errs["auth_id"] = "Form: benutzer@realm!tokenname, z. B. root@pam!pk95"
	}
	// The stored secret is sent only to the address it was entered for.
	if req.Secret == "" && sameEndpoint(req.Host, req.Port, cur.Host, cur.Port) {
		req.Secret = cur.Secret
	}
	if req.Secret == "" {
		errs["secret"] = "Secret des API-Tokens angeben."
		if cur.Secret != "" {
			errs["secret"] = secretAgain
		}
	}
	if prox.NormalizeFingerprint(req.Fingerprint) == "" {
		errs["fingerprint"] = "Fingerabdruck abrufen oder eintragen."
	}
	if req.SSHEnabled && req.SSHHost != "" && !hostRe.MatchString(req.SSHHost) {
		errs["ssh_host"] = "Ungültige Adresse."
	}
	if fieldErrs(w, errs) {
		return
	}
	req.Fingerprint = prox.FormatFingerprint(req.Fingerprint)
	if req.SSHHost != cur.SSHHost || req.Host != cur.Host {
		req.SSHHostKey = ""
	} else {
		req.SSHHostKey = cur.SSHHostKey
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	if _, err := s.C.PBSClient(req).Version(ctx); err != nil {
		fieldErrs(w, map[string]string{"secret": "Verbindung fehlgeschlagen: " + err.Error()})
		return
	}
	if _, err := s.C.PBSClient(req).Datastores(ctx); err != nil {
		fieldErrs(w, map[string]string{"auth_id": "Der Token darf die Datastores nicht lesen: " + err.Error() + ". Dem Token die Rolle Admin auf / geben."})
		return
	}
	if id == "" {
		req.ID = core.NewID(4)
	} else {
		req.ID = id
	}
	req.Local = false
	if err := s.C.St.Put(core.KindPBS, req.ID, req); err != nil {
		fail(w, err)
		return
	}
	if id == "" {
		s.C.Event("info", req.Name, "Backup-Server eingebunden", req.Host)
	}
	s.C.RequestRefresh()
	writeJSON(w, http.StatusOK, map[string]any{"id": req.ID})
}

func (s *Server) deletePBS(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	sh, _ := s.C.Shares()
	for _, x := range sh {
		if x.ServerID == id {
			writeErr(w, http.StatusConflict, "Zuerst die Freigabe „"+x.Name+"“ dieses Servers entfernen.")
			return
		}
	}
	rots, _ := s.C.Rotations()
	for _, x := range rots {
		if x.ServerID == id || x.SourceServer == id {
			writeErr(w, http.StatusConflict, "Zuerst den Wechselplatten-Satz „"+x.Name+"“ entfernen.")
			return
		}
	}
	srv, err := s.C.Server(id)
	if err != nil {
		fail(w, err)
		return
	}
	// Copies to this server read from the others with tokens of the appliance: they go along,
	// the server's copy jobs from them stop working.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 2*time.Minute)
	defer cancel()
	revokeErr := s.C.RevokeSyncTo(ctx, id)
	if err := s.C.St.Delete(core.KindPBS, id); err != nil {
		fail(w, err)
		return
	}
	if revokeErr != nil {
		s.C.Event("warning", srv.Name, "Lesezugänge für Kopien zu "+srv.Name+" nicht ganz entfernt",
			"Bitte auf den Quell-Servern die Tokens pk95-sync@pbs!to-… von Hand entfernen: "+revokeErr.Error())
	}
	s.C.RequestRefresh()
	ok(w)
}

func (s *Server) testSSH(w http.ResponseWriter, r *http.Request) {
	srv, err := s.C.Server(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	run, err := s.C.Runner(srv)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	out, err := run.Run(r.Context(), "proxmox-backup-manager", "versions")
	if err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	missing := []string{}
	for _, tool := range []string{"mount.nfs", "mount.cifs"} {
		if _, err := run.Run(r.Context(), "sh", "-c", "command -v "+tool+" || test -x /sbin/"+tool); err != nil {
			missing = append(missing, tool)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"output": strings.TrimSpace(out), "missing": missing})
}

// enableSSH tries the SSH access with the given address and switches it on when it works.
func (s *Server) enableSSH(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Host string `json:"host"`
		Port int    `json:"port"`
		User string `json:"user"`
	}
	if !decode(w, r, &req) {
		return
	}
	line, err := s.C.EnableSSH(r.Context(), r.PathValue("id"), req.Host, req.Port, req.User)
	if errors.Is(err, store.ErrNotFound) {
		fail(w, err)
		return
	}
	if err != nil {
		msg := err.Error()
		writeErr(w, http.StatusUnprocessableEntity, strings.ToUpper(msg[:1])+msg[1:]+".")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"output": line})
}

// ---- datastores ----

type datastoreView struct {
	prox.DatastoreConfig
	prox.DatastoreUsage
	Removable  bool           `json:"removable"`
	Share      string         `json:"share,omitempty"`
	Prune      *prox.Job      `json:"prune,omitempty"`
	Verify     *prox.Job      `json:"verify,omitempty"`
	Rotation   string         `json:"rotation,omitempty"`
	GCSchedule string         `json:"gc_schedule"`
	Forecast   *core.Forecast `json:"forecast,omitempty"`
	Advice     []string       `json:"advice,omitempty"` // what helps when it runs full
	// LastCheck is the reading of the newest failed verification of the last two weeks.
	LastCheck *core.VerifyResult `json:"last_check,omitempty"`
}

func pruneJobID(store string) string  { return core.JobID("pk95-prune", store) }
func verifyJobID(store string) string { return core.JobID("pk95-verify", store) }

func (s *Server) listDatastores(w http.ResponseWriter, r *http.Request) {
	pbs, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	ctx := r.Context()
	cfgs, err := pbs.Datastores(ctx)
	if err != nil {
		fail(w, err)
		return
	}
	usage := map[string]prox.DatastoreUsage{}
	if us, err := pbs.Usage(ctx); err == nil {
		for _, u := range us {
			usage[u.Store] = u
		}
	}
	prunes := map[string]prox.Job{}
	if js, err := pbs.Jobs(ctx, "prune"); err == nil {
		for _, j := range js {
			prunes[j.ID] = j
		}
	}
	verifies := map[string]prox.Job{}
	if js, err := pbs.Jobs(ctx, "verify"); err == nil {
		for _, j := range js {
			verifies[j.ID] = j
		}
	}
	shareBy := map[string]string{}
	if sh, err := s.C.Shares(); err == nil {
		for _, x := range sh {
			if x.ServerID == srv.ID && x.Store != "" {
				shareBy[x.Store] = x.Name
			}
		}
	}
	rotBy := map[string]string{}
	rotOf := map[string]*core.Rotation{}
	if rots, err := s.C.Rotations(); err == nil {
		for i, x := range rots {
			if x.ServerID == srv.ID {
				for _, d := range x.Disks {
					rotBy[d.Store] = x.Name + " · " + d.Label
					rotOf[d.Store] = &rots[i]
				}
			}
		}
	}
	checks := map[string]core.VerifyResult{} // newest reading per datastore
	for _, x := range s.C.VerifyResults() {
		if x.ServerID == srv.ID && x.State != "unknown" && time.Since(time.Unix(x.End, 0)) <= 14*24*time.Hour && x.End > checks[x.Store].End {
			checks[x.Store] = x
		}
	}
	out := []datastoreView{}
	for _, c := range cfgs {
		v := datastoreView{DatastoreConfig: c, DatastoreUsage: usage[c.Name], Removable: c.BackingDevice != "", Share: shareBy[c.Name], Rotation: rotBy[c.Name], GCSchedule: c.GCSchedule}
		v.Store = c.Name
		if j, ok := prunes[pruneJobID(c.Name)]; ok {
			v.Prune = &j
		}
		if j, ok := verifies[verifyJobID(c.Name)]; ok {
			v.Verify = &j
		}
		if x, ok := checks[c.Name]; ok && (v.Verify == nil || v.Verify.LastRunEnd <= x.End+60) {
			v.LastCheck = &x // a later successful run makes it history
		}
		f := s.C.Forecast(srv.ID, c.Name, v.Removable)
		v.Forecast = &f
		if f.State == "soon" || f.State == "urgent" || f.State == "critical" || (f.Total > 0 && f.Used*100/f.Total >= 85) {
			v.Advice = s.C.SpaceAdvice(ctx, srv, c.Name, f, c.GCSchedule, v.Prune, rotOf[c.Name])
		}
		out = append(out, v)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	writeJSON(w, http.StatusOK, map[string]any{"datastores": out, "shell": srv.Local || srv.SSHEnabled})
}

type retention struct {
	KeepLast    int    `json:"keep_last"`
	KeepDaily   int    `json:"keep_daily"`
	KeepWeekly  int    `json:"keep_weekly"`
	KeepMonthly int    `json:"keep_monthly"`
	KeepYearly  int    `json:"keep_yearly"`
	PruneSched  string `json:"prune_schedule"`
	VerifySched string `json:"verify_schedule"`
	GCSched     string `json:"gc_schedule"`
	Comment     string `json:"comment"`
}

func (rt retention) keep() prox.Keep {
	return prox.Keep{Last: rt.KeepLast, Daily: rt.KeepDaily, Weekly: rt.KeepWeekly, Monthly: rt.KeepMonthly, Yearly: rt.KeepYearly}
}

// validateKeep checks the number of backups per rule.
func (rt retention) validateKeep(errs map[string]string) {
	for _, v := range []int{rt.KeepLast, rt.KeepDaily, rt.KeepWeekly, rt.KeepMonthly, rt.KeepYearly} {
		if v < 0 || v > 10000 {
			errs["keep_last"] = "Werte von 0 bis 10000."
		}
	}
}

func (rt retention) validate(errs map[string]string) {
	for k, v := range map[string]string{"prune_schedule": rt.PruneSched, "verify_schedule": rt.VerifySched, "gc_schedule": rt.GCSched} {
		if !schedRe.MatchString(v) {
			errs[k] = "Zeitplan wie in PBS, z. B. daily, sat 02:00 oder *-*-* 22:00."
		}
	}
	rt.validateKeep(errs)
}

// applyRetention writes GC schedule, prune job and verify job of a datastore.
func (s *Server) applyRetention(ctx context.Context, pbs *prox.PBS, store string, rt retention) error {
	if err := pbs.UpdateDatastore(ctx, store, setOrDelete(map[string]string{"gc-schedule": rt.GCSched, "comment": rt.Comment})); err != nil {
		return err
	}
	// Without the list it is unknown whether the job exists: switching retention off would
	// leave the old job running unnoticed.
	prunes, err := pbs.Jobs(ctx, "prune")
	if err != nil {
		return err
	}
	pid := pruneJobID(store)
	exists := false
	for _, j := range prunes {
		if j.ID == pid {
			exists = true
		}
	}
	if rt.keep().Any() {
		sched := rt.PruneSched
		if sched == "" {
			sched = "daily"
		}
		p := rt.keep().Params()
		p["store"], p["schedule"], p["comment"] = store, sched, "PK95 Aufbewahrung"
		del := rt.keep().Unset()
		if exists {
			if len(del) > 0 {
				p["delete"] = del
			}
			delete(p, "store")
			if err := pbs.UpdateJob(ctx, "prune", pid, p); err != nil {
				return err
			}
		} else {
			p["id"] = pid
			if err := pbs.CreateJob(ctx, "prune", p); err != nil {
				return err
			}
		}
	} else if exists {
		if err := pbs.DeleteJob(ctx, "prune", pid); err != nil {
			return err
		}
	}
	verifies, err := pbs.Jobs(ctx, "verify")
	if err != nil {
		return err
	}
	vid := verifyJobID(store)
	vexists := false
	for _, j := range verifies {
		if j.ID == vid {
			vexists = true
		}
	}
	switch {
	case rt.VerifySched != "" && vexists:
		return pbs.UpdateJob(ctx, "verify", vid, prox.Params{"schedule": rt.VerifySched})
	case rt.VerifySched != "":
		return pbs.CreateJob(ctx, "verify", prox.Params{"id": vid, "store": store, "schedule": rt.VerifySched, "ignore-verified": true, "outdated-after": 30, "comment": "PK95 Prüfung"})
	case vexists:
		return pbs.DeleteJob(ctx, "verify", vid)
	}
	return nil
}

// setOrDelete sets the non-empty values and deletes the empty ones: PBS rejects an empty
// value (e.g. gc-schedule "" is an invalid calendar event), clearing needs "delete".
func setOrDelete(m map[string]string) prox.Params {
	p := prox.Params{}
	for k, v := range m {
		if v != "" {
			p[k] = v
		}
	}
	if del := deleteIfEmpty(m); del != nil {
		p["delete"] = del
	}
	return p
}

func deleteIfEmpty(m map[string]string) any {
	var del []string
	for k, v := range m {
		if v == "" {
			del = append(del, k)
		}
	}
	if len(del) == 0 {
		return nil
	}
	sort.Strings(del)
	return del
}

func (s *Server) createDatastore(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name    string `json:"name"`
		Kind    string `json:"kind"` // disk, share, path
		Disk    string `json:"disk"`
		FS      string `json:"fs"`
		ShareID string `json:"share_id"`
		Path    string `json:"path"`
		S3      string `json:"s3"`     // kind s3: endpoint id …
		Bucket  string `json:"bucket"` // … bucket …
		Reuse   bool   `json:"reuse"`  // … take over the datastore of a former server
		// Connect enters the new datastore in these Proxmox VE right away, all encrypted as Key
		// says (see connectStore; a new key is made once and used for all of them).
		Connect []connectTarget `json:"connect"`
		Key     string          `json:"key"`
		retention
	}
	if !decode(w, r, &req) {
		return
	}
	pbs, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	errs := map[string]string{}
	if !storeRe.MatchString(req.Name) {
		errs["name"] = "3–32 Zeichen: Buchstaben, Ziffern, - und _ (Anfang Buchstabe/Ziffer)."
	}
	req.validate(errs)
	path := ""
	var share shares.Share
	switch req.Kind {
	case "disk":
		if req.Disk == "" {
			errs["disk"] = "Platte wählen."
		}
	case "share":
		if err := s.C.St.Get(core.KindShare, req.ShareID, &share); err != nil || share.ServerID != srv.ID {
			errs["share_id"] = "Freigabe dieses Servers wählen."
		} else if share.Store != "" {
			errs["share_id"] = "Auf dieser Freigabe liegt schon der Datastore " + share.Store + "."
		} else {
			path = share.MountPoint() + "/" + req.Name
		}
	case "path":
		if !pathRe.MatchString(req.Path) || strings.Contains(req.Path, "..") {
			errs["path"] = "Absoluter Pfad, z. B. /srv/backup/" + req.Name
		}
		path = req.Path
	case "s3":
		if req.S3 == "" {
			errs["s3"] = "S3-Ziel wählen."
		}
		if !bucketRe.MatchString(req.Bucket) {
			errs["bucket"] = "Bucket-Name: 3–63 Zeichen, Kleinbuchstaben, Ziffern, Punkt und Bindestrich."
		}
		if !pathRe.MatchString(req.Path) || strings.Contains(req.Path, "..") {
			errs["path"] = "Verzeichnis für den Cache, z. B. /mnt/datastore/" + req.Name + "-cache"
		}
		path = req.Path
	default:
		errs["kind"] = "Art wählen."
	}
	if fieldErrs(w, errs) {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 30*time.Minute)
	defer cancel()
	// Rights the appliance's logins still hold on the name of a removed datastore must not
	// apply to the new one.
	if err := s.C.ClearStaleGrants(ctx, srv, req.Name); err != nil {
		fail(w, fmt.Errorf("Alte Rechte auf %s entfernen: %w", req.Name, err))
		return
	}
	if req.Kind == "share" {
		run, err := s.C.Runner(srv)
		if err != nil {
			fail(w, err)
			return
		}
		if st := shares.Status(ctx, run, &share); !st.Mounted {
			writeErr(w, http.StatusConflict, "Die Freigabe „"+share.Name+"“ ist nicht eingehängt.")
			return
		}
	}
	switch req.Kind {
	case "s3":
		// The bucket must be writable before PBS creates the datastore in it.
		if err := pbs.S3Check(ctx, req.S3, req.Bucket, req.Name); err != nil {
			fieldErrs(w, map[string]string{"bucket": s3Error(err)})
			return
		}
		p := prox.Params{"name": req.Name, "path": path, "comment": req.Comment, "gc-schedule": req.GCSched,
			"backend": "type=s3,client=" + req.S3 + ",bucket=" + req.Bucket}
		if req.Reuse {
			p["reuse-datastore"], p["overwrite-in-use"] = true, true
		}
		err = pbs.CreateDatastore(ctx, p)
	case "disk":
		err = s.C.PrepareDisk(ctx, srv.ID, req.Disk, req.Name, req.FS, false)
	default:
		err = pbs.CreateDatastore(ctx, prox.Params{"name": req.Name, "path": path, "comment": req.Comment, "gc-schedule": req.GCSched})
	}
	if err != nil {
		fail(w, err)
		return
	}
	if req.Kind == "share" {
		share.Store = req.Name
		if err := s.C.St.Put(core.KindShare, share.ID, share); err != nil {
			fail(w, fmt.Errorf("Datastore angelegt, aber die Freigabe nicht vermerkt: %w", err))
			return
		}
	}
	if err := s.applyRetention(ctx, pbs, req.Name, req.retention); err != nil {
		writeErr(w, http.StatusBadGateway, "Datastore angelegt, aber Aufbewahrung nicht gespeichert: "+err.Error())
		return
	}
	what := path
	if req.Kind == "s3" {
		what = "im Bucket " + req.Bucket + " (S3-Ziel " + req.S3 + "), Cache " + path
	}
	s.C.Event("info", srv.Name, "Datastore "+req.Name+" angelegt", what)
	s.C.RequestRefresh()
	resp := map[string]any{"ok": true}
	storages, newKey, problems := s.connectStoreTo(ctx, req.Connect, srv.ID, req.Name, req.Key)
	if len(storages) > 0 {
		resp["storages"] = storages
	}
	if newKey != "" {
		resp["new_key"] = newKey
	}
	if len(problems) > 0 {
		resp["connect_errors"] = problems
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) updateDatastore(w http.ResponseWriter, r *http.Request) {
	var req retention
	if !decode(w, r, &req) {
		return
	}
	errs := map[string]string{}
	req.validate(errs)
	if fieldErrs(w, errs) {
		return
	}
	pbs, _, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	if err := s.applyRetention(r.Context(), pbs, r.PathValue("store"), req); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

func (s *Server) deleteDatastore(w http.ResponseWriter, r *http.Request) {
	pbs, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	name := r.PathValue("store")
	rots, _ := s.C.Rotations()
	for _, x := range rots {
		for _, d := range x.Disks {
			if x.ServerID == srv.ID && d.Store == name {
				writeErr(w, http.StatusConflict, "Der Datastore gehört zum Wechselplatten-Satz „"+x.Name+"“. Zuerst dort die Platte entfernen.")
				return
			}
		}
	}
	destroy := r.URL.Query().Get("destroy") == "1"
	// with all backups in it: only after the password was given again
	if destroy && !s.takeConfirm(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 5*time.Minute)
	defer cancel()
	if err := pbs.DeleteDatastore(ctx, name, destroy); err != nil {
		fail(w, err)
		return
	}
	// Only now: a datastore that could not be removed keeps its retention and its checks.
	var problems []string
	for _, kind := range []string{"prune", "verify"} {
		id := pruneJobID(name)
		if kind == "verify" {
			id = verifyJobID(name)
		}
		if err := pbs.DeleteJob(ctx, kind, id); err != nil && !prox.IsStatus(err, 404) && !strings.Contains(err.Error(), "does not exist") {
			problems = append(problems, "Job "+id+": "+err.Error())
		}
	}
	if sh, err := s.C.Shares(); err == nil {
		for _, x := range sh {
			if x.ServerID == srv.ID && x.Store == name {
				x.Store = ""
				if err := s.C.St.Put(core.KindShare, x.ID, x); err != nil {
					problems = append(problems, "Freigabe "+x.Name+": "+err.Error())
				}
			}
		}
	} else {
		problems = append(problems, "Freigaben: "+err.Error())
	}
	// Proxmox VE storages and the appliance's logins on the name go too: a datastore created
	// later under the same name must not be open to them.
	removed, err := s.C.RetireDatastore(ctx, srv, name)
	if err != nil {
		problems = append(problems, "Zugänge: "+err.Error())
	}
	msg := "Konfiguration entfernt, Daten bleiben erhalten."
	if destroy {
		msg = "Inklusive aller Sicherungen gelöscht."
	}
	if len(removed) > 0 {
		msg += " In Proxmox VE ausgetragen: " + strings.Join(removed, ", ") + "."
	}
	if len(problems) > 0 {
		msg += " Nicht erledigt: " + strings.Join(problems, "; ")
	}
	s.C.Event("warning", srv.Name, "Datastore "+name+" entfernt", msg)
	s.C.RequestRefresh()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "storages": removed, "problems": problems})
}

func (s *Server) datastoreAction(w http.ResponseWriter, r *http.Request) {
	pbs, _, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	st := r.PathValue("store")
	var upid string
	switch r.PathValue("action") {
	case "gc":
		upid, err = pbs.GC(r.Context(), st)
	case "verify":
		upid, err = pbs.Verify(r.Context(), st)
	case "mount":
		upid, err = pbs.Mount(r.Context(), st)
	case "unmount":
		upid, err = pbs.Unmount(r.Context(), st)
	default:
		writeErr(w, http.StatusNotFound, "Unbekannte Aktion.")
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	s.C.RequestRefresh()
	writeJSON(w, http.StatusOK, map[string]any{"upid": upid})
}

type snapshotView struct {
	prox.Snapshot
	NS            string `json:"ns,omitempty"`             // namespace
	AutoProtected bool   `json:"auto_protected,omitempty"` // protected by the appliance (monthly/yearly)
}

func (s *Server) snapshots(w http.ResponseWriter, r *http.Request) {
	pbs, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	store := r.PathValue("store")
	var snaps []prox.Snapshot
	if q := r.URL.Query(); q.Has("ns") {
		snaps, err = pbs.Snapshots(r.Context(), store, q.Get("ns"))
	} else {
		snaps, err = pbs.AllSnapshots(r.Context(), store) // every namespace
	}
	if err != nil {
		fail(w, err)
		return
	}
	sort.Slice(snaps, func(i, j int) bool { return snaps[i].Time > snaps[j].Time })
	auto := s.C.AutoProtected()
	out := make([]snapshotView, 0, len(snaps))
	for _, sn := range snaps {
		_, mine := auto[core.SnapKey(srv.ID, store, sn)]
		out = append(out, snapshotView{Snapshot: sn, NS: sn.NS, AutoProtected: mine && sn.Protected})
	}
	writeJSON(w, http.StatusOK, map[string]any{"snapshots": out})
}

func (s *Server) deleteSnapshot(w http.ResponseWriter, r *http.Request) {
	if !s.takeConfirm(w, r) {
		return
	}
	pbs, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	q := r.URL.Query()
	t, _ := strconv.ParseInt(q.Get("time"), 10, 64)
	if err := pbs.DeleteSnapshot(r.Context(), r.PathValue("store"), q.Get("ns"), q.Get("type"), q.Get("bid"), t); err != nil {
		fail(w, err)
		return
	}
	s.C.ForgetSnapshot(srv.ID, r.PathValue("store"), q.Get("ns"), q.Get("type"), q.Get("bid"))
	s.C.Event("info", srv.Name, "Sicherung gelöscht", q.Get("type")+"/"+q.Get("bid")+" vom "+time.Unix(t, 0).Format("02.01.2006 15:04")+" (von "+currentUser(r).Username+")")
	ok(w)
}

// protectSnapshot protects a snapshot from pruning and deletion, or lifts the protection.
func (s *Server) protectSnapshot(w http.ResponseWriter, r *http.Request) {
	var req struct {
		NS        string `json:"ns"` // namespace
		Type      string `json:"type"`
		ID        string `json:"bid"`
		Time      int64  `json:"time"`
		Protected bool   `json:"protected"`
	}
	if !decode(w, r, &req) {
		return
	}
	_, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	store := r.PathValue("store")
	if err := s.C.ProtectSnapshot(r.Context(), srv.ID, store, req.NS, req.Type, req.ID, req.Time, req.Protected); err != nil {
		fail(w, err)
		return
	}
	what, sev := "geschützt", "info"
	if !req.Protected {
		what, sev = "nicht mehr geschützt", "warning"
	}
	s.C.Event(sev, srv.Name, "Sicherung "+what, req.Type+"/"+req.ID+" vom "+time.Unix(req.Time, 0).Format("02.01.2006 15:04")+" auf "+store+" (von "+currentUser(r).Username+")")
	ok(w)
}

func (s *Server) disks(w http.ResponseWriter, r *http.Request) {
	pbs, _, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	disks, err := pbs.Disks(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"disks": disks})
}

func (s *Server) prepareDisk(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Disk    string `json:"disk"`
		Name    string `json:"name"`
		FS      string `json:"fs"`
		Confirm string `json:"confirm"`
	}
	if !decode(w, r, &req) {
		return
	}
	errs := map[string]string{}
	if !storeRe.MatchString(req.Name) {
		errs["name"] = "3–32 Zeichen: Buchstaben, Ziffern, - und _."
	}
	if req.Confirm != req.Disk || req.Disk == "" {
		errs["confirm"] = "Zur Bestätigung den Namen der Platte eintippen."
	}
	if fieldErrs(w, errs) {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 30*time.Minute)
	defer cancel()
	if err := s.C.PrepareDisk(ctx, r.PathValue("id"), req.Disk, req.Name, req.FS, true); err != nil {
		fail(w, err)
		return
	}
	s.C.RequestRefresh()
	ok(w)
}

// ---- sync jobs ----

func (s *Server) listSync(w http.ResponseWriter, r *http.Request) {
	pbs, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	jobs, err := pbs.Jobs(r.Context(), "sync")
	if err != nil {
		fail(w, err)
		return
	}
	remotes, _ := pbs.Remotes(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{"jobs": jobs, "remotes": remotes, "windows": s.C.CopyWindows(srv.ID)})
}

func (s *Server) saveSync(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Store          string `json:"store"`
		SourceServer   string `json:"source_server"`
		SourceStore    string `json:"source_store"`
		Schedule       string `json:"schedule"`
		RemoveVanished bool   `json:"remove_vanished"`
		TransferLast   int    `json:"transfer_last"`
		Comment        string `json:"comment"`
		SourceHost     string `json:"source_host"`
		RateIn         int    `json:"rate_in"`    // MB/s, 0 = no limit
		WindowEnd      string `json:"window_end"` // HH:MM: stop a copy still running then
	}
	if !decode(w, r, &req) {
		return
	}
	pbs, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	if strings.HasPrefix(r.PathValue("job"), "pk95r-") {
		writeErr(w, http.StatusConflict, "Dieser Job gehört zu einem Wechselplatten-Satz und wird dort verwaltet.")
		return
	}
	errs := map[string]string{}
	if req.Store == "" {
		errs["store"] = "Ziel-Datastore wählen."
	}
	if req.SourceServer == "" || req.SourceStore == "" {
		errs["source_store"] = "Quelle wählen."
	}
	if req.SourceServer == srv.ID && req.SourceStore == req.Store {
		errs["source_store"] = "Quelle und Ziel sind gleich."
	}
	if !schedRe.MatchString(req.Schedule) {
		errs["schedule"] = "Zeitplan wie in PBS, z. B. daily oder *-*-* 23:00."
	}
	if req.TransferLast < 0 || req.TransferLast > 1000 {
		errs["transfer_last"] = "0 (alle) bis 1000."
	}
	if req.RateIn < 0 || req.RateIn > 100000 {
		errs["rate_in"] = "0 (unbegrenzt) bis 100000 MB/s."
	}
	req.WindowEnd = strings.TrimSpace(req.WindowEnd)
	if req.WindowEnd != "" && !windowEndRe.MatchString(req.WindowEnd) {
		errs["window_end"] = "Uhrzeit wie 06:30, leer = ohne Grenze."
	}
	if fieldErrs(w, errs) {
		return
	}
	remote, err := s.C.RemoteFor(r.Context(), pbs, srv, req.SourceServer, req.SourceStore, strings.TrimSpace(req.SourceHost))
	if err != nil {
		if strings.Contains(err.Error(), "Adresse der Quelle") {
			fieldErrs(w, map[string]string{"source_host": err.Error()})
			return
		}
		fail(w, err)
		return
	}
	p := prox.Params{"store": req.Store, "remote-store": req.SourceStore, "remove-vanished": req.RemoveVanished,
		"schedule": req.Schedule, "comment": req.Comment}
	if remote != "" {
		p["remote"] = remote
	}
	if req.TransferLast > 0 {
		p["transfer-last"] = req.TransferLast
	}
	if req.RateIn > 0 {
		p["rate-in"] = strconv.Itoa(req.RateIn) + "MB"
	}
	job := r.PathValue("job")
	if job == "" {
		job = core.JobID("pk95-sync", core.NewID(3))
		p["id"] = job
		err = pbs.CreateJob(r.Context(), "sync", p)
	} else {
		var del []string
		if req.RateIn == 0 {
			del = append(del, "rate-in")
		}
		if remote == "" {
			del = append(del, "remote")
		}
		if req.TransferLast == 0 {
			del = append(del, "transfer-last")
		}
		if req.Schedule == "" {
			del = append(del, "schedule")
			delete(p, "schedule")
		}
		if req.Comment == "" {
			del = append(del, "comment")
			delete(p, "comment")
		}
		if len(del) > 0 {
			p["delete"] = del
		}
		err = pbs.UpdateJob(r.Context(), "sync", job, p)
	}
	if err != nil {
		fail(w, err)
		return
	}
	if err := s.C.SetCopyWindow(srv.ID, job, req.WindowEnd); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

func (s *Server) deleteSync(w http.ResponseWriter, r *http.Request) {
	pbs, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	if strings.HasPrefix(r.PathValue("job"), "pk95r-") {
		writeErr(w, http.StatusConflict, "Dieser Job gehört zu einem Wechselplatten-Satz und wird dort verwaltet.")
		return
	}
	if err := pbs.DeleteJob(r.Context(), "sync", r.PathValue("job")); err != nil {
		fail(w, err)
		return
	}
	if err := s.C.SetCopyWindow(srv.ID, r.PathValue("job"), ""); err != nil {
		fail(w, err)
		return
	}
	// The source no longer needs to let this server read what only this job copied.
	if err := s.C.RetireSyncGrants(r.Context(), pbs, srv); err != nil {
		s.C.Event("warning", srv.Name, "Leserechte der Kopie nicht zurückgenommen", "Der Kopierjob ist gelöscht, aber auf dem Quell-Server ließen sich die Leserechte nicht entfernen: "+err.Error())
	}
	ok(w)
}

func (s *Server) runSync(w http.ResponseWriter, r *http.Request) {
	pbs, _, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	if err := pbs.RunJob(r.Context(), "sync", r.PathValue("job")); err != nil {
		fail(w, err)
		return
	}
	s.C.RequestRefresh()
	ok(w)
}

// ---- tasks ----

func (s *Server) taskLog(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	src, upid := q.Get("source"), q.Get("upid")
	kind, id, _ := strings.Cut(src, ":")
	var lines []prox.TaskLine
	var st prox.TaskStatus
	var err error
	switch kind {
	case "pbs":
		var pbs *prox.PBS
		if pbs, _, err = s.C.PBS(id); err == nil {
			if lines, err = pbs.TaskLog(r.Context(), upid); err == nil {
				st, err = pbs.TaskStatus(r.Context(), upid)
			}
		}
	case "pve":
		var pve *prox.PVE
		if pve, _, err = s.C.PVE(id); err == nil {
			if lines, err = pve.TaskLog(r.Context(), upid); err == nil {
				st, err = pve.TaskStatus(r.Context(), upid)
			}
		}
	default:
		writeErr(w, http.StatusBadRequest, "Unbekannte Quelle.")
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lines": lines, "status": st})
}

// checkSyncSource lets the target connect to the source of a copy (network, certificate, login).
func (s *Server) checkSyncSource(w http.ResponseWriter, r *http.Request) {
	var req struct {
		SourceServer string `json:"source_server"`
		SourceStore  string `json:"source_store"`
		SourceHost   string `json:"source_host"`
	}
	if !decode(w, r, &req) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	writeJSON(w, http.StatusOK, s.C.CheckRemote(ctx, r.PathValue("id"), req.SourceServer, req.SourceStore, strings.TrimSpace(req.SourceHost)))
}

// planGrow says how a datastore can be enlarged (or why not).
func (s *Server) planGrow(w http.ResponseWriter, r *http.Request) {
	p, err := s.C.PlanGrow(r.Context(), r.PathValue("id"), r.PathValue("store"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// growDatastore enlarges the virtual disk under a datastore and its filesystem.
func (s *Server) growDatastore(w http.ResponseWriter, r *http.Request) {
	var req struct {
		SizeGiB int64 `json:"size_gib"`
	}
	if !decode(w, r, &req) {
		return
	}
	if req.SizeGiB <= 0 {
		writeErr(w, http.StatusUnprocessableEntity, "Neue Größe in GiB angeben.")
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 15*time.Minute)
	defer cancel()
	p, err := s.C.GrowDatastore(ctx, r.PathValue("id"), r.PathValue("store"), req.SizeGiB, currentUser(r).Username)
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// getSpace shows the last measurement of the space per guest.
func (s *Server) getSpace(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.C.Space(r.PathValue("id"), r.PathValue("store")))
}

// startSpace measures the space per guest now.
func (s *Server) startSpace(w http.ResponseWriter, r *http.Request) {
	if err := s.C.StartSpace(r.PathValue("id"), r.PathValue("store")); err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	time.Sleep(300 * time.Millisecond) // a small datastore is done at once
	writeJSON(w, http.StatusOK, s.C.Space(r.PathValue("id"), r.PathValue("store")))
}
