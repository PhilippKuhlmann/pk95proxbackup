package core

import (
	"context"
	"errors"
	"fmt"
	"log"
	"maps"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
)

// Protection against deleting backups (by mistake or by ransomware that took over Proxmox VE):
//   - Proxmox VE logs in to the Backup Server with a token that may back up and read, but not
//     delete or prune (role DatastoreBackup instead of DatastorePowerUser). Retention is then the
//     job of the Backup Server (prune job of the datastore).
//   - The last backup of each month and year is protected for a while (PBS "protected" flag:
//     neither prune nor delete removes it).
//   - When many backups of a datastore disappear at once, the appliance raises an alarm.

// ProtectSettings are the settings of the protection.
type ProtectSettings struct {
	Months      int  `json:"months"`       // protect the last backup of each of the last N complete months
	Years       int  `json:"years"`        // … of each of the last N complete years
	NewStorages bool `json:"new_storages"` // new PVE storages get a token without delete right
}

// ProtectSettings returns the stored settings.
func (c *Core) ProtectSettings() ProtectSettings {
	var s ProtectSettings
	_ = c.St.GetSetting("protect", &s)
	return s
}

// SetProtectSettings stores the settings and applies the automatic protection at once.
func (c *Core) SetProtectSettings(s ProtectSettings) error {
	if s.Months < 0 || s.Months > 120 || s.Years < 0 || s.Years > 30 {
		return errors.New("Monate 0–120, Jahre 0–30.")
	}
	if err := c.St.SetSetting("protect", s); err != nil {
		return err
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
		defer cancel()
		_ = c.RunAutoProtect(ctx)
	}()
	return nil
}

// MatchServer finds the Backup Server a PVE storage points to: by address first, then by
// certificate fingerprint (servers may share one certificate, e.g. a wildcard certificate).
func (c *Core) MatchServer(st prox.Storage) (PBSServer, bool) {
	servers, _ := c.Servers()
	for _, srv := range servers {
		if st.Server != "" && (st.Server == srv.Host || st.Server == srv.PublicHost) && !srv.Local {
			return srv, true
		}
		if srv.Local && st.Server == srv.PublicHost && st.Server != "" {
			return srv, true
		}
	}
	for _, srv := range servers {
		if prox.NormalizeFingerprint(st.Fingerprint) != "" && prox.NormalizeFingerprint(st.Fingerprint) == prox.NormalizeFingerprint(srv.Fingerprint) {
			return srv, true
		}
	}
	return PBSServer{}, false
}

// ---------- delete right of Proxmox VE ----------

// deleteRoles may delete or prune backups.
var deleteRoles = []string{"Admin", "DatastoreAdmin", "DatastorePowerUser"}

// StorageGuard is the delete right of one PBS storage of a cluster.
type StorageGuard struct {
	Cluster     string   `json:"cluster"`
	ClusterName string   `json:"cluster_name"`
	Storage     string   `json:"storage"`
	Server      string   `json:"server,omitempty"`
	ServerName  string   `json:"server_name,omitempty"`
	Datastore   string   `json:"datastore"`
	Namespace   string   `json:"namespace,omitempty"`
	AuthID      string   `json:"auth_id"`
	State       string   `json:"state"`             // protected, open, user, unknown
	Problem     string   `json:"problem,omitempty"` // why it cannot be switched here
	Retention   []string `json:"retention"`         // retention Proxmox VE applies itself
}

// canDelete reports whether authID may delete in store, and the ACL path that grants it.
func canDelete(acls []prox.ACL, authID, store string) (bool, string) {
	for _, a := range acls {
		if a.UGID != authID || !slices.Contains(deleteRoles, a.Role) {
			continue
		}
		if a.Path == "/datastore/"+store {
			return true, a.Path
		}
		if a.Propagate && (a.Path == "/" || a.Path == "/datastore") {
			return true, a.Path
		}
	}
	return false, ""
}

func keepsAll(prune string) bool {
	return prune == "" || strings.Contains(prune, "keep-all=1")
}

// guardOf judges one storage with the ACLs of its server.
func guardOf(g *StorageGuard, acls []prox.ACL) {
	user, _, isToken := strings.Cut(g.AuthID, "!")
	if !isToken {
		g.State, g.Problem = "user", "Proxmox VE meldet sich mit dem Benutzer "+g.AuthID+" an, nicht mit einem Token – dessen Rechte lassen sich hier nicht begrenzen. Speicher austragen und über die Appliance neu eintragen."
		return
	}
	tokDel, tokPath := canDelete(acls, g.AuthID, g.Datastore)
	userDel := user == "root@pam"
	if !userDel {
		userDel, _ = canDelete(acls, user, g.Datastore)
	}
	g.State, g.Problem = "protected", ""
	if tokDel && userDel {
		g.State = "open"
		if tokPath != "/datastore/"+g.Datastore {
			g.Problem = "Das Löschrecht kommt von einem Eintrag für „" + tokPath + "“ auf dem Backup-Server. Den bitte dort unter Konfiguration → Berechtigungen entfernen."
		}
	}
}

// StorageGuards lists the PBS storages of all clusters with their delete right.
func (c *Core) StorageGuards(ctx context.Context) ([]StorageGuard, []string) {
	clusters, _ := c.Clusters()
	out := []StorageGuard{}
	var errs []string
	acls := map[string][]prox.ACL{}
	aclErr := map[string]error{}
	for _, cl := range clusters {
		pve := c.PVEClient(cl)
		cctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		storages, err := pve.Storages(cctx)
		jobs, _ := pve.BackupJobs(cctx)
		cancel()
		if err != nil {
			errs = append(errs, cl.Name+": "+err.Error())
			continue
		}
		for _, st := range storages {
			if st.Type != "pbs" {
				continue
			}
			g := StorageGuard{Cluster: cl.ID, ClusterName: cl.Name, Storage: st.Storage, Datastore: st.Datastore, Namespace: st.Namespace, AuthID: st.Username, Retention: []string{}}
			if !keepsAll(string(st.PruneBackups)) {
				g.Retention = append(g.Retention, "Speicher "+st.Storage+": "+string(st.PruneBackups))
			}
			for _, j := range jobs {
				if j.Storage == st.Storage && j.IsEnabled() && !keepsAll(string(j.PruneBackups)) {
					name := j.Comment
					if name == "" {
						name = j.ID
					}
					g.Retention = append(g.Retention, "Job „"+name+"“: "+string(j.PruneBackups))
				}
			}
			srv, ok := c.MatchServer(st)
			if !ok {
				g.State, g.Problem = "unknown", "Der Backup-Server dieses Speichers ist nicht unter „Backup-Server“ eingetragen."
				out = append(out, g)
				continue
			}
			g.Server, g.ServerName = srv.ID, srv.Name
			if _, done := acls[srv.ID]; !done && aclErr[srv.ID] == nil {
				sctx, cancel := context.WithTimeout(ctx, 20*time.Second)
				list, err := c.PBSClient(srv).ACLs(sctx)
				cancel()
				if err != nil {
					aclErr[srv.ID] = err
					errs = append(errs, srv.Name+": "+err.Error())
				} else {
					acls[srv.ID] = list
				}
			}
			if aclErr[srv.ID] != nil {
				g.State, g.Problem = "unknown", "Rechte auf "+srv.Name+" nicht lesbar."
			} else {
				guardOf(&g, acls[srv.ID])
			}
			out = append(out, g)
		}
	}
	return out, errs
}

// SetStorageGuard takes the delete right of a storage away (on) or gives it back.
func (c *Core) SetStorageGuard(ctx context.Context, clusterID, storage string, on bool, by string) (StorageGuard, error) {
	guards, _ := c.StorageGuards(ctx)
	var g StorageGuard
	for _, x := range guards {
		if x.Cluster == clusterID && x.Storage == storage {
			g = x
		}
	}
	if g.Storage == "" {
		return g, errors.New("Speicher nicht gefunden.")
	}
	if g.State == "user" || g.State == "unknown" {
		return g, errors.New(g.Problem)
	}
	pbs, srv, err := c.PBS(g.Server)
	if err != nil {
		return g, err
	}
	path := "/datastore/" + g.Datastore
	if on {
		acls, err := pbs.ACLs(ctx)
		if err != nil {
			return g, err
		}
		// first the new rights, then the old ones away: backups keep running throughout
		if err := pbs.SetACL(ctx, path, "DatastoreBackup", g.AuthID); err != nil {
			return g, fmt.Errorf("Rechte setzen: %w", err)
		}
		// the read right only where the appliance granted it, not where storage.cfg says now
		if _, err := c.GrantRecordedRead(ctx, srv, g.Datastore, g.Namespace, g.AuthID); err != nil {
			return g, err
		}
		for _, a := range acls {
			if a.UGID == g.AuthID && a.Path == path && slices.Contains(deleteRoles, a.Role) {
				if err := pbs.RemoveACL(ctx, path, a.Role, g.AuthID); err != nil {
					return g, fmt.Errorf("Recht %s entfernen: %w", a.Role, err)
				}
			}
		}
	} else {
		ids := []string{g.AuthID}
		if user, _, _ := strings.Cut(g.AuthID, "!"); user != "root@pam" {
			ids = append(ids, user)
		}
		for _, id := range ids {
			if err := pbs.SetACL(ctx, path, "DatastorePowerUser", id); err != nil {
				return g, fmt.Errorf("Rechte setzen: %w", err)
			}
		}
	}
	acls, err := pbs.ACLs(ctx)
	if err != nil {
		return g, err
	}
	guardOf(&g, acls)
	if on && g.State != "protected" {
		return g, errors.New(g.Problem)
	}
	if on {
		c.Event("info", g.ClusterName, "Löschschutz für "+g.Storage+" eingeschaltet",
			"Proxmox VE darf auf "+srv.Name+" / "+g.Datastore+" nur noch sichern und lesen, aber nichts löschen (von "+by+"). Aufräumen übernimmt der Backup-Server.")
	} else {
		c.Event("warning", g.ClusterName, "Löschschutz für "+g.Storage+" ausgeschaltet",
			"Proxmox VE darf auf "+srv.Name+" / "+g.Datastore+" wieder Sicherungen löschen (von "+by+").")
	}
	return g, nil
}

// ---------- read right of Proxmox VE ----------

// ApplianceStorageUser is the PBS user whose tokens the appliance creates for PVE storages.
const ApplianceStorageUser = "pk95-pve@pbs"

// GrantStorageRead lets the PBS login of a PVE storage read every backup of the storage's own
// namespace, also those it does not own (USB copies and sync jobs belong to the job). The grant
// covers only that namespace: on the whole datastore one cluster could read the backups of
// the others and the appliance's own config archive. An earlier datastore-wide grant of a
// login the appliance created is narrowed; grants an administrator made by hand stay.
func (c *Core) GrantStorageRead(ctx context.Context, srv PBSServer, store, ns, authID string) error {
	if authID == "" || strings.HasPrefix(authID, "root@pam") {
		return nil
	}
	if IsSelfBackupNS(ns) {
		return fmt.Errorf("der Namespace %s gehört der Sicherung der Appliance", SelfBackupNS)
	}
	pbs := c.PBSClient(srv)
	acls, err := pbs.ACLs(ctx)
	if err != nil {
		return fmt.Errorf("Rechte auf %s lesen: %w", srv.Name, err)
	}
	path := prox.NamespacePath(store, ns)
	wide := "/datastore/" + store
	ours := strings.HasPrefix(authID, ApplianceStorageUser+"!")
	ids := []string{authID}
	if user, _, isToken := strings.Cut(authID, "!"); isToken {
		ids = append(ids, user) // a token never has more than its user
	}
	for _, id := range ids {
		if id != authID || !ours {
			if hasReader(acls, id, path) {
				continue // already readable (also by a wider grant made by hand)
			}
		}
		if err := pbs.SetACLScope(ctx, path, "DatastoreReader", id, false); err != nil {
			return fmt.Errorf("Leserecht für %s auf %s setzen: %w", id, path, err)
		}
	}
	if ours && wide != path {
		for _, a := range acls {
			if a.UGID == authID && a.Path == wide && a.Role == "DatastoreReader" {
				if err := pbs.RemoveACL(ctx, wide, "DatastoreReader", authID); err != nil {
					return fmt.Errorf("Leserecht für %s auf %s entfernen: %w", authID, wide, err)
				}
			}
		}
	}
	return nil
}

// hasReader reports whether id may already read path through an ACL entry.
func hasReader(acls []prox.ACL, id, path string) bool {
	for _, a := range acls {
		if a.UGID != id || !slices.Contains(readRoles, a.Role) {
			continue
		}
		if a.Path == path || (a.Propagate && (a.Path == "/" || strings.HasPrefix(path, strings.TrimSuffix(a.Path, "/")+"/"))) {
			return true
		}
	}
	return false
}

// readRoles may read every backup of a datastore.
var readRoles = []string{"Admin", "DatastoreAdmin", "DatastoreReader", "DatastoreAudit"}

// ---------- record of the storages the appliance created ----------

// StorageGrant is what the appliance granted the PBS token of a Proxmox VE storage it
// created. Read rights are granted from this record only: the storage definition in Proxmox
// VE belongs to the cluster, whose root could point it at another namespace.
type StorageGrant struct {
	Server  string `json:"server"`
	Store   string `json:"store"`
	NS      string `json:"ns,omitempty"`
	Token   string `json:"token"`
	Cluster string `json:"cluster,omitempty"`
	Storage string `json:"storage,omitempty"`
}

const storageGrantsSetting = "storage-grants"

var storageGrantsMu sync.Mutex

func storageGrantKey(srvID, store, token string) string { return srvID + "|" + store + "|" + token }

func (c *Core) storageGrants() map[string]StorageGrant {
	m := map[string]StorageGrant{}
	_ = c.St.GetSetting(storageGrantsSetting, &m)
	return m
}

// RecordStorageGrant writes down the namespace a new storage token may read.
func (c *Core) RecordStorageGrant(g StorageGrant) error {
	storageGrantsMu.Lock()
	defer storageGrantsMu.Unlock()
	m := c.storageGrants()
	m[storageGrantKey(g.Server, g.Store, g.Token)] = g
	return c.St.SetSetting(storageGrantsSetting, m)
}

// forgetStorageGrants removes the records that match.
func (c *Core) forgetStorageGrants(match func(StorageGrant) bool) {
	storageGrantsMu.Lock()
	defer storageGrantsMu.Unlock()
	m := c.storageGrants()
	n := len(m)
	maps.DeleteFunc(m, func(_ string, g StorageGrant) bool { return match(g) })
	if len(m) != n {
		if err := c.St.SetSetting(storageGrantsSetting, m); err != nil {
			log.Printf("storage grants: %v", err)
		}
	}
}

// recordedNS returns the namespace the appliance granted token on a datastore. Storages of
// versions before the record are taken over once from what the Backup Server shows: a
// non-propagating read right names the namespace; a datastore-wide one (versions before 1.79)
// could read everything, so narrowing it to the namespace of storage.cfg takes rights away
// only. Without either nothing is granted.
func (c *Core) recordedNS(ctx context.Context, srv PBSServer, store, token, cfgNS string) (string, bool, error) {
	if g, ok := c.storageGrants()[storageGrantKey(srv.ID, store, token)]; ok {
		return g.NS, true, nil
	}
	acls, err := c.PBSClient(srv).ACLs(ctx)
	if err != nil {
		return "", false, fmt.Errorf("Rechte auf %s lesen: %w", srv.Name, err)
	}
	ns, ok := nsFromACLs(acls, store, token, cfgNS)
	if !ok || IsSelfBackupNS(ns) {
		return "", false, nil
	}
	if err := c.RecordStorageGrant(StorageGrant{Server: srv.ID, Store: store, NS: ns, Token: token}); err != nil {
		return "", false, err
	}
	return ns, true, nil
}

func nsFromACLs(acls []prox.ACL, store, token, cfgNS string) (string, bool) {
	wide := false
	var paths []string
	for _, a := range acls {
		if a.UGID != token || !slices.Contains(readRoles, a.Role) {
			continue
		}
		switch {
		case a.Path == "/datastore/"+store:
			if a.Propagate {
				wide = true
			} else {
				paths = append(paths, "")
			}
		case strings.HasPrefix(a.Path, "/datastore/"+store+"/"):
			if !a.Propagate {
				paths = append(paths, strings.TrimPrefix(a.Path, "/datastore/"+store+"/"))
			}
		case a.Propagate && (a.Path == "/" || a.Path == "/datastore"):
			wide = true
		}
	}
	switch {
	case wide, slices.Contains(paths, strings.Trim(cfgNS, "/")):
		return strings.Trim(cfgNS, "/"), true
	case len(paths) == 1:
		return paths[0], true
	}
	return "", false
}

// GrantRecordedRead gives the token of a storage the appliance created the read right on the
// namespace it was created for. match is false when the storage now names another namespace
// than the recorded one: then nothing is granted, and the storage does not read what its
// definition says. Other logins, and tokens the appliance has no record or trace of, get
// nothing (match stays true: they read what they could read before).
func (c *Core) GrantRecordedRead(ctx context.Context, srv PBSServer, store, cfgNS, token string) (match bool, err error) {
	if !strings.HasPrefix(token, ApplianceStorageUser+"!") {
		return true, nil
	}
	ns, known, err := c.recordedNS(ctx, srv, store, token, cfgNS)
	if err != nil || !known {
		return true, err
	}
	if ns != strings.Trim(cfgNS, "/") {
		log.Printf("read right %s on %s/%s: storage names namespace %q, granted was %q – not granted", token, srv.Name, store, cfgNS, ns)
		return false, nil
	}
	return true, c.GrantStorageRead(ctx, srv, store, ns, token)
}

// narrowStorageReads narrows the datastore-wide read rights the appliance gave its storage
// tokens in earlier versions to the namespace of each storage (once after the start).
func (c *Core) narrowStorageReads(ctx context.Context) {
	clusters, _ := c.Clusters()
	for _, cl := range clusters {
		cctx, cancel := context.WithTimeout(ctx, 30*time.Second)
		storages, err := c.PVEClient(cl).Storages(cctx)
		cancel()
		if err != nil {
			continue
		}
		for _, st := range storages {
			if st.Type != "pbs" || !strings.HasPrefix(st.Username, ApplianceStorageUser+"!") {
				continue
			}
			srv, ok := c.MatchServer(st)
			if !ok {
				continue
			}
			sctx, cancel := context.WithTimeout(ctx, 30*time.Second)
			if _, err := c.GrantRecordedRead(sctx, srv, st.Datastore, st.Namespace, st.Username); err != nil {
				log.Printf("read right %s/%s: %v", cl.Name, st.Storage, err)
			}
			cancel()
		}
	}
}

// ---------- removing a datastore ----------

// RetireDatastore takes away what pointed at a datastore that was removed from a Backup
// Server: the Proxmox VE storages of all clusters that use it, the rights and storage tokens
// the appliance created for it, and what the appliance noted about it. A datastore created
// later under the same name starts without them. The result names the removed storages.
func (c *Core) RetireDatastore(ctx context.Context, srv PBSServer, store string) ([]string, error) {
	var removed, errs []string
	clusters, _ := c.Clusters()
	for _, cl := range clusters {
		pve := c.PVEClient(cl)
		cctx, cancel := context.WithTimeout(ctx, 30*time.Second)
		storages, err := pve.Storages(cctx)
		cancel()
		if err != nil {
			errs = append(errs, cl.Name+": "+err.Error())
			continue
		}
		for _, st := range storages {
			if st.Type != "pbs" || st.Datastore != store {
				continue
			}
			if m, ok := c.MatchServer(st); !ok || m.ID != srv.ID {
				continue
			}
			cctx, cancel := context.WithTimeout(ctx, 30*time.Second)
			err := pve.DeleteStorage(cctx, st.Storage)
			cancel()
			if err != nil {
				errs = append(errs, cl.Name+" / "+st.Storage+": "+err.Error())
				continue
			}
			c.ForgetTestStorage(cl.ID, st.Storage)
			name := st.Storage
			if len(clusters) > 1 {
				name += " (" + cl.Name + ")"
			}
			removed = append(removed, name)
		}
	}
	if err := c.clearDatastoreGrants(ctx, srv, store); err != nil {
		errs = append(errs, srv.Name+": "+err.Error())
	}
	c.forgetDatastoreState(srv.ID, store)
	if len(errs) > 0 {
		return removed, errors.New(strings.Join(errs, "; "))
	}
	return removed, nil
}

// ClearStaleGrants removes rights the appliance's logins still hold on a datastore name that
// does not exist (left from a removed datastore), before a datastore of that name is created
// or read in. A datastore that exists keeps its rights.
func (c *Core) ClearStaleGrants(ctx context.Context, srv PBSServer, store string) error {
	cfgs, err := c.PBSClient(srv).Datastores(ctx)
	if err != nil {
		return err
	}
	if slices.ContainsFunc(cfgs, func(d prox.DatastoreConfig) bool { return d.Name == store }) {
		return nil
	}
	return c.clearDatastoreGrants(ctx, srv, store)
}

// applianceLogin reports whether an auth id is one the appliance created on Backup Servers for
// others: the Proxmox VE storage user, the copy user and the user of the Linux servers, and
// their tokens.
func applianceLogin(id string) bool {
	user, _, _ := strings.Cut(id, "!")
	return user == ApplianceStorageUser || user == syncUser || user == LinuxHostsUser
}

// clearDatastoreGrants removes the rights of the appliance's storage and copy logins on a
// datastore (and its namespaces), deletes storage tokens that are left without any right, and
// forgets the records of both.
func (c *Core) clearDatastoreGrants(ctx context.Context, srv PBSServer, store string) error {
	pbs := c.PBSClient(srv)
	acls, err := pbs.ACLs(ctx)
	if err != nil {
		return err
	}
	path := "/datastore/" + store
	var errs []string
	touched := map[string]bool{}
	for _, a := range acls {
		if !applianceLogin(a.UGID) || (a.Path != path && !strings.HasPrefix(a.Path, path+"/")) {
			continue
		}
		if err := pbs.RemoveACL(ctx, a.Path, a.Role, a.UGID); err != nil {
			errs = append(errs, a.UGID+" "+a.Path+": "+err.Error())
			continue
		}
		touched[a.UGID] = true
	}
	// storage tokens with no right left are of no use: delete them
	if len(touched) > 0 {
		if left, err := pbs.ACLs(ctx); err == nil {
			for id := range touched {
				if !strings.HasPrefix(id, ApplianceStorageUser+"!") || slices.ContainsFunc(left, func(a prox.ACL) bool { return a.UGID == id }) {
					continue
				}
				if err := pbs.DeleteToken(ctx, id); err != nil {
					errs = append(errs, id+": "+err.Error())
				}
			}
		}
	}
	c.forgetStorageGrants(func(g StorageGrant) bool { return g.Server == srv.ID && g.Store == store })
	if err := c.forgetSyncStore(ctx, pbs, srv.ID, store); err != nil {
		errs = append(errs, err.Error())
	}
	if err := c.forgetLinuxTokens(ctx, pbs, srv.ID, store); err != nil {
		errs = append(errs, err.Error())
	}
	if len(errs) > 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	return nil
}

// forgetDatastoreState drops what the appliance noted about a removed datastore: its backup
// inventory and its automatic protections.
func (c *Core) forgetDatastoreState(srvID, store string) {
	deletionMu.Lock()
	_ = c.St.DeleteSetting("inventory:" + srvID + "|" + store)
	deletionMu.Unlock()
	autoProtectMu.Lock()
	defer autoProtectMu.Unlock()
	st := c.autoProtect()
	prefix := srvID + "|" + store + "|"
	n := len(st.Protected) + len(st.Exempt)
	maps.DeleteFunc(st.Protected, func(k string, _ int64) bool { return strings.HasPrefix(k, prefix) })
	maps.DeleteFunc(st.Exempt, func(k string, _ bool) bool { return strings.HasPrefix(k, prefix) })
	if len(st.Protected)+len(st.Exempt) != n {
		_ = c.St.SetSetting("autoprotect", st)
	}
}

// ---------- monthly and yearly backups ----------

type autoProtectState struct {
	Protected map[string]int64 `json:"protected"` // snapshots the appliance protected
	Exempt    map[string]bool  `json:"exempt"`    // unprotected by hand: leave alone
	Last      int64            `json:"last"`
	Error     string           `json:"error,omitempty"`
}

// AutoProtectInfo is shown in the settings.
type AutoProtectInfo struct {
	Protected int    `json:"protected"`
	Last      int64  `json:"last"`
	Error     string `json:"error,omitempty"`
}

var autoProtectMu sync.Mutex

const autoProtectEvery = 6 * time.Hour

func snapKey(srv, store string, s prox.Snapshot) string {
	typ := s.Type
	if s.NS != "" { // keys of the root namespace stay as they were before namespaces counted
		typ = s.NS + ":" + typ
	}
	return srv + "|" + store + "|" + typ + "|" + s.ID + "|" + strconv.FormatInt(s.Time, 10)
}

func (c *Core) autoProtect() autoProtectState {
	var st autoProtectState
	_ = c.St.GetSetting("autoprotect", &st)
	if st.Protected == nil {
		st.Protected = map[string]int64{}
	}
	if st.Exempt == nil {
		st.Exempt = map[string]bool{}
	}
	return st
}

// AutoProtectInfo returns the state of the automatic protection.
func (c *Core) AutoProtectInfo() AutoProtectInfo {
	st := c.autoProtect()
	return AutoProtectInfo{Protected: len(st.Protected), Last: st.Last, Error: st.Error}
}

// AutoProtected returns the keys of the snapshots the appliance protected itself.
func (c *Core) AutoProtected() map[string]int64 { return c.autoProtect().Protected }

// SnapKey is the key of a snapshot in AutoProtected.
func SnapKey(srv, store string, s prox.Snapshot) string { return snapKey(srv, store, s) }

func (c *Core) scheduleAutoProtect(now time.Time) {
	st := c.autoProtect()
	if now.Unix()-st.Last < int64(autoProtectEvery.Seconds()) {
		return
	}
	set := c.ProtectSettings()
	if set.Months == 0 && set.Years == 0 && len(st.Protected) == 0 {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
		defer cancel()
		_ = c.RunAutoProtect(ctx)
	}()
}

// wantedProtected returns the snapshots to protect: the newest of each of the last `months`
// complete months and of each of the last `years` complete years, per backup group.
func wantedProtected(snaps []prox.Snapshot, months, years int, now time.Time) map[int]bool {
	curMonth := now.Year()*12 + int(now.Month()) - 1
	byMonth := map[string]int{}
	byYear := map[string]int{}
	for i, s := range snaps {
		if s.Type != "vm" && s.Type != "ct" {
			continue
		}
		t := time.Unix(s.Time, 0).In(now.Location())
		g := s.NS + "|" + s.Type + "/" + s.ID
		m := t.Year()*12 + int(t.Month()) - 1
		if months > 0 && m < curMonth && m >= curMonth-months {
			k := g + "|" + strconv.Itoa(m)
			if j, ok := byMonth[k]; !ok || snaps[j].Time < s.Time {
				byMonth[k] = i
			}
		}
		if years > 0 && t.Year() < now.Year() && t.Year() >= now.Year()-years {
			k := g + "|" + strconv.Itoa(t.Year())
			if j, ok := byYear[k]; !ok || snaps[j].Time < s.Time {
				byYear[k] = i
			}
		}
	}
	out := map[int]bool{}
	for _, i := range byMonth {
		out[i] = true
	}
	for _, i := range byYear {
		out[i] = true
	}
	return out
}

// RunAutoProtect protects the monthly and yearly backups on all fixed datastores and lifts the
// protection of those that fell out of the window.
func (c *Core) RunAutoProtect(ctx context.Context) error {
	autoProtectMu.Lock()
	defer autoProtectMu.Unlock()
	set := c.ProtectSettings()
	st := c.autoProtect()
	now := time.Now()
	var problems []string
	servers, _ := c.Servers()
	added, lifted := 0, 0
	// a protection an open report of an unusual backup relies on stays until it is checked
	kept := map[string]bool{}
	for _, a := range c.OpenAnomalies() {
		if a.Kept > 0 {
			kept[snapKey(a.ServerID, a.Store, prox.Snapshot{NS: a.NS, Type: a.Type, ID: a.GuestID, Time: a.Kept})] = true
		}
	}
	for _, srv := range servers {
		pbs := c.PBSClient(srv)
		stores, err := pbs.Datastores(ctx)
		if err != nil {
			problems = append(problems, srv.Name+": "+err.Error())
			continue
		}
		for _, ds := range stores {
			if ds.BackingDevice != "" { // removable disks: their content is managed by the rotation
				continue
			}
			snaps, err := pbs.AllSnapshots(ctx, ds.Name) // every namespace
			if err != nil {
				problems = append(problems, srv.Name+" / "+ds.Name+": "+err.Error())
				continue
			}
			want := wantedProtected(snaps, set.Months, set.Years, now)
			wanted := map[string]bool{}
			for i, s := range snaps {
				k := snapKey(srv.ID, ds.Name, s)
				if !want[i] {
					continue
				}
				wanted[k] = true
				if st.Exempt[k] || s.Protected {
					continue // lifted by hand, or protected already (by hand or by us)
				}
				if err := pbs.SetProtected(ctx, ds.Name, s.NS, s.Type, s.ID, s.Time, true); err != nil {
					problems = append(problems, fmt.Sprintf("%s / %s %s/%s: %v", srv.Name, ds.Name, s.Type, s.ID, err))
					continue
				}
				st.Protected[k] = now.Unix()
				added++
			}
			// lift what fell out of the window (only what the appliance protected itself)
			exists := map[string]prox.Snapshot{}
			for _, s := range snaps {
				exists[snapKey(srv.ID, ds.Name, s)] = s
			}
			prefix := srv.ID + "|" + ds.Name + "|"
			for k := range st.Protected {
				if !strings.HasPrefix(k, prefix) || wanted[k] || kept[k] {
					continue
				}
				if s, ok := exists[k]; ok && s.Protected {
					if err := pbs.SetProtected(ctx, ds.Name, s.NS, s.Type, s.ID, s.Time, false); err != nil {
						problems = append(problems, fmt.Sprintf("%s / %s %s/%s: %v", srv.Name, ds.Name, s.Type, s.ID, err))
						continue
					}
					lifted++
				}
				delete(st.Protected, k)
			}
			for k := range st.Exempt {
				if _, ok := exists[k]; strings.HasPrefix(k, prefix) && !ok {
					delete(st.Exempt, k)
				}
			}
		}
	}
	st.Last = now.Unix()
	st.Error = strings.Join(problems, "; ")
	if err := c.St.SetSetting("autoprotect", st); err != nil {
		return err
	}
	if added > 0 || lifted > 0 {
		log.Printf("autoprotect: %d protected, %d released", added, lifted)
	}
	if len(problems) > 0 {
		return errors.New(st.Error)
	}
	return nil
}

// ProtectSnapshot protects one snapshot by hand or lifts the protection. Lifting an automatic
// protection by hand keeps the appliance from setting it again.
func (c *Core) ProtectSnapshot(ctx context.Context, srvID, store, ns, typ, id string, t int64, on bool) error {
	pbs, _, err := c.PBS(srvID)
	if err != nil {
		return err
	}
	if err := pbs.SetProtected(ctx, store, ns, typ, id, t, on); err != nil {
		return err
	}
	autoProtectMu.Lock()
	defer autoProtectMu.Unlock()
	st := c.autoProtect()
	k := snapKey(srvID, store, prox.Snapshot{NS: ns, Type: typ, ID: id, Time: t})
	if on {
		delete(st.Exempt, k)
	} else if _, mine := st.Protected[k]; mine {
		delete(st.Protected, k)
		st.Exempt[k] = true
	}
	return c.St.SetSetting("autoprotect", st)
}

// ---------- alarm on unusual deletions ----------

type inventory struct {
	At     int64          `json:"at"`
	Groups map[string]int `json:"groups"` // invGroup → number of backups
	// Newest is the time of the newest backup of each group: a retention removes old backups
	// only, whoever wipes out backups takes the newest ones too.
	Newest map[string]int64 `json:"newest,omitempty"`
	// V 2: groups per namespace (before: one count per type/id over all namespaces)
	V int `json:"v,omitempty"`
}

const inventoryVersion = 2

// invGroup is the key of a backup group in an inventory.
func invGroup(ns, typ, id string) string {
	if ns == "" {
		return typ + "/" + id
	}
	return ns + ": " + typ + "/" + id
}

const deletionWatchEvery = 10 * time.Minute

var deletionMu sync.Mutex

func (c *Core) scheduleDeletionWatch(now time.Time) {
	var last int64
	_ = c.St.GetSetting("deletionwatch", &last)
	if now.Unix()-last < int64(deletionWatchEvery.Seconds()) {
		return
	}
	_ = c.St.SetSetting("deletionwatch", now.Unix())
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
		defer cancel()
		c.WatchDeletions(ctx)
	}()
}

// WatchDeletions compares the backups of every fixed datastore with the last look and raises an
// alarm when a whole backup group or many backups disappeared.
func (c *Core) WatchDeletions(ctx context.Context) {
	deletionMu.Lock()
	defer deletionMu.Unlock()
	servers, _ := c.Servers()
	for _, srv := range servers {
		pbs := c.PBSClient(srv)
		stores, err := pbs.Datastores(ctx)
		if err != nil {
			continue
		}
		for _, ds := range stores {
			if ds.BackingDevice != "" {
				continue
			}
			// every namespace, each on its own: one cluster's guest is not another's of the same ID
			snaps, err := pbs.AllSnapshots(ctx, ds.Name)
			if err != nil {
				continue
			}
			cur := inventory{At: time.Now().Unix(), Groups: map[string]int{}, Newest: map[string]int64{}, V: inventoryVersion}
			present := map[string]bool{}
			for _, s := range snaps {
				g := invGroup(s.NS, s.Type, s.ID)
				cur.Groups[g]++
				cur.Newest[g] = max(cur.Newest[g], s.Time)
				present[g+"@"+strconv.FormatInt(s.Time, 10)] = true
			}
			key := "inventory:" + srv.ID + "|" + ds.Name
			var prev inventory
			_ = c.St.GetSetting(key, &prev)
			_ = c.St.SetSetting(key, cur)
			if prev.At == 0 || prev.V < inventoryVersion {
				continue // first look, or counted the old way
			}
			c.judgeDeletions(ctx, srv, ds.Name, prev, cur, present)
		}
	}
}

// judgeDeletions raises the alarm when whole groups vanished, or when many backups vanished in
// groups that lost their newest backup. Prune jobs and the retention of Proxmox VE remove old
// backups only and keep the newest one, so they raise no alarm however many they remove.
func (c *Core) judgeDeletions(ctx context.Context, srv PBSServer, store string, prev, cur inventory, present map[string]bool) {
	total, removed, suspicious := 0, 0, 0
	var vanished []string
	for g, n := range prev.Groups {
		total += n
		m := cur.Groups[g]
		if m < n {
			removed += n - m
		}
		if m == 0 {
			vanished = append(vanished, g)
		}
		if t := prev.Newest[g]; m < n && (m == 0 || (t != 0 && !present[g+"@"+strconv.FormatInt(t, 10)])) {
			suspicious += n - m
		}
	}
	mass := suspicious >= 5 && suspicious*5 >= total
	if len(vanished) == 0 && !mass {
		return
	}
	sort.Strings(vanished)
	names := c.guestNames(ctx)
	var lines []string
	for _, g := range vanished {
		name := ""
		if i := strings.LastIndex(g, "/"); i >= 0 && names[g[i+1:]] != "" {
			name = " " + names[g[i+1:]]
		}
		lines = append(lines, fmt.Sprintf("%s%s: alle %d Sicherungen weg", g, name, prev.Groups[g]))
	}
	if len(lines) > 30 {
		lines = append(lines[:30], fmt.Sprintf("… und %d weitere", len(lines)-30))
	}
	mins := int(time.Since(time.Unix(prev.At, 0)).Round(time.Minute).Minutes())
	title := fmt.Sprintf("%d Sicherungen auf %s gelöscht", removed, store)
	body := fmt.Sprintf("Auf %s / %s sind in den letzten %d Minuten %d von %d Sicherungen verschwunden", srv.Name, store, max(mins, 1), removed, total)
	if len(vanished) > 0 {
		body += fmt.Sprintf(", von %d Servern alle", len(vanished))
	}
	body += ". Falls das niemand absichtlich getan hat: Zugänge zu Proxmox VE und zum Backup-Server prüfen, Passwörter ändern und den Löschschutz einschalten (Schutz → Löschschutz). Wechsel- und Archiv-Platten sind nicht betroffen, solange sie nicht angesteckt werden."
	c.EventDetails("critical", srv.Name, title, body, &notify.Details{Status: "error", Link: "/loeschschutz",
		Facts: []notify.Fact{{Label: "Datastore", Value: srv.Name + " / " + store}, {Label: "Gelöscht", Value: fmt.Sprintf("%d von %d", removed, total)}},
		Log:   lines})
}

// ForgetSnapshot notes a deletion the appliance made itself, so it raises no alarm.
func (c *Core) ForgetSnapshot(srvID, store, ns, typ, id string) {
	c.forgetSnapshots(srvID, store, ns, typ, id, 1)
}

// forgetSnapshots notes that n backups of a group were deleted on purpose.
func (c *Core) forgetSnapshots(srvID, store, ns, typ, id string, n int) {
	if n <= 0 {
		return
	}
	deletionMu.Lock()
	defer deletionMu.Unlock()
	key := "inventory:" + srvID + "|" + store
	var inv inventory
	if c.St.GetSetting(key, &inv) != nil || inv.At == 0 {
		return
	}
	g := invGroup(ns, typ, id)
	if inv.Groups[g] > 0 {
		inv.Groups[g] -= n
		if inv.Groups[g] <= 0 {
			delete(inv.Groups, g)
		}
		// which one went is not known: the newest may have been among them
		delete(inv.Newest, g)
		_ = c.St.SetSetting(key, inv)
	}
}
