package core

import (
	"context"
	"fmt"
	"log"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/shares"
)

// ServerState is the shown state of a Backup Server.
type ServerState struct {
	PBSServer
	Online     bool                  `json:"online"`
	Error      string                `json:"error,omitempty"`
	Version    string                `json:"version,omitempty"`
	CPU        float64               `json:"cpu"`
	MemTotal   int64                 `json:"mem_total"`
	MemUsed    int64                 `json:"mem_used"`
	Uptime     int64                 `json:"uptime"`
	Datastores []prox.DatastoreUsage `json:"datastores"`
	Shell      bool                  `json:"shell"`
}

// ClusterState is the shown state of a Proxmox VE connection.
type ClusterState struct {
	PVECluster
	Online      bool   `json:"online"`
	Error       string `json:"error,omitempty"`
	Via         string `json:"via,omitempty"`     // node used while the entered one does not answer
	ViaWhy      string `json:"via_why,omitempty"` // what the entered one did
	Version     string `json:"version,omitempty"`
	Nodes       int    `json:"nodes"`
	Guests      int    `json:"guests"`
	NotBackedUp int    `json:"not_backed_up"`       // in no backup job, without the marked ones
	NoBackup    int    `json:"no_backup,omitempty"` // marked as not backed up on purpose
	Jobs        int    `json:"jobs"`
	// Missing are privileges the API token lacks (it then sees no guests or jobs).
	Missing []string     `json:"missing,omitempty"`
	nb      []prox.Guest // in no backup job (see withNoBackup)
}

// ShareState is the shown state of a share.
type ShareState struct {
	shares.Share
	shares.State
	ServerName string `json:"server_name"`
}

// TaskInfo is a task of a PBS or PVE.
type TaskInfo struct {
	Source    string `json:"source"` // pbs:<id> / pve:<id>
	Server    string `json:"server"`
	UPID      string `json:"upid"`
	Node      string `json:"node"`
	Type      string `json:"type"`
	ID        string `json:"id"`
	User      string `json:"user"`
	StartTime int64  `json:"starttime"`
	EndTime   int64  `json:"endtime"`
	Status    string `json:"status"`
	// A failed verification the appliance read: harmless (only snapshots the retention
	// removed meanwhile) or what was damaged.
	Harmless bool   `json:"harmless,omitempty"`
	Note     string `json:"note,omitempty"`
}

// Overview is the dashboard snapshot built by the monitor.
type Overview struct {
	Built     int64           `json:"built"`
	Servers   []ServerState   `json:"servers"`
	Clusters  []ClusterState  `json:"clusters"`
	Shares    []ShareState    `json:"shares"`
	Rotations []RotationState `json:"rotations"`
	Tasks     []TaskInfo      `json:"tasks"`
}

// CachedOverview returns the last overview (building one if there is none).
func (c *Core) CachedOverview(ctx context.Context) Overview {
	c.ovMu.Lock()
	ov, at := c.ov, c.ovAt
	c.ovMu.Unlock()
	if at.IsZero() || time.Since(at) > 2*time.Minute {
		return c.BuildOverview(ctx)
	}
	return c.withNoBackup(ov)
}

// BuildOverview queries all servers.
func (c *Core) BuildOverview(ctx context.Context) Overview {
	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	ov := Overview{Built: time.Now().Unix(), Servers: []ServerState{}, Clusters: []ClusterState{}, Shares: []ShareState{}, Tasks: []TaskInfo{}}
	servers, _ := c.Servers()
	clusters, _ := c.Clusters()
	var wg sync.WaitGroup
	var mu sync.Mutex
	ov.Servers = make([]ServerState, len(servers))
	for i, s := range servers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			st, tasks := c.serverState(ctx, s)
			mu.Lock()
			ov.Servers[i] = st
			ov.Tasks = append(ov.Tasks, tasks...)
			mu.Unlock()
		}()
	}
	ov.Clusters = make([]ClusterState, len(clusters))
	for i, cl := range clusters {
		wg.Add(1)
		go func() {
			defer wg.Done()
			st, tasks := c.clusterState(ctx, cl)
			mu.Lock()
			ov.Clusters[i] = st
			ov.Tasks = append(ov.Tasks, tasks...)
			mu.Unlock()
		}()
	}
	wg.Add(1)
	go func() {
		defer wg.Done()
		ss := c.ShareStates(ctx)
		mu.Lock()
		ov.Shares = ss
		mu.Unlock()
	}()
	wg.Add(1)
	go func() {
		defer wg.Done()
		rs := c.RotationStates(ctx)
		mu.Lock()
		ov.Rotations = rs
		mu.Unlock()
	}()
	wg.Wait()
	c.annotateTasks(ov.Tasks)
	for i := range ov.Servers {
		ov.Servers[i].Secret = ""
	}
	for i := range ov.Clusters {
		ov.Clusters[i].Secret = ""
	}
	sort.Slice(ov.Tasks, func(i, j int) bool { return ov.Tasks[i].StartTime > ov.Tasks[j].StartTime })
	c.ovMu.Lock()
	c.ov, c.ovAt = ov, time.Now()
	c.ovMu.Unlock()
	return c.withNoBackup(ov)
}

func (c *Core) serverState(ctx context.Context, s PBSServer) (ServerState, []TaskInfo) {
	st := ServerState{PBSServer: s, Datastores: []prox.DatastoreUsage{}, Shell: s.Local || s.SSHEnabled}
	pbs := c.PBSClient(s)
	v, err := pbs.Version(ctx)
	if err != nil {
		st.Error = err.Error()
		return st, nil
	}
	st.Online = true
	st.Version = v.Version + "-" + v.Release
	if ns, err := pbs.NodeStatus(ctx); err == nil {
		st.CPU, st.MemTotal, st.MemUsed, st.Uptime = ns.CPU, ns.Memory.Total, ns.Memory.Used, ns.Uptime
	}
	if us, err := pbs.Usage(ctx); err == nil {
		st.Datastores = us
	}
	var tasks []TaskInfo
	if ts, err := pbs.Tasks(ctx, 60, false); err == nil {
		for _, t := range ts {
			tasks = append(tasks, TaskInfo{Source: "pbs:" + s.ID, Server: s.Name, UPID: t.UPID, Node: t.Node, Type: t.Type, ID: t.WorkerID,
				User: t.User, StartTime: t.StartTime, EndTime: t.EndTime, Status: t.Status})
		}
	}
	return st, tasks
}

func (c *Core) clusterState(ctx context.Context, cl PVECluster) (ClusterState, []TaskInfo) {
	st := ClusterState{PVECluster: cl}
	pve, v, err := c.reachPVE(ctx, cl)
	if err != nil {
		st.Error = err.Error()
		return st, nil
	}
	st.Online = true
	st.Version = v.Version
	if node, why, _ := c.PVERoute(cl.ID); node != "" {
		st.Via, st.ViaWhy = node, why
	} else if time.Since(time.Unix(cl.PeersAt, 0)) > pvePeersEvery {
		c.learnPVEPeers(ctx, pve, cl) // only over the entered node: its certificate is pinned
	}
	if perms, err := pve.Permissions(ctx); err == nil {
		st.Missing = prox.MissingPrivs(perms)
	}
	if n, err := pve.Nodes(ctx); err == nil {
		st.Nodes = len(n)
	}
	// Templates and the guests of a restore test count nowhere (as in the backup chain), also
	// not in the list "in no backup job" Proxmox VE gives, which holds them as well.
	skip := map[int]bool{}
	if g, err := pve.Guests(ctx); err == nil {
		isTest := c.testGuestFilter(cl)
		for _, x := range g {
			if x.Template != 0 || isTest(x) {
				skip[x.VMID] = true
				continue
			}
			st.Guests++
		}
	}
	if g, err := pve.NotBackedUp(ctx); err == nil {
		nb := []prox.Guest{}
		for _, x := range g {
			if !skip[x.VMID] {
				nb = append(nb, x)
			}
		}
		st.NotBackedUp, st.nb = len(nb), nb
	}
	if j, err := pve.BackupJobs(ctx); err == nil {
		st.Jobs = len(j)
	}
	var tasks []TaskInfo
	if ts, err := pve.Tasks(ctx); err == nil {
		for _, t := range ts {
			if t.Type != "vzdump" && t.Type != "qmrestore" && t.Type != "vzrestore" {
				continue
			}
			tasks = append(tasks, TaskInfo{Source: "pve:" + cl.ID, Server: cl.Name, UPID: t.UPID, Node: t.Node, Type: t.Type, ID: t.ID,
				User: t.User, StartTime: t.StartTime, EndTime: t.EndTime, Status: t.Status})
		}
	}
	return st, tasks
}

// ShareStates reads the mount state of all shares.
func (c *Core) ShareStates(ctx context.Context) []ShareState {
	list, _ := c.Shares()
	out := make([]ShareState, len(list))
	var wg sync.WaitGroup
	for i, s := range list {
		wg.Add(1)
		go func() {
			defer wg.Done()
			ss := ShareState{Share: s}
			ss.Password = ""
			srv, err := c.Server(s.ServerID)
			if err != nil {
				ss.State.Error = "Backup-Server gelöscht"
				out[i] = ss
				return
			}
			ss.ServerName = srv.Name
			r, err := c.Runner(srv)
			if err != nil {
				ss.State.Error = err.Error()
			} else {
				ss.State = shares.Status(ctx, r, &s)
			}
			out[i] = ss
		}()
	}
	wg.Wait()
	return out
}

// Run is the monitor loop: overview every minute (or on request), checks and schedules.
func (c *Core) Run(ctx context.Context) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	var prev *Overview
	localTry := time.Time{}
	if err := c.moveMonthlyRecipients(); err != nil {
		log.Printf("monthly report recipients: %v", err)
	}
	go c.afterStart(ctx)
	go c.narrowStorageReads(ctx)
	c.resumeUpgrades()
	c.resumeLocalPBS()
	c.endInterruptedDR()
	c.resumeRestoreTests(ctx)
	for {
		if time.Since(localTry) > 2*time.Minute {
			localTry = time.Now()
			if err := c.EnsureLocalServer(ctx); err != nil {
				log.Printf("local pbs: %v", err)
			}
		}
		c.checkMaintenance(ctx, time.Now())
		c.scheduleMaintPlans(ctx, time.Now())
		hold := c.InMaintenance() // no work of its own during a maintenance
		ov := c.BuildOverview(ctx)
		c.noteDirectBusy(&ov)
		c.check(ctx, prev, &ov, time.Now())
		c.followRestarts(&ov, time.Now())
		c.recordJobRuns(ctx, &ov, time.Now())
		c.RecordUsage(&ov)
		c.reportBackups(ctx, &ov)
		c.scanForeignDisks(ctx, time.Now())
		if !hold {
			c.scheduleRotations(ctx, ov.Rotations, time.Now())
			c.scheduleDirect(ctx, &ov, time.Now())
		}
		c.checkArchivesUnplugged(ctx, time.Now())
		if !hold {
			c.scheduleTestStorages(ctx)
			c.scheduleRestoreTests(time.Now())
		}
		c.scheduleDiskHealth(time.Now())
		c.scheduleServerHealth(time.Now())
		if !hold {
			c.scheduleAutoUpdates(time.Now())
		}
		c.scheduleAnomalies(time.Now())
		if !hold {
			c.scheduleSelfUpdate(time.Now())
		}
		c.scheduleMonthly(time.Now())
		c.enforcePVEMail(time.Now())
		c.scheduleUpdateCheck(time.Now())
		if !hold {
			c.scheduleSelfBackup(time.Now())
			c.scheduleHostBackups(time.Now())
			c.scheduleLinuxBackups(time.Now())
		}
		c.scheduleHandbook(time.Now())
		if !hold {
			c.scheduleSpace(ctx, time.Now())
			c.scheduleContentScan(time.Now())
		}
		c.scheduleAutoProtect(time.Now())
		c.scheduleDeletionWatch(time.Now())
		c.enforceCopyWindows(ctx, time.Now())
		prev = &ov
		_ = c.St.PruneSessions()
		_ = c.St.PruneEvents(180 * 24 * time.Hour)
		_ = c.St.PruneAudit(400 * 24 * time.Hour)
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		case <-c.refresh:
			// short pause so a burst of requests causes one rebuild
			select {
			case <-ctx.Done():
				return
			case <-time.After(2 * time.Second):
			}
		}
	}
}

// check compares two overviews and raises events for changes.
func (c *Core) check(ctx context.Context, prev, cur *Overview, now time.Time) {
	c.watchOutages(cur, c.plannedRestartIDs(), now)
	lastUse := c.rememberUsage(cur)
	if prev == nil {
		c.checkFailedTasks(ctx, cur)
		return
	}
	was := map[string]ServerState{}
	for _, s := range prev.Servers {
		was[s.ID] = s
	}
	for _, s := range cur.Servers {
		p, ok := was[s.ID]
		if !ok {
			continue
		}
		// Back after an outage: compared with what was known before it, not with nothing.
		before := p.Datastores
		if !p.Online {
			before = lastUse[s.ID]
		}
		pu := map[string]prox.DatastoreUsage{}
		for _, d := range before {
			pu[d.Store] = d
		}
		for _, d := range s.Datastores {
			if d.Total == 0 {
				continue
			}
			pct, ppct := pctOf(d), pctOf(pu[d.Store])
			if pct >= 90 && ppct < 90 {
				c.Event("critical", s.Name, "Datastore "+d.Store+" fast voll", fmt.Sprintf("%d %% belegt.", pct))
			} else if pct >= 80 && ppct < 80 {
				c.Event("warning", s.Name, "Datastore "+d.Store+" zu 80 % belegt", fmt.Sprintf("%d %% belegt.", pct))
			}
		}
	}
	away := map[string]bool{} // other servers that do not answer now
	for _, s := range cur.Servers {
		away[s.ID] = !s.Online && !s.Local
	}
	wasShare := map[string]ShareState{}
	for _, s := range prev.Shares {
		wasShare[s.ID] = s
	}
	for _, s := range cur.Shares {
		if away[s.ServerID] && !s.Mounted {
			continue // the server is away, not its share
		}
		p, ok := wasShare[s.ID]
		if w := was[s.ServerID]; w.ID != "" && !w.Online && !w.Local {
			p.Mounted = true // the server is back: only a share that is missing now counts
		}
		if ok && p.Mounted && !s.Mounted {
			c.Event("critical", "Freigaben", "Freigabe "+s.Name+" ist nicht mehr eingehängt", s.Source+" "+s.State.Error)
			if srv, err := c.Server(s.ServerID); err == nil {
				if r, err := c.Runner(srv); err == nil {
					sh := s.Share
					go func() { _ = shares.Mount(context.Background(), r, &sh, true) }()
				}
			}
		} else if ok && !p.Mounted && s.Mounted {
			c.Event("info", "Freigaben", "Freigabe "+s.Name+" wieder eingehängt", s.Source)
		}
	}
	c.checkFailedTasks(ctx, cur)
}

// rememberUsage keeps the last known usage of each Backup Server and returns what was known
// before this look.
func (c *Core) rememberUsage(cur *Overview) map[string][]prox.DatastoreUsage {
	old, next := c.lastUse, map[string][]prox.DatastoreUsage{}
	for _, s := range cur.Servers {
		if next[s.ID] = old[s.ID]; len(s.Datastores) > 0 {
			next[s.ID] = s.Datastores
		}
	}
	c.lastUse = next
	return old
}

func pctOf(d prox.DatastoreUsage) int {
	if d.Total == 0 {
		return 0
	}
	return int(d.Used * 100 / d.Total)
}

// failedSeen is what checkFailedTasks remembers: the failed tasks dealt with (UPID → end).
// V is 0 before the first look.
type failedSeen struct {
	V     int              `json:"v"`
	Tasks map[string]int64 `json:"tasks"`
}

const failedSeenKey = "seen-failed-v2"

// checkFailedTasks reports tasks that ended with an error, with an excerpt of their log.
// Backups of Proxmox VE are reported by reportBackups (with the list of guests).
func (c *Core) checkFailedTasks(ctx context.Context, cur *Overview) {
	// Remembered with the end time, for some days (seenKeep): a task that leaves the list
	// while its server cannot be reached is not reported again when the server is back.
	var st failedSeen
	_ = c.St.GetSetting(failedSeenKey, &st)
	if st.V == 0 {
		var old map[string]bool // before this version
		_ = c.St.GetSetting("seen-failed", &old)
		st = failedSeen{Tasks: map[string]int64{}}
		for upid := range old {
			if upid != "-" {
				st.Tasks[upid] = time.Now().Unix()
			}
		}
		st.V = 1
		if len(old) == 0 {
			st.V = -1 // first look: the past is only remembered
		}
	}
	if st.Tasks == nil {
		st.Tasks = map[string]int64{}
	}
	first := st.V < 0
	seen := map[string]bool{}
	for upid := range st.Tasks {
		seen[upid] = true
	}
	changed := first
	keep := map[string]bool{}
	read := c.VerifyResults()
	// Reader errors held back (readerOutcome) stay here, so they are decided even when the task
	// has left the list of recent tasks meanwhile.
	var pending map[string]TaskInfo
	_ = c.St.GetSetting("pending-readers", &pending)
	if pending == nil {
		pending = map[string]TaskInfo{}
	}
	pendingBefore := len(pending)
	tasks := slices.Clone(cur.Tasks)
	for upid, t := range pending {
		if !slices.ContainsFunc(cur.Tasks, func(x TaskInfo) bool { return x.UPID == upid }) {
			tasks = append(tasks, t)
		}
	}
	now := time.Now()
	for _, t := range tasks {
		if t.EndTime == 0 || t.Status == "" || prox.TaskOK(t.Status) {
			continue
		}
		keep[t.UPID] = true
		old := first || time.Since(time.Unix(t.EndTime, 0)) > 24*time.Hour
		// Failed verifications that are not reported (any more) are still read once, so the
		// task list can tell harmless ones from damage.
		if isVerifyTask(t.Type) && (seen[t.UPID] || old) {
			if _, done := read[t.UPID]; !done {
				r, ok := c.analyzeVerify(ctx, t)
				if !ok {
					r = VerifyResult{UPID: t.UPID, End: t.EndTime, State: "unknown"}
				}
				c.saveVerifyResult(r)
				read[t.UPID] = r
			}
		}
		if seen[t.UPID] {
			delete(pending, t.UPID)
			continue
		}
		// A reader error that may still fix itself: decided at a later check.
		if !old && t.Type == "reader" {
			if state, _ := readerOutcome(t, tasks, now); state == "wait" {
				delete(keep, t.UPID)
				pending[t.UPID] = t
				continue
			} else if state == "harmless" {
				delete(pending, t.UPID)
				changed = true
				continue
			}
		}
		delete(pending, t.UPID)
		changed = true
		if old || (t.Type == "vzdump" && strings.HasPrefix(t.Source, "pve:")) {
			continue
		}
		// A busy disk is let go by the appliance itself (unmountStore); it reports when that fails.
		if t.Type == "unmount-device" && strings.Contains(t.Status, "target is busy") {
			continue
		}
		// A failed verification: harmless (snapshots pruned meanwhile) or damaged backups.
		if isVerifyTask(t.Type) && c.handleFailedVerify(ctx, t) {
			continue
		}
		d := &notify.Details{Status: "error", Link: "/aufgaben", Facts: []notify.Fact{
			{Label: "Server", Value: t.Server},
			{Label: "Aufgabe", Value: TaskLabel(t.Type) + " " + t.ID},
			{Label: "Beginn", Value: time.Unix(t.StartTime, 0).Format("02.01.2006 15:04")},
			{Label: "Dauer", Value: humanDuration(t.EndTime - t.StartTime)},
			{Label: "Ergebnis", Value: t.Status},
		}}
		kind, id, _ := strings.Cut(t.Source, ":")
		var lines []prox.TaskLine
		var err error
		if kind == "pbs" {
			if pbs, _, e := c.PBS(id); e == nil {
				lines, err = pbs.TaskLog(ctx, t.UPID)
			}
		} else if pve, _, e := c.PVE(id); e == nil {
			lines, err = pve.TaskLog(ctx, t.UPID)
		}
		if err == nil && len(lines) > 0 {
			d.Log = taskLogExcerpt(lines)
		}
		c.EventDetails("critical", t.Server, TaskLabel(t.Type)+" fehlgeschlagen", strings.TrimSpace(t.ID+" "+t.Node)+": "+t.Status, d)
	}
	byUPID := map[string]int64{}
	for _, t := range tasks {
		byUPID[t.UPID] = t.EndTime
	}
	for upid := range keep {
		if _, ok := st.Tasks[upid]; !ok {
			st.Tasks[upid], changed = byUPID[upid], true
		}
	}
	for upid, end := range st.Tasks {
		if now.Unix()-end > int64(seenKeep/time.Second) {
			delete(st.Tasks, upid)
			changed = true
		}
	}
	if changed {
		st.V = 1
		_ = c.St.SetSetting(failedSeenKey, st)
	}
	if len(pending) != 0 || pendingBefore != 0 {
		_ = c.St.SetSetting("pending-readers", pending)
	}
}

// TaskLabel names a task type in German.
func TaskLabel(t string) string {
	m := map[string]string{
		"vzdump": "Sicherung", "backup": "Sicherung", "syncjob": "Kopierjob", "sync": "Kopierjob",
		"verify": "Prüfung", "verificationjob": "Prüfjob", "verify_snapshot": "Prüfung", "verify_group": "Prüfung",
		"garbage_collection": "Speicher freigeben", "prune": "Aufräumen", "prunejob": "Aufräumjob",
		"qmrestore": "Wiederherstellung VM", "vzrestore": "Wiederherstellung CT", "reader": "Lesezugriff",
		"mount-device": "Platte einhängen", "unmount-device": "Platte aushängen", "create-datastore": "Datastore anlegen",
		"delete-datastore": "Datastore löschen", "dircreate": "Platte vorbereiten", "wipedisk": "Platte löschen",
		"aptupdate": "Paketlisten laden", "srvreload": "Dienste neu laden",
	}
	if l, ok := m[t]; ok {
		return l
	}
	return t
}
