package core

import (
	"context"
	"errors"
	"fmt"
	"log"
	"regexp"
	"strings"
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
)

// Damaged rotation disks: when a copy fails because files on the disk can no longer be read
// (owner files with garbage, checksum or I/O errors), the disk is marked damaged. "Neu
// aufsetzen" formats it, creates the removable datastore again under the same name, copies
// everything anew and then reads it all back after unmounting and mounting again, so that a
// broken USB enclosure shows up. Sets that keep only the newest backup on the disk can do this
// on their own.

var damageRe = regexp.MustCompile(`(?i)did not contain valid utf-8|not a valid user id|structure needs cleaning|input/output error|bad message|efsbadcrc|checksum|corrupt|read-only file system`)

// damageOf returns the first log line that points to a damaged filesystem ("" = none).
func damageOf(lines []prox.TaskLine) string {
	for _, l := range lines {
		if damageRe.MatchString(l.T) {
			t := l.T
			// "2026-11-12T22:30:23+01:00: [vm/101]: …" → without the time stamp
			if i := strings.Index(t, ": "); i > 0 && i < 30 && strings.Contains(t[:i], "T") {
				t = t[i+2:]
			}
			return notify.TruncateRunes(t, 300)
		}
	}
	return ""
}

// SingleCopy reports whether the disks keep only the newest backup of each guest, so that
// formatting one loses nothing that is not on the source anyway.
func (r Rotation) SingleCopy() bool {
	return r.TransferLast == 1 && r.KeepLast == 1 && r.KeepDaily == 0 && r.KeepWeekly == 0 && r.KeepMonthly == 0
}

const autoRepairPause = 12 * time.Hour

// noteDamage marks a disk damaged after a failed copy and, if the set allows it, starts the
// repair. Returns the text for the notification.
func (c *Core) noteDamage(r Rotation, d RotDisk, rt *diskRuntime, info string) string {
	key := rtKey(r, d)
	c.mu.Lock()
	rt.Damaged = info
	failedBefore := rt.RepairFailed
	recent := time.Since(time.Unix(rt.RepairAt, 0)) < autoRepairPause
	held := rt.RepairHeld
	c.mu.Unlock()
	c.saveRuntime(key, rt)
	msg := "Die Daten auf der Festplatte „" + d.Label + "“ lassen sich nicht mehr richtig lesen – das Dateisystem auf der Platte ist beschädigt. "
	switch {
	case failedBefore:
		return msg + "Schon nach dem letzten Neuaufsetzen war die Platte fehlerhaft: Bitte USB-Gehäuse, Kabel oder Platte tauschen."
	case r.AutoRepair && r.SingleCopy() && held != "":
		return msg + "Automatisch neu aufgesetzt wird sie nicht: " + held
	case r.AutoRepair && r.SingleCopy() && !recent:
		go func() {
			// The work that found the damage still holds the disk: wait until it lets go.
			for i := 0; i < 1800; i++ {
				c.mu.Lock()
				busy := c.rotBusy[key]
				c.mu.Unlock()
				if !busy {
					break
				}
				time.Sleep(time.Second)
			}
			// Formatting must lose nothing and must hit the right disk: first prove that the
			// backups on the source are sound (else the error came from there) and that the
			// disk holds no backup the source does not have.
			if why := c.autoRepairBlocked(context.Background(), r, d); why != "" {
				c.mu.Lock()
				rt.RepairHeld = why
				c.mu.Unlock()
				c.saveRuntime(key, rt)
				c.EventDetails("critical", rotationSource, "Festplatte „"+d.Label+"“ nicht automatisch neu aufgesetzt",
					why+" Die Platte bleibt unverändert. Bitte die Ursache prüfen; „Neu aufsetzen“ unter Wechselplatten formatiert sie, wenn das gewollt ist.",
					&notify.Details{Status: "error", Link: "/wechselplatten", Facts: []notify.Fact{diskFact(d)}})
				return
			}
			if err := c.RebuildDisk(context.Background(), r, d, true); err != nil {
				c.EventDetails("critical", rotationSource, "Festplatte „"+d.Label+"“ konnte nicht neu aufgesetzt werden", err.Error(),
					&notify.Details{Status: "error", Link: "/wechselplatten"})
			}
		}()
		return msg + "Die Appliance prüft jetzt die Sicherungen auf dem Backup-Server und ob auf der Platte nichts liegt, was es nur dort gibt. Ist beides in Ordnung, setzt sie die Platte automatisch neu auf und wiederholt die Sicherung. Bitte die Platte angeschlossen lassen."
	case r.AutoRepair && r.SingleCopy():
		return msg + "Sie wurde vor kurzem schon automatisch neu aufgesetzt; bitte USB-Gehäuse, Kabel oder Platte prüfen."
	}
	return msg + "Empfehlung: unter Wechselplatten „Neu aufsetzen“ wählen. Die Platte wird neu formatiert und neu befüllt; die Sicherungen auf dem Backup-Server bleiben erhalten."
}

// RebuildDisk formats a rotation disk and fills it anew. It returns once the copy has been
// started; the check afterwards runs in the aftercare.
func (c *Core) RebuildDisk(ctx context.Context, r Rotation, d RotDisk, auto bool) error {
	key := rtKey(r, d)
	if !c.tryBusy(key) {
		return errors.New("Für diese Platte läuft gerade etwas.")
	}
	rt := c.runtime(key)
	err := c.rebuildDisk(ctx, r, d, rt, auto)
	c.setPhase(key, rt, "")
	c.doneBusy(key)
	if err != nil {
		return err
	}
	// Copy now (mounting starts the job when "beim Anstecken kopieren" is on).
	if err := c.RunRotationDisk(ctx, r, d); err != nil {
		return fmt.Errorf("Kopie starten: %w", err)
	}
	return nil
}

func (c *Core) rebuildDisk(ctx context.Context, r Rotation, d RotDisk, rt *diskRuntime, auto bool) error {
	key := rtKey(r, d)
	pbs, _, err := c.PBS(r.ServerID)
	if err != nil {
		return err
	}
	c.setPhase(key, rt, "rebuilding")
	cfgs, err := pbs.Datastores(ctx)
	if err != nil {
		return err
	}
	uuid := ""
	for _, cfg := range cfgs {
		if cfg.Name == d.Store {
			uuid = cfg.BackingDevice
		}
	}
	c.mu.Lock()
	pending := rt.Rebuild
	c.mu.Unlock()
	if uuid == "" && (pending == nil || storeExists(cfgs, d.Store)) {
		return fmt.Errorf("%s ist kein Wechsel-Datastore auf dem Backup-Server", d.Store)
	}
	disks, err := pbs.Disks(ctx)
	if err != nil {
		return err
	}
	var disk prox.Disk
	fs := "ext4"
	if uuid == "" {
		// An earlier rebuild took the datastore out and then failed: only the disk it was
		// confirmed for is formatted, and only if exactly that disk is plugged in.
		if disk, err = pending.find(disks, d.Label); err != nil {
			return err
		}
		fs = pending.FS
	} else {
		for _, dk := range disks {
			for _, p := range dk.Partitions {
				if strings.EqualFold(p.UUID, uuid) {
					disk = dk
					if p.Filesystem == "xfs" {
						fs = "xfs"
					}
				}
			}
		}
		if disk.Name == "" {
			return fmt.Errorf("Die Festplatte „%s“ ist nicht angeschlossen.", d.Label)
		}
		if us, err := pbs.Usage(ctx); err == nil {
			for _, u := range us {
				if u.Store == d.Store && u.MountStatus == "mounted" {
					if err := c.unmountStore(ctx, pbs, d.Store); err != nil {
						return fmt.Errorf("Aushängen: %w", err)
					}
				}
			}
		}
		c.clearUnmountMode(ctx, pbs, d.Store)
		c.noteRebuildTarget(key, rt, disk, fs)
		if err := pbs.DeleteDatastore(ctx, d.Store, false); err != nil {
			return fmt.Errorf("Datastore aus der Konfiguration nehmen: %w", err)
		}
	}
	if err := c.PrepareDisk(ctx, r.ServerID, disk.Name, d.Store, fs, true); err != nil {
		return err
	}
	c.noteRebuildTarget(key, rt, prox.Disk{}, "")
	if err := c.ApplyRotation(ctx, r); err != nil {
		return fmt.Errorf("Kopierjob anlegen: %w", err)
	}
	c.mu.Lock()
	rt.Damaged, rt.RepairAt, rt.VerifyNext, rt.VerifyWhy, rt.DoneAt, rt.RepairHeld = "", time.Now().Unix(), true, "rebuild", 0, ""
	// A new disk: failures of the old one are history.
	rt.LastFail, rt.LastError, rt.Missed = 0, "", ""
	rt.DamageSeen = rt.SeenUPID // the old failed run is dealt with
	c.mu.Unlock()
	c.saveRuntime(key, rt)
	how := "Auf Wunsch"
	if auto {
		how = "Automatisch"
	}
	c.EventDetails("info", rotationSource, "Festplatte „"+d.Label+"“ neu aufgesetzt",
		how+" wurde die Platte neu formatiert. Jetzt wird sie neu befüllt und danach vollständig zurückgelesen, um zu prüfen, ob sie zuverlässig speichert.",
		&notify.Details{Status: "ok", Link: "/wechselplatten", Facts: []notify.Fact{diskFact(d),
			{Label: "Gerät", Value: strings.TrimSpace(disk.Vendor+" "+disk.Model) + " (" + disk.Name + ")"}}})
	return nil
}

// rebuildTarget is a disk a rebuild or takeover was confirmed for (see diskRuntime.Rebuild).
type rebuildTarget struct {
	Disk   string `json:"disk"` // sde
	Serial string `json:"serial,omitempty"`
	WWN    string `json:"wwn,omitempty"`
	Vendor string `json:"vendor,omitempty"`
	Model  string `json:"model,omitempty"`
	Size   int64  `json:"size"`
	FS     string `json:"fs"`
}

// noteRebuildTarget remembers the disk before its datastore is taken out (an empty disk
// forgets it: the new datastore exists).
func (c *Core) noteRebuildTarget(key string, rt *diskRuntime, disk prox.Disk, fs string) {
	var t *rebuildTarget
	if disk.Name != "" {
		t = &rebuildTarget{Disk: disk.Name, Serial: disk.Serial, WWN: disk.WWN, Vendor: strings.TrimSpace(disk.Vendor),
			Model: strings.TrimSpace(disk.Model), Size: disk.Size, FS: fs}
	}
	c.mu.Lock()
	rt.Rebuild = t
	c.mu.Unlock()
	c.saveRuntime(key, rt)
}

// find is the plugged-in disk that is the remembered one: by serial number or WWN where
// the disk has one, otherwise by device name, maker, model and size. Anything else – the
// disk gone, another disk in its place, two that fit – is refused.
func (t *rebuildTarget) find(disks []prox.Disk, label string) (prox.Disk, error) {
	var hits []prox.Disk
	for _, dk := range disks {
		same := dk.Size == t.Size && strings.TrimSpace(dk.Vendor) == t.Vendor && strings.TrimSpace(dk.Model) == t.Model
		switch {
		case t.Serial != "":
			same = same && dk.Serial == t.Serial
		case t.WWN != "":
			same = same && dk.WWN == t.WWN
		default:
			same = same && dk.Name == t.Disk
		}
		if same {
			hits = append(hits, dk)
		}
	}
	what := strings.TrimSpace(t.Vendor + " " + t.Model)
	if t.Serial != "" {
		what += ", Seriennummer " + t.Serial
	}
	switch len(hits) {
	case 1:
		return hits[0], nil
	case 0:
		return prox.Disk{}, fmt.Errorf("Die Festplatte „%s“ (%s), für die das Neuaufsetzen bestätigt wurde, ist nicht angeschlossen – es wird keine andere Platte formatiert.", label, what)
	}
	return prox.Disk{}, fmt.Errorf("Die Festplatte „%s“ (%s) lässt sich nicht eindeutig erkennen – es wird nichts formatiert.", label, what)
}

// checkRebuilt reads a freshly filled disk back from the disk itself: unmount, mount (without
// starting the copy job again), verify everything. bad is what the check found wrong; err
// means the check could not be done (busy mount, unreachable server …): that says nothing
// about the disk and must not count as damage.
func (c *Core) checkRebuilt(ctx context.Context, pbs *prox.PBS, r Rotation, d RotDisk, rt *diskRuntime) (bad string, err error) {
	key := rtKey(r, d)
	c.setPhase(key, rt, "verifying")
	// The copy job does not start on mount while the disk is read back; afterwards it does
	// again – also when the check was started before a restart of the appliance.
	defer c.restoreRunOnMount(context.WithoutCancel(ctx), r)
	c.mu.Lock()
	upid := rt.VerifyUPID
	c.mu.Unlock()
	if upid != "" {
		// Started before a restart of the appliance: wait for that check.
		return verifyResult(ctx, pbs, upid)
	}
	job := r.SyncJobID(d)
	if r.RunOnMount {
		_ = pbs.UpdateJob(ctx, "sync", job, prox.Params{"run-on-mount": false})
	}
	if err := c.unmountStore(ctx, pbs, d.Store); err != nil {
		return "", fmt.Errorf("Aushängen vor dem Zurücklesen: %w", err)
	}
	mupid, err := pbs.Mount(ctx, d.Store)
	if err != nil {
		return "", fmt.Errorf("Wieder einhängen: %w", err)
	}
	if _, err := pbs.WaitTask(ctx, mupid, 5*time.Minute); err != nil {
		return "", fmt.Errorf("Wieder einhängen: %w", err)
	}
	upid, err = pbs.VerifyAll(ctx, d.Store)
	if err != nil {
		return "", fmt.Errorf("Prüfung starten: %w", err)
	}
	c.mu.Lock()
	rt.VerifyUPID = upid
	c.mu.Unlock()
	c.saveRuntime(key, rt)
	return verifyResult(ctx, pbs, upid)
}

// verifyResult waits for a verification. bad is what it found wrong; err means its result
// could not be read (server unreachable, still running at the time limit).
func verifyResult(ctx context.Context, pbs *prox.PBS, upid string) (bad string, err error) {
	st, err := pbs.WaitTask(ctx, upid, 24*time.Hour)
	if err == nil {
		return "", nil
	}
	if st.Status != "stopped" {
		return "", err // no result yet
	}
	if lines, lerr := pbs.TaskLog(ctx, upid); lerr == nil {
		if info := damageOf(lines); info != "" {
			return info, nil
		}
	}
	if st.ExitStatus != "" {
		return st.ExitStatus, nil
	}
	return err.Error(), nil
}

// currentRotation returns the stored version of a set (it may have changed while a long
// check ran); ok is false when the set is gone (or cannot be read).
func (c *Core) currentRotation(r Rotation) (Rotation, bool) {
	x, err := c.Rotation(r.ID)
	if err != nil || x.ID != r.ID {
		return r, false
	}
	return x, true
}

// restoreRunOnMount turns "copy on plug-in" back on after a check that switched it off,
// following the stored version of the set (nothing when the set was removed meanwhile).
func (c *Core) restoreRunOnMount(ctx context.Context, r Rotation) {
	cur, ok := c.currentRotation(r)
	if !ok || !cur.RunOnMount {
		return
	}
	if err := c.ApplyRotation(ctx, cur); err != nil {
		log.Printf("rotation %s: Kopieren beim Anstecken nicht wieder eingeschaltet: %v", cur.Name, err)
	}
}

// resumeRotations runs once after the start: work on a rotation disk that a restart of the
// appliance interrupted is picked up (a check still running on the Backup Server is waited
// for and evaluated) or released, so that no disk stays "busy" for ever.
func (c *Core) resumeRotations(ctx context.Context) {
	rots, err := c.Rotations()
	if err != nil {
		return
	}
	for _, r := range rots {
		for _, d := range r.Disks {
			key := rtKey(r, d)
			rt := c.runtime(key)
			c.mu.Lock()
			phase, since, vupid := rt.Phase, rt.PhaseSince, rt.VerifyUPID
			c.mu.Unlock()
			if phase == "" && vupid == "" {
				continue
			}
			pbs, _, err := c.PBS(r.ServerID)
			if err != nil {
				continue
			}
			if phase == "verifying" && vupid == "" {
				// Before this version the task was not remembered: find it on the server.
				if ts, err := pbs.Tasks(ctx, 200, false); err == nil {
					for _, t := range ts {
						if t.Type == "verify" && (t.WorkerID == d.Store || unescapeWorkerID(t.WorkerID) == d.Store) && t.StartTime >= since-120 {
							vupid = t.UPID
							break
						}
					}
				}
				if vupid != "" {
					c.mu.Lock()
					rt.VerifyUPID, rt.VerifyNext = vupid, true
					if rt.VerifyWhy == "" {
						rt.VerifyWhy = "rebuild"
						if rt.UnpluggedAt > rt.RepairAt {
							rt.VerifyWhy = "unplugged"
						}
					}
					c.mu.Unlock()
				}
			}
			if vupid == "" {
				c.setPhase(key, rt, "") // pruning, unmounting … cannot be resumed: release
				if phase == "verifying" {
					// The check had switched "copy on plug-in" off before it got going.
					c.restoreRunOnMount(ctx, r)
				}
				continue
			}
			c.saveRuntime(key, rt)
			c.aftercareWhenFree(ctx, pbs, r, d, rt)
		}
	}
}

// autoRepairBlocked tells why a disk must not be formatted on its own ("" = it may): the
// failed copy may come from damaged backups on the source, and the disk may hold the only copy
// of a backup (a guest deleted on the source since). Whatever cannot be proven blocks.
func (c *Core) autoRepairBlocked(ctx context.Context, r Rotation, d RotDisk) string {
	if r.Mode == "direct" {
		return "Auf einer Platte für direkte Sicherungen liegt jede Sicherung nur dort."
	}
	src, _, err := c.PBS(r.SourceServer)
	if err != nil {
		return "Der Backup-Server mit den Sicherungen ist nicht erreichbar: " + err.Error()
	}
	pbs, _, err := c.PBS(r.ServerID)
	if err != nil {
		return "Der Backup-Server der Platte ist nicht erreichbar: " + err.Error()
	}
	// 1. The source reads back without errors: then the copy failed on the disk.
	upid, err := src.VerifyAll(ctx, r.SourceStore)
	if err != nil {
		return "Die Sicherungen auf " + r.SourceStore + " ließen sich nicht prüfen: " + err.Error()
	}
	bad, err := verifyResult(ctx, src, upid)
	switch {
	case err != nil:
		return "Die Sicherungen auf " + r.SourceStore + " ließen sich nicht prüfen: " + err.Error()
	case bad != "":
		return "Die Prüfung der Sicherungen auf " + r.SourceStore + " hat Fehler gefunden (" + bad + ") – der Fehler liegt also nicht nur an der USB-Platte."
	}
	// 2. Everything on the disk is also on the source.
	have, err := strictSnapshots(ctx, src, r.SourceStore)
	if err != nil {
		return "Die Sicherungen auf " + r.SourceStore + " ließen sich nicht auflisten: " + err.Error()
	}
	on, err := strictSnapshots(ctx, pbs, d.Store)
	if err != nil {
		return "Was auf der Platte liegt, ließ sich nicht auflisten: " + err.Error()
	}
	key := func(s prox.Snapshot) string { return s.Type + "/" + s.ID + "/" + fmt.Sprint(s.Time) }
	known := map[string]bool{}
	for _, s := range have {
		known[key(s)] = true
	}
	var only []string
	for _, s := range on {
		if !known[key(s)] {
			only = append(only, s.Type+"/"+s.ID+" vom "+time.Unix(s.Time, 0).Format("02.01.2006 15:04"))
		}
	}
	if len(only) > 0 {
		list := only
		if len(list) > 5 {
			list = append(list[:5:5], "…")
		}
		return fmt.Sprintf("Auf der Platte liegen %d Sicherungen, die es auf %s nicht mehr gibt (%s).", len(only), r.SourceStore, strings.Join(list, ", "))
	}
	return ""
}

// strictSnapshots lists the snapshots of all namespaces of a datastore; unlike AllSnapshots it
// fails when any namespace cannot be read.
func strictSnapshots(ctx context.Context, pbs *prox.PBS, store string) ([]prox.Snapshot, error) {
	nss, err := pbs.Namespaces(ctx, store)
	if err != nil {
		return nil, err
	}
	var out []prox.Snapshot
	for _, ns := range nss {
		list, err := pbs.Snapshots(ctx, store, ns)
		if err != nil {
			return nil, err
		}
		out = append(out, list...)
	}
	return out, nil
}
