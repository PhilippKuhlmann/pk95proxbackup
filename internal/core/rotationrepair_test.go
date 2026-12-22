package core_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/prox"
)

// waitDisk polls the rotation state (which follows the copy jobs) until ok returns true.
func waitDisk(t *testing.T, c *core.Core, what string, ok func(core.DiskState) bool) core.DiskState {
	t.Helper()
	deadline := time.Now().Add(90 * time.Second)
	for {
		st := c.RotationStates(context.Background())[0].Disks[0]
		if ok(st) {
			return st
		}
		if time.Now().After(deadline) {
			t.Fatalf("%s: %+v", what, st)
		}
		time.Sleep(300 * time.Millisecond)
	}
}

func TestDamagedDiskRebuild(t *testing.T) {
	sd, vd := fake.SyncDuration, fake.VerifyDuration
	fake.SyncDuration, fake.VerifyDuration = time.Second, time.Second
	t.Cleanup(func() { fake.SyncDuration, fake.VerifyDuration = sd, vd })
	c := newCore(t)
	ctx := context.Background()
	rot, _ := c.Rotation("demo")
	rot.TransferLast, rot.KeepLast, rot.KeepWeekly = 1, 1, 0
	_ = c.St.Put(core.KindRotation, rot.ID, rot)
	disk := rot.Disks[0] // usb-a on sdc, plugged in

	// The files on the disk read back as garbage: the copy fails and the disk is marked.
	fake.Current.Local.SetCorrupt("usb-a", true)
	start := time.Now().Unix()
	if err := c.RunRotationDisk(ctx, rot, disk); err != nil {
		t.Fatal(err)
	}
	st := waitDisk(t, c, "copy should fail", func(d core.DiskState) bool { return d.LastFail >= start && d.Damaged != "" })
	if st.State != "error" || !strings.Contains(st.Damaged, "valid UTF-8") || strings.Contains(st.Damaged, "2026-") {
		t.Fatalf("damage: %+v", st)
	}
	if !strings.Contains(eventTitles(t, c), "fehlgeschlagen: Festplatte beschädigt") {
		t.Fatalf("damage not reported:\n%s", eventTitles(t, c))
	}

	// "Neu aufsetzen": formatted, filled anew, read back from the disk.
	if err := c.RebuildDisk(ctx, rot, disk, false); err != nil {
		t.Fatal(err)
	}
	st = waitDisk(t, c, "rebuilt disk should be ready", func(d core.DiskState) bool { return d.State == "ready" })
	if st.Damaged != "" || st.RepairFailed || st.LastOK < start || st.LastFail != 0 || st.LastError != "" {
		t.Fatalf("after rebuild: %+v", st)
	}
	titles := eventTitles(t, c)
	if !strings.Contains(titles, "Festplatte „Platte A (gerade Tage)“ neu aufgesetzt") {
		t.Fatalf("rebuild not reported:\n%s", titles)
	}
	evs, _ := c.St.Events(ctx, "", 0, 20)
	checked := false
	for _, e := range evs {
		if strings.Contains(e.Title, "fertig") && strings.Contains(string(e.Details), "zurückgelesen und in Ordnung") {
			checked = true
		}
	}
	if !checked {
		t.Fatal("the copy after the rebuild must be read back")
	}

	// A broken enclosure: the rebuilt disk is bad again when read back → no endless repairs.
	fake.Current.Local.SetBadEnclosure("sdc", true)
	if err := c.RebuildDisk(ctx, rot, disk, false); err != nil {
		t.Fatal(err)
	}
	st = waitDisk(t, c, "check should fail", func(d core.DiskState) bool { return d.RepairFailed && d.Phase == "" })
	if st.Damaged == "" || !strings.Contains(eventTitles(t, c), "speichert nicht zuverlässig") {
		t.Fatalf("bad enclosure: %+v\n%s", st, eventTitles(t, c))
	}
	// Even with automatic repair it is not formatted again.
	rot.AutoRepair = true
	_ = c.St.Put(core.KindRotation, rot.ID, rot)
	fails := strings.Count(eventTitles(t, c), "neu aufgesetzt")
	start = time.Now().Unix()
	if err := c.RunRotationDisk(ctx, rot, disk); err != nil {
		t.Fatal(err)
	}
	waitDisk(t, c, "copy should fail again", func(d core.DiskState) bool { return d.LastFail >= start })
	time.Sleep(2 * time.Second)
	if n := strings.Count(eventTitles(t, c), "neu aufgesetzt"); n != fails {
		t.Fatalf("formatted again although the enclosure is broken (%d → %d)", fails, n)
	}
}

// A failure from before the damage check (already seen) is looked at once, silently.
func TestDamageFoundInOldFailure(t *testing.T) {
	sd := fake.SyncDuration
	fake.SyncDuration = time.Second
	t.Cleanup(func() { fake.SyncDuration = sd })
	c := newCore(t)
	ctx := context.Background()
	rot, _ := c.Rotation("demo")
	fake.Current.Local.SetCorrupt("usb-a", true)
	start := time.Now().Unix()
	_ = c.RunRotationDisk(ctx, rot, rot.Disks[0])
	waitDisk(t, c, "copy should fail", func(d core.DiskState) bool { return d.LastFail >= start })
	// Forget the damage as an older version would not have noted it.
	key := "rt:demo/" + rot.Disks[0].Key
	var rt map[string]any
	_ = c.St.GetSetting(key, &rt)
	delete(rt, "damaged")
	_ = c.St.SetSetting(key, rt)
	c2 := core.New(c.St, c.DataDir, "test", c.Signer)
	c2.LocalRunner = c.LocalRunner
	before := strings.Count(eventTitles(t, c2), "beschädigt")
	st := c2.RotationStates(ctx)[0].Disks[0]
	if st.Damaged == "" {
		t.Fatalf("old failure not looked at: %+v", st)
	}
	if strings.Count(eventTitles(t, c2), "beschädigt") != before {
		t.Fatal("the old failure must not be reported again")
	}
}

func TestAutoRepair(t *testing.T) {
	sd, vd := fake.SyncDuration, fake.VerifyDuration
	fake.SyncDuration, fake.VerifyDuration = time.Second, time.Second
	t.Cleanup(func() { fake.SyncDuration, fake.VerifyDuration = sd, vd })
	c := newCore(t)
	ctx := context.Background()
	rot, _ := c.Rotation("demo")
	// Only allowed when the disk holds just the newest backup.
	rot.AutoRepair = true
	if errs := rot.Validate(); errs["auto_repair"] == "" {
		t.Fatal("auto repair must need a single copy")
	}
	rot.TransferLast, rot.KeepLast, rot.KeepWeekly = 1, 1, 0
	if errs := rot.Validate(); len(errs) > 0 {
		t.Fatal(errs)
	}
	_ = c.St.Put(core.KindRotation, rot.ID, rot)
	fake.Current.Local.SetCorrupt("usb-a", true)
	start := time.Now().Unix()
	if err := c.RunRotationDisk(ctx, rot, rot.Disks[0]); err != nil {
		t.Fatal(err)
	}
	// It fails, repairs itself, copies again and checks.
	st := waitDisk(t, c, "should repair itself", func(d core.DiskState) bool { return d.State == "ready" && d.LastOK > start })
	if st.Damaged != "" || st.RepairAt < start {
		t.Fatalf("auto repair: %+v", st)
	}
	if !strings.Contains(eventTitles(t, c), "Automatisch") && !strings.Contains(strings.Join(eventBodies(t, c), "\n"), "Automatisch wurde die Platte") {
		t.Fatalf("auto repair not reported:\n%s", eventTitles(t, c))
	}
}

func eventBodies(t *testing.T, c *core.Core) []string {
	t.Helper()
	evs, _ := c.St.Events(context.Background(), "", 0, 100)
	var out []string
	for _, e := range evs {
		out = append(out, e.Body)
	}
	return out
}

// The proxy holds the disk open (umount: target is busy): it is reloaded, the stuck
// maintenance mode is cleared, and the rebuild goes on.
func TestRebuildBusyDisk(t *testing.T) {
	sd, vd := fake.SyncDuration, fake.VerifyDuration
	fake.SyncDuration, fake.VerifyDuration = time.Second, time.Second
	t.Cleanup(func() { fake.SyncDuration, fake.VerifyDuration = sd, vd })
	c := newCore(t)
	ctx := context.Background()
	rot, _ := c.Rotation("demo")
	fake.Current.Local.SetBusy("usb-a", true)
	if err := c.RebuildDisk(ctx, rot, rot.Disks[0], false); err != nil {
		t.Fatalf("rebuild of a busy disk: %v", err)
	}
	if n := fake.Current.Local.Reloads(); n != 1 {
		t.Fatalf("proxy reloaded %d times", n)
	}
	st := waitDisk(t, c, "rebuilt disk should be ready", func(d core.DiskState) bool { return d.State == "ready" })
	if st.Damaged != "" {
		t.Fatalf("%+v", st)
	}
}

// A maintenance mode "unmount" left behind by a failed attempt does not block ejecting.
func TestEjectAfterStuckUnmount(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	rot, _ := c.Rotation("demo")
	srv, _ := c.Server("local")
	pbs := c.PBSClient(srv)
	fake.Current.Local.SetBusy("usb-a", true)
	if upid, err := pbs.Unmount(ctx, "usb-a"); err == nil {
		_, _ = pbs.WaitTask(ctx, upid, time.Minute)
	}
	fake.Current.Local.SetBusy("usb-a", false)
	if err := c.EjectRotationDisk(ctx, rot, rot.Disks[0]); err != nil {
		t.Fatalf("eject after a stuck unmount: %v", err)
	}
}

// A disk pulled while mounted is reported, the stale mount removed, and after the next copy
// the disk is read back.
func TestUnpluggedWhileMounted(t *testing.T) {
	sd, vd := fake.SyncDuration, fake.VerifyDuration
	fake.SyncDuration, fake.VerifyDuration = time.Second, time.Second
	t.Cleanup(func() { fake.SyncDuration, fake.VerifyDuration = sd, vd })
	c := newCore(t)
	ctx := context.Background()
	rot, _ := c.Rotation("demo")
	look := func() core.RotationState {
		st := c.RotationStates(ctx)[0]
		c.CheckUnpluggedForTest(ctx, rot, st, time.Now())
		return st
	}
	if st := look(); !st.Disks[0].Mounted || st.Disks[0].Orphan {
		t.Fatalf("disk A should be mounted: %+v", st.Disks[0])
	}
	disk, ok := fake.Current.Local.PullDisk("sdc")
	if !ok {
		t.Fatal("no sdc")
	}
	st := look()
	if !st.Disks[0].Orphan || st.Disks[0].Present {
		t.Fatalf("pulled disk: %+v", st.Disks[0])
	}
	if !strings.Contains(eventTitles(t, c), "wurde abgezogen, ohne ausgehängt zu werden") {
		t.Fatalf("not reported:\n%s", eventTitles(t, c))
	}
	look() // reported once
	if n := strings.Count(eventTitles(t, c), "ohne ausgehängt"); n != 1 {
		t.Fatalf("reported %d times", n)
	}
	waitDisk(t, c, "stale mount should be removed", func(d core.DiskState) bool { return !d.Mounted && !d.Orphan })
	// Plugged back in: copy, then read everything back.
	fake.Current.Local.PlugDisk(disk)
	start := time.Now().Unix()
	if err := c.RunRotationDisk(ctx, rot, rot.Disks[0]); err != nil {
		t.Fatal(err)
	}
	waitDisk(t, c, "copy and check", func(d core.DiskState) bool { return d.LastOK >= start && d.Phase == "" && !d.VerifyNext })
	evs, _ := c.St.Events(ctx, "", 0, 20)
	found := false
	for _, e := range evs {
		if strings.Contains(string(e.Details), "nach dem Abziehen ohne Aushängen vollständig zurückgelesen") {
			found = true
		}
	}
	if !found {
		t.Fatalf("no read-back after the copy:\n%s", eventTitles(t, c))
	}
}

// The appliance restarted while a disk was being read back (as with an update during the
// check): the check running on the Backup Server is found, waited for and evaluated.
func TestResumeCheckAfterRestart(t *testing.T) {
	vd := fake.VerifyDuration
	fake.VerifyDuration = 3 * time.Second
	t.Cleanup(func() { fake.VerifyDuration = vd })
	c := newCore(t)
	ctx := context.Background()
	srv, _ := c.Server("local")
	pbs := c.PBSClient(srv)
	if _, err := pbs.StartTask(ctx, "/admin/datastore/usb-a/verify", nil); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Unix()
	var rt map[string]any
	_ = c.St.GetSetting("rt:demo/a1", &rt)
	rt["phase"], rt["phase_since"], rt["repair_at"], rt["last_ok"] = "verifying", now-5, now-600, now-60
	_ = c.St.SetSetting("rt:demo/a1", rt)

	c2 := core.New(c.St, c.DataDir, "test", c.Signer)
	c2.LocalRunner = c.LocalRunner
	c2.ResumeForTest(ctx)
	deadline := time.Now().Add(30 * time.Second)
	for {
		st := c2.RotationStates(ctx)[0].Disks[0]
		if st.Phase == "" && !st.VerifyNext {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("check not resumed: %+v", st)
		}
		time.Sleep(300 * time.Millisecond)
	}
	found := false
	for i := 0; i < 20 && !found; i++ {
		evs, _ := c2.St.Events(ctx, "", 0, 20)
		for _, e := range evs {
			if strings.Contains(string(e.Details), "zurückgelesen und in Ordnung") {
				found = true
			}
		}
		time.Sleep(200 * time.Millisecond)
	}
	if !found {
		t.Fatalf("result of the resumed check not reported:\n%s", eventTitles(t, c2))
	}
}

// autoRepairSet makes the demo set keep one backup on its disks and repair itself.
func autoRepairSet(t *testing.T) (*core.Core, core.Rotation) {
	t.Helper()
	sd, vd := fake.SyncDuration, fake.VerifyDuration
	fake.SyncDuration, fake.VerifyDuration = time.Second, time.Second
	t.Cleanup(func() { fake.SyncDuration, fake.VerifyDuration = sd, vd })
	c := newCore(t)
	rot, _ := c.Rotation("demo")
	rot.AutoRepair, rot.TransferLast, rot.KeepLast, rot.KeepWeekly = true, 1, 1, 0
	_ = c.St.Put(core.KindRotation, rot.ID, rot)
	return c, rot
}

// waitEvent waits for an event whose title contains what and returns its body.
func waitEvent(t *testing.T, c *core.Core, what string) string {
	t.Helper()
	for end := time.Now().Add(90 * time.Second); time.Now().Before(end); time.Sleep(300 * time.Millisecond) {
		c.RotationStates(context.Background()) // follows the copy jobs
		evs, _ := c.St.Events(context.Background(), "", 0, 100)
		for _, e := range evs {
			if strings.Contains(e.Title, what) {
				return e.Body
			}
		}
	}
	t.Fatalf("no event %q:\n%s", what, eventTitles(t, c))
	return ""
}

// Damaged backups on the source make the copy fail too: the healthy disk is not formatted.
func TestAutoRepairKeepsDiskWhenSourceDamaged(t *testing.T) {
	c, rot := autoRepairSet(t)
	fake.Current.Local.SetCorrupt(rot.SourceStore, true)
	if err := c.RunRotationDisk(context.Background(), rot, rot.Disks[0]); err != nil {
		t.Fatal(err)
	}
	body := waitEvent(t, c, "nicht automatisch neu aufgesetzt")
	if !strings.Contains(body, "nicht nur an der USB-Platte") || !strings.Contains(body, "bleibt unverändert") {
		t.Fatalf("reason: %s", body)
	}
	st := waitDisk(t, c, "disk stays as it is", func(d core.DiskState) bool { return d.Damaged != "" })
	if st.RepairAt != 0 || strings.Contains(eventTitles(t, c), "“ neu aufgesetzt") {
		t.Fatalf("disk was rebuilt: %+v\n%s", st, eventTitles(t, c))
	}
	// A second failure does not try again; a good copy clears the hold.
	if err := c.RunRotationDisk(context.Background(), rot, rot.Disks[0]); err != nil {
		t.Fatal(err)
	}
	for range 10 {
		c.RotationStates(context.Background())
		time.Sleep(300 * time.Millisecond)
	}
	if n := strings.Count(eventTitles(t, c), "nicht automatisch neu aufgesetzt"); n != 1 {
		t.Fatalf("held disk checked again (%d):\n%s", n, eventTitles(t, c))
	}
}

// A disk that holds the last backup of a guest deleted on the source keeps it.
func TestAutoRepairKeepsOnlyCopy(t *testing.T) {
	c, rot := autoRepairSet(t)
	disk := rot.Disks[0]
	fake.Current.Local.AddSnapshot(disk.Store, "vm", "999", time.Now().Add(-48*time.Hour).Unix(), 1<<30)
	fake.Current.Local.SetCorrupt(disk.Store, true)
	if err := c.RunRotationDisk(context.Background(), rot, disk); err != nil {
		t.Fatal(err)
	}
	body := waitEvent(t, c, "nicht automatisch neu aufgesetzt")
	if !strings.Contains(body, "vm/999") || !strings.Contains(body, "nicht mehr gibt") {
		t.Fatalf("reason: %s", body)
	}
	if st := waitDisk(t, c, "disk stays", func(d core.DiskState) bool { return d.Damaged != "" }); st.RepairAt != 0 {
		t.Fatalf("disk was rebuilt: %+v", st)
	}
}

// A rebuild that failed after the datastore was taken out of the configuration can be
// repeated – but only on the disk it was confirmed for, never on another disk in its place.
func TestRebuildRepeatAfterFailure(t *testing.T) {
	sd, vd := fake.SyncDuration, fake.VerifyDuration
	fake.SyncDuration, fake.VerifyDuration = time.Second, time.Second
	t.Cleanup(func() { fake.SyncDuration, fake.VerifyDuration = sd, vd })
	c := newCore(t)
	ctx := context.Background()
	rot, _ := c.Rotation("demo")
	disk := rot.Disks[0] // usb-a on sdc, plugged in

	fake.Current.Local.FailDiskCreate("sdc")
	if err := c.RebuildDisk(ctx, rot, disk, false); err == nil {
		t.Fatal("the failed rebuild must say so")
	}
	// Another disk now sits where it was: refused, left as it is.
	orig, _ := fake.Current.Local.PullDisk("sdc")
	other := orig
	other.Serial, other.Used = "ANDERE-42", "partitions"
	other.Partitions = []prox.Partition{{Name: "sdc1", DevPath: "/dev/sdc1", Size: orig.Size, Filesystem: "ext4", UUID: "0f0f0f0f-1111-4222-8333-444455556666", Used: "filesystem"}}
	fake.Current.Local.PlugDisk(other)
	if err := c.RebuildDisk(ctx, rot, disk, false); err == nil || !strings.Contains(err.Error(), "nicht angeschlossen") {
		t.Fatalf("rebuild onto another disk: %v", err)
	}
	pbs, _, _ := c.PBS("local")
	disks, _ := pbs.Disks(ctx)
	for _, d := range disks {
		if d.Name == "sdc" && (len(d.Partitions) != 1 || d.Partitions[0].UUID != other.Partitions[0].UUID) {
			t.Fatalf("other disk touched: %+v", d)
		}
	}
	// Gone: refused too.
	fake.Current.Local.PullDisk("sdc")
	if err := c.RebuildDisk(ctx, rot, disk, false); err == nil {
		t.Fatal("rebuild without the disk")
	}
	// The confirmed disk is back (under another name): the repeat works.
	orig.Name, orig.DevPath = "sdf", "/dev/sdf"
	fake.Current.Local.PlugDisk(orig)
	if err := c.RebuildDisk(ctx, rot, disk, false); err != nil {
		t.Fatalf("repeat: %v", err)
	}
	if st := waitDisk(t, c, "rebuilt disk should be ready", func(d core.DiskState) bool { return d.State == "ready" }); st.LastFail != 0 {
		t.Fatalf("after the repeat: %+v", st)
	}
}
