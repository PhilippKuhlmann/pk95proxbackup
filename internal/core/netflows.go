package core

import (
	"context"
	"errors"
	"maps"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/graph"
	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/outbound"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/shares"
)

// Who talks to whom: every network connection the setup needs, with the side that opens it, the
// port and what it is for – made from the configuration, so it can be handed to whoever runs
// the firewall. A check tries each connection from the machine that opens it, as far as the
// appliance can act there.

// Kinds of machines (boxes of the picture).
const (
	NetUser      = "user"
	NetAppliance = "appliance"
	NetPVE       = "pve"
	NetPBS       = "pbs"
	NetNAS       = "nas"
	NetInternet  = "internet" // also mail servers and other services outside
)

// NetFlow is one needed connection; From opens it.
type NetFlow struct {
	From      string   `json:"from"`
	FromKind  string   `json:"from_kind"`
	FromAddrs []string `json:"from_addrs"`
	To        string   `json:"to"`
	ToKind    string   `json:"to_kind"`
	ToAddrs   []string `json:"to_addrs"`
	Proto     string   `json:"proto"` // TCP, UDP, TCP/UDP
	Port      string   `json:"port"`
	Use       string   `json:"use"`
	Optional  bool     `json:"optional"`         // not needed by the current setup
	Status    string   `json:"status,omitempty"` // after a check: ok, fail, unknown
	Note      string   `json:"note,omitempty"`   // what failed or why it cannot be checked

	probes []netProbe
	why    string // why there is no check
}

// netProbe tries one connection; an errNoProbe means it cannot be tried.
type netProbe struct {
	label string
	try   func(ctx context.Context) error
}

type errNoProbe string

func (e errNoProbe) Error() string { return string(e) }

const netProbeTimeout = 5 * time.Second

func addAddr(list []string, a string) []string {
	if a == "" || slices.Contains(list, a) {
		return list
	}
	return append(list, a)
}

func orPort(p, std int) int {
	if p == 0 {
		return std
	}
	return p
}

// dialProbe connects from the appliance.
func (c *Core) dialProbe(host string, port int) netProbe {
	addr := net.JoinHostPort(host, strconv.Itoa(port))
	return netProbe{addr, func(ctx context.Context) error {
		if c.NetDial != nil {
			return c.NetDial(ctx, addr)
		}
		conn, err := outbound.Dial(ctx, netProbeTimeout, addr)
		if err != nil {
			return err
		}
		return conn.Close()
	}}
}

// serverProbe connects from a Backup Server (with bash, which can open TCP connections).
func (c *Core) serverProbe(srv PBSServer, host string, port int) netProbe {
	if srv.Local {
		return c.dialProbe(host, port)
	}
	return netProbe{net.JoinHostPort(host, strconv.Itoa(port)), func(ctx context.Context) error {
		run, err := c.Runner(srv)
		if err != nil {
			return errNoProbe("Nur mit SSH-Zugang zu " + srv.Name + " prüfbar.")
		}
		// "true" first: a failing login is not a closed port.
		if _, err := run.Run(ctx, "true"); err != nil {
			return errNoProbe("SSH zu " + srv.Name + " geht nicht: " + err.Error())
		}
		_, err = run.Run(ctx, "timeout", strconv.Itoa(int(netProbeTimeout/time.Second)), "bash", "-c", "exec 3<>/dev/tcp/$0/$1", host, strconv.Itoa(port))
		return err
	}}
}

// applianceAddr is how others reach the appliance.
func (c *Core) applianceAddr(servers []PBSServer) string {
	for _, s := range servers {
		if s.Local && s.PublicHost != "" {
			return s.PublicHost
		}
	}
	return PrimaryIP()
}

// NetFlows lists the needed connections. Servers that do not answer are named in problems: what
// they talk to is then missing from the list.
func (c *Core) NetFlows(ctx context.Context) (flows []NetFlow, problems []string) {
	problems = []string{}
	servers, _ := c.Servers()
	clusters, _ := c.Clusters()
	sort.SliceStable(servers, func(i, j int) bool { return servers[i].Name < servers[j].Name })
	sort.SliceStable(clusters, func(i, j int) bool { return clusters[i].Name < clusters[j].Name })
	me := NetFlow{From: "Diese Appliance", FromKind: NetAppliance, FromAddrs: addAddr([]string{}, c.applianceAddr(servers)), Proto: "TCP"}

	flows = append(flows, c.flowsIn(me, servers)...)
	// Ask the servers at the same time, keep the order.
	perPVE, perPBS := make([][]NetFlow, len(clusters)), make([][]NetFlow, len(servers))
	errPVE, errPBS := make([]error, len(clusters)), make([]error, len(servers))
	var wg sync.WaitGroup
	for i, cl := range clusters {
		wg.Go(func() { perPVE[i], errPVE[i] = c.flowsPVE(ctx, me, cl, servers) })
	}
	for i, srv := range servers {
		wg.Go(func() { perPBS[i], errPBS[i] = c.flowsPBS(ctx, me, srv, servers) })
	}
	wg.Wait()
	for i, f := range perPVE {
		flows = append(flows, f...)
		if errPVE[i] != nil {
			problems = append(problems, clusters[i].Name+": "+errPVE[i].Error())
		}
	}
	for i, f := range perPBS {
		flows = append(flows, f...)
		if errPBS[i] != nil {
			problems = append(problems, servers[i].Name+": "+errPBS[i].Error())
		}
	}
	if !slices.ContainsFunc(servers, func(s PBSServer) bool { return s.Local }) {
		flows = append(flows, c.flowsPackages(me, PBSServer{Local: true})...)
	}
	return append(flows, c.flowsOut(me)...), problems
}

// flowsIn are the connections to the appliance from people.
func (c *Core) flowsIn(me NetFlow, servers []PBSServer) []NetFlow {
	in := NetFlow{From: "Browser", FromKind: NetUser, FromAddrs: []string{}, To: me.From, ToKind: NetAppliance, ToAddrs: me.FromAddrs, Proto: "TCP",
		why: "Eingehende Verbindungen lassen sich von hier nicht prüfen."}
	var out []NetFlow
	add := func(f NetFlow, port, use string, optional bool) {
		f.Port, f.Use, f.Optional = port, use, optional
		out = append(out, f)
	}
	if proxies := c.Access().TrustedProxies; len(proxies) > 0 {
		p := in
		p.From, p.FromAddrs = "Reverse Proxy", proxies
		add(p, "443", "Oberfläche der Appliance (HTTPS) über den Proxy", false)
	}
	add(in, "443", "Oberfläche der Appliance (HTTPS)", false)
	add(in, "80", "Leitet auf HTTPS um", true)
	for _, s := range servers {
		if s.Local {
			add(in, "8007", "Oberfläche des Backup-Servers auf der Appliance", true)
		}
	}
	return out
}

// flowsPVE are the connections between one Proxmox VE, the appliance and the Backup Servers.
func (c *Core) flowsPVE(ctx context.Context, me NetFlow, cl PVECluster, servers []PBSServer) ([]NetFlow, error) {
	api := me
	api.To, api.ToKind, api.ToAddrs = cl.Name, NetPVE, []string{cl.Host}
	api.Port = strconv.Itoa(orPort(cl.Port, 8006))
	api.Use = "Schnittstelle von Proxmox VE: Jobs, Wiederherstellung, Restore-Tests, Bildschirmfotos"
	api.probes = []netProbe{c.dialProbe(cl.Host, orPort(cl.Port, 8006))}
	for _, p := range cl.Peers {
		if !slices.Contains(api.ToAddrs, p.Host) {
			api.ToAddrs = append(api.ToAddrs, p.Host)
			api.probes = append(api.probes, c.dialProbe(p.Host, p.port(cl)))
		}
	}
	conf, configured := c.hostConf(cl.ID)
	shell := me
	shell.To, shell.ToKind, shell.ToAddrs, shell.Port = cl.Name, NetPVE, []string{}, strconv.Itoa(conf.Port)
	shell.Use, shell.Optional = "SSH: Host-Sicherung der Knoten und Dienstprüfung in Containern", !configured

	pve := c.PVEClient(cl)
	addrs, online, names, err := hostAddrs(ctx, pve, cl)
	var storages []prox.Storage
	if err == nil {
		storages, err = pve.Storages(ctx)
	}
	if err != nil {
		shell.ToAddrs = api.ToAddrs
		for _, a := range shell.ToAddrs {
			shell.probes = append(shell.probes, c.dialProbe(a, conf.Port))
		}
		return []NetFlow{api, shell}, err
	}
	for _, n := range names {
		a := conf.Addrs[n]
		if a == "" {
			a = addrs[n]
		}
		if a != "" && !slices.Contains(shell.ToAddrs, a) {
			shell.ToAddrs = append(shell.ToAddrs, a)
			shell.probes = append(shell.probes, c.dialProbe(a, conf.Port))
		}
	}
	out := []NetFlow{api, shell}

	// Proxmox VE → Backup Servers, one line per address.
	type target struct {
		flow     NetFlow
		storages []prox.Storage
	}
	var targets []*target
	used := map[string]bool{}
	for _, st := range storages {
		if st.Type != "pbs" {
			continue
		}
		port := strconv.Itoa(orPort(st.Port, 8007))
		var t *target
		for _, x := range targets {
			if x.flow.ToAddrs[0] == st.Server && x.flow.Port == port {
				t = x
			}
		}
		if t == nil {
			t = &target{flow: NetFlow{From: cl.Name, FromKind: NetPVE, FromAddrs: []string{}, To: st.Server, ToKind: NetPBS, ToAddrs: []string{st.Server}, Proto: "TCP", Port: port}}
			if srv, ok := c.MatchServer(st); ok {
				used[srv.ID] = true
				t.flow.To, t.flow.ToKind = netServer(me, srv)
			}
			targets = append(targets, t)
		}
		t.storages = append(t.storages, st)
	}
	sort.SliceStable(targets, func(i, j int) bool { return targets[i].flow.To < targets[j].flow.To })
	for _, t := range targets {
		f, label := t.flow, []string{}
		for _, st := range t.storages {
			label = append(label, st.Storage)
		}
		sort.Strings(label)
		f.Use = "Sichern und Wiederherstellen (Speicher " + strings.Join(label, ", ") + ")"
		for _, n := range names {
			var here []string
			for _, st := range t.storages {
				if st.Disable != 1 && (st.Nodes == "" || slices.Contains(strings.Split(st.Nodes, ","), n)) {
					here = append(here, st.Storage)
				}
			}
			if len(here) == 0 {
				continue
			}
			f.FromAddrs = addAddr(f.FromAddrs, addrs[n])
			f.probes = append(f.probes, storageProbe(pve, n, online[n], here))
		}
		if len(f.probes) == 0 {
			f.why = "Der Speicher ist in Proxmox VE abgeschaltet."
		}
		out = append(out, f)
	}
	for _, srv := range servers {
		if used[srv.ID] || srv.Address() == "" {
			continue
		}
		f := NetFlow{From: cl.Name, FromKind: NetPVE, FromAddrs: []string{}, ToAddrs: []string{srv.Address()}, Proto: "TCP", Port: "8007", Optional: true,
			Use: "Erst nötig, wenn dort ein Datastore als Speicher eingetragen wird – auch für Wiederherstellung und Restore-Tests",
			why: "Prüfbar, sobald ein Speicher eingetragen ist."}
		if !srv.Local {
			f.Port = strconv.Itoa(orPort(srv.Port, 8007))
		}
		f.To, f.ToKind = netServer(me, srv)
		for _, n := range names {
			f.FromAddrs = addAddr(f.FromAddrs, addrs[n])
		}
		out = append(out, f)
	}
	return out, nil
}

// netServer is name and kind of a Backup Server: the one inside the appliance is the appliance.
func netServer(me NetFlow, srv PBSServer) (name, kind string) {
	if srv.Local {
		return me.From, NetAppliance
	}
	return srv.Name, NetPBS
}

// storageProbe asks Proxmox VE whether a node reaches one of its storages on the Backup Server.
func storageProbe(pve *prox.PVE, node string, online bool, storages []string) netProbe {
	return netProbe{node, func(ctx context.Context) error {
		if !online {
			return errNoProbe("Knoten " + node + " ist aus.")
		}
		list, err := pve.NodeStorages(ctx, node, "")
		if err != nil {
			return errNoProbe(node + ": " + err.Error())
		}
		for _, st := range list {
			if st.Active == 1 && slices.Contains(storages, st.Storage) {
				return nil
			}
		}
		return errors.New("Speicher in Proxmox VE nicht aktiv")
	}}
}

var (
	shareHostRe = regexp.MustCompile(`^(?://)?(\[[^\]]+\]|[^:/]+)`)
	sharePortRe = regexp.MustCompile(`(?:^|,)port=(\d+)`)
)

// flowsPBS are the connections to and from one Backup Server.
func (c *Core) flowsPBS(ctx context.Context, me NetFlow, srv PBSServer, servers []PBSServer) ([]NetFlow, error) {
	from := me
	var out []NetFlow
	if !srv.Local {
		api := me
		api.To, api.ToKind, api.ToAddrs, api.Port = srv.Name, NetPBS, []string{srv.Host}, strconv.Itoa(orPort(srv.Port, 8007))
		api.Use = "Schnittstelle des Backup-Servers: Datastores, Jobs, Sicherung der Appliance"
		api.probes = []netProbe{c.dialProbe(srv.Host, orPort(srv.Port, 8007))}
		shell := api
		host := srv.SSHHost
		if host == "" {
			host = srv.Host
		}
		shell.ToAddrs, shell.Port, shell.Optional = []string{host}, strconv.Itoa(orPort(srv.SSHPort, 22)), !srv.SSHEnabled
		shell.Use = "SSH: Freigaben (NFS/SMB), Platten und Updates auf dem Backup-Server"
		shell.probes = []netProbe{c.dialProbe(host, orPort(srv.SSHPort, 22))}
		out = append(out, api, shell)
		from = NetFlow{From: srv.Name, FromKind: NetPBS, FromAddrs: []string{srv.Address()}, Proto: "TCP"}
	}
	list, _ := c.Shares()
	for _, sh := range list {
		if sh.ServerID == srv.ID {
			out = append(out, c.flowShare(from, srv, sh))
		}
	}
	pbs := c.PBSClient(srv)
	jobs, err := pbs.Jobs(ctx, "sync")
	if err == nil {
		var remotes []prox.Remote
		if remotes, err = pbs.Remotes(ctx); err == nil {
			out = append(out, c.flowsSync(me, from, srv, servers, jobs, remotes)...)
		}
	}
	// Backup Servers before version 4 know no S3: no error.
	if eps, e := pbs.S3Endpoints(ctx); e == nil {
		sort.Slice(eps, func(i, j int) bool { return eps[i].ID < eps[j].ID })
		for _, ep := range eps {
			host := strings.ReplaceAll(ep.Endpoint, "{{region}}", ep.Region)
			plain := strings.ReplaceAll(host, "{{bucket}}.", "")
			f := from
			f.To, f.ToKind, f.ToAddrs = "S3-Speicher "+ep.ID, NetInternet, []string{strings.ReplaceAll(host, "{{bucket}}", "*")}
			f.Port, f.Use = strconv.Itoa(orPort(ep.Port, 443)), "Datastores in der Cloud (S3)"
			f.probes = []netProbe{c.serverProbe(srv, plain, orPort(ep.Port, 443))}
			out = append(out, f)
		}
	}
	return append(out, c.flowsPackages(from, srv)...), err
}

// aptDir holds the package sources of this machine.
var aptDir = "/etc/apt"

var (
	aptURLRe = regexp.MustCompile(`\bhttps?://[^\s\]]+`)
	aptOffRe = regexp.MustCompile(`(?mi)^enabled:\s*(no|false|0|off)\s*$`)
)

// aptHosts reads where this machine gets its packages from: port → hosts.
func aptHosts(dir string) map[int][]string {
	files := []string{filepath.Join(dir, "sources.list")}
	for _, g := range []string{"sources.list.d/*.list", "sources.list.d/*.sources", "mirrors/*.list"} {
		m, _ := filepath.Glob(filepath.Join(dir, g))
		files = append(files, m...)
	}
	out := map[int][]string{}
	for _, file := range files {
		b, _ := os.ReadFile(file)
		for _, part := range strings.Split(string(b), "\n\n") {
			if aptOffRe.MatchString(part) {
				continue
			}
			for _, line := range strings.Split(part, "\n") {
				if strings.HasPrefix(strings.TrimSpace(line), "#") {
					continue
				}
				for _, raw := range aptURLRe.FindAllString(line, -1) {
					if host, port := urlTarget(raw); host != "" {
						out[port] = addAddr(out[port], host)
					}
				}
			}
		}
	}
	return out
}

// urlTarget is host and port of a URL.
func urlTarget(raw string) (string, int) {
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" {
		return "", 0
	}
	if n, err := strconv.Atoi(u.Port()); err == nil {
		return u.Hostname(), n
	}
	if u.Scheme == "http" {
		return u.Hostname(), 80
	}
	return u.Hostname(), 443
}

// flowsPackages are the package sources of a machine: those of the appliance are read, for other
// Backup Servers the usual ones are named.
func (c *Core) flowsPackages(from NetFlow, srv PBSServer) []NetFlow {
	const enterprise = "enterprise.proxmox.com"
	hosts := map[int][]string{}
	if srv.Local {
		hosts = aptHosts(aptDir)
	}
	if len(hosts) == 0 {
		hosts[80] = []string{"deb.debian.org", "security.debian.org", "download.proxmox.com"}
	}
	if !slices.Contains(hosts[443], enterprise) {
		hosts[0] = []string{enterprise}
	}
	var out []NetFlow
	for _, port := range slices.Sorted(maps.Keys(hosts)) {
		f := from
		f.To, f.ToKind, f.ToAddrs, f.Port = "Paketquellen", NetInternet, hosts[port], strconv.Itoa(port)
		f.Use = "Updates von Debian und Proxmox"
		if port == 0 {
			port, f.Port, f.Optional = 443, "443", true
			f.Use = "Updates mit Proxmox-Subscription, Signaturschlüssel bei der Installation"
		}
		for _, h := range f.ToAddrs {
			f.probes = append(f.probes, c.serverProbe(srv, h, port))
		}
		out = append(out, f)
	}
	sort.SliceStable(out, func(i, j int) bool { return !out[i].Optional && out[j].Optional })
	return out
}

func (c *Core) flowShare(from NetFlow, srv PBSServer, sh shares.Share) NetFlow {
	f := from
	host := ""
	if m := shareHostRe.FindStringSubmatch(sh.Source); m != nil {
		host = strings.Trim(m[1], "[]")
	}
	port := 2049
	f.Use = "NFS-Freigabe „" + sh.Name + "“ (NFS 4; mit NFS 3 zusätzlich Port 111 und mountd)"
	if sh.Type == "cifs" {
		port, f.Use = 445, "SMB-Freigabe „"+sh.Name+"“"
	}
	if m := sharePortRe.FindStringSubmatch(sh.Options); m != nil {
		if n, err := strconv.Atoi(m[1]); err == nil {
			port = n
		}
	}
	f.To, f.ToKind, f.ToAddrs, f.Port = sh.Name, NetNAS, []string{host}, strconv.Itoa(port)
	f.probes = []netProbe{c.serverProbe(srv, host, port)}
	return f
}

// flowsSync are the copy jobs with another Backup Server: the server that holds the job opens
// the connection, whether it fetches or sends.
func (c *Core) flowsSync(me, from NetFlow, srv PBSServer, servers []PBSServer, jobs []prox.Job, remotes []prox.Remote) []NetFlow {
	type dirs struct{ pull, push bool }
	use := map[string]*dirs{}
	for _, j := range jobs {
		if j.Remote == "" {
			continue
		}
		if use[j.Remote] == nil {
			use[j.Remote] = &dirs{}
		}
		if j.Direction == "push" {
			use[j.Remote].push = true
		} else {
			use[j.Remote].pull = true
		}
	}
	sort.Slice(remotes, func(i, j int) bool { return remotes[i].Name < remotes[j].Name })
	var out []NetFlow
	for _, r := range remotes {
		d := use[r.Name]
		if d == nil {
			continue
		}
		f := from
		f.To, f.ToKind, f.ToAddrs, f.Port = r.Host, NetPBS, []string{r.Host}, strconv.Itoa(orPort(r.Port, 8007))
		for _, s := range servers {
			fp := prox.NormalizeFingerprint(r.Fingerprint)
			if r.Host == s.Address() || r.Host == s.Host || (fp != "" && fp == prox.NormalizeFingerprint(s.Fingerprint)) {
				f.To, f.ToKind = netServer(me, s)
				break
			}
		}
		switch {
		case d.pull && d.push:
			f.Use = "Kopierjobs: holt und schickt Sicherungen"
		case d.push:
			f.Use = "Kopierjob: schickt Sicherungen dorthin"
		default:
			f.Use = "Kopierjob: holt Sicherungen von dort"
		}
		f.probes = []netProbe{c.serverProbe(srv, r.Host, orPort(r.Port, 8007))}
		out = append(out, f)
	}
	return out
}

// flowsOut are the connections of the appliance to services: messages, updates, names, time.
func (c *Core) flowsOut(me NetFlow) []NetFlow {
	var out []NetFlow
	add := func(to, port, use string, hosts ...string) {
		f := me
		f.To, f.ToKind, f.ToAddrs, f.Port, f.Use = to, NetInternet, hosts, port, use
		n, _ := strconv.Atoi(port)
		for _, h := range hosts {
			f.probes = append(f.probes, c.dialProbe(h, n))
		}
		out = append(out, f)
	}
	ns := c.NotifySettings()
	if ns.MailEnabled && ns.MailVia == notify.ViaMicrosoft {
		add("Microsoft 365", "443", "Benachrichtigungen und Berichte per E-Mail", graph.LoginHost, graph.APIHost)
	} else if ns.MailEnabled && ns.SMTPHost != "" {
		add("Mailserver", strconv.Itoa(orPort(ns.SMTPPort, 587)), "Benachrichtigungen und Berichte per E-Mail", ns.SMTPHost)
	}
	// Only host and port: the path of a webhook can be a secret.
	byURL := func(to, raw, use string) {
		if host, port := urlTarget(raw); host != "" {
			add(to, strconv.Itoa(port), use, host)
		}
	}
	if ns.HookEnabled {
		byURL("Webhook", ns.HookURL, "Benachrichtigungen per Webhook")
	}
	if ns.TelegramEnabled {
		byURL("Telegram", notify.TelegramAPI, "Benachrichtigungen per Telegram")
	}
	add("GitHub", "443", "Updates der Appliance", "api.github.com", "github.com", "release-assets.githubusercontent.com")

	f := me
	f.To, f.ToKind, f.ToAddrs, f.Proto, f.Port = "DNS-Server", NetInternet, nameservers("/etc/resolv.conf"), "TCP/UDP", "53"
	f.Use, f.why = "Namen auflösen", "UDP lässt sich nicht zuverlässig prüfen."
	t := f
	t.To, t.ToAddrs, t.Proto, t.Port = "Zeitserver", []string{}, "UDP", "123"
	t.Use = "Uhrzeit (NTP) – nötig für Zeitpläne und Zwei-Faktor-Codes"
	return append(out, f, t)
}

// nameservers reads the DNS servers of this machine (not a resolver on the machine itself).
func nameservers(file string) []string {
	if i := identity.Load(); i != nil {
		return append([]string{}, i.DNS...)
	}
	out := []string{}
	b, _ := os.ReadFile(file)
	for _, line := range strings.Split(string(b), "\n") {
		if f := strings.Fields(line); len(f) > 1 && f[0] == "nameserver" {
			if ip := net.ParseIP(f[1]); ip != nil && !ip.IsLoopback() {
				out = addAddr(out, f[1])
			}
		}
	}
	return out
}

// CheckNetFlows tries the connections and sets their status.
func (c *Core) CheckNetFlows(ctx context.Context, flows []NetFlow) {
	sem := make(chan struct{}, 12)
	var wg sync.WaitGroup
	for i := range flows {
		f := &flows[i]
		f.Status, f.Note = "unknown", f.why
		if len(f.probes) == 0 {
			continue
		}
		errs := make([]error, len(f.probes))
		var one sync.WaitGroup
		for k, p := range f.probes {
			one.Add(1)
			wg.Go(func() {
				defer one.Done()
				sem <- struct{}{}
				defer func() { <-sem }()
				pctx, cancel := context.WithTimeout(ctx, 3*netProbeTimeout)
				defer cancel()
				errs[k] = p.try(pctx)
			})
		}
		wg.Go(func() {
			one.Wait()
			f.Status, f.Note = judgeProbes(f.probes, errs)
		})
	}
	wg.Wait()
}

// judgeProbes sums up the tries of one connection: one closed address makes it fail.
func judgeProbes(probes []netProbe, errs []error) (status, note string) {
	var failed, skipped []string
	for i, err := range errs {
		var no errNoProbe
		switch {
		case err == nil:
		case errors.As(err, &no):
			if !slices.Contains(skipped, string(no)) {
				skipped = append(skipped, string(no))
			}
		default:
			failed = append(failed, probes[i].label+": "+dialReason(err))
		}
	}
	switch {
	case len(failed) > 0:
		return "fail", strings.Join(append(failed, skipped...), " · ")
	case len(skipped) > 0:
		return "unknown", strings.Join(skipped, " ")
	}
	return "ok", ""
}

// dialReason words the usual reasons of a failed connection.
func dialReason(err error) string {
	var dns *net.DNSError
	s := err.Error()
	switch {
	case errors.As(err, &dns) || strings.Contains(s, "Name or service not known") || strings.Contains(s, "name resolution"):
		return "Name lässt sich nicht auflösen"
	case strings.Contains(s, "refused"):
		return "abgewiesen – dort läuft auf dem Port nichts, oder eine Firewall weist ab"
	case errors.Is(err, context.DeadlineExceeded) || strings.Contains(s, "timeout") || strings.Contains(s, "timed out") || strings.Contains(s, "exited with status 124") || strings.Contains(s, "exit status 124"):
		return "keine Antwort – meist blockt eine Firewall"
	case strings.Contains(s, "no route") || strings.Contains(s, "No route") || strings.Contains(s, "unreachable"):
		return "kein Weg dorthin (Route oder Firewall)"
	}
	return s
}
