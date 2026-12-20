package core

import (
	"context"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/prox"
)

// The task page: the tasks of all servers over a longer time than the overview knows, sorted into
// kinds, filtered and in pages. Work done guest by guest (one task each) becomes one line.

// TaskKinds are the kinds in the order of the page.
var TaskKinds = []string{"backup", "copy", "verify", "cleanup", "restore", "other"}

// taskKind sorts a task type of PBS or Proxmox VE into a kind.
func taskKind(typ string) string {
	switch typ {
	case "vzdump", "backup":
		return "backup"
	case "syncjob", "sync":
		return "copy"
	case "verify", "verificationjob", "verify_snapshot", "verify_group":
		return "verify"
	case "garbage_collection", "prune", "prunejob":
		return "cleanup"
	case "qmrestore", "vzrestore":
		return "restore"
	}
	return "other"
}

// taskPerGuest: these run once per guest or snapshot, dozens in a row.
var taskPerGuest = map[string]bool{"backup": true, "vzdump": true, "reader": true, "verify": true, "verify_snapshot": true, "verify_group": true}

const (
	taskPageSize = 25
	taskGroupGap = 30 * 60 // seconds between two tasks of one line at most
	taskListMax  = 5000    // per server
	taskListKeep = 20 * time.Second
)

// TaskRow is a task as the page shows it.
type TaskRow struct {
	TaskInfo
	Result string `json:"result"`          // ok, warning, error, running
	Guest  string `json:"guest,omitempty"` // "100 dc01"
	Target string `json:"target,omitempty"`
}

// TaskLine is a line of the page: one task, or several of the same type in a row.
type TaskLine struct {
	Type   string    `json:"type"`
	Server string    `json:"server"`
	Start  int64     `json:"start"`
	End    int64     `json:"end"` // 0 while it runs
	Count  int       `json:"count"`
	Errors int       `json:"errors"`
	Warns  int       `json:"warns"`
	Tasks  []TaskRow `json:"tasks"`
}

// TaskKindState tells how a kind is doing: its newest task and what failed in the chosen time.
type TaskKindState struct {
	Kind    string   `json:"kind"`
	Count   int      `json:"count"`
	Errors  int      `json:"errors"`
	Running int      `json:"running"`
	Last    *TaskRow `json:"last,omitempty"`
}

// TaskQuery selects what the page shows.
type TaskQuery struct {
	Kind   string // "" = all
	State  string // "", error, running
	Source string // "pbs:<id>" / "pve:<id>", "" = all
	Search string
	Days   int
	Page   int // from 1
	Fresh  bool
}

// TaskPage is a page of the list.
type TaskPage struct {
	Kinds   []TaskKindState     `json:"kinds"`
	Lines   []TaskLine          `json:"lines"`
	Total   int                 `json:"total"` // tasks that match
	Page    int                 `json:"page"`
	Pages   int                 `json:"pages"`
	Sources []map[string]string `json:"sources"`
	Errors  []string            `json:"errors"` // servers that did not answer
}

type taskCache struct {
	mu      sync.Mutex
	days    int
	at      time.Time
	tasks   []TaskRow
	sources []map[string]string
	errors  []string
}

// TaskList answers the task page.
func (c *Core) TaskList(ctx context.Context, q TaskQuery, now time.Time) TaskPage {
	all, sources, errs := c.recentTasks(ctx, q.Days, q.Fresh, now)
	p := pageTasks(all, q)
	p.Sources, p.Errors = sources, errs
	return p
}

// recentTasks reads the tasks of all servers since days ago (kept for some seconds: filtering and
// turning pages ask again and again).
func (c *Core) recentTasks(ctx context.Context, days int, fresh bool, now time.Time) ([]TaskRow, []map[string]string, []string) {
	tc := &c.taskList
	tc.mu.Lock()
	defer tc.mu.Unlock()
	if !fresh && tc.days == days && !tc.at.IsZero() && now.Sub(tc.at) < taskListKeep {
		return tc.tasks, tc.sources, tc.errors
	}
	// one visitor leaving must not leave half a list for the others
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 25*time.Second)
	defer cancel()
	since := now.AddDate(0, 0, -days).Unix()
	servers, _ := c.Servers()
	clusters, _ := c.Clusters()
	sources, errs := []map[string]string{}, []string{}
	parts := make([][]TaskInfo, len(servers)+len(clusters))
	fails := make([]string, len(parts))
	var names map[string]string
	var wg sync.WaitGroup
	for i, s := range servers {
		sources = append(sources, map[string]string{"id": "pbs:" + s.ID, "name": s.Name})
		wg.Add(1)
		go func() {
			defer wg.Done()
			ts, err := c.PBSClient(s).TasksSince(ctx, since, taskListMax)
			if err != nil {
				fails[i] = s.Name + ": " + err.Error()
				return
			}
			for _, t := range ts {
				parts[i] = append(parts[i], TaskInfo{Source: "pbs:" + s.ID, Server: s.Name, UPID: t.UPID, Node: t.Node, Type: t.Type, ID: t.WorkerID,
					User: t.User, StartTime: t.StartTime, EndTime: t.EndTime, Status: t.Status})
			}
		}()
	}
	for i, cl := range clusters {
		i += len(servers)
		sources = append(sources, map[string]string{"id": "pve:" + cl.ID, "name": cl.Name})
		wg.Add(1)
		go func() {
			defer wg.Done()
			ts, err := pveTasksSince(ctx, c.PVEClient(cl), since)
			if err != nil {
				fails[i] = cl.Name + ": " + err.Error()
				return
			}
			for _, t := range ts {
				parts[i] = append(parts[i], TaskInfo{Source: "pve:" + cl.ID, Server: cl.Name, UPID: t.UPID, Node: t.Node, Type: t.Type, ID: t.ID,
					User: t.User, StartTime: t.StartTime, EndTime: t.EndTime, Status: t.Status})
			}
		}()
	}
	wg.Add(1)
	go func() { defer wg.Done(); names = c.guestNames(ctx) }()
	wg.Wait()
	infos := slices.Concat(parts...)
	for _, f := range fails {
		if f != "" {
			errs = append(errs, f)
		}
	}
	c.annotateTasks(infos)
	sort.SliceStable(infos, func(i, j int) bool { return infos[i].StartTime > infos[j].StartTime })
	targets := c.copyTargets()
	rows := make([]TaskRow, 0, len(infos))
	for _, t := range infos {
		r := TaskRow{TaskInfo: t, Result: taskResult(t)}
		r.Guest, r.Target = taskSubject(t, names, targets)
		rows = append(rows, r)
	}
	tc.days, tc.at, tc.tasks, tc.sources, tc.errors = days, now, rows, sources, errs
	return rows, sources, errs
}

// pveTasksSince reads backups and restores: the cluster's list holds what runs and only the last
// tasks of each node, the nodes themselves know the older ones.
func pveTasksSince(ctx context.Context, pve *prox.PVE, since int64) ([]prox.PVETask, error) {
	list, err := pve.Tasks(ctx)
	if err != nil {
		return nil, err
	}
	nodes, _ := pve.Nodes(ctx)
	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, n := range nodes {
		if n.Status != "online" {
			continue
		}
		for _, typ := range []string{"vzdump", "qmrestore", "vzrestore"} {
			wg.Add(1)
			go func() {
				defer wg.Done()
				ts, err := pve.NodeTasks(ctx, n.Node, typ, since, taskListMax)
				if err != nil {
					return // the cluster's list is enough for the last runs
				}
				mu.Lock()
				list = append(list, ts...)
				mu.Unlock()
			}()
		}
	}
	wg.Wait()
	seen := map[string]int{}
	out := []prox.PVETask{}
	for _, t := range list {
		if k := taskKind(t.Type); (k != "backup" && k != "restore") || (t.StartTime < since && t.EndTime != 0) {
			continue
		}
		if i, ok := seen[t.UPID]; ok {
			if out[i].EndTime == 0 {
				out[i] = t // ended between the two lists
			}
			continue
		}
		seen[t.UPID] = len(out)
		out = append(out, t)
	}
	return out, nil
}

// taskResult words the state of a task like the pills of the page.
func taskResult(t TaskInfo) string {
	switch {
	case t.EndTime == 0:
		return "running"
	case t.Status == "OK" || t.Harmless:
		return "ok"
	case strings.HasPrefix(t.Status, "WARNINGS"):
		return "warning"
	}
	return "error"
}

// copyTargets maps the sync jobs of the rotation disks to their disk.
func (c *Core) copyTargets() map[string]string {
	out := map[string]string{}
	rots, _ := c.Rotations()
	for _, r := range rots {
		for _, d := range r.Disks {
			out[r.SyncJobID(d)] = "Wechselplatte " + d.Label
		}
	}
	return out
}

var taskGuestRe = regexp.MustCompile(`(?:^|[:/])(vm|ct)/(\d+)`)

// taskSubject reads the guest and the datastore or copy target from the id of a task.
func taskSubject(t TaskInfo, names, targets map[string]string) (guest, target string) {
	id := unescapeWorkerID(t.ID)
	if strings.HasPrefix(t.Source, "pve:") {
		if id == "" {
			return "", ""
		}
		name := names["vm/"+id]
		if name == "" {
			name = names["ct/"+id]
		}
		return strings.TrimSpace(id + " " + name), ""
	}
	if taskKind(t.Type) == "copy" {
		// "<remote>:<remote-store>:<store>:<ns>:<job id>"
		parts := strings.Split(id, ":")
		for _, p := range parts {
			if l, ok := targets[p]; ok {
				return "", l
			}
		}
		if len(parts) >= 3 {
			return "", parts[1] + " → " + parts[2]
		}
		return "", id
	}
	if m := taskGuestRe.FindStringSubmatch(id); m != nil {
		guest = strings.TrimSpace(m[2] + " " + names[m[1]+"/"+m[2]])
	}
	target, _, _ = strings.Cut(id, ":")
	return guest, target
}

// pageTasks filters the tasks (newest first), joins them to lines and cuts out the page.
func pageTasks(all []TaskRow, q TaskQuery) TaskPage {
	p := TaskPage{Lines: []TaskLine{}}
	// the kinds count what the other filters leave, so their numbers match the list
	kinds := map[string]*TaskKindState{}
	for _, k := range TaskKinds {
		p.Kinds = append(p.Kinds, TaskKindState{Kind: k})
	}
	for i := range p.Kinds {
		kinds[p.Kinds[i].Kind] = &p.Kinds[i]
	}
	search := strings.ToLower(strings.TrimSpace(q.Search))
	match := []TaskRow{}
	for i := range all {
		t := &all[i]
		if q.Source != "" && t.Source != q.Source {
			continue
		}
		if search != "" && !strings.Contains(strings.ToLower(strings.Join([]string{t.Guest, t.Target, t.ID, TaskLabel(t.Type), t.Server, t.Node, t.Status, t.Note}, " ")), search) {
			continue
		}
		k := kinds[taskKind(t.Type)]
		k.Count++
		switch t.Result {
		case "error":
			k.Errors++
		case "running":
			k.Running++
		}
		if k.Last == nil {
			k.Last = t
		}
		if (q.Kind != "" && k.Kind != q.Kind) || (q.State != "" && t.Result != q.State) {
			continue
		}
		match = append(match, *t)
	}
	p.Total = len(match)
	lines := joinTasks(match, q.State == "")
	p.Pages = max(1, (len(lines)+taskPageSize-1)/taskPageSize)
	p.Page = min(max(1, q.Page), p.Pages)
	p.Lines = lines[min(len(lines), (p.Page-1)*taskPageSize):min(len(lines), p.Page*taskPageSize)]
	return p
}

// joinTasks makes one line of the per-guest tasks of a run (same server, type and datastore, with
// short pauses). What still runs stays on its own.
func joinTasks(tasks []TaskRow, join bool) []TaskLine {
	lines := []TaskLine{}
	open := map[string]int{}
	for _, t := range tasks { // newest first
		key := ""
		if join && taskPerGuest[t.Type] && t.Result != "running" {
			key = t.Source + "|" + t.Type + "|" + t.Target
			if i, ok := open[key]; ok && lines[i].Start-max(t.EndTime, t.StartTime) <= taskGroupGap {
				l := &lines[i]
				l.Tasks = append(l.Tasks, t)
				l.Start = min(l.Start, t.StartTime)
				l.End = max(l.End, t.EndTime)
				l.count(t)
				continue
			}
		}
		l := TaskLine{Type: t.Type, Server: t.Server, Start: t.StartTime, End: t.EndTime, Tasks: []TaskRow{t}}
		l.count(t)
		if key != "" {
			open[key] = len(lines)
		}
		lines = append(lines, l)
	}
	return lines
}

func (l *TaskLine) count(t TaskRow) {
	l.Count++
	switch t.Result {
	case "error":
		l.Errors++
	case "warning":
		l.Warns++
	}
}
