package core

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
)

// Unusual backups: the log of every PBS backup task says how much new data the client sent
// ("Upload size"). Ransomware that encrypts files, or a service that rewrites its data,
// shows up as a sudden jump; a backup much smaller than usual means data went missing.
// Either way the appliance raises a warning and protects the last normal backup of the guest,
// so the retention cannot remove it while someone looks into it. Marking a report as checked
// says that this amount of data is fine now: the normal value of the guest starts again with
// that backup, and later reports that are not unusual against it are closed as well.

const (
	anomalySource      = "Sicherungen"
	anomalyScanEvery   = 10 * time.Minute
	anomalyBackfill    = 14 * 24 * time.Hour // first scan: learn from the last two weeks
	anomalyFresh       = 48 * time.Hour      // older backups only feed the history
	anomalyMinHistory  = 5
	anomalyBase        = 14 // backups the normal value is taken from
	anomalyKeep        = 30
	anomalyBurstFactor = 5       // shipped limits, see AnomalyRules
	anomalyBurstMin    = 1 << 30 // at least 1 GiB of new data
	anomalyBurstFloor  = 64 << 20
	anomalyShrinkMin   = 1 << 30 // only guests that are normally at least 1 GiB
	anomalyPerScan     = 200
)

// BackupAnomaly is one unusual backup.
type BackupAnomaly struct {
	ID         string `json:"id"`
	ServerID   string `json:"server_id"`
	ServerName string `json:"server_name"`
	Store      string `json:"store"`
	NS         string `json:"ns,omitempty"`
	Type       string `json:"type"` // vm, ct
	GuestID    string `json:"guest_id"`
	Name       string `json:"name,omitempty"`
	Time       int64  `json:"time"`
	Kind       string `json:"kind"` // burst, shrink
	Upload     int64  `json:"upload"`
	NormalUp   int64  `json:"normal_upload"`
	Size       int64  `json:"size"`
	NormalSize int64  `json:"normal_size"`
	// Kept is the backup time of the last normal backup, protected against the retention.
	Kept    int64  `json:"kept,omitempty"`
	KeptOwn bool   `json:"kept_own,omitempty"` // protected by the appliance (released on ack)
	Found   int64  `json:"found"`
	AckAt   int64  `json:"ack_at,omitempty"`
	AckBy   string `json:"ack_by,omitempty"`
	// AckAuto: closed by the appliance, because an earlier backup marked as checked made it normal.
	AckAuto bool `json:"ack_auto,omitempty"`
}

type backupSample struct {
	T    int64 `json:"t"`
	Up   int64 `json:"u"`
	Size int64 `json:"s,omitempty"`
}

type anomalyState struct {
	Seen     map[string]int64          `json:"seen"` // task → when it was read
	Hist     map[string][]backupSample `json:"hist"` // server|store|ns|type/id → backups
	List     []BackupAnomaly           `json:"list"`
	LastScan map[string]int64          `json:"last_scan"`
	Behind   map[string]bool           `json:"behind,omitempty"` // more to read than one scan took
	// Checked keeps, per guest (histKey), the time of the newest backup someone marked as checked
	// after the report itself was dropped from the list: the normal value still starts there.
	Checked map[string]int64 `json:"checked,omitempty"`
	Version int              `json:"version"`
}

// anomalyVersion: 1.25.0 marked tasks as read without understanding their logs (time stamps
// in front of the lines); version 2 reads them again.
const anomalyVersion = 2

// anomalyMergeHook runs in tests when a scan has read a Backup Server and is about to merge.
var anomalyMergeHook func()

type anomalyRuntime struct {
	busy atomic.Bool
	// mu guards every read-modify-write of the "anomalies" setting, so a scan cannot write back
	// a state from before an ack that happened while it read the Backup Server.
	mu sync.Mutex
}

func (c *Core) anomalyState() anomalyState {
	var st anomalyState
	_ = c.St.GetSetting("anomalies", &st)
	if st.Version < anomalyVersion {
		st = anomalyState{List: st.List, Version: anomalyVersion}
	}
	if st.Seen == nil {
		st.Seen = map[string]int64{}
	}
	if st.Hist == nil {
		st.Hist = map[string][]backupSample{}
	}
	if st.LastScan == nil {
		st.LastScan = map[string]int64{}
	}
	if st.Behind == nil {
		st.Behind = map[string]bool{}
	}
	if st.Checked == nil {
		st.Checked = map[string]int64{}
	}
	return st
}

// Anomalies lists the unusual backups, newest first.
func (c *Core) Anomalies() []BackupAnomaly {
	list := slices.Clone(c.anomalyState().List)
	sort.Slice(list, func(i, j int) bool { return list[i].Time > list[j].Time })
	return list
}

// OpenAnomalies are the anomalies nobody has looked at yet.
func (c *Core) OpenAnomalies() []BackupAnomaly {
	out := []BackupAnomaly{}
	for _, a := range c.Anomalies() {
		if a.AckAt == 0 {
			out = append(out, a)
		}
	}
	return out
}

// scheduleAnomalies starts a scan in the background when none runs (called every minute;
// each server is read at most every ten minutes).
func (c *Core) scheduleAnomalies(now time.Time) {
	if c.anomaly.busy.Load() {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Minute)
		defer cancel()
		c.ScanAnomalies(ctx, now)
	}()
}

// ScanAnomalies reads the new backup tasks of every Backup Server.
func (c *Core) ScanAnomalies(ctx context.Context, now time.Time) {
	if !c.anomaly.busy.CompareAndSwap(false, true) {
		return
	}
	defer c.anomaly.busy.Store(false)
	servers, _ := c.Servers()
	for _, srv := range servers {
		st := c.anomalyState()
		if now.Unix()-st.LastScan[srv.ID] < int64(anomalyScanEvery/time.Second) {
			continue
		}
		c.scanServerAnomalies(ctx, srv, now)
	}
}

func (c *Core) scanServerAnomalies(ctx context.Context, srv PBSServer, now time.Time) {
	pbs, _, err := c.PBS(srv.ID)
	if err != nil {
		return
	}
	st := c.anomalyState()
	since := now.Add(-anomalyBackfill).Unix()
	if last := st.LastScan[srv.ID]; last > 0 && !st.Behind[srv.ID] {
		since = max(since, last-24*3600)
	}
	tasks, err := pbs.TasksOfType(ctx, "backup", since)
	if err != nil {
		return
	}
	var todo []prox.Task
	for _, t := range tasks {
		if t.Type == "backup" && t.EndTime > 0 && t.Status == "OK" && st.Seen[t.UPID] == 0 {
			todo = append(todo, t)
		}
	}
	sort.Slice(todo, func(i, j int) bool { return todo[i].StartTime < todo[j].StartTime })
	behind := len(todo) > anomalyPerScan
	if behind {
		todo = todo[:anomalyPerScan]
	}
	names := map[string]string{}
	if len(todo) > 0 {
		names = c.guestNames(ctx)
	}
	type listing struct {
		snaps []prox.Snapshot
		err   error
	}
	snaps := map[string]listing{} // store|ns → snapshots
	snapsOf := func(store, ns string) ([]prox.Snapshot, error) {
		k := store + "|" + ns
		if l, ok := snaps[k]; ok {
			return l.snaps, l.err
		}
		s, err := pbs.Snapshots(ctx, store, ns)
		snaps[k] = listing{s, err}
		return s, err
	}
	rules := c.AnomalyRules()
	var found []BackupAnomaly
	seen := map[string]int64{}           // tasks read in this scan
	added := map[string][]backupSample{} // backups learned in this scan, by histKey
	for _, t := range todo {
		bs, ok, err := pbs.BackupStatsOf(ctx, t.UPID)
		if err != nil {
			behind = true // read again next time, from the whole window
			continue
		}
		if !ok || bs.Type != "vm" && bs.Type != "ct" { // host backups (configuration) are no guests
			seen[t.UPID] = now.Unix()
			continue
		}
		store, _, _ := strings.Cut(t.WorkerID, ":")
		list, err := snapsOf(store, bs.NS)
		if err != nil {
			behind = true // without the size a shrink goes unnoticed: read again next time
			continue
		}
		seen[t.UPID] = now.Unix()
		var size int64
		for _, s := range list {
			if s.Type == bs.Type && s.ID == bs.ID && s.Time == bs.Time {
				size = s.Size
			}
		}
		guest := BackupAnomaly{ServerID: srv.ID, Store: store, NS: bs.NS, Type: bs.Type, GuestID: bs.ID}
		key := histKey(guest)
		hist := st.Hist[key]
		sample := backupSample{T: bs.Time, Up: bs.Upload, Size: size}
		if now.Unix()-t.EndTime <= int64(anomalyFresh/time.Second) {
			if kind, normUp, normSize := judgeBackup(hist, sample, normalSince(st, guest, bs.Time), rules.For(bs.Type, bs.ID)); kind != "" {
				id := strconv.FormatInt(bs.Time, 36) + "-" + bs.Type + bs.ID + "-" + srv.ID + "-" + store
				if bs.NS != "" { // the same guest and time in two namespaces are two backups
					id += "-" + strings.ReplaceAll(bs.NS, "/", ".")
				}
				a := BackupAnomaly{ID: id, ServerID: srv.ID, ServerName: srv.Name,
					Store: store, NS: bs.NS, Type: bs.Type, GuestID: bs.ID, Name: names[bs.Type+"/"+bs.ID], Time: bs.Time, Kind: kind,
					Upload: bs.Upload, NormalUp: normUp, Size: size, NormalSize: normSize, Found: now.Unix()}
				a.Kept, a.KeptOwn = c.keepLastNormal(ctx, pbs, a, list, slices.Concat(st.List, found))
				found = append(found, a)
			}
		}
		st.Hist[key] = addSamples(hist, sample)
		added[key] = append(added[key], sample)
	}

	// Merge into the state as it is now: someone may have marked a report as checked meanwhile.
	if anomalyMergeHook != nil {
		anomalyMergeHook()
	}
	c.anomaly.mu.Lock()
	defer c.anomaly.mu.Unlock()
	cur := c.anomalyState()
	maps.Copy(cur.Seen, seen)
	for key, samples := range added {
		cur.Hist[key] = addSamples(cur.Hist[key], samples...)
	}
	// Forget read tasks after twice the backfill window; drop old answered anomalies.
	for k, v := range cur.Seen {
		if now.Unix()-v > int64(2*anomalyBackfill/time.Second) {
			delete(cur.Seen, k)
		}
	}
	cur.List = slices.DeleteFunc(cur.List, func(a BackupAnomaly) bool {
		if a.AckAt == 0 || now.Unix()-a.AckAt <= 30*24*3600 {
			return false
		}
		if k := histKey(a); !a.AckAuto && a.Time > cur.Checked[k] {
			cur.Checked[k] = a.Time // the normal value keeps starting there
		}
		return true
	})
	var report []BackupAnomaly
	for _, a := range found {
		if !slices.ContainsFunc(cur.List, func(b BackupAnomaly) bool { return b.ID == a.ID }) {
			cur.List = append(cur.List, a)
			report = append(report, a)
		}
	}
	c.settleAnomalies(ctx, &cur, "", now)
	cur.LastScan[srv.ID] = now.Unix()
	cur.Behind[srv.ID] = behind
	_ = c.St.SetSetting("anomalies", cur)
	for _, a := range report {
		c.reportAnomaly(a)
	}
}

// addSamples adds backups to the history of a guest, once each, oldest first, at most anomalyKeep.
func addSamples(hist []backupSample, add ...backupSample) []backupSample {
	hist = slices.Clone(hist)
	for _, s := range add {
		if !slices.ContainsFunc(hist, func(h backupSample) bool { return h.T == s.T }) {
			hist = append(hist, s)
		}
	}
	sort.Slice(hist, func(i, j int) bool { return hist[i].T < hist[j].T })
	if len(hist) > anomalyKeep {
		hist = hist[len(hist)-anomalyKeep:]
	}
	return hist
}

// judgeBackup compares a backup with the earlier ones of the same guest. since > 0 is the time of
// a backup marked as checked: the normal value is taken from that one on, even when it is the
// only one so far.
func judgeBackup(hist []backupSample, s backupSample, since int64, rule AnomalyRule) (kind string, normalUp, normalSize int64) {
	base, need := normalBase(hist, s.T, since)
	if len(base) < need {
		return "", 0, 0
	}
	normalUp, normalSize = normalValues(base, need)
	if rule.Off {
		return "", normalUp, normalSize
	}
	burstAt, shrinkAt := limits(normalUp, normalSize, rule)
	if s.Up >= burstAt {
		return "burst", normalUp, normalSize
	}
	if s.Size > 0 && s.Size < shrinkAt {
		return "shrink", normalUp, normalSize
	}
	return "", normalUp, normalSize
}

// normalBase picks the backups the normal value of a backup at time t is taken from, and how
// many are needed before anything is judged: from a checked backup on one is enough.
func normalBase(hist []backupSample, t, since int64) (base []backupSample, need int) {
	need = anomalyMinHistory
	if since > 0 {
		hist = slices.DeleteFunc(slices.Clone(hist), func(h backupSample) bool { return h.T < since || h.T >= t })
		need = 1
	}
	return hist[max(len(hist)-anomalyBase, 0):], need
}

func normalValues(base []backupSample, need int) (up, size int64) {
	var ups, sizes []int64
	for _, h := range base {
		ups = append(ups, h.Up)
		if h.Size > 0 {
			sizes = append(sizes, h.Size)
		}
	}
	up = median(ups)
	if len(sizes) >= need {
		size = median(sizes)
	}
	return up, size
}

func median(v []int64) int64 {
	s := slices.Clone(v)
	slices.Sort(s)
	if len(s) == 0 {
		return 0
	}
	return s[len(s)/2]
}

// histKey is the key of the guest's backups in anomalyState.Hist.
func histKey(a BackupAnomaly) string {
	return a.ServerID + "|" + a.Store + "|" + a.NS + "|" + a.Type + "/" + a.GuestID
}

// normalSince is the time of the newest backup of the guest before t that someone marked as
// checked (0 if there is none): from there on its amount of data counts as normal.
func normalSince(st anomalyState, guest BackupAnomaly, t int64) int64 {
	var since int64
	if c := st.Checked[histKey(guest)]; c < t {
		since = c
	}
	for _, b := range st.List {
		if b.AckAt > 0 && !b.AckAuto && b.Time < t && b.Time > since && sameGroup(guest, b) {
			since = b.Time
		}
	}
	return since
}

// settleAnomalies closes the open reports that are not unusual any more against the normal value
// of a backup marked as checked before them. by is who marked it ("" from a scan).
func (c *Core) settleAnomalies(ctx context.Context, st *anomalyState, by string, now time.Time) int {
	n := 0
	rules := c.AnomalyRules()
	for i := range st.List {
		a := &st.List[i]
		since := normalSince(*st, *a, a.Time)
		if a.AckAt != 0 || since == 0 {
			continue
		}
		if kind, _, _ := judgeBackup(st.Hist[histKey(*a)], backupSample{T: a.Time, Up: a.Upload, Size: a.Size}, since, rules.For(a.Type, a.GuestID)); kind != "" {
			continue
		}
		if c.releaseKept(ctx, *st, *a) != nil {
			continue // stays open; the next scan tries again
		}
		a.AckAt, a.AckBy, a.AckAuto = now.Unix(), by, true
		n++
	}
	return n
}

// sameGroup reports whether both anomalies belong to the same guest on the same datastore.
func sameGroup(a, b BackupAnomaly) bool {
	return a.ServerID == b.ServerID && a.Store == b.Store && a.NS == b.NS && a.Type == b.Type && a.GuestID == b.GuestID
}

// lastNormal finds the newest backup of the guest before the unusual one that was not unusual
// itself: when several in a row are, the good data is in the one before all of them. Without
// such a backup it is the newest one before.
func lastNormal(a BackupAnomaly, snaps []prox.Snapshot, known []BackupAnomaly) *prox.Snapshot {
	odd := map[int64]bool{}
	for _, b := range known {
		if sameGroup(a, b) {
			odd[b.Time] = true
		}
	}
	var normal, prev *prox.Snapshot
	for i, s := range snaps {
		if s.Type != a.Type || s.ID != a.GuestID || s.Time >= a.Time {
			continue
		}
		if prev == nil || s.Time > prev.Time {
			prev = &snaps[i]
		}
		if !odd[s.Time] && (normal == nil || s.Time > normal.Time) {
			normal = &snaps[i]
		}
	}
	if normal != nil {
		return normal
	}
	return prev
}

// keepLastNormal protects the last normal backup before the unusual one; known are the anomalies
// found so far. The result is its time and whether the appliance has to lift the protection.
func (c *Core) keepLastNormal(ctx context.Context, pbs *prox.PBS, a BackupAnomaly, snaps []prox.Snapshot, known []BackupAnomaly) (int64, bool) {
	prev := lastNormal(a, snaps, known)
	if prev == nil {
		return 0, false
	}
	if prev.Protected {
		// Protected for an earlier open anomaly: the last one marked as checked lifts it.
		own := slices.ContainsFunc(known, func(b BackupAnomaly) bool {
			return b.AckAt == 0 && b.KeptOwn && b.Kept == prev.Time && sameGroup(a, b)
		})
		return prev.Time, own
	}
	if err := pbs.SetProtected(ctx, a.Store, a.NS, prev.Type, prev.ID, prev.Time, true); err != nil {
		return 0, false
	}
	prev.Protected = true
	return prev.Time, true
}

// AnomalyText says in plain words what is unusual.
func AnomalyText(a BackupAnomaly) string {
	if a.Kind == "shrink" {
		return fmt.Sprintf("Sicherung nur %s groß, sonst etwa %s", fmtBytes(a.Size), fmtBytes(a.NormalSize))
	}
	return fmt.Sprintf("%s neue Daten, sonst etwa %s", fmtBytes(a.Upload), fmtBytes(a.NormalUp))
}

func anomalyGuest(a BackupAnomaly) string {
	g := strings.ToUpper(a.Type) + " " + a.GuestID
	if a.Name != "" {
		g += " (" + a.Name + ")"
	}
	return g
}

func (c *Core) reportAnomaly(a BackupAnomaly) {
	when := time.Unix(a.Time, 0).Format("02.01.2006 15:04")
	var body string
	if a.Kind == "shrink" {
		body = fmt.Sprintf("Die Sicherung von %s am %s ist nur %s groß – sonst sind es etwa %s. Möglicherweise wurden Daten gelöscht oder eine Platte fehlt in der Sicherung. ",
			anomalyGuest(a), when, fmtBytes(a.Size), fmtBytes(a.NormalSize))
	} else {
		body = fmt.Sprintf("Bei der Sicherung von %s am %s kamen %s neue Daten hinzu – sonst sind es etwa %s. Das kann ein Verschlüsselungstrojaner sein, der Dateien verschlüsselt, oder ein Dienst, der ungewöhnlich viel schreibt (Update, Datenbank, Defragmentierung). ",
			anomalyGuest(a), when, fmtBytes(a.Upload), fmtBytes(a.NormalUp))
	}
	if a.Kept > 0 {
		body += "Die letzte unauffällige Sicherung vom " + time.Unix(a.Kept, 0).Format("02.01.2006 15:04") + " ist geschützt und wird nicht aufgeräumt, bis jemand die Meldung als geprüft markiert. "
	}
	body += "Bitte den Server prüfen."
	facts := []notify.Fact{{Label: "Server", Value: anomalyGuest(a)}, {Label: "Befund", Value: AnomalyText(a)}, {Label: "Backup-Server", Value: a.ServerName + " / " + a.Store}}
	c.EventDetails("warning", anomalySource, "Auffällige Sicherung: "+anomalyGuest(a), body,
		&notify.Details{Status: "warning", Link: "/sicherungen?auffaellig=1", Facts: facts})
}

// AckAnomaly marks an anomaly as checked and lifts the protection the appliance set for it.
// The result is how many later reports of the guest it closed along with it.
func (c *Core) AckAnomaly(ctx context.Context, id, by string) (int, error) {
	c.anomaly.mu.Lock()
	defer c.anomaly.mu.Unlock()
	st := c.anomalyState()
	i := slices.IndexFunc(st.List, func(a BackupAnomaly) bool { return a.ID == id })
	if i < 0 {
		return 0, errors.New("Meldung nicht gefunden.")
	}
	a := &st.List[i]
	if a.AckAt != 0 {
		return 0, nil
	}
	if err := c.releaseKept(ctx, st, *a); err != nil {
		return 0, err
	}
	now := time.Now()
	a.AckAt, a.AckBy = now.Unix(), by
	n := c.settleAnomalies(ctx, &st, by, now)
	return n, c.St.SetSetting("anomalies", st)
}

// releaseKept lifts the protection the appliance set for the report, unless another open report
// keeps the same backup.
func (c *Core) releaseKept(ctx context.Context, st anomalyState, a BackupAnomaly) error {
	if !a.KeptOwn || keptElsewhere(st, a) {
		return nil
	}
	pbs, _, err := c.PBS(a.ServerID)
	if err != nil {
		return err
	}
	snap := prox.Snapshot{NS: a.NS, Type: a.Type, ID: a.GuestID, Time: a.Kept}
	if _, auto := c.AutoProtected()[snapKey(a.ServerID, a.Store, snap)]; !auto {
		if err := pbs.SetProtected(ctx, a.Store, a.NS, a.Type, a.GuestID, a.Kept, false); err != nil && !prox.IsStatus(err, 404) {
			return fmt.Errorf("Schutz aufheben: %w", err)
		}
	}
	return nil
}

// keptElsewhere reports whether another open anomaly keeps the same backup.
func keptElsewhere(st anomalyState, a BackupAnomaly) bool {
	for _, b := range st.List {
		if b.ID != a.ID && b.AckAt == 0 && b.Kept == a.Kept && sameGroup(a, b) {
			return true
		}
	}
	return false
}
