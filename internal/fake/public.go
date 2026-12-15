package fake

import (
	"fmt"
	"strconv"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/enckey"
	"pk95proxbackup/internal/notify"
	appstore "pk95proxbackup/internal/store"
)

// The public demo (PK95_DEMO=1) shows the same simulation as the demo for development, with the
// names and addresses of the Muster GmbH (as in the demos of the other PK95 apps). Visitors
// cannot create anything, so the pages that start empty get sample entries here. Addresses come
// only from 192.168.10.0/24, muster.example and the documentation ranges.

var publicWorld = world{
	public:  true,
	cluster: "Proxmox-Cluster Musterstadt", clusterID: "musterstadt", office: "PBS Außenstelle", copyOf: "Kopie aus Musterstadt",
	applianceIP: "192.168.10.21", officeIP: "198.51.100.40", nodeIPs: []string{"192.168.10.2", "192.168.10.3"},
	share: "nas01", shareSource: "192.168.10.20:/volume1/pbs",
	handbook: core.HandbookSettings{
		Contacts: "IT der Muster GmbH – it@muster.example\nBereitschaft: Aushang im Serverraum",
		Order:    "1. 100 dc01 – Anmeldung und DNS\n2. 101 fileserver – Dateien der Abteilungen\n3. 102 nextcloud – Austausch mit Kunden\n4. alles Übrige",
		Notes:    "Wechselplatten: Platte A im Tresor im Erdgeschoss, Platte B in der Außenstelle.\nUmschlag mit Wiederherstellungs-Passwort und Papierschlüssel: Tresor der Geschäftsführung."},
}

// SetupPublic starts the simulated servers for the public demo. The way out of the program
// must be closed already (outbound.Close), the store empty.
func SetupPublic(c *core.Core) (func(), error) {
	core.SetIdentity(&core.Identity{Hostname: "pk95-backup", IPs: []string{publicWorld.applianceIP}, DNS: []string{"192.168.10.10"}})
	c.SelfUUID = func() string { return "" }
	stop, err := setup(c, publicWorld)
	if err != nil {
		core.SetIdentity(nil)
		return nil, err
	}
	if err := seedPublic(c, time.Now()); err != nil {
		stop()
		core.SetIdentity(nil)
		return nil, err
	}
	return func() {
		stop()
		core.SetIdentity(nil)
	}, nil
}

func seedPublic(c *core.Core, now time.Time) error {
	var first error
	try := func(err error) {
		if err != nil && first == nil {
			first = err
		}
	}
	set := func(key string, v any) { try(c.St.SetSetting(key, v)) }

	// Colleagues. Their password hash matches nothing: only the shared account can sign in.
	for _, u := range [][2]string{{"a.becker", "admin"}, {"s.weber", "operator"}, {"t.koch", "files"}, {"revision", "viewer"}} {
		_, err := c.St.CreateUserRole(u[0], "!", u[1], false)
		try(err)
	}
	for _, a := range []struct {
		ago                      time.Duration
		user, ip, action, target string
		status                   int
	}{
		{9 * 24 * time.Hour, "a.becker", "192.168.10.121", "Anmeldung", "", 200},
		{9*24*time.Hour - 6*time.Minute, "a.becker", "192.168.10.121", "Benachrichtigungen geändert", "", 200},
		{4 * 24 * time.Hour, "s.weber", "192.168.10.122", "Anmeldung", "", 200},
		{4*24*time.Hour - 9*time.Minute, "s.weber", "192.168.10.122", "Gast gesichert", "102", 200},
		{51 * time.Hour, "t.koch", "192.168.10.125", "Anmeldung fehlgeschlagen", "", 401},
		{51*time.Hour - time.Minute, "t.koch", "192.168.10.125", "Anmeldung", "", 200},
		{26 * time.Hour, "a.becker", "192.168.10.121", "Anmeldung", "", 200},
		{26*time.Hour - 12*time.Minute, "a.becker", "192.168.10.121", "Abmeldung", "", 200},
	} {
		try(c.St.AddAudit(appstore.AuditEntry{TS: now.Add(-a.ago).Unix(), User: a.user, IP: a.ip, Action: a.action, Target: a.target, Status: a.status}))
	}

	n := notify.Defaults()
	n.MailEnabled, n.SMTPHost, n.SMTPUser, n.SMTPPass = true, "mail.muster.example", "backup", "demo"
	n.MailFrom, n.MailTo = "backup@muster.example", "it@muster.example"
	set("notify", n)
	set("access", core.Access{PublicURL: "https://backup.muster.example", TrustedProxies: []string{"192.168.10.5"}})
	set("monthly", core.MonthlySettings{Enabled: true, LastSent: core.PreviousMonth(now), Company: "IT der Muster GmbH", Contact: "it@muster.example", Customer: "Muster GmbH"})
	set("work-hours", core.WorkHours{Enabled: true, Weekdays: []int{1, 2, 3, 4, 5}, From: "07:00", To: "18:00"})
	set("rto", core.RTOSettings{Default: 240, Guests: map[string]int{"cluster/100": 60}})
	set("nobackup", map[string]core.NoBackup{
		"cluster/112": {Name: "test-win11", Note: "Testsystem, wird bei Bedarf neu aufgesetzt", By: "a.becker", At: now.AddDate(0, -2, 0).Unix()},
		"cluster/120": {Name: "pk95proxbackup", Note: "Die Appliance selbst: Konfiguration wird täglich verschlüsselt gesichert", By: "a.becker", At: now.AddDate(0, -2, 0).Unix()}})

	// The configuration backup: the password is random and known to nobody.
	try(c.SetSelfBackup(true, core.NewID(16)))
	var sb core.SelfBackupSettings
	try(c.St.GetSetting("selfbackup", &sb))
	night := time.Date(now.Year(), now.Month(), now.Day(), 3, 15, 0, 0, now.Location())
	if night.After(now) {
		night = night.AddDate(0, 0, -1)
	}
	sb.LastRun, sb.LastOK, sb.LastSize = night.Unix(), night.Unix(), 486*1024
	sb.Targets = []string{"Diese Appliance (pk95-backup): backup", "Diese Appliance (pk95-backup): nas-backup"}
	set("selfbackup", sb)

	// An encryption key made at this start (the demo never hands it out).
	key, fp := enckey.New()
	created := now.AddDate(0, -3, 0).Unix()
	set("enckeys", []core.EncKey{{Fingerprint: fp, Name: "Außenstelle", Key: key, Created: created, Saved: created + 600}})

	mp := core.MaintPlan{ID: "patchday", Reason: "Patchday: Updates auf pve1 und pve2", Enabled: true, Repeat: "monthly", Time: "19:00", Minutes: 120,
		MonthMode: "weekday", MonthWeek: "2", MonthWeekday: 2, EveryMonths: 1, StartMonth: 1, PauseJobs: true, Mute: true, AnnounceHours: 24}
	set("maintplans", []core.MaintPlan{mp})

	try(seedArchive(c, now))
	try(seedRestoreTests(c, now))
	return first
}

// seedArchive adds the archive disk of last year, which lies in a safe.
func seedArchive(c *core.Core, now time.Time) error {
	const name = "archiv-jahr"
	local := Current.Local
	local.AddStore(name, name, "c4a1d7e2-53f0-4b8e-9a26-71d0e8b35f64", 1800*gib, 0)
	at := now.AddDate(0, 0, -74)
	a := core.Archive{ID: "jahr", Name: "Jahresabschluss " + strconv.Itoa(at.Year()-1), ServerID: "local", Store: name, SourceServer: "local", SourceStore: "backup",
		Latest: true, Verify: true, Location: "Tresor der Geschäftsführung", Created: at.Unix(), Status: "ok",
		Start: at.Unix(), End: at.Add(3 * time.Hour).Unix(), CopySecs: 6420, Copied: "696,00 GiB mit durchschnittlich 111 MiB/s", VerifySecs: 4310,
		Used: 696 * gib, Total: 1800 * gib}
	for _, g := range demoGuests {
		typ := "vm"
		if g.typ == "lxc" {
			typ = "ct"
		}
		a.Contents = append(a.Contents, core.ArchiveItem{Type: typ, ID: strconv.Itoa(g.id), Name: g.name, Time: at.Add(-14 * time.Hour).Unix(), Count: 1, Size: g.gb * gib})
		local.AddSnapshot(name, typ, strconv.Itoa(g.id), at.Add(-14*time.Hour).Unix(), g.gb*gib)
	}
	return c.St.Put(core.KindArchive, a.ID, a)
}

// demoGuests are the guests the nightly job covers.
var demoGuests = []struct {
	id        int
	typ, name string
	gb        int64
	restore   int64 // seconds a restore test takes
	boot      int64
	os        string
	ports     []int
}{
	{100, "qemu", "dc01", 60, 412, 48, "Debian GNU/Linux 13 (trixie)", []int{53, 389}},
	{101, "qemu", "fileserver", 420, 2890, 61, "", nil},
	{102, "qemu", "nextcloud", 180, 1240, 55, "Debian GNU/Linux 13 (trixie)", []int{443}},
	{110, "lxc", "pihole", 4, 38, 6, "Debian GNU/Linux 12 (bookworm)", []int{53}},
	{111, "qemu", "homeassistant", 32, 226, 72, "Home Assistant OS", nil},
}

// seedRestoreTests adds a weekly plan and its last five runs; the oldest found a problem.
func seedRestoreTests(c *core.Core, now time.Time) error {
	p := core.RestoreTestPlan{ID: "woche", Name: "Wöchentlicher Restore-Test", Enabled: true, Cluster: "cluster", Node: "pve2", Storage: "local-lvm", PBS: "local", Store: "backup",
		Select: "all", Weekdays: []int{7}, Time: "10:00", Repeat: "weekly", EveryWeeks: 1, MaxCores: 4, MaxMem: 4096, Services: "100: 53, 389\n102: 443\n110: 53"}
	if errs := p.Normalize(); len(errs) > 0 {
		return fmt.Errorf("Restore-Test der Demo: %v", errs)
	}
	if err := c.St.Put(core.KindRTPlan, p.ID, p); err != nil {
		return err
	}
	sunday := time.Date(now.Year(), now.Month(), now.Day()-int(now.Weekday()), 10, 0, 0, 0, now.Location())
	if sunday.Add(3 * time.Hour).After(now) {
		sunday = sunday.AddDate(0, 0, -7)
	}
	for w := 0; w < 5; w++ {
		start := sunday.AddDate(0, 0, -7*w)
		run := core.RestoreTestRun{ID: "woche-" + start.Format("20060102"), PlanID: p.ID, PlanName: p.Name, By: "Zeitplan", Start: start.Unix(), Status: "ok",
			Cluster: publicWorld.cluster, Node: p.Node, Storage: p.Storage, Source: "Diese Appliance (pk95-backup) / backup"}
		at := start.Unix() + 20
		for i, g := range demoGuests {
			r := core.RestoreTestResult{Type: map[string]string{"qemu": "vm", "lxc": "ct"}[g.typ], VMID: strconv.Itoa(g.id), Name: g.name, TestID: p.IDBase + i,
				BackupTime: start.Add(-13 * time.Hour).Unix(), Status: "ok", Restore: g.restore + int64(w*7), Boot: g.boot, DiskBytes: g.gb * gib, OS: g.os, Notes: "Netzwerk getrennt",
				Started: at, RestoreEnd: at + g.restore + int64(w*7)}
			if g.os != "" {
				r.Hostname = g.name
			}
			for _, port := range g.ports {
				r.Services = append(r.Services, core.ServiceResult{Port: port, OK: w != 4 || port != 443})
			}
			if w == 4 && g.id == 102 {
				r.Status, r.Info, run.Status = "warning", "Dienst auf Port 443 antwortet nicht", "warning"
				r.ServiceSecs, r.OpenPorts = 300, []int{22, 80}
			}
			r.Finished = r.RestoreEnd + r.Boot + 35
			at = r.Finished + 10
			run.Results = append(run.Results, r)
		}
		run.End = at
		if err := c.St.Put(core.KindRTRun, run.ID, run); err != nil {
			return err
		}
	}
	return nil
}
