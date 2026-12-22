package core_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/prox"
)

// pbsStorageOf returns the definition of a storage of the simulated cluster.
func pbsStorageOf(t *testing.T, name string) prox.Storage {
	t.Helper()
	for _, st := range fake.Current.PVE.StorageList() {
		if st.Storage == name {
			return st
		}
	}
	t.Fatalf("no storage %s", name)
	return prox.Storage{}
}

// Read rights follow what the appliance recorded for a storage token, not the namespace the
// cluster's storage definition names now.
func TestReadRightFromRecord(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	srv, _ := c.Server("local")
	const tok = "pk95-pve@pbs!pves-cluster-eigen"
	if err := c.RecordStorageGrant(core.StorageGrant{Server: "local", Store: "nas-backup", NS: "kunde-a", Token: tok, Cluster: "cluster", Storage: "eigen"}); err != nil {
		t.Fatal(err)
	}
	if match, err := c.GrantRecordedRead(ctx, srv, "nas-backup", "kunde-a", tok); err != nil || !match {
		t.Fatalf("recorded namespace: %v %v", match, err)
	}
	if !slices.Contains(fake.ACLRoles("/datastore/nas-backup/kunde-a", tok), "DatastoreReader") {
		t.Fatal("no read right on the recorded namespace")
	}
	// root of the cluster drops the namespace from the storage definition
	tpl := pbsStorageOf(t, "pbs-appliance")
	tpl.Storage, tpl.Datastore, tpl.Namespace, tpl.Username = "eigen", "nas-backup", "", tok
	fake.Current.PVE.AddStorage(tpl)
	if match, err := c.GrantRecordedRead(ctx, srv, "nas-backup", "", tok); err != nil || match {
		t.Fatalf("changed namespace: %v %v", match, err)
	}
	if _, err := c.SetStorageGuard(ctx, "cluster", "eigen", true, "test"); err != nil {
		t.Fatal(err)
	}
	if slices.Contains(fake.ACLRoles("/datastore/nas-backup", tok), "DatastoreReader") {
		t.Fatal("read right on the root namespace granted from the storage definition")
	}
	// other logins get nothing
	if match, err := c.GrantRecordedRead(ctx, srv, "nas-backup", "", "backup@pbs!pve"); err != nil || !match {
		t.Fatalf("foreign login: %v %v", match, err)
	}
	if len(fake.ACLRoles("/datastore/nas-backup", "backup@pbs!pve")) != 0 {
		t.Fatal("foreign login granted")
	}
	// nobody reads the namespace of the configuration backup
	if err := c.GrantStorageRead(ctx, srv, "nas-backup", core.SelfBackupNS, tok); err == nil {
		t.Fatal("read right on the namespace of the configuration backup")
	}
}

// A removed datastore takes its Proxmox VE storages, the appliance's rights and storage tokens
// with it; rights left on a name are cleared before it is used again.
func TestRetireDatastore(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	srv, _ := c.Server("local")
	pbs := c.PBSClient(srv)
	tok, _, err := pbs.NewToken(ctx, core.ApplianceStorageUser, "pves-cluster-pbs-appliance", "")
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{tok, core.ApplianceStorageUser, "pk95-sync@pbs!to-buero"} {
		if err := pbs.SetACL(ctx, "/datastore/backup", "DatastoreReader", id); err != nil {
			t.Fatal(err)
		}
	}
	if err := pbs.SetACL(ctx, "/datastore/backup", "DatastoreAudit", "auditor@pbs"); err != nil {
		t.Fatal(err)
	}
	removed, err := c.RetireDatastore(ctx, srv, "backup")
	if err != nil || !slices.Contains(removed, "pbs-appliance") {
		t.Fatalf("removed %v: %v", removed, err)
	}
	if slices.ContainsFunc(fake.Current.PVE.StorageList(), func(s prox.Storage) bool { return s.Storage == "pbs-appliance" }) {
		t.Fatal("storage still in Proxmox VE")
	}
	for _, id := range []string{tok, core.ApplianceStorageUser, "pk95-sync@pbs!to-buero"} {
		if r := fake.ACLRoles("/datastore/backup", id); len(r) != 0 {
			t.Fatalf("%s keeps %v", id, r)
		}
	}
	if len(fake.ACLRoles("/datastore/backup", "auditor@pbs")) == 0 {
		t.Fatal("a right made by hand for someone else was removed")
	}
	if err := pbs.Do(ctx, "DELETE", "/access/users/pk95-pve@pbs/token/pves-cluster-pbs-appliance", nil, nil); err == nil {
		t.Fatal("storage token left")
	}
	// leftovers on a name that does not exist go; an existing datastore keeps its rights
	_ = pbs.SetACL(ctx, "/datastore/weg", "DatastorePowerUser", "pk95-pve@pbs!pves-cluster-alt")
	_ = pbs.SetACL(ctx, "/datastore/nas-backup", "DatastoreReader", "pk95-pve@pbs!pves-cluster-da")
	if err := c.ClearStaleGrants(ctx, srv, "weg"); err != nil {
		t.Fatal(err)
	}
	if err := c.ClearStaleGrants(ctx, srv, "nas-backup"); err != nil {
		t.Fatal(err)
	}
	if len(fake.ACLRoles("/datastore/weg", "pk95-pve@pbs!pves-cluster-alt")) != 0 {
		t.Fatal("stale right kept")
	}
	if len(fake.ACLRoles("/datastore/nas-backup", "pk95-pve@pbs!pves-cluster-da")) == 0 {
		t.Fatal("right on an existing datastore removed")
	}
}

// A restore-test storage of a cluster connection that was removed still loses its token.
func TestTestStorageTokenWithoutCluster(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	srv, _ := c.Server("local")
	pbs := c.PBSClient(srv)
	tok, _, err := pbs.NewToken(ctx, core.ApplianceStorageUser, "pves-weg-pk95-backup", "")
	if err != nil {
		t.Fatal(err)
	}
	_ = pbs.SetACL(ctx, "/datastore/backup", "DatastorePowerUser", tok)
	c.AddTestStorage(core.TestStorage{Cluster: "weg", PBS: "local", Storage: "pk95-backup", Store: "backup", Token: tok})
	c.RemoveTestStorages(ctx, false)
	if len(fake.ACLRoles("/datastore/backup", tok)) != 0 {
		t.Fatal("rights of the token left")
	}
	if err := pbs.Do(ctx, "DELETE", "/access/users/pk95-pve@pbs/token/pves-weg-pk95-backup", nil, nil); err == nil {
		t.Fatal("token left")
	}
	if len(c.TestStorages()) != 0 {
		t.Fatalf("still listed: %+v", c.TestStorages())
	}
}

// Removing a copy target takes back the read token the sources hold for it.
func TestRevokeSyncTo(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	srv, _ := c.Server("buero")
	if _, err := c.RemoteFor(ctx, c.PBSClient(srv), srv, "local", "backup", ""); err != nil {
		t.Fatal(err)
	}
	if len(fake.ACLRoles("/datastore/backup", "pk95-sync@pbs!to-buero")) == 0 {
		t.Fatal("not granted")
	}
	if err := c.RevokeSyncTo(ctx, "buero"); err != nil {
		t.Fatal(err)
	}
	if r := fake.ACLRoles("/datastore/backup", "pk95-sync@pbs!to-buero"); len(r) != 0 {
		t.Fatalf("sync token keeps %v", r)
	}
	local, _ := c.Server("local")
	if err := c.PBSClient(local).Do(ctx, "DELETE", "/access/users/pk95-sync@pbs/token/to-buero", nil, nil); err == nil {
		t.Fatal("sync token left")
	}
}

// The automatic protection keeps a month-end backup that an open report of an unusual backup
// relies on, until the report is checked.
func TestAutoProtectKeepsAnomalyBackup(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	now := time.Now()
	monthEnd := time.Date(now.Year(), now.Month(), 0, 21, 0, 0, 0, now.Location())
	fake.Current.Local.AddSnapshotNS("backup", "pve-x", "vm", "141", monthEnd.Unix(), 1<<30)
	setProtect := func(months int) {
		if err := c.St.SetSetting("protect", core.ProtectSettings{Months: months}); err != nil {
			t.Fatal(err)
		}
	}
	protected := func() bool {
		snaps, _ := c.PBSClient(mustServer(t, c, "local")).Snapshots(ctx, "backup", "pve-x")
		for _, s := range snaps {
			if s.Time == monthEnd.Unix() {
				return s.Protected
			}
		}
		t.Fatal("snapshot gone")
		return false
	}
	setProtect(3)
	_ = c.RunAutoProtect(ctx)
	if !protected() {
		t.Fatal("month end not protected")
	}
	a := core.BackupAnomaly{ID: "a1", ServerID: "local", Store: "backup", NS: "pve-x", Type: "vm", GuestID: "141", Time: now.Unix(), Kind: "burst", Kept: monthEnd.Unix()}
	if err := c.St.SetSetting("anomalies", map[string]any{"version": 2, "list": []core.BackupAnomaly{a}}); err != nil {
		t.Fatal(err)
	}
	setProtect(0)
	_ = c.RunAutoProtect(ctx)
	if !protected() {
		t.Fatal("protection lifted while an open report relies on it")
	}
	a.AckAt = now.Unix()
	_ = c.St.SetSetting("anomalies", map[string]any{"version": 2, "list": []core.BackupAnomaly{a}})
	_ = c.RunAutoProtect(ctx)
	if protected() {
		t.Fatal("protection kept after the report was checked")
	}
}

func mustServer(t *testing.T, c *core.Core, id string) core.PBSServer {
	t.Helper()
	srv, err := c.Server(id)
	if err != nil {
		t.Fatal(err)
	}
	return srv
}

// A retention removes old backups and keeps the newest: no alarm however many go. A guest that
// vanished from one namespace is reported although another namespace has the same ID.
func TestDeletionAlarmRetentionAndNamespaces(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pbs := c.PBSClient(mustServer(t, c, "local"))
	base := time.Now().Add(-48 * time.Hour).Unix()
	for _, ns := range []string{"pve-a", "pve-b"} {
		for i := int64(0); i < 3; i++ {
			fake.Current.Local.AddSnapshotNS("backup", ns, "vm", "301", base+i*3600, 1<<30)
		}
	}
	c.WatchDeletions(ctx)
	// like a prune job: all but the newest of every group
	snaps, err := pbs.AllSnapshots(ctx, "backup")
	if err != nil {
		t.Fatal(err)
	}
	newest := map[string]int64{}
	for _, s := range snaps {
		k := s.NS + "|" + s.Type + "/" + s.ID
		newest[k] = max(newest[k], s.Time)
	}
	n := 0
	for _, s := range snaps {
		if s.Time != newest[s.NS+"|"+s.Type+"/"+s.ID] && !s.Protected {
			if err := pbs.DeleteSnapshot(ctx, "backup", s.NS, s.Type, s.ID, s.Time); err != nil {
				t.Fatal(err)
			}
			n++
		}
	}
	if n < 5 {
		t.Fatalf("only %d pruned", n)
	}
	c.WatchDeletions(ctx)
	if alarms(t, c) != 0 {
		t.Fatal("alarm for a retention")
	}
	if err := pbs.DeleteGroup(ctx, "backup", "pve-a", "vm", "301"); err != nil {
		t.Fatal(err)
	}
	c.WatchDeletions(ctx)
	if alarms(t, c) != 1 {
		t.Fatal("no alarm when a guest vanished from one namespace")
	}
}
