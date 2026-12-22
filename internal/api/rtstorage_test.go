package api_test

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/prox"
)

type testStorageEnv struct {
	t   *testing.T
	c   *core.Core
	cl  *client
	pve *prox.PVE
	pbs *prox.PBS
	cfg core.PVECluster
	srv core.PBSServer
}

const testToken = "pk95-pve@pbs!pves-cluster-pk95-offsite"

func newTestStorageEnv(t *testing.T) *testStorageEnv {
	cl, c := setup(t)
	if code, out := cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	pve, cfg, err := c.PVE("cluster")
	if err != nil {
		t.Fatal(err)
	}
	pbs, srv, err := c.PBS("buero")
	if err != nil {
		t.Fatal(err)
	}
	return &testStorageEnv{t, c, cl, pve, pbs, cfg, srv}
}

// ensure asks for the storage of buero/offsite, which the cluster does not have.
func (e *testStorageEnv) ensure(ctx context.Context) string {
	e.t.Helper()
	name, err := e.c.EnsureStorage(ctx, e.pve, e.cfg, e.srv, "offsite", "", "", "pve1")
	if err != nil {
		e.t.Fatal(err)
	}
	return name
}

func (e *testStorageEnv) names() []string {
	e.t.Helper()
	l, err := e.pve.Storages(e.t.Context())
	if err != nil {
		e.t.Fatal(err)
	}
	var out []string
	for _, s := range l {
		out = append(out, s.Storage)
	}
	slices.Sort(out)
	return out
}

func (e *testStorageEnv) has(name string) bool { return slices.Contains(e.names(), name) }

func (e *testStorageEnv) grants() int {
	e.t.Helper()
	acls, err := e.pbs.ACLs(e.t.Context())
	if err != nil {
		e.t.Fatal(err)
	}
	n := 0
	for _, a := range acls {
		if a.UGID == testToken {
			n++
		}
	}
	return n
}

func (e *testStorageEnv) keptEvent() bool {
	_, out := e.cl.do("GET", "/api/events?severity=&before=0", nil, false)
	return slices.ContainsFunc(out["events"].([]any), func(ev any) bool {
		return strings.Contains(ev.(map[string]any)["title"].(string), "pk95-offsite bleibt eingetragen")
	})
}

// A whole run: the storage is there while the test restores and gone afterwards, with its
// token and rights; the storages from before stay.
func TestRestoreTestRemovesItsStorage(t *testing.T) {
	old := fake.RestoreDuration
	fake.RestoreDuration = time.Second
	t.Cleanup(func() { fake.RestoreDuration = old })
	e := newTestStorageEnv(t)
	before := e.names()
	plan := core.RestoreTestPlan{ID: "p1", Name: "Extern", Cluster: "cluster", Node: "pve1", Storage: "local-lvm",
		PBS: "buero", Store: "offsite", Select: "include", VMIDs: "100", BootWait: 6, Limit: 5, IDBase: 990000, MaxCores: 2, MaxMem: 4096}
	if err := e.c.St.Put(core.KindRTPlan, plan.ID, plan); err != nil {
		t.Fatal(err)
	}
	if _, err := e.c.StartRestoreTest(plan.ID, "test"); err != nil {
		t.Fatal(err)
	}
	seen := false
	for end := time.Now().Add(90 * time.Second); e.c.ActiveRestoreTest() != nil; time.Sleep(100 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("run did not finish")
		}
		if e.has("pk95-offsite") {
			seen = true
			e.c.RemoveTestStorages(t.Context(), false) // the monitor must leave a running test alone
		}
	}
	run := e.c.RestoreTestRuns()[0]
	if run.Status != "ok" || len(run.Results) != 1 || !seen {
		t.Fatalf("run %s (storage seen: %v): %+v", run.Status, seen, run.Results)
	}
	if got := e.names(); !slices.Equal(got, before) {
		t.Errorf("storages after the run: %v, before: %v", got, before)
	}
	if n := e.grants(); n != 0 {
		t.Errorf("%d rights of the token are left", n)
	}
	if err := e.pbs.Do(t.Context(), "DELETE", "/access/users/pk95-pve@pbs/token/pves-cluster-pk95-offsite", nil, nil); err == nil {
		t.Error("the token is left")
	}
	if l := e.c.TestStorages(); len(l) != 0 {
		t.Errorf("still listed: %+v", l)
	}
	if snaps, err := e.pbs.Snapshots(t.Context(), "offsite", ""); err != nil || len(snaps) == 0 {
		t.Errorf("backups: %d %v", len(snaps), err)
	}
}

// What was there before the test, or got another use since, stays.
func TestTestStorageStays(t *testing.T) {
	test := core.RestoreTestContext(context.Background())
	for name, use := range map[string]func(e *testStorageEnv){
		"backup job": func(e *testStorageEnv) {
			e.ensure(test)
			fake.Current.PVE.AddJob(prox.BackupJob{ID: "backup-neu", Storage: "pk95-offsite", Schedule: "21:00"})
		},
		"host backup": func(e *testStorageEnv) {
			e.ensure(test)
			if errs, err := e.c.SetHostBackup(e.t.Context(), "cluster", core.HostBackupConf{Storage: "pk95-offsite", Time: "02:30", Keep: 7}); err != nil || errs != nil {
				e.t.Fatal(errs, err)
			}
		},
		"restore": func(e *testStorageEnv) {
			e.ensure(test)
			e.ensure(context.Background())
		},
	} {
		t.Run(name, func(t *testing.T) {
			e := newTestStorageEnv(t)
			use(e)
			e.c.RemoveTestStorages(t.Context(), true)
			if !e.has("pk95-offsite") || e.grants() == 0 || len(e.c.TestStorages()) != 0 || !e.keptEvent() {
				t.Fatalf("storages %v, %d rights, listed %+v, event %v", e.names(), e.grants(), e.c.TestStorages(), e.keptEvent())
			}
		})
	}
	t.Run("there before", func(t *testing.T) {
		e := newTestStorageEnv(t)
		e.ensure(context.Background())
		e.ensure(test)
		e.c.RemoveTestStorages(t.Context(), true)
		if !e.has("pk95-offsite") || e.grants() == 0 {
			t.Fatal("a storage from before the test was removed")
		}
	})
	t.Run("added by hand under the same name", func(t *testing.T) {
		e := newTestStorageEnv(t)
		e.ensure(test)
		if err := e.pve.DeleteStorage(t.Context(), "pk95-offsite"); err != nil {
			t.Fatal(err)
		}
		if code, out := e.cl.do("POST", "/api/pve/cluster/storages", map[string]string{"pbs": "buero", "store": "offsite", "name": "pk95-offsite"}, true); code != 200 {
			t.Fatalf("add: %d %v", code, out)
		}
		e.c.RemoveTestStorages(t.Context(), true)
		if !e.has("pk95-offsite") || e.grants() == 0 {
			t.Fatal("the new storage was removed")
		}
	})
}

// While a restore runs in Proxmox VE the storage may be in use: it goes later.
func TestTestStorageWaitsForRestore(t *testing.T) {
	old := fake.RestoreDuration
	fake.RestoreDuration = 2 * time.Second
	t.Cleanup(func() { fake.RestoreDuration = old })
	e := newTestStorageEnv(t)
	name := e.ensure(core.RestoreTestContext(t.Context()))
	upid, err := e.pve.Restore(t.Context(), "pve1", "qemu", 960, name+":backup/vm/100/2026-01-01T00:00:00Z", "local-lvm", prox.RestoreOptions{})
	if err != nil {
		t.Fatal(err)
	}
	e.c.RemoveTestStorages(t.Context(), true)
	if !e.has(name) || len(e.c.TestStorages()) != 1 {
		t.Fatal("removed while a restore was running")
	}
	if _, err := e.pve.WaitTask(t.Context(), upid, time.Minute); err != nil {
		t.Fatal(err)
	}
	e.c.RemoveTestStorages(t.Context(), false)
	if e.has(name) || e.grants() != 0 || len(e.c.TestStorages()) != 0 {
		t.Fatalf("left: %v, %d rights, %+v", e.names(), e.grants(), e.c.TestStorages())
	}
}

// Removing a storage in the appliance also takes back its login on the Backup Server: the
// token and its rights must not outlive the storage.
func TestRemovingStorageRevokesToken(t *testing.T) {
	e := newTestStorageEnv(t)
	if code, out := e.cl.do("POST", "/api/pve/cluster/storages", map[string]string{"pbs": "buero", "store": "offsite", "name": "pk95-offsite"}, true); code != 200 {
		t.Fatalf("add: %d %v", code, out)
	}
	if e.grants() == 0 {
		t.Fatal("no rights after adding")
	}
	if code, out := e.cl.do("DELETE", "/api/pve/cluster/storages/pk95-offsite", nil, true); code != 200 {
		t.Fatalf("remove: %d %v", code, out)
	}
	if e.has("pk95-offsite") {
		t.Fatal("storage still there")
	}
	if n := e.grants(); n != 0 {
		t.Errorf("%d rights of the token are left", n)
	}
	if err := e.pbs.Do(t.Context(), "DELETE", "/access/users/pk95-pve@pbs/token/pves-cluster-pk95-offsite", nil, nil); err == nil {
		t.Error("the token is left")
	}
}
