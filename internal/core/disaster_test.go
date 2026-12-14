package core_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/prox"
)

func drCore(t *testing.T) *core.Core {
	t.Helper()
	fake.RestoreDuration = time.Second
	t.Cleanup(func() { fake.RestoreDuration = 20 * time.Second })
	t.Cleanup(core.SetDRTimingForTest(15*time.Second, 200*time.Millisecond))
	c := newCore(t)
	c.EnsureStorage = func(ctx context.Context, pve *prox.PVE, cl core.PVECluster, srv core.PBSServer, store, ns, keyFP, node string) (string, error) {
		return "pbs-appliance", nil
	}
	return c
}

func waitDR(t *testing.T, c *core.Core) core.DRRun {
	t.Helper()
	deadline := time.Now().Add(60 * time.Second)
	for c.ActiveDisaster() != nil {
		if time.Now().After(deadline) {
			t.Fatal("recovery did not finish")
		}
		time.Sleep(200 * time.Millisecond)
	}
	return c.DisasterRuns()[0]
}

func drReq(guests ...core.DRGuest) core.DRRequest {
	return core.DRRequest{Cluster: "cluster", Node: "pve1", Storage: "local-lvm", Server: "local", Store: "backup", Bridge: "vmbr0", Guests: guests}
}

// Guests that only exist as backups come back in the order of their stages under their own IDs,
// on a bridge the node has, started and running.
func TestDisasterRecovery(t *testing.T) {
	c := drCore(t)
	ctx := context.Background()
	if _, errs, _ := c.StartDisasterRecovery(ctx, drReq(), "admin"); errs["guests"] == "" {
		t.Fatalf("no guests accepted: %v", errs)
	}
	// 100 exists and runs: not without replacing, and not even then while it runs
	if _, errs, _ := c.StartDisasterRecovery(ctx, drReq(core.DRGuest{Type: "vm", ID: "100", Stage: 1, Start: true}), "admin"); !strings.Contains(errs["guests"], "gibt es schon") {
		t.Fatalf("existing guest: %v", errs)
	}
	r := drReq(core.DRGuest{Type: "vm", ID: "100", Stage: 1})
	r.Replace = true
	if _, errs, _ := c.StartDisasterRecovery(ctx, r, "admin"); !strings.Contains(errs["guests"], "läuft noch") {
		t.Fatalf("running guest replaced: %v", errs)
	}

	id, errs, err := c.StartDisasterRecovery(ctx, drReq(
		core.DRGuest{Type: "vm", ID: "250", Name: "alt-fileserver", Stage: 2, Start: true},
		core.DRGuest{Type: "ct", ID: "251", Name: "alter-mailserver", Stage: 1, Start: true},
	), "admin")
	if err != nil || len(errs) > 0 || id == "" {
		t.Fatalf("start: %v %v", err, errs)
	}
	if _, _, err := c.StartDisasterRecovery(ctx, drReq(core.DRGuest{Type: "vm", ID: "250", Stage: 1}), "admin"); err == nil {
		t.Fatal("a second recovery started")
	}
	run := waitDR(t, c)
	if run.Status != "ok" || run.Guests[0].ID != "251" || run.Guests[1].ID != "250" {
		t.Fatalf("run %s: %+v", run.Status, run.Guests)
	}
	for _, g := range run.Guests {
		if g.Status != "ok" || g.Backup == 0 || g.Started == 0 || g.Finished < g.Started || g.UPID == "" {
			t.Fatalf("guest %s: %+v", g.ID, g)
		}
	}
	if !strings.Contains(run.Guests[1].Info, "Betriebssystem antwortet") || !strings.Contains(run.Guests[1].Info, "vmbr9 fehlt, an vmbr0") {
		t.Fatalf("vm 250: %s", run.Guests[1].Info)
	}
	if run.Guests[0].Finished > run.Guests[1].Started {
		t.Fatal("stage 2 began before stage 1 was done")
	}
	pve, _, _ := c.PVE("cluster")
	for _, x := range []struct {
		typ string
		id  int
	}{{"qemu", 250}, {"lxc", 251}} {
		st, err := pve.GuestStatus(ctx, "pve1", x.typ, x.id)
		if err != nil || st.Status != "running" {
			t.Fatalf("%d: %v %+v", x.id, err, st)
		}
	}
	cfg, _ := pve.GuestConfig(ctx, "pve1", "qemu", 250)
	if net := cfg["net0"].(string); !strings.Contains(net, "bridge=vmbr0") {
		t.Fatalf("net0: %s", net)
	}
	evs, _ := c.St.Events(ctx, "", 0, 5)
	if !strings.Contains(evs[0].Title, "2 von 2 Servern zurück") || core.EventCategory(evs[0].Source, evs[0].Title) != "tasks" {
		t.Fatalf("event: %+v", evs[0])
	}
}

// A switched-off guest is replaced (with the password, see the API); stopping lets the guest
// being restored finish and skips the rest.
func TestDisasterReplaceAndStop(t *testing.T) {
	c := drCore(t)
	ctx := context.Background()
	pve, _, _ := c.PVE("cluster")
	node := ""
	list, _ := pve.Guests(ctx)
	for _, g := range list {
		if g.VMID == 102 {
			node = g.Node
		}
	}
	upid, _ := pve.GuestAction(ctx, node, "qemu", 102, "stop", nil)
	_, _ = pve.WaitTask(ctx, upid, time.Minute)
	r := drReq(core.DRGuest{Type: "vm", ID: "102", Stage: 1}, core.DRGuest{Type: "vm", ID: "250", Stage: 2}, core.DRGuest{Type: "ct", ID: "251", Stage: 3})
	r.Node, r.Replace = node, true
	if _, errs, err := c.StartDisasterRecovery(ctx, r, "admin"); err != nil || len(errs) > 0 {
		t.Fatalf("start: %v %v", err, errs)
	}
	time.Sleep(300 * time.Millisecond)
	if !c.CancelDisaster() {
		t.Fatal("not running")
	}
	run := waitDR(t, c)
	if run.Status != "cancelled" || run.Guests[0].Status != "ok" || !strings.Contains(run.Guests[0].Info, "nicht gestartet") {
		t.Fatalf("run %s: %+v", run.Status, run.Guests)
	}
	for _, g := range run.Guests[1:] {
		if g.Status != "skipped" || g.Info != "Angehalten" {
			t.Fatalf("after stopping: %+v", g)
		}
	}
	if c.CancelDisaster() {
		t.Fatal("cancelled with nothing running")
	}
}

// The estimate of guests no Proxmox VE knows any more comes from the size of their backup.
func TestRestoreEstimates(t *testing.T) {
	c := drCore(t)
	est := c.RestoreEstimates("cluster", map[int]int64{250: 120e9})
	if e := est[250]; e.Basis != "assumed" || e.Secs != 1200 {
		t.Fatalf("estimate: %+v", e)
	}
}
