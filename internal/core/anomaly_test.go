package core_test

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

// The demo PBS has two weeks of backups; the newest backup of VM 102 brought 74 GiB of new
// data instead of about 4 GiB. The scan reports it once, protects the backup before it and
// lifts that protection when someone marks the report as checked.
func TestAnomalies(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	now := time.Now()
	c.ScanAnomalies(ctx, now)
	open := c.OpenAnomalies()
	if len(open) != 1 {
		t.Fatalf("want one unusual backup, got %+v", open)
	}
	a := open[0]
	if a.Type != "vm" || a.GuestID != "102" || a.Kind != "burst" || a.Upload != 74<<30 || a.NormalUp < 3<<30 || a.NormalUp > 5<<30 {
		t.Fatalf("anomaly: %+v", a)
	}
	if !a.KeptOwn || a.Kept == 0 || a.Kept >= a.Time {
		t.Fatalf("last normal backup not kept: %+v", a)
	}
	pbs, _, err := c.PBS("local")
	if err != nil {
		t.Fatal(err)
	}
	protected := func() bool {
		snaps, _ := pbs.Snapshots(ctx, "backup", "")
		for _, s := range snaps {
			if s.Type == "vm" && s.ID == "102" && s.Time == a.Kept {
				return s.Protected
			}
		}
		t.Fatal("kept backup missing")
		return false
	}
	if !protected() {
		t.Fatal("kept backup is not protected on the server")
	}
	if !strings.Contains(eventTitles(t, c), "Auffällige Sicherung: VM 102") {
		t.Fatalf("not reported:\n%s", eventTitles(t, c))
	}
	// a later scan reads nothing twice and reports nothing again
	c.ScanAnomalies(ctx, now.Add(11*time.Minute))
	if n := len(c.Anomalies()); n != 1 {
		t.Fatalf("reported again: %d", n)
	}
	if _, err := c.AckAnomaly(ctx, a.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	if len(c.OpenAnomalies()) != 0 || protected() {
		t.Fatal("ack must close the report and lift the protection")
	}
}

// Several unusual backups in a row: the one before all of them stays protected, not the unusual
// one right before, and only marking the last report as checked lifts the protection.
func TestAnomaliesInARow(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pbs, _, err := c.PBS("local")
	if err != nil {
		t.Fatal(err)
	}
	protected := func(at int64) bool {
		snaps, _ := pbs.Snapshots(ctx, "backup", "")
		for _, s := range snaps {
			if s.Type == "vm" && s.ID == "102" && s.Time == at {
				return s.Protected
			}
		}
		t.Fatal("backup missing")
		return false
	}
	var times []int64 // newest first
	snaps, err := pbs.Snapshots(ctx, "backup", "")
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range snaps {
		if s.Type == "vm" && s.ID == "102" {
			times = append(times, s.Time)
		}
	}
	slices.Sort(times)
	slices.Reverse(times)
	// yesterday's backup was unusual already, the one before it is kept for that
	if err := pbs.SetProtected(ctx, "backup", "", "vm", "102", times[2], true); err != nil {
		t.Fatal(err)
	}
	first := core.BackupAnomaly{ID: "first", ServerID: "local", Store: "backup", Type: "vm", GuestID: "102", Time: times[1], Kind: "burst", Kept: times[2], KeptOwn: true}
	if err := c.St.SetSetting("anomalies", map[string]any{"version": 2, "list": []core.BackupAnomaly{first}}); err != nil {
		t.Fatal(err)
	}
	c.ScanAnomalies(ctx, time.Now())
	open := c.OpenAnomalies()
	if len(open) != 2 || open[0].Time != times[0] {
		t.Fatalf("want a second unusual backup, got %+v", open)
	}
	if open[0].Kept != times[2] || !open[0].KeptOwn || protected(times[1]) {
		t.Fatalf("the unusual backup before was kept: %+v", open[0])
	}
	if _, err := c.AckAnomaly(ctx, "first", "admin"); err != nil {
		t.Fatal(err)
	}
	if !protected(times[2]) {
		t.Fatal("protection lifted while a report is still open")
	}
	if _, err := c.AckAnomaly(ctx, open[0].ID, "admin"); err != nil {
		t.Fatal(err)
	}
	if protected(times[2]) {
		t.Fatal("the last ack must lift the protection")
	}
}

// The ID went to another, bigger guest: every backup since is unusual against the old one.
// Marking the first as checked makes its amount the normal one, closes the later reports of
// the guest along with it and lifts the protection they kept. A scan does the same for reports
// that came in after a check.
func TestAnomaliesCheckedIsNewNormal(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pbs, _, err := c.PBS("local")
	if err != nil {
		t.Fatal(err)
	}
	var times []int64
	snaps, err := pbs.Snapshots(ctx, "backup", "")
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range snaps {
		if s.Type == "vm" && s.ID == "102" {
			times = append(times, s.Time)
		}
	}
	slices.Sort(times)
	kept := times[0]
	if err := pbs.SetProtected(ctx, "backup", "", "vm", "102", kept, true); err != nil {
		t.Fatal(err)
	}
	const gib = 1 << 30
	var hist []map[string]int64
	for i := range 10 {
		hist = append(hist, map[string]int64{"t": kept - int64(10-i)*86400, "u": 60 << 20})
	}
	report := func(id string, at int64) core.BackupAnomaly {
		hist = append(hist, map[string]int64{"t": at, "u": gib + gib/10})
		return core.BackupAnomaly{ID: id, ServerID: "local", Store: "backup", Type: "vm", GuestID: "102", Time: at, Kind: "burst",
			Upload: gib + gib/10, NormalUp: 60 << 20, Kept: kept, KeptOwn: true}
	}
	list := []core.BackupAnomaly{report("a", kept+86400), report("b", kept+2*86400), report("c", kept+3*86400)}
	set := func(l []core.BackupAnomaly, scanned int64) {
		t.Helper()
		if err := c.St.SetSetting("anomalies", map[string]any{"version": 2, "list": l, "hist": map[string]any{"local|backup||vm/102": hist},
			"last_scan": map[string]int64{"local": scanned}}); err != nil {
			t.Fatal(err)
		}
	}
	protected := func() bool {
		snaps, _ := pbs.Snapshots(ctx, "backup", "")
		for _, s := range snaps {
			if s.Type == "vm" && s.ID == "102" && s.Time == kept {
				return s.Protected
			}
		}
		return false
	}
	set(list, time.Now().Unix())
	n, err := c.AckAnomaly(ctx, "a", "admin")
	if err != nil || n != 2 {
		t.Fatalf("closed %d along with it (%v)", n, err)
	}
	if open := c.OpenAnomalies(); len(open) != 0 || protected() {
		t.Fatalf("still open: %+v, protected %v", open, protected())
	}
	for _, a := range c.Anomalies() {
		if a.AckBy != "admin" || a.AckAuto != (a.ID != "a") {
			t.Errorf("%s: by %q, auto %v", a.ID, a.AckBy, a.AckAuto)
		}
	}

	// checked before this version: the scan closes what came after
	if err := pbs.SetProtected(ctx, "backup", "", "vm", "102", kept, true); err != nil {
		t.Fatal(err)
	}
	list[0].AckAt, list[0].AckBy = time.Now().Unix(), "admin"
	set(list, 0) // a scan is due
	c.ScanAnomalies(ctx, time.Now())
	for _, a := range c.Anomalies() {
		if (a.ID == "b" || a.ID == "c") && (a.AckAt == 0 || !a.AckAuto || a.AckBy != "") {
			t.Errorf("%s not closed by the scan: %+v", a.ID, a)
		}
	}
	if protected() {
		t.Error("protection kept after the scan closed the reports")
	}
}

// After a scan the appliance knows the normal values of the demo guests and from where on a
// backup is unusual; a guest that is not checked has no limit.
func TestAnomalyNormals(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	c.ScanAnomalies(ctx, time.Now())
	if errs := c.SetAnomalyRules(core.AnomalyRules{Default: core.DefaultAnomalyRule, Guests: map[string]core.AnomalyRule{"vm/101": {Off: true}}}); len(errs) > 0 {
		t.Fatal(errs)
	}
	got := map[string]core.GuestNormal{}
	for _, g := range c.AnomalyNormals(ctx) {
		if g.Store == "backup" && g.ServerID == "local" {
			got[g.Type+"/"+g.GuestID] = g
		}
	}
	g := got["vm/102"]
	if g.Name != "nextcloud" || g.Count < 5 || g.NormalUp < 3<<30 || g.BurstAt != g.NormalUp*5 || g.Last == 0 || g.LastUp != 74<<30 {
		t.Fatalf("vm/102: %+v", g)
	}
	if o := got["vm/101"]; !o.Own || !o.Rule.Off || o.BurstAt != 0 || o.NormalUp == 0 {
		t.Fatalf("vm/101: %+v", o)
	}
}

// A report marked as checked while a scan reads the Backup Server stays checked: the scan merges
// into the state as it is when it ends instead of writing back what it read at the start.
func TestAnomalyAckDuringScan(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	now := time.Now()
	c.ScanAnomalies(ctx, now)
	open := c.OpenAnomalies()
	if len(open) != 1 {
		t.Fatalf("want one unusual backup, got %+v", open)
	}
	defer core.SetAnomalyMergeHookForTest(func() {
		if _, err := c.AckAnomaly(ctx, open[0].ID, "admin"); err != nil {
			t.Error(err)
		}
	})()
	c.ScanAnomalies(ctx, now.Add(11*time.Minute))
	if o := c.OpenAnomalies(); len(o) != 0 {
		t.Fatalf("the scan undid the check: %+v", o)
	}
}

// A backup task whose snapshots cannot be listed (datastore not mounted) is read again later,
// not taken as seen without its size.
func TestAnomalySnapshotListingFails(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	now := time.Now()
	fake.Current.Local.SetMounted("backup", false)
	c.ScanAnomalies(ctx, now)
	fake.Current.Local.SetMounted("backup", true)
	if n := len(c.Anomalies()); n != 0 {
		t.Fatalf("judged without the snapshot sizes: %d", n)
	}
	c.ScanAnomalies(ctx, now.Add(11*time.Minute))
	if open := c.OpenAnomalies(); len(open) != 1 || open[0].GuestID != "102" || open[0].Size == 0 {
		t.Fatalf("the tasks were not read again: %+v", open)
	}
}

// A report marked as checked more than 30 days ago leaves the list, but the normal value of the
// guest keeps starting at its backup.
func TestAnomalyCheckedOutlivesReport(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	now := time.Now()
	at := now.Add(-40 * 24 * time.Hour).Unix()
	old := core.BackupAnomaly{ID: "old", ServerID: "local", Store: "backup", Type: "vm", GuestID: "102", Time: at, Kind: "burst",
		AckAt: now.Add(-31 * 24 * time.Hour).Unix(), AckBy: "admin"}
	if err := c.St.SetSetting("anomalies", map[string]any{"version": 2, "list": []core.BackupAnomaly{old}}); err != nil {
		t.Fatal(err)
	}
	c.ScanAnomalies(ctx, now)
	for _, a := range c.Anomalies() {
		if a.ID == "old" {
			t.Fatal("old checked report kept in the list")
		}
	}
	for _, g := range c.AnomalyNormals(ctx) {
		if g.ServerID == "local" && g.Store == "backup" && g.Type == "vm" && g.GuestID == "102" && g.NS == "" {
			if g.Since != at {
				t.Fatalf("normal value starts at %d, want %d", g.Since, at)
			}
			return
		}
	}
	t.Fatal("vm/102 has no normal value")
}
