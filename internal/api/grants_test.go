package api_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"pk95proxbackup/internal/api"
	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

// One datastore entered in two Proxmox VE at once: each gets a namespace of its own, and its
// token reads only that one.
func TestConnectSeparateNamespaces(t *testing.T) {
	cl, c := setup(t)
	if code, out := cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	second, _ := c.Cluster("cluster")
	second.ID, second.Name = "cluster2", "Zweiter Cluster"
	if err := c.St.Put(core.KindPVE, second.ID, second); err != nil {
		t.Fatal(err)
	}
	code, out := cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "geteilt", "kind": "path", "path": "/srv/geteilt",
		"gc_schedule": "daily", "keep_last": 3, "connect": []map[string]any{{"cluster": "cluster"}, {"cluster": "cluster2"}}, "key": ""}, true)
	stores, _ := out["storages"].([]any)
	if code != 200 || len(stores) != 2 || out["connect_errors"] != nil {
		t.Fatalf("two clusters: %d %v", code, out)
	}
	pbs, _, _ := c.PBS("local")
	nss, err := pbs.Namespaces(context.Background(), "geteilt")
	if err != nil {
		t.Fatal(err)
	}
	for _, x := range stores {
		m := x.(map[string]any)
		ns := "pve-" + m["cluster"].(string)
		st := storageOf(t, cl, m["name"].(string))
		if st == nil || st["namespace"] != ns || !slices.Contains(nss, ns) {
			t.Fatalf("storage %v (namespaces %v)", st, nss)
		}
		tok := st["username"].(string)
		if !slices.Contains(fake.ACLRoles("/datastore/geteilt/"+ns, tok), "DatastoreReader") || slices.Contains(fake.ACLRoles("/datastore/geteilt", tok), "DatastoreReader") {
			t.Fatalf("%s reads %v / %v", tok, fake.ACLRoles("/datastore/geteilt/"+ns, tok), fake.ACLRoles("/datastore/geteilt", tok))
		}
	}
	// the namespace of the configuration backup is never given to a storage
	if code, _ := cl.do("POST", "/api/pve/cluster/storages", map[string]string{"pbs": "local", "store": "geteilt", "name": "frech", "namespace": core.SelfBackupNS}, true); code == 200 {
		t.Fatal("storage on the namespace of the configuration backup")
	}
}

// Removing a datastore takes its Proxmox VE storages and their tokens along; a new datastore of
// the same name starts without them.
func TestDeleteDatastoreRevokesStorages(t *testing.T) {
	cl := login(t)
	code, out := cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "wieder", "kind": "path", "path": "/srv/wieder",
		"gc_schedule": "daily", "keep_last": 3, "connect": []map[string]any{{"cluster": "cluster"}}, "key": ""}, true)
	if code != 200 || out["connect_errors"] != nil {
		t.Fatalf("create: %d %v", code, out)
	}
	st := storageOf(t, cl, "pk95-wieder")
	if st == nil {
		t.Fatal("not connected")
	}
	tok := st["username"].(string)
	code, out = cl.do("DELETE", "/api/pbs/local/datastores/wieder", nil, true)
	if removed, _ := out["storages"].([]any); code != 200 || len(removed) != 1 || removed[0] != "pk95-wieder" {
		t.Fatalf("delete: %d %v", code, out)
	}
	if storageOf(t, cl, "pk95-wieder") != nil {
		t.Fatal("storage still in Proxmox VE")
	}
	for _, id := range []string{tok, core.ApplianceStorageUser} {
		if r := fake.ACLRoles("/datastore/wieder", id); len(r) != 0 {
			t.Fatalf("%s keeps %v", id, r)
		}
	}
	code, _ = cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "wieder", "kind": "path", "path": "/srv/wieder", "gc_schedule": "daily", "keep_last": 3}, true)
	if code != 200 || len(fake.ACLRoles("/datastore/wieder", tok)) != 0 {
		t.Fatalf("re-created: %d, old token %v", code, fake.ACLRoles("/datastore/wieder", tok))
	}
}

// A storage that could not be added leaves no token with rights behind.
func TestFailedStorageLeavesNoToken(t *testing.T) {
	cl := login(t)
	defer fake.ACLDelay.Store(0)
	defer api.SetRightsTimeoutForTest(500 * time.Millisecond)()
	fake.ACLDelay.Store(int64(time.Hour))
	if code, _ := cl.do("POST", "/api/pve/cluster/storages", map[string]string{"pbs": "local", "store": "nas-backup", "name": "nie"}, true); code == 200 {
		t.Fatal("added without rights")
	}
	if r := fake.ACLRoles("/datastore/nas-backup", "pk95-pve@pbs!pves-cluster-nie"); len(r) != 0 {
		t.Fatalf("token of the failed storage keeps %v", r)
	}
}
