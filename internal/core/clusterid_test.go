package core_test

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

// addCluster connects a second simulated Proxmox VE ("b", "Cluster B") with a VM 100 of its own
// in an all-guests job; its PBS storage writes into namespace ns of the appliance's datastore.
func addCluster(t *testing.T, c *core.Core, ns string) *fake.PVE {
	t.Helper()
	pve := fake.NewPVE([]string{"b1"})
	pve.AddGuest(100, "anderer-dc", "b1", "qemu", "running")
	pve.AddJob(prox.BackupJob{ID: "nacht-b", Schedule: "22:00", Storage: "pbs-b", All: 1})
	pve.AddStorage(prox.Storage{Storage: "pbs-b", Type: "pbs", Content: "backup", Server: "192.168.10.20", Datastore: "backup", Namespace: ns, Username: "pk95-pve@pbs!b"})
	srv := httptest.NewTLSServer(pve)
	t.Cleanup(srv.Close)
	sum := sha256.Sum256(srv.Certificate().Raw)
	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())
	if err := c.St.Put(core.KindPVE, "b", core.PVECluster{ID: "b", Name: "Cluster B", Host: u.Hostname(), Port: port, TokenID: "root@pam!pk95", Secret: "demo",
		Fingerprint: prox.FormatFingerprint(fmt.Sprintf("%x", sum[:]))}); err != nil {
		t.Fatal(err)
	}
	return pve
}

func coverageOf(t *testing.T, gs []core.GuestCoverage, cluster string, vmid int) core.GuestCoverage {
	t.Helper()
	for _, g := range gs {
		if g.Cluster == cluster && g.VMID == vmid {
			return g
		}
	}
	t.Fatalf("%s/%d not in the coverage", cluster, vmid)
	return core.GuestCoverage{}
}

// VM 100 of a second cluster is another guest: it does not get the backups cluster A writes into
// its namespace, nor copies that cannot be told apart; once it has backups in its own namespace,
// those are its restore source and not A's.
func TestCoverageTwoClustersSameVMID(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	addCluster(t, c, "b")
	gs, _ := c.Coverage(ctx)
	b := coverageOf(t, gs, "b", 100)
	if len(b.Backups)+len(b.Seen) != 0 || b.Chain.Backup.State == "ok" {
		t.Fatalf("B's VM 100 credited with A's backups: %+v chain %+v", b.Backups, b.Chain.Backup)
	}
	a := coverageOf(t, gs, "cluster", 100)
	if len(a.Backups) == 0 || a.Backups[0].Server != "local" || a.Backups[0].Store != "backup" || a.Chain.Backup.State != "ok" {
		t.Fatalf("A's VM 100: %+v", a.Backups)
	}

	fake.Current.Local.AddSnapshotNS("backup", "b", "vm", "100", time.Now().Unix(), 10<<30)
	gs, _ = c.Coverage(ctx)
	b = coverageOf(t, gs, "b", 100)
	if len(b.Backups) != 1 || b.Backups[0].NS != "b" || b.Backups[0].Count != 1 {
		t.Fatalf("B's own backup: %+v", b.Backups)
	}
	for _, r := range coverageOf(t, gs, "cluster", 100).Backups {
		if r.Store == "backup" && r.Server == "local" && r.NS != "" {
			t.Fatalf("A's restore source points into B's namespace: %+v", r)
		}
	}
}

// The proof keeps VM 100 of both clusters apart: B's failed runs are not covered by A's.
func TestProofTwoClustersSameVMID(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	addCluster(t, c, "b")
	at := time.Now().Add(-time.Hour).Unix()
	add := func(source, status string) {
		d, _ := json.Marshal(notify.Details{RowsTitle: "Gesicherte Server", Status: status, Rows: []notify.Row{{Kind: "VM", ID: "100", Status: status}}})
		if _, err := c.St.AddEvent(store.Event{TS: at, Severity: "info", Source: source, Title: "Datensicherung", Details: d}); err != nil {
			t.Fatal(err)
		}
	}
	add("Cluster Zuhause", "ok")
	add("Cluster B", "error")
	rep, err := c.BuildProof(ctx, core.ProofRequest{From: at - 3600, To: time.Now().Unix() + 60, Guests: []string{"vm/100"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(rep.Guests) != 2 {
		t.Fatalf("want two rows for VM 100, got %+v", rep.Guests)
	}
	for _, g := range rep.Guests {
		switch g.Cluster {
		case "Cluster B":
			if g.OK != 0 || g.Failed != 1 || g.Status != "error" || len(g.Copies) != 0 {
				t.Errorf("B: %+v", g)
			}
		case "Cluster Zuhause":
			if g.OK != 1 || g.Failed != 0 || len(g.Copies) == 0 {
				t.Errorf("A: %+v", g)
			}
		default:
			t.Errorf("row without its cluster: %+v", g)
		}
	}
	if rep.Status != "error" {
		t.Fatalf("status %s %q", rep.Status, rep.Headline)
	}
}

// Deleting all backups of VM 100: every place says which cluster writes there and what the
// guest there is called; only those of the chosen guest's cluster are chosen at first.
func TestGuestBackupsTwoClusters(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	addCluster(t, c, "b")
	fake.Current.Local.AddSnapshotNS("backup", "b", "vm", "100", time.Now().Unix(), 10<<30)
	check := func(cluster string, want map[string]bool) {
		t.Helper()
		gb, err := c.FindGuestBackups(ctx, "vm", "100", cluster)
		if err != nil {
			t.Fatal(err)
		}
		got := map[string]bool{}
		for _, p := range gb.Places {
			k := p.Server + "/" + p.Store + "/" + p.NS
			got[k] = p.Match
			if k == "local/backup/b" && p.Cluster != "Cluster B" || k == "local/backup/" && p.Cluster != "Cluster Zuhause" {
				t.Errorf("%s: cluster %q", k, p.Cluster)
			}
		}
		for k, m := range want {
			if got[k] != m {
				t.Errorf("cluster %q, %s: match %v, want %v (all: %v)", cluster, k, got[k], m, got)
			}
		}
	}
	check("cluster", map[string]bool{"local/backup/": true, "local/backup/b": false, "buero/offsite/": false})
	check("b", map[string]bool{"local/backup/": false, "local/backup/b": true, "buero/offsite/": false})
	check("", map[string]bool{"local/backup/": false, "local/backup/b": false}) // two clusters have it

	// A cluster that does not answer is reported, not silently left out.
	fake.Current.PVE.FailNext("/cluster/resources", 10)
	gb, err := c.FindGuestBackups(ctx, "vm", "100", "b")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(strings.Join(gb.Errors, " "), "Cluster Zuhause") {
		t.Fatalf("errors: %v", gb.Errors)
	}
}

// Disaster recovery into a cluster takes a guest's backups from that cluster's namespace when
// another namespace holds a newer backup of the same ID; a guest only another cluster backed up
// can still come back.
func TestDRCandidates(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	addCluster(t, c, "b")
	now := time.Now().Unix()
	snaps := []prox.Snapshot{
		{NS: "", Type: "vm", ID: "100", Time: now - 86400},
		{NS: "b", Type: "vm", ID: "100", Time: now},
		{NS: "b", Type: "vm", ID: "300", Time: now},
		{NS: "kopie", Type: "vm", ID: "101", Time: now},
	}
	pick := func(cluster string) map[string]string {
		out := map[string]string{}
		for _, s := range c.DRCandidates(ctx, cluster, "local", "backup", snaps) {
			out[s.Type+"/"+s.ID] += s.NS + ";"
		}
		return out
	}
	if got := pick("cluster"); got["vm/100"] != ";" || got["vm/300"] != "b;" || got["vm/101"] != "kopie;" {
		t.Fatalf("into A: %v", got)
	}
	if got := pick("b"); got["vm/100"] != "b;" {
		t.Fatalf("into B: %v", got)
	}
}

// A recovery that was running when the appliance stopped is closed at the next start, with a
// message, instead of showing "running" for ever.
func TestDisasterInterruptedByRestart(t *testing.T) {
	c := newCore(t)
	run := core.DRRun{ID: "20261222-010000", Status: "running", ServerName: "Diese Appliance", ClusterName: "Cluster Zuhause", Begin: time.Now().Add(-time.Hour).Unix(),
		DRRequest: core.DRRequest{Store: "backup", Node: "pve1", Guests: []core.DRGuest{{Type: "vm", ID: "100", Status: "ok"}, {Type: "vm", ID: "101", Status: "restoring"}, {Type: "vm", ID: "102", Status: "waiting"}}}}
	if err := c.St.Put(core.KindDRRun, run.ID, run); err != nil {
		t.Fatal(err)
	}
	c.EndInterruptedDRForTest()
	runs := c.DisasterRuns()
	if len(runs) != 1 || runs[0].Status != "error" || runs[0].End == 0 {
		t.Fatalf("run: %+v", runs)
	}
	if g := runs[0].Guests; g[0].Status != "ok" || g[1].Status != "error" || g[2].Status != "skipped" {
		t.Fatalf("guests: %+v", g)
	}
	if !strings.Contains(eventTitles(t, c), "Notfall-Wiederherstellung unterbrochen") {
		t.Fatalf("no message:\n%s", eventTitles(t, c))
	}
}

// Two jobs that start together are two runs, each counted for its own job.
func TestJobRunsTwoJobsAtOnce(t *testing.T) {
	old := fake.VzdumpDuration
	fake.VzdumpDuration = 0
	t.Cleanup(func() { fake.VzdumpDuration = old })
	c := newCore(t)
	ctx := context.Background()
	pve, _, _ := c.PVE("cluster")
	for _, j := range [][2]string{{"backup-a", "100"}, {"backup-b", "101"}} {
		if err := pve.CreateBackupJob(ctx, map[string]any{"id": j[0], "schedule": "23:00", "storage": "pbs-appliance", "vmid": j[1], "enabled": 1}); err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []string{"backup-a", "backup-b"} {
		upids, _, err := c.RunBackupJob(ctx, "cluster", id)
		if err != nil || len(upids) != 1 {
			t.Fatal(upids, err)
		}
		if _, err := pve.WaitTask(ctx, upids[0], time.Minute); err != nil {
			t.Fatal(err)
		}
	}
	ov := c.BuildOverview(ctx)
	c.RecordJobRunsForTest(ctx, &ov, time.Now())
	runs := map[string]int{}
	for _, card := range c.JobCards(ctx) {
		runs[card.Key] = len(card.Runs)
	}
	if runs["pve:cluster:backup-a"] != 1 || runs["pve:cluster:backup-b"] != 1 {
		t.Fatalf("runs: %v", runs)
	}
}

// "Run now" of a job that backs up a resource pool starts the guests of the pool.
func TestRunPoolJob(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	fake.Current.PVE.SetPool(101, "dateien")
	fake.Current.PVE.SetPool(102, "dateien")
	fake.Current.PVE.AddJob(prox.BackupJob{ID: "pool-job", Schedule: "23:00", Storage: "pbs-appliance", Pool: "dateien"})
	upids, _, err := c.RunBackupJob(ctx, "cluster", "pool-job")
	if err != nil || len(upids) == 0 {
		t.Fatalf("pool job: %v %v", upids, err)
	}
	got := ""
	for _, u := range upids {
		got += u
	}
	if !strings.Contains(got, ":101,") && !strings.Contains(got, ":101:") || !strings.Contains(got, "102") || strings.Contains(got, ":100") {
		t.Fatalf("started: %v", upids)
	}
}

// One failed SMART read keeps what the appliance knew about the disk and sends no message.
func TestDiskHealthFailedRead(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	c.CheckDisksNow(ctx)
	ssd := findHealth(t, c, "2117E5A1B2C3")
	if ssd.Status != "warning" || ssd.Smart.Wearout != 8 {
		t.Fatalf("worn SSD: %+v", ssd)
	}
	before := eventTitles(t, c)
	fake.Current.PVE.FailNext("/nodes/pve2/disks/smart", 50)
	c.CheckDisksNow(ctx)
	after := findHealth(t, c, "2117E5A1B2C3")
	if after.Status != "warning" || after.Smart.Wearout != 8 || after.LastCheck != ssd.LastCheck || !strings.Contains(after.Note, "nicht lesbar") {
		t.Fatalf("after a failed read: %+v", after)
	}
	if eventTitles(t, c) != before {
		t.Fatalf("messages after a failed read:\n%s", eventTitles(t, c))
	}
}

// When the free space of the storage under the disk cannot be read, the plan says so instead of
// "no space left".
func TestGrowFreeSpaceUnreadable(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	if _, err := c.EnableSSH(ctx, "buero", "10.20.0.5", 22, "root"); err != nil {
		t.Fatal(err)
	}
	fake.Current.PVE.FailNext("/nodes/pve2/storage", 50)
	p, err := c.PlanGrow(ctx, "buero", "offsite")
	if err != nil || !strings.Contains(p.Problem, "nicht lesbar") {
		t.Fatalf("plan: %+v %v", p, err)
	}
}

// The daily host backup that does not reach Proxmox VE is tried again after an hour.
func TestHostBackupClusterUnreached(t *testing.T) {
	old := fake.HostBackupDuration
	fake.HostBackupDuration = 0
	t.Cleanup(func() { fake.HostBackupDuration = old })
	c := newCore(t)
	shell := &fake.NodeShell{PBS: fake.Current.Local, Store: "backup", Node: "pve1"}
	c.NodeRunner = func(_ core.PVECluster, node string) hostexec.Runner { return shell }
	if err := c.St.SetSetting("hostbackup-sched", map[string]int64{}); err != nil {
		t.Fatal(err)
	}
	fake.Current.PVE.FailNext("/nodes", 1)
	now := time.Now()
	c.ScheduleHostBackupsForTest(now)
	time.Sleep(300 * time.Millisecond)
	if shell.Runs() != 0 {
		t.Fatal("ran although Proxmox VE did not answer")
	}
	c.ScheduleHostBackupsForTest(now.Add(10 * time.Minute)) // waits for the hour
	time.Sleep(300 * time.Millisecond)
	if shell.Runs() != 0 {
		t.Fatal("tried again too soon")
	}
	c.ScheduleHostBackupsForTest(now.Add(61 * time.Minute))
	for i := 0; i < 200 && shell.Runs() == 0; i++ {
		time.Sleep(10 * time.Millisecond)
	}
	if shell.Runs() == 0 {
		t.Fatal("not tried again")
	}
}

// Two clusters with a node of the same name must not back it up into the same group host/<node>.
func TestHostBackupNodeNameClash(t *testing.T) {
	old := fake.HostBackupDuration
	fake.HostBackupDuration = 0
	t.Cleanup(func() { fake.HostBackupDuration = old })
	c := newCore(t)
	ctx := context.Background()
	b := addClusterNodes(t, c, []string{"pve1"}, "")
	conf := core.HostBackupConf{Enabled: true, Storage: "pbs-b", Time: "03:00", Keep: 7, Port: 22, User: "root"}
	errs, err := c.SetHostBackup(ctx, "b", conf)
	if err != nil || !strings.Contains(errs["storage"], "pve1") {
		t.Fatalf("clash not refused: %v %v", errs, err)
	}
	// configured before this check: the run refuses the node
	all := map[string]core.HostBackupConf{}
	_ = c.St.GetSetting("hostbackup", &all)
	all["b"] = conf
	if err := c.St.SetSetting("hostbackup", all); err != nil {
		t.Fatal(err)
	}
	if err := c.RunHostBackup(ctx, "cluster", "pve1"); err == nil || !strings.Contains(err.Error(), "Cluster B") {
		t.Fatalf("run: %v", err)
	}
	if err := c.RunHostBackup(ctx, "cluster", "pve2"); err != nil {
		t.Fatalf("other node: %v", err)
	}
	// with a namespace of its own there is no clash
	b.RemoveStorage("pbs-b")
	b.AddStorage(prox.Storage{Storage: "pbs-b", Type: "pbs", Content: "backup", Server: "192.168.10.20", Datastore: "backup", Namespace: "b", Username: "pk95-pve@pbs!b"})
	if err := c.RunHostBackup(ctx, "cluster", "pve1"); err != nil {
		t.Fatalf("own namespace: %v", err)
	}
}

// addClusterNodes is addCluster with other node names.
func addClusterNodes(t *testing.T, c *core.Core, nodes []string, ns string) *fake.PVE {
	t.Helper()
	pve := fake.NewPVE(nodes)
	pve.AddStorage(prox.Storage{Storage: "pbs-b", Type: "pbs", Content: "backup", Server: "192.168.10.20", Datastore: "backup", Namespace: ns, Username: "pk95-pve@pbs!b"})
	srv := httptest.NewTLSServer(pve)
	t.Cleanup(srv.Close)
	sum := sha256.Sum256(srv.Certificate().Raw)
	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())
	if err := c.St.Put(core.KindPVE, "b", core.PVECluster{ID: "b", Name: "Cluster B", Host: u.Hostname(), Port: port, TokenID: "root@pam!pk95", Secret: "demo",
		Fingerprint: prox.FormatFingerprint(fmt.Sprintf("%x", sum[:]))}); err != nil {
		t.Fatal(err)
	}
	return pve
}

// A datastore whose groups cannot be read counts with what it held at the last read, and the
// coverage says that it could not be read.
func TestCoverageGroupsUnreadable(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	gs, _ := c.Coverage(ctx)
	if g := coverageOf(t, gs, "cluster", 101); g.Chain.Backup.State != "ok" {
		t.Fatalf("before: %+v", g.Chain.Backup)
	}
	fake.Current.Local.SetMounted("backup", false)
	gs, errs := c.Coverage(ctx)
	fake.Current.Local.SetMounted("backup", true)
	if !strings.Contains(strings.Join(errs, " "), "backup") {
		t.Fatalf("errors: %v", errs)
	}
	if g := coverageOf(t, gs, "cluster", 101); g.Chain.Backup.State == "bad" || g.LastBackup == 0 {
		t.Fatalf("a datastore not read made the guest look unsaved: %+v", g.Chain.Backup)
	}
}
