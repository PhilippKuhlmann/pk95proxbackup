package core

import (
	"context"
	"fmt"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/prox"
)

// Backup coverage: per guest the chain backup → copy on a second server → USB disk → restore
// test, each link with its age and a traffic light. USB disks can only be read while they are
// plugged in, so the appliance remembers the content of every datastore whenever it reads it.

// GroupSeen is a backup group of a datastore: newest backup and number of backups.
type GroupSeen struct {
	Last  int64  `json:"last"`
	Count int    `json:"count"`
	NS    string `json:"ns,omitempty"` // namespace of the newest backup
	// ByNS splits the group by namespace (clusters write into namespaces of their own).
	ByNS map[string]NSSeen `json:"by_ns,omitempty"`
}

// NSSeen is the part of a backup group in one namespace.
type NSSeen struct {
	Last  int64 `json:"last"`
	Count int   `json:"count"`
}

// namespaces returns the group per namespace (content read by versions before ByNS: all in
// the namespace of the newest backup).
func (g GroupSeen) namespaces() map[string]NSSeen {
	if len(g.ByNS) > 0 {
		return g.ByNS
	}
	return map[string]NSSeen{g.NS: {Last: g.Last, Count: g.Count}}
}

// StoreContent is what a datastore held when it was last read.
type StoreContent struct {
	At     int64                `json:"at"`
	Groups map[string]GroupSeen `json:"groups"` // "vm/100"
}

// SaveContent remembers the groups of a datastore. Groups of the same guest in several
// namespaces (prox.PBS.AllGroups) count together.
func (c *Core) SaveContent(srvID, store string, groups []prox.Group) {
	sc := StoreContent{At: time.Now().Unix(), Groups: map[string]GroupSeen{}}
	for _, g := range groups {
		k := g.Type + "/" + g.ID
		x := sc.Groups[k]
		ns := x.NS
		if x.Count == 0 || g.LastBackup > x.Last {
			ns = g.NS
		}
		by := x.ByNS
		if by == nil {
			by = map[string]NSSeen{}
		}
		n := by[g.NS]
		by[g.NS] = NSSeen{Last: max(n.Last, g.LastBackup), Count: n.Count + g.Count}
		sc.Groups[k] = GroupSeen{Last: max(x.Last, g.LastBackup), Count: x.Count + g.Count, NS: ns, ByNS: by}
	}
	_ = c.St.SetSetting("content:"+usageKey(srvID, store), sc)
}

// StoreContentCached returns what a datastore held when it was last read (At 0: never).
func (c *Core) StoreContentCached(srvID, store string) StoreContent {
	var sc StoreContent
	_ = c.St.GetSetting("content:"+usageKey(srvID, store), &sc)
	return sc
}

const contentScanEvery = 10 * time.Minute

var contentMu sync.Mutex

func (c *Core) scheduleContentScan(now time.Time) {
	var last int64
	_ = c.St.GetSetting("contentscan", &last)
	// The first round after a start always scans: the stored summary may come from an older
	// version that counted differently, and the overview would show it until the next scan.
	if c.contentScanned.Load() && now.Unix()-last < int64(contentScanEvery.Seconds()) {
		return
	}
	c.contentScanned.Store(true)
	_ = c.St.SetSetting("contentscan", now.Unix())
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
		defer cancel()
		c.RefreshCoverage(ctx)
	}()
}

// RefreshCoverage reads all datastores (remembering their content) and stores the summary.
func (c *Core) RefreshCoverage(ctx context.Context) CoverageSummary {
	guests, _ := c.Coverage(ctx)
	c.SaveCoverageSummary(guests)
	c.checkRTO(guests, time.Now())
	return c.CoverageSummaryInfo()
}

// BackupRef is where backups of a guest lie.
type BackupRef struct {
	Server     string `json:"server"`
	ServerName string `json:"server_name"`
	Store      string `json:"store"`
	NS         string `json:"ns,omitempty"` // namespace of the newest backup there
	Last       int64  `json:"last"`
	Count      int    `json:"count"`
	Kind       string `json:"kind"`           // fixed, cloud (S3), usb, archive
	Seen       int64  `json:"seen,omitempty"` // USB disk not plugged in: when its content was read
	Label      string `json:"label,omitempty"`
}

// Link is one link of the chain.
type Link struct {
	State string `json:"state"` // ok, warn, bad, none (not expected)
	Last  int64  `json:"last,omitempty"`
	Where string `json:"where,omitempty"`
	Note  string `json:"note,omitempty"`
}

// Chain is the backup chain of a guest.
type Chain struct {
	Backup Link   `json:"backup"`
	Copy   Link   `json:"copy"`
	USB    Link   `json:"usb"`
	Test   Link   `json:"test"`
	State  string `json:"state"` // worst link: ok, warn, bad
}

// GuestCoverage is a guest with its backups and its chain.
type GuestCoverage struct {
	prox.Guest
	Cluster     string      `json:"cluster"`
	ClusterName string      `json:"cluster_name"`
	InJob       bool        `json:"in_job"`
	NoBackup    *NoBackup   `json:"no_backup,omitempty"` // not in a job on purpose (see nobackup.go)
	Backups     []BackupRef `json:"backups"`             // readable now (for restoring)
	Seen        []BackupRef `json:"seen"`                // on USB disks that are not plugged in
	LastBackup  int64       `json:"last_backup"`
	Chain       Chain       `json:"chain"`
	Speed       *GuestSpeed `json:"speed,omitempty"` // backup speed (see speed.go)
	RTO         *GuestRTO   `json:"rto,omitempty"`   // recovery time (see rto.go)
	seen        guestSeen
}

// guestSeen is when the appliance first saw a guest and when its first backup is due: the next
// run of a backup job that covers it, plus time for that run to finish. A guest in a job without
// any backup is "new" until then, not a gap.
type guestSeen struct {
	Name string `json:"name"`
	Seen int64  `json:"seen"`
	Next int64  `json:"next,omitempty"` // start of that run (0: unknown)
	Due  int64  `json:"due"`
}

// firstRunGrace is how long the first run of a job may take before a new guest without backup
// counts as a gap.
const firstRunGrace = 6 * time.Hour

// firstBackupDue is when the first backup of a guest seen now is due: the earliest next run of an
// enabled job that names it (all guests, its ID or its pool); when no job does, the earliest of
// all enabled jobs; without any schedule two days.
func firstBackupDue(jobs []prox.BackupJob, g prox.Guest, now time.Time) guestSeen {
	id := strconv.Itoa(g.VMID)
	listed := func(list string) bool {
		for _, x := range strings.FieldsFunc(list, func(r rune) bool { return r == ',' || r == ' ' || r == ';' }) {
			if x == id {
				return true
			}
		}
		return false
	}
	var named, earliest int64
	for _, j := range jobs {
		if !j.IsEnabled() || j.NextRun <= now.Unix() {
			continue
		}
		if earliest == 0 || j.NextRun < earliest {
			earliest = j.NextRun
		}
		if (j.All != 0 && !listed(j.Exclude) && (j.Node == "" || j.Node == g.Node)) || listed(j.VMID) || j.Pool != "" && j.Pool == g.Pool {
			if named == 0 || j.NextRun < named {
				named = j.NextRun
			}
		}
	}
	s := guestSeen{Name: g.Name, Seen: now.Unix(), Next: named}
	if s.Next == 0 {
		s.Next = earliest
	}
	if s.Next == 0 {
		s.Due = now.Add(48 * time.Hour).Unix()
	} else {
		s.Due = time.Unix(s.Next, 0).Add(firstRunGrace).Unix()
	}
	return s
}

// noteFirstSeen gives every guest its first sighting (stored, so it survives restarts) and
// forgets guests that are gone from clusters that answered.
func (c *Core) noteFirstSeen(guests []GuestCoverage, jobs map[string][]prox.BackupJob, now time.Time) {
	var seen map[string]guestSeen
	_ = c.St.GetSetting("guest-first-seen", &seen)
	if seen == nil {
		seen = map[string]guestSeen{}
	}
	changed := false
	present := map[string]bool{}
	for i := range guests {
		g := &guests[i]
		k := g.Cluster + "/" + strconv.Itoa(g.VMID)
		present[k] = true
		s, ok := seen[k]
		if !ok || s.Name != g.Name { // a new guest (or a VMID used again)
			s = firstBackupDue(jobs[g.Cluster], g.Guest, now)
			seen[k] = s
			changed = true
		}
		g.seen = s
	}
	for k := range seen {
		cl, _, _ := strings.Cut(k, "/")
		if _, answered := jobs[cl]; answered && !present[k] {
			delete(seen, k)
			changed = true
		}
	}
	if changed {
		_ = c.St.SetSetting("guest-first-seen", seen)
	}
}

// age judges how old a link is: ok up to okDays, warn up to warnDays, then bad.
func age(last int64, now time.Time, okDays, warnDays int) string {
	d := now.Sub(time.Unix(last, 0))
	switch {
	case d <= time.Duration(okDays)*24*time.Hour:
		return "ok"
	case d <= time.Duration(warnDays)*24*time.Hour:
		return "warn"
	}
	return "bad"
}

func worse(a, b string) string {
	rank := map[string]int{"none": 0, "ok": 1, "warn": 2, "bad": 3}
	if rank[b] > rank[a] {
		return b
	}
	return a
}

// Coverage builds the chain of every guest of the connected clusters.
func (c *Core) Coverage(ctx context.Context) ([]GuestCoverage, []string) {
	contentMu.Lock()
	defer contentMu.Unlock()
	now := time.Now()
	clusters, _ := c.Clusters()
	servers, _ := c.Servers()
	rots, _ := c.Rotations()
	archives, _ := c.Archives()
	type rotDisk struct {
		rot   *Rotation
		label string
	}
	rotOf := map[string]rotDisk{}
	for i, r := range rots {
		for _, d := range r.Disks {
			rotOf[usageKey(r.ServerID, d.Store)] = rotDisk{&rots[i], d.Label}
		}
	}
	archiveOf := map[string]string{}
	for _, a := range archives {
		archiveOf[usageKey(a.ServerID, a.Store)] = a.Name
	}
	var mu sync.Mutex
	var wg sync.WaitGroup
	var errs []string
	refs := map[string][]BackupRef{} // "vm/100" → where, one per namespace
	owners := newBackupOwners()
	fixedServers := map[string]bool{}
	for _, srv := range servers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			pbs := c.PBSClient(srv)
			cloud := map[string]bool{}
			if cfgs, err := pbs.Datastores(ctx); err == nil {
				for _, d := range cfgs {
					cloud[d.Name] = strings.Contains(d.Backend, "type=s3")
				}
			}
			usage, err := pbs.Usage(ctx)
			if err != nil {
				mu.Lock()
				errs = append(errs, srv.Name+": "+err.Error())
				mu.Unlock()
				return
			}
			for _, u := range usage {
				k := usageKey(srv.ID, u.Store)
				kind, label := "fixed", ""
				if rd, ok := rotOf[k]; ok {
					kind, label = "usb", rd.rot.Name+" · "+rd.label
				} else if name, ok := archiveOf[k]; ok {
					kind, label = "archive", name
				} else if cloud[u.Store] {
					kind = "cloud"
				}
				var content StoreContent
				seen := int64(0)
				if u.MountStatus == "notmounted" {
					content = c.StoreContentCached(srv.ID, u.Store)
					if content.At == 0 {
						continue
					}
					seen = content.At
				} else {
					// All namespaces: Proxmox VE storages often write into one per cluster.
					groups, err := pbs.AllGroups(ctx, u.Store)
					if err != nil {
						// not readable now: what it held when it was last read, and say so
						mu.Lock()
						errs = append(errs, srv.Name+" / "+u.Store+": "+err.Error())
						mu.Unlock()
						content = c.StoreContentCached(srv.ID, u.Store)
						if content.At == 0 {
							continue
						}
						seen = content.At
					} else {
						c.SaveContent(srv.ID, u.Store, groups)
						content = c.StoreContentCached(srv.ID, u.Store)
					}
				}
				mu.Lock()
				for g, x := range content.Groups {
					for ns, n := range x.namespaces() {
						refs[g] = append(refs[g], BackupRef{Server: srv.ID, ServerName: srv.Name, Store: u.Store, NS: ns, Last: n.Last, Count: n.Count, Kind: kind, Seen: seen, Label: label})
					}
					if (kind == "fixed" || kind == "cloud") && (strings.HasPrefix(g, "vm/") || strings.HasPrefix(g, "ct/")) {
						fixedServers[srv.ID+"|"+kind] = true
					}
				}
				mu.Unlock()
			}
		}()
	}
	out := []GuestCoverage{}
	marks := c.NoBackups()
	nbKnown := map[string]bool{}            // clusters that said which guests are in no job
	jobsOf := map[string][]prox.BackupJob{} // clusters that answered
	for _, cl := range clusters {
		wg.Add(1)
		go func() {
			defer wg.Done()
			pve := c.PVEClient(cl)
			list, err := pve.Guests(ctx)
			if err != nil {
				mu.Lock()
				errs = append(errs, cl.Name+": "+err.Error())
				mu.Unlock()
				return
			}
			nb := map[int]bool{}
			nbs, nbErr := pve.NotBackedUp(ctx)
			for _, g := range nbs {
				nb[g.VMID] = true
			}
			jobs, _ := pve.BackupJobs(ctx)
			var written []string
			if sts, err := pve.Storages(ctx); err == nil {
				written = c.storageNamespaces(sts)
			}
			isTest := c.testGuestFilter(cl)
			mu.Lock()
			owners.add(cl.ID, written, list)
			jobsOf[cl.ID] = jobs
			nbKnown[cl.ID] = nbErr == nil
			for _, g := range list {
				if g.Template == 0 && !isTest(g) {
					gc := GuestCoverage{Guest: g, Cluster: cl.ID, ClusterName: cl.Name, InJob: !nb[g.VMID]}
					if !gc.InJob {
						gc.NoBackup = noBackupOf(marks, cl.ID, g)
					}
					out = append(out, gc)
				}
			}
			mu.Unlock()
		}()
	}
	wg.Wait()
	c.pruneNoBackup(out, nbKnown, marks)

	plans, _ := c.RestoreTestPlans()
	runs := c.RestoreTestRuns()
	// A copy outside is possible with a second server or a cloud datastore.
	servers2 := map[string]bool{}
	anyCloud := false
	for k := range fixedServers {
		id, kind, _ := strings.Cut(k, "|")
		servers2[id] = true
		anyCloud = anyCloud || kind == "cloud"
	}
	twoServers := len(servers2) >= 2 || anyCloud
	unreadSets := map[string]bool{} // rotation sets none of whose disks was ever read
	for _, r := range rots {
		read := false
		for _, d := range r.Disks {
			if c.StoreContentCached(r.ServerID, d.Store).At > 0 {
				read = true
			}
		}
		unreadSets[r.ID] = !read
	}
	c.noteFirstSeen(out, jobsOf, now)
	speeds := c.GuestSpeeds()
	for i := range out {
		if sp, ok := speeds[speedKey(out[i].Cluster, strconv.Itoa(out[i].VMID))]; ok && len(sp.Points) > 0 {
			out[i].Speed = &sp
		}
	}
	for i := range out {
		c.chainOf(&out[i], owners.refsOf(&out[i], refs), rots, unreadSets, twoServers, plans, runs, now)
	}
	c.rtoEstimates(out, plans, runs, now)
	sort.Slice(out, func(i, j int) bool {
		if out[i].ClusterName != out[j].ClusterName {
			return out[i].ClusterName < out[j].ClusterName
		}
		return out[i].VMID < out[j].VMID
	})
	return out, errs
}

// chainOf builds the chain of a guest from the places that hold its backups (see refsOf).
func (c *Core) chainOf(g *GuestCoverage, refs []BackupRef, rots []Rotation, unreadSets map[string]bool, twoServers bool,
	plans []RestoreTestPlan, runs []RestoreTestRun, now time.Time) {
	vmid := strconv.Itoa(g.VMID)
	g.Backups, g.Seen = []BackupRef{}, []BackupRef{}
	var fixed, cloud, usb []BackupRef
	for _, r := range refs {
		if r.Seen == 0 {
			g.Backups = append(g.Backups, r)
		} else {
			g.Seen = append(g.Seen, r)
		}
		switch r.Kind {
		case "fixed":
			fixed = append(fixed, r)
		case "cloud":
			cloud = append(cloud, r)
		case "usb":
			usb = append(usb, r)
		}
	}
	sort.SliceStable(g.Backups, func(a, b int) bool {
		if (g.Backups[a].Server == "local") != (g.Backups[b].Server == "local") {
			return g.Backups[a].Server == "local"
		}
		return g.Backups[a].Last > g.Backups[b].Last
	})
	// The original: the newest; at the same time (a copy has the times of the original) the
	// appliance's own server, then the one with more backups.
	local := c.localServerID()
	sort.SliceStable(fixed, func(a, b int) bool {
		if fixed[a].Last != fixed[b].Last {
			return fixed[a].Last > fixed[b].Last
		}
		if (fixed[a].Server == local) != (fixed[b].Server == local) {
			return fixed[a].Server == local
		}
		return fixed[a].Count > fixed[b].Count
	})
	sort.Slice(usb, func(a, b int) bool { return usb[a].Last > usb[b].Last })
	ch := &g.Chain

	// A set backing the guest up directly onto USB disks makes those disks its backup.
	directOnly := false
	if len(fixed) == 0 && len(usb) > 0 {
		for _, r := range rots {
			if r.Direct() && r.coversGuest(g.Cluster, vmid) {
				directOnly = true
				break
			}
		}
	}
	// 1. backup; a new guest in a job waits for the job's next run
	waiting := len(fixed) == 0 && !directOnly && g.InJob && g.seen.Due > now.Unix()
	switch {
	case len(fixed) > 0:
		g.LastBackup = fixed[0].Last
		ch.Backup = Link{State: age(fixed[0].Last, now, 2, 8), Last: fixed[0].Last, Where: fixed[0].ServerName + " / " + fixed[0].Store}
	case directOnly:
		g.LastBackup = usb[0].Last
		ch.Backup = Link{State: age(usb[0].Last, now, 3, 10), Last: usb[0].Last, Where: usb[0].Label}
	case waiting && g.seen.Next > 0:
		ch.Backup = Link{State: "warn", Note: "neu – erste Sicherung im Lauf am " + time.Unix(g.seen.Next, 0).Format("02.01. um 15:04")}
	case waiting:
		ch.Backup = Link{State: "warn", Note: "neu – wartet auf die erste Sicherung"}
	default:
		ch.Backup = Link{State: "bad", Note: "noch nie gesichert"}
	}
	switch {
	case g.NoBackup != nil:
		ch.Backup.State, ch.Backup.Note = "none", "bewusst nicht gesichert"
	case !g.InJob:
		ch.Backup.State, ch.Backup.Note = "bad", "in keinem Sicherungsjob"
	}

	// 2. copy outside: on a second server or in the cloud
	switch {
	case !twoServers:
		ch.Copy = Link{State: "none", Note: "kein zweiter Backup-Server, keine Cloud"}
	case len(fixed) == 0 && (!g.InJob || waiting):
		ch.Copy = Link{State: "none", Note: "—"}
	case len(fixed) == 0:
		ch.Copy = Link{State: "bad", Note: "fehlt"}
	default:
		ch.Copy = Link{State: "bad", Note: "nur auf " + fixed[0].ServerName}
		var best *BackupRef
		for i := range fixed {
			if fixed[i].Server != fixed[0].Server && (best == nil || fixed[i].Last > best.Last) {
				best = &fixed[i]
			}
		}
		for i := range cloud {
			if best == nil || cloud[i].Last > best.Last {
				best = &cloud[i]
			}
		}
		if best != nil {
			where := best.ServerName + " / " + best.Store
			if best.Kind == "cloud" {
				where = "Cloud: " + best.Store
			}
			ch.Copy = Link{State: age(best.Last, now, 3, 10), Last: best.Last, Where: where}
		}
	}

	// 3. USB disk: expected when the guest is in the source of a rotation set, or a set backs
	// it up directly onto its disks
	var sets []Rotation
	for _, r := range rots {
		if r.Direct() {
			if r.coversGuest(g.Cluster, vmid) {
				sets = append(sets, r)
			}
			continue
		}
		for _, f := range fixed {
			if f.Server == r.SourceServer && f.Store == r.SourceStore {
				sets = append(sets, r)
				break
			}
		}
	}
	if len(sets) == 0 {
		ch.USB = Link{State: "none", Note: "kein Wechselplatten-Satz"}
	} else {
		okD, warnD, unknown := 3, 10, true
		for _, r := range sets {
			if r.Rhythm == "weekly" {
				okD, warnD = 10, 21
			}
			if !unreadSets[r.ID] {
				unknown = false
			}
		}
		switch {
		case len(usb) > 0:
			ch.USB = Link{State: age(usb[0].Last, now, okD, warnD), Last: usb[0].Last, Where: usb[0].Label}
		case unknown:
			ch.USB = Link{State: "none", Note: "Inhalt der Platten noch unbekannt – wird beim nächsten Anstecken gelesen"}
		default:
			ch.USB = Link{State: "bad", Note: "auf keiner Platte"}
		}
	}

	// 4. restore test
	planIDs := map[string]bool{}
	for _, p := range plans {
		if p.Enabled && p.Cluster == g.Cluster && p.wants(vmid) {
			planIDs[p.ID] = true
		}
	}
	if len(planIDs) == 0 {
		ch.Test = Link{State: "none", Note: "kein Restore-Test geplant"}
	} else {
		ch.Test = Link{State: "warn", Note: "noch nie getestet"}
	found:
		for _, run := range runs { // newest first
			if !planIDs[run.PlanID] {
				continue
			}
			for _, r := range run.Results {
				if r.VMID != vmid || (r.Status != "ok" && r.Status != "warning" && r.Status != "error") {
					continue
				}
				at := run.End
				if at == 0 {
					at = run.Start
				}
				ch.Test = Link{Last: at, Where: run.PlanName}
				switch r.Status {
				case "ok":
					ch.Test.State = age(at, now, 45, 100)
				case "warning":
					ch.Test.State, ch.Test.Note = "warn", "mit Hinweisen"
				default:
					ch.Test.State, ch.Test.Note = "bad", "fehlgeschlagen"
				}
				break found
			}
		}
	}
	ch.State = "ok"
	for _, l := range []Link{ch.Backup, ch.Copy, ch.USB, ch.Test} {
		ch.State = worse(ch.State, l.State)
	}
	if g.NoBackup != nil {
		ch.Copy, ch.USB = Link{State: "none", Note: "—"}, Link{State: "none", Note: "—"}
		ch.State = "none"
	}
}

// localServerID is the Backup Server inside this appliance ("" if there is none).
func (c *Core) localServerID() string {
	servers, _ := c.Servers()
	for _, s := range servers {
		if s.Local {
			return s.ID
		}
	}
	return ""
}

// CoverageSummary counts the chains of the guests in a backup job (for the overview).
type CoverageSummary struct {
	At    int64    `json:"at"`
	Total int      `json:"total"`
	OK    int      `json:"ok"`
	Warn  int      `json:"warn"`
	Bad   int      `json:"bad"`
	Names []string `json:"names,omitempty"` // a few broken ones
}

// SaveCoverageSummary stores the counts the overview shows (from a full, fresh Coverage).
func (c *Core) SaveCoverageSummary(guests []GuestCoverage) {
	s := CoverageSummary{At: time.Now().Unix()}
	for _, g := range guests {
		if !g.InJob {
			continue // reported on its own
		}
		s.Total++
		switch g.Chain.State {
		case "ok":
			s.OK++
		case "warn":
			s.Warn++
		case "bad":
			s.Bad++
			if len(s.Names) < 3 {
				s.Names = append(s.Names, fmt.Sprintf("%d %s", g.VMID, g.Name))
			}
		}
	}
	_ = c.St.SetSetting("coverage-summary", s)
}

// CoverageSummaryInfo returns the last summary.
func (c *Core) CoverageSummaryInfo() CoverageSummary {
	var s CoverageSummary
	_ = c.St.GetSetting("coverage-summary", &s)
	return s
}

// coversGuest reports whether a direct set backs up guest vmid of cluster ("" guests: all).
func (r Rotation) coversGuest(cluster, vmid string) bool {
	if !r.Direct() || r.Cluster != cluster {
		return false
	}
	if strings.TrimSpace(r.Guests) == "" {
		return true
	}
	for _, id := range strings.FieldsFunc(r.Guests, func(c rune) bool { return c == ',' || c == ' ' || c == ';' }) {
		if id == vmid {
			return true
		}
	}
	return false
}

// backupOwners tells which cluster backups belong to. Proxmox VE writes the backups of a cluster
// into the namespaces its PBS storages name; VM 100 of two clusters are two guests, and one must
// not count the backups of the other.
type backupOwners struct {
	writers map[string][]string // server|store|ns → clusters whose storages write there
	vmids   map[int][]string    // VMID → clusters with a guest of that ID
}

func newBackupOwners() *backupOwners {
	return &backupOwners{writers: map[string][]string{}, vmids: map[int][]string{}}
}

// storageNamespaces are the places (server|store|ns) the PBS storages of a cluster write into.
func (c *Core) storageNamespaces(sts []prox.Storage) []string {
	var out []string
	for _, st := range sts {
		if st.Type != "pbs" || st.Datastore == "" {
			continue
		}
		if srv, ok := c.MatchServer(st); ok {
			out = append(out, usageKey(srv.ID, st.Datastore)+"|"+st.Namespace)
		}
	}
	return out
}

// add records where a cluster writes and which guests it has.
func (o *backupOwners) add(cluster string, written []string, guests []prox.Guest) {
	for _, k := range written {
		if !slices.Contains(o.writers[k], cluster) {
			o.writers[k] = append(o.writers[k], cluster)
		}
	}
	for _, g := range guests {
		if !slices.Contains(o.vmids[g.VMID], cluster) {
			o.vmids[g.VMID] = append(o.vmids[g.VMID], cluster)
		}
	}
}

// writersOf are the clusters whose storages write into a namespace of a datastore.
func (o *backupOwners) writersOf(server, store, ns string) []string {
	return o.writers[usageKey(server, store)+"|"+ns]
}

// belongs reports whether backups in a namespace count for guest vmid of a cluster: where
// clusters write, for their guests only; elsewhere (copies, USB disks) only when no other cluster
// has a guest with that ID.
func (o *backupOwners) belongs(cluster string, vmid int, server, store, ns string) bool {
	if w := o.writersOf(server, store, ns); len(w) > 0 {
		return slices.Contains(w, cluster)
	}
	for _, cl := range o.vmids[vmid] {
		if cl != cluster {
			return false
		}
	}
	return true
}

// refsOf picks the places that hold backups of the guest (refs: one per namespace) and merges
// them per datastore: counts add up, the newest namespace is the one to restore from.
func (o *backupOwners) refsOf(g *GuestCoverage, refs map[string][]BackupRef) []BackupRef {
	typ := "vm"
	if g.Type == "lxc" {
		typ = "ct"
	}
	var out []BackupRef
	at := map[string]int{}
	for _, r := range refs[typ+"/"+strconv.Itoa(g.VMID)] {
		if !o.belongs(g.Cluster, g.VMID, r.Server, r.Store, r.NS) {
			continue
		}
		k := usageKey(r.Server, r.Store)
		i, ok := at[k]
		if !ok {
			at[k] = len(out)
			out = append(out, r)
			continue
		}
		x := &out[i]
		x.Count += r.Count
		if r.Last > x.Last || r.Last == x.Last && r.NS < x.NS {
			x.Last, x.NS = r.Last, r.NS
		}
	}
	return out
}
