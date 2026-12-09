package api_test

import (
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/api"
	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

func storageOf(t *testing.T, cl *client, name string) map[string]any {
	t.Helper()
	_, out := cl.do("GET", "/api/pve/cluster/storages", nil, false)
	for _, s := range out["storages"].([]any) {
		if m := s.(map[string]any); m["storage"] == name {
			return m
		}
	}
	return nil
}

// Without a name the appliance picks one; a new datastore can be entered in Proxmox VE as it is
// created, with a new key that comes back to be shown once.
func TestConnectDatastore(t *testing.T) {
	cl := login(t)
	code, out := cl.do("POST", "/api/pve/cluster/storages", map[string]string{"pbs": "local", "store": "nas-backup"}, true)
	if code != 200 || out["name"] != "pk95-nas-backup" {
		t.Fatalf("connect without a name: %d %v", code, out)
	}
	if m := storageOf(t, cl, "pk95-nas-backup"); m == nil || m["datastore"] != "nas-backup" || m["pbs_server"] != "local" {
		t.Fatalf("storage: %v", m)
	}
	code, out = cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "neu", "kind": "path", "path": "/srv/neu",
		"gc_schedule": "daily", "keep_last": 3, "connect": []map[string]any{{"cluster": "cluster"}, {"cluster": "cluster"}}, "key": "new"}, true)
	stores, _ := out["storages"].([]any)
	if code != 200 || len(stores) != 1 || stores[0].(map[string]any)["name"] != "pk95-neu" || out["new_key"] == nil || out["connect_errors"] != nil {
		t.Fatalf("create and connect: %d %v", code, out)
	}
	if m := storageOf(t, cl, "pk95-neu"); m == nil || m["datastore"] != "neu" || m["encryption-key"] == nil {
		t.Fatalf("new storage: %v", m)
	}
	// without connect: nothing in Proxmox VE
	code, out = cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "allein", "kind": "path", "path": "/srv/allein", "gc_schedule": "daily", "keep_last": 3}, true)
	if code != 200 || out["storages"] != nil || storageOf(t, cl, "pk95-allein") != nil {
		t.Fatalf("created without connect: %d %v", code, out)
	}
	// one Proxmox VE refuses: the datastore stays, the others get it, the answer says why not
	code, out = cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "zwei", "kind": "path", "path": "/srv/zwei", "gc_schedule": "daily", "keep_last": 3,
		"connect": []map[string]any{{"cluster": "gibtsnicht"}, {"cluster": "cluster"}}}, true)
	errs, _ := out["connect_errors"].([]any)
	if code != 200 || len(errs) != 1 || !strings.HasPrefix(errs[0].(string), "gibtsnicht: ") || storageOf(t, cl, "pk95-zwei") == nil {
		t.Fatalf("connect to an unknown Proxmox VE: %d %v", code, out)
	}
}

// Two Proxmox VE get the new datastore with one new key between them.
func TestConnectTwoClusters(t *testing.T) {
	cl, c := setup(t)
	if code, out := cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	first, err := c.Cluster("cluster")
	if err != nil {
		t.Fatal(err)
	}
	second := first
	second.ID, second.Name = "cluster2", "Zweiter Cluster"
	if err := c.St.Put(core.KindPVE, second.ID, second); err != nil {
		t.Fatal(err)
	}
	_, keysBefore := cl.do("GET", "/api/enckeys", nil, false)
	code, out := cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "beide", "kind": "path", "path": "/srv/beide",
		"gc_schedule": "daily", "keep_last": 3, "connect": []map[string]any{{"cluster": "cluster"}, {"cluster": "cluster2"}}, "key": "new"}, true)
	stores, _ := out["storages"].([]any)
	if code != 200 || len(stores) != 2 || out["connect_errors"] != nil {
		t.Fatalf("two clusters: %d %v", code, out)
	}
	_, keysAfter := cl.do("GET", "/api/enckeys", nil, false)
	if n := len(keysAfter["keys"].([]any)) - len(keysBefore["keys"].([]any)); n != 1 {
		t.Fatalf("%d new keys, want 1", n)
	}
	// both storages (here on the same simulated Proxmox VE) carry that key
	a, b := storageOf(t, cl, stores[0].(map[string]any)["name"].(string)), storageOf(t, cl, stores[1].(map[string]any)["name"].(string))
	if a == nil || b == nil || a["encryption-key"] == nil || a["encryption-key"] != b["encryption-key"] {
		t.Fatalf("keys differ: %v / %v", a, b)
	}
}

// A storage can be limited to one node of a cluster: the other nodes do not offer it.
func TestConnectOneNode(t *testing.T) {
	cl := login(t)
	code, out := cl.do("POST", "/api/pve/cluster/storages", map[string]any{"pbs": "local", "store": "nas-backup", "nodes": []string{"pve1"}}, true)
	if code != 200 {
		t.Fatalf("connect to pve1: %d %v", code, out)
	}
	if m := storageOf(t, cl, "pk95-nas-backup"); m == nil || m["nodes"] != "pve1" {
		t.Fatalf("storage: %v", m)
	}
	on := func(node string) bool {
		_, out := cl.do("GET", "/api/pve/cluster/nodes/"+node+"/storages?content=backup", nil, false)
		for _, s := range out["storages"].([]any) {
			if s.(map[string]any)["storage"] == "pk95-nas-backup" {
				return true
			}
		}
		return false
	}
	if !on("pve1") || on("pve2") {
		t.Fatalf("pve1 %v, pve2 %v", on("pve1"), on("pve2"))
	}
	code, out = cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "knoten", "kind": "path", "path": "/srv/knoten", "gc_schedule": "daily", "keep_last": 3,
		"connect": []map[string]any{{"cluster": "cluster", "nodes": []string{"pve2"}}}}, true)
	if code != 200 || out["connect_errors"] != nil {
		t.Fatalf("create for pve2: %d %v", code, out)
	}
	if m := storageOf(t, cl, "pk95-knoten"); m == nil || m["nodes"] != "pve2" {
		t.Fatalf("new storage: %v", m)
	}
	if code, _ := cl.do("POST", "/api/pve/cluster/storages", map[string]any{"pbs": "local", "store": "backup", "nodes": []string{"pve 1;x"}}, true); code != 422 {
		t.Fatalf("bad node accepted: %d", code)
	}
}

// Restoring on a node the datastore's storage is not on adds a storage for that node only.
func TestRestoreOnOtherNode(t *testing.T) {
	cl := login(t)
	if code, out := cl.do("DELETE", "/api/pve/cluster/storages/pbs-appliance", nil, true); code != 200 {
		t.Fatalf("remove storage: %d %v", code, out)
	}
	if code, out := cl.do("POST", "/api/pve/cluster/storages", map[string]any{"pbs": "local", "store": "backup", "nodes": []string{"pve1"}}, true); code != 200 {
		t.Fatalf("connect to pve1: %d %v", code, out)
	}
	_, out := cl.do("GET", "/api/pbs/local/datastores/backup/snapshots", nil, false)
	var when float64
	for _, x := range out["snapshots"].([]any) {
		s := x.(map[string]any)
		if s["backup-type"] == "vm" && s["backup-id"] == "250" {
			when = s["backup-time"].(float64)
		}
	}
	if when == 0 {
		t.Fatal("no backup of vm 250")
	}
	code, out := cl.do("POST", "/api/restore", map[string]any{"cluster": "cluster", "node": "pve2", "pbs": "local", "store": "backup",
		"type": "vm", "bid": "250", "time": when, "vmid": 4250, "storage": "local-lvm"}, true)
	if code != 200 || out["upid"] == nil {
		t.Fatalf("restore on pve2: %d %v", code, out)
	}
	m := storageOf(t, cl, "pk95-backup-2")
	if m == nil || m["nodes"] != "pve2" || m["datastore"] != "backup" {
		t.Fatalf("storage for pve2: %v", m)
	}
	if first := storageOf(t, cl, "pk95-backup"); first == nil || first["nodes"] != "pve1" {
		t.Fatalf("first storage changed: %v", first)
	}
	// on pve1 the existing storage serves
	code, out = cl.do("POST", "/api/restore", map[string]any{"cluster": "cluster", "node": "pve1", "pbs": "local", "store": "backup",
		"type": "vm", "bid": "250", "time": when, "vmid": 4251, "storage": "local-lvm"}, true)
	if code != 200 || storageOf(t, cl, "pk95-backup-3") != nil {
		t.Fatalf("restore on pve1: %d %v", code, out)
	}
}

// A Backup Server lets new rights work only after some seconds; Proxmox VE is asked to add the
// storage when they do.
func TestConnectWaitsForRights(t *testing.T) {
	cl := login(t)
	defer fake.ACLDelay.Store(0)
	fake.ACLDelay.Store(int64(1200 * time.Millisecond))
	code, out := cl.do("POST", "/api/pve/cluster/storages", map[string]string{"pbs": "local", "store": "nas-backup", "name": "spaet"}, true)
	if code != 200 || storageOf(t, cl, "spaet") == nil {
		t.Fatalf("rights work late: %d %v", code, out)
	}
	defer api.SetRightsTimeoutForTest(700 * time.Millisecond)()
	fake.ACLDelay.Store(int64(time.Hour))
	code, out = cl.do("POST", "/api/pve/cluster/storages", map[string]string{"pbs": "local", "store": "nas-backup", "name": "nie"}, true)
	if msg, _ := out["error"].(string); code == 200 || !strings.Contains(msg, "zeigt dem neuen Zugang") || storageOf(t, cl, "nie") != nil {
		t.Fatalf("rights never work: %d %v", code, out)
	}
}
