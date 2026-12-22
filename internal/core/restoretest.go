package core

import (
	"context"
	"errors"
	"fmt"
	"image/png"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

// Object kinds of restore tests.
const (
	KindRTPlan = "rtplan"
	KindRTRun  = "rtrun"
	rtTag      = "pk95-restoretest"
	rtKeptTag  = "pk95-testsystem" // a test guest that stays after the test (see rtkeep.go)
	rtPrefix   = "restoretest-"
)

// RestoreTestPlan says what is tested where and when.
type RestoreTestPlan struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Enabled  bool   `json:"enabled"`
	Cluster  string `json:"cluster"`
	Node     string `json:"node"`    // where the test guests run
	Storage  string `json:"storage"` // where their disks go
	PBS      string `json:"pbs"`     // source: backup server …
	Store    string `json:"store"`   // … and datastore
	Select   string `json:"select"`  // all, include, exclude
	VMIDs    string `json:"vmids"`
	Weekdays []int  `json:"weekdays"` // 1 = Monday … 7 = Sunday
	Time     string `json:"time"`     // HH:MM
	// Schedule (see rtschedule.go): weekly (default) or monthly.
	Repeat       string `json:"repeat"`
	EveryWeeks   int    `json:"every_weeks"`   // weekly: every N weeks …
	StartDate    string `json:"start_date"`    // … counted from this date (YYYY-MM-DD)
	MonthMode    string `json:"month_mode"`    // monthly: weekday (n-th weekday) or day
	MonthWeek    string `json:"month_week"`    // "1"–"4", "last"
	MonthWeekday int    `json:"month_weekday"` // 1 = Monday … 7 = Sunday
	MonthDay     int    `json:"month_day"`     // 1–31 (shorter months: their last day)
	EveryMonths  int    `json:"every_months"`  // 1, 2, 3, 4, 6, 12 …
	StartMonth   int    `json:"start_month"`   // … counted from this month (1–12)
	MaxCores     int    `json:"max_cores"`
	MaxMem       int    `json:"max_memory"` // MiB
	BootWait     int    `json:"boot_wait"`  // seconds
	Limit        int    `json:"time_limit"` // minutes per guest for the restore
	IDBase       int    `json:"id_base"`    // first VMID for test guests
	KeepFail     bool   `json:"keep_failed"`
	// Keep: the test guests stay on the node until the next run replaces them (a test system);
	// KeepRunning leaves them switched on.
	Keep        bool `json:"keep"`
	KeepRunning bool `json:"keep_running"`
	// Network: "" cuts every network card (link down); "bridge" connects them to Bridge (and
	// VLAN, 0: none) – a network apart from production, never the one of the original.
	Network string `json:"network"`
	Bridge  string `json:"bridge"`
	VLAN    int    `json:"vlan"`
	// Services the test guests must offer: "100: 443, 3306" per line (see servicecheck.go).
	Services string `json:"services,omitempty"`
	// ServiceWait is how long they may take to listen (minutes, 0: the default).
	ServiceWait int `json:"service_wait"`
}

// servicePorts are the ports to check per guest ID.
func (p RestoreTestPlan) servicePorts() map[string][]int {
	m, _ := ParseServices(p.Services)
	return m
}

// RestoreTestResult is the outcome for one guest.
type RestoreTestResult struct {
	Type       string `json:"type"` // vm, ct
	VMID       string `json:"vmid"`
	Name       string `json:"name"`
	BackupTime int64  `json:"backup_time"`
	TestID     int    `json:"test_id,omitempty"`
	Status     string `json:"status"` // pending, running, ok, warning, error, skipped
	Phase      string `json:"phase,omitempty"`
	Restore    int64  `json:"restore_secs,omitempty"`
	Boot       int64  `json:"boot_secs,omitempty"`
	DiskBytes  int64  `json:"disk_bytes,omitempty"`
	OS         string `json:"os,omitempty"`
	Hostname   string `json:"hostname,omitempty"`
	Screenshot string `json:"screenshot,omitempty"`
	Info       string `json:"info,omitempty"`
	// checked services (ports the plan names) and why they could not be checked
	Services    []ServiceResult `json:"services,omitempty"`
	ServiceNote string          `json:"service_note,omitempty"`
	// a port is missing: how long the test waited for it and what was open instead
	ServiceSecs int64  `json:"service_secs,omitempty"`
	OpenPorts   []int  `json:"open_ports,omitempty"`
	Notes       string `json:"notes,omitempty"`   // what was changed for isolation
	Started     int64  `json:"started,omitempty"` // restore began
	RestoreEnd  int64  `json:"restore_end,omitempty"`
	Finished    int64  `json:"finished,omitempty"` // test guest removed again
}

// RestoreTestRun is one run of a plan.
type RestoreTestRun struct {
	ID       string              `json:"id"`
	PlanID   string              `json:"plan_id"`
	PlanName string              `json:"plan_name"`
	By       string              `json:"by"`
	Start    int64               `json:"start"`
	End      int64               `json:"end,omitempty"`
	Status   string              `json:"status"` // running, ok, warning, error, cancelled
	Error    string              `json:"error,omitempty"`
	Cluster  string              `json:"cluster,omitempty"` // name of the Proxmox VE
	Node     string              `json:"node,omitempty"`
	Storage  string              `json:"storage,omitempty"`
	Source   string              `json:"source,omitempty"` // backup server / datastore
	Results  []RestoreTestResult `json:"results"`
}

var bridgeRe = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9._-]{0,19}$`)

var hhmm = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)

// Normalize fills defaults and validates.
func (p *RestoreTestPlan) Normalize() map[string]string {
	errs := map[string]string{}
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" {
		errs["name"] = "Bitte einen Namen angeben."
	}
	if p.Cluster == "" || p.Node == "" {
		errs["node"] = "Knoten wählen, auf dem getestet wird."
	}
	if p.Storage == "" {
		errs["storage"] = "Speicher für die Test-Disks wählen."
	}
	if p.PBS == "" || p.Store == "" {
		errs["store"] = "Quelle wählen."
	}
	if p.Select != "include" && p.Select != "exclude" {
		p.Select = "all"
	}
	p.VMIDs = strings.ReplaceAll(strings.TrimSpace(p.VMIDs), " ", "")
	if p.Select != "all" && !regexp.MustCompile(`^\d+(,\d+)*$`).MatchString(p.VMIDs) {
		errs["vmids"] = "Mindestens eine VM bzw. einen Container wählen."
	}
	if p.Time != "" && !hhmm.MatchString(p.Time) {
		errs["time"] = "Uhrzeit als HH:MM."
	}
	p.normalizeSchedule(errs)
	if p.Enabled && p.Time == "" {
		errs["time"] = "Uhrzeit angeben."
	}
	if p.Enabled && p.Repeat == "weekly" && len(p.Weekdays) == 0 {
		errs["weekdays"] = "Mindestens einen Wochentag wählen."
	}
	if _, err := ParseServices(p.Services); err != nil {
		errs["services"] = err.Error()
	}
	if p.ServiceWait <= 0 {
		p.ServiceWait = int(ServiceWait / time.Minute)
	}
	if p.ServiceWait > 60 {
		errs["service_wait"] = "1 bis 60 Minuten."
	}
	if p.BootWait <= 0 {
		p.BootWait = 180
	}
	if p.BootWait < 30 || p.BootWait > 1800 {
		errs["boot_wait"] = "30 bis 1800 Sekunden."
	}
	if p.Limit <= 0 {
		p.Limit = 240
	}
	if p.IDBase < 100 {
		p.IDBase = 990000
	}
	if p.MaxCores < 0 || p.MaxCores > 64 {
		errs["max_cores"] = "0 (wie Original) bis 64."
	}
	if p.MaxMem < 0 {
		errs["max_memory"] = "MiB, 0 = wie Original."
	}
	if p.Network == "bridge" {
		p.Bridge = strings.TrimSpace(p.Bridge)
		if !bridgeRe.MatchString(p.Bridge) {
			errs["bridge"] = "Netzwerkkarte (Bridge) wählen."
		}
		if p.VLAN < 0 || p.VLAN > 4094 {
			errs["vlan"] = "VLAN 1 bis 4094, leer = ohne."
		}
	} else {
		p.Network, p.Bridge, p.VLAN = "", "", 0
	}
	if !p.Keep {
		p.KeepRunning = false
	}
	return errs
}

func (p RestoreTestPlan) wants(id string) bool {
	set := map[string]bool{}
	for _, x := range strings.Split(p.VMIDs, ",") {
		set[x] = true
	}
	switch p.Select {
	case "include":
		return set[id]
	case "exclude":
		return !set[id]
	}
	return true
}

// ---- state of the running test ----

type rtActive struct {
	run     *RestoreTestRun
	cancel  context.CancelFunc
	cluster string // ID of the Proxmox VE it tests on
}

var (
	rtMu  sync.Mutex
	rtCur *rtActive
)

// RestoreTestPlans lists the plans.
func (c *Core) RestoreTestPlans() ([]RestoreTestPlan, error) {
	return store.List[RestoreTestPlan](c.St, KindRTPlan)
}

// RestoreTestRuns lists the runs, newest first.
func (c *Core) RestoreTestRuns() []RestoreTestRun {
	runs, _ := store.List[RestoreTestRun](c.St, KindRTRun)
	sort.Slice(runs, func(i, j int) bool { return runs[i].Start > runs[j].Start })
	rtMu.Lock()
	if rtCur != nil {
		for i := range runs {
			if runs[i].ID == rtCur.run.ID {
				runs[i] = copyRun(rtCur.run)
			}
		}
	}
	rtMu.Unlock()
	return runs
}

func copyRun(r *RestoreTestRun) RestoreTestRun {
	cp := *r
	cp.Results = append([]RestoreTestResult{}, r.Results...) // never nil: the UI expects a list
	return cp
}

// ActiveRestoreTest returns the running test, if any.
func (c *Core) ActiveRestoreTest() *RestoreTestRun {
	rtMu.Lock()
	defer rtMu.Unlock()
	if rtCur == nil {
		return nil
	}
	cp := copyRun(rtCur.run)
	return &cp
}

// CancelRestoreTest stops the running test (the current guest is cleaned up).
func (c *Core) CancelRestoreTest() bool {
	rtMu.Lock()
	defer rtMu.Unlock()
	if rtCur == nil {
		return false
	}
	rtCur.cancel()
	return true
}

// ScreenshotPath is where the picture of a result is stored.
func (c *Core) ScreenshotPath(runID, file string) string {
	return filepath.Join(c.DataDir, "restoretests", safeName(runID), safeName(file))
}

// safeName reduces s to one path element that cannot leave its directory.
func safeName(s string) string {
	s = filepath.Base(s)
	if s == "." || s == ".." || s == string(filepath.Separator) {
		return "_"
	}
	return s
}

// RecordedScreenshot returns the stored picture of a run only when that run
// actually recorded a screenshot under this name.
func (c *Core) RecordedScreenshot(runID, file string) (string, bool) {
	if runID == "" || file == "" {
		return "", false
	}
	for _, run := range c.RestoreTestRuns() {
		if run.ID != runID {
			continue
		}
		for _, r := range run.Results {
			if r.Screenshot != "" && r.Screenshot == file {
				return c.ScreenshotPath(run.ID, r.Screenshot), true
			}
		}
		return "", false
	}
	return "", false
}

// StartRestoreTest begins a run of a plan in the background.
func (c *Core) StartRestoreTest(planID, by string) (string, error) {
	var plan RestoreTestPlan
	if err := c.St.Get(KindRTPlan, planID, &plan); err != nil {
		return "", err
	}
	rtMu.Lock()
	if rtCur != nil {
		rtMu.Unlock()
		return "", errors.New("es läuft schon ein Wiederherstellungstest")
	}
	ctx, cancel := context.WithCancel(context.Background())
	run := &RestoreTestRun{ID: time.Now().Format("20060102-150405"), PlanID: plan.ID, PlanName: plan.Name, By: by, Start: time.Now().Unix(), Status: "running", Results: []RestoreTestResult{},
		Node: plan.Node, Storage: plan.Storage, Source: plan.Store}
	if cl, err := c.Cluster(plan.Cluster); err == nil {
		run.Cluster = cl.Name
	}
	if srv, err := c.Server(plan.PBS); err == nil {
		run.Source = srv.Name + " / " + plan.Store
	}
	rtCur = &rtActive{run: run, cancel: cancel, cluster: plan.Cluster}
	rtMu.Unlock()
	_ = c.St.Put(KindRTRun, run.ID, run)
	go func() {
		defer cancel()
		c.runRestoreTest(ctx, plan, run)
		rtMu.Lock()
		rtCur = nil
		rtMu.Unlock()
		c.pruneRuns(40)
		c.RequestRefresh()
	}()
	return run.ID, nil
}

func (c *Core) pruneRuns(keep int) {
	runs := c.RestoreTestRuns()
	for i := keep; i < len(runs); i++ {
		_ = c.St.Delete(KindRTRun, runs[i].ID)
		_ = os.RemoveAll(filepath.Join(c.DataDir, "restoretests", filepath.Base(runs[i].ID)))
	}
}

// update changes the run under the lock and saves it.
func (c *Core) rtUpdate(run *RestoreTestRun, fn func()) {
	rtMu.Lock()
	fn()
	cp := copyRun(run)
	rtMu.Unlock()
	_ = c.St.Put(KindRTRun, cp.ID, cp)
}

func (c *Core) runRestoreTest(ctx context.Context, plan RestoreTestPlan, run *RestoreTestRun) {
	fail := func(err error) {
		c.rtUpdate(run, func() { run.Status, run.Error, run.End = "error", err.Error(), time.Now().Unix() })
		c.EventDetails("critical", "Wiederherstellungstest", "Wiederherstellungstest konnte nicht starten",
			"Der geplante Test der Sicherungen konnte nicht durchgeführt werden. Bitte leiten Sie diese Nachricht an Ihren IT-Betreuer weiter.",
			&notify.Details{Status: "error", Link: "/restoretests", Log: []string{err.Error()}})
	}
	pve, cl, err := c.PVE(plan.Cluster)
	if err != nil {
		fail(fmt.Errorf("Proxmox VE: %w", err))
		return
	}
	srv, err := c.Server(plan.PBS)
	if err != nil {
		fail(fmt.Errorf("Backup-Server: %w", err))
		return
	}
	pbs := c.PBSClient(srv)
	// A USB disk (rotation, archive, read-in foreign disk) is mounted for the test and
	// unmounted again afterwards, unless it was mounted already.
	if mounted, removable := c.storeMounted(ctx, pbs, plan.Store); removable && !mounted {
		if err := c.mountStore(ctx, pbs, plan.Store); err != nil {
			fail(fmt.Errorf("USB-Platte %s einhängen: %w", plan.Store, err))
			return
		}
		defer func() {
			if upid, err := pbs.Unmount(context.WithoutCancel(ctx), plan.Store); err == nil {
				_, _ = pbs.WaitTask(context.WithoutCancel(ctx), upid, 10*time.Minute)
			}
		}()
	}
	if c.EnsureStorage == nil {
		fail(errors.New("intern: keine Speicherzuordnung"))
		return
	}
	snaps, err := pbs.AllSnapshots(ctx, plan.Store) // every namespace
	if err != nil {
		fail(fmt.Errorf("Sicherungen von %s: %w", plan.Store, err))
		return
	}
	// Only backups of this cluster: on a datastore several clusters share, each writes into
	// its own namespace, and a test must not restore (or read) another cluster's guests.
	nss, all, err := c.testNamespaces(ctx, plan)
	if err != nil {
		fail(err)
		return
	}
	newest := map[string]prox.Snapshot{}
	for _, s := range snaps {
		if s.Type != "vm" && s.Type != "ct" || !all && !nss[s.NS] {
			continue
		}
		k := s.Type + "/" + s.ID
		if s.Time > newest[k].Time {
			newest[k] = s
		}
	}
	names := c.guestNames(ctx)
	var todo []prox.Snapshot
	for _, s := range newest {
		if plan.wants(s.ID) {
			todo = append(todo, s)
		}
	}
	sort.Slice(todo, func(i, j int) bool {
		a, _ := strconv.Atoi(todo[i].ID)
		b, _ := strconv.Atoi(todo[j].ID)
		return a < b
	})
	c.rtUpdate(run, func() {
		for _, s := range todo {
			name := names[s.Type+"/"+s.ID]
			if name == "" {
				name = strings.TrimSpace(strings.SplitN(s.Comment, "\n", 2)[0])
			}
			run.Results = append(run.Results, RestoreTestResult{Type: s.Type, VMID: s.ID, Name: name, BackupTime: s.Time, Status: "pending"})
		}
	})
	if len(todo) == 0 {
		if !all && len(nss) == 0 {
			fail(errors.New("Proxmox VE „" + cl.Name + "“ sichert nicht in " + plan.Store + " – ein Test stellt nur eigene Sicherungen wieder her"))
			return
		}
		fail(errors.New("in " + plan.Store + " gibt es keine passende Sicherung"))
		return
	}
	c.sweepRestoreTests(ctx, pve, cl)
	c.dropUnwantedKept(ctx, plan, todo)
	bridges, _ := pve.Bridges(ctx, plan.Node)
	storages := map[string]storageResult{}
	for i, s := range todo {
		if ctx.Err() != nil {
			c.rtUpdate(run, func() {
				for j := i; j < len(run.Results); j++ {
					run.Results[j].Status, run.Results[j].Info = "skipped", "Test abgebrochen"
				}
			})
			break
		}
		// Encrypted backups need a storage with their key; each key is looked up once.
		storage, err := c.storageForKey(RestoreTestContext(ctx), storages, pve, cl, srv, plan.Store, s.NS, s.Fingerprint, plan.Node)
		if err != nil {
			c.rtUpdate(run, func() { run.Results[i].Status, run.Results[i].Info = "error", err.Error() })
			continue
		}
		c.testOne(ctx, plan, pve, pbs, storage, bridges, s, run, i)
	}
	c.RemoveTestStorages(ctx, true)
	c.finishRun(plan, cl, run, ctx.Err() != nil)
	c.SyncTestExcludes(context.WithoutCancel(ctx))
}

// testNamespaces lists the namespaces of the plan's datastore a test on the plan's cluster may
// take backups from: those its own Proxmox VE storages write into (the root namespace only
// when one of them does). On a USB disk (rotation set, archive) the namespaces of the source
// map onto the disk. all is true when nothing tells which cluster wrote the backups (no
// storage of any cluster reads the datastore or its source, a disk read in from elsewhere).
func (c *Core) testNamespaces(ctx context.Context, plan RestoreTestPlan) (map[string]bool, bool, error) {
	name := plan.Cluster
	if cl, err := c.Cluster(plan.Cluster); err == nil {
		name = cl.Name
	}
	unclear := errors.New("Nicht alle Proxmox VE erreichbar – unklar, welche Sicherungen in " + plan.Store + " zu „" + name + "“ gehören")
	writers, err := c.storeWriters(ctx, plan.PBS, plan.Store, plan.Cluster)
	if err != nil {
		return nil, false, err
	}
	if len(writers) > 0 {
		return writers[plan.Cluster], false, nil
	}
	if writers == nil { // a cluster did not answer: it might write into the datastore
		return nil, false, unclear
	}
	// A copy: the source namespace lands in the root namespace of the disk.
	type origin struct{ server, store, ns string }
	var from []origin
	if rots, err := c.Rotations(); err == nil {
		for _, r := range rots {
			if r.Direct() || r.ServerID != plan.PBS {
				continue
			}
			for _, d := range r.Disks {
				if d.Store == plan.Store {
					from = append(from, origin{r.SourceServer, r.SourceStore, r.SourceNS})
				}
			}
		}
	}
	if archs, err := c.Archives(); err == nil {
		for _, a := range archs {
			if a.ServerID == plan.PBS && a.Store == plan.Store && !a.Imported && a.SourceServer != "" {
				from = append(from, origin{a.SourceServer, a.SourceStore, a.SourceNS})
			}
		}
	}
	out := map[string]bool{}
	for _, o := range from {
		w, err := c.storeWriters(ctx, o.server, o.store, plan.Cluster)
		if err != nil {
			return nil, false, err
		}
		if w == nil {
			return nil, false, unclear
		}
		if len(w) == 0 {
			return nil, true, nil // nothing known about the source either
		}
		for ns := range w[plan.Cluster] {
			switch {
			case o.ns == "":
				out[ns] = true
			case ns == o.ns:
				out[""] = true
			case strings.HasPrefix(ns, o.ns+"/"):
				out[strings.TrimPrefix(ns, o.ns+"/")] = true
			}
		}
	}
	if len(from) == 0 {
		return nil, true, nil
	}
	return out, false, nil
}

// storeWriters lists per cluster the namespaces of a datastore its Proxmox VE storages write
// into (storages added for a restore test do not count). The storages of own (the cluster of
// the test) must be readable. When another cluster does not answer and own writes nothing
// into the datastore, the answer is nil: who wrote the backups is not known.
func (c *Core) storeWriters(ctx context.Context, serverID, store, own string) (map[string]map[string]bool, error) {
	clusters, err := c.Clusters()
	if err != nil {
		return nil, err
	}
	temp := map[string]bool{}
	for _, t := range c.TestStorages() {
		temp[t.Cluster+"/"+t.Storage] = true
	}
	out := map[string]map[string]bool{}
	silent := false
	for _, cl := range clusters {
		sts, err := c.PVEClient(cl).Storages(ctx)
		if err != nil {
			if cl.ID == own {
				return nil, fmt.Errorf("Speicher von Proxmox VE „%s“: %w", cl.Name, err)
			}
			silent = true
			continue
		}
		for _, st := range sts {
			if st.Type != "pbs" || st.Datastore != store || temp[cl.ID+"/"+st.Storage] {
				continue
			}
			if srv, ok := c.MatchServer(st); !ok || srv.ID != serverID {
				continue
			}
			if out[cl.ID] == nil {
				out[cl.ID] = map[string]bool{}
			}
			out[cl.ID][st.Namespace] = true
		}
	}
	if silent && len(out[own]) == 0 {
		return nil, nil
	}
	return out, nil
}

type storageResult struct {
	name string
	err  error
}

// storageForKey returns the PVE storage on node for backups in namespace ns encrypted with
// keyFP, remembering the answer (one node per run).
func (c *Core) storageForKey(ctx context.Context, cache map[string]storageResult, pve *prox.PVE, cl PVECluster, srv PBSServer, store, ns, keyFP, node string) (string, error) {
	k := ns + "|" + keyFP
	if r, ok := cache[k]; ok {
		return r.name, r.err
	}
	name, err := c.EnsureStorage(ctx, pve, cl, srv, store, ns, keyFP, node)
	if err != nil {
		err = fmt.Errorf("Datastore %s in Proxmox VE: %w", store, err)
	}
	cache[k] = storageResult{name, err}
	return name, err
}

// testOne restores one backup under a free test ID, isolates and starts it, judges it and
// removes it again.
func (c *Core) testOne(ctx context.Context, plan RestoreTestPlan, pve *prox.PVE, pbs *prox.PBS, storage string, bridges []string,
	snap prox.Snapshot, run *RestoreTestRun, idx int) {
	set := func(fn func(r *RestoreTestResult)) { c.rtUpdate(run, func() { fn(&run.Results[idx]) }) }
	// runs last (after the cleanup): the time the guest was gone again
	defer set(func(r *RestoreTestResult) {
		if r.Started > 0 && r.Finished == 0 {
			r.Finished = time.Now().Unix()
		}
	})
	typ := "qemu"
	file := "qemu-server.conf.blob"
	if snap.Type == "ct" {
		typ, file = "lxc", "pct.conf.blob"
	}
	// A copy kept from the last run makes room for the new one.
	var oldNote []string
	if k, ok := c.keptGuest(plan.ID, snap.Type+"/"+snap.ID); ok {
		set(func(r *RestoreTestResult) { r.Status, r.Phase = "running", "entfernt die Kopie vom letzten Lauf" })
		if err := c.removeKept(ctx, plan.ID, snap.Type+"/"+snap.ID, k); err != nil {
			oldNote = append(oldNote, "alte Kopie "+strconv.Itoa(k.VMID)+" nicht entfernt: "+err.Error())
		}
	}
	set(func(r *RestoreTestResult) { r.Status, r.Phase = "running", "prüft Platz und Arbeitsspeicher" })

	// What will the guest need?
	var disk, mem int64
	if conf, err := pbs.SnapshotFile(ctx, plan.Store, snap.NS, snap.Type, snap.ID, snap.Time, file); err == nil {
		disk, mem = guestNeeds(string(conf), typ)
		if n := prox.GuestNameFromConfig(conf); n != "" {
			set(func(r *RestoreTestResult) {
				if r.Name == "" {
					r.Name = n
				}
			})
		}
	}
	if plan.MaxMem > 0 && mem > int64(plan.MaxMem)<<20 {
		mem = int64(plan.MaxMem) << 20
	}
	set(func(r *RestoreTestResult) { r.DiskBytes = disk })
	skip := func(msg string) {
		set(func(r *RestoreTestResult) { r.Status, r.Phase, r.Info = "skipped", "", msg })
	}
	if st, err := pve.StorageStatus(ctx, plan.Node, plan.Storage); err == nil && st.Total > 0 {
		need := disk + disk/10 + 1<<30
		if st.Avail < need || st.Used+need > st.Total*95/100 {
			skip(fmt.Sprintf("Übersprungen: auf %s sind %s frei, gebraucht werden %s (mit Reserve)", plan.Storage, fmtBytes(st.Avail), fmtBytes(need)))
			return
		}
	}
	if ns, err := pve.NodeStatus(ctx, plan.Node); err == nil && ns.Memory.Total > 0 {
		free := ns.Memory.Total - ns.Memory.Used
		if mem > 0 && free < mem+2<<30 {
			skip(fmt.Sprintf("Übersprungen: auf %s sind %s Arbeitsspeicher frei, gebraucht werden %s", plan.Node, fmtBytes(free), fmtBytes(mem+2<<30)))
			return
		}
	}

	testID, err := c.freeTestID(ctx, pve, plan.IDBase)
	if err != nil {
		set(func(r *RestoreTestResult) { r.Status, r.Phase, r.Info = "error", "", err.Error() })
		return
	}
	set(func(r *RestoreTestResult) { r.TestID, r.Phase = testID, "stellt wieder her" })

	created := false
	failed := false
	isolated := false // only an isolated test guest may stay (see rtkeep.go)
	defer func() {
		if !created {
			return
		}
		// A cancelled test keeps nothing; only an isolated guest may stay (its network cut or on
		// a bridge of its own, no devices of the original).
		stopped := ctx.Err() != nil
		if plan.Keep && isolated && !stopped && c.keepTestGuest(context.WithoutCancel(ctx), plan, pve, typ, testID, snap, run, idx) {
			return
		}
		if failed && plan.KeepFail && !isolated && !stopped {
			set(func(r *RestoreTestResult) { r.Info += " – nicht isoliert, daher nicht behalten" })
		}
		if failed && plan.KeepFail && isolated && !stopped {
			set(func(r *RestoreTestResult) {
				r.Info += fmt.Sprintf(" – Test-%s %d bleibt zur Untersuchung erhalten", map[string]string{"qemu": "VM", "lxc": "Container"}[typ], testID)
			})
			return
		}
		set(func(r *RestoreTestResult) { r.Phase = "räumt auf" })
		if err := c.destroyTestGuest(context.WithoutCancel(ctx), pve, plan.Node, typ, testID, true); err != nil {
			set(func(r *RestoreTestResult) { r.Info += " – Test-Gast konnte nicht gelöscht werden: " + err.Error() })
		}
		set(func(r *RestoreTestResult) { r.Phase = "" })
	}()

	volume := fmt.Sprintf("%s:backup/%s/%s/%s", storage, snap.Type, snap.ID, time.Unix(snap.Time, 0).UTC().Format("2006-01-02T15:04:05Z"))
	start := time.Now()
	set(func(r *RestoreTestResult) { r.Started = start.Unix() })
	// Marked and without autostart from the first moment it exists: if the appliance dies
	// while the restore runs, the guest neither starts with the node in the real network
	// (onboot of the original) nor stays unrecognised by sweepRestoreTests.
	mark := testGuestMark(typ, snap.ID)
	upid, err := pve.Restore(ctx, plan.Node, typ, testID, volume, plan.Storage, prox.RestoreOptions{Unique: true, Config: mark})
	if err != nil {
		failed = true
		set(func(r *RestoreTestResult) {
			r.Status, r.Phase, r.Info = "error", "", "Wiederherstellung nicht gestartet: "+err.Error()
		})
		return
	}
	created = true
	rctx, rcancel := context.WithTimeout(ctx, time.Duration(plan.Limit)*time.Minute)
	_, err = pve.WaitTaskCtx(rctx, upid)
	rcancel()
	if err != nil {
		failed = true
		if rctx.Err() != nil {
			_ = pve.StopTask(context.WithoutCancel(ctx), upid)
			time.Sleep(3 * time.Second)
		}
		msg := err.Error()
		if ctx.Err() != nil {
			msg = "Test abgebrochen"
		} else if rctx.Err() != nil {
			msg = fmt.Sprintf("Wiederherstellung dauerte länger als %d Minuten", plan.Limit)
		}
		set(func(r *RestoreTestResult) {
			r.Status, r.Phase, r.Info, r.Restore = "error", "", "Wiederherstellung fehlgeschlagen: "+msg, int64(time.Since(start).Seconds())
		})
		return
	}
	set(func(r *RestoreTestResult) {
		r.Restore, r.Phase, r.RestoreEnd = int64(time.Since(start).Seconds()), "isoliert Netzwerk und Geräte", time.Now().Unix()
	})
	// Mark it again (the restore did already), so a later sweep recognises it even if the rest fails.
	_ = pve.SetGuestConfig(ctx, plan.Node, typ, testID, mark)

	cfg, err := pve.GuestConfig(ctx, plan.Node, typ, testID)
	if err != nil {
		failed = true
		set(func(r *RestoreTestResult) {
			r.Status, r.Phase, r.Info = "error", "", "Konfiguration nicht lesbar: "+err.Error()
		})
		return
	}
	params, notes, err := isolate(cfg, typ, snap.ID, testID, plan, bridges)
	if err != nil {
		failed = true
		set(func(r *RestoreTestResult) {
			r.Status, r.Phase, r.Info = "error", "", "Isolieren nicht möglich: "+err.Error()
		})
		return
	}
	if err := pve.SetGuestConfig(ctx, plan.Node, typ, testID, params); err != nil {
		failed = true
		set(func(r *RestoreTestResult) {
			r.Status, r.Phase, r.Info = "error", "", "Isolieren fehlgeschlagen (Test nicht gestartet): "+err.Error()
		})
		return
	}
	isolated = true
	set(func(r *RestoreTestResult) {
		r.Notes, r.Phase = strings.Join(append(notes, oldNote...), "; "), "startet"
	})

	boot := time.Now()
	if upid, err := pve.GuestAction(ctx, plan.Node, typ, testID, "start", nil); err != nil {
		failed = true
		set(func(r *RestoreTestResult) {
			r.Status, r.Phase, r.Info = "error", "", "Start fehlgeschlagen: "+err.Error()
		})
		return
	} else if _, err := pve.WaitTask(ctx, upid, 5*time.Minute); err != nil {
		failed = true
		set(func(r *RestoreTestResult) {
			r.Status, r.Phase, r.Info = "error", "", "Start fehlgeschlagen: "+err.Error()
		})
		return
	}
	agentOn := typ == "qemu" && agentEnabled(cfg)
	agentOK := false
	deadline := boot.Add(time.Duration(plan.BootWait) * time.Second)
	set(func(r *RestoreTestResult) { r.Phase = "wartet auf das Betriebssystem" })
	for time.Now().Before(deadline) {
		select {
		case <-ctx.Done():
			failed = true
			set(func(r *RestoreTestResult) { r.Status, r.Phase, r.Info = "skipped", "", "Test abgebrochen" })
			return
		case <-time.After(5 * time.Second):
		}
		st, err := pve.GuestStatus(ctx, plan.Node, typ, testID)
		if err == nil && st.Status != "running" {
			failed = true
			set(func(r *RestoreTestResult) {
				r.Status, r.Phase, r.Boot = "error", "", int64(time.Since(boot).Seconds())
				r.Info = "Nach dem Start wieder ausgegangen (" + st.Status + ")"
			})
			return
		}
		if agentOn && !agentOK && pve.AgentPing(ctx, plan.Node, testID) == nil {
			agentOK = true
			osName, host := pve.AgentOSInfo(ctx, plan.Node, testID)
			set(func(r *RestoreTestResult) { r.OS, r.Hostname, r.Boot = osName, host, int64(time.Since(boot).Seconds()) })
			// give the desktop a moment for the screenshot, then stop waiting
			if d := time.Now().Add(20 * time.Second); d.Before(deadline) {
				deadline = d
			}
		}
	}
	// the services the plan names: listening inside the guest? (they may take a while to start)
	var svcFail []int
	svcNote := ""
	if want := plan.servicePorts()[snap.ID]; len(want) > 0 {
		set(func(r *RestoreTestResult) {
			r.Phase = "prüft Dienste"
			if r.Boot == 0 { // waiting for services is not part of the start
				r.Boot = int64(time.Since(boot).Seconds())
			}
		})
		cl, _ := c.Cluster(plan.Cluster)
		limit := ServiceWait
		if plan.ServiceWait > 0 {
			limit = time.Duration(plan.ServiceWait) * time.Minute
		}
		chk := waitServices(ctx, want, limit, 5*time.Second, func(ctx context.Context) (map[int]bool, error) {
			ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
			defer cancel()
			return c.listeningPorts(ctx, pve, cl, plan.Node, typ, testID, agentOK)
		}, func(missing []int) {
			set(func(r *RestoreTestResult) { r.Phase = "wartet auf " + portList(missing) })
		})
		if ctx.Err() != nil {
			failed = true
			set(func(r *RestoreTestResult) { r.Status, r.Phase, r.Info = "skipped", "", "Test abgebrochen" })
			return
		}
		results := []ServiceResult{}
		if chk.err != nil {
			svcNote = "Dienste nicht prüfbar: " + chk.err.Error()
		} else {
			svcFail = chk.missing
			for _, p := range want {
				results = append(results, ServiceResult{Port: p, OK: chk.open[p]})
			}
		}
		set(func(r *RestoreTestResult) {
			r.Services, r.ServiceNote = results, svcNote
			if len(svcFail) > 0 {
				r.ServiceSecs, r.OpenPorts = int64(chk.waited.Seconds()), openPorts(chk.open)
			}
		})
	}
	var shot, blank = "", false
	if typ == "qemu" {
		set(func(r *RestoreTestResult) { r.Phase = "macht einen Screenshot" })
		sctx, scancel := context.WithTimeout(ctx, 45*time.Second)
		img, err := pve.Screenshot(sctx, plan.Node, testID)
		scancel()
		if err == nil {
			blank = prox.LooksBlank(img)
			name := snap.Type + "-" + snap.ID + ".png"
			path := c.ScreenshotPath(run.ID, name)
			if os.MkdirAll(filepath.Dir(path), 0o700) == nil {
				if f, err := os.Create(path); err == nil {
					_ = png.Encode(f, img)
					f.Close()
					shot = name
				}
			}
		} else {
			log.Printf("restore test screenshot %d: %v", testID, err)
		}
	}
	set(func(r *RestoreTestResult) {
		r.Screenshot, r.Phase = shot, ""
		if r.Boot == 0 {
			r.Boot = int64(time.Since(boot).Seconds())
		}
		switch {
		case typ == "lxc":
			r.Status, r.Info = "ok", "Container läuft"
		case agentOK:
			r.Status = "ok"
			r.Info = "Betriebssystem antwortet"
			if r.OS != "" {
				r.Info += ": " + r.OS
			}
		case agentOn:
			r.Status, r.Info = "warning", "Gestartet, aber der Gast-Agent antwortet nicht – Screenshot ansehen"
			failed = true
		case shot != "" && blank:
			r.Status, r.Info = "warning", "Gestartet, der Bildschirm bleibt aber schwarz"
			failed = true
		case shot != "":
			r.Status, r.Info = "ok", "Gestartet, Bildschirm zeigt das System (ohne Gast-Agent)"
		default:
			r.Status, r.Info = "ok", "Gestartet und stabil gelaufen (ohne Gast-Agent, kein Screenshot)"
		}
		switch {
		case len(svcFail) > 0:
			if r.Status == "ok" {
				r.Status = "warning"
			}
			failed = true
			r.Info += " – " + portsText(svcFail, false) + " (" + humanDuration(r.ServiceSecs) + " gewartet)"
		case svcNote != "":
			if r.Status == "ok" {
				r.Status = "warning"
			}
			r.Info += " – " + svcNote
		case len(r.Services) > 0:
			ports := make([]int, len(r.Services))
			for i, x := range r.Services {
				ports[i] = x.Port
			}
			r.Info += " – " + portsText(ports, true)
		}
	})
}

// ServiceWait is how long a restore test waits for the services to listen when the plan does
// not say.
var ServiceWait = 5 * time.Minute

// portList: "Port 53", "Ports 53, 389".
func portList(ports []int) string {
	list := make([]string, len(ports))
	for i, p := range ports {
		list[i] = strconv.Itoa(p)
	}
	if len(ports) == 1 {
		return "Port " + list[0]
	}
	return "Ports " + strings.Join(list, ", ")
}

// portsText: "Port 3306 lauscht nicht", "Dienste antworten (Ports 53, 389)".
func portsText(ports []int, ok bool) string {
	switch {
	case ok && len(ports) == 1:
		return "Dienst antwortet (" + portList(ports) + ")"
	case ok:
		return "Dienste antworten (" + portList(ports) + ")"
	case len(ports) == 1:
		return portList(ports) + " lauscht nicht"
	}
	return portList(ports) + " lauschen nicht"
}

// Config keys a test guest keeps (everything else is removed: an allowlist, so options
// Proxmox VE adds later cannot reach the host or production unnoticed). net, disks and mount
// points are checked separately.
var (
	rtKeepQemu = map[string]bool{"acpi": true, "agent": true, "arch": true, "balloon": true, "bios": true, "boot": true,
		"bootdisk": true, "cores": true, "cpu": true, "cpulimit": true, "cpuunits": true, "description": true, "freeze": true,
		"hotplug": true, "keyboard": true, "kvm": true, "localtime": true, "machine": true, "memory": true,
		"migrate_downtime": true, "migrate_speed": true, "name": true, "numa": true, "onboot": true, "ostype": true,
		"reboot": true, "scsihw": true, "shares": true, "smbios1": true, "smp": true, "sockets": true,
		"spice_enhancements": true, "startdate": true, "tablet": true, "tags": true, "tdf": true, "vcpus": true, "vga": true,
		"vmgenid": true, "watchdog": true, "citype": true, "ciuser": true, "cipassword": true, "ciupgrade": true,
		"nameserver": true, "searchdomain": true, "sshkeys": true}
	rtKeepLXC = map[string]bool{"arch": true, "cmode": true, "console": true, "cores": true, "cpulimit": true, "cpuunits": true,
		"description": true, "features": true, "hostname": true, "memory": true, "nameserver": true, "onboot": true,
		"ostype": true, "searchdomain": true, "swap": true, "tags": true, "timezone": true, "tty": true, "unprivileged": true}
	// rtMeta are read-only entries of a config, never sent back or deleted (meta: creation time
	// and identity; containers have it since pve-container 6.1.25).
	rtMeta = map[string]bool{"digest": true, "lock": true, "meta": true, "parent": true, "pending": true, "runningmachine": true, "runningcpu": true}
	// rtVolRe is a volume of a storage; group 1 is the guest that owns it.
	rtVolRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*:(?:\d+/)?(?:vm|base|subvol|basevol)-(\d+)-`)
)

// isolate builds the config changes that keep a test guest away from production: network
// links down, every option that is not on the allowlist removed (passthrough devices, bind
// mounts, shared folders, raw QEMU arguments, hook scripts …), no autostart, limited
// resources. A disk or mount point that is not a volume of the restored test guest stops the
// test: starting would write to another guest's disk.
func isolate(cfg map[string]any, typ, origID string, testID int, plan RestoreTestPlan, bridges []string) (prox.Params, []string, error) {
	p := prox.Params{}
	var del, notes []string
	bridgeOK := map[string]bool{}
	for _, b := range bridges {
		bridgeOK[b] = true
	}
	str := func(v any) string { return fmt.Sprint(v) }
	keys := make([]string, 0, len(cfg))
	for k := range cfg {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	netRe := regexp.MustCompile(`^net\d+$`)
	mpRe := regexp.MustCompile(`^mp\d+$`)
	diskRe := regexp.MustCompile(`^(ide|sata|scsi|virtio)\d+$|^efidisk0$|^tpmstate0$`)
	ipRe := regexp.MustCompile(`^ipconfig\d+$`)
	serialRe := regexp.MustCompile(`^serial\d+$`)
	keep := rtKeepQemu
	if typ == "lxc" {
		keep = rtKeepLXC
	}
	// ownVolume reports whether a disk value is a volume of the test guest; host reports a
	// plain host path (a device or a bind mount).
	ownVolume := func(v string) (own, host bool) {
		vol, _, _ := strings.Cut(v, ",")
		if strings.HasPrefix(vol, "/") {
			return false, true
		}
		m := rtVolRe.FindStringSubmatch(vol)
		return m != nil && m[1] == strconv.Itoa(testID), false
	}
	for _, k := range keys {
		v := str(cfg[k])
		switch {
		case rtMeta[k]:
		case k == "lxc":
			// raw lxc.* lines cannot be removed through the API
			return nil, nil, errors.New("Die Konfiguration enthält rohe lxc.*-Einträge – der Test wird nicht gestartet.")
		case netRe.MatchString(k):
			val, note := testNet(k, v, plan, bridges, bridgeOK)
			p[k] = val
			if note != "" {
				notes = append(notes, note)
			}
		case typ == "qemu" && diskRe.MatchString(k) && strings.Contains(v, "media=cdrom"):
			if !strings.HasPrefix(v, "none") && !strings.HasPrefix(v, "cdrom") {
				p[k] = "none,media=cdrom"
				notes = append(notes, "ISO in "+k+" entfernt")
			}
		case (typ == "qemu" && diskRe.MatchString(k)) || (typ == "lxc" && (k == "rootfs" || mpRe.MatchString(k))):
			own, host := ownVolume(v)
			switch {
			case own:
			case host && k != "rootfs":
				del = append(del, k)
				if typ == "lxc" {
					notes = append(notes, k+" (Bind-Mount) entfernt")
				} else {
					notes = append(notes, k+" (Pfad auf dem Host) entfernt")
				}
			default:
				vol, _, _ := strings.Cut(v, ",")
				return nil, nil, fmt.Errorf("%s verweist auf %s, nicht auf eine wiederhergestellte Disk – der Test wird nicht gestartet.", k, vol)
			}
		case typ == "qemu" && ipRe.MatchString(k):
		case typ == "qemu" && serialRe.MatchString(k) && v == "socket":
		case keep[k]:
		default:
			del = append(del, k)
			notes = append(notes, k+" entfernt")
		}
	}
	p["onboot"] = false
	p["tags"] = rtTag
	p["description"] = "PK95 ProxBackup: Wiederherstellungstest von " + origID + "."
	if !plan.Keep {
		p["description"] = p["description"].(string) + " Wird nach dem Test automatisch gelöscht."
	}
	if typ == "lxc" {
		p["hostname"] = rtPrefix + origID
	} else {
		p["name"] = rtPrefix + origID
		p["sockets"] = 1
	}
	if plan.MaxCores > 0 {
		if cores, _ := strconv.Atoi(str(cfg["cores"])); cores == 0 || cores > plan.MaxCores {
			p["cores"] = plan.MaxCores
		}
		if v, ok := cfg["vcpus"]; ok {
			if n, _ := strconv.Atoi(str(v)); n > plan.MaxCores {
				p["vcpus"] = plan.MaxCores
			}
		}
	}
	if plan.MaxMem > 0 {
		if m, _ := strconv.Atoi(str(cfg["memory"])); m == 0 || m > plan.MaxMem {
			p["memory"] = plan.MaxMem
		}
		if b, ok := cfg["balloon"]; ok {
			if n, _ := strconv.Atoi(str(b)); n > plan.MaxMem {
				p["balloon"] = plan.MaxMem
			}
		}
	}
	if len(del) > 0 {
		p["delete"] = strings.Join(del, ",")
	}
	net := "Netzwerk getrennt"
	if plan.Network == "bridge" {
		net = "Netzwerk an " + plan.netText()
	}
	notes = append([]string{net}, notes...)
	return p, notes, nil
}

// netText: "vmbr1" or "vmbr1, VLAN 20".
func (p RestoreTestPlan) netText() string {
	if p.VLAN > 0 {
		return p.Bridge + ", VLAN " + strconv.Itoa(p.VLAN)
	}
	return p.Bridge
}

// testNet builds the network card of a test guest: link down, or – when the plan connects the
// guests – on the plan's bridge and VLAN. A card stays cut when that bridge is missing on the
// node or would be the network of the original (same bridge, same VLAN): the copy has the same
// addresses as the original.
func testNet(key, v string, plan RestoreTestPlan, bridges []string, bridgeOK map[string]bool) (string, string) {
	var parts []string
	origBridge, origTag := "", 0
	for _, x := range strings.Split(v, ",") {
		k, val, _ := strings.Cut(x, "=")
		switch k {
		case "link_down":
			continue
		case "bridge":
			origBridge = val
		case "tag":
			origTag, _ = strconv.Atoi(val)
		}
		parts = append(parts, x)
	}
	down := func(note string) (string, string) {
		out := make([]string, 0, len(parts)+1)
		for _, x := range parts {
			if strings.HasPrefix(x, "bridge=") && len(bridges) > 0 && !bridgeOK[origBridge] {
				// a bridge the node does not have would stop the start, cut or not
				if note != "" {
					note += "; "
				}
				note += key + ": " + x + " fehlt, " + bridges[0] + " genutzt"
				x = "bridge=" + bridges[0]
			}
			out = append(out, x)
		}
		return strings.Join(append(out, "link_down=1"), ","), note
	}
	if plan.Network != "bridge" {
		return down("")
	}
	switch {
	case len(bridges) > 0 && !bridgeOK[plan.Bridge]:
		return down(key + " getrennt: " + plan.Bridge + " gibt es auf " + plan.Node + " nicht")
	case origBridge == plan.Bridge && origTag == plan.VLAN:
		return down(key + " getrennt: " + plan.netText() + " ist das Netz des Originals")
	}
	out := make([]string, 0, len(parts)+2)
	for _, x := range parts {
		k, _, _ := strings.Cut(x, "=")
		if k == "bridge" || k == "tag" || k == "trunks" {
			continue
		}
		out = append(out, x)
	}
	out = append(out, "bridge="+plan.Bridge)
	if plan.VLAN > 0 {
		out = append(out, "tag="+strconv.Itoa(plan.VLAN))
	}
	return strings.Join(out, ","), ""
}

func agentEnabled(cfg map[string]any) bool {
	a := fmt.Sprint(cfg["agent"])
	return a == "1" || strings.HasPrefix(a, "1,") || strings.Contains(a, "enabled=1")
}

var sizeRe = regexp.MustCompile(`size=(\d+(?:\.\d+)?)([KMGT]?)`)

// guestNeeds sums the disk sizes and reads the memory of a stored guest config.
func guestNeeds(conf, typ string) (disk, mem int64) {
	diskKey := regexp.MustCompile(`^(ide|sata|scsi|virtio|efidisk|tpmstate)\d+$|^rootfs$|^mp\d+$`)
	for _, line := range strings.Split(conf, "\n") {
		if strings.HasPrefix(line, "[") {
			break
		}
		k, v, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		k, v = strings.TrimSpace(k), strings.TrimSpace(v)
		if k == "memory" {
			n, _ := strconv.ParseInt(v, 10, 64)
			mem = n << 20
		}
		if !diskKey.MatchString(k) || strings.Contains(v, "media=cdrom") || strings.HasPrefix(v, "/") {
			continue
		}
		disk += driveSize(v)
	}
	if mem == 0 && typ == "lxc" {
		mem = 512 << 20
	}
	return
}

// freeTestID finds the lowest unused VMID from base on.
func (c *Core) freeTestID(ctx context.Context, pve *prox.PVE, base int) (int, error) {
	guests, err := pve.Guests(ctx)
	if err != nil {
		return 0, err
	}
	used := map[int]bool{}
	for _, g := range guests {
		used[g.VMID] = true
	}
	for id := base; id < base+100000; id++ {
		if !used[id] {
			return id, nil
		}
	}
	return 0, errors.New("keine freie Test-ID gefunden")
}

// testGuestMark is what makes a test guest recognisable (tag and name prefix, see
// testGuestFilter) and keeps it from starting with its node.
func testGuestMark(typ, origID string) prox.Params {
	mark := prox.Params{"tags": rtTag, "onboot": false}
	if typ == "lxc" {
		mark["hostname"] = rtPrefix + origID
	} else {
		mark["name"] = rtPrefix + origID
	}
	return mark
}

// destroyTestGuest stops and deletes a test guest. owned: this run created it (it may not be
// tagged yet when isolating failed); otherwise it must carry our tag and name prefix.
func (c *Core) destroyTestGuest(ctx context.Context, pve *prox.PVE, node, typ string, vmid int, owned bool) error {
	cfg, err := pve.GuestConfig(ctx, node, typ, vmid)
	if err != nil {
		return err
	}
	name := fmt.Sprint(cfg["name"])
	if typ == "lxc" {
		name = fmt.Sprint(cfg["hostname"])
	}
	if !owned && (!hasTag(fmt.Sprint(cfg["tags"]), rtTag) || !strings.HasPrefix(name, rtPrefix)) {
		return fmt.Errorf("Gast %d ist nicht als Test markiert, wird nicht gelöscht", vmid)
	}
	return c.stopAndDestroy(ctx, pve, node, typ, vmid)
}

// hasTag reports whether a Proxmox VE tag list ("a;b", "a,b", "a b") holds tag.
func hasTag(tags, tag string) bool {
	for _, t := range strings.FieldsFunc(tags, func(r rune) bool { return r == ';' || r == ',' || r == ' ' }) {
		if t == tag {
			return true
		}
	}
	return false
}

// testGuestFilter tells which guests of a cluster are the appliance's own test guests – not
// servers that need backups: the guests of the running test, left-overs of earlier runs
// (recorded test ID, tag and name prefix) and kept copies (recorded ID and name, tag). A tag
// alone, which anyone who may edit a guest in Proxmox VE can set, is not enough.
func (c *Core) testGuestFilter(cl PVECluster) func(g prox.Guest) bool {
	running := map[int]bool{} // the test running right now on this cluster
	rtMu.Lock()
	if rtCur != nil && rtCur.cluster == cl.ID {
		for _, r := range rtCur.run.Results {
			if r.TestID > 0 {
				running[r.TestID] = true
			}
		}
	}
	rtMu.Unlock()
	earlier := map[int]bool{} // test guests of earlier runs (see sweepRestoreTests)
	for _, run := range c.RestoreTestRuns() {
		if run.Cluster != "" && run.Cluster != cl.Name {
			continue
		}
		for _, r := range run.Results {
			if r.TestID > 0 {
				earlier[r.TestID] = true
			}
		}
	}
	kept := map[int]string{} // VMID → recorded name
	for _, list := range c.KeptGuests() {
		for _, k := range list {
			if k.Cluster == cl.ID {
				kept[k.VMID] = k.Name
			}
		}
	}
	return func(g prox.Guest) bool {
		switch {
		case running[g.VMID]:
			return true
		case earlier[g.VMID] && hasTag(g.Tags, rtTag) && strings.HasPrefix(g.Name, rtPrefix):
			return true
		}
		name, ok := kept[g.VMID]
		return ok && name != "" && g.Name == name && hasTag(g.Tags, rtKeptTag)
	}
}

// stopAndDestroy stops a guest and deletes it with its disks.
func (c *Core) stopAndDestroy(ctx context.Context, pve *prox.PVE, node, typ string, vmid int) error {
	if st, err := pve.GuestStatus(ctx, node, typ, vmid); err == nil && st.Status == "running" {
		if upid, err := pve.GuestAction(ctx, node, typ, vmid, "stop", nil); err == nil {
			_, _ = pve.WaitTask(ctx, upid, 3*time.Minute)
		}
	}
	upid, err := pve.DestroyGuest(ctx, node, typ, vmid)
	if err != nil {
		return err
	}
	_, err = pve.WaitTask(ctx, upid, 10*time.Minute)
	return err
}

// sweepRestoreTests removes test guests left over by a crash or power loss. Tag and name
// can be set by anyone who may edit a guest in Proxmox VE: only a guest whose VMID a run of
// this cluster recorded as its test guest is deleted.
func (c *Core) sweepRestoreTests(ctx context.Context, pve *prox.PVE, cl PVECluster) {
	active := ""
	rtMu.Lock()
	if rtCur != nil {
		active = rtCur.run.ID
	}
	rtMu.Unlock()
	ours := map[int]bool{}
	for _, run := range c.RestoreTestRuns() {
		if run.Cluster != "" && run.Cluster != cl.Name || run.ID == active && run.Status == "running" {
			continue // the guests of the test running now are its own business
		}
		for _, r := range run.Results {
			if r.TestID > 0 {
				ours[r.TestID] = true
			}
		}
	}
	if len(ours) == 0 {
		return
	}
	guests, err := pve.Guests(ctx)
	if err != nil {
		return
	}
	for _, g := range guests {
		if ours[g.VMID] && hasTag(g.Tags, rtTag) && strings.HasPrefix(g.Name, rtPrefix) {
			if err := c.destroyTestGuest(ctx, pve, g.Node, g.Type, g.VMID, false); err != nil {
				log.Printf("restore test sweep %d: %v", g.VMID, err)
			} else {
				c.Event("info", "Wiederherstellungstest", fmt.Sprintf("Übrig gebliebenen Test-Gast %d entfernt", g.VMID), g.Name)
			}
		}
	}
}

// interruptedNote is the result text of a test a restart of the appliance interrupted.
const interruptedNote = "Durch einen Neustart der Appliance unterbrochen"

// resumeRestoreTests runs once after the start: a run that a restart of the appliance
// interrupted would stay "running" for ever – it is marked as cancelled, and the test guests
// it left on its cluster are removed in the background.
func (c *Core) resumeRestoreTests(ctx context.Context) {
	plans := map[string]RestoreTestPlan{}
	if list, err := c.RestoreTestPlans(); err == nil {
		for _, p := range list {
			plans[p.ID] = p
		}
	}
	clusters, _ := c.Clusters()
	sweep := map[string]PVECluster{}
	now := time.Now().Unix()
	rtMu.Lock() // a test started meanwhile is in rtCur before its run is stored
	active := ""
	if rtCur != nil {
		active = rtCur.run.ID
	}
	runs, _ := store.List[RestoreTestRun](c.St, KindRTRun)
	for _, run := range runs {
		if run.Status != "running" || run.ID == active {
			continue
		}
		run.Status, run.Error = "cancelled", interruptedNote
		if run.End == 0 {
			run.End = now
		}
		for i := range run.Results {
			if r := &run.Results[i]; r.Status == "pending" || r.Status == "running" {
				r.Status, r.Phase, r.Info = "skipped", "", strings.TrimPrefix(r.Info+" – "+interruptedNote, " – ")
			}
		}
		if run.Results == nil {
			run.Results = []RestoreTestResult{}
		}
		_ = c.St.Put(KindRTRun, run.ID, run)
		for _, cl := range clusters {
			if p, ok := plans[run.PlanID]; ok && p.Cluster == cl.ID || !ok && run.Cluster == cl.Name {
				sweep[cl.ID] = cl
			}
		}
	}
	rtMu.Unlock()
	if len(sweep) == 0 {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Minute)
		defer cancel()
		for _, cl := range sweep {
			if pve, cl, err := c.PVE(cl.ID); err == nil {
				c.sweepRestoreTests(ctx, pve, cl)
			}
		}
		c.SyncTestExcludes(ctx)
	}()
}

func (c *Core) finishRun(plan RestoreTestPlan, cl PVECluster, run *RestoreTestRun, cancelled bool) {
	var rows []notify.Row
	okN, warnN, errN, skipN := 0, 0, 0, 0
	c.rtUpdate(run, func() {
		run.End = time.Now().Unix()
		for _, r := range run.Results {
			switch r.Status {
			case "ok":
				okN++
			case "warning":
				warnN++
			case "error":
				errN++
			default:
				skipN++
			}
		}
		switch {
		case cancelled:
			run.Status = "cancelled"
		case errN > 0:
			run.Status = "error"
		case warnN > 0 || skipN > 0:
			run.Status = "warning"
		default:
			run.Status = "ok"
		}
	})
	for _, r := range run.Results {
		st := r.Status
		if st == "skipped" {
			st = "warning"
		}
		kind := "VM"
		if r.Type == "ct" {
			kind = "CT"
		}
		info := r.Info
		if r.OS != "" && !strings.Contains(info, r.OS) {
			info += " (" + r.OS + ")"
		}
		dur := ""
		if r.Restore > 0 {
			dur = "Restore " + humanDuration(r.Restore)
			if r.Boot > 0 {
				dur += " · Start " + humanDuration(r.Boot)
			}
		}
		rows = append(rows, notify.Row{Kind: kind, ID: r.VMID, Name: r.Name, Status: st, Duration: dur, Size: fmtBytes(r.DiskBytes), Info: info})
	}
	total := len(run.Results)
	d := &notify.Details{RowsTitle: "Getestete Server", Rows: rows, Link: "/api/restoretests/report?run=" + run.ID,
		Facts: []notify.Fact{{Label: "System", Value: cl.Name}, {Label: "Getestet auf", Value: plan.Node + " / " + plan.Storage},
			{Label: "Sicherungen aus", Value: plan.Store}, {Label: "Beginn", Value: fmtWhen(run.Start)}, {Label: "Dauer", Value: humanDuration(run.End - run.Start)}}}
	if plan.Keep {
		net := "Netzwerk getrennt"
		if plan.Network == "bridge" {
			net = "Netzwerk an " + plan.netText()
		}
		d.Facts = append(d.Facts, notify.Fact{Label: "Test-Gäste", Value: "bleiben auf " + plan.Node + " bis zum nächsten Lauf (" + net + ")"})
	}
	sev, title, body := "info", "", ""
	forward := " Bitte leiten Sie diese Nachricht an Ihren IT-Betreuer weiter."
	switch {
	case cancelled:
		sev, d.Status = "warning", "warning"
		title = "Wiederherstellungstest abgebrochen"
		body = fmt.Sprintf("Der Test wurde abgebrochen. %d von %d Servern wurden bis dahin erfolgreich getestet.", okN, total)
	case errN == 0 && warnN == 0 && skipN == 0:
		d.Status = "ok"
		title = fmt.Sprintf("Wiederherstellungstest erfolgreich – %s", allStart(okN))
		body = fmt.Sprintf("Alle %d Server wurden testweise aus der Sicherung wiederhergestellt und gestartet. Ihre Sicherungen sind einsatzbereit. Sie müssen nichts tun.", okN)
	case errN > 0:
		sev, d.Status = "critical", "error"
		title = fmt.Sprintf("Wiederherstellungstest: %d von %d Servern ohne Probleme", okN, total)
		body = fmt.Sprintf("Bei %d von %d Servern ist die testweise Wiederherstellung fehlgeschlagen.", errN, total) + forward
	default:
		sev, d.Status = "warning", "warning"
		title = fmt.Sprintf("Wiederherstellungstest: %d von %d Servern ohne Probleme", okN, total)
		body = fmt.Sprintf("%d von %d Servern ließen sich einwandfrei wiederherstellen und starten, bei den übrigen gab es Hinweise.", okN, total) + forward
	}
	// Everything goes into the mail: the recipients usually cannot log in to the appliance.
	var files []notify.Attachment
	jpegs := map[string][]byte{}
	shotBytes := 0
	for _, r := range run.Results {
		if r.Screenshot == "" {
			continue
		}
		b, err := mailJPEG(c.ScreenshotPath(run.ID, r.Screenshot), 1024)
		if err != nil || shotBytes+len(b) > 12<<20 { // keep the mail below ~15 MB
			continue
		}
		shotBytes += len(b)
		cid := "shot-" + r.Type + "-" + r.VMID + "@pk95"
		jpegs[r.Screenshot] = b
		st := r.Status
		if st == "skipped" {
			st = "warning"
		}
		files = append(files, notify.Attachment{Name: r.Type + "-" + r.VMID + ".jpg", ContentType: "image/jpeg", Data: b, ContentID: cid})
		d.Images = append(d.Images, notify.Image{CID: cid, Caption: strings.TrimSpace(r.VMID + " " + r.Name + " – " + r.Info), Status: st})
	}
	if c.ReportHTML != nil {
		report := c.ReportHTML(copyRun(run), func(file string) (string, []byte) { return "image/jpeg", jpegs[file] })
		files = append(files, notify.Attachment{Name: "Restore-Test-" + run.ID + ".html", ContentType: "text/html; charset=utf-8", Data: report})
		d.Note = "Der vollständige Bericht mit allen Zeiten und Bildern hängt als Datei an (im Browser öffnen, drucken oder ablegen)."
	}
	c.EventWithFiles(sev, "Wiederherstellungstest", title, body, d, files)
}

func allStart(n int) string {
	if n == 1 {
		return "der Server lässt sich aus der Sicherung starten"
	}
	return fmt.Sprintf("alle %d Server lassen sich aus der Sicherung starten", n)
}

// scheduleRestoreTests starts plans whose weekday and time have come (called every minute).
func (c *Core) scheduleRestoreTests(now time.Time) {
	// kept test guests stay out of the backup jobs, also of jobs added or edited elsewhere
	if c.tryNow("rtexclude", time.Hour, now) {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
			defer cancel()
			c.SyncTestExcludes(ctx)
		}()
	}
	plans, _ := c.RestoreTestPlans()
	for _, p := range plans {
		if !p.Enabled || p.Time == "" || now.Format("15:04") < p.Time || !p.DueOn(now) {
			continue
		}
		key := "rtlast:" + p.ID
		var last string
		_ = c.St.GetSetting(key, &last)
		if last == now.Format("2006-01-02") {
			continue
		}
		if _, err := c.StartRestoreTest(p.ID, "Zeitplan"); err != nil {
			continue // another test is running: try again next minute
		}
		_ = c.St.SetSetting(key, now.Format("2006-01-02"))
	}
}
