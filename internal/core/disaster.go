package core

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

// Disaster recovery: bring back many guests at once after a total loss – from one datastore,
// onto one node and storage, in stages (first domain controller and DNS, then databases, then
// the rest). Each guest comes back under its own ID with its own MAC addresses, is started (if
// wanted) and has to run before the next one follows, so services find what they depend on.
// One run at a time; stopping it lets the guest being restored finish.

const (
	KindDRRun = "drrun"
	drSource  = "Notfall-Wiederherstellung"
	drKeep    = 20
)

// DRBootWait is how long a started guest may take until it runs (and its guest agent answers).
var DRBootWait = 3 * time.Minute

// drPoll is how often a starting guest is looked at.
var drPoll = 5 * time.Second

// DRGuest is one guest of a disaster recovery.
type DRGuest struct {
	Type     string `json:"type"` // vm, ct
	ID       string `json:"id"`
	Name     string `json:"name"`
	Stage    int    `json:"stage"` // 1–5: lower first
	Start    bool   `json:"start"`
	Backup   int64  `json:"backup,omitempty"` // time of the backup (0: the newest)
	Est      int64  `json:"est,omitempty"`    // estimated seconds (see rto.go)
	Status   string `json:"status"`           // waiting, restoring, starting, ok, warning, error, skipped
	Phase    string `json:"phase,omitempty"`
	Info     string `json:"info,omitempty"`
	UPID     string `json:"upid,omitempty"`
	Started  int64  `json:"started,omitempty"`
	Finished int64  `json:"finished,omitempty"`
}

// DRRequest says what comes back where.
type DRRequest struct {
	Cluster string    `json:"cluster"`
	Node    string    `json:"node"`
	Storage string    `json:"storage"`
	Server  string    `json:"server"` // backup server …
	Store   string    `json:"store"`  // … and datastore
	Bridge  string    `json:"bridge"` // takes the place of bridges the node lacks ("" leaves them)
	Live    bool      `json:"live"`   // VMs: start at once, the data follows in the background
	Replace bool      `json:"replace"`
	Guests  []DRGuest `json:"guests"`
}

// DRRun is one disaster recovery.
type DRRun struct {
	DRRequest
	ID          string `json:"id"`
	By          string `json:"by"`
	ClusterName string `json:"cluster_name"`
	ServerName  string `json:"server_name"`
	Begin       int64  `json:"begin"`
	End         int64  `json:"end,omitempty"`
	Status      string `json:"status"` // running, ok, warning, error, cancelled
	Stopping    bool   `json:"stopping,omitempty"`
}

var (
	drMu     sync.Mutex
	drCur    *DRRun
	drCancel context.CancelFunc
)

func copyDR(r *DRRun) DRRun {
	out := *r
	out.Guests = append([]DRGuest(nil), r.Guests...)
	return out
}

// drUpdate changes the running recovery under the lock and stores it.
func (c *Core) drUpdate(run *DRRun, fn func()) {
	drMu.Lock()
	fn()
	cp := copyDR(run)
	drMu.Unlock()
	_ = c.St.Put(KindDRRun, cp.ID, cp)
}

// DisasterRuns lists the recoveries, newest first.
func (c *Core) DisasterRuns() []DRRun {
	runs, _ := store.List[DRRun](c.St, KindDRRun)
	sort.Slice(runs, func(i, j int) bool { return runs[i].Begin > runs[j].Begin })
	drMu.Lock()
	defer drMu.Unlock()
	for i := range runs {
		if drCur != nil && runs[i].ID == drCur.ID {
			runs[i] = copyDR(drCur)
		}
	}
	return runs
}

// ActiveDisaster returns the running recovery (nil: none).
func (c *Core) ActiveDisaster() *DRRun {
	drMu.Lock()
	defer drMu.Unlock()
	if drCur == nil {
		return nil
	}
	cp := copyDR(drCur)
	return &cp
}

// CancelDisaster stops the recovery after the guest being restored.
func (c *Core) CancelDisaster() bool {
	drMu.Lock()
	defer drMu.Unlock()
	if drCur == nil {
		return false
	}
	drCur.Stopping = true
	drCancel()
	return true
}

// StartDisasterRecovery checks the request and starts it in the background. Field errors go
// back to the form; a guest whose ID is taken stops the start (unless it may be replaced: then
// it has to be switched off and on the target node).
func (c *Core) StartDisasterRecovery(ctx context.Context, req DRRequest, by string) (string, map[string]string, error) {
	errs := map[string]string{}
	if req.Node == "" {
		errs["node"] = "Ziel-Knoten wählen."
	}
	if req.Storage == "" {
		errs["storage"] = "Speicher für die Disks wählen."
	}
	if req.Server == "" || req.Store == "" {
		errs["store"] = "Quelle wählen."
	}
	seen := map[string]bool{}
	var guests []DRGuest
	for _, g := range req.Guests {
		id, err := strconv.Atoi(g.ID)
		if (g.Type != "vm" && g.Type != "ct") || err != nil || id < 100 {
			errs["guests"] = "Ungültiger Gast " + g.Type + "/" + g.ID + "."
			continue
		}
		if seen[g.ID] {
			errs["guests"] = "Die ID " + g.ID + " ist doppelt gewählt."
			continue
		}
		seen[g.ID] = true
		g.Stage = min(max(g.Stage, 1), 5)
		g.Name = strings.TrimSpace(g.Name)
		g.Status, g.Phase, g.Info, g.UPID, g.Started, g.Finished = "waiting", "", "", "", 0, 0
		guests = append(guests, g)
	}
	if len(guests) == 0 && errs["guests"] == "" {
		errs["guests"] = "Mindestens einen Server wählen."
	}
	if len(errs) > 0 {
		return "", errs, nil
	}
	pve, cl, err := c.PVE(req.Cluster)
	if err != nil {
		return "", nil, err
	}
	srv, err := c.Server(req.Server)
	if err != nil {
		return "", nil, err
	}
	existing, err := pve.Guests(ctx)
	if err != nil {
		return "", nil, fmt.Errorf("Proxmox VE: %w", err)
	}
	var taken []string
	for _, e := range existing {
		id := strconv.Itoa(e.VMID)
		if !seen[id] {
			continue
		}
		who := strings.TrimSpace(id + " " + e.Name)
		switch {
		case !req.Replace:
			taken = append(taken, who+" gibt es schon")
		case e.Status == "running":
			taken = append(taken, who+" läuft noch – zum Ersetzen zuerst herunterfahren")
		case e.Node != req.Node:
			taken = append(taken, who+" liegt auf Knoten "+e.Node)
		}
		for _, g := range guests {
			if g.ID == id && (g.Type == "ct") != (e.Type == "lxc") {
				taken = append(taken, who+" ist ein "+map[bool]string{true: "Container", false: "VM"}[e.Type == "lxc"]+", die Sicherung nicht")
			}
		}
	}
	if len(taken) > 0 {
		msg := strings.Join(taken, "; ") + "."
		if !req.Replace {
			msg += " Diese abwählen oder „Vorhandene ersetzen“ einschalten."
		}
		return "", map[string]string{"guests": msg}, nil
	}
	sort.SliceStable(guests, func(i, j int) bool {
		if guests[i].Stage != guests[j].Stage {
			return guests[i].Stage < guests[j].Stage
		}
		a, _ := strconv.Atoi(guests[i].ID)
		b, _ := strconv.Atoi(guests[j].ID)
		return a < b
	})
	req.Guests = guests
	drMu.Lock()
	if drCur != nil {
		drMu.Unlock()
		return "", nil, errors.New("Es läuft schon eine Notfall-Wiederherstellung.")
	}
	now := time.Now()
	run := &DRRun{DRRequest: req, ID: now.Format("20060102-150405"), By: by, ClusterName: cl.Name, ServerName: srv.Name, Begin: now.Unix(), Status: "running"}
	rctx, cancel := context.WithCancel(context.Background())
	drCur, drCancel = run, cancel
	cp := copyDR(run)
	drMu.Unlock()
	_ = c.St.Put(KindDRRun, cp.ID, cp)
	c.Event("warning", drSource, "Notfall-Wiederherstellung gestartet",
		fmt.Sprintf("%d Server aus %s / %s nach %s / %s (von %s).", len(guests), srv.Name, req.Store, cl.Name, req.Node, by))
	go c.runDR(rctx, run, pve, cl, srv)
	return run.ID, nil, nil
}

// runDR restores the guests one after the other, in the order of their stages.
func (c *Core) runDR(ctx context.Context, run *DRRun, pve *prox.PVE, cl PVECluster, srv PBSServer) {
	bg := context.WithoutCancel(ctx)
	defer func() {
		c.finishDR(run, cl)
		drMu.Lock()
		drCur, drCancel = nil, nil
		drMu.Unlock()
		c.pruneDRRuns()
		c.RequestRefresh()
	}()
	pbs := c.PBSClient(srv)
	// A USB disk is mounted for the recovery (and stays mounted: the servers may need it again).
	if mounted, removable := c.storeMounted(bg, pbs, run.Store); removable && !mounted {
		if err := c.mountStore(bg, pbs, run.Store); err != nil {
			c.drFailAll(run, "USB-Platte "+run.Store+" nicht eingehängt: "+err.Error())
			return
		}
	}
	snaps, err := pbs.AllSnapshots(bg, run.Store) // every namespace
	if err != nil {
		c.drFailAll(run, "Sicherungen von "+run.Store+" nicht lesbar: "+err.Error())
		return
	}
	snaps = c.DRCandidates(bg, run.Cluster, srv.ID, run.Store, snaps)
	newest := map[string]prox.Snapshot{}
	byTime := map[string]prox.Snapshot{}
	for _, s := range snaps {
		k := s.Type + "/" + s.ID
		byTime[k+"/"+strconv.FormatInt(s.Time, 10)] = s
		if s.Time > newest[k].Time {
			newest[k] = s
		}
	}
	bridges, _ := pve.Bridges(bg, run.Node)
	storages := map[string]storageResult{}
	for i := range run.Guests {
		if ctx.Err() != nil {
			c.drUpdate(run, func() {
				for j := i; j < len(run.Guests); j++ {
					run.Guests[j].Status, run.Guests[j].Info = "skipped", "Angehalten"
				}
			})
			return
		}
		set := func(fn func(g *DRGuest)) { c.drUpdate(run, func() { fn(&run.Guests[i]) }) }
		g := run.Guests[i]
		k := g.Type + "/" + g.ID
		snap, ok := newest[k]
		if g.Backup != 0 {
			snap, ok = byTime[k+"/"+strconv.FormatInt(g.Backup, 10)]
		}
		if !ok {
			set(func(g *DRGuest) { g.Status, g.Info = "error", "Keine passende Sicherung in "+run.Store })
			continue
		}
		set(func(g *DRGuest) { g.Backup = snap.Time })
		storage, err := c.storageForKey(bg, storages, pve, cl, srv, run.Store, snap.NS, snap.Fingerprint, run.Node)
		if err != nil {
			set(func(g *DRGuest) { g.Status, g.Info = "error", err.Error() })
			continue
		}
		c.drOne(bg, run, i, pve, storage, bridges, snap)
	}
}

// drOne brings one guest back: restore, mend the network, start, wait until it runs.
func (c *Core) drOne(ctx context.Context, run *DRRun, i int, pve *prox.PVE, storage string, bridges []string, snap prox.Snapshot) {
	set := func(fn func(g *DRGuest)) { c.drUpdate(run, func() { fn(&run.Guests[i]) }) }
	g := run.Guests[i]
	defer set(func(g *DRGuest) { g.Phase, g.Finished = "", time.Now().Unix() })
	set(func(g *DRGuest) { g.Status, g.Phase, g.Started = "restoring", "stellt wieder her", time.Now().Unix() })
	vmid, _ := strconv.Atoi(g.ID)
	typ := "qemu"
	if g.Type == "ct" {
		typ = "lxc"
	}
	// taken in the meantime?
	exists := false
	if list, err := pve.Guests(ctx); err == nil {
		for _, e := range list {
			if e.VMID != vmid {
				continue
			}
			if !run.Replace || e.Status == "running" || e.Node != run.Node {
				set(func(g *DRGuest) {
					g.Status, g.Info = "skipped", "Die ID ist inzwischen vergeben ("+strings.TrimSpace(e.Name+", "+e.Status)+")"
				})
				return
			}
			exists = true
		}
	}
	archive := fmt.Sprintf("%s:backup/%s/%s/%s", storage, snap.Type, snap.ID, time.Unix(snap.Time, 0).UTC().Format("2006-01-02T15:04:05Z"))
	live := run.Live && g.Type == "vm" && g.Start
	upid, err := pve.Restore(ctx, run.Node, typ, vmid, archive, run.Storage, prox.RestoreOptions{Force: exists, Live: live, KeepMAC: true})
	if err != nil {
		set(func(g *DRGuest) { g.Status, g.Info = "error", "Wiederherstellung nicht gestartet: "+err.Error() })
		return
	}
	set(func(g *DRGuest) { g.UPID = upid })
	if _, err := pve.WaitTaskCtx(ctx, upid); err != nil {
		if errors.Is(err, prox.ErrTaskUnknown) && ctx.Err() == nil {
			// Not failed: Proxmox VE could not be asked. The guest is not started blind.
			set(func(g *DRGuest) {
				g.Status, g.Info = "warning", "Ergebnis der Wiederherstellung unbekannt: "+err.Error()+" – in Proxmox VE nachsehen und den Server bei Bedarf von Hand starten"
			})
			return
		}
		set(func(g *DRGuest) { g.Status, g.Info = "error", "Wiederherstellung fehlgeschlagen: "+err.Error() })
		return
	}
	cfg, _ := pve.GuestConfig(ctx, run.Node, typ, vmid)
	notes := c.drBridges(ctx, run, pve, typ, vmid, cfg, bridges)
	note := func(s string) string {
		if len(notes) == 0 {
			return s
		}
		return s + " – " + strings.Join(notes, "; ")
	}
	if !g.Start {
		set(func(g *DRGuest) { g.Status, g.Info = "ok", note("Wiederhergestellt, nicht gestartet") })
		return
	}
	set(func(g *DRGuest) { g.Status, g.Phase = "starting", "startet" })
	if st, err := pve.GuestStatus(ctx, run.Node, typ, vmid); err != nil || st.Status != "running" {
		upid, err := pve.GuestAction(ctx, run.Node, typ, vmid, "start", nil)
		if err == nil {
			_, err = pve.WaitTask(ctx, upid, 5*time.Minute)
		}
		if err != nil {
			set(func(g *DRGuest) {
				g.Status, g.Info = "warning", note("Wiederhergestellt, Start fehlgeschlagen: "+err.Error())
			})
			return
		}
	}
	agent := typ == "qemu" && cfg != nil && agentEnabled(cfg)
	set(func(g *DRGuest) { g.Phase = "wartet, bis er läuft" })
	deadline := time.Now().Add(DRBootWait)
	for {
		st, err := pve.GuestStatus(ctx, run.Node, typ, vmid)
		running := err == nil && st.Status == "running"
		if running && (!agent || pve.AgentPing(ctx, run.Node, vmid) == nil) {
			info := "Läuft"
			if agent {
				info = "Läuft, Betriebssystem antwortet"
			}
			set(func(g *DRGuest) { g.Status, g.Info = "ok", note(info) })
			return
		}
		if time.Now().After(deadline) {
			if running {
				set(func(g *DRGuest) { g.Status, g.Info = "ok", note("Läuft (Gast-Agent antwortet noch nicht)") })
			} else {
				set(func(g *DRGuest) { g.Status, g.Info = "warning", note("Wiederhergestellt, läuft aber nicht") })
			}
			return
		}
		time.Sleep(drPoll)
	}
}

// drBridges puts network cards whose bridge the node lacks onto the bridge of the request
// (a new host often names its bridges differently); the notes say what changed.
func (c *Core) drBridges(ctx context.Context, run *DRRun, pve *prox.PVE, typ string, vmid int, cfg map[string]any, bridges []string) []string {
	if run.Bridge == "" || cfg == nil || len(bridges) == 0 {
		return nil
	}
	ok := map[string]bool{}
	for _, b := range bridges {
		ok[b] = true
	}
	var notes []string
	params := prox.Params{}
	keys := make([]string, 0, len(cfg))
	for k := range cfg {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, key := range keys {
		if n, isNet := strings.CutPrefix(key, "net"); !isNet || n == "" || strings.Trim(n, "0123456789") != "" {
			continue
		}
		parts := strings.Split(fmt.Sprint(cfg[key]), ",")
		for j, x := range parts {
			if b, found := strings.CutPrefix(x, "bridge="); found && !ok[b] {
				parts[j] = "bridge=" + run.Bridge
				params[key] = strings.Join(parts, ",")
				notes = append(notes, key+": "+b+" fehlt, an "+run.Bridge)
			}
		}
	}
	if len(params) > 0 {
		if err := pve.SetGuestConfig(ctx, run.Node, typ, vmid, params); err != nil {
			return []string{"Netzwerk nicht angepasst: " + err.Error()}
		}
	}
	return notes
}

func (c *Core) drFailAll(run *DRRun, msg string) {
	c.drUpdate(run, func() {
		for i := range run.Guests {
			run.Guests[i].Status, run.Guests[i].Info = "error", msg
		}
	})
}

func (c *Core) finishDR(run *DRRun, cl PVECluster) {
	okN, warnN, errN, skipN := 0, 0, 0, 0
	var rows []notify.Row
	c.drUpdate(run, func() {
		run.End = time.Now().Unix()
		for _, g := range run.Guests {
			switch g.Status {
			case "ok":
				okN++
			case "warning":
				warnN++
			case "error":
				errN++
			default:
				skipN++
			}
			st := g.Status
			if st != "ok" && st != "error" {
				st = "warning"
			}
			dur := ""
			if g.Started > 0 && g.Finished >= g.Started {
				dur = humanDuration(g.Finished - g.Started)
			}
			rows = append(rows, notify.Row{Kind: strings.ToUpper(g.Type), ID: g.ID, Name: g.Name, Status: st, Duration: dur, Info: g.Info})
		}
		switch {
		case run.Stopping:
			run.Status = "cancelled"
		case errN > 0:
			run.Status = "error"
		case warnN > 0 || skipN > 0:
			run.Status = "warning"
		default:
			run.Status = "ok"
		}
	})
	total := len(run.Guests)
	sev, title := "info", fmt.Sprintf("Notfall-Wiederherstellung fertig: %d von %d Servern zurück", okN, total)
	body := fmt.Sprintf("Aus %s / %s nach %s / %s, Dauer %s.", run.ServerName, run.Store, cl.Name, run.Node, humanDuration(run.End-run.Begin))
	d := &notify.Details{Status: "ok", Rows: rows, RowsTitle: "Server", Link: "/notfall"}
	switch {
	case run.Stopping:
		sev, d.Status, title = "warning", "warning", fmt.Sprintf("Notfall-Wiederherstellung angehalten: %d von %d Servern zurück", okN, total)
	case errN > 0:
		sev, d.Status = "critical", "error"
	case warnN > 0 || skipN > 0:
		sev, d.Status = "warning", "warning"
	}
	c.EventDetails(sev, drSource, title, body, d)
}

func (c *Core) pruneDRRuns() {
	runs, _ := store.List[DRRun](c.St, KindDRRun)
	if len(runs) <= drKeep {
		return
	}
	sort.Slice(runs, func(i, j int) bool { return runs[i].Begin > runs[j].Begin })
	for _, r := range runs[drKeep:] {
		_ = c.St.Delete(KindDRRun, r.ID)
	}
}

// RestoreEstimates estimates how long restoring guests of a Proxmox VE takes: vmid → bytes of
// their backup (used when no backup log knows their data). See rto.go.
func (c *Core) RestoreEstimates(cluster string, sizes map[int]int64) map[int]GuestRTO {
	cl, _ := c.Cluster(cluster)
	guests := make([]GuestCoverage, 0, len(sizes))
	for id, b := range sizes {
		guests = append(guests, GuestCoverage{Guest: prox.Guest{VMID: id, MaxDisk: b}, Cluster: cluster, ClusterName: cl.Name,
			Backups: []BackupRef{{}}})
	}
	plans, _ := c.RestoreTestPlans()
	c.rtoEstimates(guests, plans, c.RestoreTestRuns(), time.Now())
	out := map[int]GuestRTO{}
	for _, g := range guests {
		if g.RTO != nil {
			out[g.VMID] = *g.RTO
		}
	}
	return out
}

// DRCandidates narrows the backups of a datastore to those a recovery into cluster may restore
// from. A guest with backups in several namespaces is taken from those the cluster's storages
// write into, else from those no connected cluster writes into: VM 100 in another cluster's
// namespace is another guest. Backups only another cluster wrote stay when there is nothing else
// (a recovery into a new cluster).
func (c *Core) DRCandidates(ctx context.Context, cluster, server, store string, snaps []prox.Snapshot) []prox.Snapshot {
	owners := newBackupOwners()
	clusters, _ := c.Clusters()
	for _, cl := range clusters {
		if sts, err := c.PVEClient(cl).Storages(ctx); err == nil {
			owners.add(cl.ID, c.storageNamespaces(sts), nil)
		}
	}
	rank := func(ns string) int {
		w := owners.writersOf(server, store, ns)
		switch {
		case slices.Contains(w, cluster):
			return 0
		case len(w) == 0:
			return 1
		}
		return 2
	}
	best := map[string]int{} // type/id → best rank of its namespaces
	for _, s := range snaps {
		k := s.Type + "/" + s.ID
		if r, ok := best[k]; !ok || rank(s.NS) < r {
			best[k] = rank(s.NS)
		}
	}
	out := make([]prox.Snapshot, 0, len(snaps))
	for _, s := range snaps {
		if rank(s.NS) == best[s.Type+"/"+s.ID] {
			out = append(out, s)
		}
	}
	return out
}

// endInterruptedDR closes the recoveries that were running when the appliance stopped: nothing
// carries them on after a restart.
func (c *Core) endInterruptedDR() {
	runs, _ := store.List[DRRun](c.St, KindDRRun)
	now := time.Now().Unix()
	for _, r := range runs {
		drMu.Lock()
		cur := drCur != nil && drCur.ID == r.ID
		drMu.Unlock()
		if r.Status != "running" || cur {
			continue
		}
		done := 0
		for i := range r.Guests {
			g := &r.Guests[i]
			switch g.Status {
			case "waiting":
				g.Status, g.Info = "skipped", "Nicht mehr ausgeführt – Appliance neu gestartet"
			case "restoring", "starting":
				g.Status, g.Phase, g.Info = "error", "", "Unterbrochen – Appliance neu gestartet, Stand in Proxmox VE prüfen"
			case "ok", "warning":
				done++
			}
		}
		r.Status, r.Stopping, r.End = "error", false, now
		_ = c.St.Put(KindDRRun, r.ID, r)
		c.Event("critical", drSource, "Notfall-Wiederherstellung unterbrochen",
			fmt.Sprintf("Die Wiederherstellung aus %s / %s nach %s / %s lief noch, als die Appliance neu startete. %d von %d Servern sind zurück. Bitte die übrigen neu starten.",
				r.ServerName, r.Store, r.ClusterName, r.Node, done, len(r.Guests)))
	}
}
