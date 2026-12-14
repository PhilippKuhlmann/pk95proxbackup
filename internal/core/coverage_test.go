package core_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

func guestOf(t *testing.T, gs []core.GuestCoverage, vmid int) core.GuestCoverage {
	t.Helper()
	for _, g := range gs {
		if g.VMID == vmid {
			return g
		}
	}
	t.Fatalf("guest %d missing", vmid)
	return core.GuestCoverage{}
}

// A guest added to a job waits for the job's next run (yellow); only when that run has passed
// without a backup it is a gap.
func TestNewGuestWaitsForFirstBackup(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	fake.Current.PVE.AddGuest(140, "pk95-patch", "pve1", "qemu", "running")
	gs, _ := c.Coverage(ctx)
	g := guestOf(t, gs, 140)
	if !g.InJob || g.Chain.State != "warn" || g.Chain.Backup.State != "warn" || !strings.HasPrefix(g.Chain.Backup.Note, "neu – erste Sicherung im Lauf am ") {
		t.Fatalf("new guest: %+v", g.Chain)
	}
	if g.Chain.Copy.State != "none" {
		t.Fatalf("no copy expected before the first backup: %+v", g.Chain.Copy)
	}
	if sum := c.RefreshCoverage(ctx); sum.Bad != 0 {
		t.Fatalf("new guest counted as a gap: %+v", sum)
	}
	if x := guestOf(t, gs, 112); x.Chain.State != "bad" {
		t.Fatalf("outside every job stays red: %+v", x.Chain)
	}

	// the run went by without a backup of it: now it is a gap
	var seen map[string]map[string]any
	if err := c.St.GetSetting("guest-first-seen", &seen); err != nil || seen["cluster/140"] == nil {
		t.Fatalf("first sighting not kept: %v %v", seen, err)
	}
	seen["cluster/140"]["due"] = time.Now().Add(-time.Hour).Unix()
	if err := c.St.SetSetting("guest-first-seen", seen); err != nil {
		t.Fatal(err)
	}
	gs, _ = c.Coverage(ctx)
	if g = guestOf(t, gs, 140); g.Chain.State != "bad" || g.Chain.Backup.Note != "noch nie gesichert" {
		t.Fatalf("missed first run: %+v", g.Chain)
	}
	if sum := c.RefreshCoverage(ctx); sum.Bad != 1 || sum.Names[0] != "140 pk95-patch" {
		t.Fatalf("summary: %+v", sum)
	}
}

func TestCoverage(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	gs, errs := c.Coverage(ctx)
	if len(errs) != 0 {
		t.Fatalf("errors: %v", errs)
	}
	g := guestOf(t, gs, 100)
	ch := g.Chain
	if ch.State != "ok" || ch.Backup.State != "ok" || !strings.Contains(ch.Backup.Where, "Diese Appliance") {
		t.Fatalf("backup of 100: %+v", ch)
	}
	if ch.Copy.State != "ok" || !strings.Contains(ch.Copy.Where, "PBS Büro") {
		t.Fatalf("copy of 100 (the office PBS has the same times): %+v", ch.Copy)
	}
	if ch.USB.State != "ok" || !strings.Contains(ch.USB.Where, "Platte A") {
		t.Fatalf("usb of 100: %+v", ch.USB)
	}
	if ch.Test.State != "none" {
		t.Fatalf("no test plan: %+v", ch.Test)
	}
	if g.LastBackup == 0 || len(g.Backups) == 0 {
		t.Fatalf("backups of 100: %+v", g.Backups)
	}
	if x := guestOf(t, gs, 112); x.Chain.State != "bad" || x.Chain.Backup.Note != "in keinem Sicherungsjob" {
		t.Fatalf("112 not in a job: %+v", x.Chain)
	}

	// A copy in the cloud (S3 datastore on the same server) counts as copy outside.
	fake.Current.Local.AddCloudStore("cloud", "hetzner-fsn1", "pbs-backup")
	fake.Current.Local.AddSnapshot("cloud", "vm", "101", time.Now().Unix(), 420<<30)
	gs, _ = c.Coverage(ctx)
	if x := guestOf(t, gs, 101); x.Chain.Copy.State != "ok" || x.Chain.Copy.Where != "Cloud: cloud" || x.Chain.Backup.Where == "Cloud: cloud" {
		t.Fatalf("cloud copy of 101: %+v", x.Chain)
	}

	// The USB disk is pulled: what was on it is still known.
	pbs, _, _ := c.PBS("local")
	upid, err := pbs.Unmount(ctx, "usb-a")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = pbs.WaitTask(ctx, upid, time.Minute)
	gs, _ = c.Coverage(ctx)
	g = guestOf(t, gs, 100)
	if g.Chain.USB.State != "ok" || len(g.Seen) == 0 || g.Seen[0].Store != "usb-a" || g.Seen[0].Seen == 0 {
		t.Fatalf("pulled disk forgotten: %+v %+v", g.Chain.USB, g.Seen)
	}
	for _, b := range g.Backups {
		if b.Store == "usb-a" {
			t.Fatal("a pulled disk is no source for restoring")
		}
	}

	// A failed restore test breaks the chain.
	plan := core.RestoreTestPlan{ID: "p1", Name: "Wöchentlich", Enabled: true, Cluster: "cluster", Select: "include", VMIDs: "100"}
	_ = c.St.Put(core.KindRTPlan, plan.ID, plan)
	now := time.Now().Unix()
	run := core.RestoreTestRun{ID: "r1", PlanID: "p1", PlanName: "Wöchentlich", Start: now - 600, End: now, Status: "error",
		Results: []core.RestoreTestResult{{Type: "vm", VMID: "100", Status: "error"}}}
	_ = c.St.Put(core.KindRTRun, run.ID, run)
	gs, _ = c.Coverage(ctx)
	if g = guestOf(t, gs, 100); g.Chain.Test.State != "bad" || g.Chain.State != "bad" {
		t.Fatalf("failed restore test: %+v", g.Chain)
	}
	if x := guestOf(t, gs, 101); x.Chain.Test.State != "none" {
		t.Fatalf("101 is not in the plan: %+v", x.Chain.Test)
	}
	sum := c.RefreshCoverage(ctx)
	if sum.Bad != 1 || len(sum.Names) != 1 || !strings.HasPrefix(sum.Names[0], "100 ") || sum.Total < 5 {
		t.Fatalf("summary (guests outside a job do not count): %+v", sum)
	}
}

// Backups that Proxmox VE writes into a namespace of the datastore count like those in the
// root namespace (they used to show as a gap in the chain).
func TestCoverageFindsBackupsInNamespaces(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	fake.Current.PVE.AddGuest(141, "ha-dienst", "pve1", "qemu", "running")
	var seen map[string]map[string]any
	_, _ = c.Coverage(ctx)
	if err := c.St.GetSetting("guest-first-seen", &seen); err != nil || seen["cluster/141"] == nil {
		t.Fatalf("first sighting not kept: %v %v", seen, err)
	}
	seen["cluster/141"]["due"] = time.Now().Add(-48 * time.Hour).Unix()
	if err := c.St.SetSetting("guest-first-seen", seen); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	fake.Current.Local.AddSnapshotNS("backup", "pve-ha01", "vm", "141", now.Add(-26*time.Hour).Unix(), 8<<30)
	fake.Current.Local.AddSnapshotNS("backup", "pve-ha01/prod", "vm", "141", now.Add(-2*time.Hour).Unix(), 8<<30)
	gs, errs := c.Coverage(ctx)
	if len(errs) != 0 {
		t.Fatalf("errors: %v", errs)
	}
	g := guestOf(t, gs, 141)
	if g.Chain.Backup.State != "ok" || !strings.Contains(g.Chain.Backup.Where, "Diese Appliance") {
		t.Fatalf("backup in a namespace not found: %+v", g.Chain.Backup)
	}
	local := ""
	servers, _ := c.Servers()
	for _, s := range servers {
		if s.Local {
			local = s.ID
		}
	}
	sc := c.StoreContentCached(local, "backup")
	if x := sc.Groups["vm/141"]; x.Count != 2 || x.Last != now.Add(-2*time.Hour).Unix() {
		t.Fatalf("groups of both namespaces not counted together: %+v", x)
	}
	// The root namespace still holds the other guests.
	if x := guestOf(t, gs, 100); x.Chain.Backup.State != "ok" {
		t.Fatalf("root namespace: %+v", x.Chain.Backup)
	}
}

// After a start the first round reads the datastores at once, even when the last scan (by the
// version before an update) was only a minute ago: its summary may have counted differently.
func TestContentScanRunsAfterStart(t *testing.T) {
	c := newCore(t)
	now := time.Now()
	stale := core.CoverageSummary{At: now.Add(-time.Minute).Unix(), Total: 13, Bad: 13, Names: []string{"1001 utm"}}
	_ = c.St.SetSetting("coverage-summary", stale)
	_ = c.St.SetSetting("contentscan", now.Add(-time.Minute).Unix())

	c.ScheduleContentScanForTest(now)
	deadline := time.Now().Add(20 * time.Second)
	for c.CoverageSummaryInfo().At == stale.At {
		if time.Now().After(deadline) {
			t.Fatal("no scan after the start")
		}
		time.Sleep(50 * time.Millisecond)
	}
	if got := c.CoverageSummaryInfo(); got.Bad == 13 {
		t.Fatalf("summary still the old one: %+v", got)
	}
	core.WaitContentScanForTest() // the scan has finished

	// Later rounds keep to the interval.
	var last int64
	_ = c.St.GetSetting("contentscan", &last)
	c.ScheduleContentScanForTest(now.Add(time.Minute))
	var again int64
	_ = c.St.GetSetting("contentscan", &again)
	if again != last {
		t.Fatalf("scanned again within %v", core.ContentScanEvery)
	}
}
