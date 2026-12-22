package core_test

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/hostexec"
)

const linuxToken = core.LinuxHostsUser + "!lx-web01"

func fastLinux(t *testing.T) {
	t.Helper()
	t.Cleanup(fake.SetHostBackupDuration(0))
}

func addWeb01(t *testing.T, c *core.Core, ns string) core.LinuxServer {
	t.Helper()
	ls, errs, err := c.SaveLinuxServer(context.Background(), core.LinuxServer{Name: "web01", Host: "192.168.10.30", Server: "local", Store: "backup", NS: ns,
		Paths: core.LinuxDefaultPaths, Excludes: []string{"/var/www/*/cache", "*.tmp"}, Time: "1:30", Enabled: true}, true)
	if err != nil || errs != nil {
		t.Fatal(errs, err)
	}
	return ls
}

func linuxView(t *testing.T, c *core.Core, id string) core.LinuxServerView {
	t.Helper()
	for _, v := range c.LinuxServerViews(context.Background()) {
		if v.ID == id {
			return v
		}
	}
	t.Fatalf("%s not listed", id)
	return core.LinuxServerView{}
}

// Wrong values come back per field; a good server gets the backup ID from its name and a token
// that may only back up into its datastore or namespace (for the token and its user).
func TestLinuxServerSave(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	_, errs, err := c.SaveLinuxServer(ctx, core.LinuxServer{Name: " ", Host: "root@web", Port: 70000, Server: "local", Store: "gibtsnicht", NS: core.SelfBackupNS,
		Paths: []string{"etc", "/home/../root"}, Excludes: []string{"a\tb"}, Time: "25:00", Keep: 400}, true)
	if err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"name", "host", "port", "ns", "paths", "excludes", "time", "keep", "store"} {
		if errs[k] == "" {
			t.Errorf("no error for %s: %v", k, errs)
		}
	}
	if _, errs, _ := c.SaveLinuxServer(ctx, core.LinuxServer{Name: "x", Host: "x", Server: "nix", Paths: []string{"/etc"}}, true); errs["server"] == "" {
		t.Errorf("unknown server: %v", errs)
	}
	// the backup ID of the appliance's own configuration is taken
	if _, errs, _ := c.SaveLinuxServer(ctx, core.LinuxServer{Name: "PK95ProxBackup", Host: "x", Server: "local", Store: "backup", Paths: []string{"/etc"}}, true); errs["name"] == "" {
		t.Errorf("reserved ID: %v", errs)
	}
	// a node of Proxmox VE already writes host/pve1 into that datastore
	if _, errs, _ := c.SaveLinuxServer(ctx, core.LinuxServer{Name: "pve1", Host: "x", Server: "local", Store: "backup", Paths: []string{"/etc"}}, true); !strings.Contains(errs["name"], "Knoten pve1") {
		t.Errorf("clash with a node: %v", errs)
	}

	ls, errs, err := c.SaveLinuxServer(ctx, core.LinuxServer{Name: "Mail-Server Büro", Host: " 192.168.10.31 ", Server: "local", Store: "backup", NS: "/kunden/mail/",
		Paths: []string{"/etc/", "/var/mail\n/etc", ""}, Enabled: true}, true)
	if err != nil || errs != nil {
		t.Fatal(errs, err)
	}
	if ls.ID != "mail-server-buero" || ls.Host != "192.168.10.31" || ls.Port != 22 || ls.NS != "kunden/mail" || ls.Time != "01:30" || ls.Keep != 30 ||
		strings.Join(ls.Paths, ",") != "/etc,/var/mail" {
		t.Fatalf("stored: %+v", ls)
	}
	tok := core.LinuxHostsUser + "!lx-mail-server-buero"
	path := "/datastore/backup/kunden/mail"
	if !fake.Current.Local.HasLogin(tok) || !slices.Equal(fake.ACLRoles(path, tok), []string{"DatastoreBackup"}) ||
		fake.ACLPropagates(path, tok, "DatastoreBackup") || !slices.Equal(fake.ACLRoles(path, core.LinuxHostsUser), []string{"DatastoreBackup"}) {
		t.Fatalf("token %v, rights %v / user %v", fake.Current.Local.HasLogin(tok), fake.ACLRoles(path, tok), fake.ACLRoles(path, core.LinuxHostsUser))
	}
	if len(fake.ACLRoles("/datastore/backup", tok)) != 0 {
		t.Fatalf("right on the whole datastore: %v", fake.ACLRoles("/datastore/backup", tok))
	}
	if v := linuxView(t, c, ls.ID); v.Token != tok || v.ServerName == "" || v.Next == 0 || len(v.Snapshots) != 0 {
		t.Fatalf("view: %+v", v)
	}
	// the same name again
	if _, errs, _ := c.SaveLinuxServer(ctx, core.LinuxServer{Name: "mail-server-büro", Host: "x", Server: "local", Store: "backup", Paths: []string{"/etc"}}, true); errs["name"] == "" {
		t.Errorf("duplicate accepted: %v", errs)
	}

	// Another namespace: the right moves with it; the token is the same login.
	ls.NS = "kunden/post"
	if _, errs, err := c.SaveLinuxServer(ctx, ls, false); err != nil || errs != nil {
		t.Fatal(errs, err)
	}
	if len(fake.ACLRoles(path, tok)) != 0 || len(fake.ACLRoles(path, core.LinuxHostsUser)) != 0 ||
		!slices.Contains(fake.ACLRoles("/datastore/backup/kunden/post", tok), "DatastoreBackup") {
		t.Fatalf("after the move: old %v/%v new %v", fake.ACLRoles(path, tok), fake.ACLRoles(path, core.LinuxHostsUser), fake.ACLRoles("/datastore/backup/kunden/post", tok))
	}
	// Another Backup Server: the login on the appliance is revoked.
	ls.Server, ls.Store, ls.NS = "buero", "offsite", ""
	if _, errs, err := c.SaveLinuxServer(ctx, ls, false); err != nil || errs != nil {
		t.Fatal(errs, err)
	}
	if fake.Current.Local.HasLogin(tok) || !fake.Current.Offsite.HasLogin(tok) || len(fake.ACLRoles("/datastore/backup/kunden/post", tok)) != 0 ||
		!slices.Contains(fake.ACLRoles("/datastore/offsite", tok), "DatastoreBackup") {
		t.Fatalf("after the server change: local %v office %v", fake.Current.Local.HasLogin(tok), fake.Current.Offsite.HasLogin(tok))
	}

	// Removing it revokes the token and its rights.
	if err := c.DeleteLinuxServer(ctx, ls.ID); err != nil {
		t.Fatal(err)
	}
	if fake.Current.Offsite.HasLogin(tok) || len(fake.ACLRoles("/datastore/offsite", tok)) != 0 || len(fake.ACLRoles("/datastore/offsite", core.LinuxHostsUser)) != 0 {
		t.Fatalf("left after removal: %v %v", fake.Current.Offsite.HasLogin(tok), fake.ACLRoles("/datastore/offsite", tok))
	}
	if l, _ := c.LinuxServers(); len(l) != 0 {
		t.Fatalf("still listed: %+v", l)
	}
}

// The check finds the missing client and offers the installation on Debian; the backup runs
// with the token, whose secret goes only on standard input.
func TestLinuxServerBackup(t *testing.T) {
	fastLinux(t)
	c := newCore(t)
	ctx := context.Background()
	ls := addWeb01(t, c, "")
	sh := fake.Current.Linux.Shell(ls.ID)

	res, err := c.CheckLinuxServer(ctx, ls.ID)
	if err != nil || res.Client != "" || !res.Installable || !strings.HasPrefix(res.OS, "Debian") || len(res.Problems) != 1 {
		t.Fatalf("check: %+v %v", res, err)
	}
	// without the client the backup fails, and a run by hand says so at once
	if err := c.RunLinuxBackup(ctx, ls.ID); err == nil || !strings.Contains(err.Error(), "nicht installiert") {
		t.Fatalf("without client: %v", err)
	}
	if !strings.Contains(eventTitles(t, c), "Host-Sicherung von web01 fehlgeschlagen") {
		t.Fatalf("no message:\n%s", eventTitles(t, c))
	}
	out, err := c.InstallLinuxClient(ctx, ls.ID)
	if err != nil || !strings.Contains(out, "Setting up proxmox-backup-client") || sh.Installs() != 1 {
		t.Fatalf("install: %q %v", out, err)
	}
	if res, err := c.CheckLinuxServer(ctx, ls.ID); err != nil || res.Client != "3.4.1" || len(res.Problems) != 0 || res.Installable {
		t.Fatalf("check after install: %+v %v", res, err)
	}

	if err := c.RunLinuxBackup(ctx, ls.ID); err != nil {
		t.Fatal(err)
	}
	script, stdin := sh.Last()
	if stdin != "00000000-demo-secret\n" || strings.Contains(script, "00000000-demo-secret") {
		t.Fatalf("secret: stdin %q, in script %v", stdin, strings.Contains(script, "demo-secret"))
	}
	for _, want := range []string{"REPO='" + linuxToken + "@192.168.10.20:", ":backup'", `--backup-type host --backup-id "$ID"`, "--exclude '/var/www/*/cache' --exclude '*.tmp'",
		"if [ -d /var/www ]; then set -- \"$@\" var-www.pxar:/var/www;", "etc.pxar:/etc", "info.pxar:\"$INFO\"", "IFS= read -r PBS_PASSWORD", "FP="} {
		if !strings.Contains(script, want) {
			t.Errorf("script lacks %q", want)
		}
	}
	if strings.Contains(script, "PBS_PASSWORD=") {
		t.Error("the script sets the password itself")
	}
	v := linuxView(t, c, ls.ID)
	if len(v.Snapshots) != 1 || v.State.LastError != "" || time.Since(time.Unix(v.State.LastOK, 0)) > time.Minute || strings.Join(v.State.Skipped, ",") != "/var/www,/srv" || v.State.Client != "3.4.1" {
		t.Fatalf("after the run: %+v", v)
	}
	if !strings.Contains(eventTitles(t, c), "Host-Sicherung von web01 wieder in Ordnung") {
		t.Fatalf("no recovery:\n%s", eventTitles(t, c))
	}
	if got := core.EventCategory("Linux-Server", "Host-Sicherung von web01 fehlgeschlagen"); got != "backups" {
		t.Fatalf("category %s", got)
	}

	// Retention: only the newest stay.
	ls.Keep = 2
	if _, errs, err := c.SaveLinuxServer(ctx, ls, false); err != nil || errs != nil {
		t.Fatal(errs, err)
	}
	for range 3 {
		time.Sleep(1100 * time.Millisecond) // a new backup time
		if err := c.RunLinuxBackup(ctx, ls.ID); err != nil {
			t.Fatal(err)
		}
	}
	if n := len(linuxView(t, c, ls.ID).Snapshots); n != 2 {
		t.Fatalf("kept %d", n)
	}

	// The token lost its right: the server reports it.
	fake.SetACLForTest("/datastore/backup", linuxToken, nil)
	if err := c.RunLinuxBackup(ctx, ls.ID); err == nil || !strings.Contains(err.Error(), "permission check failed") {
		t.Fatalf("without right: %v", err)
	}

	// Not Debian: no installation.
	sh.Set(func(l *fake.LinuxShell) { l.Client, l.Like, l.OS = "", "rhel centos fedora", "Rocky Linux 9" })
	if res, err := c.CheckLinuxServer(ctx, ls.ID); err != nil || res.Installable {
		t.Fatalf("rocky: %+v %v", res, err)
	}
	if _, err := c.InstallLinuxClient(ctx, ls.ID); err == nil || !strings.Contains(err.Error(), "Debian und Ubuntu") {
		t.Fatalf("install on rocky: %v", err)
	}
	// Refused login.
	sh.Set(func(l *fake.LinuxShell) { l.Refuse = "ssh: unable to authenticate" })
	if _, err := c.CheckLinuxServer(ctx, ls.ID); err == nil || !strings.Contains(err.Error(), "auf dem Server eintragen") {
		t.Fatalf("refused: %v", err)
	}
}

// The daily run starts once a day (also late), a failure is tried again every hour, three
// times in all, and reported once the tries are used up.
func TestLinuxServerSchedule(t *testing.T) {
	fastLinux(t)
	c := newCore(t)
	ls := addWeb01(t, c, "")
	sh := fake.Current.Linux.Shell(ls.ID)
	sh.Set(func(l *fake.LinuxShell) { l.Client, l.Fail = "3.4.1", "Fehler beim Hochladen" })
	wait := func(want int) {
		t.Helper()
		for range 300 {
			if sh.Runs() == want && !linuxView(t, c, ls.ID).Running {
				time.Sleep(20 * time.Millisecond)
				if sh.Runs() == want && !linuxView(t, c, ls.ID).Running {
					return
				}
			}
			time.Sleep(10 * time.Millisecond)
		}
		t.Fatalf("runs %d, want %d", sh.Runs(), want)
	}
	// a new server waits for its time
	now := time.Now()
	c.ScheduleLinuxBackupsForTest(now)
	wait(0)
	if err := c.St.SetSetting("linuxserver-sched", map[string]int64{}); err != nil {
		t.Fatal(err)
	}
	c.ScheduleLinuxBackupsForTest(now) // missed run: at once
	wait(1)
	if strings.Contains(eventTitles(t, c), "web01 fehlgeschlagen") || len(c.LinuxBackupIssues()) != 0 {
		t.Fatalf("reported after the first try:\n%s", eventTitles(t, c))
	}
	c.ScheduleLinuxBackupsForTest(now.Add(10 * time.Minute))
	wait(1)
	c.ScheduleLinuxBackupsForTest(now.Add(61 * time.Minute))
	wait(2)
	c.ScheduleLinuxBackupsForTest(now.Add(122 * time.Minute))
	wait(3)
	c.ScheduleLinuxBackupsForTest(now.Add(183 * time.Minute)) // three tries are enough
	wait(3)
	if n := strings.Count(eventTitles(t, c), "Host-Sicherung von web01 fehlgeschlagen"); n != 1 {
		t.Fatalf("%d messages:\n%s", n, eventTitles(t, c))
	}
	is := c.LinuxBackupIssues()
	if len(is) != 1 || is[0].Linux != ls.ID || is[0].Node != "web01" || !strings.Contains(is[0].Error, "Hochladen") {
		t.Fatalf("issues: %+v", is)
	}
	rep, err := c.BuildMonthlyReport(context.Background(), time.Now().Format("2006-01"))
	if err != nil || len(rep.Linux) != 1 || rep.Linux[0].Status != "error" || rep.Linux[0].Name != "web01" {
		t.Fatalf("monthly: %+v %v", rep.Linux, err)
	}
	sh.Set(func(l *fake.LinuxShell) { l.Fail = "" })
	if err := c.RunLinuxBackup(context.Background(), ls.ID); err != nil {
		t.Fatal(err)
	}
	if len(c.LinuxBackupIssues()) != 0 || !strings.Contains(eventTitles(t, c), "web01 wieder in Ordnung") {
		t.Fatalf("after the repair: %+v\n%s", c.LinuxBackupIssues(), eventTitles(t, c))
	}
	// switched off: no run
	ls.Enabled = false
	if _, errs, err := c.SaveLinuxServer(context.Background(), ls, false); err != nil || errs != nil {
		t.Fatal(errs, err)
	}
	_ = c.St.SetSetting("linuxserver-sched", map[string]int64{})
	c.ScheduleLinuxBackupsForTest(now.Add(24 * time.Hour))
	wait(4)
}

// "Backup-Server sichern": the configuration of a connected Backup Server, with its SSH access,
// onto another Backup Server – or onto itself, with a warning, when there is no other.
func TestLinuxPresetPBS(t *testing.T) {
	fastLinux(t)
	c := newCore(t)
	ctx := context.Background()
	if _, _, err := c.LinuxPreset(ctx, "buero"); err == nil || !strings.Contains(err.Error(), "SSH-Zugang") {
		t.Fatalf("without SSH: %v", err)
	}
	if _, _, err := c.LinuxPreset(ctx, "local"); err == nil {
		t.Fatal("the appliance itself offered")
	}
	srv, _ := c.Server("buero")
	srv.SSHEnabled = true
	if err := c.St.Put(core.KindPBS, "buero", srv); err != nil {
		t.Fatal(err)
	}
	ls, warn, err := c.LinuxPreset(ctx, "buero")
	if err != nil || warn != "" || ls.PBS != "buero" || ls.Server != "local" || ls.Store != "backup" || !slices.Contains(ls.Paths, "/etc/proxmox-backup") || ls.Host != "" {
		t.Fatalf("preset: %+v %q %v", ls, warn, err)
	}
	ls, errs, err := c.SaveLinuxServer(ctx, ls, true)
	if err != nil || errs != nil {
		t.Fatal(errs, err)
	}
	// The backup goes through the SSH access of the Backup Server.
	shell := &fake.LinuxShell{Targets: map[string]*fake.PBS{"192.168.10.20": fake.Current.Local}, Client: "3.4.1", Like: "debian"}
	c.LinuxRunner = nil
	used := ""
	c.SSHRunner = func(s core.PBSServer) hostexec.Runner { used = s.ID; return shell }
	if err := c.RunLinuxBackup(ctx, ls.ID); err != nil {
		t.Fatal(err)
	}
	script, _ := shell.Last()
	if used != "buero" || !strings.Contains(script, "etc-proxmox-backup.pxar:/etc/proxmox-backup") || !strings.Contains(script, "proxmox-backup-manager versions") {
		t.Fatalf("ran on %q:\n%s", used, script)
	}
	if v := linuxView(t, c, ls.ID); v.SSHFrom == "" || v.SameServer || len(v.Snapshots) != 1 {
		t.Fatalf("view: %+v", v)
	}
	// Without SSH on the server the backup has no way in.
	srv.SSHEnabled = false
	_ = c.St.Put(core.KindPBS, "buero", srv)
	if err := c.RunLinuxBackup(ctx, ls.ID); err == nil {
		t.Fatal("ran without SSH")
	}

	// The appliance cannot be reached by others: only the server itself is left.
	srv.SSHEnabled = true
	_ = c.St.Put(core.KindPBS, "buero", srv)
	local, _ := c.Server("local")
	local.PublicHost, local.Host = "", "127.0.0.1"
	_ = c.St.Put(core.KindPBS, "local", local)
	ls2, warn, err := c.LinuxPreset(ctx, "buero")
	if err != nil || ls2.Server != "buero" || !strings.Contains(warn, "auf ihm selbst") {
		t.Fatalf("only itself: %+v %q %v", ls2, warn, err)
	}
}

// A removed datastore takes the rights and tokens of the Linux servers on it along; the next
// run makes a new token.
func TestLinuxServerRetiredStore(t *testing.T) {
	fastLinux(t)
	c := newCore(t)
	ctx := context.Background()
	ls := addWeb01(t, c, "")
	if !fake.Current.Local.HasLogin(linuxToken) {
		t.Fatal("no token")
	}
	srv, _ := c.Server("local")
	if _, err := c.RetireDatastore(ctx, srv, "backup"); err != nil {
		t.Fatal(err)
	}
	if fake.Current.Local.HasLogin(linuxToken) || len(fake.ACLRoles("/datastore/backup", linuxToken)) != 0 || len(fake.ACLRoles("/datastore/backup", core.LinuxHostsUser)) != 0 {
		t.Fatalf("left: token %v rights %v", fake.Current.Local.HasLogin(linuxToken), fake.ACLRoles("/datastore/backup", linuxToken))
	}
	fake.Current.Linux.Shell(ls.ID).Set(func(l *fake.LinuxShell) { l.Client = "3.4.1" })
	if err := c.RunLinuxBackup(ctx, ls.ID); err != nil {
		t.Fatal(err)
	}
	if !fake.Current.Local.HasLogin(linuxToken) || !slices.Contains(fake.ACLRoles("/datastore/backup", linuxToken), "DatastoreBackup") {
		t.Fatal("no new token")
	}
}

// A run started by hand counts as running as soon as the start is answered, so the page that
// asks right after sees it and keeps refreshing until it is done.
func TestLinuxServerStartShowsRunning(t *testing.T) {
	t.Cleanup(fake.SetHostBackupDuration(time.Second))
	c := newCore(t)
	ctx := context.Background()
	ls := addWeb01(t, c, "")
	if _, err := c.InstallLinuxClient(ctx, ls.ID); err != nil {
		t.Fatal(err)
	}
	if err := c.StartLinuxBackup(ls.ID); err != nil {
		t.Fatal(err)
	}
	if !linuxView(t, c, ls.ID).Running {
		t.Fatal("not running right after the start")
	}
	if err := c.StartLinuxBackup(ls.ID); err == nil {
		t.Fatal("second start while running accepted")
	}
	deadline := time.Now().Add(10 * time.Second)
	for linuxView(t, c, ls.ID).Running {
		if time.Now().After(deadline) {
			t.Fatal("still running")
		}
		time.Sleep(50 * time.Millisecond)
	}
	if v := linuxView(t, c, ls.ID); v.State.LastOK == 0 || v.State.LastError != "" {
		t.Fatalf("state after run: %+v", v.State)
	}
}
