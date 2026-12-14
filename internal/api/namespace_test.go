package api_test

import (
	"fmt"
	"net/url"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

// Backups a Proxmox VE storage wrote into a namespace can be found, restored and deleted: the
// restore goes through a storage that reads exactly that namespace.
func TestRestoreFromNamespace(t *testing.T) {
	admin, _ := adminAndCore(t)
	when := time.Now().Add(-3 * time.Hour).Unix()
	fake.Current.Local.AddSnapshotNS("backup", "pve-ha01", "vm", "141", when, 8<<30)

	// the guest list of the datastore names the namespace
	code, out := admin.do("GET", "/api/restore/source?pbs=local&store=backup", nil, false)
	if code != 200 {
		t.Fatalf("source: %d %v", code, out)
	}
	var found map[string]any
	for _, x := range out["guests"].([]any) {
		if g := x.(map[string]any); g["vmid"].(float64) == 141 {
			found = g
		}
	}
	if found == nil || found["ns"] != "pve-ha01" || found["count"].(float64) != 1 {
		t.Fatalf("guest 141 in the namespace: %v", found)
	}

	// its backups are listed with the namespace, not without
	snaps := func(ns string) int {
		t.Helper()
		q := url.Values{"pbs": {"local"}, "store": {"backup"}, "type": {"vm"}, "bid": {"141"}}
		if ns != "" {
			q.Set("ns", ns)
		}
		code, out := admin.do("GET", "/api/guests/snapshots?"+q.Encode(), nil, false)
		if code != 200 {
			t.Fatalf("snapshots (ns %q): %d %v", ns, code, out)
		}
		return len(out["snapshots"].([]any))
	}
	if n := snaps("pve-ha01"); n != 1 {
		t.Fatalf("snapshots in the namespace: %d", n)
	}
	if n := snaps(""); n != 0 {
		t.Fatalf("snapshots in the root namespace: %d", n)
	}

	// the restore adds a storage for the namespace, the next one reuses it
	restore := func(vmid int) {
		t.Helper()
		code, out := admin.do("POST", "/api/restore", map[string]any{"cluster": "cluster", "node": "pve1", "pbs": "local", "store": "backup", "ns": "pve-ha01",
			"type": "vm", "bid": "141", "time": when, "vmid": vmid, "storage": "local-lvm"}, true)
		if code != 200 || out["upid"] == nil {
			t.Fatalf("restore as %d: %d %v", vmid, code, out)
		}
	}
	restore(4141)
	m := storageOf(t, admin, "pk95-backup-pve-ha01")
	if m == nil || m["namespace"] != "pve-ha01" || m["datastore"] != "backup" {
		t.Fatalf("storage for the namespace: %v", m)
	}
	if root := storageOf(t, admin, "pbs-appliance"); root == nil || root["namespace"] != nil && root["namespace"] != "" {
		t.Fatalf("storage of the root namespace changed: %v", root)
	}
	restore(4142)
	if again := storageOf(t, admin, "pk95-backup-pve-ha01-2"); again != nil {
		t.Fatalf("second storage for the same namespace: %v", again)
	}

	// the datastore's backup list shows every namespace; protecting works in the namespace
	code, out = admin.do("GET", "/api/pbs/local/datastores/backup/snapshots", nil, false)
	if code != 200 {
		t.Fatalf("datastore snapshots: %d %v", code, out)
	}
	listed := false
	for _, x := range out["snapshots"].([]any) {
		if s := x.(map[string]any); s["backup-id"] == "141" && s["ns"] == "pve-ha01" {
			listed = true
		}
	}
	if !listed {
		t.Fatal("backup in the namespace missing from the datastore list")
	}
	protect := func(on bool) {
		t.Helper()
		code, out := admin.do("PUT", "/api/pbs/local/datastores/backup/protected", map[string]any{"ns": "pve-ha01", "type": "vm", "bid": "141", "time": when, "protected": on}, true)
		if code != 200 {
			t.Fatalf("protect %v: %d %v", on, code, out)
		}
	}
	protect(true)
	protect(false)

	// deleting all backups of the guest finds and removes them in the namespace
	code, out = admin.do("GET", "/api/guests/backups?type=vm&bid=141", nil, false)
	if code != 200 {
		t.Fatalf("places: %d %v", code, out)
	}
	var place string
	for _, x := range out["places"].([]any) {
		p := x.(map[string]any)
		if p["store"] == "backup" && p["ns"] == "pve-ha01" && p["count"].(float64) == 1 {
			place = fmt.Sprint(p["server"], "/", p["store"], "/", p["ns"])
		}
	}
	if place == "" {
		t.Fatalf("no place in the namespace: %v", out["places"])
	}
	before := snaps("")
	q := url.Values{"type": {"vm"}, "bid": {"141"}, "confirm": {"141"}, "places": {place}}
	code, res := admin.doWith("DELETE", "/api/guests/backups?"+q.Encode(), nil, true, map[string]string{"X-PK95-Confirm": confirmToken(t, admin, "0123456789")})
	if code != 200 || res["deleted"].(float64) != 1 || len(res["failed"].([]any)) != 0 {
		t.Fatalf("delete: %d %v", code, res)
	}
	if n := snaps("pve-ha01"); n != 0 {
		t.Fatalf("still in the namespace: %d", n)
	}
	if n := snaps(""); n != before {
		t.Fatalf("root namespace touched: %d → %d", before, n)
	}
}

// The overview counts gaps from a stored summary; opening "VMs & Container" brings it in step
// with what that page shows, so a summary left from an older count does not linger.
func TestGuestsPageRefreshesOverviewCount(t *testing.T) {
	admin, c := setup(t)
	if code, out := admin.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	stale := core.CoverageSummary{At: time.Now().Add(-time.Hour).Unix(), Total: 13, Bad: 13, Names: []string{"1001 utm"}}
	if err := c.St.SetSetting("coverage-summary", stale); err != nil {
		t.Fatal(err)
	}
	code, out := admin.do("GET", "/api/guests", nil, false)
	if code != 200 {
		t.Fatalf("guests: %d %v", code, out)
	}
	bad := 0
	for _, x := range out["guests"].([]any) {
		g := x.(map[string]any)
		if g["in_job"] == true && g["chain"].(map[string]any)["state"] == "bad" {
			bad++
		}
	}
	got := c.CoverageSummaryInfo()
	if got.At <= stale.At || got.Bad != bad || (bad == 0 && len(got.Names) != 0) {
		t.Fatalf("summary not refreshed: %+v (page: %d with a gap)", got, bad)
	}
	_, ov := admin.do("GET", "/api/overview", nil, false)
	if cov := ov["coverage"].(map[string]any); cov["bad"].(float64) != float64(bad) {
		t.Fatalf("overview: %v, page: %d", cov, bad)
	}
}
