package core

import (
	"context"
	"errors"
	"fmt"
	"log"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

// Rotation is a set of removable disks (USB) that take turns holding a copy of a datastore.
// Each disk is a removable datastore on the target server with its own sync job.
type Rotation struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	ServerID      string `json:"server_id"`     // where the disks are plugged in
	SourceServer  string `json:"source_server"` // where the backups are
	SourceStore   string `json:"source_store"`
	SourceNS      string `json:"source_ns,omitempty"`
	Rhythm        string `json:"rhythm"`   // daily, weekly
	SwapDay       int    `json:"swap_day"` // weekly: 1 = Monday … 7 = Sunday
	Time          string `json:"time"`     // HH:MM daily copy, "" = only when plugged in
	RunOnMount    bool   `json:"run_on_mount"`
	UnmountOnDone bool   `json:"unmount_on_done"`
	// TransferLast copies only the newest N backups of each VM/CT (0 = all).
	TransferLast int       `json:"transfer_last"`
	KeepLast     int       `json:"keep_last"`
	KeepDaily    int       `json:"keep_daily"`
	KeepWeekly   int       `json:"keep_weekly"`
	KeepMonthly  int       `json:"keep_monthly"`
	Disks        []RotDisk `json:"disks"`
	// CheckPlan reports a disk that is plugged in on the wrong day (see the swap plan).
	CheckPlan bool `json:"check_plan"`
	// AutoRepair formats a damaged disk and copies again (only with SingleCopy).
	AutoRepair bool `json:"auto_repair"`
	// Mode "direct": Proxmox VE backs up straight onto the plugged-in disk at Time (no
	// datastore in between, see directusb.go); "" copies from SourceStore.
	Mode    string `json:"mode,omitempty"`
	Cluster string `json:"cluster,omitempty"` // direct: the Proxmox VE that backs up
	Guests  string `json:"guests,omitempty"`  // direct: "" all VMs and containers, else "100,101"
}

// RotDisk is one disk of a rotation set.
type RotDisk struct {
	Key   string `json:"key"`   // short id for job names
	Store string `json:"store"` // removable datastore on the target server
	Label string `json:"label"` // e.g. "Montag", "Woche A"
	Added int64  `json:"added"`
	// Swap plan: weekdays (1 = Monday … 7 = Sunday) and which of them ("" every week,
	// "1"–"5" the n-th in the month, "odd"/"even" calendar weeks).
	Days []int  `json:"days,omitempty"`
	Week string `json:"week,omitempty"`
	// Storage is the Proxmox VE storage of the disk (direct sets).
	Storage string `json:"storage,omitempty"`
}

// SyncJobID is the PBS sync job that copies onto the disk.
func (r Rotation) SyncJobID(d RotDisk) string { return "pk95r-" + r.ID + "-" + d.Key }

// RhythmDays is the swap interval in days.
func (r Rotation) RhythmDays() int {
	if r.Rhythm == "weekly" {
		return 7
	}
	return 1
}

var timeRe = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)

// Validate checks the definition.
func (r *Rotation) Validate() map[string]string {
	errs := map[string]string{}
	if strings.TrimSpace(r.Name) == "" {
		errs["name"] = "Bitte einen Namen angeben."
	}
	if r.ServerID == "" {
		errs["server_id"] = "Backup-Server wählen, an dem die Platten stecken."
	}
	if r.SourceServer == "" || r.SourceStore == "" {
		errs["source_store"] = "Quelle (Datastore mit den Sicherungen) wählen."
	}
	if r.Rhythm != "daily" && r.Rhythm != "weekly" {
		errs["rhythm"] = "Täglich oder wöchentlich."
	}
	if r.Rhythm == "weekly" && (r.SwapDay < 1 || r.SwapDay > 7) {
		r.SwapDay = 5
	}
	if r.Time != "" && !timeRe.MatchString(r.Time) {
		errs["time"] = "Uhrzeit als HH:MM, z. B. 21:30."
	}
	if r.Time == "" && !r.RunOnMount {
		errs["time"] = "Uhrzeit angeben oder „beim Anstecken kopieren“ einschalten."
	}
	if r.AutoRepair && !r.SingleCopy() {
		errs["auto_repair"] = "Nur möglich, wenn auf der Platte nur die neueste Sicherung liegt (kopieren: nur die neueste, Aufbewahrung: Letzte = 1, sonst 0)."
	}
	if r.TransferLast < 0 || r.TransferLast > 1000 {
		errs["transfer_last"] = "0 (alle) bis 1000."
	}
	for _, k := range []int{r.KeepLast, r.KeepDaily, r.KeepWeekly, r.KeepMonthly} {
		if k < 0 || k > 1000 {
			errs["keep_last"] = "Werte zwischen 0 und 1000."
		}
	}
	if r.Mode != "" && r.Mode != "direct" {
		r.Mode = ""
	}
	if r.Direct() {
		r.validateDirect(errs)
	} else {
		r.Cluster, r.Guests = "", ""
	}
	return errs
}

// Rotations lists the rotation sets.
func (c *Core) Rotations() ([]Rotation, error) { return store.List[Rotation](c.St, KindRotation) }

// Rotation loads one set.
func (c *Core) Rotation(id string) (Rotation, error) {
	var r Rotation
	err := c.St.Get(KindRotation, id, &r)
	return r, err
}

// SyncParams returns the PBS parameters of the sync job for one disk.
func (c *Core) syncParams(r Rotation, d RotDisk, remote string) prox.Params {
	p := prox.Params{
		"store":           d.Store,
		"remote-store":    r.SourceStore,
		"remove-vanished": false,
		// Not while the backups on the disk still belong to Proxmox VE (the set backed up
		// directly before): the copy would fail; it starts after the hand-over.
		"run-on-mount": r.RunOnMount && !c.copyOwnerPending(r, d),
		"comment":      "PK95 Wechselplatte " + d.Label + " (" + r.Name + ")",
	}
	if remote != "" {
		p["remote"] = remote
	}
	if r.SourceNS != "" {
		p["remote-ns"] = r.SourceNS
	}
	if r.TransferLast > 0 {
		p["transfer-last"] = r.TransferLast
	}
	return p
}

// ApplyRotation (re)creates the sync jobs of all disks of a set on the target server.
func (c *Core) ApplyRotation(ctx context.Context, r Rotation) error {
	if r.Direct() {
		return c.applyDirect(ctx, r)
	}
	pbs, srv, err := c.PBS(r.ServerID)
	if err != nil {
		return err
	}
	remote, err := c.RemoteFor(ctx, pbs, srv, r.SourceServer, r.SourceStore, "")
	if err != nil {
		return err
	}
	jobs, err := pbs.Jobs(ctx, "sync")
	if err != nil {
		return err
	}
	exists := map[string]bool{}
	for _, j := range jobs {
		exists[j.ID] = true
	}
	for _, d := range r.Disks {
		id := r.SyncJobID(d)
		p := c.syncParams(r, d, remote)
		if exists[id] {
			var del []string
			if remote == "" {
				del = append(del, "remote")
			}
			if r.TransferLast == 0 {
				del = append(del, "transfer-last")
			}
			if len(del) > 0 {
				p["delete"] = del
			}
			err = pbs.UpdateJob(ctx, "sync", id, p)
		} else {
			p["id"] = id
			err = pbs.CreateJob(ctx, "sync", p)
		}
		if err != nil {
			return fmt.Errorf("Kopierjob für %s: %w", d.Label, err)
		}
	}
	return nil
}

// RemoveRotationDisk deletes the sync job of a disk (the datastore and its data stay).
func (c *Core) RemoveRotationDisk(ctx context.Context, r Rotation, d RotDisk) error {
	if r.Direct() {
		return c.removeDirectDisk(ctx, r, d)
	}
	pbs, srv, err := c.PBS(r.ServerID)
	if err != nil {
		return err
	}
	if err := pbs.DeleteJob(ctx, "sync", r.SyncJobID(d)); err != nil && !prox.IsStatus(err, 404) && !strings.Contains(err.Error(), "does not exist") {
		return err
	}
	if err := c.RetireSyncGrants(ctx, pbs, srv); err != nil {
		log.Printf("rotation %s: Leserechte der Kopie nicht zurückgenommen: %v", r.Name, err)
	}
	return nil
}

// ---- runtime ----

type diskRuntime struct {
	SeenUPID   string `json:"seen_upid"`
	LastOK     int64  `json:"last_ok"`
	LastFail   int64  `json:"last_fail"`
	LastError  string `json:"last_error,omitempty"`
	LastGC     int64  `json:"last_gc"`
	Phase      string `json:"phase,omitempty"` // mounting, syncing, pruning, gc, unmounting
	PhaseSince int64  `json:"phase_since,omitempty"`
	DoneAt     int64  `json:"done_at"` // aftercare finished: disk can be swapped
	CopyStart  int64  `json:"copy_start,omitempty"`
	CopyUPID   string `json:"copy_upid,omitempty"`
	Remind     int64  `json:"remind,omitempty"`
	// Damaged is the log line that showed a damaged filesystem on the disk ("" = fine).
	Damaged      string `json:"damaged,omitempty"`
	RepairAt     int64  `json:"repair_at,omitempty"`
	RepairFailed bool   `json:"repair_failed,omitempty"` // still damaged after the last rebuild
	VerifyNext   bool   `json:"verify_next,omitempty"`   // read everything back after the next copy
	DamageSeen   string `json:"damage_seen,omitempty"`   // failed run already looked at for damage
	VerifyWhy    string `json:"verify_why,omitempty"`    // rebuild, unplugged
	VerifyUPID   string `json:"verify_upid,omitempty"`   // the check running on the server
	// RepairHeld is why the disk was not formatted on its own ("" = nothing held it back);
	// cleared by a good copy or a rebuild by hand.
	RepairHeld  string `json:"repair_held,omitempty"`
	UnpluggedAt int64  `json:"unplugged_at,omitempty"`
	Saved       string `json:"saved,omitempty"` // direct: what the last backup wrote
	// Missed: direct, the guests the last backup could not write onto the disk while others
	// made it ("" = none or the whole run failed).
	Missed string `json:"missed,omitempty"`
	// Owner the backup groups on the disk were last handed to (see handOver; "" never).
	Owner string `json:"owner,omitempty"`
	// Rebuild is the disk a rebuild or takeover was confirmed for, from just before its
	// datastore was taken out of the configuration until the new one exists: a repeat after
	// a failure formats only this disk.
	Rebuild *rebuildTarget `json:"rebuild,omitempty"`
}

func rtKey(r Rotation, d RotDisk) string { return r.ID + "/" + d.Key }

func (c *Core) runtime(key string) *diskRuntime {
	c.mu.Lock()
	defer c.mu.Unlock()
	rt := c.rotRT[key]
	if rt == nil {
		rt = &diskRuntime{}
		_ = c.St.GetSetting("rt:"+key, rt)
		c.rotRT[key] = rt
	}
	return rt
}

func (c *Core) saveRuntime(key string, rt *diskRuntime) {
	c.mu.Lock()
	cp := *rt
	c.mu.Unlock()
	_ = c.St.SetSetting("rt:"+key, cp)
}

func (c *Core) setPhase(key string, rt *diskRuntime, phase string) {
	c.mu.Lock()
	if rt.Phase != phase {
		rt.PhaseSince = time.Now().Unix()
	}
	rt.Phase = phase
	c.mu.Unlock()
	c.saveRuntime(key, rt)
	c.RequestRefresh()
}

func (c *Core) tryBusy(key string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.rotBusy[key] {
		return false
	}
	c.rotBusy[key] = true
	return true
}

func (c *Core) doneBusy(key string) {
	c.mu.Lock()
	delete(c.rotBusy, key)
	c.mu.Unlock()
}

// DiskState is the shown state of one rotation disk.
type DiskState struct {
	RotDisk
	Present   bool         `json:"present"`
	Mounted   bool         `json:"mounted"`
	State     string       `json:"state"` // absent, idle, running, ready, error
	Phase     string       `json:"phase,omitempty"`
	LastOK    int64        `json:"last_ok"`
	LastFail  int64        `json:"last_fail"`
	LastError string       `json:"last_error,omitempty"`
	Running   bool         `json:"running"`
	Total     int64        `json:"total"`
	Used      int64        `json:"used"`
	Stale     bool         `json:"stale"`
	StaleHint string       `json:"stale_hint,omitempty"` // why it counts as long unused
	Error     string       `json:"error,omitempty"`
	Health    *HealthBrief `json:"health,omitempty"`
	Plan      string       `json:"plan,omitempty"` // "Montag", "1. Freitag im Monat"
	Today     bool         `json:"today,omitempty"`
	// Damaged: files on the disk cannot be read any more (see RebuildDisk).
	Damaged      string `json:"damaged,omitempty"`
	RepairFailed bool   `json:"repair_failed,omitempty"`
	RepairAt     int64  `json:"repair_at,omitempty"`
	// Orphan: the datastore is still mounted but the disk is gone (pulled while mounted).
	Orphan      bool  `json:"orphan,omitempty"`
	UnpluggedAt int64 `json:"unplugged_at,omitempty"` // last time it was pulled while mounted
	VerifyNext  bool  `json:"verify_next,omitempty"`  // read back after the next copy
	// Partial: direct, the last backup wrote only some guests; these are missing.
	Partial string `json:"partial,omitempty"`
}

// RotationState is the shown state of a rotation set.
type RotationState struct {
	Rotation
	Disks      []DiskState `json:"disks"`
	ServerName string      `json:"server_name"`
	SourceName string      `json:"source_name"`
	LastCopy   int64       `json:"last_copy"`
	Overdue    bool        `json:"overdue"`
	NextSwap   string      `json:"next_swap"`
	Hint       string      `json:"hint"`
	// Swap plan: the disk due today, the next one, and whether the right one is plugged in
	// ("" no plan today, ok, swap, missing).
	PlanToday string `json:"plan_today,omitempty"`
	// Foreign are disks plugged into the server that belong to no datastore.
	Foreign   []ForeignDisk `json:"foreign"`
	PlanNext  string        `json:"plan_next,omitempty"`
	PlanState string        `json:"plan_state,omitempty"`
	PlanLate  bool          `json:"plan_late,omitempty"` // the copy time has passed
	Error     string        `json:"error,omitempty"`
}

type pbsFacts struct {
	usage map[string]prox.DatastoreUsage
	cfg   map[string]prox.DatastoreConfig
	uuids map[string]bool
	jobs  map[string]prox.Job
	err   error
	// disksOK: the disk list could be read (only then is a missing disk really missing).
	disksOK bool
	diskSig string // names and filesystems of the disks
}

func (c *Core) facts(ctx context.Context, pbs *prox.PBS) pbsFacts {
	f := pbsFacts{usage: map[string]prox.DatastoreUsage{}, cfg: map[string]prox.DatastoreConfig{}, uuids: map[string]bool{}, jobs: map[string]prox.Job{}}
	cfgs, err := pbs.Datastores(ctx)
	if err != nil {
		f.err = err
		return f
	}
	for _, d := range cfgs {
		f.cfg[d.Name] = d
	}
	if us, err := pbs.Usage(ctx); err == nil {
		for _, u := range us {
			f.usage[u.Store] = u
		}
	}
	if disks, err := pbs.Disks(ctx); err == nil {
		f.disksOK, f.diskSig = true, diskSig(disks)
		for _, d := range disks {
			for _, p := range d.Partitions {
				if p.UUID != "" {
					f.uuids[strings.ToLower(p.UUID)] = true
				}
			}
		}
	}
	if jobs, err := pbs.Jobs(ctx, "sync"); err == nil {
		for _, j := range jobs {
			f.jobs[j.ID] = j
		}
	}
	return f
}

// noteDiskChange wakes the monitor when a rotation disk was plugged in, pulled, mounted or
// unmounted since the last look, so that it reacts (copy on plug-in, aftercare) within
// seconds instead of at the next minute.
func (c *Core) noteDiskChange(key string, present, mounted bool) {
	now := fmt.Sprint(present, mounted)
	c.mu.Lock()
	if c.diskSeen == nil {
		c.diskSeen = map[string]string{}
	}
	before, known := c.diskSeen[key]
	c.diskSeen[key] = now
	c.mu.Unlock()
	if known && before != now {
		c.RequestRefresh()
	}
}

// RotationStates evaluates all rotation sets (used by the monitor and the API).
func (c *Core) RotationStates(ctx context.Context) []RotationState {
	rots, _ := c.Rotations()
	factsBy := map[string]pbsFacts{}
	clients := map[string]*prox.PBS{}
	names := map[string]string{}
	if servers, err := c.Servers(); err == nil {
		for _, s := range servers {
			names[s.ID] = s.Name
		}
	}
	out := []RotationState{}
	for _, r := range rots {
		hidx := c.healthIndex()
		st := RotationState{Rotation: r, Disks: []DiskState{}, ServerName: names[r.ServerID], SourceName: names[r.SourceServer]}
		if r.Direct() {
			if cl, err := c.Cluster(r.Cluster); err == nil {
				st.SourceName = cl.Name
			}
		}
		f, ok := factsBy[r.ServerID]
		if !ok {
			pbs, _, err := c.PBS(r.ServerID)
			if err != nil {
				f.err = err
			} else {
				clients[r.ServerID] = pbs
				f = c.facts(ctx, pbs)
			}
			factsBy[r.ServerID] = f
			if f.disksOK {
				c.noteDiskList(r.ServerID, f.diskSig)
			}
		}
		st.Foreign = c.ForeignDisks(r.ServerID)
		if f.err != nil {
			st.Error = f.err.Error()
		}
		now := time.Now()
		for _, d := range r.Disks {
			key := rtKey(r, d)
			rt := c.runtime(key)
			ds := DiskState{RotDisk: d, State: "absent"}
			cfg, known := f.cfg[d.Store]
			u := f.usage[d.Store]
			if f.err == nil && !known {
				ds.Error = "Datastore " + d.Store + " gibt es auf dem Server nicht mehr"
			}
			ds.Mounted = u.MountStatus == "mounted"
			attached := cfg.BackingDevice != "" && f.uuids[strings.ToLower(cfg.BackingDevice)]
			ds.Present = ds.Mounted || attached
			// Still mounted but the disk is gone: it was pulled without unmounting.
			if ds.Mounted && f.disksOK && cfg.BackingDevice != "" && !attached {
				ds.Present, ds.Orphan = false, true
			}
			ds.Total, ds.Used = u.Total, u.Used
			if f.err == nil {
				c.noteDiskChange(key, ds.Present, ds.Mounted)
			}
			if r.Direct() {
				c.mu.Lock()
				ds.Running = c.directBusy[key]
				c.mu.Unlock()
				if d.Storage == "" && f.err == nil {
					ds.Error = "In Proxmox VE nicht eingetragen – „Speichern“ beim Satz holt das nach"
				}
			} else if j, ok := f.jobs[r.SyncJobID(d)]; ok && f.err == nil {
				if pbs := clients[r.ServerID]; pbs != nil {
					c.trackJob(ctx, pbs, r, d, rt, j)
				}
				ds.Running = j.LastRunUPID != "" && j.LastRunEnd == 0
			} else if f.err == nil && known {
				ds.Error = "Kopierjob fehlt – „Speichern“ beim Satz legt ihn neu an"
			}
			c.mu.Lock()
			ds.Phase, ds.LastOK, ds.LastFail, ds.LastError = rt.Phase, rt.LastOK, rt.LastFail, rt.LastError
			ds.Damaged, ds.RepairFailed, ds.RepairAt = rt.Damaged, rt.RepairFailed, rt.RepairAt
			ds.UnpluggedAt, ds.VerifyNext, ds.Partial = rt.UnpluggedAt, rt.VerifyNext, rt.Missed
			done := rt.DoneAt
			c.mu.Unlock()
			switch {
			case ds.Running || ds.Phase != "":
				ds.State = "running"
			case ds.Damaged != "" && ds.Present, ds.LastFail > ds.LastOK && ds.Present:
				ds.State = "error"
			case ds.Present && !ds.Mounted && done > 0 && done >= ds.LastOK:
				ds.State = "ready"
			case ds.Present:
				ds.State = "idle"
			}
			if ds.LastOK > st.LastCopy {
				st.LastCopy = ds.LastOK
			}
			ds.Stale, ds.StaleHint = r.diskStale(d, ds.Present, ds.LastOK, now)
			ds.Health = hidx.rotation[r.ID+"/"+d.Key]
			st.Disks = append(st.Disks, ds)
		}
		grace := time.Duration(r.RhythmDays()+1) * 24 * time.Hour
		ref := st.LastCopy
		if ref == 0 && len(r.Disks) > 0 {
			ref = r.Disks[0].Added
		}
		st.Overdue = len(r.Disks) > 0 && ref > 0 && now.Sub(time.Unix(ref, 0)) > grace
		st.NextSwap, st.Hint = swapHint(r, st, now)
		if ps := r.planState(st, now); r.HasPlan() {
			st.PlanToday, st.PlanNext, st.PlanState, st.PlanLate = ps.Today, ps.Next, ps.State, ps.PastTime
			for i := range st.Disks {
				st.Disks[i].Plan = st.Disks[i].RotDisk.PlanText()
				st.Disks[i].Today = ps.TodayKey != "" && st.Disks[i].Key == ps.TodayKey
			}
			if ps.Today != "" {
				st.NextSwap = "heute „" + ps.Today + "“"
			} else if ps.Next != "" {
				st.NextSwap = ps.Next
			}
		}
		out = append(out, st)
	}
	return out
}

var weekdays = []string{"", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"}

func swapHint(r Rotation, st RotationState, now time.Time) (string, string) {
	if len(r.Disks) == 0 {
		return "", "Noch keine Platte im Satz. Unter „Platte hinzufügen“ eine USB-Platte vorbereiten."
	}
	var plugged, ready []string
	for _, d := range st.Disks {
		if d.Present {
			plugged = append(plugged, d.Label)
		}
		if d.State == "ready" {
			ready = append(ready, d.Label)
		}
	}
	next := ""
	if r.Rhythm == "weekly" {
		days := (r.SwapDay - isoWeekday(now) + 7) % 7
		if days == 0 {
			next = "heute (" + weekdays[r.SwapDay] + ")"
		} else {
			next = weekdays[r.SwapDay] + ", " + now.AddDate(0, 0, days).Format("02.01.")
		}
	} else {
		next = "täglich"
	}
	switch {
	case len(ready) > 0:
		done := "Kopie fertig, "
		if r.Direct() {
			done = "Sicherung fertig, "
		}
		return next, done + strings.Join(ready, ", ") + " ist ausgehängt und kann abgezogen werden."
	case len(plugged) == 0:
		return next, "Keine Platte des Satzes angesteckt. Nächste Platte anstecken."
	default:
		return next, "Angesteckt: " + strings.Join(plugged, ", ") + "."
	}
}

// trackJob follows the runs of a disk's sync job and starts the aftercare when one finished.
func (c *Core) trackJob(ctx context.Context, pbs *prox.PBS, r Rotation, d RotDisk, rt *diskRuntime, j prox.Job) {
	key := rtKey(r, d)
	c.mu.Lock()
	seen := rt.SeenUPID
	c.mu.Unlock()
	failed := !prox.TaskOK(j.LastRunState)
	if j.LastRunUPID != "" && j.LastRunUPID == seen && j.LastRunEnd != 0 && failed {
		// A failure seen before this version looked for damage: look once (no new message).
		c.mu.Lock()
		look := rt.Damaged == "" && rt.DamageSeen != j.LastRunUPID
		rt.DamageSeen = j.LastRunUPID
		c.mu.Unlock()
		if look {
			if lines, err := pbs.TaskLog(ctx, j.LastRunUPID); err == nil {
				if info := damageOf(lines); info != "" {
					c.mu.Lock()
					rt.Damaged = info
					c.mu.Unlock()
				}
			}
			c.saveRuntime(key, rt)
		}
	}
	if j.LastRunUPID == "" || j.LastRunUPID == seen || j.LastRunEnd == 0 {
		return
	}
	c.mu.Lock()
	rt.SeenUPID = j.LastRunUPID
	c.mu.Unlock()
	c.mu.Lock()
	fresh := seen == "" && rt.LastOK == 0 && rt.LastFail == 0
	c.mu.Unlock()
	if fresh && time.Since(time.Unix(j.LastRunEnd, 0)) > time.Hour {
		// First look at an old run (e.g. after an update): only remember it.
		c.saveRuntime(key, rt)
		return
	}
	ok := prox.TaskOK(j.LastRunState)
	copyStart := j.LastRunEnd
	if st, err := pbs.TaskStatus(ctx, j.LastRunUPID); err == nil && st.StartTime > 0 {
		copyStart = st.StartTime
	}
	c.mu.Lock()
	rt.CopyStart, rt.CopyUPID = copyStart, j.LastRunUPID
	if ok {
		rt.LastOK = j.LastRunEnd
		rt.LastError = ""
		rt.Damaged = ""
		rt.RepairHeld = ""
	} else {
		rt.LastFail = j.LastRunEnd
		rt.LastError = j.LastRunState
	}
	c.mu.Unlock()
	c.saveRuntime(key, rt)
	if !ok {
		det := &notify.Details{Status: "error", Link: "/wechselplatten", Kind: "usb-failed", Ref: rtKey(r, d), Facts: []notify.Fact{
			diskFact(d),
			{Label: "Zeitpunkt", Value: fmtWhen(j.LastRunEnd)},
			{Label: "Fehlermeldung", Value: j.LastRunState}}}
		title := "USB-Sicherung auf „" + d.Label + "“ fehlgeschlagen"
		msg := "Die Daten konnten nicht auf die Festplatte „" + d.Label + "“ gesichert werden. " +
			"Bitte lassen Sie die Festplatte angeschlossen und leiten Sie diese Nachricht an Ihren IT-Betreuer weiter."
		if lines, err := pbs.TaskLog(ctx, j.LastRunUPID); err == nil {
			det.Log = taskLogExcerpt(lines)
			if info := damageOf(lines); info != "" {
				title = "USB-Sicherung auf „" + d.Label + "“ fehlgeschlagen: Festplatte beschädigt"
				msg = c.noteDamage(r, d, rt, info)
				det.Facts = append(det.Facts, notify.Fact{Label: "Befund", Value: info})
			}
		}
		c.EventDetails("critical", rotationSource, title, msg, det)
		return
	}
	c.aftercareWhenFree(ctx, pbs, r, d, rt)
}

// aftercareWhenFree runs the aftercare of a disk in the background once nothing else works on
// it (e.g. removing a stale mount) – waiting up to half an hour instead of skipping it.
func (c *Core) aftercareWhenFree(ctx context.Context, pbs *prox.PBS, r Rotation, d RotDisk, rt *diskRuntime) {
	key := rtKey(r, d)
	go func() {
		for i := 0; !c.tryBusy(key); i++ {
			if i >= 1800 {
				return
			}
			time.Sleep(time.Second)
		}
		defer c.doneBusy(key)
		c.aftercare(context.WithoutCancel(ctx), pbs, r, d, rt)
	}()
}

// aftercare prunes the disk, collects garbage once a week and unmounts it.
func (c *Core) aftercare(ctx context.Context, pbs *prox.PBS, r Rotation, d RotDisk, rt *diskRuntime) {
	key := rtKey(r, d)
	defer c.setPhase(key, rt, "")
	var problems []string
	// Cleaning up deletes: only on a datastore folder that really lies on the disk.
	_, dirErr := c.checkStoreDir(ctx, pbs, r.ServerID, d.Store)
	if dirErr != nil {
		problems = append(problems, "Aufräumen und Speicher freigeben ausgelassen: "+dirErr.Error())
	}
	if rotKeep(r).Any() && dirErr == nil {
		c.setPhase(key, rt, "pruning")
		if err := c.prune(ctx, pbs, d.Store, r); err != nil {
			problems = append(problems, "Aufräumen (prune): "+err.Error())
		}
	}
	c.mu.Lock()
	gcDue := time.Since(time.Unix(rt.LastGC, 0)) > 6*24*time.Hour
	c.mu.Unlock()
	if gcDue && dirErr == nil {
		c.setPhase(key, rt, "gc")
		if upid, err := pbs.GC(ctx, d.Store); err != nil {
			problems = append(problems, "Speicher freigeben (GC): "+err.Error())
		} else if _, err := pbs.WaitTask(ctx, upid, 12*time.Hour); err != nil {
			problems = append(problems, "Speicher freigeben (GC): "+err.Error())
		} else {
			c.mu.Lock()
			rt.LastGC = time.Now().Unix()
			c.mu.Unlock()
		}
	}
	// After a rebuild: read everything back from the disk itself.
	// VerifyNext and VerifyWhy stay set until the check is done, so that a restart in between
	// picks it up again (resumeRotations).
	c.mu.Lock()
	verify := rt.VerifyNext || rt.VerifyUPID != ""
	why := rt.VerifyWhy
	c.mu.Unlock()
	checked := ""
	doneCheck := func() {
		c.mu.Lock()
		rt.VerifyNext, rt.VerifyWhy, rt.VerifyUPID = false, "", ""
		c.mu.Unlock()
		c.saveRuntime(key, rt)
	}
	// A check that cannot be done (busy mount, unreachable server …) says nothing about the
	// disk: it is no damage; VerifyNext stays set, the next run of the disk checks again.
	const notChecked = "Zurücklesen nicht möglich, wird beim nächsten Mal wiederholt: "
	if verify && why == "unplugged" {
		bad, err := c.checkRebuilt(ctx, pbs, r, d, rt)
		switch {
		case err != nil:
			problems = append(problems, notChecked+err.Error())
		case bad != "":
			doneCheck()
			msg := c.noteDamage(r, d, rt, bad)
			c.EventDetails("critical", rotationSource, "Festplatte „"+d.Label+"“ nach dem Abziehen beschädigt",
				"Die Platte war im eingehängten Zustand abgezogen worden. Beim Zurücklesen nach der Kopie waren Daten nicht mehr lesbar. "+msg,
				&notify.Details{Status: "error", Link: "/wechselplatten", Facts: []notify.Fact{diskFact(d), {Label: "Befund", Value: bad}}})
			return
		default:
			doneCheck()
			checked = "nach dem Abziehen ohne Aushängen vollständig zurückgelesen: alles in Ordnung"
		}
		verify = false
	}
	if verify {
		bad, err := c.checkRebuilt(ctx, pbs, r, d, rt)
		switch {
		case err != nil:
			problems = append(problems, notChecked+err.Error())
		case bad != "":
			doneCheck()
			c.mu.Lock()
			rt.RepairFailed, rt.Damaged = true, bad
			c.mu.Unlock()
			c.saveRuntime(key, rt)
			c.EventDetails("critical", rotationSource, "Festplatte „"+d.Label+"“ speichert nicht zuverlässig",
				"Die Platte wurde neu aufgesetzt und neu befüllt, aber beim Zurücklesen waren die Daten wieder fehlerhaft. "+
					"Das liegt meist am USB-Gehäuse oder Kabel, seltener an der Platte selbst. Bitte Gehäuse bzw. Platte tauschen und die Platte danach erneut neu aufsetzen.",
				&notify.Details{Status: "error", Link: "/wechselplatten", Facts: []notify.Fact{diskFact(d), {Label: "Befund", Value: bad}}})
			return
		default:
			doneCheck()
			c.mu.Lock()
			rt.RepairFailed = false
			c.mu.Unlock()
			checked = "alles von der Platte zurückgelesen und in Ordnung"
		}
	}
	// What is on the disk now (read before it is unmounted).
	rows := c.diskContents(ctx, pbs, d.Store)
	det := &notify.Details{Status: "ok", RowsTitle: "Diese Server sind auf der Festplatte gesichert", Rows: rows, Link: "/wechselplatten", Kind: "usb-done", Ref: rtKey(r, d)}
	c.mu.Lock()
	copyStart, copyEnd, copyUPID := rt.CopyStart, rt.LastOK, rt.CopyUPID
	c.mu.Unlock()
	if copyStart == 0 || copyStart > copyEnd {
		copyStart = copyEnd
	}
	det.Facts = []notify.Fact{diskFact(d), {Label: "Beginn", Value: fmtWhen(copyStart)}}
	var copied *notify.Fact
	if r.Direct() {
		c.mu.Lock()
		saved := rt.Saved
		c.mu.Unlock()
		if saved != "" {
			copied = &notify.Fact{Label: "Gesichert", Value: saved}
		}
	} else if copyUPID != "" {
		if lines, err := pbs.TaskLog(ctx, copyUPID); err == nil {
			if f, ok := copiedFact(prox.ParseSyncSummary(lines)); ok {
				copied = &f
			}
		}
	}
	var later []notify.Fact
	if us, err := pbs.Usage(ctx); err == nil {
		for _, u := range us {
			if u.Store == d.Store && u.Total > 0 {
				later = append(later, notify.Fact{Label: "Festplatte belegt", Value: fmt.Sprintf("%d %% (%s von %s)", u.Used*100/u.Total, fmtBytes(u.Used), fmtBytes(u.Total))})
			}
		}
	}
	// What the disk holds now (it is unreadable once it is pulled).
	if gs, err := pbs.AllGroups(ctx, d.Store); err == nil {
		c.SaveContent(r.ServerID, d.Store, gs)
	}
	if r.UnmountOnDone {
		c.setPhase(key, rt, "unmounting")
		if err := c.unmountStore(ctx, pbs, d.Store); err != nil {
			problems = append(problems, "Aushängen: "+err.Error())
		} else {
			c.mu.Lock()
			rt.DoneAt = time.Now().Unix()
			c.mu.Unlock()
		}
	} else {
		c.mu.Lock()
		rt.DoneAt = time.Now().Unix()
		c.mu.Unlock()
	}
	c.saveRuntime(key, rt)
	finished := time.Now().Unix()
	det.Facts = append(det.Facts, notify.Fact{Label: "Fertig", Value: fmtWhen(finished)},
		notify.Fact{Label: "Dauer", Value: durationTextOf(finished-copyStart, copyEnd-copyStart, map[bool]string{true: "Sicherung", false: "Kopie"}[r.Direct()])})
	if copied != nil {
		det.Facts = append(det.Facts, *copied)
	}
	det.Facts = append(det.Facts, notify.Fact{Label: "Enthält", Value: fmt.Sprintf("%d Server", len(rows))})
	if checked != "" {
		det.Facts = append(det.Facts, notify.Fact{Label: "Geprüft", Value: checked})
	}
	det.Facts = append(det.Facts, later...)
	c.mu.Lock()
	canPull := !r.UnmountOnDone || rt.DoneAt > 0
	c.mu.Unlock()
	missed := ""
	if r.Direct() {
		c.mu.Lock()
		missed = rt.Missed
		c.mu.Unlock()
	}
	title := "USB-Sicherung auf „" + d.Label + "“ fertig"
	msg := "Alle Daten wurden erfolgreich auf die Festplatte „" + d.Label + "“ gesichert."
	if missed != "" {
		// Some guests are not on the disk: never a plain success (see noteDirectRuns).
		det.Status, det.Kind = "warning", "usb-partial"
		det.Facts = append(det.Facts, notify.Fact{Label: "Nicht gesichert", Value: missed})
		title = "USB-Sicherung auf „" + d.Label + "“ unvollständig"
		msg = "Auf die Festplatte „" + d.Label + "“ wurden nicht alle Server gesichert, es fehlen: " + missed + ". Bitte leiten Sie diese Nachricht an Ihren IT-Betreuer weiter."
	}
	if r.UnmountOnDone && canPull {
		if missed == "" {
			title = "USB-Sicherung fertig – Festplatte „" + d.Label + "“ kann abgezogen werden"
		}
		msg += " Sie können die Festplatte jetzt abziehen und an einem sicheren Ort aufbewahren, am besten außer Haus."
	}
	if missed != "" && len(problems) == 0 {
		c.EventDetails("warning", rotationSource, title, msg, det)
		return
	}
	if len(problems) > 0 {
		det.Status, det.Log = "warning", problems
		if !canPull {
			title = "USB-Sicherung auf „" + d.Label + "“ fertig – bitte noch nicht abziehen"
			msg = "Die Daten wurden auf die Festplatte „" + d.Label + "“ gesichert, sie konnte danach aber nicht sicher getrennt werden. " +
				"Bitte ziehen Sie die Festplatte noch nicht ab und leiten Sie diese Nachricht an Ihren IT-Betreuer weiter."
			if missed != "" {
				msg += " Außerdem wurden nicht alle Server gesichert, es fehlen: " + missed + "."
			}
		} else {
			msg += " Beim Aufräumen der Festplatte gab es ein Problem; bitte leiten Sie diese Nachricht an Ihren IT-Betreuer weiter."
		}
		c.EventDetails("warning", rotationSource, title, msg, det)
		return
	}
	c.EventDetails("info", rotationSource, title, msg, det)
}

// storeDirScript checks that a removable datastore is the folder of its own disk before the
// appliance cleans it up or backs up onto it. Whoever holds a disk away from the appliance can
// change its filesystem; a link could otherwise send the cleanup (prune, GC) or a backup into
// another datastore of the server. So it checks where the mount point comes from: every mount
// on it must be the disk of the datastore (its UUID) and either the datastore's folder on that
// disk, bound there by PBS 4 (then the mount point is the datastore), or the whole disk (then
// the datastore is the folder below it). A link to another disk changes the UUID, a link within
// the disk the bound folder; both are refused. Then the folder and its chunk store must be real
// directories on that filesystem, nothing else mounted below it and no link in its backup tree.
// Arguments: mount point, folder relative to the disk, UUID of the disk, the bound folder as
// findmnt -r writes it. Prints "PK95-DIR <folder>"; exit 3 with the reason when something is wrong.
const storeDirScript = `# pk95-store-dir
mp=$1 rel=$2 uuid=$3 want=$4
fail() { echo "$1"; exit 3; }
[ -n "$uuid" ] || fail "die Kennung der Platte ist nicht bekannt"
[ "$(realpath -e -- "$mp" 2>/dev/null)" = "$mp" ] || fail "der Einhängepunkt fehlt oder ist ein Verweis"
mounts=$(findmnt -rn -o UUID,FSROOT --mountpoint "$mp" 2>/dev/null)
[ -n "$mounts" ] || fail "nicht eingehängt"
lower() { printf '%s' "$1" | tr 'A-F' 'a-f'; }
layout=
while read -r u root; do
	[ -n "$root" ] || fail "Kennung oder Ordner der eingehängten Platte nicht lesbar"
	[ "$(lower "$u")" = "$(lower "$uuid")" ] || fail "an $mp ist eine andere Platte eingehängt"
	if [ "$root" = "$want" ]; then l=folder; elif [ "$root" = "/" ]; then l=disk; else fail "an $mp ist ein anderer Ordner der Platte eingebunden"; fi
	[ -z "$layout" ] || [ "$layout" = "$l" ] || fail "an $mp ist mehrfach Verschiedenes eingehängt"
	layout=$l
done <<EOF
$mounts
EOF
dir=$mp
[ "$layout" = folder ] || [ -z "$rel" ] || dir=$mp/$rel
[ -d "$dir" ] && [ ! -L "$dir" ] || fail "der Datastore-Ordner fehlt oder ist ein Verweis"
[ "$(realpath -e -- "$dir")" = "$dir" ] || fail "der Datastore-Ordner führt über einen Verweis woandershin"
dev=$(stat -c %d -- "$mp")
for p in "$dir" "$dir/.chunks"; do
	[ -e "$p" ] || [ -L "$p" ] || continue
	[ ! -L "$p" ] || fail "$p ist ein Verweis"
	[ "$(stat -c %d -- "$p")" = "$dev" ] || fail "$p liegt nicht auf der Platte"
done
sub=$(findmnt -rn -o TARGET | while read -r t; do case "$t" in ("$mp"/*) echo "$t";; esac; done)
[ -z "$sub" ] || fail "unter dem Datastore ist etwas anderes eingehängt: $sub"
l=$(find "$dir" -path "$dir/.chunks" -prune -o -type l -print -quit 2>/dev/null)
[ -z "$l" ] || fail "Verweis im Datastore: $l"
if [ -d "$dir/.chunks" ]; then
	l=$(find "$dir/.chunks" -mindepth 1 -maxdepth 1 -type l -print -quit 2>/dev/null)
	[ -z "$l" ] || fail "Verweis im Datastore: $l"
fi
echo "PK95-DIR $dir"
`

// findmntEscape writes a path as findmnt -r does: space, tab, newline and backslash as \xHH.
func findmntEscape(p string) string {
	var b strings.Builder
	for _, r := range p {
		switch r {
		case ' ', '\t', '\n', '\\':
			fmt.Fprintf(&b, "\\x%02x", r)
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

// checkStoreDir makes sure a removable datastore is the folder of its own disk before the
// appliance cleans it up or backs up onto it (see storeDirScript) and returns that folder on the
// server. Other datastores pass with their configured path. An error means: do not touch it –
// the folder is wrong, or it could not be checked (no shell: then dir is "").
func (c *Core) checkStoreDir(ctx context.Context, pbs *prox.PBS, serverID, store string) (string, error) {
	cfgs, err := pbs.Datastores(ctx)
	if err != nil {
		return "", fmt.Errorf("Datastore-Ordner nicht geprüft: %w", err)
	}
	var cfg *prox.DatastoreConfig
	for i := range cfgs {
		if cfgs[i].Name == store {
			cfg = &cfgs[i]
		}
	}
	if cfg == nil {
		return "", fmt.Errorf("Datastore %s gibt es auf dem Server nicht mehr", store)
	}
	if cfg.BackingDevice == "" {
		return cfg.Path, nil // not on a removable disk
	}
	srv, err := c.Server(serverID)
	if err != nil {
		return "", err
	}
	run, err := c.Runner(srv)
	if err != nil {
		// Without a way onto the server the check cannot run. Cleaning up as before is the
		// lesser evil: skipping it would let the disk fill up on every copy.
		log.Printf("datastore %s on %s: folder not checked (no SSH access): %v", store, srv.Name, err)
		return "", nil
	}
	rel := strings.Trim(path.Clean("/"+cfg.Path), "/")
	out, err := run.Run(ctx, "sh", "-c", storeDirScript, "sh", "/mnt/datastore/"+store, rel, cfg.BackingDevice, findmntEscape("/"+rel))
	if err != nil {
		if why := strings.TrimSpace(out); why != "" {
			return "", fmt.Errorf("Datastore-Ordner auf der Platte stimmt nicht: %s", notify.TruncateRunes(why, 300))
		}
		return "", fmt.Errorf("Datastore-Ordner auf der Platte nicht geprüft: %w", err)
	}
	for _, line := range strings.Split(out, "\n") {
		if d, ok := strings.CutPrefix(strings.TrimSpace(line), "PK95-DIR "); ok {
			return d, nil
		}
	}
	return "", errors.New("Datastore-Ordner auf der Platte nicht geprüft: keine Antwort")
}

func (c *Core) prune(ctx context.Context, pbs *prox.PBS, store string, r Rotation) error {
	// The copy job writes the source namespace into the root namespace of the disk (no
	// "ns" on the job), so the disk is cleaned up from its root, whatever SourceNS is.
	upid, err := pbs.PruneDatastore(ctx, store, "", rotKeep(r))
	if err != nil {
		return err
	}
	_, err = pbs.WaitTask(ctx, upid, 2*time.Hour)
	return err
}

// RunRotationDisk copies onto a disk now: mount it (which starts the job when run-on-mount
// is set) or run the job directly when it is already mounted.
func (c *Core) RunRotationDisk(ctx context.Context, r Rotation, d RotDisk) error {
	if r.Direct() {
		return c.runDirect(ctx, r, d)
	}
	pbs, _, err := c.PBS(r.ServerID)
	if err != nil {
		return err
	}
	usage, err := pbs.Usage(ctx)
	if err != nil {
		return err
	}
	mounted := false
	for _, u := range usage {
		if u.Store == d.Store {
			mounted = u.MountStatus == "mounted" || u.MountStatus == "nonremovable"
		}
	}
	key := rtKey(r, d)
	rt := c.runtime(key)
	c.mu.Lock()
	rt.DoneAt = 0
	c.mu.Unlock()
	if !mounted {
		upid, err := pbs.Mount(ctx, d.Store)
		if err != nil {
			return fmt.Errorf("Platte %s einhängen: %w (steckt sie?)", d.Label, err)
		}
		if _, err := pbs.WaitTask(ctx, upid, 5*time.Minute); err != nil {
			return fmt.Errorf("Platte %s einhängen: %w", d.Label, err)
		}
		if r.RunOnMount && !c.copyOwnerPending(r, d) {
			c.RequestRefresh()
			return nil
		}
	}
	c.handOverForCopy(ctx, pbs, r, d)
	err = pbs.RunJob(ctx, "sync", r.SyncJobID(d))
	c.RequestRefresh()
	return err
}

// EjectRotationDisk unmounts a disk so it can be pulled.
func (c *Core) EjectRotationDisk(ctx context.Context, r Rotation, d RotDisk) error {
	pbs, _, err := c.PBS(r.ServerID)
	if err != nil {
		return err
	}
	if err := c.unmountStore(ctx, pbs, d.Store); err != nil {
		return err
	}
	rt := c.runtime(rtKey(r, d))
	c.mu.Lock()
	rt.DoneAt = time.Now().Unix()
	if rt.LastOK > rt.DoneAt {
		rt.DoneAt = rt.LastOK
	}
	c.mu.Unlock()
	c.saveRuntime(rtKey(r, d), rt)
	c.RequestRefresh()
	return nil
}

// scheduleRotations runs the daily copies and swap reminders (called every minute).
func (c *Core) scheduleRotations(ctx context.Context, states []RotationState, now time.Time) {
	for _, st := range states {
		r := st.Rotation
		if !r.Direct() && c.copyDue(r, now) {
			for _, d := range st.Disks {
				if !d.Present || d.Running || d.Phase != "" {
					continue
				}
				if err := c.RunRotationDisk(ctx, r, d.RotDisk); err != nil {
					c.EventDetails("warning", rotationSource, "Geplante USB-Sicherung konnte nicht starten",
						"Um "+r.Time+" Uhr sollte auf die Festplatte „"+d.Label+"“ gesichert werden, das hat nicht geklappt. "+
							"Bitte prüfen Sie, ob die Festplatte richtig angeschlossen ist. Hilft das nicht, leiten Sie diese Nachricht an Ihren IT-Betreuer weiter.",
						&notify.Details{Status: "warning", Link: "/wechselplatten", Log: []string{err.Error()}})
				}
			}
		}
		if !r.Direct() {
			if pbs, _, err := c.PBS(r.ServerID); err == nil {
				for _, d := range st.Disks {
					// the copy that did not start on mounting (see syncParams) starts now
					if d.Mounted && !d.Running && d.Phase == "" && c.handOverForCopy(ctx, pbs, r, d.RotDisk) && r.RunOnMount {
						_ = pbs.RunJob(ctx, "sync", r.SyncJobID(d.RotDisk))
					}
				}
			}
		}
		c.checkPlan(r, st, now)
		c.checkRotationSpace(ctx, r, st, now)
		c.checkUnplugged(ctx, r, st, now)
		c.remind(r, st, now)
	}
}

// copyGrace is how late after its time the daily copy may still start: covers a monitor
// tick that came late or a restart of the appliance around that time.
const copyGrace = 15 * time.Minute

// copyDue reports once a day, at the set's copy time, that the daily copy is due for the
// disks plugged in right then. Missed times are not caught up: a disk plugged in later gets
// its copy at the next time (or at once when "beim Anstecken kopieren" is on, which PBS
// handles via run-on-mount).
func (c *Core) copyDue(r Rotation, now time.Time) bool {
	if r.Time == "" {
		return false
	}
	at := dayAt(now, r.Time)
	if now.Unix() < at {
		return false
	}
	key := "rotcopy:" + r.ID
	day := now.Format("2006-01-02")
	var last string
	_ = c.St.GetSetting(key, &last)
	if last == day {
		return false
	}
	_ = c.St.SetSetting(key, day)
	return now.Unix()-at <= int64(copyGrace/time.Second)
}

func dayAt(now time.Time, hhmm string) int64 {
	t, err := time.ParseInLocation("15:04", hhmm, now.Location())
	if err != nil {
		return 0
	}
	return time.Date(now.Year(), now.Month(), now.Day(), t.Hour(), t.Minute(), 0, 0, now.Location()).Unix()
}

// remind warns once a day about overdue copies and disks that were not plugged in for long.
func (c *Core) remind(r Rotation, st RotationState, now time.Time) {
	if now.Hour() < 9 {
		return
	}
	key := "remind:" + r.ID
	var last string
	_ = c.St.GetSetting(key, &last)
	day := now.Format("2006-01-02")
	if last == day {
		return
	}
	var msgs []string
	var rows []notify.Row
	var labels []string
	for _, d := range st.Disks {
		labels = append(labels, "„"+d.Label+"“")
		row := notify.Row{Kind: "USB", ID: d.Label, Status: "ok", Info: "zuletzt gesichert am " + fmtWhen(d.LastOK)}
		if d.LastOK == 0 {
			row.Info = "noch nie benutzt"
		}
		if d.Stale {
			row.Status = "warning"
			msgs = append(msgs, "Die Festplatte „"+d.Label+"“ war schon lange nicht mehr angeschlossen. Bitte verwenden Sie sie beim nächsten Wechsel wieder, damit auch sie aktuell ist.")
		}
		rows = append(rows, row)
	}
	if st.Overdue {
		last := "Die letzte USB-Sicherung ist vom " + fmtWhen(st.LastCopy) + "."
		if st.LastCopy == 0 {
			last = "Auf die Festplatten wurde noch nie gesichert."
		}
		msgs = append([]string{last + " Bitte schließen Sie eine der Festplatten (" + strings.Join(labels, ", ") + ") an, damit wieder gesichert wird."}, msgs...)
	}
	if len(msgs) == 0 {
		return
	}
	_ = c.St.SetSetting(key, day)
	title := "Erinnerung: Bitte USB-Festplatte wechseln"
	if !st.Overdue {
		title = "Erinnerung: Eine USB-Festplatte wurde lange nicht benutzt"
	}
	c.EventDetails("warning", rotationSource, title, strings.Join(msgs, "\n\n"),
		&notify.Details{Status: "warning", RowsTitle: "Ihre USB-Festplatten", Rows: rows, Link: "/wechselplatten"})
}

// PrepareDisk wipes a disk and creates a removable datastore on it.
func (c *Core) PrepareDisk(ctx context.Context, serverID, disk, store, fs string, removable bool) error {
	pbs, _, err := c.PBS(serverID)
	if err != nil {
		return err
	}
	if fs != "xfs" {
		fs = "ext4"
	}
	disks, err := pbs.Disks(ctx)
	if err != nil {
		return err
	}
	var found *prox.Disk
	for i := range disks {
		if disks[i].Name == disk {
			found = &disks[i]
		}
	}
	if found == nil {
		return errors.New("Platte " + disk + " nicht gefunden")
	}
	for _, p := range found.Partitions {
		if p.Mounted {
			return fmt.Errorf("auf %s ist %s eingehängt – diese Platte wird benutzt", disk, p.Name)
		}
	}
	// A removable datastore that is not mounted right now still lives on the disk.
	if cfgs, err := pbs.Datastores(ctx); err == nil {
		for _, cfg := range cfgs {
			for _, p := range found.Partitions {
				if cfg.BackingDevice != "" && strings.EqualFold(cfg.BackingDevice, p.UUID) {
					return fmt.Errorf("auf %s liegt der Wechsel-Datastore %s – diese Platte wird nicht gelöscht", disk, cfg.Name)
				}
			}
		}
	}
	if found.Used != "unused" {
		if err := pbs.WipeDisk(ctx, disk); err != nil {
			return fmt.Errorf("Platte löschen: %w", err)
		}
	}
	if err := pbs.CreateDirectoryStore(ctx, disk, store, fs, removable); err != nil {
		return fmt.Errorf("Datastore anlegen: %w", err)
	}
	kind := "Datastore"
	if removable {
		kind = "Wechsel-Datastore"
	}
	c.Event("info", "Platten", "Platte vorbereitet", fmt.Sprintf("%s (%s) ist jetzt der %s %s.", disk, DiskLabel(DiskHealth{Vendor: strings.TrimSpace(found.Vendor), Model: strings.TrimSpace(found.Model), Disk: disk}), kind, store))
	return nil
}

// rotationSource names the USB rotation in events and mails (readers are customers).
const rotationSource = "USB-Sicherung"

// fmtWhen renders a time for readers: "10.11.2026 um 05:44 Uhr".
func fmtWhen(ts int64) string {
	if ts == 0 {
		return "noch nie"
	}
	return time.Unix(ts, 0).Format("02.01.2006 um 15:04 Uhr")
}

// durationText is the total time, with the copy part when the rest (cleaning up, freeing
// space, unmounting) took noticeably long: "1 Std. 29 Min. (davon Kopie 1 Std. 27 Min.)".
func durationText(total, copySecs int64) string { return durationTextOf(total, copySecs, "Kopie") }

// durationTextOf is durationText with another name for the main part ("Sicherung").
func durationTextOf(total, partSecs int64, part string) string {
	if total < 0 {
		total = 0
	}
	t := humanDuration(total)
	if partSecs > 0 && total-partSecs >= 60 {
		t += " (davon " + part + " " + humanDuration(partSecs) + ")"
	}
	return t
}

// copiedFact describes how much a sync task copied: "487,49 GiB mit durchschnittlich 96 MiB/s".
func copiedFact(s prox.SyncSummary) (notify.Fact, bool) {
	switch {
	case !s.Found:
		return notify.Fact{}, false
	case s.NoNew:
		return notify.Fact{Label: "Kopiert", Value: "nichts Neues – der neueste Stand war schon auf der Festplatte"}, true
	}
	v := strings.Replace(s.Amount, ".", ",", 1)
	if r := strings.Fields(s.Rate); len(r) == 2 {
		if f, err := strconv.ParseFloat(r[0], 64); err == nil {
			v += fmt.Sprintf(" mit durchschnittlich %.0f %s", f, r[1])
		}
	} else if s.Rate != "" {
		v += " mit durchschnittlich " + s.Rate
	}
	return notify.Fact{Label: "Kopiert", Value: v}, true
}

// diskFact names a USB disk in the facts of a message.
func diskFact(d RotDisk) notify.Fact {
	return notify.Fact{Label: "Festplatte", Value: "„" + d.Label + "“"}
}

// ForgetRotation removes what the appliance kept about a set that is deleted.
func (c *Core) ForgetRotation(r Rotation) {
	for _, k := range []string{"directwarn:", "usbspace-day:", "usbspace-warned:", "rotcopy:", "remind:"} {
		_ = c.St.DeleteSetting(k + r.ID)
	}
	for _, p := range []string{"directproblem:", "plan:"} {
		_ = c.St.DeleteSettingsPrefix(p + r.ID + ":")
	}
	for _, d := range r.Disks {
		c.ForgetRotationDisk(r, d)
	}
}

// ForgetRotationDisk removes the state of a disk that left its set.
func (c *Core) ForgetRotationDisk(r Rotation, d RotDisk) {
	key := rtKey(r, d)
	_ = c.St.DeleteSetting("rt:" + key)
	c.mu.Lock()
	delete(c.rotRT, key)
	c.mu.Unlock()
}
