package core_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
)

// The demo has two failed verifications: on "backup" only a snapshot the retention removed
// while the check ran, on "offsite" a damaged backup of VM 101.
func TestFailedVerifications(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	// not the first look: failures of the last 24 hours are reported
	if err := c.St.SetSetting("seen-failed", map[string]bool{"-": true}); err != nil {
		t.Fatal(err)
	}
	ov := c.BuildOverview(ctx)
	c.CheckFailedForTest(ctx, &ov)
	titles := eventTitles(t, c)
	if !strings.Contains(titles, "Prüfung von Diese Appliance (pk95-backup) / backup ohne Befund") {
		t.Fatalf("harmless failure not explained:\n%s", titles)
	}
	if !strings.Contains(titles, "Beschädigte Sicherungen auf PBS Büro (extern) / offsite") {
		t.Fatalf("damage not reported:\n%s", titles)
	}
	if strings.Contains(titles, "Prüfjob fehlgeschlagen") || strings.Contains(titles, "Prüfung fehlgeschlagen") {
		t.Fatalf("generic failure report on top:\n%s", titles)
	}
	dmg := c.RecentDamage(24 * time.Hour)
	if len(dmg) != 1 || dmg[0].Store != "offsite" || len(dmg[0].Damaged) != 1 {
		t.Fatalf("damage: %+v", dmg)
	}
	if d := dmg[0].Damaged[0]; d.Type != "vm" || d.ID != "101" || d.Time == 0 || d.Name != "fileserver" || !strings.Contains(d.Error, "can't verify chunk") {
		t.Fatalf("damaged backup: %+v", d)
	}
	// the next overview marks the harmless task
	ov = c.BuildOverview(ctx)
	harmless, noted := 0, 0
	for _, x := range ov.Tasks {
		if x.Harmless {
			harmless++
		}
		if x.Note != "" {
			noted++
		}
	}
	if harmless != 1 || noted != 2 {
		t.Fatalf("annotated: %d harmless, %d with a note", harmless, noted)
	}
}

// On the first look (or for old tasks) nothing is reported, but the tasks are still read.
func TestFailedVerificationsFirstLook(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	ov := c.BuildOverview(ctx)
	c.CheckFailedForTest(ctx, &ov)
	if titles := eventTitles(t, c); strings.Contains(titles, "Beschädigte") || strings.Contains(titles, "ohne Befund") {
		t.Fatalf("reported on the first look:\n%s", titles)
	}
	if len(c.VerifyResults()) != 2 {
		t.Fatalf("not read: %+v", c.VerifyResults())
	}
}

// Two verifications of a datastore that found the same broken backup are one entry; another
// broken backup of the same datastore joins it.
func TestRecentDamageOnePerStore(t *testing.T) {
	c := newCore(t)
	now := time.Now().Unix()
	dmg := func(id string) []core.DamagedBackup { return []core.DamagedBackup{{Type: "vm", ID: id, Time: 1000}} }
	results := map[string]core.VerifyResult{
		"UPID:a": {UPID: "UPID:a", ServerID: "buero", Store: "offsite", End: now - 3600, State: "damaged", Damaged: dmg("101")},
		"UPID:b": {UPID: "UPID:b", ServerID: "buero", Store: "offsite", End: now - 60, State: "damaged", Damaged: dmg("101")},
		"UPID:c": {UPID: "UPID:c", ServerID: "buero", Store: "offsite", End: now - 7200, State: "damaged", Damaged: dmg("102")},
		"UPID:d": {UPID: "UPID:d", ServerID: "local", Store: "backup", End: now - 60, State: "damaged", Damaged: dmg("100")},
		"UPID:e": {UPID: "UPID:e", ServerID: "local", Store: "backup", End: now - 60, State: "harmless"},
	}
	if err := c.St.SetSetting("verify-results", results); err != nil {
		t.Fatal(err)
	}
	got := c.RecentDamage(24 * time.Hour)
	if len(got) != 2 {
		t.Fatalf("entries: %+v", got)
	}
	for _, r := range got {
		switch r.Store {
		case "offsite":
			if len(r.Damaged) != 2 || r.End != now-60 {
				t.Fatalf("offsite: %+v", r)
			}
		case "backup":
			if len(r.Damaged) != 1 {
				t.Fatalf("backup: %+v", r)
			}
		}
	}
}
