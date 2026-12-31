package api

import (
	"context"
	"fmt"
	"math"
	"net/url"
	"strings"
	"time"

	"pk95proxbackup/internal/core"
)

// ovData is what the dashboard shows: the overview of the monitor plus everything that can
// raise a hint. /api/overview sends it to the web UI, /api/status condenses it for monitoring.
type ovData struct {
	Overview       core.Overview        `json:"overview"`
	RestoreTest    *restoreTestBrief    `json:"restore_test,omitempty"`
	Coverage       core.CoverageSummary `json:"coverage"`
	Space          []core.SpaceIssue    `json:"space"`
	Anomalies      []anomalyView        `json:"anomalies"`
	Damaged        []core.VerifyResult  `json:"damaged"`
	HostIssues     []core.HostIssue     `json:"host_issues"`
	NotifyFailures []core.NotifyFailure `json:"notify_failures"`
	Handbook       core.HandbookStatus  `json:"handbook"`
	UnsavedKeys    []string             `json:"unsaved_keys"`
	DiskHealth     diskHealthBrief      `json:"disk_health"`
	ZPools         []zpoolIssue         `json:"zpools"`
	StaleArchives  []staleArchive       `json:"stale_archives"`
	Update         updateBrief          `json:"update"`
	ServerHealth   []core.ServerHealth  `json:"server_health"`
	SelfBackup     selfBackupBrief      `json:"selfbackup"`
	// Issues are the hints of the dashboard (the web UI shows them as they are).
	Issues []ovIssue `json:"issues"`

	microsoft microsoftBrief
}

// microsoftBrief is when the secret for sending with Microsoft 365 ends.
type microsoftBrief struct {
	end        time.Time
	over, soon bool
}

type restoreTestBrief struct {
	Plan   string `json:"plan"`
	Status string `json:"status"`
	End    int64  `json:"end"`
	OK     int    `json:"ok"`
	Total  int    `json:"total"`
}

type diskIssue struct {
	Status  string `json:"status"`
	Label   string `json:"label"`
	Host    string `json:"host"`
	Use     string `json:"use"`
	Problem string `json:"problem"`
	Present bool   `json:"present"`
}

type diskHealthBrief struct {
	Counts map[string]int `json:"counts"`
	Issues []diskIssue    `json:"issues"`
}

type zpoolIssue struct {
	Status  string `json:"status"`
	Host    string `json:"host"`
	Name    string `json:"name"`
	Health  string `json:"health"`
	Problem string `json:"problem"`
}

type staleArchive struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	LastSeen int64  `json:"last_seen"`
}

type updateBrief struct {
	Available bool   `json:"available"`
	Latest    string `json:"latest"`
	Current   string `json:"current"`
}

type selfBackupBrief struct {
	Enabled   bool   `json:"enabled"`
	HasKey    bool   `json:"has_key"`
	LastOK    int64  `json:"last_ok"`
	LastError string `json:"last_error"`
}

// ovIssue is one hint of the dashboard: tone error or warning, the text and the page that
// deals with it.
type ovIssue struct {
	Tone string `json:"tone"`
	Text string `json:"text"`
	Href string `json:"href"`
}

// overviewData gathers the dashboard. fresh queries all servers instead of taking the overview
// of the last minute; the USB disks are read directly either way, so a disk plugged in or out
// shows at once. admin: see issues.
func (s *Server) overviewData(ctx context.Context, fresh, admin bool) ovData {
	var d ovData
	if fresh {
		d.Overview = s.C.BuildOverview(ctx)
	} else {
		d.Overview = s.C.CachedOverview(ctx)
		d.Overview.Rotations = s.C.RotationStates(ctx)
	}
	// The newest finished restore test, for the status line of the dashboard.
	for _, run := range s.C.RestoreTestRuns() {
		if run.Status == "running" {
			continue
		}
		okN := 0
		for _, x := range run.Results {
			if x.Status == "ok" {
				okN++
			}
		}
		d.RestoreTest = &restoreTestBrief{Plan: run.PlanName, Status: run.Status, End: run.End, OK: okN, Total: len(run.Results)}
		break
	}
	// Guests whose backup chain is broken (refreshed every ten minutes).
	d.Coverage = s.C.CoverageSummaryInfo()
	// Datastores that will be full within 30 days.
	d.Space = s.C.SpaceIssues(d.Overview)
	// Unusual backups nobody has looked at yet.
	d.Anomalies = anomalyViews(s.C.OpenAnomalies())
	// Damaged backups found by verifications of the last week.
	d.Damaged = s.C.RecentDamage(7 * 24 * time.Hour)
	d.HostIssues = append(s.C.HostBackupIssues(), s.C.LinuxBackupIssues()...)
	// Notification channels that failed with their last message.
	d.NotifyFailures = s.C.NotifyFailures()
	d.Handbook = s.C.HandbookStatusInfo()
	// Encryption keys without a copy outside the appliance.
	d.UnsavedKeys = []string{}
	for _, k := range s.C.EncKeys() {
		if k.Saved == 0 {
			d.UnsavedKeys = append(d.UnsavedKeys, k.Name)
		}
	}
	// Disks with problems, archive disks that lay unchecked too long.
	d.DiskHealth = diskHealthBrief{Counts: map[string]int{}, Issues: []diskIssue{}}
	for _, h := range s.C.DiskHealths() {
		if !h.Relevant {
			continue
		}
		d.DiskHealth.Counts[h.Status]++
		if h.Status == "error" || h.Status == "warning" {
			p := ""
			if len(h.Problems) > 0 {
				p = h.Problems[0]
			}
			d.DiskHealth.Issues = append(d.DiskHealth.Issues, diskIssue{Status: h.Status, Label: core.DiskLabel(h.DiskHealth), Host: h.Host, Use: h.Use, Problem: p, Present: h.Present})
		}
	}
	d.ZPools = []zpoolIssue{}
	for _, z := range s.C.ZPools() {
		if z.Status != "ok" && len(z.Problems) > 0 {
			d.ZPools = append(d.ZPools, zpoolIssue{Status: z.Status, Host: z.Host, Name: z.Name, Health: z.Health, Problem: z.Problems[0]})
		}
	}
	d.StaleArchives = []staleArchive{}
	if list, err := s.C.Archives(); err == nil {
		for _, a := range list {
			if a.Status == "running" {
				continue
			}
			if last := s.C.ArchiveLastSeen(a); last > 0 && time.Since(time.Unix(last, 0)) > core.ArchiveCheckAfter {
				d.StaleArchives = append(d.StaleArchives, staleArchive{ID: a.ID, Name: a.Name, LastSeen: last})
			}
		}
	}
	up := s.C.Update()
	d.Update = updateBrief{Available: up.Available, Latest: up.Latest, Current: up.Current}
	d.ServerHealth = s.C.ServerHealths()
	sb := s.C.SelfBackup()
	d.microsoft.end, d.microsoft.over, d.microsoft.soon = s.C.MicrosoftExpiry(time.Now())
	d.SelfBackup = selfBackupBrief{Enabled: sb.Enabled, HasKey: sb.HasKey, LastOK: sb.LastOK, LastError: sb.LastError}
	d.Issues = d.issues(admin, time.Now())
	return d
}

// issues lists the hints of the dashboard, errors and warnings in one list. admin: the reminder
// to print the emergency handbook goes to administrators only.
func (d *ovData) issues(admin bool, now time.Time) []ovIssue {
	out := []ovIssue{}
	add := func(tone, href, format string, a ...any) {
		out = append(out, ovIssue{Tone: tone, Text: fmt.Sprintf(format, a...), Href: href})
	}
	ov := d.Overview
	for _, s := range ov.Servers {
		if !s.Online {
			add("error", "/backup-server", "%s ist nicht erreichbar", s.Name)
		}
	}
	for _, c := range ov.Clusters {
		if !c.Online {
			add("error", "/proxmox-ve", "%s ist nicht erreichbar", c.Name)
		}
	}
	for _, s := range ov.Shares {
		if !s.Mounted {
			add("error", "/freigaben", "Freigabe %s ist nicht eingehängt", s.Name)
		}
	}
	day := now.Unix() - 86400
	failed := 0
	for _, t := range ov.Tasks {
		if t.EndTime > day && t.Status != "" && t.Status != "OK" && !strings.HasPrefix(t.Status, "WARNINGS") && !t.Harmless {
			failed++
		}
	}
	if failed > 0 {
		add("error", "/aufgaben?stand=fehler&tage=1", "%d %s in den letzten 24 Stunden fehlgeschlagen", failed, plural(failed, "Aufgabe ist", "Aufgaben sind"))
	}
	rt := d.RestoreTest
	if rt != nil && rt.Status == "error" {
		add("error", "/restoretests", "Der letzte Restore-Test ist fehlgeschlagen")
	}
	notBacked := 0
	for _, c := range ov.Clusters {
		notBacked += c.NotBackedUp
	}
	if notBacked > 0 {
		add("warning", "/sicherungen?ohnejob=1", "%d %s in keinem Sicherungsjob", notBacked, plural(notBacked, "VM bzw. Container ist", "VMs und Container sind"))
	}
	for _, x := range ov.Rotations {
		ready := false
		for _, dk := range x.Disks {
			ready = ready || dk.State == "ready"
		}
		if x.Overdue && !ready {
			add("warning", "/wechselplatten", "%s: USB-Kopie überfällig (zuletzt %s)", x.Name, agoText(x.LastCopy, now))
		}
	}
	for _, x := range ov.Rotations {
		for _, dk := range x.Disks {
			if dk.Partial != "" && !dk.Running && dk.Phase == "" {
				add("warning", "/wechselplatten", "USB-Sicherung auf „%s“ unvollständig, nicht gesichert: %s", dk.Label, dk.Partial)
			}
			if dk.Orphan {
				add("warning", "/wechselplatten", "Wechselplatte „%s“ wurde abgezogen, ohne ausgehängt zu werden", dk.Label)
			}
		}
	}
	for _, h := range d.ServerHealth {
		if h.RestartNeeded {
			add("warning", "/backup-server", "%s: Dienste laufen noch mit %s, installiert ist %s – neu laden", h.Name, h.Running, h.Installed)
		} else if h.RebootNeeded {
			add("warning", "/backup-server", "%s: Neustart nötig (neuer Kernel %s)", h.Name, h.NewestKernel)
		}
	}
	for _, x := range ov.Rotations {
		for _, dk := range x.Disks {
			if dk.Damaged == "" || dk.Phase != "" {
				continue
			}
			if dk.RepairFailed {
				add("error", "/wechselplatten", "Wechselplatte „%s“ speichert nicht zuverlässig – Gehäuse oder Platte tauschen", dk.Label)
			} else {
				add("error", "/wechselplatten", "Wechselplatte „%s“ ist beschädigt – neu aufsetzen", dk.Label)
			}
		}
	}
	for _, x := range ov.Rotations {
		if x.CheckPlan && x.PlanLate && (x.PlanState == "swap" || x.PlanState == "missing") {
			what := "nicht angesteckt"
			if x.PlanState == "swap" {
				what = "es steckt die falsche Platte"
			}
			add("warning", "/wechselplatten", "%s: heute ist „%s“ dran – %s", x.Name, x.PlanToday, what)
		}
	}
	for _, s := range ov.Servers {
		for _, ds := range s.Datastores {
			if ds.Total > 0 && float64(ds.Used)/float64(ds.Total) >= 0.9 {
				add("warning", "/datastores", "Datastore %s ist zu %d %% voll", ds.Store, pct(ds.Used, ds.Total))
			}
		}
	}
	if rt != nil && rt.Status == "warning" {
		add("warning", "/restoretests", "Letzter Restore-Test: %d von %d Servern in Ordnung", rt.OK, rt.Total)
	}
	for _, z := range d.ZPools {
		add(z.Status, "/festplatten", "ZFS-Pool %s auf %s: %s", z.Name, z.Host, z.Problem)
	}
	for _, dk := range d.DiskHealth.Issues {
		if dk.Status == "error" {
			add("error", "/festplatten", "Festplatte %s bald tauschen: %s", dk.Label, dk.Problem)
		} else {
			add("warning", "/festplatten", "Festplatte %s: %s", dk.Label, dk.Problem)
		}
	}
	for _, a := range d.StaleArchives {
		add("warning", "/wechselplatten", "Archiv-Platte „%s“ zuletzt angesteckt %s – einmal prüfen", a.Name, agoText(a.LastSeen, now))
	}
	for _, x := range d.Space {
		tone, when := "warning", "voll"
		if x.State == "critical" {
			tone = "error"
		}
		if x.DaysLeft > 0 {
			when = fmt.Sprintf("voraussichtlich in %d %s voll", x.DaysLeft, plural(x.DaysLeft, "Tag", "Tagen"))
		}
		add(tone, "/datastores?server="+url.QueryEscape(x.ServerID), "Datastore %s auf %s: %s", x.Store, x.Server, when)
	}
	if cov := d.Coverage; cov.Bad > 0 {
		names := ""
		if len(cov.Names) > 0 {
			names = " (" + strings.Join(cov.Names, ", ")
			if cov.Bad > len(cov.Names) {
				names += ", …"
			}
			names += ")"
		}
		add("warning", "/sicherungen?luecken=1", "%d %s eine Lücke in der Sicherungskette%s", cov.Bad, plural(cov.Bad, "VM bzw. Container hat", "VMs und Container haben"), names)
	}
	for _, x := range d.Damaged {
		n := len(x.Damaged)
		add("error", "/datastores?server="+url.QueryEscape(x.ServerID), "%d %s auf %s / %s – betroffene Server neu sichern", n, plural(n, "beschädigte Sicherung", "beschädigte Sicherungen"), x.ServerName, x.Store)
	}
	for _, a := range d.Anomalies {
		name := ""
		if a.Name != "" {
			name = " " + a.Name
		}
		add("warning", "/sicherungen?auffaellig=1", "Auffällige Sicherung: %s %s%s – %s", guestKind(a.Type), a.GuestID, name, a.Text)
	}
	switch hb := d.Handbook; {
	case len(ov.Servers) > 0 && hb.State == "never" && admin:
		add("warning", "/notfallhandbuch", "Das Notfallhandbuch ist noch nicht ausgedruckt")
	case hb.State == "changed":
		add("warning", "/notfallhandbuch", "Notfallhandbuch veraltet – geändert: %s", strings.Join(hb.Changed, ", "))
	case hb.State == "old":
		add("warning", "/notfallhandbuch", "Notfallhandbuch seit über einem halben Jahr nicht neu ausgedruckt")
	}
	for _, h := range d.HostIssues {
		if h.Linux != "" {
			href := "/linux-server?id=" + url.QueryEscape(h.Linux)
			if h.Error != "" {
				add("warning", href, "Sicherung von Linux-Server %s fehlgeschlagen: %s", h.Node, h.Error)
			} else {
				add("warning", href, "Sicherung von Linux-Server %s zuletzt %s", h.Node, agoText(h.LastOK, now))
			}
			continue
		}
		href := "/hosts?cluster=" + url.QueryEscape(h.Cluster) + "&node=" + url.QueryEscape(h.Node)
		if h.Error != "" {
			add("warning", href, "Host-Sicherung von %s fehlgeschlagen: %s", h.Node, h.Error)
		} else {
			add("warning", href, "Host-Sicherung von %s zuletzt %s", h.Node, agoText(h.LastOK, now))
		}
	}
	for _, f := range d.NotifyFailures {
		add("warning", "/benachrichtigungen", "%s-Benachrichtigungen kommen nicht an: %s", f.Label, f.Error)
	}
	for _, k := range d.UnsavedKeys {
		add("warning", "/verschluesselung", "Schlüssel „%s“ hat noch keine Kopie außer Haus – ausdrucken oder als Datei sichern", k)
	}
	if sb := d.SelfBackup; len(ov.Servers) > 0 && !sb.Enabled {
		add("warning", "/einstellungen/sicherung", "Die Konfiguration der Appliance wird nicht gesichert")
	} else if sb.Enabled && sb.LastError != "" {
		add("warning", "/einstellungen/sicherung", "Konfiguration der Appliance nicht gesichert: %s", sb.LastError)
	}
	if ms := d.microsoft; ms.over {
		add("error", "/benachrichtigungen/microsoft", "Der Schlüssel für Microsoft 365 ist am %s abgelaufen, es gehen keine Mails mehr hinaus – neu einrichten", ms.end.Format("02.01.2006"))
	} else if ms.soon {
		add("warning", "/benachrichtigungen/microsoft", "Der Schlüssel für Microsoft 365 läuft am %s ab – vorher neu einrichten", ms.end.Format("02.01.2006"))
	}
	return out
}

// ovFacts are the three times of the dashboard's status line.
type ovFacts struct {
	LastBackup      int64 `json:"last_backup"`       // newest successful backup task
	LastUSBCopy     int64 `json:"last_usb_copy"`     // newest copy to a rotation disk
	LastRestoreTest int64 `json:"last_restore_test"` // end of the newest finished restore test
}

func (d *ovData) facts() ovFacts {
	var f ovFacts
	for _, t := range d.Overview.Tasks {
		if (t.Type == "vzdump" || t.Type == "backup") && t.EndTime > 0 && t.Status == "OK" {
			f.LastBackup = max(f.LastBackup, t.EndTime)
		}
	}
	for _, x := range d.Overview.Rotations {
		f.LastUSBCopy = max(f.LastUSBCopy, x.LastCopy)
	}
	if d.RestoreTest != nil {
		f.LastRestoreTest = d.RestoreTest.End
	}
	return f
}

// agoText words a time like the web UI does (fmtAgo).
func agoText(ts int64, now time.Time) string {
	if ts == 0 {
		return "nie"
	}
	s := float64(now.Unix() - ts)
	switch {
	case s < 60:
		return "gerade eben"
	case s < 3600:
		return fmt.Sprintf("vor %d Min.", int(math.Round(s/60)))
	case s < 86400:
		return fmt.Sprintf("vor %d Std.", int(math.Round(s/3600)))
	}
	if d := int(math.Round(s / 86400)); d != 1 {
		return fmt.Sprintf("vor %d Tagen", d)
	}
	return "gestern"
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

func pct(used, total int64) int {
	if total == 0 {
		return 0
	}
	return int(math.Round(float64(used) * 100 / float64(total)))
}

func guestKind(t string) string {
	switch t {
	case "ct", "lxc":
		return "CT"
	case "vm", "qemu":
		return "VM"
	}
	return "Host"
}
