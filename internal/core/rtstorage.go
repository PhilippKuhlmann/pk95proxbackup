package core

import (
	"context"
	"log"
	"slices"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/enckey"
	"pk95proxbackup/internal/prox"
)

// A restore test needs a storage in Proxmox VE that reads the datastore. When there is none the
// appliance adds one – with a token of the Backup Server and possibly an encryption key. A
// storage added for a test is written down here and removed after the run, together with its
// token. Storages that existed before are never on this list, and one that got another use
// meanwhile is taken off it and stays. The datastore and its backups are never touched.

const rtStoragesSetting = "restoretest-storages"

// TestStorage is a Proxmox VE storage that was added for a restore test.
type TestStorage struct {
	Cluster string `json:"cluster"` // ID
	PBS     string `json:"pbs"`     // ID
	Storage string `json:"storage"`
	Store   string `json:"store"`
	NS      string `json:"ns,omitempty"`  // namespace
	Token   string `json:"token"`         // its login on the Backup Server: user@realm!name
	Key     string `json:"key,omitempty"` // fingerprint of its encryption key
	Retry   int64  `json:"retry,omitempty"`
	Warned  bool   `json:"warned,omitempty"`
}

type rtStorageRuntime struct {
	mu   sync.Mutex // held while storages are looked up, added or removed
	list sync.Mutex // guards the setting
}

type forRestoreTest struct{}

// RestoreTestContext marks work of a restore test: a storage added with it is removed after
// the run.
func RestoreTestContext(ctx context.Context) context.Context {
	return context.WithValue(ctx, forRestoreTest{}, true)
}

// ForRestoreTest tells whether a storage is asked for by a restore test (see EnsureStorage).
func ForRestoreTest(ctx context.Context) bool { return ctx.Value(forRestoreTest{}) != nil }

// LockStorages keeps the removal of test storages away while a storage is looked up or added;
// the result unlocks.
func (c *Core) LockStorages() func() {
	c.rtStorage.mu.Lock()
	return c.rtStorage.mu.Unlock
}

// TestStorages lists the storages that are there only for a restore test.
func (c *Core) TestStorages() []TestStorage {
	var l []TestStorage
	_ = c.St.GetSetting(rtStoragesSetting, &l)
	return l
}

func (c *Core) editTestStorages(fn func([]TestStorage) []TestStorage) error {
	c.rtStorage.list.Lock()
	defer c.rtStorage.list.Unlock()
	return c.St.SetSetting(rtStoragesSetting, fn(c.TestStorages()))
}

// AddTestStorage writes down a storage that was just added for a restore test.
func (c *Core) AddTestStorage(t TestStorage) {
	if err := c.editTestStorages(func(l []TestStorage) []TestStorage { return append(l, t) }); err != nil {
		log.Printf("restore test storage %s: %v", t.Storage, err)
	}
}

// ForgetTestStorage takes a storage off the list: it is not removed any more. It reports
// whether the storage was on it.
func (c *Core) ForgetTestStorage(cluster, storage string) bool {
	if !c.isTestStorage(cluster, storage) {
		return false
	}
	_ = c.editTestStorages(func(l []TestStorage) []TestStorage {
		return slices.DeleteFunc(l, func(t TestStorage) bool { return t.Cluster == cluster && t.Storage == storage })
	})
	return true
}

func (c *Core) isTestStorage(cluster, storage string) bool {
	return slices.ContainsFunc(c.TestStorages(), func(t TestStorage) bool { return t.Cluster == cluster && t.Storage == storage })
}

// KeepTestStorage is ForgetTestStorage for a storage that got another use, with an event.
func (c *Core) KeepTestStorage(cl PVECluster, storage, why string) {
	if c.ForgetTestStorage(cl.ID, storage) {
		c.Event("info", cl.Name, "Speicher "+storage+" bleibt eingetragen",
			"Er kam für einen Restore-Test dazu und wäre danach wieder entfernt worden. "+why)
	}
}

// scheduleTestStorages removes what a run could not (a restore was running, the appliance
// was restarted).
func (c *Core) scheduleTestStorages(ctx context.Context) {
	if len(c.TestStorages()) > 0 {
		c.RemoveTestStorages(ctx, false)
	}
}

// RemoveTestStorages removes the storages added for restore tests. ofRun: called by the run
// itself at its end; otherwise nothing happens while a test runs.
func (c *Core) RemoveTestStorages(ctx context.Context, ofRun bool) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Minute)
	defer cancel()
	defer c.LockStorages()()
	if !ofRun && c.ActiveRestoreTest() != nil {
		return
	}
	clusters, err := c.Clusters()
	if err != nil {
		return
	}
	for _, t := range c.TestStorages() {
		if !ofRun && time.Now().Unix() < t.Retry {
			continue
		}
		i := slices.IndexFunc(clusters, func(cl PVECluster) bool { return cl.ID == t.Cluster })
		var cl PVECluster
		var keep string
		var busy bool
		if i < 0 {
			// The connection was removed: the storage in Proxmox VE is out of reach, but its
			// token on the Backup Server must go all the same.
			cl = PVECluster{ID: t.Cluster, Name: t.Cluster}
			err = c.removeTestToken(ctx, t)
		} else {
			cl = clusters[i]
			keep, busy, err = c.removeTestStorage(ctx, cl, t)
		}
		switch {
		case err != nil:
			log.Printf("restore test storage %s: %v", t.Storage, err)
			if !t.Warned {
				c.Event("warning", cl.Name, "Speicher "+t.Storage+" nach dem Restore-Test nicht entfernt",
					err.Error()+" – die Appliance versucht es weiter.")
			}
			_ = c.editTestStorages(func(l []TestStorage) []TestStorage {
				for i := range l {
					if l[i].Cluster == t.Cluster && l[i].Storage == t.Storage {
						l[i].Warned, l[i].Retry = true, time.Now().Add(15*time.Minute).Unix()
					}
				}
				return l
			})
		case keep != "":
			c.KeepTestStorage(cl, t.Storage, keep)
		case !busy:
			c.ForgetTestStorage(t.Cluster, t.Storage)
		}
	}
}

// removeTestStorage removes one storage and its token. keep says why it has to stay for good,
// busy that it may be in use right now.
func (c *Core) removeTestStorage(ctx context.Context, cl PVECluster, t TestStorage) (keep string, busy bool, err error) {
	pve := c.PVEClient(cl)
	storages, err := pve.Storages(ctx)
	if err != nil {
		return "", false, err
	}
	if i := slices.IndexFunc(storages, func(s prox.Storage) bool { return s.Storage == t.Storage }); i >= 0 {
		s := storages[i]
		if s.Type != "pbs" || s.Username != t.Token || s.Datastore != t.Store || s.Namespace != t.NS || enckey.ID(s.EncryptionKey) != enckey.ID(t.Key) {
			return "Seine Einstellungen wurden inzwischen geändert.", false, nil
		}
		if keep, err = c.storageUse(ctx, pve, cl, t.Storage); keep != "" || err != nil {
			return keep, false, err
		}
		// A task does not say which storage it reads: wait for all of them.
		tasks, err := pve.Tasks(ctx)
		if err != nil {
			return "", false, err
		}
		for _, k := range tasks {
			if k.EndTime == 0 && slices.Contains([]string{"qmrestore", "vzrestore", "vzdump"}, k.Type) {
				return "", true, nil
			}
		}
		if err := pve.DeleteStorage(ctx, t.Storage); err != nil {
			return "", false, err
		}
	}
	return "", false, c.removeTestToken(ctx, t)
}

// removeTestToken deletes the token of a test storage with its rights (when its Backup Server
// is still connected) and the record of what it was granted.
func (c *Core) removeTestToken(ctx context.Context, t TestStorage) error {
	servers, err := c.Servers()
	if err != nil {
		return err
	}
	for _, srv := range servers {
		if srv.ID == t.PBS {
			if err := removeToken(ctx, c.PBSClient(srv), t.Token); err != nil {
				return err
			}
		}
	}
	c.forgetStorageGrants(func(g StorageGrant) bool { return g.Server == t.PBS && g.Token == t.Token })
	return nil
}

// storageUse names what else uses a storage ("": nothing).
func (c *Core) storageUse(ctx context.Context, pve *prox.PVE, cl PVECluster, storage string) (string, error) {
	if c.hostConfs()[cl.ID].Storage == storage {
		return "Die Host-Sicherung nutzt ihn.", nil
	}
	rots, err := c.Rotations()
	if err != nil {
		return "", err
	}
	for _, r := range rots {
		if r.Cluster == cl.ID && r.owns(storage) {
			return "Der Wechselplatten-Satz „" + r.Name + "“ nutzt ihn.", nil
		}
	}
	jobs, err := pve.BackupJobs(ctx)
	if err != nil {
		return "", err
	}
	if slices.ContainsFunc(jobs, func(j prox.BackupJob) bool { return j.Storage == storage }) {
		return "Ein Sicherungsjob nutzt ihn.", nil
	}
	return "", nil
}

// removeToken deletes a token the appliance made for a storage, with its rights.
func removeToken(ctx context.Context, pbs *prox.PBS, token string) error {
	acls, err := pbs.ACLs(ctx)
	if err != nil {
		return err
	}
	for _, a := range acls {
		if a.UGID == token {
			if err := pbs.RemoveACL(ctx, a.Path, a.Role, token); err != nil {
				return err
			}
		}
	}
	return pbs.DeleteToken(ctx, token)
}

// RevokeStorageToken deletes the per-storage PBS token the appliance made for a PVE storage
// (pk95-pve@pbs!pves-…), with its rights, after the storage was removed. Tokens of other
// logins and the shared per-datastore tokens of older versions are left alone.
func (c *Core) RevokeStorageToken(ctx context.Context, st prox.Storage) error {
	if st.Type != "pbs" || !strings.HasPrefix(st.Username, ApplianceStorageUser+"!pves-") {
		return nil
	}
	srv, ok := c.MatchServer(st)
	if !ok {
		return nil
	}
	if err := removeToken(ctx, c.PBSClient(srv), st.Username); err != nil {
		return err
	}
	c.forgetStorageGrants(func(g StorageGrant) bool { return g.Server == srv.ID && g.Token == st.Username })
	return nil
}

// RevokeToken deletes a token the appliance made for a storage, with its rights and its
// record (when adding the storage failed half-way).
func (c *Core) RevokeToken(ctx context.Context, srv PBSServer, token string) error {
	if err := removeToken(ctx, c.PBSClient(srv), token); err != nil {
		return err
	}
	c.forgetStorageGrants(func(g StorageGrant) bool { return g.Server == srv.ID && g.Token == token })
	return nil
}
