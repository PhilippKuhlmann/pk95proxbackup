package api

import (
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/prox"
)

// The hints of the dashboard, worded as the web UI did before they moved to the server.
func TestOverviewIssues(t *testing.T) {
	now := time.Unix(1_766_400_000, 0)
	d := ovData{
		Overview: core.Overview{
			Servers: []core.ServerState{
				{PBSServer: core.PBSServer{ID: "pbs1", Name: "PBS01"}, Online: true, Datastores: []prox.DatastoreUsage{{Store: "nas", Total: 100, Used: 95}}},
				{PBSServer: core.PBSServer{ID: "pbs2", Name: "PBS02"}},
			},
			Clusters: []core.ClusterState{{PVECluster: core.PVECluster{Name: "Zuhause"}, Online: true, NotBackedUp: 1}},
			Tasks: []core.TaskInfo{
				{EndTime: now.Unix() - 3600, Status: "job errors"},
				{EndTime: now.Unix() - 3600, Status: "WARNINGS: 1"},
				{EndTime: now.Unix() - 3600, Status: "verify failed", Harmless: true},
				{EndTime: now.Unix() - 3*86400, Status: "error"},
			},
			Rotations: []core.RotationState{{Rotation: core.Rotation{Name: "USB-Täglich"}, Overdue: true, LastCopy: now.Unix() - 2*86400,
				Disks: []core.DiskState{{RotDisk: core.RotDisk{Label: "Montag"}, State: "ready", Partial: "112 test-win11"}}}},
		},
		RestoreTest:    &restoreTestBrief{Status: "warning", OK: 1, Total: 2},
		ServerHealth:   []core.ServerHealth{{Name: "PBS01", RebootNeeded: true, NewestKernel: "7.0.14-36-pve"}},
		Space:          []core.SpaceIssue{{Server: "PBS01", ServerID: "pbs1", Store: "nas", DaysLeft: 1, State: "critical"}},
		Coverage:       core.CoverageSummary{Bad: 3, Names: []string{"dc01", "web"}},
		Handbook:       core.HandbookStatus{State: "never"},
		NotifyFailures: []core.NotifyFailure{{Label: "E-Mail", Error: "dial tcp: i/o timeout"}},
		SelfBackup:     selfBackupBrief{Enabled: true, LastError: "kein Ziel"},
	}
	want := []string{
		"error PBS02 ist nicht erreichbar",
		"error 1 Aufgabe ist in den letzten 24 Stunden fehlgeschlagen",
		"warning 1 VM bzw. Container ist in keinem Sicherungsjob",
		"warning USB-Sicherung auf „Montag“ unvollständig, nicht gesichert: 112 test-win11",
		"warning PBS01: Neustart nötig (neuer Kernel 7.0.14-36-pve)",
		"warning Datastore nas ist zu 95 % voll",
		"warning Letzter Restore-Test: 1 von 2 Servern in Ordnung",
		"error Datastore nas auf PBS01: voraussichtlich in 1 Tag voll",
		"warning 3 VMs und Container haben eine Lücke in der Sicherungskette (dc01, web, …)",
		"warning Das Notfallhandbuch ist noch nicht ausgedruckt",
		"warning E-Mail-Benachrichtigungen kommen nicht an: dial tcp: i/o timeout",
		"warning Konfiguration der Appliance nicht gesichert: kein Ziel",
	}
	var got []string
	for _, i := range d.issues(true, now) {
		got = append(got, i.Tone+" "+i.Text)
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("got:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	// The reminder to print the handbook is for administrators.
	for _, i := range d.issues(false, now) {
		if strings.Contains(i.Text, "Notfallhandbuch") {
			t.Fatalf("non-admin sees %q", i.Text)
		}
	}
}

func TestAgoText(t *testing.T) {
	now := time.Unix(1_000_000, 0)
	for ago, want := range map[int64]string{30: "gerade eben", 600: "vor 10 Min.", 3 * 3600: "vor 3 Std.", 86400: "gestern", 5 * 86400: "vor 5 Tagen"} {
		if got := agoText(now.Unix()-ago, now); got != want {
			t.Errorf("%d s: %q, want %q", ago, got, want)
		}
	}
	if agoText(0, now) != "nie" {
		t.Error("zero")
	}
}

func TestPrometheusEscapes(t *testing.T) {
	o := statusOut{Status: "warning", BackupServers: []statusServer{{Name: "a\"b\\c\nd", Online: true}}}
	if got := prometheusText(&o); !strings.Contains(got, `pk95pb_backup_server_up{server="a\"b\\c\nd"} 1`) || !strings.Contains(got, "\npk95pb_status 1\n") {
		t.Fatal(got)
	}
}
