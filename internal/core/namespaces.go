package core

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/prox"
)

// Namespaces of a datastore: a list with what lies in each one and who uses it, creating new
// ones and deleting those that are empty and unused. Backups are never deleted here.

// NSUse is something that writes into or reads from a namespace.
type NSUse struct {
	// Kind: pve (Proxmox VE storage), restoretest, sync (copy job), rotation, archive, linux,
	// selfbackup.
	Kind  string `json:"kind"`
	Label string `json:"label"`
}

// NamespaceInfo is one namespace of a datastore ("" = the root namespace).
type NamespaceInfo struct {
	NS        string  `json:"ns"`
	Groups    int     `json:"groups"`    // backup groups directly in it
	Snapshots int     `json:"snapshots"` // backups directly in it
	Size      int64   `json:"size"`      // logical size of these backups
	Uses      []NSUse `json:"uses"`
	Deletable bool    `json:"deletable"`
	Reason    string  `json:"reason,omitempty"` // why it cannot be deleted
}

// DatastoreNamespaces is the namespace list of a datastore.
type DatastoreNamespaces struct {
	Mounted    bool            `json:"mounted"` // false: a USB disk that is not plugged in
	Namespaces []NamespaceInfo `json:"namespaces"`
	// Unknown are sources that could not be read: their uses may be missing, so nothing can
	// be deleted until they answer again.
	Unknown []string `json:"unknown,omitempty"`
}

// Rules of Proxmox Backup Server for namespace names: each level starts with a letter, digit
// or _, then letters, digits, . _ -; at most 7 levels. 31 characters per level is the limit
// the appliance keeps (also for the per-cluster namespaces, see clusterNamespace).
const (
	MaxNSDepth   = 7
	MaxNSNameLen = 31
)

var nsNameRe = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9._-]*$`)

// nsMu keeps creating and deleting namespaces apart: the check before a delete must still
// hold when it runs.
var nsMu sync.Mutex

// RefusedError is a namespace operation the appliance does not do, with the German reason.
type RefusedError struct{ Reason string }

func (e RefusedError) Error() string { return e.Reason }

// nsLess orders namespaces as a tree: parents before their children, siblings by name.
func nsLess(a, b string) bool {
	if a == "" || b == "" {
		return a == "" && b != ""
	}
	return slices.Compare(strings.Split(a, "/"), strings.Split(b, "/")) < 0
}

// nsBelow reports whether ns is top or lies below it.
func nsBelow(ns, top string) bool {
	return ns == top || top == "" || strings.HasPrefix(ns, top+"/")
}

// storeMounted reports whether a datastore can be read: false only for a removable datastore
// whose disk is not plugged in.
func storeMounted(ctx context.Context, pbs *prox.PBS, store string) bool {
	us, err := pbs.Usage(ctx)
	if err != nil {
		return true // the listing itself tells
	}
	for _, u := range us {
		if u.Store == store {
			return u.MountStatus != "notmounted"
		}
	}
	return true
}

// ListNamespaces lists the namespaces of a datastore with their backups and users.
func (c *Core) ListNamespaces(ctx context.Context, srv PBSServer, store string) (DatastoreNamespaces, error) {
	pbs := c.PBSClient(srv)
	if !storeMounted(ctx, pbs, store) {
		return DatastoreNamespaces{Mounted: false, Namespaces: []NamespaceInfo{}}, nil
	}
	nss, err := pbs.Namespaces(ctx, store)
	if prox.IsStatus(err, http.StatusNotFound) && ctx.Err() == nil {
		nss, err = []string{""}, nil // a Backup Server without namespaces
	}
	if err != nil {
		return DatastoreNamespaces{}, err
	}
	snaps, err := pbs.AllSnapshots(ctx, store)
	if err != nil {
		return DatastoreNamespaces{}, err
	}
	type content struct {
		groups map[string]bool
		snaps  int
		size   int64
	}
	in := map[string]*content{}
	for _, ns := range nss {
		in[ns] = &content{groups: map[string]bool{}}
	}
	for _, sn := range snaps {
		x := in[sn.NS]
		if x == nil { // created since the namespaces were listed
			x = &content{groups: map[string]bool{}}
			in[sn.NS] = x
		}
		x.groups[sn.Type+"/"+sn.ID] = true
		x.snaps++
		x.size += sn.Size
	}
	uses, unknown := c.namespaceUses(ctx, srv, store)
	out := DatastoreNamespaces{Mounted: true, Unknown: unknown}
	for ns, x := range in {
		u := uses[ns]
		if u == nil {
			u = []NSUse{}
		}
		out.Namespaces = append(out.Namespaces, NamespaceInfo{NS: ns, Groups: len(x.groups), Snapshots: x.snaps, Size: x.size, Uses: u})
	}
	sort.Slice(out.Namespaces, func(i, j int) bool { return nsLess(out.Namespaces[i].NS, out.Namespaces[j].NS) })
	for i := range out.Namespaces {
		n := &out.Namespaces[i]
		n.Reason = deleteRefusal(n.NS, out.Namespaces, uses, unknown)
		n.Deletable = n.Reason == ""
	}
	return out, nil
}

// deleteRefusal says why a namespace cannot be deleted ("" = it can): the root, the
// appliance's own namespace, backups in it or below it, a user of it or of one below it, or
// a source that could not be asked.
func deleteRefusal(ns string, all []NamespaceInfo, uses map[string][]NSUse, unknown []string) string {
	switch {
	case ns == "":
		return "Die Wurzel des Datastores bleibt immer."
	case IsSelfBackupNS(ns):
		return "Gehört der Sicherung der Appliance."
	}
	own, below := 0, 0
	var where []string
	for _, n := range all {
		switch {
		case n.NS == ns:
			own += n.Snapshots
		case nsBelow(n.NS, ns) && n.Snapshots > 0:
			below += n.Snapshots
			where = append(where, n.NS)
		}
	}
	if own > 0 {
		return "Enthält " + countText(own, "Sicherung", "Sicherungen") + "."
	}
	if below > 0 {
		verb := "liegen "
		if below == 1 {
			verb = "liegt "
		}
		return "Darunter " + verb + countText(below, "Sicherung", "Sicherungen") + " (in " + strings.Join(where, ", ") + ")."
	}
	var names []string
	for _, u := range uses[ns] {
		names = append(names, u.Label)
	}
	if len(names) > 0 {
		return "Wird benutzt von: " + strings.Join(names, "; ") + "."
	}
	var subs []string
	for x, us := range uses {
		if x != ns && nsBelow(x, ns) && len(us) > 0 {
			for _, u := range us {
				subs = append(subs, x+" von "+u.Label)
			}
		}
	}
	if len(subs) > 0 {
		sort.Strings(subs)
		return "Darunter benutzt: " + strings.Join(subs, "; ") + "."
	}
	if len(unknown) > 0 {
		return "Nicht prüfbar, ob ihn jemand benutzt: " + strings.Join(unknown, "; ") + "."
	}
	return ""
}

func countText(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return strconv.Itoa(n) + " " + many
}

// namespaceUses collects who uses which namespace of a datastore: Proxmox VE storages (also
// those of restore tests), copy jobs on any connected Backup Server, rotation sets, archive
// disks being copied, Linux servers and the appliance's own backup. unknown lists the
// sources that did not answer.
func (c *Core) namespaceUses(ctx context.Context, srv PBSServer, store string) (map[string][]NSUse, []string) {
	uses := map[string][]NSUse{}
	add := func(ns string, u NSUse) {
		ns = strings.Trim(ns, "/")
		if !slices.Contains(uses[ns], u) {
			uses[ns] = append(uses[ns], u)
		}
	}
	var unknown []string
	add(SelfBackupNS, NSUse{Kind: "selfbackup", Label: "Sicherung der Appliance"})

	// Proxmox VE storages, read from the storage configuration of each cluster.
	clusters, err := c.Clusters()
	if err != nil {
		unknown = append(unknown, "Proxmox VE: "+err.Error())
	}
	names := map[string]string{}
	for _, cl := range clusters {
		names[cl.ID] = cl.Name
	}
	tests := map[string]bool{}
	for _, t := range c.TestStorages() {
		tests[t.Cluster+"/"+t.Storage] = true
	}
	failed := map[string]bool{}
	for _, cl := range clusters {
		cctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		sts, err := c.PVEClient(cl).Storages(cctx)
		cancel()
		if err != nil {
			failed[cl.ID] = true
			unknown = append(unknown, "Proxmox VE „"+cl.Name+"“ nicht erreichbar")
			continue
		}
		for _, st := range sts {
			if st.Type != "pbs" || st.Datastore != store {
				continue
			}
			if m, ok := c.MatchServer(st); !ok || m.ID != srv.ID {
				continue
			}
			if tests[cl.ID+"/"+st.Storage] {
				add(st.Namespace, NSUse{Kind: "restoretest", Label: "Restore-Test: Speicher " + st.Storage + " in Proxmox VE „" + cl.Name + "“"})
				continue
			}
			label := "Proxmox VE „" + cl.Name + "“: Speicher " + st.Storage
			if st.Disable != 0 {
				label += " (abgeschaltet)"
			}
			add(st.Namespace, NSUse{Kind: "pve", Label: label})
		}
	}
	// For a cluster that did not answer: what the appliance wrote down when it added storages.
	for _, g := range c.storageGrants() {
		if g.Server == srv.ID && g.Store == store && g.Cluster != "" && failed[g.Cluster] {
			add(g.NS, NSUse{Kind: "pve", Label: "Proxmox VE „" + orStr(names[g.Cluster], g.Cluster) + "“: Speicher " + g.Storage + " (laut Aufzeichnung)"})
		}
	}
	for _, t := range c.TestStorages() {
		if t.PBS == srv.ID && t.Store == store && failed[t.Cluster] {
			add(t.NS, NSUse{Kind: "restoretest", Label: "Restore-Test: Speicher " + t.Storage + " in Proxmox VE „" + orStr(names[t.Cluster], t.Cluster) + "“"})
		}
	}

	// Copy jobs (sync jobs, pull and push) on every connected Backup Server.
	servers, err := c.Servers()
	if err != nil {
		unknown = append(unknown, "Backup-Server: "+err.Error())
	}
	for _, x := range servers {
		pbs := c.PBSClient(x)
		cctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		jobs, err := pbs.Jobs(cctx, "sync")
		var remotes []prox.Remote
		if err == nil && slices.ContainsFunc(jobs, func(j prox.Job) bool { return j.Remote != "" && j.RemoteStore == store }) {
			remotes, err = pbs.Remotes(cctx)
		}
		cancel()
		if err != nil {
			unknown = append(unknown, "Backup-Server „"+x.Name+"“ nicht erreichbar")
			continue
		}
		for _, j := range jobs {
			local, other := "Ziel", "Quelle"
			if j.Direction == "push" {
				local, other = "Quelle", "Ziel"
			}
			label := "Kopierjob " + j.ID
			if x.ID != srv.ID {
				label += " auf " + x.Name
			}
			if x.ID == srv.ID && j.Store == store {
				add(j.NS, NSUse{Kind: "sync", Label: label + " (" + local + ")"})
			}
			at := x.ID
			if j.Remote != "" {
				at = remoteServer(remotes, j.Remote, servers)
			}
			if at == srv.ID && j.RemoteStore == store {
				add(j.RemoteNS, NSUse{Kind: "sync", Label: label + " (" + other + ")"})
			}
		}
	}

	if rots, err := c.Rotations(); err == nil {
		for _, r := range rots {
			if !r.Direct() && r.SourceServer == srv.ID && r.SourceStore == store {
				add(r.SourceNS, NSUse{Kind: "rotation", Label: "Wechselplatten-Satz „" + r.Name + "“ (Quelle)"})
			}
			for _, d := range r.Disks {
				if r.ServerID == srv.ID && d.Store == store {
					add("", NSUse{Kind: "rotation", Label: "Wechselplatten-Satz „" + r.Name + "“: Platte " + d.Label})
				}
			}
		}
	} else {
		unknown = append(unknown, "Wechselplatten-Sätze: "+err.Error())
	}
	if archs, err := c.Archives(); err == nil {
		for _, a := range archs {
			// the source only while a copy runs; a finished archive reads nothing from it
			if a.Status == "running" && !a.Imported && a.SourceServer == srv.ID && a.SourceStore == store {
				add(a.SourceNS, NSUse{Kind: "archive", Label: "Archiv-Platte „" + a.Name + "“ (Quelle, Kopie läuft)"})
			}
			if a.ServerID == srv.ID && a.Store == store {
				add("", NSUse{Kind: "archive", Label: "Archiv-Platte „" + a.Name + "“"})
			}
		}
	} else {
		unknown = append(unknown, "Archiv-Platten: "+err.Error())
	}
	if lss, err := c.LinuxServers(); err == nil {
		for _, ls := range lss {
			if ls.Server == srv.ID && ls.Store == store {
				add(ls.NS, NSUse{Kind: "linux", Label: "Linux-Server „" + ls.Name + "“"})
			}
		}
	} else {
		unknown = append(unknown, "Linux-Server: "+err.Error())
	}
	return uses, unknown
}

// remoteServer finds the connected Backup Server a remote of a sync job points to ("" = none):
// by the name the appliance gives its remotes (pk95-<server>), else by the address or the
// certificate of the remote.
func remoteServer(remotes []prox.Remote, name string, servers []PBSServer) string {
	for _, s := range servers {
		if name == JobID("pk95", s.ID) {
			return s.ID
		}
	}
	i := slices.IndexFunc(remotes, func(r prox.Remote) bool { return r.Name == name })
	if i < 0 {
		return ""
	}
	r := remotes[i]
	for _, s := range servers {
		if r.Host != "" && (r.Host == s.Address() || r.Host == s.Host) {
			return s.ID
		}
	}
	if fp := prox.NormalizeFingerprint(r.Fingerprint); fp != "" {
		for _, s := range servers {
			if fp == prox.NormalizeFingerprint(s.Fingerprint) {
				return s.ID
			}
		}
	}
	return ""
}

func orStr(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

// ValidateNamespace checks the name of a new namespace below parent and returns the full
// path, or the problems per field (name, parent).
func ValidateNamespace(parent, name string) (string, map[string]string) {
	errs := map[string]string{}
	parent = strings.Trim(strings.TrimSpace(parent), "/")
	name = strings.TrimSpace(name)
	switch {
	case name == "":
		errs["name"] = "Bitte einen Namen eingeben."
	case strings.Contains(name, "/"):
		errs["name"] = "Ohne / – die Ebene darüber unter „Liegt in“ wählen."
	case len(name) > MaxNSNameLen:
		errs["name"] = fmt.Sprintf("Höchstens %d Zeichen.", MaxNSNameLen)
	case !nsNameRe.MatchString(name):
		errs["name"] = "Nur Buchstaben (ohne Umlaute), Ziffern und - . _ – am Anfang ein Buchstabe, eine Ziffer oder _."
	}
	full := name
	if parent != "" {
		full = parent + "/" + name
	}
	if len(errs) == 0 {
		switch {
		case len(strings.Split(full, "/")) > MaxNSDepth:
			errs["parent"] = fmt.Sprintf("Höchstens %d Ebenen – hier wäre es die %d.", MaxNSDepth, len(strings.Split(full, "/")))
		case IsSelfBackupNS(full):
			errs["name"] = "Dieser Namespace gehört der Sicherung der Appliance."
		}
	}
	return full, errs
}

// CreateNamespace adds a namespace below parent ("" = the root). The parent must exist, the
// name must be free.
func (c *Core) CreateNamespace(ctx context.Context, srv PBSServer, store, parent, name string) (string, map[string]string, error) {
	full, errs := ValidateNamespace(parent, name)
	if len(errs) > 0 {
		return "", errs, nil
	}
	parent = strings.Trim(strings.TrimSpace(parent), "/")
	nsMu.Lock()
	defer nsMu.Unlock()
	pbs := c.PBSClient(srv)
	if !storeMounted(ctx, pbs, store) {
		return "", nil, RefusedError{"Die Platte von " + store + " ist nicht eingehängt."}
	}
	have, err := pbs.Namespaces(ctx, store)
	if err != nil {
		return "", nil, err
	}
	switch {
	case parent != "" && !slices.Contains(have, parent):
		return "", map[string]string{"parent": "Den Namespace „" + parent + "“ gibt es nicht (mehr)."}, nil
	case slices.Contains(have, full):
		return "", map[string]string{"name": "Den Namespace „" + full + "“ gibt es in " + store + " schon."}, nil
	}
	if err := pbs.CreateNamespace(ctx, store, full); err != nil {
		return "", nil, err
	}
	return full, nil, nil
}

// DeleteNamespace removes a namespace that is empty (also below it) and that nothing uses.
// Backups are never deleted: the Backup Server is asked without delete-groups and refuses
// a namespace that holds a backup after all.
func (c *Core) DeleteNamespace(ctx context.Context, srv PBSServer, store, ns string) error {
	ns = strings.Trim(strings.TrimSpace(ns), "/")
	if ns == "" {
		return RefusedError{"Die Wurzel des Datastores bleibt immer."}
	}
	if IsSelfBackupNS(ns) {
		return RefusedError{"Der Namespace " + ns + " gehört der Sicherung der Appliance."}
	}
	nsMu.Lock()
	defer nsMu.Unlock()
	list, err := c.ListNamespaces(ctx, srv, store)
	if err != nil {
		return err
	}
	if !list.Mounted {
		return RefusedError{"Die Platte von " + store + " ist nicht eingehängt."}
	}
	i := slices.IndexFunc(list.Namespaces, func(n NamespaceInfo) bool { return n.NS == ns })
	if i < 0 {
		return RefusedError{"Den Namespace „" + ns + "“ gibt es in " + store + " nicht (mehr)."}
	}
	if r := list.Namespaces[i].Reason; r != "" {
		return RefusedError{"Namespace „" + ns + "“ bleibt: " + r}
	}
	if err := c.PBSClient(srv).DeleteNamespace(ctx, store, ns); err != nil {
		return fmt.Errorf("Backup-Server: %w", err)
	}
	return nil
}

// IsRefused reports whether err is a refusal of the appliance (not a failure of the server).
func IsRefused(err error) bool {
	var r RefusedError
	return errors.As(err, &r)
}
