package fake

import (
	"encoding/json"
	"fmt"
	"maps"
	"math/rand/v2"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/enckey"
	"pk95proxbackup/internal/prox"
)

// RestoreDuration is how long a simulated restore runs (tests shorten it).
var RestoreDuration = 20 * time.Second

// PVENoPrivs makes the next Setup simulate an API token without rights.
var PVENoPrivs bool

// VzdumpDuration is how long a simulated backup runs (tests shorten it).
var VzdumpDuration = 25 * time.Second

// PVE is a simulated Proxmox VE cluster.
type PVE struct {
	mu                  sync.Mutex
	nodes               []string
	guests              []prox.Guest
	smbios              map[int]string
	usbCfg              map[int]map[string]string
	usb                 map[string][]prox.USBDevice
	storages            []prox.Storage
	jobs                []prox.BackupJob
	tasks               tasks
	storageFingerprints map[string]string
	cfg                 map[int]map[string]string
	started             map[int]time.Time
	jobN                int
	// NoPrivs simulates a token without rights (privilege separation, no ACL).
	NoPrivs bool
	asRoot  bool // the request being served came from root@pam (password login)
	disks   map[string][]NodeDisk
	layout  map[string]NodeLayout
	// OnBackup writes a backup onto a datastore of a Backup Server (nil: backups go nowhere).
	// It fails when the datastore cannot take it (a USB disk that is not mounted).
	OnBackup func(datastore, owner, typ, id string, t time.Time, size int64) error
	failNext map[string]int            // path → requests still to fail (a slow or broken answer)
	lateNext map[string]int            // "METHOD path" → requests carried out, but answered with an error
	restored map[int]map[string]string // config of a guest as its restore created it
	// every node answers on its own address with its own certificate; a node that is down
	// drops the connection
	nodeAddr map[string]string
	cluster  string   // name in /cluster/status
	ips      []string // addresses in /cluster/status, by node
	nodeFP   map[string]string
	down     map[string]bool
	// writing files back into guests (writeback.go)
	agentOS     map[int]string // running demo guests with a guest agent: linux, windows
	gfs         map[int]*guestFS
	backupFiles map[string][]byte
	fileWrites  map[int]int
	execOut     map[int]execResult
	execPID     int
}

// Node serves the API as the given node (it is down after SetDown).
func (p *PVE) Node(name string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p.mu.Lock()
		down := p.down[name]
		p.mu.Unlock()
		if down {
			if hj, ok := w.(http.Hijacker); ok {
				if conn, _, err := hj.Hijack(); err == nil {
					conn.Close()
					return
				}
			}
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		p.ServeHTTP(w, r)
	})
}

// SetNodeEndpoint records where a node answers (host:port) and the fingerprint of its certificate.
func (p *PVE) SetNodeEndpoint(name, addr, fingerprint string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.nodeAddr == nil {
		p.nodeAddr, p.nodeFP = map[string]string{}, map[string]string{}
	}
	p.nodeAddr[name], p.nodeFP[name] = addr, fingerprint
}

// nodeIP is the address of node i in /cluster/status.
func (p *PVE) nodeIP(i int) string {
	if i < len(p.ips) {
		return p.ips[i]
	}
	return fmt.Sprintf("192.168.10.%d", 11+i)
}

// NodeAddr returns where the simulated node answers (host and port).
func (p *PVE) NodeAddr(name string) (string, int) {
	p.mu.Lock()
	a := p.nodeAddr[name]
	p.mu.Unlock()
	h, ps, err := net.SplitHostPort(a)
	if err != nil {
		return "", 0
	}
	n, _ := strconv.Atoi(ps)
	return h, n
}

// SetDown switches a node off (connections are dropped) or on again.
func (p *PVE) SetDown(name string, down bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.down == nil {
		p.down = map[string]bool{}
	}
	p.down[name] = down
}

// FailNext lets the next n requests to path fail (500), like a Proxmox VE that answers late.
func (p *PVE) FailNext(path string, n int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.failNext == nil {
		p.failNext = map[string]int{}
	}
	p.failNext[path] = n
}

// LateNext lets the next n requests with method to path take effect but answer with an error
// (500), like a Proxmox VE that did the work but whose answer came too late.
func (p *PVE) LateNext(method, path string, n int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.lateNext == nil {
		p.lateNext = map[string]int{}
	}
	p.lateNext[method+" "+path] = n
}

// RestoredConfig is the config of a guest as its restore created it (before any change).
func (p *PVE) RestoredConfig(vmid int) map[string]string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return maps.Clone(p.restored[vmid])
}

// discardWriter swallows an answer (see LateNext).
type discardWriter struct{ h http.Header }

func (d *discardWriter) Header() http.Header {
	if d.h == nil {
		d.h = http.Header{}
	}
	return d.h
}
func (d *discardWriter) Write(b []byte) (int, error) { return len(b), nil }
func (d *discardWriter) WriteHeader(int)             {}

// NodeLayout is what lies on the disks of a node: LVM volume groups and ZFS pools with their
// devices, directory storages with their device.
type NodeLayout struct {
	LVM  map[string][]string
	ZFS  map[string][]string
	Dirs []prox.NodeDirectory
}

// SetNodeLayout sets the storage layout of a node.
func (p *PVE) SetNodeLayout(node string, l NodeLayout) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.layout == nil {
		p.layout = map[string]NodeLayout{}
	}
	p.layout[node] = l
}

// SetVMDisks sets the drive entries (scsi0 …) of a VM's configuration.
func (p *PVE) SetVMDisks(id int, drives map[string]string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.usbCfg[id] == nil {
		p.usbCfg[id] = map[string]string{}
	}
	for k, v := range drives {
		p.usbCfg[id][k] = v
	}
}

// DriveSize is the size of a drive of a VM ("size=3500G").
func (p *PVE) DriveSize(id int, drive string) int64 {
	p.mu.Lock()
	defer p.mu.Unlock()
	return driveBytes(p.usbCfg[id][drive])
}

var driveSizeRe = regexp.MustCompile(`size=(\d+)([KMGT]?)`)

func driveBytes(val string) int64 {
	m := driveSizeRe.FindStringSubmatch(val)
	if m == nil {
		return 0
	}
	n, _ := strconv.ParseInt(m[1], 10, 64)
	return n << map[string]int{"": 0, "K": 10, "M": 20, "G": 30, "T": 40}[m[2]]
}

// resizeDisk answers PUT …/qemu/{vmid}/resize: size "2048G" or "+500G".
func (p *PVE) resizeDisk(w http.ResponseWriter, node string, id int, f url.Values) {
	cfg := p.cfg[id]
	if cfg == nil || cfg[f.Get("disk")] == "" {
		cfg = p.usbCfg[id]
	}
	val := cfg[f.Get("disk")]
	if val == "" {
		apiErr(w, 500, "disk '"+f.Get("disk")+"' does not exist")
		return
	}
	old := driveBytes(val)
	size := f.Get("size")
	n := driveBytes("size=" + strings.TrimPrefix(size, "+"))
	if strings.HasPrefix(size, "+") {
		n += old
	}
	if n < old {
		apiErr(w, 500, "shrinking disks is not supported")
		return
	}
	cfg[f.Get("disk")] = driveSizeRe.ReplaceAllString(val, "size="+strconv.FormatInt(n>>30, 10)+"G")
	data(w, p.tasks.start(node, "resize", strconv.Itoa(id), time.Second, nil, nil))
}

// RootPassword is the password of root@pam in the demo (password login for USB passthrough).
var RootPassword = "demo-root"

const (
	rootTicket = "PVE:root@pam:6AF0C3B2::fake"
	rootCSRF   = "6AF0C3B2:fake"
)

// realUSB rejects a host USB device set by anyone but root@pam, like Proxmox VE does
// (an API token is not root@pam, even the one of root).
func (p *PVE) realUSB(w http.ResponseWriter, f url.Values) bool {
	if p.asRoot {
		return false
	}
	for k := range f {
		if strings.HasPrefix(k, "usb") && strings.HasPrefix(f.Get(k), "host=") && !strings.HasPrefix(f.Get(k), "host=spice") {
			apiErr(w, 500, "only root can set '"+k+"' config for real devices")
			return true
		}
	}
	return false
}

// NewPVE creates a cluster with the given nodes.
func NewPVE(nodes []string) *PVE {
	return &PVE{nodes: nodes, smbios: map[int]string{}, usbCfg: map[int]map[string]string{}, usb: map[string][]prox.USBDevice{},
		cfg: map[int]map[string]string{}, started: map[int]time.Time{}}
}

// AddGuest adds a VM (qemu) or container (lxc).
func (p *PVE) AddGuest(id int, name, node, typ, status string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.guests = append(p.guests, prox.Guest{VMID: id, Name: name, Node: node, Type: typ, Status: status, MaxDisk: 64 * gib, MaxMem: 4 * gib})
}

// SetPool puts a guest into a resource pool.
func (p *PVE) SetPool(id int, pool string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for i := range p.guests {
		if p.guests[i].VMID == id {
			p.guests[i].Pool = pool
		}
	}
}

// AddTemplate adds a template (a VM or container that is never started or backed up).
func (p *PVE) AddTemplate(id int, name, node, typ string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.guests = append(p.guests, prox.Guest{VMID: id, Name: name, Node: node, Type: typ, Status: "stopped", Template: 1, MaxDisk: 32 * gib})
}

// SetSMBIOS sets the SMBIOS UUID of a VM.
func (p *PVE) SetSMBIOS(id int, uuid string) { p.smbios[id] = uuid }

// AddStorage adds a storage definition.
func (p *PVE) AddStorage(s prox.Storage) { p.storages = append(p.storages, s) }

// RemoveStorage takes a storage out of the cluster.
func (p *PVE) RemoveStorage(id string) {
	p.storages = slices.DeleteFunc(p.storages, func(s prox.Storage) bool { return s.Storage == id })
}

// StorageList returns the storage definitions (for tests).
func (p *PVE) StorageList() []prox.Storage {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]prox.Storage(nil), p.storages...)
}

// AddJob adds a backup job.
func (p *PVE) AddJob(j prox.BackupJob) { p.jobs = append(p.jobs, j) }

func (p *PVE) guest(id int) *prox.Guest {
	for i := range p.guests {
		if p.guests[i].VMID == id {
			return &p.guests[i]
		}
	}
	return nil
}

func (p *PVE) jobParams(j *prox.BackupJob, f url.Values) {
	for _, d := range strings.Split(f.Get("delete"), ",") {
		switch d {
		case "vmid":
			j.VMID = ""
		case "exclude":
			j.Exclude = ""
		case "all":
			j.All = 0
		case "node":
			j.Node = ""
		case "comment":
			j.Comment = ""
		case "notes-template":
			j.NotesTemplate = ""
		case "prune-backups":
			j.PruneBackups = ""
		case "mailto":
			j.MailTo = ""
		case "notification-mode":
			j.NotificationMode = ""
		}
	}
	set := func(k string, dst *string) {
		if v, ok := f[k]; ok {
			*dst = v[0]
		}
	}
	set("schedule", &j.Schedule)
	set("storage", &j.Storage)
	set("mode", &j.Mode)
	set("vmid", &j.VMID)
	set("exclude", &j.Exclude)
	set("node", &j.Node)
	set("comment", &j.Comment)
	set("notes-template", &j.NotesTemplate)
	set("prune-backups", (*string)(&j.PruneBackups))
	set("mailto", &j.MailTo)
	set("notification-mode", &j.NotificationMode)
	if v, ok := f["all"]; ok {
		j.All = atoi(v[0])
	}
	if v, ok := f["enabled"]; ok {
		e := atoi(v[0])
		j.Enabled = &e
	}
}

func (p *PVE) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api2/json")
	// Password login of root@pam (ticket and CSRF token, like the web UI).
	if path == "/access/ticket" && r.Method == "POST" {
		f := form(r)
		if f.Get("username") != "root@pam" || f.Get("password") != RootPassword {
			apiErr(w, 401, "authentication failure")
			return
		}
		data(w, map[string]string{"ticket": rootTicket, "CSRFPreventionToken": rootCSRF, "username": "root@pam"})
		return
	}
	root := false
	if c, err := r.Cookie("PVEAuthCookie"); err == nil && c.Value == rootTicket {
		if r.Method != "GET" && r.Header.Get("CSRFPreventionToken") != rootCSRF {
			apiErr(w, 401, "invalid csrf token")
			return
		}
		root = true
	} else if !strings.HasPrefix(r.Header.Get("Authorization"), "PVEAPIToken=") {
		apiErr(w, 401, "authentication failure")
		return
	}
	seg := strings.Split(strings.Trim(path, "/"), "/")
	f := form(r)
	m := r.Method
	if len(seg) == 6 && seg[0] == "nodes" && seg[2] == "storage" && seg[4] == "file-restore" {
		switch seg[5] {
		case "list":
			p.fileList(w, f.Get("volume"), f.Get("filepath"))
		case "download":
			p.fileDownload(w, f.Get("filepath"))
		}
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.asRoot = root
	if p.failNext[path] > 0 {
		p.failNext[path]--
		apiErr(w, 500, "got timeout")
		return
	}
	if late := r.Method + " " + path; p.lateNext[late] > 0 {
		p.lateNext[late]--
		answer := w
		w = &discardWriter{}
		defer apiErr(answer, 500, "got timeout")
	}
	if p.NoPrivs {
		// Like Proxmox VE: lists come back empty, the job list needs Sys.Audit.
		switch path {
		case "/cluster/resources", "/cluster/backup-info/not-backed-up", "/storage":
			data(w, []any{})
			return
		case "/cluster/backup":
			apiErr(w, 403, "Permission check failed (/, Sys.Audit)")
			return
		}
	}
	switch {
	case path == "/version":
		data(w, map[string]string{"version": "9.0.10", "release": "9.0"})
	case path == "/access/permissions":
		root := map[string]int{}
		if !p.NoPrivs {
			for _, pr := range prox.PVERequiredPrivs {
				root[pr] = 1
			}
			root["VM.Config.Disk"] = 1 // like a root token: also enlarging VM disks
		}
		data(w, map[string]map[string]int{"/": root})
	case path == "/nodes":
		out := []prox.Node{}
		for _, n := range p.nodes {
			out = append(out, prox.Node{Node: n, Status: "online", CPU: 0.12, MaxCPU: 16, Mem: 22 * gib, MaxMem: 64 * gib, Uptime: 1200000})
		}
		data(w, out)
	case path == "/cluster/status":
		out := []prox.ClusterMember{{Type: "cluster", Name: p.cluster}}
		for i, n := range p.nodes {
			out = append(out, prox.ClusterMember{Type: "node", Name: n, IP: p.nodeIP(i), Online: 1, Local: map[bool]int{true: 1}[i == 0]})
		}
		data(w, out)
	case len(seg) == 4 && seg[0] == "nodes" && seg[2] == "certificates" && seg[3] == "info":
		if p.down[seg[1]] {
			apiErr(w, 595, "no route to host")
			return
		}
		fp := p.nodeFP[seg[1]]
		if fp == "" {
			fp = prox.FormatFingerprint(fmt.Sprintf("%064x", len(seg[1])))
		}
		data(w, []prox.NodeCertificate{{Filename: "pve-root-ca.pem", Fingerprint: "AA:BB"}, {Filename: "pve-ssl.pem", Fingerprint: fp}})
	case path == "/cluster/resources":
		data(w, p.guests)
	case path == "/cluster/backup-info/not-backed-up":
		covered := map[int]bool{}
		for _, j := range p.jobs {
			ex, in := idSet(j.Exclude), idSet(j.VMID)
			for _, g := range p.guests {
				id := strconv.Itoa(g.VMID)
				if j.All != 0 && !ex[id] || in[id] || j.Pool != "" && g.Pool == j.Pool {
					covered[g.VMID] = true
				}
			}
		}
		out := []prox.Guest{}
		for _, g := range p.guests {
			if !covered[g.VMID] {
				out = append(out, g)
			}
		}
		data(w, out)
	case path == "/cluster/nextid":
		max := 100
		for _, g := range p.guests {
			if g.VMID >= max {
				max = g.VMID + 1
			}
		}
		data(w, strconv.Itoa(max))
	case path == "/storage" && m == "GET":
		// like Proxmox VE (a Perl hash): any order
		out := slices.Clone(p.storages)
		rand.Shuffle(len(out), func(i, j int) { out[i], out[j] = out[j], out[i] })
		data(w, out)
	case path == "/storage" && m == "POST":
		for _, s := range p.storages {
			if s.Storage == f.Get("storage") {
				apiErr(w, 500, "create storage failed: storage ID '"+s.Storage+"' already defined")
				return
			}
		}
		if strings.HasPrefix(f.Get("username"), "pk95-pve@pbs!") && !mayUse(f.Get("datastore"), f.Get("username")) {
			apiErr(w, 500, "create storage failed: "+f.Get("storage")+": Cannot find datastore '"+f.Get("datastore")+"', check permissions and existence!")
			return
		}
		port := atoi(f.Get("port"))
		keyFP := ""
		if k := f.Get("encryption-key"); k != "" {
			_, fp, err := enckey.Parse(k)
			if err != nil {
				apiErr(w, 500, "create storage failed: Value does not seems like a valid, JSON formatted encryption key!")
				return
			}
			keyFP = fp
		}
		p.storages = append(p.storages, prox.Storage{Storage: f.Get("storage"), Type: f.Get("type"), Content: f.Get("content"), Server: f.Get("server"), Port: port, Nodes: f.Get("nodes"),
			Datastore: f.Get("datastore"), Username: f.Get("username"), Fingerprint: f.Get("fingerprint"), Namespace: f.Get("namespace"), EncryptionKey: keyFP})
		data(w, nil)
	case len(seg) == 2 && seg[0] == "storage" && m == "PUT":
		for i := range p.storages {
			if p.storages[i].Storage != seg[1] {
				continue
			}
			if v := f.Get("disable"); v != "" {
				p.storages[i].Disable = atoi(v)
			}
			if f.Get("delete") == "disable" {
				p.storages[i].Disable = 0
			}
			if f.Get("delete") == "encryption-key" {
				p.storages[i].EncryptionKey = ""
			} else if k := f.Get("encryption-key"); k != "" {
				_, fp, err := enckey.Parse(k)
				if err != nil {
					apiErr(w, 500, "update storage failed: Value does not seems like a valid, JSON formatted encryption key!")
					return
				}
				p.storages[i].EncryptionKey = fp
			}
			data(w, nil)
			return
		}
		apiErr(w, 500, "update storage failed: storage '"+seg[1]+"' does not exist")
	case len(seg) == 2 && seg[0] == "storage" && m == "DELETE":
		keep := p.storages[:0]
		for _, s := range p.storages {
			if s.Storage != seg[1] {
				keep = append(keep, s)
			}
		}
		p.storages = keep
		data(w, nil)
	case len(seg) == 3 && seg[0] == "nodes" && seg[2] == "storage":
		out := []prox.NodeStorage{}
		for _, s := range p.storages {
			if c := f.Get("content"); c != "" && !strings.Contains(s.Content, c) {
				continue
			}
			if s.Nodes != "" && !slices.Contains(strings.Split(s.Nodes, ","), seg[1]) {
				continue // limited to other nodes
			}
			on := 1 - min(s.Disable, 1)
			out = append(out, prox.NodeStorage{Storage: s.Storage, Type: s.Type, Content: s.Content, Active: on, Enabled: on, Total: 900 * gib, Used: 300 * gib, Avail: 600 * gib})
		}
		data(w, out)
	case path == "/cluster/backup" && m == "GET":
		// Like Proxmox VE 9, prune-backups comes back as an object.
		out := []map[string]any{}
		for _, j := range p.jobs {
			j.NextRun = time.Now().Add(5 * time.Hour).Unix()
			out = append(out, jobObject(j))
		}
		data(w, out)
	case path == "/cluster/backup" && m == "POST":
		p.jobN++
		j := prox.BackupJob{ID: "backup-" + strconv.Itoa(1000+p.jobN)}
		if id := f.Get("id"); id != "" {
			j.ID = id
		}
		p.jobParams(&j, f)
		p.jobs = append(p.jobs, j)
		data(w, nil)
	case len(seg) == 3 && seg[0] == "cluster" && seg[1] == "backup":
		for i := range p.jobs {
			if p.jobs[i].ID != seg[2] {
				continue
			}
			if m == "DELETE" {
				p.jobs = append(p.jobs[:i], p.jobs[i+1:]...)
			} else {
				p.jobParams(&p.jobs[i], f)
			}
			data(w, nil)
			return
		}
		apiErr(w, 404, "job does not exist")
	case len(seg) == 3 && seg[0] == "nodes" && seg[2] == "vzdump":
		ids := strings.Split(f.Get("vmid"), ",")
		mode := f.Get("mode")
		if mode == "" {
			mode = "snapshot"
		}
		head := []string{"INFO: starting new backup job: vzdump " + strings.Join(ids, " ") + " --storage " + f.Get("storage") + " --mode " + mode}
		var target *prox.Storage
		for i := range p.storages {
			if p.storages[i].Storage == f.Get("storage") {
				target = &p.storages[i]
			}
		}
		if target != nil && target.Disable != 0 {
			msg := "storage '" + target.Storage + "' is disabled"
			data(w, p.tasks.start(seg[1], "vzdump", f.Get("vmid"), time.Second, append(head, "ERROR: Backup job failed - "+msg), func() (string, []string) { return msg, nil }))
			return
		}
		var rest []string
		failed := false
		for i, id := range ids {
			g := p.guest(atoi(id))
			typ, name := "qemu", "vm"+id
			if g != nil {
				typ, name = g.Type, g.Name
			}
			start := []string{"INFO: Starting Backup of VM " + id + " (" + typ + ")", "INFO: Backup started at " + time.Now().Format("2006-01-02 15:04:05")}
			if i == 0 {
				head = append(head, start...)
			} else {
				rest = append(rest, start...)
			}
			if id == "112" {
				rest = append(rest, "ERROR: Backup of VM 112 failed - unable to find configuration file for VM 112 on node '"+seg[1]+"'", "INFO: Failed at "+time.Now().Format("2006-01-02 15:04:05"))
				failed = true
				continue
			}
			label := "VM Name: "
			if typ == "lxc" {
				label = "CT Name: "
			}
			gb := 8 + atoi(id)%7*9
			if target != nil && target.Type == "pbs" && p.OnBackup != nil {
				if err := p.OnBackup(target.Datastore, target.Username, map[string]string{"qemu": "vm", "lxc": "ct"}[typ], id, time.Now(), int64(gb)*gib); err != nil {
					rest = append(rest, "INFO: "+label+name, "ERROR: Backup of VM "+id+" failed - "+err.Error(), "INFO: Failed at "+time.Now().Format("2006-01-02 15:04:05"))
					failed = true
					continue
				}
			}
			rest = append(rest, "INFO: "+label+name,
				"INFO: creating Proxmox Backup Server archive '"+map[string]string{"qemu": "vm", "lxc": "ct"}[typ]+"/"+id+"/"+time.Now().UTC().Format("2006-01-02T15:04:05Z")+"'",
				"INFO: backup was done incrementally, reused "+strconv.Itoa(gb-1)+".40 GiB (9"+strconv.Itoa(atoi(id)%9)+"%)",
				"INFO: using fast incremental mode (dirty-bitmap), "+strconv.Itoa(gb)+".00 GiB dirty of 64.0 GiB total",
				"INFO: transferred "+strconv.Itoa(gb)+".00 GiB in 42 seconds (512.0 MiB/s)",
				"INFO: Finished Backup of VM "+id+" (00:00:"+strconv.Itoa(20+atoi(id)%40)+")")
		}
		status := "OK"
		if failed {
			rest = append(rest, "INFO: Backup job finished with errors")
			status = "job errors"
		} else {
			rest = append(rest, "INFO: Backup job finished successfully")
		}
		data(w, p.tasks.start(seg[1], "vzdump", f.Get("vmid"), VzdumpDuration, head, func() (string, []string) { return status, rest }))
	case len(seg) == 3 && seg[0] == "nodes" && (seg[2] == "qemu" || seg[2] == "lxc") && m == "POST":
		id := atoi(f.Get("vmid"))
		if g := p.guest(id); g != nil {
			if !boolv(f.Get("force")) {
				apiErr(w, 500, "VM "+strconv.Itoa(id)+" already exists")
				return
			}
			if g.Status == "running" {
				apiErr(w, 500, "VM "+strconv.Itoa(id)+" is running - destroy failed")
				return
			}
		}
		typ := "qmrestore"
		if seg[2] == "lxc" {
			typ = "vzrestore"
		}
		node := seg[1]
		archive := f.Get("archive") + f.Get("ostemplate")
		// Settings given with the restore are set over the config of the backup.
		override := map[string]string{}
		for k := range f {
			switch k {
			case "vmid", "archive", "ostemplate", "restore", "storage", "start", "force", "unique", "live-restore", "pool", "bwlimit":
			default:
				override[k] = f.Get(k)
			}
		}
		upid := p.tasks.start(node, typ, f.Get("vmid"), RestoreDuration, []string{"restore " + archive}, func() (string, []string) {
			p.mu.Lock()
			defer p.mu.Unlock()
			p.cfg[id] = backupConfig(archive, seg[2], id)
			maps.Copy(p.cfg[id], override)
			if p.restored == nil {
				p.restored = map[int]map[string]string{}
			}
			p.restored[id] = maps.Clone(p.cfg[id])
			if g := p.guest(id); g == nil {
				p.guests = append(p.guests, prox.Guest{VMID: id, Name: p.cfg[id]["name"] + p.cfg[id]["hostname"], Node: node, Type: seg[2], Status: "stopped", Tags: p.cfg[id]["tags"]})
			} else {
				g.Name, g.Tags = p.cfg[id]["name"]+p.cfg[id]["hostname"], p.cfg[id]["tags"]
			}
			return "OK", []string{"restore done"}
		})
		data(w, upid)
	case path == "/cluster/tasks" || (len(seg) == 3 && seg[0] == "nodes" && seg[2] == "tasks" && m == "GET"):
		// the cluster knows the last tasks only, a node all of its own
		out := []map[string]any{}
		limit, node := 25, ""
		if seg[0] == "nodes" {
			limit, node = 1<<30, seg[1]
		}
		for _, t := range p.tasks.recent(limit) {
			if node != "" && (t.Node != node || t.Start < int64(atoi(f.Get("since"))) || (f.Get("typefilter") != "" && t.Type != f.Get("typefilter"))) {
				continue
			}
			o := map[string]any{"upid": t.UPID, "node": t.Node, "type": t.Type, "id": t.ID, "user": t.User, "starttime": t.Start}
			if t.End != 0 {
				o["endtime"], o["status"] = t.End, t.Status
			}
			out = append(out, o)
		}
		data(w, out)
	case len(seg) == 5 && seg[2] == "tasks" && seg[4] == "status":
		upid, _ := url.PathUnescape(seg[3])
		taskStatus(w, p.tasks.get(upid))
	case len(seg) == 5 && seg[2] == "tasks" && seg[4] == "log":
		upid, _ := url.PathUnescape(seg[3])
		taskLog(w, p.tasks.get(upid), f)
	case len(seg) == 4 && seg[2] == "hardware" && seg[3] == "usb":
		data(w, p.usb[seg[1]])
	case len(seg) == 4 && seg[0] == "nodes" && seg[2] == "disks" && seg[3] == "list":
		p.serveDisks(w, seg[1])
	case len(seg) == 4 && seg[0] == "nodes" && seg[2] == "disks" && seg[3] == "lvm":
		vgs := []map[string]any{}
		for vg, pvs := range p.layout[seg[1]].LVM {
			kids := []map[string]any{}
			for _, pv := range pvs {
				kids = append(kids, map[string]any{"name": pv, "leaf": 1})
			}
			vgs = append(vgs, map[string]any{"name": vg, "leaf": 0, "children": kids})
		}
		data(w, map[string]any{"leaf": 0, "children": vgs})
	case len(seg) == 5 && seg[0] == "nodes" && seg[2] == "disks" && seg[3] == "zfs":
		devs, ok := p.layout[seg[1]].ZFS[seg[4]]
		if !ok {
			apiErr(w, 500, "zpool '"+seg[4]+"' not found")
			return
		}
		kids := []map[string]any{}
		for _, d := range devs {
			kids = append(kids, map[string]any{"name": d, "leaf": 1, "state": "ONLINE", "read": 0, "write": 0, "cksum": 0})
		}
		scrubbed := time.Now().AddDate(0, 0, -6).Format("Mon Jan 2 15:04:05 2006")
		data(w, map[string]any{"name": seg[4], "state": "ONLINE", "errors": "No known data errors", "scan": "scrub repaired 0B in 01:12:40 with 0 errors on " + scrubbed,
			"children": []map[string]any{{"name": seg[4], "state": "ONLINE", "children": kids}}})
	case len(seg) == 4 && seg[0] == "nodes" && seg[2] == "disks" && seg[3] == "zfs":
		out := []map[string]any{}
		for name := range p.layout[seg[1]].ZFS {
			out = append(out, map[string]any{"name": name, "health": "ONLINE", "size": 3900 * gib, "alloc": 1200 * gib, "free": 2700 * gib, "frag": 4})
		}
		data(w, out)
	case len(seg) == 4 && seg[0] == "nodes" && seg[2] == "disks" && seg[3] == "directory":
		out := []prox.NodeDirectory{}
		out = append(out, p.layout[seg[1]].Dirs...)
		data(w, out)
	case len(seg) == 4 && seg[0] == "nodes" && seg[2] == "disks" && seg[3] == "smart":
		p.serveSmart(w, seg[1], f.Get("disk"))
	case len(seg) == 3 && seg[0] == "nodes" && seg[2] == "network":
		data(w, []map[string]string{{"iface": "vmbr0", "type": "bridge"}, {"iface": "vmbr1", "type": "bridge"}})
	case len(seg) == 3 && seg[0] == "nodes" && seg[2] == "status":
		data(w, map[string]any{"memory": map[string]int64{"total": 64 * gib, "used": 22 * gib, "free": 42 * gib}, "cpuinfo": map[string]int{"cpus": 16}})
	case len(seg) == 5 && seg[0] == "nodes" && seg[2] == "storage" && seg[4] == "status":
		if seg[3] == "voll" {
			data(w, map[string]any{"storage": seg[3], "total": 100 * gib, "used": 98 * gib, "avail": 2 * gib, "active": 1})
			return
		}
		data(w, map[string]any{"storage": seg[3], "total": 900 * gib, "used": 300 * gib, "avail": 600 * gib, "active": 1})
	case len(seg) == 4 && seg[0] == "nodes" && (seg[2] == "qemu" || seg[2] == "lxc") && m == "DELETE":
		id := atoi(seg[3])
		g := p.guest(id)
		if g == nil {
			apiErr(w, 500, "Configuration file does not exist")
			return
		}
		if g.Status == "running" {
			apiErr(w, 500, "VM "+seg[3]+" is running - destroy failed")
			return
		}
		keep := p.guests[:0]
		for _, x := range p.guests {
			if x.VMID != id {
				keep = append(keep, x)
			}
		}
		p.guests = keep
		delete(p.cfg, id)
		data(w, p.tasks.start(seg[1], "qmdestroy", seg[3], time.Second, nil, nil))
	case len(seg) >= 5 && seg[0] == "nodes" && (seg[2] == "qemu" || seg[2] == "lxc"):
		p.guestOp(w, m, seg, f)
	default:
		apiErr(w, 404, "Method '"+m+" "+path+"' not implemented (demo)")
	}
}

func idSet(list string) map[string]bool {
	m := map[string]bool{}
	for _, x := range strings.Split(list, ",") {
		if x != "" {
			m[x] = true
		}
	}
	return m
}

// jobObject renders a backup job the way Proxmox VE 9 returns it: prune-backups as an
// object of numbers instead of a property string.
func jobObject(j prox.BackupJob) map[string]any {
	b, _ := json.Marshal(j)
	var o map[string]any
	_ = json.Unmarshal(b, &o)
	if j.PruneBackups != "" {
		prune := map[string]any{}
		for _, kv := range strings.Split(string(j.PruneBackups), ",") {
			k, v, _ := strings.Cut(kv, "=")
			if n, err := strconv.Atoi(v); err == nil {
				prune[k] = n
			} else {
				prune[k] = v
			}
		}
		o["prune-backups"] = prune
	}
	return o
}
