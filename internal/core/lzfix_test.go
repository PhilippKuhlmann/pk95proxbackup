package core_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/prox"
)

func syncJob(t *testing.T, c *core.Core, id string) prox.Job {
	t.Helper()
	pbs, _, _ := c.PBS("local")
	jobs, err := pbs.Jobs(context.Background(), "sync")
	if err != nil {
		t.Fatal(err)
	}
	for _, j := range jobs {
		if j.ID == id {
			return j
		}
	}
	t.Fatalf("no sync job %s", id)
	return prox.Job{}
}

// "Copy on plug-in" is switched off while a disk is read back. A restart of the appliance in
// that moment must not leave it off: neither when the check had not got going (released) nor
// when the running check is picked up again.
func TestRunOnMountBackAfterRestart(t *testing.T) {
	vd := fake.VerifyDuration
	fake.VerifyDuration = 2 * time.Second
	t.Cleanup(func() { fake.VerifyDuration = vd })
	c := newCore(t)
	ctx := context.Background()
	pbs, _, _ := c.PBS("local")
	const job = "pk95r-demo-a1"
	restart := func() *core.Core {
		c2 := core.New(c.St, c.DataDir, "test", c.Signer)
		c2.LocalRunner = c.LocalRunner
		return c2
	}
	setVerifying := func() {
		now := time.Now().Unix()
		var rt map[string]any
		_ = c.St.GetSetting("rt:demo/a1", &rt)
		rt["phase"], rt["phase_since"], rt["repair_at"], rt["last_ok"] = "verifying", now-5, now-600, now-60
		_ = c.St.SetSetting("rt:demo/a1", rt)
		if err := pbs.UpdateJob(ctx, "sync", job, prox.Params{"run-on-mount": false}); err != nil {
			t.Fatal(err)
		}
	}

	// 1. Interrupted before the check started: released, copy on plug-in on again.
	setVerifying()
	restart().ResumeForTest(ctx)
	if !syncJob(t, c, job).RunOnMount {
		t.Fatal("run-on-mount stays off after a released check")
	}

	// 2. The check runs on the server: it is waited for, then copy on plug-in is on again.
	setVerifying()
	if _, err := pbs.StartTask(ctx, "/admin/datastore/usb-a/verify", nil); err != nil {
		t.Fatal(err)
	}
	c2 := restart()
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
	for i := 0; i < 20 && !syncJob(t, c, job).RunOnMount; i++ {
		time.Sleep(200 * time.Millisecond)
	}
	if !syncJob(t, c, job).RunOnMount {
		t.Fatal("run-on-mount stays off after the resumed check")
	}
}

// When the result of an upgrade is stored, the package state already says whether the new
// kernel needs a reboot – the automatic run goes on as soon as it sees the result.
func TestUpgradeResultAfterRebootFlag(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	oldD, oldP := fake.UpgradeDuration, core.UpgradePoll
	fake.UpgradeDuration, core.UpgradePoll = 300*time.Millisecond, 20*time.Millisecond
	t.Cleanup(func() { fake.UpgradeDuration, core.UpgradePoll = oldD, oldP })
	if _, err := c.StartUpgrade(ctx, "local", "admin"); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(20 * time.Second)
	for {
		var u core.SysUpgrade
		_ = c.St.GetSetting("sysupd:local", &u)
		if u.State != "running" {
			var h core.ServerHealth
			_ = c.St.GetSetting("srvhealth:local", &h)
			if !h.RebootNeeded {
				t.Fatalf("result %q stored before the reboot flag: %+v", u.State, h)
			}
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("upgrade did not finish")
		}
		time.Sleep(2 * time.Millisecond)
	}
}

func backupReports(t *testing.T, c *core.Core) []string {
	t.Helper()
	evs, _ := c.St.Events(context.Background(), "", 0, 100)
	var out []string
	for _, e := range evs {
		if strings.HasPrefix(e.Title, "Datensicherung") {
			out = append(out, e.Title)
		}
	}
	return out
}

func vzdumpUPIDs(ov core.Overview, since int64) []string {
	var out []string
	for _, t := range ov.Tasks {
		if t.Type == "vzdump" && t.StartTime >= since {
			out = append(out, t.UPID)
		}
	}
	return out
}

// The first backup run after installation is reported (the first look found no finished
// run), and a run is reported once even when it dropped out of the list for a while.
func TestBackupReportFirstRunAndFlap(t *testing.T) {
	fake.VzdumpDuration = time.Second
	t.Cleanup(func() { fake.VzdumpDuration = 25 * time.Second })
	c := newCore(t)
	ctx := context.Background()
	pve, _, _ := c.PVE("cluster")
	// First look: the cluster has no finished run yet.
	ov := c.BuildOverview(ctx)
	ov.Tasks = nil
	c.ReportBackupsForTest(ctx, &ov)

	run := func() []string {
		start := time.Now().Unix()
		if _, err := pve.Vzdump(ctx, "pve1", prox.Params{"vmid": "100", "storage": "pbs-appliance", "mode": "snapshot"}); err != nil {
			t.Fatal(err)
		}
		time.Sleep(2500 * time.Millisecond)
		return vzdumpUPIDs(c.BuildOverview(ctx), start-1)
	}
	first := run()
	ov = c.BuildOverview(ctx)
	c.ReportBackupsForTest(ctx, &ov)
	if n := len(backupReports(t, c)); n != 1 {
		t.Fatalf("first run after installation: %d reports", n)
	}
	// The next run is reported while the first one is not in the list (cluster flapped) …
	run()
	ov = c.BuildOverview(ctx)
	kept := ov.Tasks[:0]
	for _, x := range ov.Tasks {
		if !strings.Contains(strings.Join(first, " "), x.UPID) {
			kept = append(kept, x)
		}
	}
	ov.Tasks = kept
	c.ReportBackupsForTest(ctx, &ov)
	if n := len(backupReports(t, c)); n != 2 {
		t.Fatalf("second run: %d reports", n)
	}
	// … and when the first one is back, it is not reported again.
	ov = c.BuildOverview(ctx)
	c.ReportBackupsForTest(ctx, &ov)
	if n := len(backupReports(t, c)); n != 2 {
		t.Fatalf("reported again after a flap: %v", backupReports(t, c))
	}
}

// A failed task is reported once, also when it was missing from the list for a while.
func TestFailedTaskNotReportedTwice(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	now := time.Now().Unix()
	task := func(upid string) core.TaskInfo {
		return core.TaskInfo{Source: "pbs:local", Server: "Appliance", UPID: upid, Node: "pbs", Type: "garbage_collection", ID: "backup",
			StartTime: now - 120, EndTime: now - 60, Status: "TASK ERROR: kaputt"}
	}
	count := func() int { return strings.Count(eventTitles(t, c), "Speicher freigeben fehlgeschlagen") }
	c.CheckFailedForTest(ctx, &core.Overview{Tasks: []core.TaskInfo{}}) // first look
	c.CheckFailedForTest(ctx, &core.Overview{Tasks: []core.TaskInfo{task("UPID:a")}})
	if count() != 1 {
		t.Fatalf("not reported: %d", count())
	}
	c.CheckFailedForTest(ctx, &core.Overview{Tasks: []core.TaskInfo{task("UPID:b")}}) // a gone for a while
	c.CheckFailedForTest(ctx, &core.Overview{Tasks: []core.TaskInfo{task("UPID:a"), task("UPID:b")}})
	if count() != 2 {
		t.Fatalf("reported %d times, want 2", count())
	}
}

// A restore test takes only backups of its own cluster: a namespace no storage of the cluster
// writes into is not restored from, and no storage is asked for it.
func TestRestoreTestOwnNamespaces(t *testing.T) {
	fake.RestoreDuration = time.Second
	t.Cleanup(func() { fake.RestoreDuration = 20 * time.Second })
	c := newCore(t)
	var asked []string
	c.EnsureStorage = func(ctx context.Context, pve *prox.PVE, cl core.PVECluster, srv core.PBSServer, store, ns, keyFP, node string) (string, error) {
		asked = append(asked, ns)
		return "pbs-appliance", nil
	}
	// Another cluster's namespace in the same datastore: a newer vm/100 and a vm/200.
	later := time.Now().Add(-time.Minute).Unix()
	fake.Current.Local.AddSnapshotNS("backup", "fremd", "vm", "100", later, 4<<30)
	fake.Current.Local.AddSnapshotNS("backup", "fremd", "vm", "200", later, 4<<30)
	plan := core.RestoreTestPlan{ID: "pns", Name: "ns", Cluster: "cluster", Node: "pve1", Storage: "local-lvm",
		PBS: "local", Store: "backup", Select: "include", VMIDs: "100,200", BootWait: 6, Limit: 5, IDBase: 990000}
	run := runPlan(t, c, plan)
	if len(run.Results) != 1 || run.Results[0].VMID != "100" || run.Results[0].BackupTime == later {
		t.Fatalf("results: %+v", run.Results)
	}
	for _, ns := range asked {
		if ns != "" {
			t.Fatalf("storage asked for namespace %q", ns)
		}
	}
}

// A test cancelled while its guest boots keeps nothing, even with "keep test guests".
func TestCancelledKeepPlanKeepsNothing(t *testing.T) {
	fake.RestoreDuration = time.Second
	t.Cleanup(func() { fake.RestoreDuration = 20 * time.Second })
	c := newCore(t)
	c.EnsureStorage = func(ctx context.Context, pve *prox.PVE, cl core.PVECluster, srv core.PBSServer, store, ns, keyFP, node string) (string, error) {
		return "pbs-appliance", nil
	}
	plan := core.RestoreTestPlan{ID: "pk", Name: "keep", Cluster: "cluster", Node: "pve1", Storage: "local-lvm",
		PBS: "local", Store: "backup", Select: "include", VMIDs: "100", BootWait: 60, Limit: 5, IDBase: 990000, Keep: true, KeepFail: true}
	_ = c.St.Put(core.KindRTPlan, plan.ID, plan)
	if _, err := c.StartRestoreTest(plan.ID, "test"); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(60 * time.Second)
	for {
		a := c.ActiveRestoreTest()
		if a == nil {
			t.Fatal("finished before it could be cancelled")
		}
		if len(a.Results) > 0 && a.Results[0].Phase == "wartet auf das Betriebssystem" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("guest did not boot")
		}
		time.Sleep(100 * time.Millisecond)
	}
	c.CancelRestoreTest()
	for c.ActiveRestoreTest() != nil {
		time.Sleep(200 * time.Millisecond)
	}
	if k := c.KeptGuests()["pk"]; len(k) != 0 {
		t.Fatalf("cancelled test kept %+v", k)
	}
	pve, _, _ := c.PVE("cluster")
	guests, _ := pve.Guests(context.Background())
	for _, g := range guests {
		if g.VMID >= 990000 {
			t.Fatalf("test guest left: %+v", g)
		}
	}
}

// Jobs a maintenance could not switch on again at its end are tried again until they are on.
func TestMaintenanceRetriesPausedJobs(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	if _, err := c.StartMaintenance(ctx, time.Now().Add(time.Hour), "Umbau", "admin", true, false); err != nil {
		t.Fatal(err)
	}
	srv, _ := c.Server("local")
	_ = c.St.Delete(core.KindPBS, "local") // the Backup Server cannot be reached at the end
	if _, err := c.EndMaintenance(ctx, "von Hand beendet"); err == nil {
		t.Fatal("jobs of the missing server must be reported")
	}
	left := c.MaintenanceState().Paused
	if len(left) == 0 {
		t.Fatal("nothing left off")
	}
	_ = c.St.Put(core.KindPBS, srv.ID, srv)
	c.CheckMaintenanceForTest(ctx, time.Now())
	if p := c.MaintenanceState().Paused; len(p) != 0 {
		t.Fatalf("still off: %+v", p)
	}
	if syncJob(t, c, "pk95-sync-offsite").Disable {
		t.Fatal("sync job still off")
	}
	if !strings.Contains(eventTitles(t, c), "Jobs nach der Wartung wieder eingeschaltet") {
		t.Fatalf("not reported:\n%s", eventTitles(t, c))
	}
}

// A restore test a restart interrupted does not stay "running"; its test guest is removed.
func TestInterruptedRestoreTestEnds(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pve, _, _ := c.PVE("cluster")
	fake.Current.PVE.AddGuest(990007, "restoretest-100", "pve1", "lxc", "running")
	if err := pve.SetGuestConfig(ctx, "pve1", "lxc", 990007, prox.Params{"tags": "pk95-restoretest", "hostname": "restoretest-100", "delete": "name"}); err != nil {
		t.Fatal(err)
	}
	cl, _ := c.Cluster("cluster")
	plan := core.RestoreTestPlan{ID: "pi", Name: "x", Cluster: "cluster", Node: "pve1", Storage: "local-lvm", PBS: "local", Store: "backup"}
	_ = c.St.Put(core.KindRTPlan, plan.ID, plan)
	run := core.RestoreTestRun{ID: "20261201-020000", PlanID: "pi", PlanName: "x", Start: time.Now().Add(-time.Hour).Unix(), Status: "running", Cluster: cl.Name,
		Results: []core.RestoreTestResult{{Type: "ct", VMID: "100", TestID: 990007, Status: "running", Phase: "startet"}, {Type: "vm", VMID: "101", Status: "pending"}}}
	_ = c.St.Put(core.KindRTRun, run.ID, run)
	c.ResumeRestoreTestsForTest(ctx)
	got := c.RestoreTestRuns()[0]
	if got.Status != "cancelled" || got.End == 0 || !strings.Contains(got.Error, "Neustart") {
		t.Fatalf("run: %+v", got)
	}
	for _, r := range got.Results {
		if r.Status != "skipped" || r.Phase != "" {
			t.Fatalf("result: %+v", r)
		}
	}
	deadline := time.Now().Add(30 * time.Second)
	for {
		gone := true
		guests, _ := pve.Guests(ctx)
		for _, g := range guests {
			if g.VMID == 990007 {
				gone = false
			}
		}
		if gone {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("left-over test guest not removed")
		}
		time.Sleep(300 * time.Millisecond)
	}
}

// A planned self-update that could not look for a new version says why, not "lief noch: .".
func TestSelfUpdatePostponedWithoutBusy(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	oldAPI, oldWeb := core.GitHubAPI, core.GitHubWeb
	core.GitHubAPI, core.GitHubWeb = "http://127.0.0.1:1", "http://127.0.0.1:1"
	defer func() { core.GitHubAPI, core.GitHubWeb = oldAPI, oldWeb }()
	c.Version = "1.4.0"
	if errs, err := c.SetSelfAutoUpdate(core.AutoUpdate{Enabled: true, Weekdays: []int{1, 2, 3, 4, 5, 6, 7}, Time: "05:00"}); err != nil || errs != nil {
		t.Fatalf("plan: %v %v", errs, err)
	}
	day := time.Date(2026, 11, 20, 5, 0, 0, 0, time.Local)
	c.RunSelfAutoUpdate(ctx, day)
	c.RunSelfAutoUpdate(ctx, day.Add(core.AutoWindow+time.Minute))
	p := c.SelfAutoUpdateState(day.Add(core.AutoWindow + time.Minute)).Postponed
	if p == "" || strings.Contains(p, "noch: .") || !strings.Contains(p, "nicht nach einer neuen Version suchen") {
		t.Fatalf("postponed: %q", p)
	}
}

// A secret in the answer of generate-token never ends up in an error.
type tokenRunner struct{ hostexec.Runner }

func (r tokenRunner) Run(ctx context.Context, name string, args ...string) (string, error) {
	if name == "proxmox-backup-manager" && len(args) > 1 && args[1] == "generate-token" {
		return `Result: {"tokenid": "root@pam!pk95proxbackup", "value": "geheim-123"`, nil
	}
	return r.Runner.Run(ctx, name, args...)
}

func TestEnsureLocalServerHidesToken(t *testing.T) {
	c := newCore(t)
	_ = c.St.Delete(core.KindPBS, "local")
	c.LocalRunner = tokenRunner{c.LocalRunner}
	err := c.EnsureLocalServer(context.Background())
	if err == nil || strings.Contains(err.Error(), "geheim") {
		t.Fatalf("error: %v", err)
	}
}

// The tag pk95-testsystem alone does not take a guest out of the monitoring: only a kept copy
// the appliance recorded (ID and name) is no server that needs backups.
func TestTagAloneIsNoTestGuest(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pve, _, _ := c.PVE("cluster")
	listed := func() bool {
		list, _ := c.Coverage(ctx)
		for _, g := range list {
			if g.VMID == 110 {
				return true
			}
		}
		return false
	}
	count := func() int {
		for _, cl := range c.BuildOverview(ctx).Clusters {
			if cl.ID == "cluster" {
				return cl.Guests
			}
		}
		return -1
	}
	before := count()
	if !listed() {
		t.Fatal("setup: 110 not in the coverage")
	}
	if err := pve.SetGuestConfig(ctx, "pve2", "lxc", 110, prox.Params{"tags": "pk95-testsystem"}); err != nil {
		t.Fatal(err)
	}
	if g := pveGuest(t, c, 110); g.Tags != "pk95-testsystem" {
		t.Fatalf("setup: tag not set: %+v", g)
	}
	if !listed() || count() != before {
		t.Fatal("a tag alone hides the guest")
	}
	// Recorded as a kept copy with its name: a test guest.
	_ = c.St.SetSetting("rtkept", map[string]map[string]core.KeptGuest{"p": {"ct/110": {Cluster: "cluster", Node: "pve2", Type: "lxc", VMID: 110, Name: "pihole", Orig: "ct/110"}}})
	if listed() || count() != before-1 {
		t.Fatal("a recorded kept copy counts as a server")
	}
	// Another name (the ID went to another guest): a server again.
	if err := pve.SetGuestConfig(ctx, "pve2", "lxc", 110, prox.Params{"name": "erp"}); err != nil {
		t.Fatal(err)
	}
	if !listed() {
		t.Fatal("a guest with another name is hidden")
	}
}

// A kept copy whose ID now belongs to a guest with another name is neither deleted nor kept
// out of the backup jobs.
func TestKeptCopyNameChecked(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pve, _, _ := c.PVE("cluster")
	fake.Current.PVE.AddGuest(990020, "pihole", "pve1", "lxc", "stopped")
	if err := pve.SetGuestConfig(ctx, "pve1", "lxc", 990020, prox.Params{"tags": "pk95-testsystem", "hostname": "pihole", "delete": "name"}); err != nil {
		t.Fatal(err)
	}
	_ = c.St.SetSetting("rtkept", map[string]map[string]core.KeptGuest{"p": {"ct/110": {Cluster: "cluster", Node: "pve1", Type: "lxc", VMID: 990020, Name: "pihole", Orig: "ct/110"}}})
	excluded := func() bool {
		jobs, _ := pve.BackupJobs(ctx)
		for _, j := range jobs {
			if j.ID == "backup-nightly" {
				return strings.Contains(j.Exclude, "990020")
			}
		}
		return false
	}
	c.SyncTestExcludes(ctx)
	if !excluded() {
		t.Fatal("kept copy not excluded")
	}
	// Renamed: it is somebody's server now.
	if err := pve.SetGuestConfig(ctx, "pve1", "lxc", 990020, prox.Params{"hostname": "prod-db"}); err != nil {
		t.Fatal(err)
	}
	c.SyncTestExcludes(ctx)
	if excluded() {
		t.Fatal("a renamed guest stays out of the backups")
	}
	if err := c.DeleteKept("p", "admin"); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(10 * time.Second)
	for len(c.KeptGuests()["p"]) > 0 && time.Now().Before(deadline) {
		time.Sleep(100 * time.Millisecond)
	}
	guests, _ := pve.Guests(ctx)
	found := false
	for _, g := range guests {
		found = found || g.VMID == 990020
	}
	if !found {
		t.Fatal("a renamed guest was deleted")
	}
}

// storeDirRunner answers the check of the datastore folder on a USB disk with a link.
type storeDirRunner struct{ hostexec.Runner }

func (r storeDirRunner) Run(ctx context.Context, name string, args ...string) (string, error) {
	if name == "sh" && len(args) > 1 && strings.Contains(args[1], "# pk95-store-dir") {
		return "der Datastore-Ordner führt über einen Verweis woandershin\n", errors.New("sh: exit status 3")
	}
	return r.Runner.Run(ctx, name, args...)
}

// A disk whose datastore folder leads elsewhere is not cleaned up after the copy.
func TestNoPruneThroughLink(t *testing.T) {
	sd := fake.SyncDuration
	fake.SyncDuration = time.Second
	t.Cleanup(func() { fake.SyncDuration = sd })
	c := newCore(t)
	ctx := context.Background()
	c.LocalRunner = storeDirRunner{c.LocalRunner}
	rot, _ := c.Rotation("demo")
	rot.KeepLast, rot.KeepWeekly = 1, 0
	_ = c.St.Put(core.KindRotation, rot.ID, rot)
	pbs, _, _ := c.PBS("local")
	cleaned := func(since int64) bool {
		ts, _ := pbs.Tasks(ctx, 500, false)
		for _, x := range ts {
			if (x.Type == "prune" || x.Type == "garbage_collection") && x.WorkerID == "usb-a" && x.StartTime >= since {
				return true
			}
		}
		return false
	}
	copyOnce := func() int64 {
		start := time.Now().Unix()
		if err := c.RunRotationDisk(ctx, rot, rot.Disks[0]); err != nil {
			t.Fatal(err)
		}
		// until the aftercare reported the copy
		deadline := time.Now().Add(90 * time.Second)
		for {
			c.RotationStates(ctx)
			evs, _ := c.St.Events(ctx, "", 0, 20)
			for _, e := range evs {
				if e.TS >= start && strings.HasPrefix(e.Title, "USB-Sicherung") {
					return start
				}
			}
			if time.Now().After(deadline) {
				t.Fatalf("copy not reported:\n%s", eventTitles(t, c))
			}
			time.Sleep(300 * time.Millisecond)
		}
	}
	if start := copyOnce(); cleaned(start) {
		t.Fatal("cleaned up through a link")
	}
	evs, _ := c.St.Events(ctx, "warning", 0, 20)
	found := false
	for _, e := range evs {
		found = found || strings.Contains(string(e.Details), "Aufräumen und Speicher freigeben ausgelassen")
	}
	if !found {
		t.Fatalf("not reported:\n%s", eventTitles(t, c))
	}
	// A real folder on the disk is cleaned up as before.
	c.LocalRunner = c.LocalRunner.(storeDirRunner).Runner
	time.Sleep(1100 * time.Millisecond) // events carry whole seconds: not the first copy's report
	if start := copyOnce(); !cleaned(start) {
		t.Fatal("no cleanup on a good disk")
	}
}

// The removal check of the appliance's Backup Server counts backups in namespaces too.
func TestRemovalCheckCountsNamespaces(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	chk, err := c.LocalPBSRemovalCheck(ctx)
	if err != nil {
		t.Fatal(err)
	}
	fake.Current.Local.AddSnapshotNS("backup", "kunde", "vm", "300", time.Now().Unix(), 1<<30)
	chk2, err := c.LocalPBSRemovalCheck(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if chk2.Groups != chk.Groups+1 || chk2.Snapshots != chk.Snapshots+1 {
		t.Fatalf("namespace not counted: %d/%d → %d/%d", chk.Groups, chk.Snapshots, chk2.Groups, chk2.Snapshots)
	}
}

// The space estimate of a set that copies one namespace counts the servers of that namespace.
func TestRotationSpaceNamespace(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	rot, _ := c.Rotation("demo")
	all, err := c.RotationSpace(ctx, rot, nil)
	if err != nil {
		t.Fatal(err)
	}
	fake.Current.Local.AddSnapshotNS("backup", "kunde", "vm", "300", time.Now().Unix(), 1<<30)
	if e, _ := c.RotationSpace(ctx, rot, nil); e.Guests != all.Guests+1 {
		t.Fatalf("whole datastore: %d → %d", all.Guests, e.Guests)
	}
	rot.SourceNS = "kunde"
	if e, _ := c.RotationSpace(ctx, rot, nil); e.Guests != 1 {
		t.Fatalf("namespace kunde: %d servers", e.Guests)
	}
}

func pveGuest(t *testing.T, c *core.Core, id int) prox.Guest {
	t.Helper()
	pve, _, _ := c.PVE("cluster")
	gs, _ := pve.Guests(context.Background())
	for _, g := range gs {
		if g.VMID == id {
			return g
		}
	}
	t.Fatalf("no guest %d", id)
	return prox.Guest{}
}

// A test guest is marked and without autostart from the moment its restore creates it: if the
// appliance dies before it isolates the guest, the guest does not start with its node in the
// real network (onboot of the original), and the sweep after the restart recognises it.
func TestRestoreTestGuestMarkedAtRestore(t *testing.T) {
	fake.RestoreDuration = time.Second
	t.Cleanup(func() { fake.RestoreDuration = 20 * time.Second })
	c := newCore(t)
	c.EnsureStorage = func(ctx context.Context, pve *prox.PVE, cl core.PVECluster, srv core.PBSServer, store, ns, keyFP, node string) (string, error) {
		return "pbs-appliance", nil
	}
	plan := core.RestoreTestPlan{ID: "pm", Name: "mark", Cluster: "cluster", Node: "pve1", Storage: "local-lvm",
		PBS: "local", Store: "backup", Select: "include", VMIDs: "100", BootWait: 6, Limit: 5, IDBase: 990000}
	run := runPlan(t, c, plan)
	if len(run.Results) != 1 || run.Results[0].TestID == 0 {
		t.Fatalf("results: %+v", run.Results)
	}
	cfg := fake.Current.PVE.RestoredConfig(run.Results[0].TestID)
	if cfg == nil || cfg["onboot"] != "0" || cfg["tags"] != "pk95-restoretest" || cfg["name"]+cfg["hostname"] != "restoretest-100" {
		t.Fatalf("config as restored: %v", cfg)
	}
}
