package api

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/enckey"
	"pk95proxbackup/internal/prox"
)

var (
	storageNameRe = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_.-]{1,39}$`)
	vmidListRe    = regexp.MustCompile(`^\d+(,\d+)*$`)
)

func (s *Server) listPVE(w http.ResponseWriter, r *http.Request) {
	list, err := s.C.Clusters()
	if err != nil {
		fail(w, err)
		return
	}
	for i := range list {
		list[i].Secret = ""
	}
	writeJSON(w, http.StatusOK, map[string]any{"clusters": list})
}

func (s *Server) savePVE(w http.ResponseWriter, r *http.Request) {
	var req core.PVECluster
	if !decode(w, r, &req) {
		return
	}
	id := r.PathValue("id")
	var cur core.PVECluster
	if id != "" {
		var err error
		if cur, err = s.C.Cluster(id); err != nil {
			fail(w, err)
			return
		}
	}
	req.Name, req.Host, req.TokenID = strings.TrimSpace(req.Name), strings.TrimSpace(req.Host), strings.TrimSpace(req.TokenID)
	errs := map[string]string{}
	if req.Name == "" {
		errs["name"] = "Bitte einen Namen angeben."
	}
	if !hostRe.MatchString(req.Host) {
		errs["host"] = "Adresse oder Hostname eines Knotens angeben."
	}
	if req.Port == 0 {
		req.Port = 8006
	}
	if !authIDRe.MatchString(req.TokenID) {
		errs["token_id"] = "Form: benutzer@realm!tokenname, z. B. root@pam!pk95"
	}
	// The stored secret is sent only to the address it was entered for.
	if req.Secret == "" && sameEndpoint(req.Host, req.Port, cur.Host, cur.Port) {
		req.Secret = cur.Secret
	}
	if req.Secret == "" {
		errs["secret"] = "Secret des API-Tokens angeben."
		if cur.Secret != "" {
			errs["secret"] = secretAgain
		}
	}
	if prox.NormalizeFingerprint(req.Fingerprint) == "" {
		errs["fingerprint"] = "Fingerabdruck abrufen oder eintragen."
	}
	if fieldErrs(w, errs) {
		return
	}
	req.Fingerprint = prox.FormatFingerprint(req.Fingerprint)
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	// the learned nodes stay while the entered one stays; the address is checked itself
	req.Peers, req.PeersAt = nil, 0
	if id != "" && req.Host == cur.Host && req.Port == cur.Port {
		req.Peers, req.PeersAt = cur.Peers, cur.PeersAt
	}
	pve := s.C.PrimaryPVEClient(req)
	if _, err := pve.Version(ctx); err != nil {
		fieldErrs(w, map[string]string{"secret": "Verbindung fehlgeschlagen: " + err.Error()})
		return
	}
	if perms, err := pve.Permissions(ctx); err == nil {
		if missing := prox.MissingPrivs(perms); len(missing) > 0 {
			fieldErrs(w, map[string]string{"token_id": permHint(req.TokenID, missing)})
			return
		}
	}
	if id == "" {
		req.ID = core.NewID(4)
		s.C.Event("info", req.Name, "Proxmox VE eingebunden", req.Host)
	} else {
		req.ID = id
	}
	if err := s.C.St.Put(core.KindPVE, req.ID, req); err != nil {
		fail(w, err)
		return
	}
	s.C.ResetPVERoute(req.ID)
	s.C.RequestRefresh()
	writeJSON(w, http.StatusOK, map[string]any{"id": req.ID})
}

func (s *Server) deletePVE(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	// A set that backs up directly needs its Proxmox VE: its job and storages live there.
	rots, _ := s.C.Rotations()
	for _, x := range rots {
		if x.Direct() && x.Cluster == id {
			writeErr(w, http.StatusConflict, "Zuerst den Wechselplatten-Satz „"+x.Name+"“ entfernen oder auf Kopieren umstellen.")
			return
		}
	}
	if err := s.C.St.Delete(core.KindPVE, id); err != nil {
		fail(w, err)
		return
	}
	s.C.RequestRefresh()
	ok(w)
}

type storageView struct {
	prox.Storage
	PBSServer string `json:"pbs_server,omitempty"` // id of the matching Backup Server
	PBSName   string `json:"pbs_name,omitempty"`
	KeyID     string `json:"key_id,omitempty"`   // encryption key known to the appliance
	KeyName   string `json:"key_name,omitempty"` // its name
}

// matchServer finds the Backup Server a PVE storage points to.
func (s *Server) matchServer(st prox.Storage) (core.PBSServer, bool) { return s.C.MatchServer(st) }

func (s *Server) pveStorages(w http.ResponseWriter, r *http.Request) {
	pve, _, err := s.C.PVE(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	list, err := pve.Storages(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	out := []storageView{}
	for _, st := range list {
		v := storageView{Storage: st}
		if st.Type == "pbs" {
			if srv, ok := s.matchServer(st); ok {
				v.PBSServer, v.PBSName = srv.ID, srv.Name
			}
			if k, ok := s.C.EncKey(st.EncryptionKey); ok && st.EncryptionKey != "" {
				v.KeyID, v.KeyName = enckey.ID(k.Fingerprint), k.Name
			}
		}
		out = append(out, v)
	}
	nodes, _ := pve.Nodes(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{"storages": out, "nodes": nodes})
}

func (s *Server) addPVEStorage(w http.ResponseWriter, r *http.Request) {
	var req struct {
		PBS       string   `json:"pbs"`
		Store     string   `json:"store"`
		Name      string   `json:"name"` // "": the appliance picks one (pk95-<store>)
		Namespace string   `json:"namespace"`
		Key       string   `json:"key"`   // "": not encrypted, "new" or the ID of a stored key
		Nodes     []string `json:"nodes"` // only these nodes ("": the whole cluster)
	}
	if !decode(w, r, &req) {
		return
	}
	errs := map[string]string{}
	if req.Store == "" {
		errs["store"] = "Datastore wählen."
	}
	if fieldErrs(w, errs) {
		return
	}
	name, newKey, errs, err := s.connectStore(r.Context(), r.PathValue("id"), req.PBS, req.Store, req.Name, req.Namespace, req.Key, req.Nodes)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	resp := map[string]any{"ok": true, "name": name}
	if newKey != "" {
		resp["new_key"] = newKey
	}
	writeJSON(w, http.StatusOK, resp)
}

// connectStore enters a datastore of a Backup Server as storage in a Proxmox VE, so backup
// jobs can use it: name "" picks a free one, key "" leaves it unencrypted, "new" makes a key
// (its ID comes back, to show it once). Field errors use the names of the storage form.
func (s *Server) connectStore(ctx context.Context, clusterID, srvID, store, name, ns, keyChoice string, nodes []string) (string, string, map[string]string, error) {
	errs := map[string]string{}
	pve, cl, err := s.C.PVE(clusterID)
	if err != nil {
		return "", "", nil, err
	}
	pbs, srv, err := s.C.PBS(srvID)
	if err != nil {
		errs["pbs"] = "Backup-Server wählen."
	} else if srv.Address() == "" {
		errs["pbs"] = "Für diesen Server ist keine Adresse für Proxmox VE hinterlegt (Backup-Server → Bearbeiten)."
	}
	if name != "" && !storageNameRe.MatchString(name) {
		errs["name"] = "Name des Speichers in Proxmox VE: Buchstabe am Anfang, dann Buchstaben, Ziffern, - _ ."
	}
	for _, n := range nodes {
		if !nodeNameRe.MatchString(n) {
			errs["nodes"] = "Ungültiger Knoten „" + n + "“."
		}
	}
	var key core.EncKey
	if keyChoice != "" && keyChoice != "new" {
		k, found := s.C.EncKey(keyChoice)
		if !found {
			errs["key"] = "Schlüssel nicht gefunden."
		}
		key = k
	}
	if len(errs) > 0 {
		return "", "", errs, nil
	}
	if name == "" {
		name = freeStorageName(ctx, pve, store, ns, "")
	}
	created := false
	if keyChoice == "new" {
		if key, _, err = s.C.AddEncKey(cl.Name+" / "+name, ""); err != nil {
			return "", "", nil, err
		}
		created = true
	}
	unlock := s.C.LockStorages()
	err = s.registerPBSStorage(ctx, pve, cl, pbs, srv, store, name, ns, key.Key, nodes)
	unlock()
	if err != nil {
		var sent keySentError
		switch {
		case created && errors.As(err, &sent):
			err = s.keepUnconfirmedKey(key, cl.Name, name, err)
		case created:
			_ = s.C.DeleteEncKey(key.Fingerprint) // Proxmox VE never saw it
		}
		return "", "", nil, err
	}
	body := srv.Name + " / " + store
	if len(nodes) > 0 {
		body += ", nur auf " + strings.Join(nodes, ", ")
	}
	if key.Key != "" {
		body += " – verschlüsselt mit „" + key.Name + "“ (" + enckey.Short(key.Fingerprint) + ")"
	}
	s.C.Event("info", cl.Name, "Backup-Speicher "+name+" eingetragen", body)
	s.C.RequestRefresh()
	newKey := ""
	if created {
		newKey = enckey.ID(key.Fingerprint)
	}
	return name, newKey, nil, nil
}

// connectedStore is a storage a datastore was entered as.
type connectedStore struct {
	Cluster     string   `json:"cluster"`
	ClusterName string   `json:"cluster_name"`
	Name        string   `json:"name"`
	Nodes       []string `json:"nodes,omitempty"`
}

// connectTarget is a Proxmox VE to enter a datastore in: the whole cluster, or only some nodes
// (a single host of it).
type connectTarget struct {
	Cluster string   `json:"cluster"`
	Nodes   []string `json:"nodes,omitempty"`
}

var nodeNameRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9.-]{0,62}$`)

// connectStoreTo enters a datastore in several Proxmox VE. A new key is made with the first and
// used for the others, so the datastore keeps one key. Problems come back per Proxmox VE.
func (s *Server) connectStoreTo(ctx context.Context, targets []connectTarget, srvID, store, keyChoice string) ([]connectedStore, string, []string) {
	var done []connectedStore
	var problems []string
	newKey := ""
	// Several Proxmox VE on one datastore: each gets a namespace of its own, so that the
	// storage of one cannot read the backups of the others (in a shared root namespace it could).
	clusters := map[string]bool{}
	for _, t := range targets {
		if _, err := s.C.Cluster(t.Cluster); err == nil {
			clusters[t.Cluster] = true
		}
	}
	separate := len(clusters) > 1
	seen := map[string]bool{}
	for _, t := range targets {
		id := t.Cluster
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		cl, err := s.C.Cluster(id)
		label := cl.Name
		if err != nil {
			label = id
		}
		key := keyChoice
		if newKey != "" {
			key = newKey
		}
		ns := ""
		if separate {
			ns = clusterNamespace(id)
		}
		name, created, errs, err := s.connectStore(ctx, id, srvID, store, "", ns, key, t.Nodes)
		if err == nil && len(errs) > 0 {
			for _, e := range errs {
				err = errors.New(e)
			}
		}
		if err != nil {
			problems = append(problems, label+": "+err.Error())
			continue
		}
		if created != "" {
			newKey = created
		}
		done = append(done, connectedStore{Cluster: id, ClusterName: cl.Name, Name: name, Nodes: t.Nodes})
	}
	return done, newKey, problems
}

var tokenNameRe = regexp.MustCompile(`[^A-Za-z0-9._-]`)

// clusterNamespace is the namespace of a cluster on a datastore several clusters use
// (web/app.js clusterNS is the same).
func clusterNamespace(clusterID string) string {
	ns := "pve-" + strings.Trim(tokenNameRe.ReplaceAllString(clusterID, "-"), "-.")
	if len(ns) > 31 {
		ns = strings.TrimRight(ns[:31], "-.")
	}
	return ns
}

// storageTokenName is the PBS token of one PVE storage: one token per storage, so adding a
// storage never re-creates (and revokes) the token another storage logs in with. The prefix
// differs from the per-datastore tokens of older versions ("pve-…"), which stay untouched.
func storageTokenName(clusterID, storage string) string {
	name := tokenNameRe.ReplaceAllString("pves-"+clusterID+"-"+storage, "-")
	if len(name) > 60 {
		sum := sha256.Sum256([]byte(clusterID + "\x00" + storage))
		name = name[:51] + "-" + hex.EncodeToString(sum[:4])
	}
	return name
}

// registerPBSStorage adds a datastore of a Backup Server as storage to a cluster. Each storage
// gets its own PBS token that may only use this datastore and read only its own namespace.
func (s *Server) registerPBSStorage(ctx context.Context, pve *prox.PVE, cl core.PVECluster, pbs *prox.PBS, srv core.PBSServer, store, name, ns, encKey string, nodes []string) (err error) {
	if srv.Address() == "" {
		return fmt.Errorf("für %s ist keine Adresse für Proxmox VE hinterlegt (Backup-Server → Bearbeiten)", srv.Name)
	}
	ns = strings.Trim(ns, "/")
	if core.IsSelfBackupNS(ns) {
		return fmt.Errorf("der Namespace %s gehört der Sicherung der Appliance – bitte einen anderen wählen", core.SelfBackupNS)
	}
	// The token is created before the storage: make sure the name is free first, or a
	// failing add would still have replaced the token of the storage of that name.
	storages, err := pve.Storages(ctx)
	if err != nil {
		return err
	}
	for _, st := range storages {
		if st.Storage == name {
			return fmt.Errorf("in %s gibt es schon einen Speicher „%s“", cl.Name, name)
		}
	}
	s.C.ForgetTestStorage(cl.ID, name) // an earlier one of that name is gone, this one stays
	user := core.ApplianceStorageUser
	if err := pbs.EnsureUser(ctx, user, "PK95 ProxBackup: Zugang für Proxmox VE"); err != nil {
		return fmt.Errorf("Benutzer auf dem Backup-Server anlegen: %w", err)
	}
	// Proxmox VE can only use a namespace that exists.
	if err := pbs.EnsureNamespace(ctx, store, ns); err != nil {
		return fmt.Errorf("Namespace %s auf %s anlegen: %w", ns, srv.Name, err)
	}
	tokenID, secret, err := pbs.NewToken(ctx, user, storageTokenName(cl.ID, name), "PK95 ProxBackup: "+cl.Name+" / "+name+" ("+store+")")
	if err != nil {
		return fmt.Errorf("Token anlegen: %w", err)
	}
	// A storage that could not be added leaves no login with rights behind.
	defer func() {
		if err != nil {
			rctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Minute)
			defer cancel()
			if rerr := s.C.RevokeToken(rctx, srv, tokenID); rerr != nil {
				log.Printf("token %s after a failed add: %v", tokenID, rerr)
			}
		}
	}()
	// What the token may read is written down here: read rights are granted again from this
	// record only, never from the storage definition the cluster may change.
	if err := s.C.RecordStorageGrant(core.StorageGrant{Server: srv.ID, Store: store, NS: ns, Token: tokenID, Cluster: cl.ID, Storage: name}); err != nil {
		return err
	}
	// The user needs the rights as well: a token never has more than its user.
	// PowerUser: back up and prune; Reader (only the storage's namespace): also read backups
	// written by others (sync jobs, USB copies) – without it restoring them fails with "backup
	// owner check failed". With the delete protection for new storages, the token gets
	// DatastoreBackup instead of PowerUser: back up and read, but not delete or prune (the user
	// keeps PowerUser, so lifting the protection later only touches the token).
	tokenRole := "DatastorePowerUser"
	if s.C.ProtectSettings().NewStorages {
		tokenRole = "DatastoreBackup"
	}
	for _, id := range []string{tokenID, user} {
		role := "DatastorePowerUser"
		if id == tokenID {
			role = tokenRole
		}
		if err := pbs.SetACL(ctx, "/datastore/"+store, role, id); err != nil {
			return fmt.Errorf("Rechte setzen: %w", err)
		}
	}
	if err := s.C.GrantStorageRead(ctx, srv, store, ns, tokenID); err != nil {
		return err
	}
	port := srv.Port
	if port == 0 {
		port = 8007
	}
	if err := waitForRights(ctx, prox.NewPBS(srv.Host, port, srv.Fingerprint, tokenID, secret), srv.Name, store); err != nil {
		return err
	}
	if err := pve.AddPBSStorage(ctx, name, srv.Address(), port, store, tokenID, secret, srv.Fingerprint, ns, encKey, nodes); err != nil {
		err = fmt.Errorf("Speicher in Proxmox VE eintragen: %w", err)
		if encKey != "" {
			err = keySentError{err}
		}
		return err
	}
	return nil
}

// rightsTimeout is longer than the Backup Server keeps rights in memory.
var rightsTimeout = 12 * time.Second

// waitForRights waits until a new token sees its datastore. The Backup Server keeps users and
// rights in memory for up to 5 seconds, and before 4.2.6 a new grant did not refresh them;
// Proxmox VE asks only once and would refuse the storage ("Cannot find datastore").
func waitForRights(ctx context.Context, own *prox.PBS, server, store string) error {
	ctx, cancel := context.WithTimeout(ctx, rightsTimeout)
	defer cancel()
	var last error
	for {
		sees, err := own.SeesDatastore(ctx, store)
		if sees {
			return nil
		}
		if err == nil || ctx.Err() == nil {
			last = err
		}
		select {
		case <-ctx.Done():
			if last != nil {
				return fmt.Errorf("Neuen Zugang für Proxmox VE auf %s prüfen: %w", server, last)
			}
			return fmt.Errorf("%s zeigt dem neuen Zugang für Proxmox VE den Datastore %s nicht – bitte auf dem Backup-Server prüfen, ob es ihn noch gibt und ob der Benutzer %s dort Rechte hat", server, store, core.ApplianceStorageUser)
		case <-time.After(500 * time.Millisecond):
		}
	}
}

// ensurePVEStorage returns the storage of a cluster for a datastore and adds one when there
// is none (for restoring from a USB disk or another Backup Server). Backups encrypted with the
// key keyFP need a storage with that key: if none has it, the appliance adds one with the key
// from its own store (any storage reads unencrypted backups).
// A context marked with noStorageCreate may only use existing storages (see storageCtx).
func (s *Server) ensurePVEStorage(ctx context.Context, pve *prox.PVE, cl core.PVECluster, srv core.PBSServer, store, ns, keyFP, node string) (string, error) {
	defer s.C.LockStorages()()
	name, err := s.ensureStorage(ctx, pve, cl, srv, store, ns, keyFP, node, ctx.Value(noStorageCreate{}) == nil)
	if err == nil && !core.ForRestoreTest(ctx) {
		s.C.KeepTestStorage(cl, name, "Inzwischen wird er für eine Wiederherstellung genutzt.")
	}
	return name, err
}

type noStorageCreate struct{}

// storageCtx is the context for work of a request that may need a storage: only
// administrators may have one added.
func (s *Server) storageCtx(r *http.Request) context.Context {
	if currentUser(r).Role == "admin" && !s.Demo {
		return r.Context()
	}
	return context.WithValue(r.Context(), noStorageCreate{}, true)
}

// errStorageNeedsAdmin is returned when a restore would have to add a storage (with a PBS
// token and possibly an encryption key) to a cluster and the user is no administrator.
type errStorageNeedsAdmin struct{ msg string }

func (e errStorageNeedsAdmin) Error() string { return e.msg }

// ensureStorageFor is ensurePVEStorage for a request: only administrators may have a storage
// added – that hands a PBS token and possibly an encryption key to the cluster, the same as
// adding a storage by hand (admin).
func (s *Server) ensureStorageFor(r *http.Request, pve *prox.PVE, cl core.PVECluster, srv core.PBSServer, store, ns, keyFP, node string) (string, error) {
	return s.ensurePVEStorage(s.storageCtx(r), pve, cl, srv, store, ns, keyFP, node)
}

// onNode reports whether a storage is available on a node (a storage without a node list is
// on all of them; node "" asks for none in particular).
func onNode(st prox.Storage, node string) bool {
	return node == "" || st.Nodes == "" || slices.Contains(strings.Split(st.Nodes, ","), node)
}

// ensureStorage returns a storage of the cluster that reads namespace ns of the datastore on
// node (with the key keyFP). When there is none it adds one – limited to node if the datastore
// is limited to other nodes already, so restoring on a node does not open the datastore to the
// whole cluster.
func (s *Server) ensureStorage(ctx context.Context, pve *prox.PVE, cl core.PVECluster, srv core.PBSServer, store, ns, keyFP, node string, mayCreate bool) (string, error) {
	storages, err := pve.Storages(ctx)
	if err != nil {
		return "", err
	}
	limited := false // the datastore has a storage, but only on other nodes
	for _, st := range storages {
		if st.Type != "pbs" || st.Datastore != store || st.Namespace != ns || (keyFP != "" && enckey.ID(st.EncryptionKey) != enckey.ID(keyFP)) {
			continue
		}
		if m, ok := s.matchServer(st); !ok || m.ID != srv.ID {
			continue
		}
		if !onNode(st, node) {
			limited = true
			continue
		}
		usable, err := s.readAccess(ctx, srv, store, st.Namespace, st.Username)
		if err != nil {
			return "", err
		}
		if !usable {
			continue // its namespace in Proxmox VE is no longer the one the appliance granted
		}
		return st.Storage, nil
	}
	if !mayCreate && s.Demo {
		return "", errDemo
	}
	if !mayCreate {
		what := "Für " + srv.Name + " / " + store
		if ns != "" {
			what += " (Namespace " + ns + ")"
		}
		if keyFP != "" {
			what += " mit dem Schlüssel " + enckey.Short(keyFP)
		}
		where := "„" + cl.Name + "“"
		if limited {
			where = "„" + cl.Name + "“ auf dem Knoten " + node
		}
		return "", errStorageNeedsAdmin{what + " gibt es in " + where + " noch keinen Speicher. Den muss einmal ein Administrator eintragen (Datastores → Mit Proxmox VE verbinden, oder selbst wiederherstellen)."}
	}
	var key core.EncKey
	if keyFP != "" {
		k, ok := s.C.EncKey(keyFP)
		if !ok {
			return "", missingKeyError{fmt.Sprintf("Die Sicherung ist verschlüsselt (Schlüssel %s). Diesen Schlüssel hat weder ein Speicher in „%s“ noch die Appliance – bitte unter Schutz → Verschlüsselung importieren.",
				enckey.Short(keyFP), cl.Name)}
		}
		key = k
	}
	pbs := s.C.PBSClient(srv)
	name := freeStorageName(ctx, pve, store, ns, keyFP)
	var nodes []string
	if limited {
		nodes = []string{node}
	}
	if err := s.registerPBSStorage(ctx, pve, cl, pbs, srv, store, name, ns, key.Key, nodes); err != nil {
		return "", err
	}
	if core.ForRestoreTest(ctx) {
		s.C.AddTestStorage(core.TestStorage{Cluster: cl.ID, PBS: srv.ID, Storage: name, Store: store, NS: ns,
			Token: core.ApplianceStorageUser + "!" + storageTokenName(cl.ID, name), Key: key.Fingerprint})
		return name, nil
	}
	where := srv.Name + " / " + store
	if ns != "" {
		where += " / " + ns
	}
	body := "Damit Proxmox VE aus " + where + " wiederherstellen kann, ist der Datastore jetzt als Speicher „" + name + "“ eingetragen."
	if limited {
		body += " Nur auf " + node + ", wie die übrigen Speicher dieses Datastores auf ihre Knoten beschränkt sind."
	}
	if keyFP != "" {
		body += " Er hat den Schlüssel „" + key.Name + "“, mit dem diese Sicherungen verschlüsselt sind."
	}
	s.C.Event("info", cl.Name, "Speicher "+name+" für die Wiederherstellung eingetragen", body)
	return name, nil
}

// freeStorageName is an unused storage name for a datastore: "pk95-<store>" (plus the key).
func freeStorageName(ctx context.Context, pve *prox.PVE, store, ns, keyFP string) string {
	existing := map[string]bool{}
	if list, err := pve.Storages(ctx); err == nil {
		for _, st := range list {
			existing[st.Storage] = true
		}
	}
	base := "pk95-" + strings.Trim(tokenNameRe.ReplaceAllString(store, "-"), "-.")
	if ns != "" {
		base += "-" + strings.Trim(tokenNameRe.ReplaceAllString(ns, "-"), "-.")
	}
	if len(base) > 36 {
		base = strings.TrimRight(base[:36], "-.")
	}
	if keyFP != "" {
		base += "-" + enckey.ID(keyFP)[:8]
	}
	name := base
	for i := 2; existing[name]; i++ {
		name = fmt.Sprintf("%s-%d", base, i)
	}
	return name
}

// directStorage returns the storage through which Proxmox VE backs up onto a USB disk of a
// direct set, and adds it when there is none.
func (s *Server) directStorage(ctx context.Context, rot core.Rotation, store string) (string, error) {
	pve, cl, err := s.C.PVE(rot.Cluster)
	if err != nil {
		return "", err
	}
	srv, err := s.C.Server(rot.ServerID)
	if err != nil {
		return "", err
	}
	defer s.C.LockStorages()()
	if name, err := s.ensureStorage(ctx, pve, cl, srv, store, "", "", "", false); err == nil {
		s.C.KeepTestStorage(cl, name, "Der Wechselplatten-Satz „"+rot.Name+"“ nutzt ihn.")
		return name, nil
	} else if !errors.As(err, new(errStorageNeedsAdmin)) {
		return "", err
	}
	name := freeStorageName(ctx, pve, store, "", "")
	if err := s.registerPBSStorage(ctx, pve, cl, s.C.PBSClient(srv), srv, store, name, "", "", nil); err != nil {
		return "", err
	}
	s.C.Event("info", cl.Name, "Speicher "+name+" für die USB-Sicherung eingetragen",
		"Proxmox VE sichert über diesen Speicher direkt auf die USB-Platte "+srv.Name+" / "+store+" (Satz „"+rot.Name+"“). Steckt die Platte nicht, ist er abgeschaltet.")
	return name, nil
}

// directStorages adds the missing storages of the disks of a direct set.
func (s *Server) directStorages(ctx context.Context, rot *core.Rotation) error {
	for i, d := range rot.Disks {
		if d.Storage != "" {
			continue
		}
		name, err := s.directStorage(ctx, *rot, d.Store)
		if err != nil {
			return fmt.Errorf("Platte %s in Proxmox VE eintragen: %w", d.Label, err)
		}
		rot.Disks[i].Storage = name
	}
	return nil
}

// snapshotKey returns the key fingerprint of an encrypted backup ("" when not encrypted or
// unknown – then the restore runs as before and Proxmox VE reports a missing key itself).
func (s *Server) snapshotKey(ctx context.Context, srv core.PBSServer, store, ns, typ, id string, t int64) string {
	snaps, err := s.C.PBSClient(srv).Snapshots(ctx, store, ns)
	if err != nil {
		return ""
	}
	for _, sn := range snaps {
		if sn.Type == typ && sn.ID == id && sn.Time == t {
			return sn.Fingerprint
		}
	}
	return ""
}

func (s *Server) deletePVEStorage(w http.ResponseWriter, r *http.Request) {
	pve, cl, err := s.C.PVE(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	var gone prox.Storage
	if list, err := pve.Storages(r.Context()); err == nil {
		for _, st := range list {
			if st.Storage == r.PathValue("storage") {
				gone = st
			}
		}
	}
	if err := pve.DeleteStorage(r.Context(), r.PathValue("storage")); err != nil {
		fail(w, err)
		return
	}
	s.C.ForgetTestStorage(cl.ID, r.PathValue("storage"))
	body := "Die Sicherungen auf dem Backup-Server bleiben erhalten. Sein Zugang für diesen Speicher ist zurückgenommen."
	// Its login on the Backup Server must not outlive the storage.
	if err := s.C.RevokeStorageToken(r.Context(), gone); err != nil {
		body = "Die Sicherungen auf dem Backup-Server bleiben erhalten. Den Zugang " + gone.Username + " dort bitte von Hand entfernen: " + err.Error()
	}
	s.C.Event("warning", cl.Name, "Backup-Speicher "+r.PathValue("storage")+" ausgetragen", body)
	ok(w)
}

func (s *Server) nodeStorages(w http.ResponseWriter, r *http.Request) {
	pve, _, err := s.C.PVE(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	list, err := pve.NodeStorages(r.Context(), r.PathValue("node"), r.URL.Query().Get("content"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"storages": list})
}

// nodeBridges lists the network bridges of a node (for restore tests on a network of their own).
func (s *Server) nodeBridges(w http.ResponseWriter, r *http.Request) {
	pve, _, err := s.C.PVE(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	list, err := pve.Bridges(r.Context(), r.PathValue("node"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"bridges": list})
}

// ---- backup jobs ----

func (s *Server) listJobs(w http.ResponseWriter, r *http.Request) {
	pve, _, err := s.C.PVE(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	jobs, err := pve.BackupJobs(r.Context())
	if err != nil {
		if prox.IsStatus(err, 403) {
			if perms, perr := pve.Permissions(r.Context()); perr == nil {
				if missing := prox.MissingPrivs(perms); len(missing) > 0 {
					cl, _ := s.C.Cluster(r.PathValue("id"))
					writeErr(w, http.StatusBadGateway, permHint(cl.TokenID, missing))
					return
				}
			}
		}
		fail(w, err)
		return
	}
	storages, _ := pve.Storages(r.Context())
	guests, _ := pve.Guests(r.Context())
	nodes, _ := pve.Nodes(r.Context())
	// The IDs of kept restore test guests the appliance excluded are not part of the choice
	// an administrator edits; they are shown apart (and added again on saving).
	type jobView struct {
		prox.BackupJob
		TestGuests []string `json:"test_guests,omitempty"`
	}
	ours := s.C.TestExcludesOf(r.PathValue("id"))
	views := make([]jobView, len(jobs))
	for i, j := range jobs {
		v := jobView{BackupJob: j}
		if ids := ours[j.ID]; len(ids) > 0 {
			var keep []string
			for _, id := range strings.Split(j.Exclude, ",") {
				switch {
				case id == "":
				case slices.Contains(ids, id):
					v.TestGuests = append(v.TestGuests, id) // only what the job really excludes
				default:
					keep = append(keep, id)
				}
			}
			v.Exclude = strings.Join(keep, ",")
		}
		views[i] = v
	}
	writeJSON(w, http.StatusOK, map[string]any{"jobs": views, "storages": storages, "guests": guests, "nodes": nodes})
}

type jobReq struct {
	Schedule      string `json:"schedule"`
	Storage       string `json:"storage"`
	Mode          string `json:"mode"`
	Selection     string `json:"selection"` // all, include, exclude
	VMIDs         string `json:"vmids"`
	Node          string `json:"node"`
	Enabled       bool   `json:"enabled"`
	Comment       string `json:"comment"`
	NotesTemplate string `json:"notes_template"`
	PruneBackups  string `json:"prune_backups"`
}

var pruneRe = regexp.MustCompile(`^(keep-(all|last|hourly|daily|weekly|monthly|yearly)=\d+)(,keep-(all|last|hourly|daily|weekly|monthly|yearly)=\d+)*$`)

func (s *Server) saveJob(w http.ResponseWriter, r *http.Request) {
	var req jobReq
	if !decode(w, r, &req) {
		return
	}
	pve, cl, err := s.C.PVE(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	req.VMIDs = strings.ReplaceAll(strings.TrimSpace(req.VMIDs), " ", "")
	errs := map[string]string{}
	if strings.TrimSpace(req.Schedule) == "" || !schedRe.MatchString(req.Schedule) {
		errs["schedule"] = "Zeitplan angeben, z. B. 21:00, mon..fri 22:30 oder sat 02:00."
	}
	if req.Storage == "" {
		errs["storage"] = "Ziel-Speicher wählen."
	}
	if req.Mode != "snapshot" && req.Mode != "suspend" && req.Mode != "stop" {
		req.Mode = "snapshot"
	}
	if req.Selection != "all" && req.Selection != "exclude" && req.Selection != "include" {
		errs["selection"] = "Auswahl treffen."
	}
	if req.Selection != "all" && !vmidListRe.MatchString(req.VMIDs) {
		errs["vmids"] = "Mindestens eine VM bzw. einen Container wählen."
	}
	if req.PruneBackups != "" && !pruneRe.MatchString(req.PruneBackups) {
		errs["prune_backups"] = "Form: keep-last=3,keep-daily=7"
	}
	if fieldErrs(w, errs) {
		return
	}
	p := prox.Params{"schedule": req.Schedule, "storage": req.Storage, "mode": req.Mode, "enabled": req.Enabled}
	var del []string
	set := func(k, v string) {
		if v == "" {
			del = append(del, k)
		} else {
			p[k] = v
		}
	}
	switch req.Selection {
	case "all":
		p["all"] = true
		del = append(del, "vmid", "exclude")
	case "exclude":
		p["all"] = true
		p["exclude"] = req.VMIDs
		del = append(del, "vmid")
	case "include":
		p["vmid"] = req.VMIDs
		del = append(del, "all", "exclude")
	}
	set("node", req.Node)
	set("comment", req.Comment)
	set("notes-template", req.NotesTemplate)
	set("prune-backups", req.PruneBackups)
	// The appliance sends the backup mails: Proxmox VE stays quiet for this job.
	if s.C.PVEMailOn(cl.ID) {
		p["notification-mode"] = "legacy-sendmail"
		del = append(del, "mailto")
	}
	job := r.PathValue("job")
	if job == "" {
		for k := range p {
			if p[k] == "" {
				delete(p, k)
			}
		}
		if req.Selection == "include" {
			delete(p, "all")
		}
		err = pve.CreateBackupJob(r.Context(), p)
	} else {
		if len(del) > 0 {
			p["delete"] = strings.Join(del, ",")
		}
		err = pve.UpdateBackupJob(r.Context(), job, p)
	}
	if err != nil {
		fail(w, err)
		return
	}
	s.C.Event("info", cl.Name, "Sicherungsjob gespeichert", req.Schedule+" → "+req.Storage)
	s.C.SyncTestExcludes(r.Context()) // kept restore test guests stay out of it
	s.C.RequestRefresh()
	ok(w)
}

func (s *Server) deleteJob(w http.ResponseWriter, r *http.Request) {
	pve, cl, err := s.C.PVE(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	if err := pve.DeleteBackupJob(r.Context(), r.PathValue("job")); err != nil {
		fail(w, err)
		return
	}
	s.C.Event("warning", cl.Name, "Sicherungsjob gelöscht", r.PathValue("job"))
	s.C.RequestRefresh()
	ok(w)
}

// runJob starts a backup job now: one vzdump per node with the guests of that node.
func (s *Server) runJob(w http.ResponseWriter, r *http.Request) {
	upids, errs, err := s.C.RunBackupJob(r.Context(), r.PathValue("id"), r.PathValue("job"))
	switch {
	case errors.Is(err, core.ErrJobNotFound):
		writeErr(w, http.StatusNotFound, err.Error())
		return
	case errors.Is(err, core.ErrJobEmpty):
		writeErr(w, http.StatusConflict, err.Error())
		return
	case err != nil:
		fail(w, err)
		return
	}
	s.C.RequestRefresh()
	writeJSON(w, http.StatusOK, map[string]any{"upids": upids, "errors": errs})
}

// permHint explains missing privileges of a PVE token with the command that fixes them.
func permHint(tokenID string, missing []string) string {
	user, _, _ := strings.Cut(tokenID, "!")
	cmd := "pveum acl modify / --tokens '" + tokenID + "' --roles Administrator"
	if user != "root@pam" {
		// A token never has more rights than its user.
		cmd = "pveum acl modify / --users '" + user + "' --roles Administrator && " + cmd
	}
	return "Dem Token fehlen Rechte in Proxmox VE (" + strings.Join(missing, ", ") + "). Er sieht sonst keine VMs und Jobs. " +
		"Auf einem Knoten ausführen: " + cmd + " – ein Token hat nie mehr Rechte als sein Benutzer."
}

// ---- guests ----

// guests lists all guests with their backups and their backup chain (backup → second server →
// USB disk → restore test).
func (s *Server) guests(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	var perms []string
	var wg sync.WaitGroup
	var mu sync.Mutex
	clusters, _ := s.C.Clusters()
	for _, cl := range clusters {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if p, err := s.C.PVEClient(cl).Permissions(ctx); err == nil {
				if missing := prox.MissingPrivs(p); len(missing) > 0 {
					mu.Lock()
					perms = append(perms, cl.Name+": "+permHint(cl.TokenID, missing))
					mu.Unlock()
				}
			}
		}()
	}
	out, errs := s.C.Coverage(ctx)
	if ctx.Err() == nil {
		// The overview counts from the stored summary: keep it in step with this page.
		s.C.SaveCoverageSummary(out)
	}
	wg.Wait()
	writeJSON(w, http.StatusOK, map[string]any{"guests": out, "errors": append(errs, perms...)})
}

func (s *Server) backupGuest(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Cluster string `json:"cluster"`
		Node    string `json:"node"`
		VMID    int    `json:"vmid"`
		Storage string `json:"storage"`
		Mode    string `json:"mode"`
		Notes   string `json:"notes"`
	}
	if !decode(w, r, &req) {
		return
	}
	if req.Storage == "" {
		fieldErrs(w, map[string]string{"storage": "Ziel-Speicher wählen."})
		return
	}
	pve, cl, err := s.C.PVE(req.Cluster)
	if err != nil {
		fail(w, err)
		return
	}
	if req.Mode == "" {
		req.Mode = "snapshot"
	}
	upid, err := pve.Vzdump(r.Context(), req.Node, prox.Params{"vmid": req.VMID, "storage": req.Storage, "mode": req.Mode, "notes-template": prox.EmptyNil(req.Notes)})
	if err != nil {
		fail(w, err)
		return
	}
	s.C.Event("info", cl.Name, fmt.Sprintf("Sicherung von %d gestartet", req.VMID), "Ziel: "+req.Storage)
	s.C.RequestRefresh()
	writeJSON(w, http.StatusOK, map[string]any{"upid": upid, "source": "pve:" + cl.ID})
}

func (s *Server) guestSnapshots(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	pbs, _, err := s.C.PBS(q.Get("pbs"))
	if err != nil {
		fail(w, err)
		return
	}
	snaps, err := pbs.Snapshots(r.Context(), q.Get("store"), q.Get("ns"))
	if err != nil {
		fail(w, err)
		return
	}
	out := []prox.Snapshot{}
	for _, sn := range snaps {
		if sn.Type == q.Get("type") && sn.ID == q.Get("bid") {
			out = append(out, sn)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Time > out[j].Time })
	writeJSON(w, http.StatusOK, map[string]any{"snapshots": out})
}

func (s *Server) pveStorageEntry(ctx context.Context, pve *prox.PVE, srv core.PBSServer, store string) (prox.Storage, error) {
	storages, err := pve.Storages(ctx)
	if err != nil {
		return prox.Storage{}, err
	}
	for _, st := range storages {
		if st.Type != "pbs" || st.Datastore != store {
			continue
		}
		if m, ok := s.matchServer(st); ok && m.ID == srv.ID {
			return st, nil
		}
	}
	return prox.Storage{}, nil
}

// readAccess makes sure the PBS login of a PVE storage may read every backup of its
// namespace, not only its own (USB copies and sync jobs belong to the job). Storages added
// before the appliance granted DatastoreReader get it here, once per process. Only tokens the
// appliance created get the right, and only on the namespace it recorded for them: usable is
// false when the storage now names another one (then it must not be used for this namespace).
func (s *Server) readAccess(ctx context.Context, srv core.PBSServer, store, ns, authID string) (usable bool, err error) {
	if !strings.HasPrefix(authID, core.ApplianceStorageUser+"!") {
		return true, nil // other logins read what they were given by hand
	}
	if s.Demo && ctx.Value(noStorageCreate{}) != nil {
		return true, nil // looking at a backup grants nothing
	}
	key := srv.ID + "|" + store + "|" + ns + "|" + authID
	s.limMu.Lock()
	done := s.granted[key]
	s.limMu.Unlock()
	if done {
		return true, nil
	}
	match, err := s.C.GrantRecordedRead(ctx, srv, store, ns, authID)
	if err != nil || !match {
		return false, err
	}
	s.limMu.Lock()
	s.granted[key] = true
	s.limMu.Unlock()
	return true, nil
}

// backupVolume identifies one backup as Proxmox VE volume (storage:backup/vm/100/<time>).
type backupVolume struct {
	pve     *prox.PVE
	cluster core.PVECluster
	node    string
	storage string
	volume  string
	typ     string // vm, ct
	id      string
	time    int64
}

var (
	vmidRe   = regexp.MustCompile(`^[1-9][0-9]{0,9}$`)
	hostIDRe = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9._-]*$`)
)

// validBackupID checks type and ID of a backup group before they go into a volume name: a
// guest has a number, a host backup a host name.
func validBackupID(typ, id string) bool {
	switch typ {
	case "vm", "ct":
		return vmidRe.MatchString(id)
	case "host":
		return len(id) <= 64 && hostIDRe.MatchString(id)
	}
	return false
}

// resolveVolume reads cluster, pbs, store, type, bid, time (and optionally node) from the query.
func (s *Server) resolveVolume(w http.ResponseWriter, r *http.Request) (*backupVolume, bool) {
	q := r.URL.Query()
	pve, cl, err := s.C.PVE(q.Get("cluster"))
	if err != nil {
		fail(w, err)
		return nil, false
	}
	srv, err := s.C.Server(q.Get("pbs"))
	if err != nil {
		fail(w, err)
		return nil, false
	}
	t, _ := strconv.ParseInt(q.Get("time"), 10, 64)
	typ, id := q.Get("type"), q.Get("bid")
	if !validBackupID(typ, id) || t == 0 {
		writeErr(w, http.StatusBadRequest, "Sicherung nicht angegeben.")
		return nil, false
	}
	// The backup of the appliance VM holds the appliance's database (all access tokens) and
	// its SSH key: like host backups, it is for administrators only.
	if typ == "vm" && currentUser(r).Role != "admin" {
		if vmid, err := strconv.Atoi(id); err == nil && s.C.IsSelfVM(r.Context(), vmid) {
			writeErr(w, http.StatusForbidden, "Diese Sicherung ist die der Appliance selbst und enthält ihre Zugangsdaten – nur für Administratoren.")
			return nil, false
		}
	}
	node := q.Get("node")
	if node == "" {
		nodes, err := pve.Nodes(r.Context())
		if err != nil {
			fail(w, err)
			return nil, false
		}
		for _, n := range nodes {
			if n.Status == "online" || n.Status == "" {
				node = n.Node
				break
			}
		}
		if node == "" {
			writeErr(w, http.StatusBadGateway, "Kein Knoten von „"+cl.Name+"“ ist online.")
			return nil, false
		}
	}
	var storage string
	if typ == "host" && q.Get("storage") != "" {
		// A host backup of a node is read through the storage that wrote it (its namespace and
		// key). A Linux server writes with a token of its own: its backups are read like a
		// guest's, through a storage for their datastore and namespace.
		storage, err = s.hostStorage(r.Context(), pve, srv, q.Get("store"), q.Get("storage"))
	} else {
		ns := q.Get("ns")
		storage, err = s.ensureStorageFor(r, pve, cl, srv, q.Get("store"), ns, s.snapshotKey(r.Context(), srv, q.Get("store"), ns, typ, id, t), node)
	}
	if err != nil {
		fail(w, storageErr(err, q.Get("store"), cl.Name))
		return nil, false
	}
	return &backupVolume{pve: pve, cluster: cl, node: node, storage: storage, typ: typ, id: id, time: t,
		volume: fmt.Sprintf("%s:backup/%s/%s/%s", storage, typ, id, time.Unix(t, 0).UTC().Format("2006-01-02T15:04:05Z"))}, true
}

// hostStorage checks that a PBS storage of the cluster points to the datastore.
func (s *Server) hostStorage(ctx context.Context, pve *prox.PVE, srv core.PBSServer, store, name string) (string, error) {
	storages, err := pve.Storages(ctx)
	if err != nil {
		return "", err
	}
	for _, st := range storages {
		if st.Storage == name && st.Type == "pbs" && st.Datastore == store {
			if m, ok := s.matchServer(st); ok && m.ID == srv.ID {
				return st.Storage, nil
			}
		}
	}
	return "", fmt.Errorf("Speicher „%s“ zeigt nicht auf %s", name, store)
}

var b64PathRe = regexp.MustCompile(`^[A-Za-z0-9+/=_-]*$`)

// restoreFiles lists a directory inside a backup.
func (s *Server) restoreFiles(w http.ResponseWriter, r *http.Request) {
	v, good := s.resolveVolume(w, r)
	if !good {
		return
	}
	path := r.URL.Query().Get("path")
	if path == "" {
		path = base64.StdEncoding.EncodeToString([]byte("/"))
	}
	if !b64PathRe.MatchString(path) {
		writeErr(w, http.StatusBadRequest, "Ungültiger Pfad.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Minute)
	defer cancel()
	entries, err := v.pve.FileRestoreList(ctx, v.node, v.storage, v.volume, path)
	if err != nil {
		fail(w, fmt.Errorf("Dateien der Sicherung nicht lesbar: %w", err))
		return
	}
	if entries == nil {
		entries = []prox.FileEntry{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"entries": entries, "node": v.node, "storage": v.storage, "volume": v.volume})
}

// restoreDownload streams a file (or a folder as zip) out of a backup to the browser.
func (s *Server) restoreDownload(w http.ResponseWriter, r *http.Request) {
	v, good := s.resolveVolume(w, r)
	if !good {
		return
	}
	q := r.URL.Query()
	path := q.Get("path")
	if path == "" || !b64PathRe.MatchString(path) {
		writeErr(w, http.StatusBadRequest, "Ungültiger Pfad.")
		return
	}
	isDir := q.Get("dir") == "1"
	resp, err := v.pve.FileRestoreDownload(r.Context(), v.node, v.storage, v.volume, path, false)
	if err != nil {
		fail(w, fmt.Errorf("Download aus der Sicherung fehlgeschlagen: %w", err))
		return
	}
	defer resp.Body.Close()
	name := strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`/\"`, r) {
			return '_'
		}
		return r
	}, q.Get("name"))
	if name == "" {
		name = "wiederherstellung"
	}
	if isDir {
		name += ".zip"
	}
	// The content comes from inside a guest: never let the browser show or run it.
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'")
	w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+url.PathEscape(name))
	if cl := resp.Header.Get("Content-Length"); cl != "" {
		w.Header().Set("Content-Length", cl)
	}
	w.Header().Set("Cache-Control", "no-store")
	n, _ := io.Copy(w, resp.Body)
	raw, _ := base64.StdEncoding.DecodeString(path)
	s.C.Event("info", v.cluster.Name, "Dateien wiederhergestellt: "+name,
		fmt.Sprintf("%s %s, Sicherung vom %s: %s (%s) heruntergeladen von %s.", strings.ToUpper(v.typ), v.id,
			time.Unix(v.time, 0).Format("02.01.2006 15:04"), string(raw), core.HumanSize(n), currentUser(r).Username))
}

func (s *Server) restore(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Cluster string `json:"cluster"`
		Node    string `json:"node"`
		PBS     string `json:"pbs"`
		Store   string `json:"store"`
		NS      string `json:"ns"`   // namespace of the backup
		Type    string `json:"type"` // vm, ct
		ID      string `json:"bid"`
		Time    int64  `json:"time"`
		VMID    int    `json:"vmid"`
		Storage string `json:"storage"`
		Start   bool   `json:"start"`
		Replace bool   `json:"replace"` // overwrite the original guest
		Confirm string `json:"confirm"` // its ID typed again
		Live    bool   `json:"live"`    // VMs: start at once, restore in the background
	}
	if !decode(w, r, &req) {
		return
	}
	pve, cl, err := s.C.PVE(req.Cluster)
	if err != nil {
		fail(w, err)
		return
	}
	srv, err := s.C.Server(req.PBS)
	if err != nil {
		fail(w, err)
		return
	}
	ctx := r.Context()
	if req.Type != "vm" && req.Type != "ct" || !validBackupID(req.Type, req.ID) || req.Time <= 0 {
		writeErr(w, http.StatusBadRequest, "Sicherung nicht angegeben.")
		return
	}
	errs := map[string]string{}
	if req.Node == "" {
		errs["node"] = "Ziel-Knoten wählen."
	}
	if req.Storage == "" {
		errs["storage"] = "Ziel-Speicher für die Disks wählen."
	}
	if req.Replace {
		req.VMID, _ = strconv.Atoi(req.ID)
		if req.Confirm != req.ID {
			errs["confirm"] = "Zur Bestätigung die ID " + req.ID + " eintippen."
		}
	} else if req.VMID < 100 {
		errs["vmid"] = "Neue ID ab 100."
	}
	if req.Live && req.Type != "vm" {
		req.Live = false
	}
	if fieldErrs(w, errs) {
		return
	}
	guests, err := pve.Guests(ctx)
	if err != nil {
		fail(w, err)
		return
	}
	for _, g := range guests {
		if g.VMID != req.VMID {
			continue
		}
		if !req.Replace {
			fieldErrs(w, map[string]string{"vmid": fmt.Sprintf("Die ID %d ist schon vergeben (%s).", g.VMID, g.Name)})
			return
		}
		if g.Status == "running" {
			writeErr(w, http.StatusConflict, fmt.Sprintf("%d %s läuft noch. Zum Ersetzen bitte zuerst in Proxmox herunterfahren.", g.VMID, g.Name))
			return
		}
		if g.Node != req.Node {
			writeErr(w, http.StatusConflict, fmt.Sprintf("%d %s liegt auf Knoten %s – zum Ersetzen diesen Knoten als Ziel wählen.", g.VMID, g.Name, g.Node))
			return
		}
	}
	pveStore, err := s.ensureStorageFor(r, pve, cl, srv, req.Store, req.NS, s.snapshotKey(ctx, srv, req.Store, req.NS, req.Type, req.ID, req.Time), req.Node)
	if err != nil {
		fail(w, storageErr(err, req.Store, cl.Name))
		return
	}
	archive := fmt.Sprintf("%s:backup/%s/%s/%s", pveStore, req.Type, req.ID, time.Unix(req.Time, 0).UTC().Format("2006-01-02T15:04:05Z"))
	typ := "qemu"
	if req.Type == "ct" {
		typ = "lxc"
	}
	upid, err := pve.Restore(ctx, req.Node, typ, req.VMID, archive, req.Storage, prox.RestoreOptions{Start: req.Start, Force: req.Replace, Live: req.Live})
	if err != nil {
		fail(w, err)
		return
	}
	what := fmt.Sprintf("Wiederherstellung als %d gestartet", req.VMID)
	sev := "info"
	if req.Replace {
		what, sev = fmt.Sprintf("%d wird aus der Sicherung ersetzt", req.VMID), "warning"
	}
	s.C.Event(sev, cl.Name, what, archive+" (von "+currentUser(r).Username+")")
	s.C.RequestRefresh()
	writeJSON(w, http.StatusOK, map[string]any{"upid": upid, "source": "pve:" + cl.ID})
}

func (s *Server) getPVEMail(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	st, err := s.C.PVEMailState(ctx, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	// The recipients are part of the settings, which only administrators see.
	if currentUser(r).Role != "admin" {
		st.ApplianceTo = ""
		for i := range st.Jobs {
			st.Jobs[i].MailTo = ""
		}
	}
	writeJSON(w, http.StatusOK, st)
}

func (s *Server) putPVEMail(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Appliance bool `json:"appliance"`
	}
	if !decode(w, r, &req) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	st, err := s.C.SetPVEMail(ctx, r.PathValue("id"), req.Appliance)
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, st)
}
