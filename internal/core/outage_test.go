package core_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/shares"
)

// outageWorld plays checks one minute apart: which servers answer, how full a datastore is and
// whether a share is mounted.
type outageWorld struct {
	t    *testing.T
	c    *core.Core
	now  time.Time
	prev *core.Overview
}

type outageLook struct {
	pbs, pve, share bool
	used            int64 // per cent
}

func (w *outageWorld) look(l outageLook) {
	w.t.Helper()
	srv, err := w.c.Server("buero")
	if err != nil {
		w.t.Fatal(err)
	}
	s := core.ServerState{PBSServer: srv, Online: l.pbs}
	p := core.ClusterState{PVECluster: core.PVECluster{ID: "pve9", Name: "Cluster Test"}, Online: l.pve}
	if l.pbs {
		s.Datastores = []prox.DatastoreUsage{{Store: "daten", Total: 100, Used: l.used}}
	} else {
		s.Error = "connection refused"
	}
	if !l.pve {
		p.Error = "Connection refused"
	}
	sh := core.ShareState{Share: shares.Share{ID: "nas", Name: "NAS", ServerID: "buero"}}
	sh.Mounted = l.share
	cur := &core.Overview{Servers: []core.ServerState{s}, Clusters: []core.ClusterState{p}, Shares: []core.ShareState{sh}}
	w.c.CheckForTest(context.Background(), w.prev, cur, w.now)
	w.prev, w.now = cur, w.now.Add(time.Minute)
}

func (w *outageWorld) has(title string) bool { return eventBody(w.t, w.c, title) != "" }

// The nightly update of a Proxmox VE host: away for two checks. Nothing is sent, the log has it.
func TestShortOutageIsOnlyLogged(t *testing.T) {
	w := &outageWorld{t: t, c: newCore(t), now: time.Date(2026, 1, 15, 3, 0, 0, 0, time.Local)}
	ok, pveAway := outageLook{true, true, true, 50}, outageLook{true, false, true, 50}
	w.look(ok)
	w.look(pveAway) // 03:01
	w.look(pveAway)
	w.look(ok) // 03:03
	titles := eventTitles(t, w.c)
	if strings.Contains(titles, "Proxmox VE nicht erreichbar") || strings.Contains(titles, "Proxmox VE wieder erreichbar") {
		t.Fatalf("short outage reported:\n%s", titles)
	}
	b := eventBody(t, w.c, "Proxmox VE war kurz nicht erreichbar")
	if !strings.Contains(b, "seit 03:01 Uhr") || !strings.Contains(b, "etwa 2 Minuten") || !strings.Contains(b, "Connection refused") {
		t.Fatalf("log entry: %q", b)
	}
	// The next short outage starts counting anew.
	for range 3 {
		w.look(pveAway)
		w.look(pveAway)
		w.look(ok)
	}
	if w.has("Proxmox VE nicht erreichbar") {
		t.Fatal("separate short outages added up")
	}
}

// An outage that lasts is reported once, and once more when the server is back, also when the
// appliance restarts in between.
func TestLongOutageIsReportedOnce(t *testing.T) {
	w := &outageWorld{t: t, c: newCore(t), now: time.Date(2026, 1, 15, 3, 0, 0, 0, time.Local)}
	ok, away := outageLook{true, true, true, 50}, outageLook{false, false, false, 0}
	w.look(ok)
	for range 5 {
		w.look(away) // 03:01 to 03:05: four minutes
	}
	if w.has("Proxmox VE nicht erreichbar") || w.has("Backup-Server nicht erreichbar") {
		t.Fatal("reported too early")
	}
	w.prev = nil // the appliance restarts
	for range 10 {
		w.look(away)
	}
	titles := eventTitles(t, w.c)
	for _, what := range []string{"Proxmox VE", "Backup-Server"} {
		if n := strings.Count(titles, what+" nicht erreichbar"); n != 1 {
			t.Fatalf("%s reported %d times:\n%s", what, n, titles)
		}
	}
	if b := eventBody(t, w.c, "Proxmox VE nicht erreichbar"); !strings.Contains(b, "Seit 03:01 Uhr") || !strings.Contains(b, "etwa 5 Minuten") {
		t.Fatalf("message: %q", b)
	}
	w.look(ok) // 03:16
	w.look(ok)
	if b := eventBody(t, w.c, "Proxmox VE wieder erreichbar"); !strings.Contains(b, "etwa 15 Minuten") {
		t.Fatalf("back: %q", b)
	}
	if n := strings.Count(eventTitles(t, w.c), "Backup-Server wieder erreichbar"); n != 1 {
		t.Fatalf("back reported %d times", n)
	}
}

// While a Backup Server is away nothing is known about its shares and datastores: its return
// must not look like a share that came back or a datastore that filled up.
func TestOutageRaisesNoOtherAlarms(t *testing.T) {
	w := &outageWorld{t: t, c: newCore(t), now: time.Date(2026, 1, 15, 3, 0, 0, 0, time.Local)}
	full, away := outageLook{true, true, true, 85}, outageLook{false, true, false, 0}
	w.look(full)
	w.look(away)
	w.look(away)
	w.look(full)
	titles := eventTitles(t, w.c)
	if strings.Contains(titles, "eingehängt") || strings.Contains(titles, "Datastore daten") {
		t.Fatalf("false alarm after an outage:\n%s", titles)
	}
	// Back without its share, and fuller than before: both count.
	w.look(away)
	w.look(outageLook{true, true, false, 95})
	titles = eventTitles(t, w.c)
	if !strings.Contains(titles, "Freigabe NAS ist nicht mehr eingehängt") || !strings.Contains(titles, "Datastore daten fast voll") {
		t.Fatalf("real problem missed:\n%s", titles)
	}
}
