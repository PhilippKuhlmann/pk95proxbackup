package core

import (
	"cmp"
	"context"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/prox"
)

// Job runs for the overview: every backup job of Proxmox VE, every copy job and every set of
// rotation disks gets a card with its last runs. The appliance records each finished run
// (backup tasks of one job on all nodes count as one run) and keeps the last 30.

const (
	jobRunsKeep  = 30
	jobRunsEvery = 2 * time.Minute
	jobRunsBack  = 40 * 24 * time.Hour // first look: read this far back
)

// JobRun is one run of a job.
type JobRun struct {
	Start  int64  `json:"start"`
	End    int64  `json:"end"`
	Status string `json:"status"` // ok, warning, error
	OK     int    `json:"ok,omitempty"`
	Failed int    `json:"failed,omitempty"`
	Bytes  int64  `json:"bytes,omitempty"`
	Label  string `json:"label,omitempty"` // rotation disk
}

type jobRunsState struct {
	Runs map[string][]JobRun `json:"runs"`
	Seen map[string]int64    `json:"seen"` // task → its start (to forget old ones)
	Read map[string]int64    `json:"read"` // server → last full look
}

type jobRunsRuntime struct {
	mu    sync.Mutex
	at    time.Time
	cards []JobCard
	built time.Time
}

func (c *Core) jobRunsState() jobRunsState {
	var s jobRunsState
	_ = c.St.GetSetting("jobruns", &s)
	if s.Runs == nil {
		s.Runs = map[string][]JobRun{}
	}
	if s.Seen == nil {
		s.Seen = map[string]int64{}
	}
	if s.Read == nil {
		s.Read = map[string]int64{}
	}
	return s
}

func addRun(s *jobRunsState, key string, r JobRun) {
	runs := append(s.Runs[key], r)
	sort.Slice(runs, func(i, j int) bool { return runs[i].Start < runs[j].Start })
	if len(runs) > jobRunsKeep {
		runs = runs[len(runs)-jobRunsKeep:]
	}
	s.Runs[key] = runs
}

// recordJobRuns adds the finished runs since the last look (every two minutes at most).
func (c *Core) recordJobRuns(ctx context.Context, ov *Overview, now time.Time) {
	c.jobRuns.mu.Lock()
	// A backup that ended since the last look is read at once (a direct USB disk waits for it).
	ended := false
	for _, t := range ov.Tasks {
		if t.Type == "vzdump" && t.EndTime >= c.jobRuns.at.Unix() && !c.jobRuns.at.IsZero() {
			ended = true
		}
	}
	if now.Sub(c.jobRuns.at) < jobRunsEvery && !ended {
		c.jobRuns.mu.Unlock()
		return
	}
	c.jobRuns.at = now
	c.jobRuns.mu.Unlock()
	s := c.jobRunsState()
	c.recordBackupRuns(ctx, ov, &s)
	c.recordSyncRuns(ctx, &s, now)
	for upid, t := range s.Seen {
		if now.Unix()-t > int64((jobRunsBack + 7*24*time.Hour).Seconds()) {
			delete(s.Seen, upid)
		}
	}
	_ = c.St.SetSetting("jobruns", s)
	c.jobRuns.mu.Lock()
	c.jobRuns.built = time.Time{} // cards are built anew
	c.jobRuns.mu.Unlock()
}

// recordBackupRuns reads the logs of finished backup tasks of Proxmox VE and assigns them to
// their job: by --job-id, else by storage and guest selection. Tasks of one job on all nodes
// within the backup window are one run; two jobs that start together are two runs.
func (c *Core) recordBackupRuns(ctx context.Context, ov *Overview, s *jobRunsState) {
	var done, running []TaskInfo
	for _, t := range ov.Tasks {
		if t.Type != "vzdump" || !strings.HasPrefix(t.Source, "pve:") {
			continue
		}
		if t.EndTime == 0 {
			running = append(running, t)
		} else if s.Seen[t.UPID] == 0 {
			done = append(done, t)
		}
	}
	sort.Slice(done, func(i, j int) bool { return done[i].StartTime < done[j].StartTime })
	// Tasks near one that still runs wait: they may be part of its run.
	near := func(t TaskInfo) bool {
		for _, r := range running {
			if r.Source == t.Source && r.StartTime >= t.StartTime-int64(backupWindow.Seconds()) && r.StartTime <= t.StartTime+int64(backupWindow.Seconds()) {
				return true
			}
		}
		return false
	}
	type readTask struct {
		t      TaskInfo
		lines  []prox.TaskLine
		vj     prox.VzdumpJob
		vok    bool
		jobID  string
		failed bool // log not readable: try again later
	}
	jobs := map[string][]prox.BackupJob{}
	pves := map[string]*prox.PVE{}
	var tasks []*readTask
	for _, t := range done {
		if near(t) {
			continue
		}
		clusterID := strings.TrimPrefix(t.Source, "pve:")
		pve, ok := pves[clusterID]
		if !ok {
			pve, _, _ = c.PVE(clusterID)
			pves[clusterID] = pve
			if pve != nil {
				jobs[clusterID], _ = pve.BackupJobs(ctx)
			}
		}
		if pve == nil {
			continue
		}
		rt := &readTask{t: t}
		lines, err := pve.TaskLog(ctx, t.UPID)
		if err != nil {
			rt.failed = true
		} else {
			rt.lines = lines
			rt.vj, rt.vok = prox.ParseVzdumpJob(lines)
			rt.jobID = c.startedJob(t.UPID) // "run now" from the appliance
			if rt.vok && rt.jobID == "" {
				rt.jobID = matchBackupJob(jobs[clusterID], rt.vj)
			}
		}
		tasks = append(tasks, rt)
	}
	// One run: the same cluster and job within the window; a task whose job is not known goes
	// with the run onto the same storage.
	sameRun := func(a, b *readTask) bool {
		if a.t.Source != b.t.Source {
			return false
		}
		if a.jobID != "" && b.jobID != "" {
			return a.jobID == b.jobID
		}
		return a.vj.Storage == b.vj.Storage
	}
	type group struct{ tasks []*readTask }
	var groups []*group
	for _, rt := range tasks {
		var g *group
		for _, x := range groups {
			if sameRun(x.tasks[0], rt) && time.Duration(rt.t.StartTime-x.tasks[0].t.StartTime)*time.Second <= backupWindow {
				g = x
			}
		}
		if g == nil {
			g = &group{}
			groups = append(groups, g)
		}
		g.tasks = append(g.tasks, rt)
	}
	for _, g := range groups {
		if slices.ContainsFunc(g.tasks, func(rt *readTask) bool { return rt.failed }) {
			continue // try again later
		}
		clusterID := strings.TrimPrefix(g.tasks[0].t.Source, "pve:")
		run := JobRun{Start: g.tasks[0].t.StartTime}
		direct := map[string]*directRun{} // storage → what went there
		jobID := ""
		for _, rt := range g.tasks {
			jobID = cmp.Or(jobID, rt.jobID)
		}
		failedTask := false
		for _, rt := range g.tasks {
			t := rt.t
			if t.EndTime > run.End {
				run.End = t.EndTime
			}
			if !prox.TaskOK(t.Status) {
				failedTask = true
			}
			parsed := prox.ParseVzdump(rt.lines).Guests
			if rt.vok && rt.vj.Storage != "" {
				if direct[rt.vj.Storage] == nil {
					direct[rt.vj.Storage] = &directRun{}
				}
				direct[rt.vj.Storage].add(t, parsed, rt.lines)
			}
			if cl, err := c.Cluster(clusterID); err == nil {
				c.recordSpeeds(cl, t.EndTime, parsed)
			}
			c.recordSizes(clusterID, t.EndTime, parsed)
			for _, gb := range parsed {
				if gb.OK {
					run.OK++
					run.Bytes += prox.ParseSize(gb.Transferred)
				} else {
					run.Failed++
				}
			}
		}
		for _, rt := range g.tasks {
			s.Seen[rt.t.UPID] = rt.t.StartTime
		}
		c.noteDirectRuns(ctx, clusterID, direct)
		for st := range direct {
			if l := c.directLabel(clusterID, st); l != "" {
				run.Label = l
			}
		}
		if jobID == "" {
			continue // a backup started by hand, no job
		}
		switch {
		case run.OK+run.Failed == 0 || run.OK == 0:
			run.Status = "error"
		case run.Failed == 0 && !failedTask:
			run.Status = "ok"
		default:
			run.Status = "warning"
		}
		addRun(s, "pve:"+clusterID+":"+jobID, run)
	}
}

func sameSet(a, b []string) bool {
	x, y := slices.Clone(a), slices.Clone(b)
	x, y = slices.DeleteFunc(x, func(s string) bool { return s == "" }), slices.DeleteFunc(y, func(s string) bool { return s == "" })
	slices.Sort(x)
	slices.Sort(y)
	return slices.Equal(x, y)
}

// matchBackupJob finds the job of a backup task from its command line.
func matchBackupJob(jobs []prox.BackupJob, vj prox.VzdumpJob) string {
	if vj.JobID != "" {
		for _, j := range jobs {
			if j.ID == vj.JobID {
				return j.ID
			}
		}
	}
	var exact, sameStore []string
	for _, j := range jobs {
		if j.Storage != vj.Storage {
			continue
		}
		sameStore = append(sameStore, j.ID)
		if vj.All && j.All == 1 && sameSet(strings.Split(j.Exclude, ","), vj.Exclude) ||
			!vj.All && j.All == 0 && sameSet(strings.Split(j.VMID, ","), vj.IDs) {
			exact = append(exact, j.ID)
		}
	}
	if len(exact) == 1 {
		return exact[0]
	}
	// "Run now" of a job sends its guests as a list: one job on this storage is enough.
	if len(exact) == 0 && len(sameStore) == 1 && len(vj.IDs) > 1 {
		return sameStore[0]
	}
	return ""
}

// recordSyncRuns reads the finished copy jobs of every Backup Server (rotation disks count
// for their set).
func (c *Core) recordSyncRuns(ctx context.Context, s *jobRunsState, now time.Time) {
	servers, _ := c.Servers()
	rots, _ := c.Rotations()
	disk := map[string]struct{ rot, label string }{}
	for _, r := range rots {
		for _, d := range r.Disks {
			disk[r.SyncJobID(d)] = struct{ rot, label string }{r.ID, d.Label}
		}
	}
	for _, srv := range servers {
		pbs := c.PBSClient(srv)
		jobs, err := pbs.Jobs(ctx, "sync")
		if err != nil {
			continue
		}
		ids := map[string]bool{}
		for _, j := range jobs {
			ids[j.ID] = true
		}
		since := now.Add(-3 * 24 * time.Hour).Unix()
		if s.Read[srv.ID] == 0 {
			since = now.Add(-jobRunsBack).Unix()
		}
		tasks, err := pbs.TasksOfType(ctx, "syncjob", since)
		if err != nil {
			continue
		}
		s.Read[srv.ID] = now.Unix()
		for _, t := range tasks {
			if t.EndTime == 0 || s.Seen[t.UPID] != 0 {
				continue
			}
			s.Seen[t.UPID] = t.StartTime
			job := ""
			// worker id: <remote>:<remote-store>:<store>:<ns>:<job id> (systemd-escaped)
			for _, part := range strings.Split(unescapeWorkerID(t.WorkerID), ":") {
				if ids[part] {
					job = part
				}
			}
			if job == "" {
				continue
			}
			run := JobRun{Start: t.StartTime, End: t.EndTime, Status: "error"}
			switch {
			case t.Status == "OK":
				run.Status = "ok"
			case strings.HasPrefix(t.Status, "WARNINGS"):
				run.Status = "warning"
			}
			if d, ok := disk[job]; ok {
				run.Label = d.label
				addRun(s, "usb:"+d.rot, run)
				continue
			}
			addRun(s, "sync:"+srv.ID+":"+job, run)
		}
	}
}

// JobCard is one job on the overview.
type JobCard struct {
	Key       string   `json:"key"`
	Kind      string   `json:"kind"` // pve, sync, usb
	Title     string   `json:"title"`
	Sub       string   `json:"sub"`
	Status    string   `json:"status"` // ok, warning, error, running, none, off
	What      string   `json:"what"`
	Target    string   `json:"target"`
	Schedule  string   `json:"schedule"`
	Retention string   `json:"retention,omitempty"`
	NextRun   int64    `json:"next_run,omitempty"`
	LastOK    int64    `json:"last_ok,omitempty"`
	Runs      []JobRun `json:"runs"`
	Link      string   `json:"link"`
}

// JobCards lists the jobs with their last runs (built at most once a minute).
func (c *Core) JobCards(ctx context.Context) []JobCard {
	c.jobRuns.mu.Lock()
	if time.Since(c.jobRuns.built) < time.Minute && c.jobRuns.cards != nil {
		out := c.jobRuns.cards
		c.jobRuns.mu.Unlock()
		return out
	}
	c.jobRuns.mu.Unlock()
	out := c.buildJobCards(ctx)
	c.jobRuns.mu.Lock()
	c.jobRuns.cards, c.jobRuns.built = out, time.Now()
	c.jobRuns.mu.Unlock()
	return out
}

func (c *Core) buildJobCards(ctx context.Context) []JobCard {
	s := c.jobRunsState()
	out := []JobCard{}
	finish := func(card JobCard, running bool, enabled bool) JobCard {
		card.Runs = s.Runs[card.Key]
		if card.Runs == nil {
			card.Runs = []JobRun{}
		}
		card.Status = "none"
		if n := len(card.Runs); n > 0 {
			card.Status = card.Runs[n-1].Status
		}
		for _, r := range card.Runs {
			if r.Status != "error" && r.End > card.LastOK {
				card.LastOK = r.End
			}
		}
		if running {
			card.Status = "running"
		}
		if !enabled {
			card.Status = "off"
		}
		return card
	}
	clusters, _ := c.Clusters()
	names := c.guestNames(ctx)
	for _, cl := range clusters {
		pve := c.PVEClient(cl)
		jobs, err := pve.BackupJobs(ctx)
		if err != nil {
			continue
		}
		storages, _ := pve.Storages(ctx)
		target := map[string]string{}
		for _, st := range storages {
			if st.Type != "pbs" {
				continue
			}
			if srv, ok := c.MatchServer(st); ok {
				target[st.Storage] = srv.Name + " / " + st.Datastore
			}
		}
		for _, j := range jobs {
			card := JobCard{Key: "pve:" + cl.ID + ":" + j.ID, Kind: "pve", Title: cmp.Or(j.Comment, j.ID), Sub: "Proxmox VE · " + cl.Name,
				Schedule: j.Schedule, NextRun: j.NextRun, Retention: strings.ReplaceAll(string(j.PruneBackups), ",", ", "), Link: "/jobs"}
			switch {
			case j.All == 1 && j.Exclude != "":
				ids := strings.FieldsFunc(j.Exclude, func(r rune) bool { return r == ',' || r == ' ' || r == ';' })
				card.What = "Alle VMs und Container außer " + strings.Join(ids, ", ")
			case j.All == 1:
				card.What = "Alle VMs und Container"
			default:
				var list []string
				for _, id := range strings.Split(j.VMID, ",") {
					n := names["vm/"+id] + names["ct/"+id]
					list = append(list, strings.TrimSpace(id+" "+n))
				}
				card.What = strings.Join(list, ", ")
			}
			if j.Node != "" {
				card.What += " (nur " + j.Node + ")"
			}
			card.Target = j.Storage
			if t := target[j.Storage]; t != "" {
				card.Target = t
			}
			if card.Retention == "" {
				card.Retention = "vom Datastore"
			}
			out = append(out, finish(card, false, j.IsEnabled()))
		}
	}
	servers, _ := c.Servers()
	srvName := map[string]string{}
	for _, srv := range servers {
		srvName[srv.ID] = srv.Name
	}
	for _, srv := range servers {
		jobs, err := c.PBSClient(srv).Jobs(ctx, "sync")
		if err != nil {
			continue
		}
		for _, j := range jobs {
			if strings.HasPrefix(j.ID, "pk95r-") || strings.HasPrefix(j.ID, "pk95a-") {
				continue // rotation and archive disks have their own card
			}
			from := j.RemoteStore
			if j.Remote != "" {
				from = j.Remote + " / " + j.RemoteStore
			}
			card := JobCard{Key: "sync:" + srv.ID + ":" + j.ID, Kind: "sync", Title: cmp.Or(j.Comment, j.ID), Sub: "Kopierjob · " + srv.Name,
				What: from, Target: srv.Name + " / " + j.Store, Schedule: cmp.Or(j.Schedule, "von Hand"), NextRun: j.NextRun, Link: "/kopierjobs?server=" + srv.ID}
			if j.TransferLast > 0 {
				card.Retention = "nur die neuesten " + strconv.Itoa(j.TransferLast) + " Stände"
			}
			out = append(out, finish(card, j.LastRunUPID != "" && j.LastRunEnd == 0, !j.Disable))
		}
	}
	rots, _ := c.Rotations()
	for _, r := range rots {
		if r.Direct() {
			continue // its backup job in Proxmox VE has a card
		}
		var labels []string
		for _, d := range r.Disks {
			labels = append(labels, d.Label)
		}
		sched := "beim Anstecken"
		if r.Time != "" {
			sched = "täglich " + r.Time
			if r.RunOnMount {
				sched += " und beim Anstecken"
			}
		}
		card := JobCard{Key: "usb:" + r.ID, Kind: "usb", Title: r.Name, Sub: "Wechselplatten · " + srvName[r.ServerID],
			What: srvName[r.SourceServer] + " / " + r.SourceStore, Target: strings.Join(labels, ", "), Schedule: sched, Link: "/wechselplatten"}
		if r.TransferLast > 0 {
			card.Retention = "nur die neuesten " + strconv.Itoa(r.TransferLast) + " Stände"
		}
		out = append(out, finish(card, false, true))
	}
	return out
}
