package core

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"path"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

// Linux servers: physical machines, root servers and NAS boxes with Debian or Ubuntu are backed
// up like the nodes of Proxmox VE (see hostbackup.go): once a day the appliance logs in as root
// over SSH and runs proxmox-backup-client there. Unlike a node, such a server has no login for
// the Backup Server of its own. The appliance makes one API token per server
// (pk95-hosts@pbs!lx-<id>) that may only back up into the chosen datastore and namespace
// (DatastoreBackup: it reads nothing but the server's own backups). The secret stays in the
// appliance and reaches the server only through the standard input of the SSH session – never
// in a command line, never in a file there. The group is host/<id>.
// A connected Backup Server with SSH access is backed up the same way: its configuration, with
// its SSH access, preferably onto another Backup Server (LinuxPreset).

const (
	KindLinuxServer = "linuxserver"
	// LinuxHostsUser is the PBS user whose tokens the appliance creates for Linux servers.
	LinuxHostsUser = "pk95-hosts@pbs"

	linuxStateSetting  = "linuxserver-state"
	linuxTokenSetting  = "linuxserver-tokens"
	linuxSchedSetting  = "linuxserver-sched"
	linuxCheckMarker   = "# pk95-linuxcheck"
	linuxInstallMarker = "# pk95-linuxinstall"
	linuxBackupMarker  = "# pk95-linuxbackup"
	linuxTimeStd       = "01:30"
	linuxSource        = "Linux-Server"
	linuxInstallLimit  = 10 * time.Minute
	linuxCheckLimit    = time.Minute
)

// LinuxDefaultPaths are the folders a new Linux server backs up.
var LinuxDefaultPaths = []string{"/etc", "/root", "/home", "/var/www", "/srv", "/opt"}

// LinuxPBSPaths are the folders of a Backup Server's configuration (datastores, users, jobs,
// network, mount units of its disks).
var LinuxPBSPaths = []string{"/etc/proxmox-backup", "/etc/network", "/etc/systemd/system"}

// LinuxServer is a Linux machine the appliance backs up.
type LinuxServer struct {
	ID       string   `json:"id"` // also the backup ID: group host/<id>
	Name     string   `json:"name"`
	Host     string   `json:"host,omitempty"`
	Port     int      `json:"port,omitempty"`
	PBS      string   `json:"pbs,omitempty"` // a Backup Server of the appliance: its SSH access is used
	Server   string   `json:"server"`        // target Backup Server
	Store    string   `json:"store"`
	NS       string   `json:"ns,omitempty"`
	Paths    []string `json:"paths"`
	Excludes []string `json:"excludes,omitempty"`
	Time     string   `json:"time"` // daily, HH:MM
	Keep     int      `json:"keep"`
	Enabled  bool     `json:"enabled"`
}

// LinuxState is the result of the last backups and checks of a Linux server.
type LinuxState struct {
	HostKey   string   `json:"host_key,omitempty"`
	LastRun   int64    `json:"last_run"`
	LastOK    int64    `json:"last_ok"`
	LastError string   `json:"last_error,omitempty"`
	Duration  int64    `json:"duration"`
	Tries     int      `json:"tries"`
	Reported  bool     `json:"reported,omitempty"` // the failure was announced
	Skipped   []string `json:"skipped,omitempty"`  // folders the server does not have
	OS        string   `json:"os,omitempty"`
	Client    string   `json:"client,omitempty"` // version of proxmox-backup-client ("" = none found)
	CheckedAt int64    `json:"checked_at,omitempty"`
}

// linuxToken is the login of a server on its Backup Server, with what it was granted.
type linuxToken struct {
	Server string `json:"server"`
	Store  string `json:"store"`
	NS     string `json:"ns,omitempty"`
	Token  string `json:"token"`
	Secret string `json:"secret"`
}

type linuxRuntime struct {
	mu   sync.Mutex // state and token settings
	busy map[string]bool
}

// LinuxServers lists the Linux servers by name.
func (c *Core) LinuxServers() ([]LinuxServer, error) {
	l, err := store.List[LinuxServer](c.St, KindLinuxServer)
	sort.Slice(l, func(i, j int) bool { return strings.ToLower(l[i].Name) < strings.ToLower(l[j].Name) })
	return l, err
}

// LinuxServer loads one Linux server.
func (c *Core) LinuxServer(id string) (LinuxServer, error) {
	var s LinuxServer
	if err := c.St.Get(KindLinuxServer, id, &s); err != nil {
		return s, fmt.Errorf("Linux-Server %w", store.ErrNotFound)
	}
	return s, nil
}

func (c *Core) linuxStates() map[string]LinuxState {
	m := map[string]LinuxState{}
	_ = c.St.GetSetting(linuxStateSetting, &m)
	return m
}

func (c *Core) updateLinuxState(id string, f func(*LinuxState)) LinuxState {
	c.linux.mu.Lock()
	defer c.linux.mu.Unlock()
	m := c.linuxStates()
	s := m[id]
	f(&s)
	m[id] = s
	_ = c.St.SetSetting(linuxStateSetting, m)
	return s
}

func (c *Core) linuxTokens() map[string]linuxToken {
	m := map[string]linuxToken{}
	_ = c.St.GetSetting(linuxTokenSetting, &m)
	return m
}

func (c *Core) editLinuxTokens(f func(map[string]linuxToken)) error {
	c.linux.mu.Lock()
	defer c.linux.mu.Unlock()
	m := c.linuxTokens()
	f(m)
	return c.St.SetSetting(linuxTokenSetting, m)
}

var (
	linuxIDRe   = regexp.MustCompile(`^[a-z0-9_][a-z0-9._-]*$`)
	linuxNSRe   = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9._-]*(/[A-Za-z0-9_][A-Za-z0-9._-]*){0,6}$`)
	linuxHostRe = regexp.MustCompile(`^[A-Za-z0-9.:_-]+$`)
)

// LinuxID makes the backup ID of a server from its name: lower case letters, digits, - . _
func LinuxID(name string) string {
	s := strings.NewReplacer("ä", "ae", "ö", "oe", "ü", "ue", "ß", "ss", "Ä", "ae", "Ö", "oe", "Ü", "ue").Replace(strings.ToLower(strings.TrimSpace(name)))
	var b strings.Builder
	dash := false
	for _, r := range s {
		ok := r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '.' || r == '_'
		if !ok && r != '-' {
			r = '-'
		}
		if r == '-' {
			if dash {
				continue
			}
			dash = true
		} else {
			dash = false
		}
		b.WriteRune(r)
	}
	id := strings.Trim(b.String(), "-.")
	if len(id) > 40 {
		id = strings.TrimRight(id[:40], "-.")
	}
	return id
}

func linuxTokenName(id string) string { return "lx-" + id }

// linuxArchive is one folder of a server and the archive it goes into.
type linuxArchive struct{ Name, Path string }

var archiveBadRe = regexp.MustCompile(`[^A-Za-z0-9._-]`)

// linuxArchives names the archives of the folders: /etc → etc, /var/www → var-www, / → rootfs.
// "info" belongs to the system information.
func linuxArchives(paths []string) []linuxArchive {
	used := map[string]bool{"info": true}
	var out []linuxArchive
	for _, p := range paths {
		name := archiveBadRe.ReplaceAllString(strings.ReplaceAll(strings.Trim(p, "/"), "/", "-"), "_")
		if name == "" {
			name = "rootfs"
		}
		if name[0] == '.' || name[0] == '-' {
			name = "_" + name
		}
		base := name
		for i := 2; used[name]; i++ {
			name = base + "-" + strconv.Itoa(i)
		}
		used[name] = true
		out = append(out, linuxArchive{Name: name, Path: p})
	}
	return out
}

// normLines trims the lines of a list and drops empty ones and repeats.
func normLines(in []string) []string {
	out := []string{}
	for _, l := range in {
		for _, x := range strings.Split(l, "\n") {
			x = strings.TrimSpace(x)
			if x != "" && !slices.Contains(out, x) {
				out = append(out, x)
			}
		}
	}
	return out
}

func hasControl(s string) bool {
	return strings.IndexFunc(s, func(r rune) bool { return r < 32 || r == 127 }) >= 0
}

// reachableAddr tells whether others can reach a Backup Server at its address.
func reachableAddr(srv PBSServer) bool {
	a := srv.Address()
	if a == "" || a == "localhost" {
		return false
	}
	ip := net.ParseIP(a)
	return ip == nil || !ip.IsLoopback()
}

// SaveLinuxServer creates (create) or changes a Linux server. A new server and a new target get
// their own token on the target Backup Server; a target given up loses it.
func (c *Core) SaveLinuxServer(ctx context.Context, ls LinuxServer, create bool) (LinuxServer, map[string]string, error) {
	errs := map[string]string{}
	ls.Name = strings.TrimSpace(ls.Name)
	if ls.Name == "" || len(ls.Name) > 60 || hasControl(ls.Name) {
		errs["name"] = "Einen Namen mit bis zu 60 Zeichen angeben."
	}
	var old LinuxServer
	if create {
		ls.ID = LinuxID(ls.Name)
		switch {
		case errs["name"] != "":
		case ls.ID == "" || !linuxIDRe.MatchString(ls.ID):
			errs["name"] = "Der Name braucht Buchstaben oder Ziffern."
		case ls.ID == selfBackupID:
			errs["name"] = "Diesen Namen nutzt die Sicherung der Appliance."
		default:
			if _, err := c.LinuxServer(ls.ID); err == nil {
				errs["name"] = "Einen Linux-Server mit der Kennung „" + ls.ID + "“ gibt es schon."
			}
		}
	} else {
		var err error
		if old, err = c.LinuxServer(ls.ID); err != nil {
			return ls, nil, err
		}
	}
	if ls.PBS != "" {
		srv, err := c.Server(ls.PBS)
		switch {
		case err != nil:
			errs["pbs"] = "Diesen Backup-Server gibt es nicht."
		case srv.Local:
			errs["pbs"] = "Die Appliance sichert ihre Konfiguration selbst (Einstellungen → Sicherung)."
		case !srv.SSHEnabled:
			errs["pbs"] = "Zuerst den SSH-Zugang beim Backup-Server einrichten."
		}
		ls.Host, ls.Port = "", 0
	} else {
		ls.Host = strings.TrimSpace(ls.Host)
		if ls.Host == "" || !linuxHostRe.MatchString(ls.Host) {
			errs["host"] = "Adresse oder Name des Servers, ohne Benutzer und Port."
		}
		if ls.Port == 0 {
			ls.Port = 22
		}
		if ls.Port < 1 || ls.Port > 65535 {
			errs["port"] = "Port 1 bis 65535."
		}
	}
	ls.NS = strings.Trim(strings.TrimSpace(ls.NS), "/")
	switch {
	case ls.NS != "" && !linuxNSRe.MatchString(ls.NS):
		errs["ns"] = "Namespace aus Buchstaben, Ziffern, - . _ und / (höchstens 7 Ebenen)."
	case IsSelfBackupNS(ls.NS):
		errs["ns"] = "Dieser Namespace gehört der Sicherung der Appliance."
	}
	ls.Paths = normLines(ls.Paths)
	for i, p := range ls.Paths {
		if !strings.HasPrefix(p, "/") || hasControl(p) || slices.Contains(strings.Split(p, "/"), "..") {
			errs["paths"] = "Jeder Ordner als absoluter Pfad, z. B. /etc – einer je Zeile."
			break
		}
		ls.Paths[i] = path.Clean(p)
	}
	ls.Paths = normLines(ls.Paths)
	if len(ls.Paths) == 0 && errs["paths"] == "" {
		errs["paths"] = "Mindestens einen Ordner angeben."
	}
	if len(ls.Paths) > 32 {
		errs["paths"] = "Höchstens 32 Ordner."
	}
	ls.Excludes = normLines(ls.Excludes)
	for _, x := range ls.Excludes {
		if hasControl(x) || len(x) > 200 {
			errs["excludes"] = "Ein Muster je Zeile, z. B. *.log oder /home/*/.cache."
		}
	}
	if len(ls.Excludes) > 64 {
		errs["excludes"] = "Höchstens 64 Muster."
	}
	ls.Time = strings.TrimSpace(ls.Time)
	if ls.Time == "" {
		ls.Time = linuxTimeStd
	}
	if m := hhmmRe.FindStringSubmatch(ls.Time); m == nil {
		errs["time"] = "Uhrzeit als HH:MM, z. B. 01:30."
	} else {
		h, _ := strconv.Atoi(m[1])
		ls.Time = fmt.Sprintf("%02d:%s", h, m[2])
	}
	if ls.Keep == 0 {
		ls.Keep = hostBackupKeepStd
	}
	if ls.Keep < 1 || ls.Keep > 365 {
		errs["keep"] = "1 bis 365 Stände."
	}
	srv, err := c.Server(ls.Server)
	switch {
	case ls.Server == "" || err != nil:
		errs["server"] = "Einen Backup-Server als Ziel wählen."
	case !reachableAddr(srv):
		errs["server"] = "Für " + srv.Name + " ist keine Adresse hinterlegt, unter der andere Server ihn erreichen (Backup-Server → Bearbeiten)."
	case ls.Store == "":
		errs["store"] = "Einen Datastore wählen."
	default:
		cfgs, err := c.PBSClient(srv).Datastores(ctx)
		if err != nil {
			return ls, nil, fmt.Errorf("%s: %w", srv.Name, err)
		}
		if !slices.ContainsFunc(cfgs, func(d prox.DatastoreConfig) bool { return d.Name == ls.Store }) {
			errs["store"] = "Diesen Datastore gibt es auf " + srv.Name + " nicht."
		}
	}
	if len(errs) == 0 {
		if node := c.linuxClash(ctx, ls); node != "" {
			errs["name"] = node
		}
	}
	if len(errs) > 0 {
		return ls, errs, nil
	}
	if !create && (old.Server != ls.Server || old.Store != ls.Store || old.NS != ls.NS) && c.linuxBusy(ls.ID) {
		return ls, nil, errors.New("Die Sicherung läuft gerade – das Ziel danach ändern.")
	}
	if _, err := c.ensureLinuxToken(ctx, ls); err != nil {
		return ls, nil, err
	}
	if err := c.St.Put(KindLinuxServer, ls.ID, ls); err != nil {
		return ls, nil, err
	}
	if create {
		// The first backup runs at the set time (or "Jetzt sichern"), not right away: the client
		// may still be missing.
		c.linux.mu.Lock()
		var started map[string]int64
		_ = c.St.GetSetting(linuxSchedSetting, &started)
		if started == nil {
			started = map[string]int64{}
		}
		started[ls.ID] = time.Now().Unix()
		_ = c.St.SetSetting(linuxSchedSetting, started)
		c.linux.mu.Unlock()
	}
	return ls, nil, nil
}

// linuxClash names a node of Proxmox VE whose host backup writes the same group (host/<id>)
// into the same datastore and namespace ("" if there is none or it cannot be read).
func (c *Core) linuxClash(ctx context.Context, ls LinuxServer) string {
	clusters, _ := c.Clusters()
	for _, cl := range clusters {
		conf, _ := c.hostConf(cl.ID)
		if !conf.Enabled || conf.Storage == "" {
			continue
		}
		pve := c.PVEClient(cl)
		storages, err := pve.Storages(ctx)
		if err != nil {
			continue
		}
		for _, st := range storages {
			if st.Storage != conf.Storage || st.Type != "pbs" || st.Datastore != ls.Store || strings.Trim(st.Namespace, "/") != ls.NS {
				continue
			}
			if m, ok := c.MatchServer(st); !ok || m.ID != ls.Server {
				continue
			}
			if nodes, err := pve.Nodes(ctx); err == nil {
				for _, n := range nodes {
					if n.Node == ls.ID {
						return "Der Knoten " + n.Node + " von " + cl.Name + " sichert sich schon als host/" + n.Node + " in diesen Datastore und Namespace – einen anderen Namen oder Namespace wählen."
					}
				}
			}
		}
	}
	return ""
}

// ensureLinuxToken returns the login of a server on its target and makes a new one when there
// is none or the target changed: a token that may only back up into the datastore (and
// namespace), for the token and its user (a token never has more than its user). The login of
// an earlier target is revoked.
func (c *Core) ensureLinuxToken(ctx context.Context, ls LinuxServer) (linuxToken, error) {
	old, had := c.linuxTokens()[ls.ID]
	if had && old.Server == ls.Server && old.Store == ls.Store && old.NS == ls.NS && old.Secret != "" {
		return old, nil
	}
	if had && old.Server != ls.Server {
		// Another Backup Server: the login on the old one goes first.
		if osrv, err := c.Server(old.Server); err == nil {
			if err := removeToken(ctx, c.PBSClient(osrv), old.Token); err != nil {
				return linuxToken{}, fmt.Errorf("Zugang auf %s nicht widerrufen: %w", osrv.Name, err)
			}
		}
		if err := c.editLinuxTokens(func(m map[string]linuxToken) { delete(m, ls.ID) }); err != nil {
			return linuxToken{}, err
		}
		c.dropLinuxUserRight(ctx, old)
		had = false
	}
	srv, err := c.Server(ls.Server)
	if err != nil {
		return linuxToken{}, errors.New("Den Backup-Server des Ziels gibt es nicht mehr.")
	}
	pbs := c.PBSClient(srv)
	if err := pbs.EnsureUser(ctx, LinuxHostsUser, "PK95 ProxBackup: Sicherung von Linux-Servern"); err != nil {
		return linuxToken{}, fmt.Errorf("Benutzer auf %s anlegen: %w", srv.Name, err)
	}
	if err := pbs.EnsureNamespace(ctx, ls.Store, ls.NS); err != nil {
		return linuxToken{}, fmt.Errorf("Namespace %s auf %s anlegen: %w", ls.NS, srv.Name, err)
	}
	if had {
		// Making the token anew ends the old secret: the record goes until the new one stands.
		if err := c.editLinuxTokens(func(m map[string]linuxToken) { delete(m, ls.ID) }); err != nil {
			return linuxToken{}, err
		}
	}
	tokenID, secret, err := pbs.NewToken(ctx, LinuxHostsUser, linuxTokenName(ls.ID), "PK95 ProxBackup: Linux-Server "+ls.Name)
	if err != nil {
		return linuxToken{}, fmt.Errorf("Token auf %s anlegen: %w", srv.Name, err)
	}
	acl := prox.NamespacePath(ls.Store, ls.NS)
	for _, id := range []string{tokenID, LinuxHostsUser} {
		if err := pbs.SetACLScope(ctx, acl, "DatastoreBackup", id, false); err != nil {
			if rerr := removeToken(ctx, pbs, tokenID); rerr != nil {
				log.Printf("linux token %s after a failed grant: %v", tokenID, rerr)
			}
			return linuxToken{}, fmt.Errorf("Rechte auf %s setzen: %w", srv.Name, err)
		}
	}
	tok := linuxToken{Server: ls.Server, Store: ls.Store, NS: ls.NS, Token: tokenID, Secret: secret}
	if err := c.editLinuxTokens(func(m map[string]linuxToken) { m[ls.ID] = tok }); err != nil {
		return linuxToken{}, err
	}
	if had {
		// The token of the same name on the same server was made anew: only the old right goes.
		if oldACL := prox.NamespacePath(old.Store, old.NS); oldACL != acl {
			if err := pbs.RemoveACL(ctx, oldACL, "DatastoreBackup", tokenID); err != nil {
				log.Printf("linux token %s: old right %s: %v", tokenID, oldACL, err)
			}
		}
		c.dropLinuxUserRight(ctx, old)
	}
	return tok, nil
}

// dropLinuxUserRight takes the right of the user away from where no server writes any more.
func (c *Core) dropLinuxUserRight(ctx context.Context, gone linuxToken) {
	for _, t := range c.linuxTokens() {
		if t.Server == gone.Server && t.Store == gone.Store && t.NS == gone.NS {
			return
		}
	}
	srv, err := c.Server(gone.Server)
	if err != nil {
		return
	}
	if err := c.PBSClient(srv).RemoveACL(ctx, prox.NamespacePath(gone.Store, gone.NS), "DatastoreBackup", LinuxHostsUser); err != nil {
		log.Printf("linux user right on %s: %v", srv.Name, err)
	}
}

// forgetLinuxTokens deletes the tokens of the Linux servers that wrote into a removed datastore
// (their rights went with it) and their records: the next run makes a new one.
func (c *Core) forgetLinuxTokens(ctx context.Context, pbs *prox.PBS, srvID, store string) error {
	var errs, gone []string
	for id, t := range c.linuxTokens() {
		if t.Server != srvID || t.Store != store {
			continue
		}
		if err := pbs.DeleteToken(ctx, t.Token); err != nil {
			errs = append(errs, t.Token+": "+err.Error())
			continue
		}
		gone = append(gone, id)
	}
	if len(gone) > 0 {
		if err := c.editLinuxTokens(func(m map[string]linuxToken) {
			for _, id := range gone {
				delete(m, id)
			}
		}); err != nil {
			errs = append(errs, err.Error())
		}
	}
	if len(errs) > 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	return nil
}

// DeleteLinuxServer removes a server and revokes its token with its rights. Its backups stay.
func (c *Core) DeleteLinuxServer(ctx context.Context, id string) error {
	if _, err := c.LinuxServer(id); err != nil {
		return err
	}
	if c.linuxBusy(id) {
		return errors.New("Die Sicherung läuft gerade.")
	}
	if tok, ok := c.linuxTokens()[id]; ok {
		if srv, err := c.Server(tok.Server); err == nil {
			if err := removeToken(ctx, c.PBSClient(srv), tok.Token); err != nil {
				return fmt.Errorf("Zugang auf %s nicht widerrufen (%w) – der Linux-Server bleibt eingetragen", srv.Name, err)
			}
		}
		if err := c.editLinuxTokens(func(m map[string]linuxToken) { delete(m, id) }); err != nil {
			return err
		}
		c.dropLinuxUserRight(ctx, tok)
	}
	c.linux.mu.Lock()
	m := c.linuxStates()
	delete(m, id)
	_ = c.St.SetSetting(linuxStateSetting, m)
	var started map[string]int64
	_ = c.St.GetSetting(linuxSchedSetting, &started)
	delete(started, id)
	_ = c.St.SetSetting(linuxSchedSetting, started)
	c.linux.mu.Unlock()
	return c.St.Delete(KindLinuxServer, id)
}

// SeedLinuxState sets the stored state of a server (demo).
func (c *Core) SeedLinuxState(id string, s LinuxState) {
	c.updateLinuxState(id, func(x *LinuxState) { *x = s })
}

// LinuxServerView is a Linux server as the page shows it.
type LinuxServerView struct {
	LinuxServer
	State      LinuxState `json:"state"`
	HasKey     bool       `json:"has_key"`
	Addr       string     `json:"addr"`     // where the appliance logs in
	SSHFrom    string     `json:"ssh_from"` // the Backup Server whose SSH access is used
	ServerName string     `json:"server_name"`
	Token      string     `json:"token"` // login on the target (without its secret)
	Running    bool       `json:"running"`
	Next       int64      `json:"next"`
	SameServer bool       `json:"same_server"` // a Backup Server that is backed up onto itself
	Snapshots  []HostSnap `json:"snapshots"`
	Error      string     `json:"error,omitempty"` // the backups could not be listed
}

// LinuxServerViews shows every Linux server with its backups.
func (c *Core) LinuxServerViews(ctx context.Context) []LinuxServerView {
	list, _ := c.LinuxServers()
	states, tokens := c.linuxStates(), c.linuxTokens()
	servers, _ := c.Servers()
	byID := map[string]PBSServer{}
	for _, s := range servers {
		byID[s.ID] = s
	}
	// one listing per datastore and namespace
	type key struct{ srv, store, ns string }
	type listing struct {
		snaps []prox.Snapshot
		err   error
	}
	lists := map[key]*listing{}
	var wg sync.WaitGroup
	for _, ls := range list {
		k := key{ls.Server, ls.Store, ls.NS}
		srv, ok := byID[ls.Server]
		if lists[k] != nil || !ok {
			continue
		}
		l := &listing{}
		lists[k] = l
		wg.Add(1)
		go func() {
			defer wg.Done()
			l.snaps, l.err = c.PBSClient(srv).Snapshots(ctx, k.store, k.ns)
		}()
	}
	wg.Wait()
	out := []LinuxServerView{}
	now := time.Now()
	for _, ls := range list {
		st := states[ls.ID]
		v := LinuxServerView{LinuxServer: ls, HasKey: st.HostKey != "", Addr: ls.Host, Running: c.linuxBusy(ls.ID), Snapshots: []HostSnap{},
			Token: tokens[ls.ID].Token, SameServer: ls.PBS != "" && ls.PBS == ls.Server}
		st.HostKey = ""
		v.State = st
		if ls.Enabled {
			v.Next = nextDaily(ls.Time, now)
		}
		if s, ok := byID[ls.Server]; ok {
			v.ServerName = s.Name
		} else {
			v.ServerName = ls.Server
			v.Error = "Den Backup-Server des Ziels gibt es nicht mehr."
		}
		if ls.PBS != "" {
			if s, ok := byID[ls.PBS]; ok {
				v.SSHFrom, v.Addr, v.HasKey = s.Name, cmpOr(s.SSHHost, s.Host), s.SSHHostKey != ""
			} else {
				v.SSHFrom = ls.PBS
			}
		}
		if l := lists[key{ls.Server, ls.Store, ls.NS}]; l != nil {
			if l.err != nil {
				v.Error = l.err.Error()
			}
			for _, s := range l.snaps {
				if s.Type == hostBackupType && s.ID == ls.ID {
					v.Snapshots = append(v.Snapshots, HostSnap{Time: s.Time, Size: s.Size, Protected: s.Protected, Encrypted: s.Fingerprint != ""})
				}
			}
		}
		sort.Slice(v.Snapshots, func(i, j int) bool { return v.Snapshots[i].Time > v.Snapshots[j].Time })
		out = append(out, v)
	}
	return out
}

func cmpOr(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func (c *Core) linuxBusy(id string) bool {
	c.linux.mu.Lock()
	defer c.linux.mu.Unlock()
	return c.linux.busy[id]
}

// linuxRunner is the SSH connection to a server: its own, or the access of the Backup Server
// it is.
func (c *Core) linuxRunner(ls LinuxServer, limit time.Duration) (hostexec.Runner, error) {
	if c.LinuxRunner != nil {
		return c.LinuxRunner(ls), nil
	}
	if ls.PBS != "" {
		srv, err := c.Server(ls.PBS)
		if err != nil {
			return nil, errors.New("den Backup-Server für den SSH-Zugang gibt es nicht mehr")
		}
		if srv.Local {
			return nil, errors.New("die Appliance sichert ihre Konfiguration selbst")
		}
		r, err := c.Runner(srv)
		if err != nil {
			return nil, err
		}
		if s, ok := r.(*hostexec.SSH); ok {
			s.Timeout = limit
		}
		return r, nil
	}
	id := ls.ID
	return &hostexec.SSH{Host: ls.Host, Port: ls.Port, User: "root", Signer: c.Signer, HostKey: c.linuxStates()[id].HostKey, Timeout: limit,
		OnLearn: func(key string) {
			// Trust on first use: remember the host key of the server.
			c.updateLinuxState(id, func(s *LinuxState) {
				if s.HostKey == "" {
					s.HostKey = key
				}
			})
		}}, nil
}

// LinuxCheck is the result of a connection test to a Linux server.
type LinuxCheck struct {
	OS          string   `json:"os"`
	Client      string   `json:"client"`      // version of proxmox-backup-client ("" = missing)
	Installable bool     `json:"installable"` // missing, and the appliance can install it (Debian, Ubuntu)
	Problems    []string `json:"problems"`
}

// CheckLinuxServer logs in to a server and checks what the backup needs.
func (c *Core) CheckLinuxServer(ctx context.Context, id string) (LinuxCheck, error) {
	res := LinuxCheck{Problems: []string{}}
	ls, err := c.LinuxServer(id)
	if err != nil {
		return res, err
	}
	r, err := c.linuxRunner(ls, linuxCheckLimit)
	if err != nil {
		return res, err
	}
	out, err := r.Run(ctx, "bash", "-c", linuxCheckScript)
	if err != nil {
		return res, linuxScriptError(out, err)
	}
	like := ""
	for _, l := range strings.Split(out, "\n") {
		l = strings.TrimSpace(l)
		switch {
		case strings.HasPrefix(l, "PK95-OS: "):
			res.OS = strings.TrimPrefix(l, "PK95-OS: ")
		case strings.HasPrefix(l, "PK95-LIKE: "):
			like = " " + strings.ToLower(strings.TrimPrefix(l, "PK95-LIKE: ")) + " "
		case strings.HasPrefix(l, "PK95-CLIENT: "):
			res.Client = strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(l, "PK95-CLIENT: "), "client version:"))
		case strings.HasPrefix(l, "PK95-MISS: "):
			res.Problems = append(res.Problems, strings.TrimPrefix(l, "PK95-MISS: "))
		}
	}
	if res.Client == "" {
		res.Installable = strings.Contains(like, " debian ") || strings.Contains(like, " ubuntu ")
		res.Problems = append(res.Problems, "proxmox-backup-client ist nicht installiert")
	}
	c.updateLinuxState(id, func(s *LinuxState) { s.OS, s.Client, s.CheckedAt = res.OS, res.Client, time.Now().Unix() })
	return res, nil
}

// InstallLinuxClient installs proxmox-backup-client on a Debian or Ubuntu server (apt-get). The
// result is the output of the installation.
func (c *Core) InstallLinuxClient(ctx context.Context, id string) (string, error) {
	ls, err := c.LinuxServer(id)
	if err != nil {
		return "", err
	}
	r, err := c.linuxRunner(ls, linuxInstallLimit)
	if err != nil {
		return "", err
	}
	out, err := r.Run(ctx, "bash", "-c", linuxInstallScript)
	if err == nil && !strings.Contains(out, "PK95-OK") {
		err = errors.New("Installation nicht abgeschlossen")
	}
	if err != nil {
		return tail(out, 8000), linuxScriptError(out, err)
	}
	client := ""
	for _, l := range strings.Split(out, "\n") {
		if v, ok := strings.CutPrefix(strings.TrimSpace(l), "PK95-CLIENT: "); ok {
			client = strings.TrimSpace(strings.TrimPrefix(v, "client version:"))
		}
	}
	c.updateLinuxState(id, func(s *LinuxState) { s.Client, s.CheckedAt = client, time.Now().Unix() })
	return tail(out, 8000), nil
}

// tail is the end of the output of a script, without the lines meant for the appliance.
func tail(s string, n int) string {
	var keep []string
	for _, l := range strings.Split(s, "\n") {
		if !strings.HasPrefix(strings.TrimSpace(l), "PK95-") {
			keep = append(keep, l)
		}
	}
	s = strings.Join(keep, "\n")
	if len(s) <= n {
		return s
	}
	s = s[len(s)-n:]
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		s = s[i+1:]
	}
	return s
}

func linuxScriptError(out string, err error) error {
	err = hostScriptError(out, err)
	if strings.Contains(err.Error(), "den Schlüssel der Appliance auf dem Knoten") {
		return errors.New("SSH-Anmeldung abgelehnt – den Schlüssel der Appliance auf dem Server eintragen")
	}
	return err
}

// StartLinuxBackup backs up a server now, in the background.
func (c *Core) StartLinuxBackup(id string) error {
	if _, err := c.LinuxServer(id); err != nil {
		return err
	}
	// Claimed before the answer, so the page that asks right after sees the run.
	if !c.claimLinux(id) {
		return errors.New("Die Sicherung läuft gerade.")
	}
	go func() {
		defer c.releaseLinux(id)
		ctx, cancel := context.WithTimeout(context.Background(), hostBackupTimeout+time.Minute)
		defer cancel()
		if err := c.backupLinuxHeld(ctx, id, "manual"); err != nil {
			log.Printf("linux backup %s: %v", id, err)
		}
	}()
	return nil
}

// RunLinuxBackup backs up a server and waits for the result (tests).
func (c *Core) RunLinuxBackup(ctx context.Context, id string) error {
	return c.backupLinux(ctx, id, "manual")
}

func (c *Core) runLinuxBG(id, kind string) {
	ctx, cancel := context.WithTimeout(context.Background(), hostBackupTimeout+time.Minute)
	defer cancel()
	if err := c.backupLinux(ctx, id, kind); err != nil {
		log.Printf("linux backup %s: %v", id, err)
	}
}

var errLinuxBusy = errors.New("läuft bereits")

// backupLinux backs up one server. kind: manual (by hand), daily (the planned run) or retry.
// A failure is announced at once for a run by hand, for the planned run when the retries are
// used up.
func (c *Core) backupLinux(ctx context.Context, id, kind string) error {
	if _, err := c.LinuxServer(id); err != nil {
		return err
	}
	if !c.claimLinux(id) {
		return errLinuxBusy
	}
	defer c.releaseLinux(id)
	return c.backupLinuxHeld(ctx, id, kind)
}

// claimLinux marks a server as busy; false if it already is.
func (c *Core) claimLinux(id string) bool {
	c.linux.mu.Lock()
	defer c.linux.mu.Unlock()
	if c.linux.busy == nil {
		c.linux.busy = map[string]bool{}
	}
	if c.linux.busy[id] {
		return false
	}
	c.linux.busy[id] = true
	return true
}

func (c *Core) releaseLinux(id string) {
	c.linux.mu.Lock()
	delete(c.linux.busy, id)
	c.linux.mu.Unlock()
}

// backupLinuxHeld runs the backup of a server the caller has claimed.
func (c *Core) backupLinuxHeld(ctx context.Context, id, kind string) error {
	ls, err := c.LinuxServer(id)
	if err != nil {
		return err
	}
	start := time.Now()
	skipped, srvName, err := c.runLinuxScript(ctx, ls)
	prev := c.linuxStates()[id]
	now := time.Now()
	st := c.updateLinuxState(id, func(s *LinuxState) {
		s.LastRun = now.Unix()
		s.Duration = int64(now.Sub(start).Seconds())
		if kind == "retry" {
			s.Tries++
		} else {
			s.Tries = 1
		}
		if err != nil {
			s.LastError = err.Error()
			if !s.Reported && (kind == "manual" || s.Tries >= hostBackupTries) {
				s.Reported = true
			}
			return
		}
		s.LastError, s.LastOK, s.Tries, s.Reported, s.Skipped = "", now.Unix(), 0, false, skipped
	})
	where := srvName + " / " + ls.Store
	if ls.NS != "" {
		where += " / " + ls.NS
	}
	if err != nil {
		if st.Reported && !prev.Reported {
			more := ""
			if kind != "manual" {
				more = fmt.Sprintf("\n\nDie Appliance hat es %d-mal versucht und versucht es morgen um %s wieder.", st.Tries, ls.Time)
			}
			c.Event("warning", linuxSource, "Host-Sicherung von "+ls.Name+" fehlgeschlagen", err.Error()+"\n\nZiel: "+where+"."+more)
		}
		return err
	}
	if prev.Reported {
		c.Event("info", linuxSource, "Host-Sicherung von "+ls.Name+" wieder in Ordnung", "Ziel: "+where)
	}
	if srv, err := c.Server(ls.Server); err == nil {
		pruneGroup(ctx, c.PBSClient(srv), ls.Store, ls.NS, ls.ID, ls.Keep)
	}
	return nil
}

// runLinuxScript runs the backup on the server. The token's secret goes in on standard input.
func (c *Core) runLinuxScript(ctx context.Context, ls LinuxServer) ([]string, string, error) {
	srv, err := c.Server(ls.Server)
	if err != nil {
		return nil, ls.Server, errors.New("den Backup-Server des Ziels gibt es nicht mehr")
	}
	tok, err := c.ensureLinuxToken(ctx, ls)
	if err != nil {
		return nil, srv.Name, err
	}
	r, err := c.linuxRunner(ls, hostBackupTimeout)
	if err != nil {
		return nil, srv.Name, err
	}
	in, ok := r.(hostexec.InputRunner)
	if !ok {
		return nil, srv.Name, errors.New("diese Verbindung kann den Zugang nicht sicher übergeben")
	}
	out, err := in.RunInput(ctx, []byte(tok.Secret+"\n"), "bash", "-c", linuxBackupScript(ls, srv, tok.Token))
	if err == nil && !strings.Contains(out, "PK95-OK") {
		err = errors.New("unvollständig")
	}
	if err != nil {
		return nil, srv.Name, linuxScriptError(out, err)
	}
	var skipped []string
	for _, l := range strings.Split(out, "\n") {
		if p, ok := strings.CutPrefix(strings.TrimSpace(l), "PK95-SKIP: "); ok {
			skipped = append(skipped, p)
		}
	}
	return skipped, srv.Name, nil
}

// pruneGroup keeps the newest backups of a host group (protected ones stay).
func pruneGroup(ctx context.Context, pbs *prox.PBS, st, ns, id string, keep int) {
	if keep < 1 {
		return
	}
	snaps, err := pbs.Snapshots(ctx, st, ns)
	if err != nil {
		return
	}
	var mine []prox.Snapshot
	for _, s := range snaps {
		if s.Type == hostBackupType && s.ID == id {
			mine = append(mine, s)
		}
	}
	sort.Slice(mine, func(i, j int) bool { return mine[i].Time > mine[j].Time })
	for i := keep; i < len(mine); i++ {
		if !mine[i].Protected {
			_ = pbs.DeleteSnapshot(ctx, st, ns, hostBackupType, id, mine[i].Time)
		}
	}
}

// scheduleLinuxBackups starts the daily backups (also one missed while the appliance was off)
// and tries a failed server again every hour, three times in all.
func (c *Core) scheduleLinuxBackups(now time.Time) {
	list, _ := c.LinuxServers()
	states := c.linuxStates()
	c.linux.mu.Lock()
	var started map[string]int64
	_ = c.St.GetSetting(linuxSchedSetting, &started)
	if started == nil {
		started = map[string]int64{}
	}
	changed := false
	var daily, retry []string
	for _, ls := range list {
		if !ls.Enabled {
			continue
		}
		due := lastDaily(ls.Time, now).Unix()
		if started[ls.ID] < due {
			started[ls.ID] = now.Unix()
			changed = true
			daily = append(daily, ls.ID)
			continue
		}
		st := states[ls.ID]
		if st.LastError != "" && st.LastRun >= due && st.Tries < hostBackupTries && now.Sub(time.Unix(st.LastRun, 0)) >= hostBackupRetryWait && !c.linux.busy[ls.ID] {
			retry = append(retry, ls.ID)
		}
	}
	if changed {
		_ = c.St.SetSetting(linuxSchedSetting, started)
	}
	c.linux.mu.Unlock()
	for _, id := range daily {
		go c.runLinuxBG(id, "daily")
	}
	for _, id := range retry {
		go c.runLinuxBG(id, "retry")
	}
}

// LinuxBackupIssues lists Linux servers whose backup failed (retries used up) or is older than
// two days, from the stored state.
func (c *Core) LinuxBackupIssues() []HostIssue {
	out := []HostIssue{}
	list, _ := c.LinuxServers()
	states := c.linuxStates()
	for _, ls := range list {
		if !ls.Enabled {
			continue
		}
		s := states[ls.ID]
		// The retries run for three hours: a failure counts once it was reported.
		failed := s.LastError != "" && (s.Reported || s.LastOK > 0 && time.Since(time.Unix(s.LastOK, 0)) > 26*time.Hour)
		stale := s.LastOK > 0 && time.Since(time.Unix(s.LastOK, 0)) > 50*time.Hour
		if failed || stale {
			out = append(out, HostIssue{Linux: ls.ID, ClusterName: linuxSource, Node: ls.Name, Error: s.LastError, LastOK: s.LastOK})
		}
	}
	return out
}

// LinuxMonth is a Linux server in the monthly report (state when the report was made).
type LinuxMonth struct {
	Name, Target string
	LastOK       int64
	LastError    string
	Status       string // ok, warning (none yet / older than two days), error
	Enabled      bool
}

func (c *Core) linuxMonth() []LinuxMonth {
	list, _ := c.LinuxServers()
	states := c.linuxStates()
	servers, _ := c.Servers()
	out := []LinuxMonth{}
	for _, ls := range list {
		s := states[ls.ID]
		target := ls.Server
		for _, srv := range servers {
			if srv.ID == ls.Server {
				target = srv.Name
			}
		}
		m := LinuxMonth{Name: ls.Name, Target: target + " / " + ls.Store, LastOK: s.LastOK, LastError: s.LastError, Status: "ok", Enabled: ls.Enabled}
		switch {
		case s.LastError != "":
			m.Status = "error"
		case !ls.Enabled:
			m.Status = "warning"
		case s.LastOK == 0 || time.Since(time.Unix(s.LastOK, 0)) > 50*time.Hour:
			m.Status = "warning"
		}
		out = append(out, m)
	}
	return out
}

// LinuxPreset proposes the backup of a connected Backup Server's configuration: with its SSH
// access, onto another Backup Server when there is one (the appliance first). warn says when the
// only target is the server itself.
func (c *Core) LinuxPreset(ctx context.Context, pbsID string) (LinuxServer, string, error) {
	srv, err := c.Server(pbsID)
	if err != nil {
		return LinuxServer{}, "", errors.New("Backup-Server nicht gefunden")
	}
	if srv.Local {
		return LinuxServer{}, "", errors.New("Die Appliance sichert ihre Konfiguration selbst (Einstellungen → Sicherung).")
	}
	if !srv.SSHEnabled {
		return LinuxServer{}, "", errors.New("Zuerst den SSH-Zugang bei " + srv.Name + " einrichten (Backup-Server → Bearbeiten).")
	}
	servers, err := c.Servers()
	if err != nil {
		return LinuxServer{}, "", err
	}
	sort.SliceStable(servers, func(i, j int) bool {
		rank := func(s PBSServer) int {
			switch {
			case s.ID == srv.ID:
				return 2 // the server itself only when there is nothing else
			case s.Local:
				return 0
			}
			return 1
		}
		return rank(servers[i]) < rank(servers[j])
	})
	ls := LinuxServer{Name: "Backup-Server " + srv.Name, PBS: srv.ID, Paths: append([]string(nil), LinuxPBSPaths...), Time: "01:45", Keep: hostBackupKeepStd, Enabled: true}
	for _, t := range servers {
		if !reachableAddr(t) {
			continue
		}
		cfgs, err := c.PBSClient(t).Datastores(ctx)
		if err != nil {
			continue
		}
		// the order of the server's list is not fixed: the same proposal every time
		sort.SliceStable(cfgs, func(i, j int) bool { return cfgs[i].Name < cfgs[j].Name })
		for _, d := range cfgs {
			if d.BackingDevice == "" && d.Maintenance == "" {
				ls.Server, ls.Store = t.ID, d.Name
				break
			}
		}
		if ls.Server != "" {
			break
		}
	}
	warn := ""
	switch ls.Server {
	case "":
		return ls, "", errors.New("Kein Backup-Server mit einem festen Datastore erreichbar.")
	case srv.ID:
		warn = "Außer " + srv.Name + " ist kein Backup-Server erreichbar: Die Sicherung seiner Konfiguration läge auf ihm selbst und wäre mit ihm verloren. Besser einen zweiten Backup-Server (z. B. diese Appliance) als Ziel wählen."
	}
	return ls, warn, nil
}

func linuxRepository(srv PBSServer, store, token string) string {
	return hostRepository(prox.Storage{Server: srv.Address(), Port: srv.Port, Username: token, Datastore: store})
}

const linuxCheckScript = linuxCheckMarker + `
[ "$(id -u)" = 0 ] || echo "PK95-MISS: die Anmeldung ist nicht root"
if [ -r /etc/os-release ]; then
  . /etc/os-release
  echo "PK95-OS: ${PRETTY_NAME:-${NAME:-Linux}}"
  echo "PK95-LIKE: ${ID:-} ${ID_LIKE:-}"
fi
if command -v proxmox-backup-client >/dev/null 2>&1; then
  echo "PK95-CLIENT: $(proxmox-backup-client version 2>&1 | head -n1)"
fi
df -Pk /tmp | awk 'NR==2 && $4 < 262144 {print "PK95-MISS: weniger als 256 MiB frei in /tmp"}'
exit 0
`

// proxmoxKeyringTrixieSHA256 is the checksum Proxmox publishes for the keyring of its Debian 13
// repositories (proxmox-archive-keyring-trixie.gpg, pbs.proxmox.com/docs/installation.html).
const proxmoxKeyringTrixieSHA256 = "136673be77aba35dcce385b28737689ad64fd785a797e57897589aed08db6e45"

const linuxInstallScript = linuxInstallMarker + `
[ -r /etc/os-release ] && . /etc/os-release
case " ${ID:-} ${ID_LIKE:-} " in
  *" debian "*|*" ubuntu "*) ;;
  *) echo "PK95-ERR: Installation nur unter Debian und Ubuntu – bitte von Hand einrichten"; exit 3 ;;
esac
export DEBIAN_FRONTEND=noninteractive
apt-get update -q 2>&1 || echo "Hinweis: apt-get update meldet Fehler"
if ! apt-cache policy proxmox-backup-client 2>/dev/null | grep -q 'Candidate: [0-9]'; then
  # Not in the configured sources (Debian 13 has no package of its own): the client-only
  # repository of Proxmox, with the keyring checked against the checksum Proxmox publishes.
  case "${VERSION_CODENAME:-}" in
    trixie)
      if [ "$(dpkg --print-architecture)" != amd64 ]; then
        echo "PK95-ERR: Die Client-Paketquelle von Proxmox gibt es nur für amd64 (dieser Server: $(dpkg --print-architecture)) – bitte proxmox-backup-client von Hand einrichten"
        exit 3
      fi
      key=/usr/share/keyrings/proxmox-archive-keyring.gpg
      if [ ! -s "$key" ]; then
        url=https://enterprise.proxmox.com/debian/proxmox-archive-keyring-trixie.gpg
        tmp=$(mktemp)
        if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then
          apt-get install -y -q wget 2>&1 || true
        fi
        if command -v curl >/dev/null 2>&1; then curl -fsSL -o "$tmp" "$url"; else wget -q -O "$tmp" "$url"; fi
        if [ ! -s "$tmp" ]; then
          rm -f "$tmp"
          echo "PK95-ERR: Schlüssel der Paketquelle von Proxmox nicht geladen ($url)"
          exit 3
        fi
        if ! echo "` + proxmoxKeyringTrixieSHA256 + `  $tmp" | sha256sum -c --quiet - >/dev/null 2>&1; then
          rm -f "$tmp"
          echo "PK95-ERR: Schlüssel der Paketquelle von Proxmox hat nicht die erwartete Prüfsumme – nichts eingetragen"
          exit 3
        fi
        install -m 0644 "$tmp" "$key" && rm -f "$tmp"
      fi
      if ! grep -rqs 'download.proxmox.com/debian/pbs-client' /etc/apt/sources.list /etc/apt/sources.list.d/; then
        printf 'Types: deb\nURIs: http://download.proxmox.com/debian/pbs-client\nSuites: trixie\nComponents: main\nSigned-By: %s\n' "$key" >/etc/apt/sources.list.d/pbs-client.sources
        echo "Paketquelle von Proxmox für den Client eingetragen: /etc/apt/sources.list.d/pbs-client.sources"
      fi
      apt-get update -q 2>&1 || echo "Hinweis: apt-get update meldet Fehler"
      ;;
    *)
      echo "PK95-ERR: proxmox-backup-client ist nicht in den Paketquellen von ${PRETTY_NAME:-diesem System} – bitte die Client-Paketquelle von Proxmox von Hand eintragen (pbs.proxmox.com/docs/installation.html)"
      exit 3
      ;;
  esac
fi
if ! apt-get install -y -q proxmox-backup-client 2>&1; then
  echo "PK95-ERR: apt-get install proxmox-backup-client fehlgeschlagen – ist das Paket in den Paketquellen?"
  exit 3
fi
command -v proxmox-backup-client >/dev/null 2>&1 || { echo "PK95-ERR: proxmox-backup-client fehlt nach der Installation"; exit 3; }
echo "PK95-CLIENT: $(proxmox-backup-client version 2>&1 | head -n1)"
echo PK95-OK
`

// linuxReadme lies in the folder "info" of every backup.
const linuxReadme = `Sicherung eines Linux-Servers durch PK95 ProxBackup
===================================================

Archive dieser Sicherung: je gesichertem Ordner eines (etc = /etc, var-www = /var/www,
rootfs = /) und "info" – dieser Ordner: Betriebssystem, Netzwerk, Platten, RAID/LVM/ZFS,
eingeschaltete Dienste, Pakete, Cronjobs.

Wiederherstellen auf der Kommandozeile (mit einem Zugang zum Backup-Server, der lesen darf):
  proxmox-backup-client restore host/<name>/<zeit> etc.pxar /root/wiederherstellung/etc \
    --repository <benutzer>@<server>:<datastore> [--ns <namespace>]

Server neu aufbauen: dasselbe System (os-release.txt) installieren, Platten nach lsblk.txt
und fstab.txt einrichten, Pakete aus packages.txt nachinstallieren, dann die Ordner
zurückholen.
`

// linuxBackupScript runs on the server: system information, then proxmox-backup-client. The
// secret of the token is the first line of standard input.
func linuxBackupScript(ls LinuxServer, srv PBSServer, token string) string {
	var add, excl strings.Builder
	for _, a := range linuxArchives(ls.Paths) {
		fmt.Fprintf(&add, "if [ -d %s ]; then set -- \"$@\" %s; else echo %s; fi\n", hostexec.ShellQuote(a.Path),
			hostexec.ShellQuote(a.Name+".pxar:"+a.Path), hostexec.ShellQuote("PK95-SKIP: "+a.Path))
	}
	for _, x := range ls.Excludes {
		excl.WriteString(" --exclude " + hostexec.ShellQuote(x))
	}
	return strings.NewReplacer(
		"@ID@", hostexec.ShellQuote(ls.ID),
		"@NS@", hostexec.ShellQuote(ls.NS),
		"@REPO@", hostexec.ShellQuote(linuxRepository(srv, ls.Store, token)),
		"@FP@", hostexec.ShellQuote(srv.Fingerprint),
		"@ADD@", add.String(),
		"@EXCL@", excl.String(),
		"@README@", linuxReadme,
	).Replace(linuxBackupMarker + `
set -u
ID=@ID@
NS=@NS@
REPO=@REPO@
FP=@FP@
fail() { echo "PK95-ERR: $*"; exit 3; }
IFS= read -r PBS_PASSWORD || fail "kein Zugang für den Backup-Server übergeben"
export PBS_PASSWORD
export PBS_REPOSITORY="$REPO"
[ -n "$FP" ] && export PBS_FINGERPRINT="$FP"
command -v proxmox-backup-client >/dev/null 2>&1 || fail "proxmox-backup-client ist nicht installiert – „Verbindung prüfen“ bietet die Installation an"
set --
@ADD@[ -n "$NS" ] && set -- "$@" --ns "$NS"
INFO="$(mktemp -d /tmp/pk95-linux.XXXXXX)" || fail "kein Platz in /tmp"
trap 'rm -rf "$INFO"' EXIT
cd "$INFO" || fail "kein Platz in /tmp"
grab() { f="$1"; shift; command -v "$1" >/dev/null 2>&1 || return 0; "$@" >"$f" 2>&1 || true; }
grab os-release.txt cat /etc/os-release
grab uname.txt uname -a
grab hostname.txt hostname -f
grab ip-addr.txt ip -d address
grab ip-route.txt ip route show table all
grab lsblk.txt lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS,MODEL,SERIAL,UUID
grab blkid.txt blkid
grab df.txt df -hT
grab fstab.txt cat /etc/fstab
[ -r /proc/mdstat ] && grab mdstat.txt cat /proc/mdstat
grab lvm.txt sh -c 'pvs; echo; vgs; echo; lvs -a'
grab zpool-status.txt zpool status
grab zfs-list.txt zfs list -o name,used,avail,refer,mountpoint
grab services.txt systemctl list-unit-files --state=enabled
grab packages.txt dpkg-query -W -f='${Package}\t${Version}\n'
grab rpm-packages.txt rpm -qa
grab docker.txt docker ps -a
grab pbs-versions.txt proxmox-backup-manager versions
grab pbs-datastores.txt proxmox-backup-manager datastore list
grab crontabs.txt sh -c 'for f in /etc/crontab /var/spool/cron/crontabs/*; do [ -f "$f" ] && { echo "== $f"; cat "$f"; }; done'
cat >LIESMICH.txt <<'PK95TXT'
@README@PK95TXT
cd /
proxmox-backup-client backup "$@" info.pxar:"$INFO" --backup-type host --backup-id "$ID"@EXCL@ \
  --exclude '*.iso' --exclude '*.qcow2' --exclude '*.vmdk' --exclude '.cache' </dev/null 2>&1
rc=$?
[ "$rc" -eq 0 ] && echo PK95-OK
exit "$rc"
`)
}
