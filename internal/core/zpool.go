package core

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

// ZFS pools of the Backup Servers and Proxmox VE nodes: read together with the disk list every
// few minutes. A pool that loses a disk keeps working – without redundancy, and without anybody
// noticing: the monthly scrub of Debian even skips pools that are not ONLINE. So the appliance
// reports a pool that is not ONLINE, error counters that grow, damaged data and a scrub that
// is overdue, and guides through replacing a disk. Proxmox has no API for "zpool replace":
// the appliance finds the old and the new disk, clears the new one on request and hands out
// the exact command for the shell.

// KindZPool stores one record per pool.
const KindZPool = "zpool"

// ScrubDue is how long a pool may go without a scrub (Debian scrubs once a month).
const ScrubDue = 40 * 24 * time.Hour

// ZPoolState is the last known state of a pool.
type ZPoolState struct {
	ID          string           `json:"id"`     // source/node/name
	Source      string           `json:"source"` // pbs:<id> / pve:<id>
	Host        string           `json:"host"`
	Node        string           `json:"node,omitempty"`
	Name        string           `json:"name"`
	Health      string           `json:"health"` // ONLINE, DEGRADED, FAULTED, …
	Size        int64            `json:"size"`
	Alloc       int64            `json:"alloc"`
	StatusText  string           `json:"status_text,omitempty"`
	Action      string           `json:"action,omitempty"`
	Errors      string           `json:"errors,omitempty"`
	ScanText    string           `json:"scan_text,omitempty"`
	Scan        ZScan            `json:"scan"`
	Devices     []ZPoolDev       `json:"devices"`
	FirstSeen   int64            `json:"first_seen"`
	LastSeen    int64            `json:"last_seen"`
	LastScrub   int64            `json:"last_scrub,omitempty"` // end of the last scrub seen (zpool status forgets it after a resilver)
	ScrubWarned bool             `json:"scrub_warned,omitempty"`
	Status      string           `json:"status"` // ok, warning, error
	Problems    []string         `json:"problems"`
	Counts      map[string]int64 `json:"counts,omitempty"` // leaf name → read+write+cksum at the last look
}

// ZScan is the last or running scrub/resilver.
type ZScan struct {
	Kind     string  `json:"kind"` // scrub, resilver or ""
	Running  bool    `json:"running"`
	Paused   bool    `json:"paused,omitempty"`
	Canceled bool    `json:"canceled,omitempty"`
	Percent  float64 `json:"percent"` // -1 unknown
	ETA      string  `json:"eta,omitempty"`
	Since    int64   `json:"since,omitempty"`
	DoneAt   int64   `json:"done_at,omitempty"`
	Errors   int64   `json:"errors"` // "with N errors"
}

// ZPoolDev is a line of the vdev tree with the disk it stands for.
type ZPoolDev struct {
	prox.ZDev
	DiskID    string `json:"disk_id,omitempty"`
	Label     string `json:"label,omitempty"`
	Serial    string `json:"serial,omitempty"`
	Disk      string `json:"disk,omitempty"` // sdc – only while plugged in
	Size      int64  `json:"size,omitempty"`
	Present   bool   `json:"present"`
	Smart     string `json:"smart,omitempty"` // result of the SMART check: ok, warning, error
	Bad       bool   `json:"bad"`             // not ONLINE or with error counts
	InReplace bool   `json:"in_replace"`      // under replacing-N/spare-N: already being replaced
	Replace   bool   `json:"replace"`         // offer the guided replacement
}

var (
	scanPctRe   = regexp.MustCompile(`([\d.]+)% done`)
	scanEtaRe   = regexp.MustCompile(`((?:\d+ days? )?\d+:\d\d:\d\d) to go`)
	scanDateRe  = regexp.MustCompile(`(on|since) ([A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2} \d{1,2}:\d\d:\d\d \d{4})`)
	scanErrsRe  = regexp.MustCompile(`with (\d+) errors?`)
	guidRe      = regexp.MustCompile(`^\d{6,}$`)
	safeShellRe = regexp.MustCompile(`^[A-Za-z0-9._/:+-]+$`)
)

// ParseZScan reads the scan line of zpool status.
func ParseZScan(s string) ZScan {
	s = strings.Join(strings.Fields(s), " ")
	z := ZScan{Percent: -1}
	low := strings.ToLower(s)
	switch {
	case strings.HasPrefix(low, "scrub"):
		z.Kind = "scrub"
	case strings.HasPrefix(low, "resilver"):
		z.Kind = "resilver"
	default:
		return z
	}
	z.Running = strings.Contains(low, "in progress")
	z.Paused = strings.Contains(low, "paused")
	z.Canceled = strings.Contains(low, "canceled")
	if m := scanPctRe.FindStringSubmatch(s); m != nil {
		z.Percent, _ = strconv.ParseFloat(m[1], 64)
	}
	if m := scanEtaRe.FindStringSubmatch(s); m != nil {
		z.ETA = m[1]
	}
	if m := scanErrsRe.FindStringSubmatch(s); m != nil {
		z.Errors, _ = strconv.ParseInt(m[1], 10, 64)
	}
	for _, m := range scanDateRe.FindAllStringSubmatch(s, -1) {
		t, err := time.ParseInLocation("Mon Jan 2 15:04:05 2006", m[2], time.Local)
		if err != nil {
			continue
		}
		if m[1] == "since" {
			z.Since = t.Unix()
		} else if !z.Running {
			z.DoneAt = t.Unix()
		}
	}
	return z
}

// okState: a disk in one of these states does its job (spares wait as AVAIL).
func okState(s string) bool {
	switch s {
	case "ONLINE", "AVAIL", "INUSE", "":
		return true
	}
	return false
}

// goneState: the disk is not there (any more).
func goneState(d prox.ZDev) bool {
	return d.State == "UNAVAIL" || d.State == "REMOVED" || guidRe.MatchString(d.Name)
}

// devPath is what a missing disk was ("was /dev/disk/by-id/wwn-…-part1").
func devPath(d prox.ZDev) string {
	if strings.HasPrefix(d.Msg, "was ") {
		return strings.TrimSpace(strings.TrimPrefix(d.Msg, "was "))
	}
	return d.Name
}

// asNodeDisks turns the disk records of a server/node into the form matchDisk wants.
func asNodeDisks(list []DiskHealth) []prox.NodeDisk {
	out := make([]prox.NodeDisk, 0, len(list))
	for _, h := range list {
		out = append(out, prox.NodeDisk{DevPath: "/dev/" + strings.TrimPrefix(h.Disk, "/dev/"), Serial: h.Serial, WWN: h.WWN, Size: h.Size})
	}
	return out
}

// scanZPools reads the pools of a Backup Server or a node and records their state.
func (c *Core) scanZPools(ctx context.Context, src, host, node string, list func(context.Context) ([]prox.ZPool, error),
	status func(context.Context, string) (prox.ZPoolStatus, error), now time.Time) {
	pools, err := list(ctx)
	if err != nil {
		return // no rights (Sys.Audit) or no ZFS: keep the last known state
	}
	var disks, present []DiskHealth
	if all, err := store.List[DiskHealth](c.St, KindDiskHealth); err == nil {
		for _, h := range all {
			if h.Source == src && h.Node == node {
				disks = append(disks, h)
				if h.LastSeen >= now.Unix() {
					present = append(present, h)
				}
			}
		}
	}
	seen := map[string]bool{}
	for _, p := range pools {
		id := src + "/" + node + "/" + p.Name
		seen[id] = true // listed: it is there, even when its status cannot be read right now
		st, err := status(ctx, p.Name)
		if err != nil {
			continue // keep the last known state
		}
		var old ZPoolState
		had := c.St.Get(KindZPool, id, &old) == nil
		z := ZPoolState{ID: id, Source: src, Host: host, Node: node, Name: p.Name, Health: firstNonEmpty(st.State, p.Health),
			Size: int64(p.Size), Alloc: int64(p.Alloc), StatusText: st.Status, Action: st.Action, Errors: st.Errors, ScanText: st.Scan,
			Scan: ParseZScan(st.Scan), FirstSeen: old.FirstSeen, LastSeen: now.Unix(), LastScrub: old.LastScrub, ScrubWarned: old.ScrubWarned, Counts: old.Counts}
		if !had {
			z.FirstSeen = now.Unix()
		}
		if z.Scan.Kind == "scrub" && z.Scan.DoneAt > z.LastScrub && !z.Scan.Canceled {
			z.LastScrub = z.Scan.DoneAt
		}
		z.Devices = mapZDevs(st.Devices, disks, present)
		rateZPool(&z, now)
		c.zpoolEvents(old, had, &z, now)
		_ = c.St.Put(KindZPool, id, z)
	}
	// pools that are gone (destroyed or exported)
	if all, err := store.List[ZPoolState](c.St, KindZPool); err == nil {
		for _, z := range all {
			if z.Source == src && z.Node == node && !seen[z.ID] {
				_ = c.St.Delete(KindZPool, z.ID)
			}
		}
	}
}

func firstNonEmpty(a ...string) string {
	for _, s := range a {
		if s != "" {
			return s
		}
	}
	return ""
}

// mapZDevs links the leaves of the vdev tree to the disk records. A disk that is there is found
// by its name, its serial number or its WWN; a missing one only by serial number or WWN – its
// old name sdc may by now belong to another disk.
func mapZDevs(devs []prox.ZDev, disks, present []DiskHealth) []ZPoolDev {
	all, here := asNodeDisks(disks), asNodeDisks(present)
	out := make([]ZPoolDev, 0, len(devs))
	parents := []string{}
	for _, d := range devs {
		if d.Depth < len(parents) {
			parents = parents[:d.Depth]
		}
		zd := ZPoolDev{ZDev: d}
		for _, p := range parents {
			if strings.HasPrefix(p, "replacing-") || strings.HasPrefix(p, "spare-") {
				zd.InReplace = true
			}
		}
		parents = append(parents, d.Name)
		if !d.Leaf {
			zd.Bad = !okState(d.State)
			out = append(out, zd)
			continue
		}
		var nd prox.NodeDisk
		var ok bool
		if goneState(d) {
			nd, ok = matchDiskID(devPath(d), all)
		} else if nd, ok = matchDisk(d.Name, here); !ok {
			nd, ok = matchDiskID(d.Name, all)
		}
		if ok {
			for _, h := range disks {
				if "/dev/"+strings.TrimPrefix(h.Disk, "/dev/") != nd.DevPath || h.Serial != nd.Serial {
					continue
				}
				zd.DiskID, zd.Label, zd.Serial, zd.Size, zd.Smart = h.ID, DiskLabel(h), h.Serial, h.Size, h.Status
				for _, p := range present {
					if p.ID == h.ID {
						zd.Present, zd.Disk = true, strings.TrimPrefix(h.Disk, "/dev/")
					}
				}
				break
			}
		}
		zd.Bad = !okState(d.State) || d.Read+d.Write+d.Cksum > 0
		zd.Replace = !zd.InReplace && (zd.Bad || zd.Smart == "error")
		out = append(out, zd)
	}
	return out
}

func devName(d ZPoolDev) string {
	if d.Label != "" && d.Serial != "" {
		return d.Label + " (" + d.Serial + ")"
	}
	return devPath(d.ZDev)
}

// rateZPool sets status and problems.
func rateZPool(z *ZPoolState, now time.Time) {
	z.Status, z.Problems = "ok", []string{}
	bad := func(s, f string, a ...any) {
		z.Problems = append(z.Problems, fmt.Sprintf(f, a...))
		if s == "error" || z.Status == "ok" {
			z.Status = s
		}
	}
	var gone []string
	for _, d := range z.Devices {
		if d.Leaf && !okState(d.State) && !d.InReplace {
			gone = append(gone, devName(d)+" ist "+zStateText(d.State))
		}
	}
	switch z.Health {
	case "ONLINE":
	case "DEGRADED":
		msg := "Der Pool läuft eingeschränkt, ohne volle Redundanz."
		if len(gone) > 0 {
			msg += " " + strings.Join(gone, ", ") + "."
		}
		bad("error", "%s", msg)
	default:
		bad("error", "Der Pool ist %s – die Daten darauf sind nicht erreichbar.", zStateText(z.Health))
	}
	if dataErrors(z.Errors) {
		bad("error", "ZFS meldet beschädigte Daten: %s", z.Errors)
	}
	if z.Health == "ONLINE" {
		for _, d := range z.Devices {
			if d.Leaf && d.Read+d.Write+d.Cksum > 0 {
				bad("warning", "ZFS hat auf %s Fehler gezählt: %d beim Lesen, %d beim Schreiben, %d Prüfsummen.", devName(d), d.Read, d.Write, d.Cksum)
			}
		}
	}
	if due, since := scrubOverdue(*z, now); due {
		bad("warning", "Seit %s kein Scrub – nur dabei prüft ZFS alle Daten auf schleichende Fehler.", since)
	}
}

func dataErrors(s string) bool {
	return s != "" && !strings.HasPrefix(strings.ToLower(s), "no known data errors")
}

// scrubOverdue: no scrub within ScrubDue (since the last one, or since the appliance knows the
// pool). Not while a scrub or resilver runs, and not for a pool that is not ONLINE: that one
// has a bigger problem.
func scrubOverdue(z ZPoolState, now time.Time) (bool, string) {
	if z.Health != "ONLINE" || z.Scan.Running {
		return false, ""
	}
	ref, text := z.LastScrub, ""
	if ref > 0 {
		text = "dem " + time.Unix(ref, 0).Format("02.01.2006")
	} else {
		ref, text = z.FirstSeen, "die Appliance den Pool kennt ("+time.Unix(z.FirstSeen, 0).Format("02.01.2006")+")"
	}
	return ref > 0 && now.Sub(time.Unix(ref, 0)) > ScrubDue, text
}

func zStateText(s string) string {
	switch s {
	case "DEGRADED":
		return "eingeschränkt"
	case "FAULTED":
		return "ausgefallen (FAULTED)"
	case "UNAVAIL":
		return "nicht erreichbar (UNAVAIL)"
	case "REMOVED":
		return "entfernt (REMOVED)"
	case "OFFLINE":
		return "offline genommen"
	case "SUSPENDED":
		return "angehalten (SUSPENDED)"
	}
	return s
}

// zpoolEvents reports what changed for the worse – and the way back – and remembers what it
// reported in z.
func (c *Core) zpoolEvents(old ZPoolState, had bool, z *ZPoolState, now time.Time) {
	facts := []notify.Fact{{Label: "Server", Value: z.Host}, {Label: "Pool", Value: z.Name}, {Label: "Zustand", Value: z.Health}}
	det := func(status string) *notify.Details {
		return &notify.Details{Status: status, Link: "/festplatten", Facts: facts}
	}
	switch {
	case z.Health != "ONLINE" && (!had || old.Health == "ONLINE"):
		title := "ZFS-Pool eingeschränkt: " + z.Name
		if z.Health != "DEGRADED" {
			title = "ZFS-Pool ausgefallen: " + z.Name
		}
		body := strings.Join(z.Problems, " ") + " Fällt jetzt noch eine Platte aus, sind die Daten verloren. Unter Festplatten führt „Platte tauschen“ Schritt für Schritt durch den Tausch."
		c.EventDetails("critical", z.Host, title, body, det("error"))
	case z.Health == "ONLINE" && had && old.Health != "" && old.Health != "ONLINE":
		c.EventDetails("info", z.Host, "ZFS-Pool wieder vollständig: "+z.Name,
			"Alle Platten sind wieder dabei. Zur Kontrolle einmal einen Scrub laufen lassen: zpool scrub "+z.Name, det("ok"))
		z.ScrubWarned = true // this message already asks for the scrub
	}
	if dataErrors(z.Errors) && !dataErrors(old.Errors) {
		c.EventDetails("critical", z.Host, "ZFS meldet beschädigte Daten: "+z.Name, z.Errors+" – „zpool status -v "+z.Name+"“ nennt die betroffenen Dateien.", det("error"))
	}
	// error counters that grew on a pool that is otherwise fine
	counts := map[string]int64{}
	for _, d := range z.Devices {
		if d.Leaf {
			counts[d.Name] = d.Read + d.Write + d.Cksum
		}
	}
	if z.Health == "ONLINE" && had {
		for _, d := range z.Devices {
			if d.Leaf && counts[d.Name] > old.Counts[d.Name] {
				c.EventDetails("warning", z.Host, "ZFS zählt Fehler auf "+devName(d),
					fmt.Sprintf("Pool %s: %d beim Lesen, %d beim Schreiben, %d Prüfsummen. Wächst die Zahl weiter, die Platte tauschen.", z.Name, d.Read, d.Write, d.Cksum), det("warning"))
				break
			}
		}
	}
	z.Counts = counts
	// scrub overdue: once, until a scrub ran again
	due, since := scrubOverdue(*z, now)
	if due && !z.ScrubWarned {
		c.EventDetails("warning", z.Host, "ZFS-Pool ohne Scrub: "+z.Name,
			"Seit "+since+" lief kein Scrub. Läuft der monatliche Scrub (Cron-Job von zfsutils-linux)? Von Hand: zpool scrub "+z.Name, det("warning"))
	}
	z.ScrubWarned = due
}

// ZPools lists the known pools of the configured servers and clusters, problems first.
func (c *Core) ZPools() []ZPoolState {
	if !c.DiskWatchSettings().Internal {
		return []ZPoolState{}
	}
	sources := map[string]bool{}
	if list, err := c.Servers(); err == nil {
		for _, s := range list {
			sources["pbs:"+s.ID] = true
		}
	}
	if list, err := c.Clusters(); err == nil {
		for _, cl := range list {
			sources["pve:"+cl.ID] = true
		}
	}
	all, _ := store.List[ZPoolState](c.St, KindZPool)
	out := make([]ZPoolState, 0, len(all))
	for _, z := range all {
		if !sources[z.Source] {
			continue
		}
		if z.Problems == nil {
			z.Problems = []string{}
		}
		if z.Devices == nil {
			z.Devices = []ZPoolDev{}
		}
		out = append(out, z)
	}
	rank := map[string]int{"error": 0, "warning": 1, "ok": 2}
	sort.SliceStable(out, func(i, j int) bool {
		if rank[out[i].Status] != rank[out[j].Status] {
			return rank[out[i].Status] < rank[out[j].Status]
		}
		if out[i].Host != out[j].Host {
			return out[i].Host < out[j].Host
		}
		return out[i].Name < out[j].Name
	})
	return out
}

// ---- guided replacement ----

// ZReplace is everything needed to replace one disk of a pool.
type ZReplace struct {
	Pool       string       `json:"pool"`
	PoolID     string       `json:"pool_id"`
	Host       string       `json:"host"`
	Kind       string       `json:"kind"` // pbs or pve
	Local      bool         `json:"local"`
	Address    string       `json:"address"` // host:port of the web interface with the shell
	Old        ZPoolDev     `json:"old"`
	OldIdent   string       `json:"old_ident"` // what zpool wants: the GUID of a missing disk or its name
	Offline    string       `json:"offline,omitempty"`
	Candidates []ZCandidate `json:"candidates"`
	Scrub      string       `json:"scrub"`
	CanWipe    bool         `json:"can_wipe"`
	Resilver   *ZScan       `json:"resilver,omitempty"`
	server     PBSServer
}

// ZCandidate is a disk that could take the place of the old one.
type ZCandidate struct {
	Name     string `json:"name"` // sdd
	Label    string `json:"label"`
	Serial   string `json:"serial"`
	Size     int64  `json:"size"`
	Type     string `json:"type"`
	Empty    bool   `json:"empty"`
	Content  string `json:"content,omitempty"` // what is on it
	TooSmall bool   `json:"too_small"`
	ByID     string `json:"by_id"`
	Stable   bool   `json:"stable"` // by-id name (false: /dev/sdX, which can change)
	Command  string `json:"command"`
	Wipe     string `json:"wipe"` // the command to clear it in the shell
}

// ErrNoSuchDev is returned for a pool or disk that is not (any longer) known.
var ErrNoSuchDev = errors.New("Pool oder Platte nicht gefunden – bitte die Seite neu laden.")

func shellArg(s string) string {
	if safeShellRe.MatchString(s) {
		return s
	}
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

// byIDPath is the stable name of a disk: /dev/disk/by-id/wwn-0x… (SATA/SAS) or nvme-eui.… .
func byIDPath(name, wwn string) (string, bool) {
	w := strings.ToLower(strings.TrimSpace(wwn))
	switch {
	case strings.HasPrefix(w, "0x"):
		return "/dev/disk/by-id/wwn-" + w, true
	case strings.HasPrefix(w, "eui.") || strings.HasPrefix(w, "nvme."):
		return "/dev/disk/by-id/nvme-" + w, true
	}
	return "/dev/" + strings.TrimPrefix(name, "/dev/"), false
}

type zCand struct {
	name, serial, wwn, vendor, model, typ, used string
	size                                        int64
	busy                                        bool
	uuids                                       []string
}

// ZReplaceInfo finds the disk to replace and the disks that could take its place (read live).
func (c *Core) ZReplaceInfo(ctx context.Context, poolID, dev string) (ZReplace, error) {
	var z ZPoolState
	if err := c.St.Get(KindZPool, poolID, &z); err != nil {
		return ZReplace{}, ErrNoSuchDev
	}
	r := ZReplace{Pool: z.Name, PoolID: z.ID, Host: z.Host, Scrub: "zpool scrub " + shellArg(z.Name), Candidates: []ZCandidate{}}
	found := false
	for _, d := range z.Devices {
		if d.Leaf && d.Name == dev {
			r.Old, found = d, true
		}
	}
	if !found {
		return r, ErrNoSuchDev
	}
	r.OldIdent = r.Old.Name
	if !goneState(r.Old.ZDev) && r.Old.State != "OFFLINE" {
		r.Offline = "zpool offline " + shellArg(z.Name) + " " + shellArg(r.OldIdent)
	}
	if z.Scan.Kind == "resilver" && z.Scan.Running {
		s := z.Scan
		r.Resilver = &s
	}
	var list []zCand
	switch {
	case strings.HasPrefix(z.Source, "pbs:"):
		s, err := c.Server(strings.TrimPrefix(z.Source, "pbs:"))
		if err != nil {
			return r, ErrNoSuchDev
		}
		r.Kind, r.Local, r.CanWipe, r.server = "pbs", s.Local, true, s
		r.Address = fmt.Sprintf("%s:%d", s.Host, portOr(s.Port, 8007))
		disks, err := c.PBSClient(s).Disks(ctx)
		if err != nil {
			return r, err
		}
		for _, d := range disks {
			x := zCand{name: d.Name, serial: strings.TrimSpace(d.Serial), wwn: d.WWN, vendor: d.Vendor, model: d.Model, typ: d.DiskType, used: d.Used, size: d.Size}
			for _, p := range d.Partitions {
				switch strings.ToLower(p.Used) {
				case "mounted", "zfs", "lvm", "device-mapper", "efi", "bios":
					x.busy = true // in use, or the system disk
				}
				if p.Mounted {
					x.busy = true
				}
				if p.UUID != "" {
					x.uuids = append(x.uuids, strings.ToLower(p.UUID))
				}
			}
			list = append(list, x)
		}
	case strings.HasPrefix(z.Source, "pve:"):
		cl, err := c.Cluster(strings.TrimPrefix(z.Source, "pve:"))
		if err != nil {
			return r, ErrNoSuchDev
		}
		r.Kind = "pve"
		r.Address = fmt.Sprintf("%s:%d", cl.Host, portOr(cl.Port, 8006))
		disks, err := c.PVEClient(cl).NodeDisks(ctx, z.Node)
		if err != nil {
			return r, err
		}
		for _, d := range disks {
			used := strings.ToLower(d.Used)
			if used == "" {
				used = "unused"
			}
			list = append(list, zCand{name: strings.TrimPrefix(d.DevPath, "/dev/"), serial: strings.TrimSpace(d.Serial), wwn: d.WWN, vendor: d.Vendor, model: d.Model, typ: d.Type, used: used, size: d.Size})
		}
	default:
		return r, ErrNoSuchDev
	}
	uses := c.diskUses(ctx)
	// disks of any pool of this server/node are taken
	inPool := map[string]bool{}
	if pools, err := store.List[ZPoolState](c.St, KindZPool); err == nil {
		for _, p := range pools {
			if p.Source != z.Source || p.Node != z.Node {
				continue
			}
			for _, d := range p.Devices {
				if d.Serial != "" {
					inPool[d.Serial] = true
				}
			}
		}
	}
	// a pool of real disks gets a real disk (the virtual system disk of a VM is no candidate)
	oldVirtual := r.Old.Label != "" && isVirtualDisk("", r.Old.Label)
	for _, x := range list {
		if x.busy || x.typ == "usb" || (x.serial != "" && inPool[x.serial]) || (r.Old.Label != "" && isVirtualDisk(x.vendor, x.model) != oldVirtual) {
			continue
		}
		mine := false
		for _, u := range x.uuids {
			if _, ok := uses[u]; ok {
				mine = true
			}
		}
		if mine {
			continue // a rotation or archive disk that is not mounted right now
		}
		content := ""
		switch x.used {
		case "unused":
		case "filesystem":
			content = "Reste eines Dateisystems oder RAID-Controllers"
		case "partitions", "partition":
			content = "Partitionen"
		default:
			continue // ZFS, LVM, mounted, BIOS boot …: in use
		}
		byID, stable := byIDPath(x.name, x.wwn)
		cd := ZCandidate{Name: x.name, Label: DiskLabel(DiskHealth{Vendor: x.vendor, Model: x.model, Disk: x.name}), Serial: x.serial, Size: x.size, Type: x.typ,
			Empty: content == "", Content: content, TooSmall: r.Old.Size > 0 && x.size < r.Old.Size, ByID: byID, Stable: stable}
		cd.Command = "zpool replace " + shellArg(z.Name) + " " + shellArg(r.OldIdent) + " " + shellArg(byID)
		cd.Wipe = "wipefs -a " + shellArg(byID)
		r.Candidates = append(r.Candidates, cd)
	}
	sort.SliceStable(r.Candidates, func(i, j int) bool { return r.Candidates[i].Name < r.Candidates[j].Name })
	return r, nil
}

func portOr(p, def int) int {
	if p == 0 {
		return def
	}
	return p
}

// WipeForReplace clears a disk of a Backup Server that should take the place of a pool disk.
// The disk must still be a candidate (unused by pools, mounts, rotation and archive) and carry
// the serial number the user saw, so a renamed sdX never hits another disk.
func (c *Core) WipeForReplace(ctx context.Context, poolID, dev, disk, serial string) (ZReplace, error) {
	r, err := c.ZReplaceInfo(ctx, poolID, dev)
	if err != nil {
		return r, err
	}
	if r.Kind != "pbs" {
		return r, errors.New("Platten leert die Appliance nur auf Backup-Servern – auf Proxmox VE den Befehl in der Shell ausführen.")
	}
	for _, cd := range r.Candidates {
		if cd.Name != disk {
			continue
		}
		if serial == "" || cd.Serial != serial {
			return r, errors.New("Unter diesem Namen steckt inzwischen eine andere Platte – bitte neu suchen und noch einmal auswählen.")
		}
		if cd.Empty {
			return r, nil
		}
		if err := c.PBSClient(r.server).WipeDisk(ctx, disk); err != nil {
			return r, err
		}
		c.Record("info", r.Host, "Platte geleert: "+cd.Label+" ("+cd.Serial+")", "Für den Tausch im ZFS-Pool "+r.Pool+" vorbereitet.")
		return c.ZReplaceInfo(ctx, poolID, dev)
	}
	return r, errors.New("Diese Platte kommt für den Tausch nicht (mehr) in Frage – bitte neu suchen.")
}
