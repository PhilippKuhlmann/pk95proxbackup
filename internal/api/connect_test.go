package api_test

import "testing"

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
		"gc_schedule": "daily", "keep_last": 3, "connect": "cluster", "key": "new"}, true)
	if code != 200 || out["storage"] != "pk95-neu" || out["new_key"] == "" || out["connect_error"] != nil {
		t.Fatalf("create and connect: %d %v", code, out)
	}
	if m := storageOf(t, cl, "pk95-neu"); m == nil || m["datastore"] != "neu" || m["encryption-key"] == nil {
		t.Fatalf("new storage: %v", m)
	}
	// without connect: nothing in Proxmox VE
	code, out = cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "allein", "kind": "path", "path": "/srv/allein", "gc_schedule": "daily", "keep_last": 3}, true)
	if code != 200 || out["storage"] != nil || storageOf(t, cl, "pk95-allein") != nil {
		t.Fatalf("created without connect: %d %v", code, out)
	}
	// Proxmox VE refuses: the datastore stays, the answer says why it was not entered
	code, out = cl.do("POST", "/api/pbs/local/datastores", map[string]any{"name": "zwei", "kind": "path", "path": "/srv/zwei", "gc_schedule": "daily", "keep_last": 3, "connect": "gibtsnicht"}, true)
	if code != 200 || out["connect_error"] == nil {
		t.Fatalf("connect to an unknown Proxmox VE: %d %v", code, out)
	}
}
