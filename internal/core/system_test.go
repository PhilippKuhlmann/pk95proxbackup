package core_test

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

func findHealth(t *testing.T, c *core.Core, disk string) core.DiskHealthState {
	t.Helper()
	for _, h := range c.DiskHealths() {
		if h.Disk == disk || strings.HasSuffix(h.ID, "/"+disk) {
			return h
		}
	}
	t.Fatalf("disk %s not found", disk)
	return core.DiskHealthState{}
}

func eventTitles(t *testing.T, c *core.Core) string {
	t.Helper()
	evs, err := c.St.Events(context.Background(), "", 0, 100)
	if err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	for _, e := range evs {
		b.WriteString(e.Title + "\n")
	}
	return b.String()
}

func TestDiskHealth(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	c.CheckDisksNow(ctx)

	a := findHealth(t, c, "sdc")
	if a.Status != "ok" || !a.Present || a.Smart.PowerOnHours != 8760 || a.Smart.Temperature != 34 {
		t.Fatalf("disk A: %+v", a)
	}
	if a.Rotation != "demo/a1" || !strings.Contains(a.Use, "Platte A") {
		t.Fatalf("disk A must be recognised as rotation disk: %q %q", a.Rotation, a.Use)
	}
	// 8 replaced sectors that were there when the appliance first saw the disk: normal wear
	spare := findHealth(t, c, "sdd")
	if spare.Status != "ok" || spare.Smart.Reallocated != 8 || len(spare.Problems) != 0 || !strings.Contains(spare.Info, "8 defekte Sektoren wurden durch Reserve ersetzt, seit") {
		t.Fatalf("spare disk: %+v", spare)
	}
	// two more: watch it
	fake.Current.Local.SetSmart("sdd", fake.SmartATA("passed", 10, 0, 21505, 38))
	c.CheckDisksNow(ctx)
	if spare = findHealth(t, c, "sdd"); spare.Status != "warning" || spare.ReallocGrewAt == 0 || !strings.Contains(spare.Problems[0], "dazugekommen") {
		t.Fatalf("spare disk with new replaced sectors: %+v", spare)
	}
	if !strings.Contains(eventTitles(t, c), "Festplatte zeigt erste Fehler: Seagate Expansion HDD") {
		t.Fatalf("new replaced sectors not reported:\n%s", eventTitles(t, c))
	}
	if v := findHealth(t, c, "sdb"); v.Status != "unknown" || !v.Virtual {
		t.Fatalf("virtual disk: %+v", v)
	}
	if u := findHealth(t, c, "sde"); u.Status != "unknown" || !strings.Contains(u.Note, "USB") {
		t.Fatalf("usb disk without SMART: %+v", u)
	}
	ssd := findHealth(t, c, "2117E5A1B2C3")
	if ssd.Status != "warning" || ssd.Smart.Wearout != 8 || ssd.Host != "pve2" {
		t.Fatalf("worn SSD: %+v", ssd)
	}
	nvme := findHealth(t, c, "S5GXNF0R123456")
	if nvme.Status != "ok" || nvme.Smart.Wearout != 97 || nvme.Smart.PowerOnHours != 9120 || nvme.Smart.MediaErrors != 0 {
		t.Fatalf("nvme: %+v", nvme)
	}
	// Which disks matter for the backup: the appliance runs as VM 120 on pve1 with its system on
	// local-lvm (NVMe) and its datastore disk on the ZFS pool tank (WD Red). pve2 holds nothing of it.
	if !nvme.Relevant || !strings.Contains(nvme.Use, "Appliance-VM: scsi0 auf local-lvm") {
		t.Fatalf("nvme under the appliance: %+v", nvme)
	}
	if wd := findHealth(t, c, "WD-WCC7K1234567"); !wd.Relevant || !strings.Contains(wd.Use, "Appliance-VM: scsi1 auf tank") {
		t.Fatalf("WD Red under the datastore disk: relevant %v, use %q", wd.Relevant, wd.Use)
	}
	// The office PBS runs as VM 130 on pve2: its datastore lies on the ZFS pool there (sdb).
	if st := findHealth(t, c, "ZGY8ABCD"); !st.Relevant || !strings.Contains(st.Use, "PBS Büro (extern): scsi0, scsi1 auf tank") {
		t.Fatalf("disk under the office PBS: relevant %v, use %q", st.Relevant, st.Use)
	}
	if ssd.Relevant {
		t.Fatal("the system SSD of pve2 has nothing to do with the backup")
	}
	if m := c.DiskMapInfo(); !m.Found || !strings.Contains(strings.Join(m.Lines, "\n"), "PBS Büro (extern) läuft als VM 130") {
		t.Fatalf("disk map: %+v", m)
	}
	if findHealth(t, c, "sdb").Relevant || !a.Relevant || !spare.Relevant {
		t.Fatal("relevance on the backup server")
	}
	titles := eventTitles(t, c)
	if !strings.Contains(titles, "Festplatte zeigt erste Fehler: Seagate Expansion HDD") {
		t.Fatalf("warnings must be reported:\n%s", titles)
	}
	if strings.Contains(titles, "CT500MX500SSD1") {
		t.Fatalf("a disk without relation to the backup must stay quiet:\n%s", titles)
	}

	// The rotation page shows the health of disk A.
	for _, r := range c.RotationStates(ctx) {
		for _, d := range r.Disks {
			if d.Key == "a1" && (d.Health == nil || d.Health.Status != "ok") {
				t.Fatalf("rotation disk health: %+v", d.Health)
			}
		}
	}

	// The spare disk gets worse: unreadable sectors → replace it.
	fake.Current.Local.SetSmart("sdd", fake.SmartATA("passed", 10, 3, 21510, 38))
	c.CheckDisksNow(ctx)
	if spare = findHealth(t, c, "sdd"); spare.Status != "error" || spare.Smart.Pending != 3 {
		t.Fatalf("spare disk after more errors: %+v", spare)
	}
	if !strings.Contains(eventTitles(t, c), "Festplatte bald tauschen: Seagate Expansion HDD") {
		t.Fatal("error must be reported")
	}
	// The NVMe of pve1 reports its first read error: it came up just now, so watch it.
	fake.Current.PVE.SetNodeSmart("pve1", "/dev/nvme0n1", fake.PVESmartNVMe(3, 1, 9130, 41))
	c.CheckDisksNow(ctx)
	if nvme = findHealth(t, c, "S5GXNF0R123456"); nvme.Status != "warning" || nvme.MediaGrewAt == 0 || !strings.Contains(nvme.Problems[0], "dazugekommen") || len(nvme.MediaLog) != 2 {
		t.Fatalf("nvme with a new read error: %+v", nvme)
	}
	if !strings.Contains(eventTitles(t, c), "Festplatte zeigt erste Fehler: Samsung SSD 980 PRO 1TB") {
		t.Fatalf("new read error not reported:\n%s", eventTitles(t, c))
	}
	// Five more within the month: replace it.
	fake.Current.PVE.SetNodeSmart("pve1", "/dev/nvme0n1", fake.PVESmartNVMe(3, 6, 9140, 41))
	c.CheckDisksNow(ctx)
	if nvme = findHealth(t, c, "S5GXNF0R123456"); nvme.Status != "error" || !strings.Contains(nvme.Problems[0], "in den letzten 30 Tagen") {
		t.Fatalf("nvme with many new read errors: %+v", nvme)
	}
	if !strings.Contains(eventTitles(t, c), "Festplatte bald tauschen: Samsung SSD 980 PRO 1TB") {
		t.Fatalf("burst not reported:\n%s", eventTitles(t, c))
	}
	// No change: no further event.
	before := strings.Count(eventTitles(t, c), "Seagate")
	c.CheckDisksNow(ctx)
	if n := strings.Count(eventTitles(t, c), "Seagate"); n != before {
		t.Fatalf("unchanged disk reported again (%d → %d)", before, n)
	}
}

func TestEvaluateSmart(t *testing.T) {
	r := prox.NewSmartReport()
	if s, p := core.EvaluateSmart(r); s != "ok" || len(p) != 0 {
		t.Fatalf("unknown values: %s %v", s, p)
	}
	r.Health = "failed"
	if s, _ := core.EvaluateSmart(r); s != "error" {
		t.Fatalf("failed self test must be an error, got %s", s)
	}
	r = prox.NewSmartReport()
	r.Reallocated, r.Temperature = 1, 65
	s, p := core.EvaluateSmart(r)
	if s != "warning" || len(p) != 1 || !strings.Contains(p[0], "65 °C") {
		t.Fatalf("got %s %v", s, p)
	}
}

// Replaced sectors: a few that stay put are fine, new ones are worth watching, ten new ones
// within 30 days or a hundred in all are not.
func TestEvaluateReallocated(t *testing.T) {
	now := time.Date(2026, 11, 20, 10, 0, 0, 0, time.Local)
	day := func(d int) int64 { return now.AddDate(0, 0, -d).Unix() }
	r := prox.NewSmartReport()
	r.Reallocated = 30
	if s, p, info := core.EvaluateSmartHist(r, core.SmartHistory{ReallocLog: []core.MediaPoint{{At: day(60), N: 30}}}, now); s != "ok" || len(p) != 0 || !strings.Contains(info, "seit 21.09.2026 keiner dazugekommen") {
		t.Fatalf("old replaced sectors: %s %v %q", s, p, info)
	}
	hist := core.SmartHistory{ReallocLog: []core.MediaPoint{{At: day(60), N: 25}, {At: day(5), N: 30}}, ReallocGrewAt: day(5)}
	if s, p, _ := core.EvaluateSmartHist(r, hist, now); s != "warning" || !strings.Contains(p[0], "15.11.2026 dazugekommen") {
		t.Fatalf("new replaced sectors: %s %v", s, p)
	}
	hist = core.SmartHistory{ReallocLog: []core.MediaPoint{{At: day(60), N: 12}, {At: day(5), N: 30}}, ReallocGrewAt: day(5)}
	if s, p, _ := core.EvaluateSmartHist(r, hist, now); s != "error" || !strings.Contains(p[0], "18 davon in den letzten 30 Tagen") {
		t.Fatalf("many new replaced sectors: %s %v", s, p)
	}
	r.Reallocated = 150
	if s, p, _ := core.EvaluateSmartHist(r, core.SmartHistory{ReallocLog: []core.MediaPoint{{At: day(60), N: 150}}}, now); s != "warning" || !strings.Contains(p[0], "viele") {
		t.Fatalf("many replaced sectors: %s %v", s, p)
	}
}

// Read errors of the flash memory: one or two old ones are fine, new ones are worth watching,
// many or many new ones mean the SSD should be replaced.
func TestEvaluateMediaErrors(t *testing.T) {
	now := time.Date(2026, 11, 20, 10, 0, 0, 0, time.Local)
	day := func(d int) int64 { return now.AddDate(0, 0, -d).Unix() }
	r := prox.NewSmartReport()
	r.MediaErrors = 1
	// Seen with one error since 60 days, never more: healthy, with a remark.
	log := []core.MediaPoint{{At: day(60), N: 1}}
	if s, p, info := core.EvaluateSmartAt(r, log, 0, now); s != "ok" || len(p) != 0 || !strings.Contains(info, "seit 21.09.2026 keiner dazugekommen") {
		t.Fatalf("one old error: %s %v %q", s, p, info)
	}
	// Came up three days ago: watch it.
	log = []core.MediaPoint{{At: day(60), N: 0}, {At: day(3), N: 1}}
	if s, p, info := core.EvaluateSmartAt(r, log, day(3), now); s != "warning" || !strings.Contains(p[0], "17.11.2026 dazugekommen") || info != "" {
		t.Fatalf("new error: %s %v %q", s, p, info)
	}
	// Two that came long ago and stayed: fine again.
	r.MediaErrors = 2
	if s, _, info := core.EvaluateSmartAt(r, []core.MediaPoint{{At: day(80), N: 1}, {At: day(40), N: 2}}, day(40), now); s != "ok" || !strings.Contains(info, "seit 11.10.2026") {
		t.Fatalf("two old errors: %s %q", s, info)
	}
	// Three or more stay worth watching.
	r.MediaErrors = 4
	if s, p, _ := core.EvaluateSmartAt(r, []core.MediaPoint{{At: day(80), N: 4}}, day(80), now); s != "warning" || !strings.Contains(p[0], "beobachten") {
		t.Fatalf("four old errors: %s %v", s, p)
	}
	// Five new within 30 days: replace.
	r.MediaErrors = 6
	if s, p, _ := core.EvaluateSmartAt(r, []core.MediaPoint{{At: day(80), N: 1}, {At: day(10), N: 6}}, day(10), now); s != "error" || !strings.Contains(p[0], "5 davon in den letzten 30 Tagen") {
		t.Fatalf("burst: %s %v", s, p)
	}
	// Many: replace, with or without history.
	r.MediaErrors = 12
	if s, _ := core.EvaluateSmart(r); s != "error" {
		t.Fatalf("many errors: %s", s)
	}
	// Without history one error is fine, three are worth watching.
	r.MediaErrors = 1
	if s, _, info := core.EvaluateSmartAt(r, nil, 0, now); s != "ok" || !strings.Contains(info, "solange keiner dazukommt") {
		t.Fatalf("no history: %s %q", s, info)
	}
}

func TestRecordMedia(t *testing.T) {
	now := time.Date(2026, 11, 20, 10, 0, 0, 0, time.Local)
	var log []core.MediaPoint
	log = core.RecordMediaForTest(log, -1, 0, now.AddDate(0, 0, -210))
	if log != nil {
		t.Fatalf("no value, no log: %v", log)
	}
	log = core.RecordMediaForTest(log, 0, now.AddDate(0, 0, -200).Unix(), now.AddDate(0, 0, -200))
	log = core.RecordMediaForTest(log, 1, 0, now.AddDate(0, 0, -150))
	log = core.RecordMediaForTest(log, 1, 0, now.AddDate(0, 0, -100))
	log = core.RecordMediaForTest(log, 2, 0, now.AddDate(0, 0, -95))
	log = core.RecordMediaForTest(log, 3, 0, now.AddDate(0, 0, -20))
	log = core.RecordMediaForTest(log, 3, 0, now)
	// Older than 90 days is dropped except the count at the start of the window.
	if len(log) != 2 || log[0].N != 2 || log[1].N != 3 {
		t.Fatalf("log: %+v", log)
	}
}

func TestNewerVersion(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{{"1.5.0", "1.4.0", true}, {"1.4.0", "1.4.0", false}, {"1.10.0", "1.9.3", true}, {"v2.0", "1.99.9", true},
		{"1.4.0", "1.5.0", false}, {"1.5.0", "dev", false}, {"1.5.0-rc1", "1.4.9", true}} {
		if got := core.NewerVersion(c.a, c.b); got != c.want {
			t.Errorf("NewerVersion(%q, %q) = %v", c.a, c.b, got)
		}
	}
}

func TestUpdateInstall(t *testing.T) {
	c := newCore(t)
	gh := fake.NewGitHub("1.5.0")
	defer gh.Close()
	oldAPI, oldWeb := core.GitHubAPI, core.GitHubWeb
	core.GitHubAPI, core.GitHubWeb = gh.URL, gh.URL
	defer func() { core.GitHubAPI, core.GitHubWeb = oldAPI, oldWeb }()
	c.Version = "1.4.0"
	got := make(chan []byte, 1)
	c.InstallBinary = func(_ context.Context, bin []byte, version string) error {
		if version != "1.5.0" {
			t.Errorf("version %q", version)
		}
		got <- bin
		return nil
	}
	info, err := c.CheckUpdate(context.Background())
	if err != nil || !info.Available || info.Latest != "1.5.0" || !strings.Contains(info.Notes, "SMART") {
		t.Fatalf("check: %+v %v", info, err)
	}
	if !strings.Contains(eventTitles(t, c), "Version 1.5.0 verfügbar") {
		t.Fatal("a new version must be announced")
	}
	if err := c.InstallUpdate(); err != nil {
		t.Fatal(err)
	}
	select {
	case bin := <-got:
		if !bytes.Equal(bin, gh.Binary) {
			t.Fatal("installed binary differs from the release")
		}
	case <-time.After(10 * time.Second):
		t.Fatalf("not installed: %+v", c.Update())
	}

	// A checksum that does not match: nothing is installed.
	gh.BadSum = true
	deadline := time.Now().Add(10 * time.Second)
	for c.InstallUpdate() != nil && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond) // the first install is still finishing
	}
	for c.Update().Phase != "failed" && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if u := c.Update(); u.Phase != "failed" || !strings.Contains(u.PhaseError, "Prüfsumme") {
		t.Fatalf("bad checksum: %+v", u)
	}
	select {
	case <-got:
		t.Fatal("binary with a wrong checksum was installed")
	default:
	}
}

func TestUpdateGuardRollsBack(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "pk95proxbackup")
	_ = os.WriteFile(exe, []byte("new"), 0o755)
	_ = os.WriteFile(exe+".old", []byte("old"), 0o755)
	m, _ := json.Marshal(map[string]any{"from": "1.4.0", "to": "1.5.0", "exe": exe})
	_ = os.WriteFile(filepath.Join(dir, "update-pending.json"), m, 0o600)
	var started string
	defer core.SetExecForTest(func(p string, _ []string, _ []string) error { started = p; return nil })()
	for i := 0; i < 3; i++ {
		core.UpdateGuard(dir, "1.5.0")
	}
	if b, _ := os.ReadFile(exe); string(b) != "new" || started != "" {
		t.Fatal("three starts are allowed")
	}
	core.UpdateGuard(dir, "1.5.0") // fourth start: back to the old program
	if b, _ := os.ReadFile(exe); string(b) != "old" || started != exe {
		t.Fatalf("not rolled back: %q started %q", b, started)
	}
	if _, err := os.Stat(filepath.Join(dir, "update-rolledback.json")); err != nil {
		t.Fatal("the rollback must be reported after the start")
	}
	if _, err := os.Stat(filepath.Join(dir, "update-pending.json")); err == nil {
		t.Fatal("marker must be gone")
	}
}

func TestSelfBackupRoundTrip(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	root := t.TempDir()
	_ = os.MkdirAll(filepath.Join(root, "etc/proxmox-backup"), 0o700)
	_ = os.WriteFile(filepath.Join(root, "etc/proxmox-backup/datastore.cfg"), []byte("datastore: backup\n\tpath /mnt/datastore/backup\n"), 0o600)
	_ = os.WriteFile(filepath.Join(root, "etc/proxmox-backup/.datastore.lck"), nil, 0o600)
	oldRoot := core.SystemRoot
	core.SystemRoot = root
	defer func() { core.SystemRoot = oldRoot }()

	if err := c.SetSelfBackup(true, ""); err == nil {
		t.Fatal("enabling without a password must fail")
	}
	if err := c.SetSelfBackup(true, "zu-kurz"); err == nil {
		t.Fatal("short password must be refused")
	}
	const pw = "Pferd-Batterie-Heftklammer"
	if err := c.SetSelfBackup(true, pw); err != nil {
		t.Fatal(err)
	}
	// Older backups beyond the 14 kept ones are removed; those of versions up to 1.81 in the
	// root namespace go once the backup is in its own namespace, unless someone else wrote them.
	for i := 1; i <= 15; i++ {
		at := time.Now().Add(-time.Duration(i) * 24 * time.Hour).Unix()
		fake.Current.Local.AddBlobNS("backup", core.SelfBackupNS, "host", "pk95proxbackup", at, "pk95proxbackup.conf.blob", []byte("alt"))
		fake.Current.Local.AddBlob("backup", "host", "pk95proxbackup", at, "pk95proxbackup.conf.blob", []byte("alt"))
		fake.Current.Local.AddBlob("nas-backup", "host", "pk95proxbackup", at, "pk95proxbackup.conf.blob", []byte("alt"))
	}
	fake.Current.Local.SetOwner("nas-backup", "", "host", "pk95proxbackup", "root@pam!pve-hostbackup")
	_ = c.St.SetSetting("marker", "vorher")
	// a session that exists when the backup is made and is ended afterwards
	uid, _ := c.St.CreateUser("alt", "x")
	_ = c.St.CreateSession("alte-sitzung", uid, time.Hour)
	c.WatchDeletions(ctx) // the moving of the old backups raises no deletion alarm
	if err := c.RunSelfBackup(ctx); err != nil {
		t.Fatal(err)
	}
	c.WatchDeletions(ctx)
	if evs, _ := c.St.Events(ctx, "critical", 0, 50); len(evs) != 0 {
		t.Fatalf("alarm: %s", evs[0].Title)
	}
	info := c.SelfBackup()
	if info.LastOK == 0 || len(info.Targets) != 2 || info.LastError != "" {
		t.Fatalf("backup: %+v", info)
	}
	found := c.FindConfigBackups(ctx)
	inBackup := 0
	for _, f := range found {
		if f.Store == "backup" {
			inBackup++
		}
	}
	if inBackup != 14 {
		t.Fatalf("kept %d backups in datastore backup, want 14", inBackup)
	}
	pbs, _, _ := c.PBS("local")
	for store, want := range map[string]int{"backup": 0, "nas-backup": 15} {
		snaps, _ := pbs.Snapshots(ctx, store, "")
		n := 0
		for _, sn := range snaps {
			if sn.Type == "host" && sn.ID == "pk95proxbackup" {
				n++
			}
		}
		if n != want {
			t.Fatalf("%s: %d backups left in the root namespace, want %d", store, n, want)
		}
	}
	newest := found[0]
	if newest.NS != core.SelfBackupNS {
		t.Fatalf("newest backup not in its namespace: %+v", newest)
	}
	_ = c.St.SetSetting("marker", "nachher")

	data, err := c.LoadConfigBackup(ctx, newest.ServerID, newest.Store, newest.Time)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(data, []byte("PK95CFG2")) || bytes.Contains(data, []byte("vorher")) {
		t.Fatal("backup must be encrypted")
	}
	if _, err := c.RestoreConfig(ctx, data, "falsches-passwort-123"); err == nil || !strings.Contains(err.Error(), "Passwort") {
		t.Fatalf("wrong password: %v", err)
	}
	restarted := make(chan bool, 1)
	c.Restart = func() { restarted <- true }
	man, err := c.RestoreConfig(ctx, data, pw)
	if err != nil {
		t.Fatal(err)
	}
	if !man.PBS || man.Files < 2 {
		t.Fatalf("manifest: %+v", man)
	}
	select {
	case <-restarted:
	case <-time.After(5 * time.Second):
		t.Fatal("restore must restart the program")
	}
	// At the next start the restored database replaces the current one.
	if err := core.ApplyStagedRestore(c.DataDir); err != nil {
		t.Fatal(err)
	}
	st, err := store.Open(filepath.Join(c.DataDir, "pk95proxbackup.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	var marker string
	_ = st.GetSetting("marker", &marker)
	if marker != "vorher" {
		t.Fatalf("restored marker %q", marker)
	}
	// sessions do not come back with the backup (one ended since then would work again)
	if _, err := st.SessionUser("alte-sitzung", store.SessionLimits{}); err == nil {
		t.Fatal("a session from the backup must not be restored")
	}
	if _, err := os.Stat(filepath.Join(c.DataDir, "restore-staging")); err == nil {
		t.Fatal("staging must be cleaned up")
	}
}

func TestDiskLabel(t *testing.T) {
	for _, c := range []struct{ vendor, model, want string }{
		{"INTEL SS", "INTEL_SSDSC2KB960G8", "INTEL SSDSC2KB960G8"},
		{"unknown", "SanDisk Extreme Pro 500GB", "SanDisk Extreme Pro 500GB"},
		{"ATA", "WDC_WD30EZRX-00D8PB0", "WDC WD30EZRX-00D8PB0"},
		{"Seagate", "Expansion HDD", "Seagate Expansion HDD"},
		{"QEMU", "QEMU HARDDISK", "QEMU HARDDISK"},
		{"", "", "sdz"},
	} {
		if got := core.DiskLabel(core.DiskHealth{Vendor: c.vendor, Model: c.model, Disk: "/dev/sdz"}); got != c.want {
			t.Errorf("DiskLabel(%q, %q) = %q, want %q", c.vendor, c.model, got, c.want)
		}
	}
}

// The backup of the appliance goes to the chosen datastores; a chosen one that is gone is an
// error (the others still get the backup). Without a choice: the datastores of this appliance.
func TestSelfBackupChosenTarget(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	oldRoot := core.SystemRoot
	core.SystemRoot = t.TempDir()
	defer func() { core.SystemRoot = oldRoot }()
	if err := c.SetSelfBackup(true, "Pferd-Batterie-Heftklammer"); err != nil {
		t.Fatal(err)
	}
	choices := c.SelfBackupChoices(ctx)
	var auto, other []core.SelfBackupChoice
	for _, ch := range choices {
		if ch.Auto {
			auto = append(auto, ch)
		} else {
			other = append(other, ch)
		}
	}
	if len(auto) == 0 || len(other) == 0 {
		t.Fatalf("choices: %+v", choices)
	}
	if err := c.SetSelfBackupDest(ctx, []string{"buero/gibt-es-nicht"}); err == nil {
		t.Fatal("unknown datastore taken")
	}
	pick := other[0]
	if err := c.SetSelfBackupDest(ctx, []string{pick.ID, pick.ID}); err != nil {
		t.Fatal(err)
	}
	if err := c.RunSelfBackup(ctx); err != nil {
		t.Fatal(err)
	}
	if info := c.SelfBackup(); len(info.Targets) != 1 || info.Targets[0] != pick.Server+": "+pick.Store || len(info.Dest) != 1 {
		t.Fatalf("chosen target: %+v", info)
	}
	// a chosen datastore that is gone meanwhile
	s := map[string]any{}
	_ = c.St.GetSetting("selfbackup", &s)
	s["dest"] = []string{pick.ID, "buero/weg"}
	_ = c.St.SetSetting("selfbackup", s)
	err := c.RunSelfBackup(ctx)
	if err == nil || !strings.Contains(err.Error(), "weg (Datastore nicht gefunden)") {
		t.Fatalf("missing target: %v", err)
	}
	if info := c.SelfBackup(); len(info.Targets) != 1 || info.LastError == "" {
		t.Fatalf("after a missing target: %+v", info)
	}
	// back to automatic
	if err := c.SetSelfBackupDest(ctx, nil); err != nil {
		t.Fatal(err)
	}
	if err := c.RunSelfBackup(ctx); err != nil {
		t.Fatal(err)
	}
	if info := c.SelfBackup(); len(info.Targets) != len(auto) || info.LastError != "" {
		t.Fatalf("automatic: %+v (auto %d)", info, len(auto))
	}
}

// A "host/pk95proxbackup" snapshot written by a token the appliance handed to Proxmox VE is
// not offered for restore and cannot be loaded: such tokens may write into the datastore.
func TestPlantedConfigBackupIgnored(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	at := time.Now().Add(365 * 24 * time.Hour).Unix()
	if !fake.Current.Local.AddBlob("nas-backup", "host", "pk95proxbackup", at, "pk95proxbackup.conf.blob", []byte("fremd")) {
		t.Skip("datastore nas-backup not mounted in the simulation")
	}
	pbs, _, _ := c.PBS("local")
	if err := pbs.ChangeOwner(ctx, "nas-backup", "host", "pk95proxbackup", "pk95-pve@pbs!pves-cluster-x"); err != nil {
		t.Fatal(err)
	}
	for _, f := range c.FindConfigBackups(ctx) {
		if f.Time == at {
			t.Fatalf("planted backup offered: %+v", f)
		}
	}
	if _, err := c.LoadConfigBackup(ctx, "local", "nas-backup", at); err == nil {
		t.Fatal("planted backup loaded")
	}
}

// An archive is bound to the snapshot it was stored as: put under another time it is not
// loaded; an old-format archive whose content is far older than its snapshot is not restored.
func TestConfigBackupBoundToSnapshot(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	core.SystemRoot = t.TempDir()
	defer func() { core.SystemRoot = "/" }()
	const pw = "Pferd-Batterie-Heftklammer"
	if err := c.SetSelfBackup(true, pw); err != nil {
		t.Fatal(err)
	}
	if err := c.SetSelfBackupDest(ctx, []string{"local/backup"}); err != nil {
		t.Fatal(err)
	}
	if err := c.RunSelfBackup(ctx); err != nil {
		t.Fatal(err)
	}
	found := c.FindConfigBackups(ctx)
	if len(found) == 0 || found[0].NS != core.SelfBackupNS {
		t.Fatalf("found %+v", found)
	}
	data, err := c.LoadConfigBackup(ctx, "local", "backup", found[0].Time)
	if err != nil {
		t.Fatal(err)
	}
	// the same archive again as a newer snapshot
	later := time.Now().Add(400 * 24 * time.Hour).Unix()
	fake.Current.Local.AddBlobNS("backup", core.SelfBackupNS, "host", "pk95proxbackup", later, "pk95proxbackup.conf.blob", data)
	if _, err := c.LoadConfigBackup(ctx, "local", "backup", later); err == nil || !strings.Contains(err.Error(), "gehört nicht zu diesem Stand") {
		t.Fatalf("archive under another time: %v", err)
	}
	// an archive of the old format put into the root namespace with a time far from its content
	old, _, err := c.SealedConfigV1ForTest()
	if err != nil {
		t.Fatal(err)
	}
	fake.Current.Local.AddBlob("nas-backup", "host", "pk95proxbackup", later, "pk95proxbackup.conf.blob", old)
	loaded, err := c.LoadConfigBackup(ctx, "local", "nas-backup", later)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.RestoreConfig(ctx, loaded, pw); err == nil || !strings.Contains(err.Error(), "passt nicht zu ihrem Zeitpunkt") {
		t.Fatalf("old content under a new time restored: %v", err)
	}
	if _, err := os.Stat(filepath.Join(c.DataDir, "restore-staging")); err == nil {
		t.Fatal("something was staged")
	}
	// the old format at its own time still restores
	now := time.Now().Unix()
	fake.Current.Local.AddBlob("nas-backup", "host", "pk95proxbackup", now, "pk95proxbackup.conf.blob", old)
	loaded, err = c.LoadConfigBackup(ctx, "local", "nas-backup", now)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.RestoreConfig(ctx, loaded, pw); err != nil {
		t.Fatalf("old format: %v", err)
	}
}
