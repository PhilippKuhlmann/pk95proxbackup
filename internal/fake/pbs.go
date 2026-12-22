package fake

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"pk95proxbackup/internal/prox"
)

// SyncDuration and VerifyDuration are how long simulated copies and checks run (tests shorten them).
var (
	SyncDuration   = 20 * time.Second
	VerifyDuration = 15 * time.Second
)

type store struct {
	cfg     prox.DatastoreConfig
	total   int64
	mounted bool
	snaps   []prox.Snapshot
	// corrupt: files on the disk read back as garbage (copy and check fail).
	corrupt bool
	// badEnclosure: what is written only reads back wrong after mounting again.
	badEnclosure bool
	mountedOnce  bool
	// growth is how many bytes a day the store grew over the last year (usage history).
	growth int64
	// namespaces created through the API (others exist because snapshots lie in them)
	namespaces []string
}

type job struct {
	kind   string
	params map[string]string
	groups []string // group-filter "group:vm/101" (one-off pulls)
	upid   string
	end    int64
	state  string
}

// ACLDelay is how long a new grant takes to work (nanoseconds): a real Backup Server keeps
// users and rights in memory for up to 5 seconds.
var ACLDelay atomic.Int64

// mayUse reports whether the rights of authID on a datastore work already.
func mayUse(store, authID string) bool {
	aclMu.Lock()
	defer aclMu.Unlock()
	k := "/datastore/" + store + "|" + authID
	return len(acls[k]) > 0 && time.Since(aclAt[k]) >= time.Duration(ACLDelay.Load())
}

// PBSNoUserAdmin makes the simulated servers refuse to create users (a login without the
// right to manage users).
var PBSNoUserAdmin bool

var (
	aclMu  sync.Mutex
	acls   = map[string][]string{}
	aclNoP = map[string]bool{}      // path|authID|role granted without propagate
	aclAt  = map[string]time.Time{} // path|authID: first role granted
)

// ACLRoles returns the roles the simulated servers granted on path to authID.
func ACLRoles(path, authID string) []string {
	aclMu.Lock()
	defer aclMu.Unlock()
	return append([]string(nil), acls[path+"|"+authID]...)
}

// ACLPropagates reports whether a granted role also covers the paths below path.
func ACLPropagates(path, authID, role string) bool {
	aclMu.Lock()
	defer aclMu.Unlock()
	return !aclNoP[path+"|"+authID+"|"+role]
}

// PBS is a simulated Proxmox Backup Server.
type PBS struct {
	mu        sync.Mutex
	node      string
	root      int64
	s3        map[string]fakeS3
	traffic   map[string]prox.TrafficRule
	stores    map[string]*store
	disks     []prox.Disk
	jobs      map[string]*job
	remotes   map[string]prox.Remote
	tasks     tasks
	usedExtra map[string]int64
	users     map[string]bool // users and tokens (user@realm!name)
	// foreign holds datastores on disks of other servers: "<uuid>/<path>" → snapshots.
	foreign map[string][]prox.Snapshot
	smart   map[string]map[string]any // disk → answer of /disks/smart
	blobs   map[string][]byte         // store/type/id/time/file → content
	// badDisks are disks in a broken USB enclosure (datastores made on them go bad).
	badDisks map[string]bool
	// busy are datastores the proxy holds open: unmount fails until the proxy is reloaded.
	busy     map[string]bool
	reloads  int
	reboots  int
	bootAt   time.Time // last simulated reboot (zero: up for ten days)
	apt      aptState
	remotePw map[string]string
	zpools   map[string]ZPool
	// legacySync simulates PBS before 3.3, which knows no sync-direction parameter.
	legacySync bool
	failCreate map[string]bool // disks on which the next datastore cannot be created
	brokenNS   map[string]bool // "<store>/<ns>" whose content cannot be read
}

// BreakNamespace makes the content of a namespace unreadable (listing it fails) or readable again.
func (p *PBS) BreakNamespace(store, ns string, broken bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.brokenNS == nil {
		p.brokenNS = map[string]bool{}
	}
	p.brokenNS[store+"/"+ns] = broken
}

// FailDiskCreate lets the next creation of a datastore on disk fail (after wiping it).
func (p *PBS) FailDiskCreate(disk string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.failCreate == nil {
		p.failCreate = map[string]bool{}
	}
	p.failCreate[disk] = true
}

// SetLegacySync makes the server behave like PBS before 3.3 (no push sync jobs, so
// /admin/sync refuses the sync-direction parameter).
func (p *PBS) SetLegacySync(on bool) {
	p.mu.Lock()
	p.legacySync = on
	p.mu.Unlock()
}

type aptState struct {
	running, installed, candidate string
	kernel                        string   // running, e.g. "7.0.14-17"
	kernels                       []string // installed
	updates                       []prox.AptPackage
}

// SetPackages sets the simulated PBS version (running, installed, available), the running
// and installed kernels and the available updates.
func (p *PBS) SetPackages(running, installed, candidate, kernel string, kernels []string, updates []prox.AptPackage) {
	p.mu.Lock()
	p.apt = aptState{running: running, installed: installed, candidate: candidate, kernel: kernel, kernels: kernels, updates: updates}
	p.mu.Unlock()
}

// Upgrade installs the available updates (what apt dist-upgrade would do) and returns how
// many packages it changed.
func (p *PBS) Upgrade() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	n := len(p.apt.updates)
	for _, u := range p.apt.updates {
		switch {
		case u.Package == "proxmox-backup-server":
			p.apt.installed, p.apt.candidate = u.Version, ""
		case strings.HasPrefix(u.Package, "proxmox-kernel-"):
			p.apt.kernels = append([]string{u.Version}, p.apt.kernels...)
		}
	}
	p.apt.updates = nil
	return n
}

// Reboots counts the reboots of the machine.
func (p *PBS) Reboots() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.reboots
}

// Reloads counts the reloads of proxmox-backup-proxy.
func (p *PBS) Reloads() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.reloads
}

// PullDisk removes a disk as if it was pulled out; its datastore stays mounted (stale).
func (p *PBS) PullDisk(name string) (prox.Disk, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for i, d := range p.disks {
		if d.Name == name {
			p.disks = append(p.disks[:i], p.disks[i+1:]...)
			return d, true
		}
	}
	return prox.Disk{}, false
}

// PlugDisk puts a pulled disk back.
func (p *PBS) PlugDisk(d prox.Disk) {
	p.mu.Lock()
	p.disks = append(p.disks, d)
	p.mu.Unlock()
}

// SetBusy makes unmounting a datastore fail with "target is busy" until the proxy reloads.
func (p *PBS) SetBusy(st string, v bool) {
	p.mu.Lock()
	p.busy[st] = v
	p.mu.Unlock()
}

// SetCorrupt makes the files of a datastore unreadable (as after a broken write).
func (p *PBS) SetCorrupt(st string, v bool) {
	p.mu.Lock()
	if s := p.stores[st]; s != nil {
		s.corrupt = v
	}
	p.mu.Unlock()
}

// SetBadEnclosure puts a disk into a USB enclosure that corrupts what is written.
func (p *PBS) SetBadEnclosure(disk string, v bool) {
	p.mu.Lock()
	p.badDisks[disk] = v
	p.mu.Unlock()
}

// AddForeign puts a datastore of another server onto a partition (read in with reuse-datastore).
func (p *PBS) AddForeign(uuid, path string, snaps []prox.Snapshot) {
	p.foreign[strings.ToLower(uuid)+"/"+path] = snaps
}

// NewPBS creates an empty server.
func NewPBS(node string, root int64) *PBS {
	return &PBS{node: node, root: root, stores: map[string]*store{}, jobs: map[string]*job{}, remotes: map[string]prox.Remote{}, usedExtra: map[string]int64{}, users: map[string]bool{}, foreign: map[string][]prox.Snapshot{},
		smart: map[string]map[string]any{}, blobs: map[string][]byte{}, badDisks: map[string]bool{}, busy: map[string]bool{}, remotePw: map[string]string{}}
}

// AddStore adds a datastore (removable when uuid is set).
func (p *PBS) AddStore(name, path, uuid string, total int64, _ int64) {
	p.stores[name] = &store{cfg: prox.DatastoreConfig{Name: name, Path: path, BackingDevice: uuid}, total: total, mounted: uuid == ""}
}

// SetStoreTotal sets the size of a datastore (after it grew).
func (p *PBS) SetStoreTotal(name string, total int64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.stores[name].total = total
}

// SetDiskSize sets the size of a disk and its first partition.
func (p *PBS) SetDiskSize(name string, size int64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for i, d := range p.disks {
		if d.Name == name {
			p.disks[i].Size = size
			if len(d.Partitions) > 0 {
				p.disks[i].Partitions[0].Size = size
			}
		}
	}
}

// SetMounted sets the mount state of a removable store.
func (p *PBS) SetMounted(name string, m bool) { p.stores[name].mounted = m }

// AddDisk adds a disk with one partition (uuid) when used.
func (p *PBS) AddDisk(name, vendor, model, typ string, size int64, used, uuid string) {
	serial := strings.ToUpper(name) + "-0001"
	if vendor == "QEMU" { // Proxmox VE names virtual disks after their drive: drive-scsi1
		serial = "drive-scsi" + strconv.Itoa(int(name[len(name)-1]-'a'))
	}
	d := prox.Disk{Name: name, DevPath: "/dev/" + name, Size: size, Vendor: vendor, Model: model, DiskType: typ, Used: used, GPT: used != "unused", Serial: serial}
	if used != "unused" {
		d.Partitions = []prox.Partition{{Name: name + "1", DevPath: "/dev/" + name + "1", Size: size, Filesystem: "ext4", UUID: uuid, Used: "filesystem"}}
		d.Used = "partitions"
	}
	p.disks = append(p.disks, d)
}

// AddSnapshot adds a backup snapshot.
// AddBackupTask adds the finished backup task of a snapshot, with the upload statistics
// PBS writes at the end of its log.
func (p *PBS) AddBackupTask(store, typ, id string, t time.Time, size, upload int64) {
	snap := fmt.Sprintf("%s/%s/%s", typ, id, t.UTC().Format("2006-01-02T15:04:05Z"))
	archive := "root.pxar.didx"
	kind := "dynamic"
	if typ == "vm" {
		archive, kind = "drive-scsi0.img.fidx", "fixed"
	}
	log := []string{fmt.Sprintf("starting new backup on datastore '%s' from ::ffff:192.168.10.5: %q", store, snap),
		"protocol upgrade done", fmt.Sprintf("created new %s index 1 (%q)", kind, snap+"/"+archive)}
	for i := 0; i < 20; i++ {
		log = append(log, fmt.Sprintf("upload_chunk done: 4194304 bytes, %064x", i))
	}
	log = append(log, "Upload statistics for '"+archive+"'", fmt.Sprintf("Size: %d", size), "Chunk count: 4096",
		fmt.Sprintf("Upload size: %d (%d%%)", upload, upload*100/max(size, 1)), "Duplicates: 0+0 (0%)", "Compression: 40%",
		"successfully closed "+kind+" index 1", "successfully finished backup", "backup finished successfully")
	for i := range log { // like the API: the time in front of every line
		log[i] = t.Format(time.RFC3339) + ": " + log[i]
	}
	p.tasks.seedLog(p.node, "backup", store+":"+typ+"/"+id, "OK", t, 4*time.Minute, log)
}

// BackupOnto takes a backup from Proxmox VE onto a USB disk (see PVE.OnBackup): only when it
// is mounted. Backups onto other datastores are not simulated (the demo keeps its seed).
// Like PBS it refuses to add to a group that belongs to someone else (owner check).
func (p *PBS) BackupOnto(st, owner, typ, id string, t time.Time, size int64) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	s := p.stores[st]
	if s == nil || s.cfg.BackingDevice == "" {
		return nil
	}
	if !s.mounted {
		return fmt.Errorf("datastore '%s' is not mounted", st)
	}
	for _, sn := range s.snaps {
		if sn.Type == typ && sn.ID == id && sn.Owner != owner {
			return fmt.Errorf("backup owner check failed (%s != %s)", owner, sn.Owner)
		}
	}
	p.AddSnapshot(st, typ, id, t.Unix(), size)
	s.snaps[len(s.snaps)-1].Owner = owner
	return nil
}

func (p *PBS) AddSnapshot(st, typ, id string, t, size int64) {
	p.AddSnapshotNS(st, "", typ, id, t, size)
}

// AddSnapshotNS adds a snapshot to a namespace of a datastore ("" = the root namespace).
func (p *PBS) AddSnapshotNS(st, ns, typ, id string, t, size int64) {
	s := p.stores[st]
	// a snapshot is unique by namespace, type, ID and time (as in PBS): early in a month a
	// daily backup and the seeded month-end backup of VM 100 fall on the same minute
	for _, x := range s.snaps {
		if x.NS == ns && x.Type == typ && x.ID == id && x.Time == t {
			return
		}
	}
	s.snaps = append(s.snaps, prox.Snapshot{NS: ns, Type: typ, ID: id, Time: t, Size: size, Owner: "pk95-pve@pbs!pve-cluster", Verification: &struct {
		State string `json:"state"`
	}{State: "ok"}})
}

func trafficRule(f url.Values) prox.TrafficRule {
	return prox.TrafficRule{Name: f.Get("name"), Network: f["network"], RateIn: prox.FlexString(f.Get("rate-in")), RateOut: prox.FlexString(f.Get("rate-out")),
		Timeframe: f["timeframe"], Comment: f.Get("comment")}
}

type fakeS3 struct {
	prox.S3Endpoint
	secret string
}

// AddCloudStore adds a datastore that lies in an S3 bucket.
func (p *PBS) AddCloudStore(name, client, bucket string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.stores[name] = &store{cfg: prox.DatastoreConfig{Name: name, Path: "/mnt/datastore/" + name + "-cache", Backend: "type=s3,client=" + client + ",bucket=" + bucket}, total: 128 * gib, mounted: true}
}

// SetGrowth sets how fast a datastore grew over the last year (usage history, bytes a day).
func (p *PBS) SetGrowth(st string, perDay int64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.stores[st].growth = perDay
}

// SetSnapshotKey marks the snapshots of a datastore as encrypted with the key fp (for tests).
func (p *PBS) SetSnapshotKey(st, fp string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for i := range p.stores[st].snaps {
		p.stores[st].snaps[i].Fingerprint = fp
	}
}

func (p *PBS) snapshotsOf(st string) []prox.Snapshot {
	return append([]prox.Snapshot(nil), p.stores[st].snaps...)
}

// AddJob adds a job with a past run.
func (p *PBS) AddJob(kind string, params map[string]string, end int64, state string) {
	// The last run took a while, so the time plan has a duration to show.
	took := map[string]int64{"sync": 14 * 60, "prune": 40, "verify": 38 * 60}[kind]
	upid := fmt.Sprintf("UPID:%s:00000000:00000000:0000002A:%08X:%sjob:%s:root@pam:", p.node, end-took, kind, params["id"]) // like PBS: task counter before the start
	p.jobs[kind+"/"+params["id"]] = &job{kind: kind, params: params, end: end, state: state, upid: upid}
}

// JobUPID is the task of the last run of a job ("" if there is none).
func (p *PBS) JobUPID(kind, id string) string {
	if j := p.jobs[kind+"/"+id]; j != nil {
		return j.upid
	}
	return ""
}

func (p *PBS) updateDatastore(name string, f url.Values) {
	s := p.stores[name]
	if s == nil {
		return
	}
	for _, d := range f["delete"] {
		for _, k := range strings.Split(d, ",") {
			switch k {
			case "gc-schedule":
				s.cfg.GCSchedule = ""
			case "comment":
				s.cfg.Comment = ""
			case "maintenance-mode":
				s.cfg.Maintenance = ""
			}
		}
	}
	if v, ok := f["gc-schedule"]; ok && v[0] != "" {
		s.cfg.GCSchedule = v[0]
	}
	if v, ok := f["comment"]; ok && v[0] != "" {
		s.cfg.Comment = v[0]
	}
	if v, ok := f["maintenance-mode"]; ok {
		s.cfg.Maintenance = v[0]
	}
}

func (p *PBS) used(s *store) int64 {
	// Deduplication: the newest snapshot of each group counts fully, older ones 4 %.
	newest := map[string]int64{}
	var sum int64
	for _, sn := range s.snaps {
		k := sn.Type + "/" + sn.ID
		if sn.Time > newest[k] {
			newest[k] = sn.Time
		}
	}
	for _, sn := range s.snaps {
		if newest[sn.Type+"/"+sn.ID] == sn.Time {
			sum += sn.Size * 55 / 100
		} else {
			sum += sn.Size * 3 / 100
		}
	}
	return sum + 2*gib
}

func (p *PBS) runSync(j *job) string {
	target := j.params["store"]
	remote := j.params["remote"]
	if remote == "" {
		remote = `\x2d`
	}
	typ := "syncjob"
	if j.params["id"] == "" {
		typ = "sync"
	}
	return p.tasks.start(p.node, typ, remote+":"+j.params["remote-store"]+":"+target+"::"+j.params["id"], SyncDuration,
		[]string{"Starting datastore sync job '" + j.params["id"] + "'", "sync datastore '" + target + "' from '" + j.params["remote-store"] + "'"},
		func() (string, []string) {
			p.mu.Lock()
			defer p.mu.Unlock()
			dst := p.stores[target]
			if dst == nil || !dst.mounted {
				j.end, j.state = time.Now().Unix(), "datastore '"+target+"' is not mounted"
				return j.state, nil
			}
			if src := p.stores[j.params["remote-store"]]; src != nil && src.corrupt {
				// The source is damaged: reading its chunks fails (the disk is fine).
				j.end, j.state = time.Now().Unix(), "sync failed with some errors."
				return j.state, []string{time.Now().Format(time.RFC3339) + ": [vm/101]: sync group vm/101 failed - unable to load chunk '4e1c…' - Bad message (os error 74)"}
			}
			if dst.corrupt {
				j.end, j.state = time.Now().Unix(), "sync failed with some errors."
				var lines []string
				for _, g := range []string{"vm/100", "vm/101", "ct/110"} {
					lines = append(lines, time.Now().Format(time.RFC3339)+": ["+g+"]: sync group "+g+" failed - group lock failed: unable to read \"/mnt/datastore/"+target+"/"+g+"/owner\" - stream did not contain valid UTF-8",
						time.Now().Format(time.RFC3339)+": ["+g+"]: create_locked_backup_group failed")
				}
				return j.state, lines
			}
			n := 0
			var bytes int64
			if src := p.stores[j.params["remote-store"]]; src != nil {
				have := map[string]bool{}
				for _, s := range dst.snaps {
					have[s.Type+s.ID+strconv.FormatInt(s.Time, 10)] = true
				}
				// transfer-last: only the newest N snapshots of each group
				keep := map[string]bool{}
				if n := atoi(j.params["transfer-last"]); n > 0 {
					byGroup := map[string][]int64{}
					for _, s := range src.snaps {
						byGroup[s.Type+"/"+s.ID] = append(byGroup[s.Type+"/"+s.ID], s.Time)
					}
					for g, ts := range byGroup {
						sort.Slice(ts, func(a, b int) bool { return ts[a] > ts[b] })
						for i := 0; i < n && i < len(ts); i++ {
							keep[g+strconv.FormatInt(ts[i], 10)] = true
						}
					}
				}
				only := map[string]bool{}
				for _, g := range j.groups {
					only[strings.TrimPrefix(g, "group:")] = true
				}
				for _, s := range src.snaps {
					if len(keep) > 0 && !keep[s.Type+"/"+s.ID+strconv.FormatInt(s.Time, 10)] {
						continue
					}
					if len(only) > 0 && !only[s.Type+"/"+s.ID] {
						continue
					}
					if !have[s.Type+s.ID+strconv.FormatInt(s.Time, 10)] {
						dst.snaps = append(dst.snaps, s)
						n++
						bytes += s.Size / 3
					}
				}
			}
			j.end, j.state = time.Now().Unix(), "OK"
			summary := "Summary: sync job found no new data to pull"
			if n > 0 {
				summary = "Summary: sync job pulled " + strconv.FormatFloat(float64(bytes)/float64(gib), 'f', 2, 64) + " GiB in " + strconv.Itoa(n*4096) + " chunks (average rate: 96.106 MiB/s)"
			}
			return "OK", []string{"sync group … done", "Finished syncing " + strconv.Itoa(n) + " snapshots", summary}
		})
}

func (p *PBS) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api2/json")
	if !strings.HasPrefix(r.Header.Get("Authorization"), "PBSAPIToken=") {
		apiErr(w, 401, "authentication failed")
		return
	}
	seg := strings.Split(strings.Trim(path, "/"), "/")
	f := form(r)
	p.mu.Lock()
	defer p.mu.Unlock()
	m := r.Method
	switch {
	case path == "/version":
		data(w, map[string]string{"version": "4.0", "release": "18", "repoid": "demo"})
	case path == "/nodes/localhost/status" && m == "POST":
		if f.Get("command") != "reboot" && f.Get("command") != "shutdown" {
			apiErr(w, 400, "parameter verification errors")
			return
		}
		// comes back with the newest kernel and the installed version running
		p.reboots++
		p.bootAt = time.Now()
		if len(p.apt.kernels) > 0 {
			p.apt.kernel = p.apt.kernels[0]
		}
		if p.apt.installed != "" {
			p.apt.running = strings.TrimSuffix(p.apt.installed, "-1")
		}
		data(w, nil)
	case path == "/nodes/localhost/status":
		uptime := int64(864000)
		if !p.bootAt.IsZero() {
			uptime = int64(time.Since(p.bootAt).Seconds()) + 1
		}
		data(w, map[string]any{"current-kernel": map[string]string{"release": p.apt.kernel + "-pve"}, "cpu": 0.07, "uptime": uptime, "memory": map[string]int64{"total": 8 * gib, "used": 3 * gib}, "root": map[string]int64{"total": p.root, "used": 9 * gib}})
	case path == "/admin/datastore" && m == "GET":
		id, _, _ := strings.Cut(strings.TrimPrefix(r.Header.Get("Authorization"), "PBSAPIToken="), ":")
		out := []map[string]string{}
		for _, s := range p.stores {
			if mayUse(s.cfg.Name, id) {
				out = append(out, map[string]string{"store": s.cfg.Name})
			}
		}
		data(w, out)
	case path == "/config/datastore" && m == "GET":
		out := []prox.DatastoreConfig{}
		for _, s := range p.stores {
			out = append(out, s.cfg)
		}
		data(w, out)
	case path == "/config/s3" && m == "GET":
		out := []prox.S3Endpoint{}
		for _, e := range p.s3 {
			out = append(out, e.S3Endpoint)
		}
		sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
		data(w, out)
	case path == "/config/s3" && m == "POST":
		if p.s3 == nil {
			p.s3 = map[string]fakeS3{}
		}
		id := f.Get("id")
		if _, ok := p.s3[id]; ok {
			apiErr(w, 400, "s3 endpoint '"+id+"' already exists")
			return
		}
		p.s3[id] = fakeS3{S3Endpoint: prox.S3Endpoint{ID: id, Endpoint: f.Get("endpoint"), Region: f.Get("region"), AccessKey: f.Get("access-key"),
			Port: atoi(f.Get("port")), PathStyle: boolv(f.Get("path-style")), Fingerprint: f.Get("fingerprint")}, secret: f.Get("secret-key")}
		data(w, nil)
	case len(seg) == 3 && seg[0] == "config" && seg[1] == "s3" && m == "DELETE":
		delete(p.s3, seg[2])
		data(w, nil)
	case len(seg) == 4 && seg[0] == "config" && seg[1] == "s3" && seg[3] == "list-buckets":
		e, ok := p.s3[seg[2]]
		if !ok {
			apiErr(w, 404, "no such s3 endpoint")
			return
		}
		if e.secret == "falsch" {
			apiErr(w, 400, "failed to list buckets: SignatureDoesNotMatch")
			return
		}
		if e.AccessKey == "nurbucket" { // key limited to one bucket: may not list
			apiErr(w, 400, "failed to list buckets: AccessDenied")
			return
		}
		data(w, []map[string]any{{"name": "pbs-backup", "creation-date": "2026-01-10T09:00:00Z"}, {"name": "fotos", "creation-date": "2025-03-01T09:00:00Z"}})
	case len(seg) == 4 && seg[0] == "admin" && seg[1] == "s3" && seg[3] == "check":
		e, ok := p.s3[seg[2]]
		switch {
		case !ok:
			apiErr(w, 404, "no such s3 endpoint")
		case e.secret == "falsch":
			apiErr(w, 400, "s3 check failed: SignatureDoesNotMatch - The request signature we calculated does not match the signature you provided.")
		case f.Get("bucket") == "gibtsnicht":
			apiErr(w, 400, "s3 check failed: NoSuchBucket")
		default:
			data(w, nil)
		}
	case path == "/config/datastore" && m == "POST":
		name := f.Get("name")
		if p.stores[name] != nil {
			apiErr(w, 400, "datastore '"+name+"' already exists.")
			return
		}
		st := &store{cfg: prox.DatastoreConfig{Name: name, Path: f.Get("path"), Comment: f.Get("comment"), GCSchedule: f.Get("gc-schedule"), BackingDevice: f.Get("backing-device"), Backend: f.Get("backend")}, total: 4000 * gib, mounted: f.Get("backing-device") == ""}
		if b := f.Get("backend"); b != "" {
			client := ""
			for _, kv := range strings.Split(b, ",") {
				if k, v, _ := strings.Cut(kv, "="); k == "client" {
					client = v
				}
			}
			if _, ok := p.s3[client]; !ok {
				apiErr(w, 400, "no such s3 endpoint '"+client+"'")
				return
			}
			st.total = 128 * gib // the local cache
		}
		if boolv(f.Get("reuse-datastore")) && f.Get("backend") == "" {
			snaps, ok := p.foreign[strings.ToLower(f.Get("backing-device"))+"/"+f.Get("path")]
			if !ok {
				apiErr(w, 400, "datastore path '"+f.Get("path")+"' is not a valid datastore (missing .chunks)")
				return
			}
			st.snaps, st.total = append([]prox.Snapshot(nil), snaps...), 932*gib
		}
		p.stores[name] = st
		data(w, nil)
	case len(seg) == 3 && seg[0] == "config" && seg[1] == "datastore":
		if p.stores[seg[2]] == nil {
			apiErr(w, 404, "no such datastore")
			return
		}
		if m == "DELETE" {
			delete(p.stores, seg[2])
			data(w, p.tasks.start(p.node, "delete-datastore", seg[2], time.Second, nil, nil))
			return
		}
		// Like PBS: an empty schedule is not "none" but an invalid calendar event (use delete).
		if v, ok := f["gc-schedule"]; ok && v[0] == "" {
			apiErr(w, 400, "parameter verification failed - 'gc-schedule': unable to parse calendar event at '' - Context(\"date or time specification\")")
			return
		}
		p.updateDatastore(seg[2], f)
		data(w, nil)
	case path == "/status/datastore-usage":
		out := []prox.DatastoreUsage{}
		for _, s := range p.stores {
			u := prox.DatastoreUsage{Store: s.cfg.Name, MountStatus: "nonremovable"}
			if s.cfg.BackingDevice != "" {
				u.MountStatus = "notmounted"
				if s.mounted {
					u.MountStatus = "mounted"
				}
			}
			if s.mounted {
				u.Total, u.Used = s.total, p.used(s)+p.usedExtra[s.cfg.Name]
				u.Avail = u.Total - u.Used
			}
			out = append(out, u)
		}
		sort.Slice(out, func(i, j int) bool { return out[i].Store < out[j].Store })
		data(w, out)
	case len(seg) >= 4 && seg[0] == "admin" && seg[1] == "datastore":
		s := p.stores[seg[2]]
		if s == nil {
			apiErr(w, 404, "no such datastore '"+seg[2]+"'")
			return
		}
		if m == "GET" && (seg[3] == "snapshots" || seg[3] == "groups") && f.Get("ns") != "" && p.brokenNS[seg[2]+"/"+f.Get("ns")] {
			apiErr(w, 500, "unable to read namespace '"+f.Get("ns")+"': Input/output error")
			return
		}
		switch seg[3] {
		case "mount":
			uuidPresent := false
			for _, d := range p.disks {
				for _, pt := range d.Partitions {
					if strings.EqualFold(pt.UUID, s.cfg.BackingDevice) {
						uuidPresent = true
					}
				}
			}
			if !uuidPresent {
				apiErr(w, 400, "device for datastore '"+seg[2]+"' is not present")
				return
			}
			s.mounted = true
			if s.badEnclosure && s.mountedOnce {
				s.corrupt = true
			}
			s.mountedOnce = true
			upid := p.tasks.start(p.node, "mount-device", seg[2], time.Second, nil, nil)
			for _, j := range p.jobs {
				if j.kind == "sync" && j.params["store"] == seg[2] && boolv(j.params["run-on-mount"]) {
					j.upid, j.end, j.state = p.runSync(j), 0, ""
				}
			}
			data(w, upid)
		case "unmount":
			if strings.Contains(s.cfg.Maintenance, "unmount") {
				apiErr(w, 400, "datastore is already being unmounted")
				return
			}
			if p.busy[seg[2]] {
				// Like PBS: the maintenance mode stays behind when umount fails.
				s.cfg.Maintenance = "unmount"
				data(w, p.tasks.start(p.node, "unmount-device", seg[2], time.Second, nil, func() (string, []string) {
					return `command "umount" "/mnt/datastore/` + seg[2] + `" failed - status code: 32 - umount: /mnt/datastore/` + seg[2] + `: target is busy.`, nil
				}))
				return
			}
			s.mounted = s.cfg.BackingDevice == ""
			data(w, p.tasks.start(p.node, "unmount-device", seg[2], 2*time.Second, nil, nil))
		case "rrd":
			// a year of history, a value every six hours: grown by s.growth a day up to now
			out := []map[string]any{}
			if s.mounted && s.cfg.BackingDevice == "" {
				used := p.used(s) + p.usedExtra[s.cfg.Name]
				g := s.growth
				if g == 0 {
					g = s.total / 1500
				}
				now := time.Now().Unix() / 21600 * 21600
				for i := 1439; i >= 0; i-- {
					t := now - int64(i)*21600
					u := used - g*int64(i)/4 - (int64(i)%28)*g/8 // grows, freed again each week by the GC
					if i > 1200 {
						out = append(out, map[string]any{"time": t})
						continue
					}
					out = append(out, map[string]any{"time": t, "total": float64(s.total), "used": float64(max(u, s.total/20))})
				}
			}
			data(w, out)
		case "gc":
			if m == "GET" {
				used := p.used(s) + p.usedExtra[s.cfg.Name]
				data(w, map[string]any{"index-data-bytes": used * 4, "disk-bytes": used, "pending-bytes": used / 40, "removed-bytes": used / 100})
				return
			}
			data(w, p.tasks.start(p.node, "garbage_collection", seg[2], 12*time.Second, []string{"starting garbage collection on store " + seg[2], "Removed garbage: 1.2 GiB"}, nil))
		case "verify":
			bad := s.corrupt
			data(w, p.tasks.start(p.node, "verify", seg[2], VerifyDuration, []string{"verify datastore " + seg[2]}, func() (string, []string) {
				if bad {
					return "verification failed - please check the log for details", []string{"can't verify chunk, load failed - Bad message (os error 74)", "corrupt chunk renamed"}
				}
				return "OK", nil
			}))
		case "prune":
			// one group, with the rules of the Backup Server; dry-run only reports
			var group []prox.Snapshot
			for _, sn := range s.snaps {
				if sn.NS == f.Get("ns") && sn.Type == f.Get("backup-type") && sn.ID == f.Get("backup-id") {
					group = append(group, sn)
				}
			}
			k := prox.Keep{Last: atoi(f.Get("keep-last")), Hourly: atoi(f.Get("keep-hourly")), Daily: atoi(f.Get("keep-daily")),
				Weekly: atoi(f.Get("keep-weekly")), Monthly: atoi(f.Get("keep-monthly")), Yearly: atoi(f.Get("keep-yearly"))}
			marks := prox.PruneSelect(group, k, time.Local)
			out := []prox.PruneItem{}
			for _, sn := range group {
				out = append(out, prox.PruneItem{Type: sn.Type, ID: sn.ID, Time: sn.Time, Keep: marks[sn.Time], Protected: sn.Protected})
			}
			sort.Slice(out, func(i, j int) bool { return out[i].Time > out[j].Time })
			if !boolv(f.Get("dry-run")) {
				keep := s.snaps[:0]
				for _, sn := range s.snaps {
					if sn.NS != f.Get("ns") || sn.Type != f.Get("backup-type") || sn.ID != f.Get("backup-id") || marks[sn.Time] {
						keep = append(keep, sn)
					}
				}
				s.snaps = keep
			}
			data(w, out)
		case "prune-datastore":
			// keep-last only (enough for the demo and the tests)
			if n := atoi(f.Get("keep-last")); n > 0 && f.Get("keep-daily")+f.Get("keep-weekly")+f.Get("keep-monthly") == "" {
				byGroup := map[string][]prox.Snapshot{}
				for _, sn := range s.snaps { // a prune job goes through every namespace
					byGroup[sn.NS+"\x00"+sn.Type+"/"+sn.ID] = append(byGroup[sn.NS+"\x00"+sn.Type+"/"+sn.ID], sn)
				}
				s.snaps = nil
				for _, list := range byGroup {
					sort.Slice(list, func(a, b int) bool { return list[a].Time > list[b].Time })
					if len(list) > n {
						list = list[:n]
					}
					s.snaps = append(s.snaps, list...)
				}
			}
			data(w, p.tasks.start(p.node, "prune", seg[2], 2*time.Second, []string{"prune datastore " + seg[2]}, nil))
		case "protected":
			t, _ := strconv.ParseInt(f.Get("backup-time"), 10, 64)
			for i := range s.snaps {
				if sn := s.snaps[i]; sn.NS == f.Get("ns") && sn.Type == f.Get("backup-type") && sn.ID == f.Get("backup-id") && sn.Time == t {
					s.snaps[i].Protected = boolv(f.Get("protected"))
					data(w, nil)
					return
				}
			}
			apiErr(w, 400, "backup snapshot does not exist")
		case "snapshots":
			if m == "DELETE" {
				t, _ := strconv.ParseInt(f.Get("backup-time"), 10, 64)
				keep := s.snaps[:0]
				for _, sn := range s.snaps {
					if sn.NS == f.Get("ns") && sn.Type == f.Get("backup-type") && sn.ID == f.Get("backup-id") && sn.Time == t && sn.Protected {
						apiErr(w, 400, "cannot remove protected snapshot")
						return
					}
				}
				for _, sn := range s.snaps {
					if !(sn.NS == f.Get("ns") && sn.Type == f.Get("backup-type") && sn.ID == f.Get("backup-id") && sn.Time == t) {
						keep = append(keep, sn)
					}
				}
				s.snaps = keep
				data(w, nil)
				return
			}
			if !s.mounted {
				apiErr(w, 400, "datastore is not mounted")
				return
			}
			data(w, withFiles(inNS(s.snaps, f.Get("ns"))))
		case "download-decoded":
			if b, ok := p.blob(seg[2], f.Get("ns"), f.Get("backup-type"), f.Get("backup-id"), f.Get("backup-time"), f.Get("file-name")); ok {
				w.Header().Set("Content-Type", "application/octet-stream")
				_, _ = w.Write(b)
				return
			}
			// the guest configuration stored with a backup
			name := map[string]string{"250": "alt-fileserver", "251": "alter-mailserver", "200": "erp", "201": "mailserver", "210": "webshop"}[f.Get("backup-id")]
			if name == "" {
				name = "gast-" + f.Get("backup-id")
			}
			w.Header().Set("Content-Type", "application/octet-stream")
			switch f.Get("file-name") {
			case "qemu-server.conf.blob":
				_, _ = w.Write([]byte("boot: order=scsi0\ncores: 2\nmemory: 4096\nname: " + name + "\nscsi0: local-lvm:vm-" + f.Get("backup-id") + "-disk-0,size=32G\n\n[vor-update]\nname: alt\n"))
			case "pct.conf.blob":
				_, _ = w.Write([]byte("arch: amd64\ncores: 1\nhostname: " + name + "\nmemory: 512\n"))
			default:
				apiErr(w, 400, "no such file")
			}
		case "change-owner":
			if !s.mounted {
				apiErr(w, 400, "datastore '"+seg[2]+"' is not mounted")
				return
			}
			for i := range s.snaps {
				if s.snaps[i].Type == f.Get("backup-type") && s.snaps[i].ID == f.Get("backup-id") {
					s.snaps[i].Owner = f.Get("new-owner")
				}
			}
			data(w, nil)
		case "groups":
			if m == "DELETE" {
				keep, kept := s.snaps[:0], 0
				for _, sn := range s.snaps {
					if sn.NS != f.Get("ns") || sn.Type != f.Get("backup-type") || sn.ID != f.Get("backup-id") {
						keep = append(keep, sn)
					} else if sn.Protected {
						keep = append(keep, sn)
						kept++
					}
				}
				s.snaps = keep
				if kept > 0 {
					apiErr(w, 400, "removing backup group failed - group only partially deleted due to protected snapshots")
					return
				}
				data(w, nil)
				return
			}
			if !s.mounted {
				apiErr(w, 400, "datastore '"+seg[2]+"' is not mounted")
				return
			}
			groups := map[string]*prox.Group{}
			for _, sn := range inNS(s.snaps, f.Get("ns")) {
				k := sn.Type + "/" + sn.ID
				g := groups[k]
				if g == nil {
					g = &prox.Group{Type: sn.Type, ID: sn.ID, Owner: sn.Owner}
					groups[k] = g
				}
				g.Count++
				if sn.Time > g.LastBackup {
					g.LastBackup = sn.Time
				}
			}
			out := []prox.Group{}
			for _, g := range groups {
				out = append(out, *g)
			}
			data(w, out)
		case "namespace":
			if !s.mounted {
				apiErr(w, 400, "datastore '"+seg[2]+"' is not mounted")
				return
			}
			if m == "POST" {
				ns := f.Get("name")
				if f.Get("parent") != "" {
					ns = f.Get("parent") + "/" + ns
				}
				if slices.Contains(storeNamespaces(s), ns) {
					apiErr(w, 400, "namespace '"+ns+"' already exists")
					return
				}
				if p := f.Get("parent"); p != "" && !slices.Contains(storeNamespaces(s), p) {
					apiErr(w, 400, "parent namespace '"+p+"' does not exist")
					return
				}
				s.namespaces = append(s.namespaces, ns)
				data(w, nil)
				return
			}
			if m == "DELETE" {
				p.deleteNamespace(w, s, f.Get("ns"), boolv(f.Get("delete-groups")))
				return
			}
			// like PBS: the root namespace and every other one, parents before children
			out := []map[string]string{}
			for _, ns := range storeNamespaces(s) {
				out = append(out, map[string]string{"ns": ns})
			}
			data(w, out)
		default:
			apiErr(w, 404, "not implemented")
		}
	case len(seg) == 2 && seg[0] == "admin" && (seg[1] == "sync" || seg[1] == "prune" || seg[1] == "verify"):
		if p.legacySync && f.Has("sync-direction") {
			apiErr(w, 400, "parameter verification failed - 'sync-direction': schema does not allow additional properties.")
			return
		}
		out := []map[string]any{}
		for _, j := range p.jobs {
			if j.kind != seg[1] {
				continue
			}
			o := map[string]any{}
			for k, v := range j.params {
				if n, err := strconv.Atoi(v); err == nil && (strings.HasPrefix(k, "keep-") || k == "transfer-last") {
					o[k] = n
				} else if k == "run-on-mount" || k == "remove-vanished" || k == "disable" {
					o[k] = boolv(v)
				} else {
					o[k] = v
				}
			}
			if j.upid != "" {
				o["last-run-upid"] = j.upid
			}
			if j.end != 0 {
				o["last-run-endtime"] = j.end
				o["last-run-state"] = j.state
			}
			if j.params["schedule"] != "" {
				o["next-run"] = time.Now().Add(6 * time.Hour).Unix()
			}
			out = append(out, o)
		}
		sort.Slice(out, func(i, k int) bool { return out[i]["id"].(string) < out[k]["id"].(string) })
		data(w, out)
	case len(seg) == 2 && seg[0] == "admin" && seg[1] == "gc":
		out := []prox.GCJob{}
		for name, s := range p.stores {
			gj := prox.GCJob{Store: name, Schedule: s.cfg.GCSchedule}
			if s.cfg.GCSchedule != "" {
				// the last run: a few minutes, longer for bigger stores
				took := 120 + s.total/(4*gib)
				end := time.Now().Add(-9 * time.Hour).Unix()
				gj.NextRun, gj.LastRunState, gj.LastRunEnd, gj.Duration = time.Now().Add(15*time.Hour).Unix(), "OK", end, took
				gj.LastRunUPID = fmt.Sprintf("UPID:%s:00000000:00000000:0000002B:%08X:garbage_collection:%s:root@pam:", p.node, end-took, name)
			}
			out = append(out, gj)
		}
		sort.Slice(out, func(i, k int) bool { return out[i].Store < out[k].Store })
		data(w, out)
	case len(seg) == 4 && seg[0] == "admin" && seg[3] == "run":
		j := p.jobs[seg[1]+"/"+seg[2]]
		if j == nil {
			apiErr(w, 404, "no such job")
			return
		}
		if seg[1] == "sync" {
			j.upid, j.end, j.state = p.runSync(j), 0, ""
		} else {
			j.upid = p.tasks.start(p.node, seg[1]+"job", seg[2], 3*time.Second, nil, nil)
			j.end, j.state = time.Now().Add(3*time.Second).Unix(), "OK"
		}
		data(w, nil)
	case len(seg) == 2 && seg[0] == "config" && (seg[1] == "sync" || seg[1] == "prune" || seg[1] == "verify") && m == "POST":
		id := f.Get("id")
		if p.jobs[seg[1]+"/"+id] != nil {
			apiErr(w, 400, "job '"+id+"' already exists")
			return
		}
		params := map[string]string{}
		for k := range f {
			params[k] = f.Get(k)
		}
		p.jobs[seg[1]+"/"+id] = &job{kind: seg[1], params: params}
		data(w, nil)
	case len(seg) == 3 && seg[0] == "config" && (seg[1] == "sync" || seg[1] == "prune" || seg[1] == "verify"):
		j := p.jobs[seg[1]+"/"+seg[2]]
		if j == nil {
			apiErr(w, 404, "job '"+seg[2]+"' does not exist")
			return
		}
		if m == "DELETE" {
			delete(p.jobs, seg[1]+"/"+seg[2])
			data(w, nil)
			return
		}
		for _, d := range f["delete"] {
			for _, k := range strings.Split(d, ",") {
				delete(j.params, k)
			}
		}
		for k := range f {
			if k != "delete" {
				j.params[k] = f.Get(k)
			}
		}
		data(w, nil)
	case path == "/pull" && m == "POST":
		// One-off sync without a job (PBS names the worker like a job without id).
		params := map[string]string{}
		for k := range f {
			params[k] = f.Get(k)
		}
		if p.stores[params["store"]] == nil {
			apiErr(w, 400, "no such datastore '"+params["store"]+"'")
			return
		}
		j := &job{kind: "sync", params: params, groups: f["group-filter"]}
		data(w, p.runSync(j))
	case path == "/config/remote" && m == "GET":
		out := []prox.Remote{}
		for _, r := range p.remotes {
			out = append(out, r)
		}
		data(w, out)
	case path == "/config/remote" && m == "POST":
		if _, ok := p.remotes[f.Get("name")]; ok {
			apiErr(w, 400, "remote '"+f.Get("name")+"' already exists.")
			return
		}
		p.remotes[f.Get("name")] = prox.Remote{Name: f.Get("name"), Host: f.Get("host"), Port: atoi(f.Get("port")), AuthID: f.Get("auth-id"), Fingerprint: f.Get("fingerprint"), Comment: f.Get("comment")}
		p.remotePw[f.Get("name")] = f.Get("password")
		data(w, nil)
	case len(seg) == 3 && seg[0] == "config" && seg[1] == "remote" && m == "PUT":
		if _, ok := p.remotes[seg[2]]; !ok {
			apiErr(w, 404, "remote does not exist")
			return
		}
		// Like PBS: only the fields sent change, "delete" resets optional ones.
		r := p.remotes[seg[2]]
		for _, d := range f["delete"] {
			switch d {
			case "port":
				r.Port = 0
			case "comment":
				r.Comment = ""
			case "fingerprint":
				r.Fingerprint = ""
			default:
				apiErr(w, 400, "delete: unknown property '"+d+"'")
				return
			}
		}
		if f.Has("host") {
			r.Host = f.Get("host")
		}
		if f.Has("port") {
			r.Port = atoi(f.Get("port"))
		}
		if f.Has("auth-id") {
			r.AuthID = f.Get("auth-id")
		}
		if f.Has("fingerprint") {
			r.Fingerprint = f.Get("fingerprint")
		}
		if f.Has("comment") {
			r.Comment = f.Get("comment")
		}
		p.remotes[seg[2]] = r
		if f.Has("password") {
			p.remotePw[seg[2]] = f.Get("password")
		}
		data(w, nil)
	case len(seg) == 4 && seg[0] == "config" && seg[1] == "remote" && seg[3] == "scan":
		// Like PBS: this server connects to the remote and lists its datastores.
		rm, ok := p.remotes[seg[2]]
		if !ok {
			apiErr(w, 404, "remote does not exist")
			return
		}
		stores, err := scanRemote(rm, p.remotePw[seg[2]])
		if err != nil {
			apiErr(w, 400, err.Error())
			return
		}
		data(w, stores)
	case len(seg) == 5 && seg[0] == "nodes" && seg[2] == "services" && seg[4] == "reload" && m == "POST":
		if seg[3] == "proxmox-backup-proxy" {
			p.reloads++
			p.busy = map[string]bool{}
		}
		if p.apt.installed != "" {
			p.apt.running = strings.TrimSuffix(p.apt.installed, "-1")
		}
		data(w, p.tasks.start(p.node, "srvreload", seg[3], time.Second, nil, nil))
	case path == "/nodes/localhost/apt/versions":
		inst, cand := p.apt.installed, p.apt.candidate
		if cand == "" {
			cand = inst
		}
		out := []prox.AptPackage{
			{Package: "proxmox-backup", Version: "4.2.0", OldVersion: "4.2.0", ExtraInfo: "running kernel: " + p.apt.kernel},
			{Package: "proxmox-backup-server", Version: cand, OldVersion: inst, ExtraInfo: "running version: " + p.apt.running},
		}
		for _, k := range p.apt.kernels {
			out = append(out, prox.AptPackage{Package: "proxmox-kernel-" + k + "-pve-signed", Version: k, OldVersion: k})
		}
		data(w, out)
	case path == "/nodes/localhost/apt/update" && m == "POST":
		data(w, p.tasks.start(p.node, "aptupdate", "", time.Second, []string{"starting apt-get update"}, nil))
	case path == "/nodes/localhost/apt/update":
		data(w, p.apt.updates)
	case strings.HasPrefix(path, "/nodes/localhost/disks/zfs") && p.serveZFS(w, path):
	case path == "/nodes/localhost/disks/smart":
		p.serveSmart(w, f.Get("disk"))
	case path == "/nodes/localhost/disks/list":
		data(w, p.disks)
	case path == "/nodes/localhost/disks/wipedisk":
		for i := range p.disks {
			if p.disks[i].Name == f.Get("disk") {
				p.disks[i].Used, p.disks[i].Partitions, p.disks[i].GPT = "unused", nil, false
			}
		}
		data(w, p.tasks.start(p.node, "wipedisk", f.Get("disk"), time.Second, nil, nil))
	case path == "/nodes/localhost/disks/directory" && m == "POST":
		disk, name := f.Get("disk"), f.Get("name")
		if p.failCreate[disk] {
			delete(p.failCreate, disk)
			apiErr(w, 500, "command 'sgdisk' failed: exit code 2")
			return
		}
		uuid := "a1b2c3d4-0000-4000-8000-" + strconv.FormatInt(time.Now().UnixNano()%1e12, 10)
		for len(uuid) < 36 {
			uuid += "0"
		}
		for i := range p.disks {
			if p.disks[i].Name == disk {
				p.disks[i].Used = "partitions"
				p.disks[i].Partitions = []prox.Partition{{Name: disk + "1", DevPath: "/dev/" + disk + "1", Size: p.disks[i].Size, Filesystem: f.Get("filesystem"), UUID: uuid, Used: "filesystem"}}
			}
		}
		if boolv(f.Get("add-datastore")) {
			dev := ""
			if boolv(f.Get("removable-datastore")) {
				dev = uuid
			}
			p.stores[name] = &store{cfg: prox.DatastoreConfig{Name: name, Path: "/mnt/datastore/" + name, BackingDevice: dev}, total: 1800 * gib, mounted: dev == "", badEnclosure: p.badDisks[disk]}
		}
		data(w, p.tasks.start(p.node, "dircreate", name, 3*time.Second, []string{"create datastore '" + name + "' on disk " + disk}, nil))
	case path == "/nodes/localhost/tasks":
		out := []map[string]any{}
		limit := max(atoi(f.Get("limit")), 50)
		for _, t := range p.tasks.recent(1 << 30) {
			if len(out) >= limit {
				break
			}
			if boolv(f.Get("running")) && t.End != 0 {
				continue
			}
			if tf := f.Get("typefilter"); tf != "" && !strings.Contains(t.Type, tf) {
				continue
			}
			if since := atoi(f.Get("since")); since > 0 && t.Start < int64(since) {
				continue
			}
			o := map[string]any{"upid": t.UPID, "node": t.Node, "worker_type": t.Type, "worker_id": t.ID, "user": t.User, "starttime": t.Start}
			if t.End != 0 {
				o["endtime"], o["status"] = t.End, t.Status
			}
			out = append(out, o)
		}
		data(w, out)
	case len(seg) == 4 && seg[2] == "tasks" && m == "DELETE":
		upid, _ := url.PathUnescape(seg[3])
		if !p.tasks.stop(upid) {
			apiErr(w, 400, "task not running")
			return
		}
		data(w, nil)
	case path == "/config/traffic-control" && m == "GET":
		out := []prox.TrafficRule{}
		for _, r := range p.traffic {
			out = append(out, r)
		}
		sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
		data(w, out)
	case path == "/config/traffic-control" && m == "POST":
		if p.traffic == nil {
			p.traffic = map[string]prox.TrafficRule{}
		}
		if _, ok := p.traffic[f.Get("name")]; ok {
			apiErr(w, 400, "traffic control rule '"+f.Get("name")+"' already exists.")
			return
		}
		p.traffic[f.Get("name")] = trafficRule(f)
		data(w, nil)
	case len(seg) == 3 && seg[0] == "config" && seg[1] == "traffic-control":
		if _, ok := p.traffic[seg[2]]; !ok {
			apiErr(w, 404, "no such traffic control rule")
			return
		}
		if m == "DELETE" {
			delete(p.traffic, seg[2])
		} else {
			r := trafficRule(f)
			r.Name = seg[2]
			for _, d := range f["delete"] {
				switch d {
				case "rate-in":
					r.RateIn = ""
				case "rate-out":
					r.RateOut = ""
				case "timeframe":
					r.Timeframe = nil
				}
			}
			p.traffic[seg[2]] = r
		}
		data(w, nil)
	case len(seg) == 3 && seg[0] == "config" && seg[1] == "s3" && m == "PUT":
		e, ok := p.s3[seg[2]]
		if !ok {
			apiErr(w, 404, "no such s3 endpoint")
			return
		}
		if v := f.Get("rate-out"); v != "" {
			e.RateOut = prox.FlexString(v)
		}
		for _, d := range f["delete"] {
			if d == "rate-out" {
				e.RateOut = ""
			}
		}
		p.s3[seg[2]] = e
		data(w, nil)
	case len(seg) == 5 && seg[2] == "tasks" && seg[4] == "status":
		upid, _ := url.PathUnescape(seg[3])
		taskStatus(w, p.tasks.get(upid))
	case len(seg) == 5 && seg[2] == "tasks" && seg[4] == "log":
		upid, _ := url.PathUnescape(seg[3])
		taskLog(w, p.tasks.get(upid), f)
	case path == "/access/users" && m == "POST" && PBSNoUserAdmin:
		apiErr(w, 403, "permission check failed")
	case path == "/access/users" && m == "POST":
		if p.users[f.Get("userid")] {
			apiErr(w, 400, "user already exists")
			return
		}
		p.users[f.Get("userid")] = true
		data(w, nil)
	case len(seg) == 3 && seg[0] == "access" && seg[1] == "users":
		data(w, map[string]any{"userid": seg[2]})
	case len(seg) == 5 && seg[0] == "access" && seg[3] == "token":
		id := seg[2] + "!" + seg[4]
		if m == "DELETE" {
			if !p.users[id] {
				apiErr(w, 400, "token '"+seg[4]+"' of user '"+seg[2]+"' does not exist.")
				return
			}
			delete(p.users, id)
			data(w, nil)
			return
		}
		p.users[id] = true
		aclMu.Lock()
		for k := range aclAt {
			if strings.HasSuffix(k, "|"+id) {
				delete(aclAt, k)
			}
		}
		aclMu.Unlock()
		data(w, map[string]string{"tokenid": id, "value": "00000000-demo-secret"})
	case path == "/access/acl" && m == "GET":
		aclMu.Lock()
		out := []prox.ACL{}
		for k, roles := range acls {
			pth, id, _ := strings.Cut(k, "|")
			for _, r := range roles {
				out = append(out, prox.ACL{Path: pth, UGID: id, UGIDType: "user", Role: r, Propagate: !aclNoP[k+"|"+r]})
			}
		}
		aclMu.Unlock()
		data(w, out)
	case path == "/access/acl":
		aclMu.Lock()
		k := f.Get("path") + "|" + f.Get("auth-id")
		if boolv(f.Get("delete")) {
			keep := []string{}
			for _, r := range acls[k] {
				if r != f.Get("role") {
					keep = append(keep, r)
				}
			}
			acls[k] = keep
			delete(aclNoP, k+"|"+f.Get("role"))
		} else {
			if !slices.Contains(acls[k], f.Get("role")) {
				acls[k] = append(acls[k], f.Get("role"))
			}
			if aclAt[k].IsZero() {
				aclAt[k] = time.Now()
			}
			aclNoP[k+"|"+f.Get("role")] = f.Get("propagate") == "0"
		}
		aclMu.Unlock()
		data(w, nil)
	default:
		apiErr(w, 404, "Path '"+path+"' not found (demo)")
	}
}

// deleteNamespace removes a namespace and those below it like PBS: without deleteGroups only
// when none of them holds a backup group (PBS removes the empty ones bottom up and fails on
// the first that is not empty); with it, their snapshots go first (protected ones stay).
func (p *PBS) deleteNamespace(w http.ResponseWriter, s *store, ns string, deleteGroups bool) {
	ns = strings.Trim(ns, "/")
	if ns == "" {
		apiErr(w, 400, "cannot delete root namespace")
		return
	}
	if !slices.Contains(storeNamespaces(s), ns) {
		apiErr(w, 400, "namespace '"+ns+"' does not exist")
		return
	}
	below := func(x string) bool { return x == ns || strings.HasPrefix(x, ns+"/") }
	keep := s.snaps[:0]
	kept := 0
	for _, sn := range s.snaps {
		switch {
		case !below(sn.NS):
			keep = append(keep, sn)
		case !deleteGroups || sn.Protected:
			keep = append(keep, sn)
			kept++
		}
	}
	s.snaps = keep
	s.namespaces = slices.DeleteFunc(s.namespaces, below)
	if kept > 0 {
		// the namespaces that still hold groups (and their parents) stay
		if deleteGroups {
			apiErr(w, 400, "group only partially deleted due to protected snapshots")
			return
		}
		apiErr(w, 400, "failed to prune namespace, not empty")
		return
	}
	data(w, nil)
}

// storeNamespaces lists the namespaces of a datastore: the root namespace, those created
// through the API and those that hold snapshots, parents before children.
func storeNamespaces(s *store) []string {
	seen := map[string]bool{"": true}
	out := []string{""}
	add := func(full string) {
		if full == "" {
			return
		}
		parts := strings.Split(full, "/")
		for i := range parts {
			ns := strings.Join(parts[:i+1], "/")
			if !seen[ns] {
				seen[ns] = true
				out = append(out, ns)
			}
		}
	}
	for _, ns := range s.namespaces {
		add(ns)
	}
	for _, sn := range s.snaps {
		add(sn.NS)
	}
	return out
}

// withFiles adds the archives Proxmox VE writes: VMs one image per disk (VM 101 has a data
// disk), containers one pxar archive.
// inNS returns the snapshots of one namespace, as a listing of Proxmox Backup Server does.
func inNS(snaps []prox.Snapshot, ns string) []prox.Snapshot {
	var out []prox.Snapshot
	for _, sn := range snaps {
		if sn.NS == ns {
			out = append(out, sn)
		}
	}
	return out
}

func withFiles(snaps []prox.Snapshot) []prox.Snapshot {
	out := make([]prox.Snapshot, len(snaps))
	for i, sn := range snaps {
		out[i] = sn
		if sn.Files != nil {
			continue
		}
		blobs := []prox.SnapshotFile{{Filename: "index.json.blob", Size: 812}}
		switch sn.Type {
		case "vm":
			out[i].Files = append(blobs, prox.SnapshotFile{Filename: "qemu-server.conf.blob", Size: 590}, prox.SnapshotFile{Filename: "drive-scsi0.img.fidx", Size: 64 * gib})
			if sn.ID == "101" {
				out[i].Files = append(out[i].Files, prox.SnapshotFile{Filename: "drive-scsi1.img.fidx", Size: 500 * gib})
			}
		case "ct":
			out[i].Files = append(blobs, prox.SnapshotFile{Filename: "pct.conf.blob", Size: 340}, prox.SnapshotFile{Filename: "root.pxar.didx", Size: sn.Size})
		}
	}
	return out
}
