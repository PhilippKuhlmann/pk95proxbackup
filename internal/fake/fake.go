// Package fake simulates Proxmox Backup Server and Proxmox VE for the demo mode
// (PK95PB_DEMO=1) and the tests: TLS servers with the API subset the appliance uses.
package fake

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/outbound"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/shares"
	appstore "pk95proxbackup/internal/store"
)

const gib = int64(1) << 30

// ---- shared task bookkeeping ----

type task struct {
	UPID   string
	Node   string
	Type   string
	ID     string
	User   string
	Start  int64
	End    int64
	Status string
	Log    []string
	Dur    time.Duration
}

type tasks struct {
	mu   sync.Mutex
	list []*task
	n    int
}

func (t *tasks) start(node, typ, id string, dur time.Duration, lines []string, done func() (string, []string)) string {
	t.mu.Lock()
	t.n++
	upid := fmt.Sprintf("UPID:%s:%08X:%08X:%08X:%s:%s:root@pam:", node, 1000+t.n, t.n, time.Now().Unix(), typ, id)
	tk := &task{UPID: upid, Node: node, Type: typ, ID: id, User: "root@pam!pk95proxbackup", Start: time.Now().Unix(), Log: lines, Dur: dur}
	t.list = append(t.list, tk)
	t.mu.Unlock()
	go func() {
		time.Sleep(dur)
		t.mu.Lock()
		aborted := tk.End != 0
		t.mu.Unlock()
		if aborted {
			return
		}
		status, more := "OK", []string(nil)
		if done != nil {
			status, more = done()
		}
		t.mu.Lock()
		tk.Log = append(tk.Log, more...)
		tk.Log = append(tk.Log, "TASK "+status)
		tk.End = time.Now().Unix()
		tk.Status = status
		t.mu.Unlock()
	}()
	return upid
}

// stop aborts a running task like Proxmox does.
func (t *tasks) stop(upid string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, x := range t.list {
		if x.UPID == upid && x.End == 0 {
			x.End, x.Status = time.Now().Unix(), "task aborted"
			x.Log = append(x.Log, "received abort request ...", "TASK ERROR: task aborted")
			return true
		}
	}
	return false
}

func (t *tasks) get(upid string) *task {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, x := range t.list {
		if x.UPID == upid {
			cp := *x
			return &cp
		}
	}
	return nil
}

func (t *tasks) recent(limit int) []*task {
	t.mu.Lock()
	defer t.mu.Unlock()
	out := []*task{}
	for i := len(t.list) - 1; i >= 0 && len(out) < limit; i-- {
		cp := *t.list[i]
		out = append(out, &cp)
	}
	return out
}

// seedLog adds a finished task with its log.
func (t *tasks) seedLog(node, typ, id, status string, start time.Time, dur time.Duration, log []string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.n++
	upid := fmt.Sprintf("UPID:%s:%08X:%08X:%08X:%s:%s:root@pam:", node, 1000+t.n, t.n, start.Unix(), typ, strings.ReplaceAll(id, "/", "-"))
	t.list = append(t.list, &task{UPID: upid, Node: node, Type: typ, ID: id, User: "root@pam", Start: start.Unix(),
		End: start.Add(dur).Unix(), Status: status, Log: append(log, "TASK "+status)})
}

func (t *tasks) seed(node, typ, id, status string, start time.Time, dur time.Duration) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.n++
	upid := fmt.Sprintf("UPID:%s:%08X:%08X:%08X:%s:%s:root@pam:", node, 1000+t.n, t.n, start.Unix(), typ, id)
	t.list = append(t.list, &task{UPID: upid, Node: node, Type: typ, ID: id, User: "root@pam", Start: start.Unix(),
		End: start.Add(dur).Unix(), Status: status, Log: []string{"starting " + typ + " " + id, "TASK " + status}})
}

func taskStatus(w http.ResponseWriter, tk *task) {
	if tk == nil {
		apiErr(w, 404, "no such task")
		return
	}
	st := map[string]any{"status": "running", "type": tk.Type, "id": tk.ID, "starttime": tk.Start, "upid": tk.UPID}
	if tk.End != 0 {
		st["status"] = "stopped"
		st["exitstatus"] = tk.Status
	}
	data(w, st)
}

// taskLog answers GET …/tasks/{upid}/log; start and limit page through it like PBS/PVE.
func taskLog(w http.ResponseWriter, tk *task, f url.Values) {
	if tk == nil {
		apiErr(w, 404, "no such task")
		return
	}
	log := append([]string(nil), tk.Log...)
	if tk.End == 0 && tk.Dur > 0 {
		// Running: report progress the way the real servers log it.
		pct := float64(time.Since(time.Unix(tk.Start, 0))) / float64(tk.Dur) * 100
		if pct > 99 {
			pct = 99
		}
		switch tk.Type {
		case "syncjob", "verify":
			log = append(log, fmt.Sprintf("percentage done: %.2f%% (%d/5 groups)", pct, int(pct/20)))
		case "garbage_collection":
			log = append(log, fmt.Sprintf("marked %d%% (%d of 40 index files)", int(pct), int(pct*0.4)))
		case "vzdump":
			log = append(log, fmt.Sprintf("INFO: %3d%% (%.1f GiB of 32.0 GiB) in %ds, read: 412 MiB/s", int(pct), pct*0.32, int(time.Since(time.Unix(tk.Start, 0)).Seconds())))
		case "qmrestore", "vzrestore":
			log = append(log, fmt.Sprintf("progress %d%% (read %.1f GiB of 32.0 GiB, zeroes = 3%%)", int(pct), pct*0.32))
		}
	}
	start, limit := atoi(f.Get("start")), atoi(f.Get("limit"))
	if limit <= 0 {
		limit = len(log) // lenient: callers that do not page get everything
	}
	lines := []map[string]any{}
	for i, l := range log {
		if i >= start && i < start+limit {
			lines = append(lines, map[string]any{"n": i + 1, "t": l})
		}
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"data": lines, "total": len(log)})
}

func data(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"data": v})
}

func apiErr(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"data": nil, "message": msg})
}

func form(r *http.Request) url.Values {
	_ = r.ParseForm()
	return r.Form
}

func boolv(v string) bool { return v == "1" || v == "true" }

func atoi(s string) int { n, _ := strconv.Atoi(s); return n }

// Writes counts the requests to the simulated servers that are not just reads (tests).
var Writes atomic.Int64

func startTLS(h http.Handler) (*httptest.Server, string) {
	s := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			Writes.Add(1)
		}
		h.ServeHTTP(w, r)
	}))
	s.StartTLS()
	sum := sha256.Sum256(s.Certificate().Raw)
	return s, prox.FormatFingerprint(fmt.Sprintf("%x", sum[:]))
}

// ---- demo setup ----

// Servers are the simulated servers of the last Setup (for tests).
type Servers struct {
	Microsoft      *Microsoft
	Local, Offsite *PBS
	PVE            *PVE
	GitHub         *GitHub
	Linux          *LinuxHosts
}

// Current holds the servers of the last Setup.
var Current Servers

// world are the names and addresses that differ between the demo for development and the
// public demo (see public.go).
type world struct {
	public                             bool
	cluster, clusterID, office, copyOf string   // names of the connections
	applianceIP, officeIP              string   // where Proxmox VE reaches the Backup Servers
	nodeIPs                            []string // pve1, pve2
	share, shareSource                 string
	handbook                           core.HandbookSettings
}

var devWorld = world{
	cluster: "Cluster Zuhause", clusterID: "zuhause", office: "PBS Büro (extern)", copyOf: "Kopie von Zuhause",
	applianceIP: "192.168.10.20", officeIP: "10.20.0.5", nodeIPs: []string{"192.168.10.11", "192.168.10.12"},
	share: "Synology NAS", shareSource: "192.168.10.5:/volume1/pbs",
	handbook: core.HandbookSettings{
		Contacts: "IT-Service Beispiel GmbH – Hotline 0123 456789 (rund um die Uhr)\nAnsprechpartnerin im Haus: Anna Beispiel, 0170 1234567",
		Order:    "1. 100 dc01 – Anmeldung und DNS\n2. 101 sql01 – Warenwirtschaft\n3. 102 nextcloud – Dateien\n4. alles Übrige",
		Notes:    "Wechselplatten: Platte A im Tresor Büro, Platte B nimmt Frau Beispiel mit nach Hause.\nUmschlag mit Wiederherstellungs-Passwort und Papierschlüssel: Bankschließfach Sparkasse."},
}

// Setup starts the simulated servers and registers them (once) in the store.
func Setup(c *core.Core) (func(), error) { return setup(c, devWorld) }

func setup(c *core.Core, w world) (func(), error) {
	local := NewPBS("pbs-appliance", 120*gib)
	local.AddStore("backup", "/mnt/datastore/backup", "", 2000*gib, 0)
	local.AddStore("nas-backup", "/mnt/pk95/nas/nas-backup", "", 4000*gib, 0)
	local.AddStore("usb-a", "usb-a", "3f1c2a9e-0d5b-4f7e-9a61-2c8d1e5b7a10", 1800*gib, 0)
	local.AddStore("usb-b", "usb-b", "8b2e4c71-6a3d-4e2f-b0c9-5d7a1f3e9c22", 1800*gib, 0)
	local.AddDisk("sdb", "QEMU", "QEMU HARDDISK", "hdd", 2048*gib, "filesystem", "")
	local.AddDisk("sdc", "WD", "Elements 2620", "usb", 1863*gib, "filesystem", "3f1c2a9e-0d5b-4f7e-9a61-2c8d1e5b7a10")
	local.AddDisk("sdd", "Seagate", "Expansion HDD", "usb", 3726*gib, "unused", "")
	local.SetMounted("usb-a", true)
	// A disk from another customer's appliance (to be read in).
	local.AddDisk("sde", "Intenso", "External USB 3.0", "usb", 932*gib, "filesystem", "5d2a7c14-91e3-4b8f-a6d0-7e3c2b1f9a44")
	{
		var snaps []prox.Snapshot
		for d := 1; d <= 3; d++ {
			t := time.Now().AddDate(0, 0, -30*d).Unix()
			for _, g := range []struct {
				typ, id string
				gb      int64
			}{{"vm", "200", 90}, {"vm", "201", 45}, {"ct", "210", 6}} {
				snaps = append(snaps, prox.Snapshot{Type: g.typ, ID: g.id, Time: t + int64(len(g.id)), Size: g.gb * gib})
			}
		}
		local.AddForeign("5d2a7c14-91e3-4b8f-a6d0-7e3c2b1f9a44", "usb-montag", snaps)
	}

	offsite := NewPBS("pbs-buero", 64*gib)
	offsite.AddStore("offsite", "/mnt/datastore/offsite", "", 3440*gib, 0) // ext4 on the 3500 GiB disk sdb
	// The office PBS runs as VM 130 on pve2 (system and datastore disk on the ZFS pool there).
	offsite.AddDisk("sda", "QEMU", "QEMU HARDDISK", "hdd", 32*gib, "filesystem", "")
	offsite.AddDisk("sdb", "QEMU", "QEMU HARDDISK", "hdd", 3500*gib, "filesystem", "")
	if SeedHistory {
		DemoZFS(offsite)
	}

	pve := NewPVE([]string{"pve1", "pve2"})
	pve.cluster, pve.ips = w.clusterID, w.nodeIPs
	pve.OnBackup = local.BackupOnto
	pve.NoPrivs = PVENoPrivs
	pve.AddGuest(100, "dc01", "pve1", "qemu", "running")
	pve.AddGuest(101, "fileserver", "pve1", "qemu", "running")
	pve.AddGuest(102, "nextcloud", "pve2", "qemu", "running")
	pve.AddGuest(110, "pihole", "pve2", "lxc", "running")
	pve.AddGuest(111, "homeassistant", "pve1", "qemu", "running")
	pve.AddGuest(112, "test-win11", "pve2", "qemu", "stopped")
	pve.AddGuest(120, "pk95proxbackup", "pve1", "qemu", "running")
	pve.SetSMBIOS(120, "6b0f6f6e-3c55-4e2b-9d0e-3a7c95b0f120")
	pve.usb["pve1"] = []prox.USBDevice{
		{BusNum: 2, DevNum: 3, Port: 1, USBPath: "1", VendID: "1058", ProdID: "2620", Manufacturer: "Western Digital", Product: "Elements 2620", Speed: "5000"},
		{BusNum: 2, DevNum: 4, Port: 2, USBPath: "2", VendID: "0bc2", ProdID: "2322", Manufacturer: "Seagate", Product: "Expansion HDD", Speed: "5000"},
		{BusNum: 1, DevNum: 2, Port: 3, USBPath: "3", VendID: "046d", ProdID: "c52b", Manufacturer: "Logitech", Product: "USB Receiver", Speed: "12"},
	}
	// history: backups of all guests on "backup"
	now := time.Now()
	newest := 0 // day of the newest backup: today once 21:00 has passed
	if time.Date(now.Year(), now.Month(), now.Day(), 21, 0, 0, 0, now.Location()).After(now) {
		newest = 1
	}
	for d := 13; d >= 0; d-- {
		t := time.Date(now.Year(), now.Month(), now.Day()-d, 21, 0, 0, 0, now.Location())
		if t.After(now) {
			continue
		}
		for _, g := range []struct {
			id  int
			typ string
			gb  int64
		}{{100, "vm", 60}, {101, "vm", 420}, {102, "vm", 180}, {110, "ct", 4}, {111, "vm", 32}} {
			bt := t.Add(time.Duration(g.id%10) * time.Minute)
			local.AddSnapshot("backup", g.typ, strconv.Itoa(g.id), bt.Unix(), g.gb*gib)
			// New data per backup: about 2 % of the guest, varying a little from day to day.
			upload := g.gb*gib/50 + int64(d%4)*g.gb*gib/400
			if g.id == 102 && d == newest {
				upload = 74 * gib // the newest backup of VM 102 is unusual (ransomware-like)
			}
			local.AddBackupTask("backup", g.typ, strconv.Itoa(g.id), bt, g.gb*gib, upload)
		}
	}
	for _, sn := range local.snapshotsOf("backup") {
		if sn.Time > now.AddDate(0, 0, -6).Unix() {
			offsite.AddSnapshot("offsite", sn.Type, sn.ID, sn.Time, sn.Size)
		}
		if sn.Time < now.AddDate(0, 0, -1).Unix() {
			local.AddSnapshot("usb-a", sn.Type, sn.ID, sn.Time, sn.Size)
		}
		if sn.Time < now.AddDate(0, 0, -2).Unix() {
			local.AddSnapshot("usb-b", sn.Type, sn.ID, sn.Time, sn.Size)
		}
	}
	local.usedExtra["backup"] = 0
	// usage history: the NAS fills up within weeks, the local store in months
	local.stores["nas-backup"].growth = 25 * gib
	local.usedExtra["nas-backup"] = 3300 * gib
	local.stores["backup"].growth = 3 * gib
	// Monthly backups kept by the retention: the last of each of the previous months.
	for m := 1; m <= 5; m++ {
		last := time.Date(now.Year(), now.Month()-time.Month(m)+1, 0, 21, 0, 0, 0, now.Location())
		local.AddSnapshot("backup", "vm", "100", last.Unix(), 60*gib)
		local.AddSnapshot("backup", "ct", "110", last.Add(10*time.Minute).Unix(), 4*gib)
	}
	// Guests that no connected Proxmox VE knows any more (deleted or another cluster).
	local.AddSnapshot("backup", "vm", "250", now.AddDate(0, 0, -40).Unix(), 120*gib)
	local.AddSnapshot("backup", "ct", "251", now.AddDate(0, 0, -35).Unix(), 6*gib)
	for i, sn := range local.stores["backup"].snaps {
		if name := map[string]string{"250": "alt-fileserver", "251": "alter-mailserver"}[sn.ID]; name != "" {
			local.stores["backup"].snaps[i].Comment = name
		}
	}
	// Twelve nights of the backup job on both nodes (one with a failed guest), the copy to the
	// office at 03:00 (once without connection) and the rotation disks in turn.
	guestsOn := map[string][][3]string{"pve1": {{"100", "qemu", "dc01"}, {"101", "qemu", "fileserver"}, {"111", "qemu", "homeassistant"}},
		"pve2": {{"102", "qemu", "nextcloud"}, {"110", "lxc", "pihole"}}}
	for i := 1; i <= 12; i++ {
		t := time.Date(now.Year(), now.Month(), now.Day()-i, 21, 0, 0, 0, now.Location())
		for _, node := range []string{"pve1", "pve2"} {
			lines := []string{"INFO: starting new backup job: vzdump --all 1 --exclude 112,120,130 --storage pbs-appliance --mode snapshot --notes-template '{{guestname}}'"}
			status := "OK"
			for k, g := range guestsOn[node] {
				lines = append(lines, "INFO: Starting Backup of VM "+g[0]+" ("+g[1]+")", "INFO: VM Name: "+g[2])
				if node == "pve2" && i == 4 && k == 0 {
					lines = append(lines, "ERROR: Backup of VM 102 failed - job failed with err -5 - Input/output error")
					status = "job errors"
					continue
				}
				// what the backup read and how fast; homeassistant got much slower the last two nights
				gib := float64(8+atoi(g[0])%5) + 0.2
				speed := 180.0 + float64(atoi(g[0])%3)*25
				if g[0] == "111" && i <= 2 {
					speed = 38
				}
				secs := int(gib*1024/speed) + 1
				if g[1] == "lxc" {
					lines = append(lines, fmt.Sprintf("INFO: root.pxar: had to backup 312.4 MiB of %.1f GiB (compressed 120.1 MiB) in %d.20s", gib, secs),
						fmt.Sprintf("INFO: root.pxar: average backup speed: %.2f MiB/s", speed))
				} else if i == 12 {
					// the oldest night read the disks in full (new dirty bitmap): zeros are known
					secs = int(64*1024/speed) + 1
					lines = append(lines, "INFO: backup is sparse: 29.50 GiB (46%) total zero data",
						fmt.Sprintf("INFO: transferred 64.00 GiB in %d seconds (%.1f MiB/s)", secs, speed))
				} else {
					lines = append(lines, fmt.Sprintf("INFO: using fast incremental mode (dirty-bitmap), %.2f GiB dirty of 64.0 GiB total", gib),
						fmt.Sprintf("INFO: transferred %.2f GiB in %d seconds (%.1f MiB/s)", gib, secs, speed))
				}
				d := secs + 8 + k
				lines = append(lines, fmt.Sprintf("INFO: Finished Backup of VM %s (%02d:%02d:%02d)", g[0], d/3600, d%3600/60, d%60))
			}
			pve.tasks.seedLog(node, "vzdump", "", status, t.Add(time.Duration(map[string]int{"pve1": 0, "pve2": 7}[node])*time.Second), 42*time.Minute, lines)
		}
		local.tasks.seed("pbs-appliance", "garbage_collection", "backup", "OK", t.Add(3*time.Hour), 9*time.Minute)
		sync := "OK"
		if i == 7 {
			sync = "connection error: connection timed out"
		}
		local.tasks.seed("pbs-appliance", "syncjob", "pk95-buero:offsite:backup::pk95-sync-offsite", sync, t.Add(6*time.Hour), 14*time.Minute)
		offsite.tasks.seed("pbs-buero", "syncjob", "pk95-local:backup:offsite::pk95-sync-home", sync, t.Add(6*time.Hour), 16*time.Minute)
		disk := map[bool]string{true: "pk95r-demo-a1", false: "pk95r-demo-b2"}[t.Day()%2 == 0]
		local.tasks.seed("pbs-appliance", "syncjob", "-:backup:usb-"+map[bool]string{true: "a", false: "b"}[t.Day()%2 == 0]+"::"+disk, "OK", t.Add(90*time.Minute), 18*time.Minute)
	}
	// A backup of VM 112 started by hand failed about 20 hours ago – kept 4 hours away from the
	// nightly run at 21:00, or it would count as a part of that run.
	failed := now.Add(-20 * time.Hour)
	night := time.Date(failed.Year(), failed.Month(), failed.Day(), 21, 0, 0, 0, failed.Location())
	if failed.Hour() < 12 {
		night = night.AddDate(0, 0, -1)
	}
	if d := failed.Sub(night); d > -4*time.Hour && d < 4*time.Hour {
		failed = night.Add(4 * time.Hour)
	}
	pve.tasks.seed("pve2", "vzdump", "112", "ERROR: VM 112 - unable to find configuration file", failed, time.Minute)
	// Two failed verifications: on "backup" only a snapshot the retention removed meanwhile
	// (harmless), on "offsite" a backup of VM 101 whose data is damaged.
	seedVerify := func(p *PBS, typ, id, store string, start time.Time, items [][2]string) {
		stamp := func(t time.Time, l string) string { return t.Format(time.RFC3339) + ": " + l }
		log := []string{stamp(start, "verify datastore "+store), stamp(start, "found 5 groups")}
		var failed []string
		for _, it := range items {
			log = append(log, stamp(start, "verify "+store+":"+it[0]+it[1]))
			if it[1] == "" {
				log = append(log, stamp(start, "  check drive-scsi0.img.fidx"), stamp(start, "  can't verify chunk, load failed - store '"+store+"', unable to load chunk '4e1c…' - No such file or directory (os error 2)"),
					stamp(start, "  verified 3021.40/9216.00 MiB in 41.10 seconds, speed 73.51/224.23 MiB/s (1 errors)"))
			}
			failed = append(failed, it[0])
		}
		log = append(log, stamp(start, "Failed to verify the following snapshots/groups:"))
		for _, f := range failed {
			log = append(log, stamp(start, "\t"+f))
		}
		p.tasks.seedLog(p.node, typ, id, "verification failed - please check the log for details", start, 40*time.Minute, log)
	}
	gone := time.Date(now.Year(), now.Month(), now.Day()-40, 21, 0, 16, 0, time.UTC).Format("2006-01-02T15:04:05Z")
	seedVerify(local, "verificationjob", "backup:pk95-verify-backup", "backup", now.Add(-3*time.Hour),
		[][2]string{{"ct/110/" + gone, " - manifest load error: unable to load blob '\"/mnt/datastore/backup/ct/110/" + gone + "/index.json.blob\"' - No such file or directory (os error 2)"}})
	bad := time.Date(now.Year(), now.Month(), now.Day()-2, 21, 1, 0, 0, now.Location()).UTC().Format("2006-01-02T15:04:05Z")
	seedVerify(offsite, "verify", "offsite", "offsite", now.Add(-5*time.Hour), [][2]string{{"vm/101/" + bad, ""}})
	local.tasks.seed("pbs-appliance", "syncjob", "pk95r-demo-a1:backup:usb-a", "OK", now.Add(-26*time.Hour), 18*time.Minute)

	// Software: the appliance is current; the office server was upgraded but not restarted.
	upd := []prox.AptPackage{{Package: "tzdata", OldVersion: "2026c-0+deb13u1", Version: "2026f-0+deb13u1"}, {Package: "apt", OldVersion: "3.0.3", Version: "3.0.4"},
		{Package: "proxmox-kernel-7.0.14-28-pve-signed", Version: "7.0.14-28"}}
	local.SetPackages("4.2.10", "4.2.10-1", "", "7.0.14-26", []string{"7.0.14-26", "6.14.11-9"}, upd)
	offsite.SetPackages("4.2.6", "4.2.10-1", "", "7.0.14-17", []string{"7.0.14-26", "7.0.14-17"},
		[]prox.AptPackage{{Package: "openssl", OldVersion: "3.5.1-1", Version: "3.5.4-1"}, {Package: "libssl3t64", OldVersion: "3.5.1-1", Version: "3.5.4-1"}})
	// SMART: disk A is fine, the spare Seagate has replaced sectors, the Intenso adapter
	// passes no SMART values on, the virtual disk has none.
	local.SetSmart("sdc", SmartATA("passed", 0, 0, 8760, 34))
	local.SetSmart("sdd", SmartATA("passed", 8, 0, 21500, 38))
	pve.AddNodeDisk("pve1", prox.NodeDisk{DevPath: "/dev/nvme0n1", Model: "Samsung SSD 980 PRO 1TB", Serial: "S5GXNF0R123456", Size: 1000 * gib, Type: "nvme", Health: "PASSED", Wearout: "97", Used: "LVM"},
		PVESmartNVMe(3, 0, 9120, 41))
	pve.AddNodeDisk("pve1", prox.NodeDisk{DevPath: "/dev/sda", Vendor: "ATA", Model: "WDC WD40EFRX-68N32N0", Serial: "WD-WCC7K1234567", Size: 3726 * gib, Type: "hdd", Health: "PASSED", Wearout: "N/A", Used: "ZFS"},
		PVESmartATA(0, 0, 34100, 36))
	pve.AddNodeDisk("pve2", prox.NodeDisk{DevPath: "/dev/sda", Vendor: "ATA", Model: "CT500MX500SSD1", Serial: "2117E5A1B2C3", Size: 465 * gib, Type: "ssd", Health: "PASSED", Wearout: "8", Used: "LVM"},
		PVESmartATA(0, 0, 27800, 39))
	pve.AddNodeDisk("pve2", prox.NodeDisk{DevPath: "/dev/sdb", Vendor: "ATA", Model: "ST4000VN008-2DR166", Serial: "ZGY8ABCD", Size: 3726 * gib, Type: "hdd", Health: "PASSED", Wearout: "N/A", Used: "ZFS"},
		PVESmartATA(0, 0, 15200, 35))

	// Updates: a newer release on a simulated GitHub, installed only in memory.
	gh := NewGitHub(NextMinor(c.Version))
	if w.public { // nothing to install: the demo shows the version it runs
		gh.Version, gh.Page = c.Version, "https://github.com/"+core.UpdateRepo
	}
	core.GitHubAPI, core.GitHubWeb = gh.URL, gh.URL
	c.InstallBinary = func(ctx context.Context, _ []byte, version string) error {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(3 * time.Second):
		}
		c.Version = version
		return nil
	}
	// Configuration backups go into the simulated datastores.
	byServer := map[string]*PBS{"local": local, "buero": offsite}
	c.UploadSelfBackup = func(_ context.Context, srv core.PBSServer, st, ns string, t int64, b []byte) error {
		p := byServer[srv.ID]
		if p == nil {
			return fmt.Errorf("datastore %s nicht erreichbar", st)
		}
		return p.UploadBlob(st, ns, srv.AuthID, "host", "pk95proxbackup", t, "pk95proxbackup.conf.blob", b)
	}

	ms := NewMicrosoft()
	ms.After = 6 * time.Second // the demo signs in by itself
	c.Graph = ms.Client()
	Current = Servers{Local: local, Offsite: offsite, PVE: pve, GitHub: gh, Microsoft: ms}
	tg := Telegram()
	notify.TelegramAPI = tg.URL
	ls, lfp := startTLS(local)
	os_, ofp := startTLS(offsite)
	ps, pfp := startTLS(pve.Node("pve1"))
	ps2, pfp2 := startTLS(pve.Node("pve2"))
	pve.storageFingerprints = map[string]string{"local": lfp}

	runner := NewRunner()
	runner.scans["/dev/sde1"] = "STORE\tusb-montag\t2\t1\n"
	runner.OnUpgrade = local.Upgrade
	runner.USB = map[string]bool{"sdc": true, "sdd": true, "sde": true}
	runner.Space = local.spaceOutput
	runner.pbs = true // the demo appliance has its own Backup Server
	c.LocalRunner = runner
	c.LocalPBS = runner.HasPBS
	// SSH to the office server: root works, any other account is not root.
	office := NewRunner()
	office.OnUpgrade = offsite.Upgrade
	office.Space = offsite.spaceOutput
	// "offsite" lies on the virtual disk scsi1 of VM 130 (ext4 on sdb1) and can be enlarged.
	office.Grow = map[string]*GrowDisk{"/mnt/datastore/offsite": {Dev: "/dev/sdb1", Disk: "sdb", Part: "1", FS: "ext4", Serial: "drive-scsi1", FSSize: 3440 * gib,
		DiskSize: func() int64 { return pve.DriveSize(130, "scsi1") },
		OnGrow: func(n int64) {
			offsite.SetStoreTotal("offsite", n)
			offsite.SetDiskSize("sdb", pve.DriveSize(130, "scsi1"))
		}}}
	notRoot := &Runner{mounted: map[string]bool{}, files: map[string]string{}, scans: map[string]string{}, UID: "1000"}
	c.SSHRunner = func(s core.PBSServer) hostexec.Runner {
		if s.SSHUser != "" && s.SSHUser != "root" {
			return notRoot
		}
		return office
	}
	officeHost := ""
	// Port checks: everything answers but SSH on the office server, which is not set up.
	c.NetDial = func(ctx context.Context, addr string) error {
		if addr == net.JoinHostPort(officeHost, "22") {
			return fmt.Errorf("dial tcp %s: connect: connection refused", addr)
		}
		return ctx.Err()
	}
	c.SelfUUID = func() string { return "6b0f6f6e-3c55-4e2b-9d0e-3a7c95b0f120" }

	host := func(s *httptest.Server) (string, int) {
		u, _ := url.Parse(s.URL)
		p, _ := strconv.Atoi(u.Port())
		return u.Hostname(), p
	}
	if w.public {
		// Real-looking addresses; the closed way out leads them to the simulated servers.
		for _, s := range []*httptest.Server{gh.Server, tg} {
			outbound.Route(s.Listener.Addr().String(), s.Listener.Addr().String())
		}
		at := map[string]string{ls.URL: "127.0.0.1:8007", os_.URL: w.officeIP + ":8007", ps.URL: w.nodeIPs[0] + ":8006", ps2.URL: w.nodeIPs[1] + ":8006"}
		for _, s := range []*httptest.Server{ls, os_, ps, ps2} {
			outbound.Route(at[s.URL], s.Listener.Addr().String())
		}
		real := host
		host = func(s *httptest.Server) (string, int) {
			if a, ok := at[s.URL]; ok {
				h, p, _ := net.SplitHostPort(a)
				n, _ := strconv.Atoi(p)
				return h, n
			}
			return real(s)
		}
	}
	lh, lp := host(ls)
	c.LocalPBSHost, c.LocalPBSPort = lh, lp
	oh, op := host(os_)
	officeHost = oh
	ph, pp := host(ps)
	ph2, pp2 := host(ps2)
	pve.SetNodeEndpoint("pve1", net.JoinHostPort(ph, strconv.Itoa(pp)), pfp)
	pve.SetNodeEndpoint("pve2", net.JoinHostPort(ph2, strconv.Itoa(pp2)), pfp2)
	c.PVEPeerAddr = func(node, _ string) (string, int) { return pve.NodeAddr(node) }
	// The ports change on every start: always (re)write the connections.
	_ = c.St.Put(core.KindPBS, "local", core.PBSServer{ID: "local", Name: "Diese Appliance (pk95-backup)", Local: true, Host: lh, Port: lp,
		PublicHost: w.applianceIP, AuthID: "root@pam!pk95proxbackup", Secret: "demo", Fingerprint: lfp})
	_ = c.St.Put(core.KindPBS, "buero", core.PBSServer{ID: "buero", Name: w.office, Host: oh, Port: op,
		PublicHost: w.officeIP, AuthID: "root@pam!pk95", Secret: "demo", Fingerprint: ofp, SSHEnabled: false})
	_ = c.St.Put(core.KindPVE, "cluster", core.PVECluster{ID: "cluster", Name: w.cluster, Host: ph, Port: pp,
		TokenID: "root@pam!pk95", Secret: "demo", Fingerprint: pfp})
	aclMu.Lock()
	acls = map[string][]string{
		"/datastore/backup|pk95-pve@pbs!pve-cluster": {"DatastorePowerUser", "DatastoreReader"},
		"/datastore/backup|pk95-pve@pbs":             {"DatastorePowerUser", "DatastoreReader"},
	}
	aclMu.Unlock()
	pve.AddStorage(prox.Storage{Storage: "pbs-appliance", Type: "pbs", Content: "backup", Server: w.applianceIP, Datastore: "backup", Username: "pk95-pve@pbs!pve-cluster", Fingerprint: lfp})
	if w.public { // nothing is added on demand there: the files in all datastores can be looked at
		pve.AddStorage(prox.Storage{Storage: "pbs-nas", Type: "pbs", Content: "backup", Server: w.applianceIP, Datastore: "nas-backup", Username: "pk95-pve@pbs!pve-cluster", Fingerprint: lfp})
		pve.AddStorage(prox.Storage{Storage: "pbs-aussenstelle", Type: "pbs", Content: "backup", Server: w.officeIP, Datastore: "offsite", Username: "pk95-pve@pbs!pve-cluster", Fingerprint: ofp})
	}
	pve.AddStorage(prox.Storage{Storage: "local", Type: "dir", Content: "iso,vztmpl,backup"})
	pve.AddStorage(prox.Storage{Storage: "local-lvm", Type: "lvmthin", Content: "images,rootdir", VGName: "pve"})
	pve.AddStorage(prox.Storage{Storage: "tank", Type: "zfspool", Content: "images,rootdir", Pool: "tank/vmdata"})
	// The appliance (VM 120 on pve1): system on local-lvm (NVMe), datastore disk on the ZFS pool (WD Red).
	pve.SetVMDisks(120, map[string]string{"scsi0": "local-lvm:vm-120-disk-0,size=32G", "scsi1": "tank:vm-120-disk-1,size=2T", "ide2": "none,media=cdrom"})
	pve.SetNodeLayout("pve1", NodeLayout{LVM: map[string][]string{"pve": {"/dev/nvme0n1p3"}}, ZFS: map[string][]string{"tank": {"ata-WDC_WD40EFRX-68N32N0_WD-WCC7K1234567-part1"}}})
	// Disks of the demo VMs (101 has a data disk next to the system disk).
	for id, d := range map[int]map[string]string{100: {"scsi0": "local-lvm:vm-100-disk-0,size=64G"}, 101: {"scsi0": "local-lvm:vm-101-disk-0,size=64G", "scsi1": "tank:vm-101-disk-1,size=500G"},
		102: {"scsi0": "tank:vm-102-disk-0,size=64G"}, 111: {"scsi0": "local-lvm:vm-111-disk-0,size=32G"}, 112: {"sata0": "local-lvm:vm-112-disk-0,size=80G", "efidisk0": "local-lvm:vm-112-disk-1,size=4M"}} {
		pve.SetVMDisks(id, d)
	}
	pve.AddGuest(130, "pbs-buero", "pve2", "qemu", "running")
	// Guest agents of the running VMs, for writing files from a backup back into them.
	pve.SetAgent(100, "linux")
	pve.SetAgent(101, "windows")
	pve.SetAgent(102, "linux")
	pve.SetVMDisks(130, map[string]string{"scsi0": "tank:vm-130-disk-0,size=32G", "scsi1": "tank:vm-130-disk-1,size=3500G"})
	pve.SetNodeLayout("pve2", NodeLayout{LVM: map[string][]string{"pve": {"/dev/sda3"}}, ZFS: map[string][]string{"tank": {"sdb"}}})
	// Host backups: both nodes write their configuration at 02:30 into "backup".
	shells := map[string]*NodeShell{}
	for _, n := range []string{"pve1", "pve2"} {
		shells[n] = &NodeShell{PBS: local, Store: "backup", Node: n, Guests: pve}
		for d := 11; d >= 0; d-- {
			t := time.Date(now.Year(), now.Month(), now.Day()-d, 2, 30, 4, 0, now.Location())
			if n == "pve2" {
				t = t.Add(38 * time.Second)
			}
			if !t.After(now) {
				local.AddSnapshot("backup", "host", n, t.Unix(), 41*mib+int64(t.Day())*mib/3)
			}
		}
	}
	c.NodeRunner = func(_ core.PVECluster, node string) hostexec.Runner {
		if sh := shells[node]; sh != nil {
			return sh
		}
		return &NodeShell{PBS: local, Store: "backup", Node: node, Fail: "SSH-Anmeldung abgelehnt"}
	}
	{
		var have map[string]core.HostBackupConf
		if c.St.GetSetting("hostbackup", &have) != nil || have == nil {
			_ = c.St.SetSetting("hostbackup", map[string]core.HostBackupConf{"cluster": {Enabled: true, Storage: "pbs-appliance", Time: "02:30", Keep: 30, Port: 22, User: "root"}})
		}
		last := lastHostRun(now)
		_ = c.St.SetSetting("hostbackup-state", map[string]map[string]core.HostNodeState{"cluster": {
			"pve1": {HostKey: "ssh-ed25519 AAAAdemo1", LastRun: last, LastOK: last, Duration: 4},
			"pve2": {HostKey: "ssh-ed25519 AAAAdemo2", LastRun: last + 38, LastOK: last + 38, Duration: 4}}})
		_ = c.St.SetSetting("hostbackup-sched", map[string]int64{"cluster": now.Unix()})
	}
	// Linux servers: their backups go to the appliance or the office server.
	Current.Linux = setupLinux(c, map[string]*PBS{w.applianceIP: local, w.officeIP: offsite})
	if SeedHistory {
		seedLinux(c, Current.Linux, local, now)
	}
	{
		var hb core.HandbookSettings
		if c.St.GetSetting("handbook", &hb) != nil || hb.Contacts == "" {
			_ = c.St.SetSetting("handbook", w.handbook)
		}
	}
	seedSpaceHistory(c, local, "local", "backup", now)
	_ = c.St.SetSetting("space", map[string]core.StoreSpace{})
	seedBackupHistory(c, w.cluster, now)
	pve.AddJob(prox.BackupJob{ID: "backup-nightly", Schedule: "21:00", Storage: "pbs-appliance", Mode: "snapshot", All: 1, Exclude: "112,120,130", Comment: "Jede Nacht alles", NotesTemplate: "{{guestname}}", NotificationMode: "notification-system"})

	var x struct{}
	if c.St.Get(core.KindShare, "nas", &x) != nil {
		_ = c.St.Put(core.KindShare, "nas", shares.Share{ID: "nas", Name: w.share, ServerID: "local", Type: "nfs", Source: w.shareSource, Store: "nas-backup"})
	}
	if c.St.Get(core.KindRotation, "demo", &x) != nil {
		day := now.AddDate(0, 0, -14).Unix()
		_ = c.St.Put(core.KindRotation, "demo", core.Rotation{ID: "demo", Name: "USB täglich", ServerID: "local", SourceServer: "local", SourceStore: "backup",
			Rhythm: "daily", Time: "22:30", RunOnMount: true, UnmountOnDone: true, KeepLast: 7, KeepWeekly: 4,
			Disks: []core.RotDisk{{Key: "a1", Store: "usb-a", Label: "Platte A (gerade Tage)", Added: day}, {Key: "b2", Store: "usb-b", Label: "Platte B (ungerade Tage)", Added: day}}})
	}
	local.AddJob("sync", map[string]string{"id": "pk95r-demo-a1", "store": "usb-a", "remote-store": "backup", "run-on-mount": "1", "comment": "PK95 Wechselplatte Platte A"}, now.Add(-26*time.Hour).Unix(), "OK")
	local.AddJob("sync", map[string]string{"id": "pk95r-demo-b2", "store": "usb-b", "remote-store": "backup", "run-on-mount": "1", "comment": "PK95 Wechselplatte Platte B"}, now.Add(-50*time.Hour).Unix(), "OK")
	// The simulated servers start fresh, so the remembered runs must match their seed.
	{
		_ = c.St.SetSetting("rt:demo/a1", map[string]any{"seen_upid": local.JobUPID("sync", "pk95r-demo-a1"), "last_ok": now.Add(-26 * time.Hour).Unix(), "done_at": now.Add(-25 * time.Hour).Unix(), "last_gc": now.Add(-48 * time.Hour).Unix()})
		_ = c.St.SetSetting("rt:demo/b2", map[string]any{"seen_upid": local.JobUPID("sync", "pk95r-demo-b2"), "last_ok": now.Add(-50 * time.Hour).Unix(), "done_at": now.Add(-49 * time.Hour).Unix()})
	}
	local.AddJob("prune", map[string]string{"id": "pk95-prune-backup", "store": "backup", "schedule": "daily", "keep-last": "3", "keep-daily": "14", "keep-weekly": "8", "keep-monthly": "12"}, now.Add(-10*time.Hour).Unix(), "OK")
	local.AddJob("verify", map[string]string{"id": "pk95-verify-backup", "store": "backup", "schedule": "sat 04:00"}, now.Add(-72*time.Hour).Unix(), "OK")
	local.AddJob("sync", map[string]string{"id": "pk95-sync-offsite", "store": "backup", "remote-store": "offsite", "remote": "pk95-buero", "schedule": "*-*-* 03:00", "comment": "Kopie ins Büro (Push über Pull)"}, now.Add(-20*time.Hour).Unix(), "OK")
	offsite.AddJob("sync", map[string]string{"id": "pk95-sync-home", "store": "offsite", "remote-store": "backup", "remote": "pk95-local", "schedule": "*-*-* 03:00", "comment": w.copyOf}, now.Add(-20*time.Hour).Unix(), "OK")
	local.updateDatastore("backup", url.Values{"gc-schedule": {"daily"}, "comment": {"Hauptspeicher (2 TB virtuelle Disk)"}})
	local.updateDatastore("nas-backup", url.Values{"gc-schedule": {"sun 06:00"}, "comment": {"Synology per NFS"}})

	return func() {
		ls.Close()
		os_.Close()
		ps.Close()
		ps2.Close()
		tg.Close()
		ms.Close()
		gh.Close()
	}, nil
}

// ---- runner ----

// Runner fakes shell commands for shares (systemctl, findmnt, mount).
type Runner struct {
	mu      sync.Mutex
	mounted map[string]bool
	files   map[string]string
	scans   map[string]string // device → output of the datastore scan
	// package upgrade (systemd-run pk95-apt-upgrade)
	upgradeAt   time.Time
	upgradeDone bool
	upgraded    int
	// OnUpgrade applies the upgrade to the simulated server and returns the package count.
	OnUpgrade func() int
	// local Proxmox Backup Server (systemd-run pk95-local-pbs installs or removes it)
	pbs       bool
	pbsAt     time.Time
	pbsRemove bool
	// UID is what "id -u" answers ("" = 0, root).
	UID string
	// USB are the disks attached over USB (/sys/block/<name> leads through a USB port).
	USB map[string]bool
	// StaleMounts are datastore mounts whose device is gone ("/mnt/datastore/x /dev/sdz1");
	// umount -l of the path removes them.
	StaleMounts []string
	unmounted   []string
	// Grow are datastores on virtual disks that can be enlarged (by path).
	Grow map[string]*GrowDisk
	// Space answers the space script (by datastore path).
	Space func(path string) string
}

// GrowDisk is a datastore on a partition of a virtual disk (the pk95-grow scripts).
type GrowDisk struct {
	Dev, Disk, Part, FS, Serial string
	FSSize                      int64
	DiskSize                    func() int64     // size of the virtual disk in Proxmox VE
	OnGrow                      func(size int64) // the filesystem grew to size
}

// Unmounted lists the paths unmounted with umount -l.
func (r *Runner) Unmounted() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string{}, r.unmounted...)
}

// UpgradeDuration is how long a simulated package upgrade runs.
var UpgradeDuration = 12 * time.Second

var upgradeLines = []string{
	"== apt-get update",
	"Hit:1 http://deb.debian.org/debian trixie InRelease",
	"Hit:2 http://download.proxmox.com/debian/pbs trixie InRelease",
	"Reading package lists...",
	"== apt-get dist-upgrade",
	"Reading package lists...",
	"Building dependency tree...",
	"Calculating upgrade...",
}

// upgradeStatus answers the status script of the package upgrade.
// HasPBS tells whether the simulated appliance has Proxmox Backup Server installed.
func (r *Runner) HasPBS() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.pbsStep()
	return r.pbs
}

// pbsStep applies a finished installation or removal.
func (r *Runner) pbsStep() bool {
	if r.pbsAt.IsZero() {
		return false
	}
	if time.Since(r.pbsAt) < UpgradeDuration {
		return true
	}
	r.pbs, r.pbsAt = !r.pbsRemove, time.Time{}
	return false
}

func (r *Runner) pbsStatus() string {
	running := r.pbsStep()
	steps := []string{"== apt-get update", "Hit:1 http://deb.debian.org/debian trixie InRelease", "== Proxmox Backup Server installieren",
		"Setting up proxmox-backup-server (4.0.18-1) ...", "== Fertig"}
	if r.pbsRemove {
		steps = []string{"== Proxmox Backup Server entfernen", "Removing proxmox-backup-server (4.0.18-1) ...",
			"== Automatische Sicherheitsupdates für Debian", "Setting up unattended-upgrades (2.12) ...", "== Fertig"}
	}
	if running {
		n := 1 + int(float64(len(steps))*time.Since(r.pbsAt).Seconds()/UpgradeDuration.Seconds())
		return "active\n--rc\n--log\n" + strings.Join(steps[:min(n, len(steps)-1)], "\n") + "\n"
	}
	return "inactive\n--rc\n0\n--log\n" + strings.Join(steps, "\n") + "\n"
}

func (r *Runner) upgradeStatus() string {
	if r.upgradeAt.IsZero() {
		return "inactive\n--rc\n--log\n"
	}
	el := time.Since(r.upgradeAt)
	if el < UpgradeDuration {
		n := 1 + int(float64(len(upgradeLines)+3)*el.Seconds()/UpgradeDuration.Seconds())
		lines := upgradeLines
		if n < len(lines) {
			lines = lines[:n]
		} else {
			lines = append(append([]string{}, lines...), "Unpacking tzdata (2026f-0+deb13u1) over (2026c-0+deb13u1) ...", "Setting up tzdata (2026f-0+deb13u1) ...")
		}
		return "active\n--rc\n--log\n" + strings.Join(lines, "\n") + "\n"
	}
	if !r.upgradeDone {
		r.upgradeDone = true
		if r.OnUpgrade != nil {
			r.upgraded = r.OnUpgrade()
		}
	}
	tail := []string{fmt.Sprintf("%d upgraded, 0 newly installed, 0 to remove and 0 not upgraded.", r.upgraded),
		"Setting up tzdata (2026f-0+deb13u1) ...", "Processing triggers for man-db (2.13.1-1) ..."}
	return "inactive\n--rc\n0\n--log\n" + strings.Join(append(append([]string{}, upgradeLines...), tail...), "\n") + "\n"
}

// NewRunner returns a runner where the demo share is mounted.
func NewRunner() *Runner {
	return &Runner{mounted: map[string]bool{shares.Root + "/nas": true}, files: map[string]string{}, scans: map[string]string{}}
}

// Run implements hostexec.Runner.
func (r *Runner) Run(_ context.Context, name string, args ...string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	switch name {
	case "perl":
		if r.Space != nil && len(args) == 4 && strings.HasPrefix(args[1], "# pk95-space") && args[2] == "--" {
			return r.Space(args[3]), nil
		}
	case "findmnt":
		mp := args[len(args)-1]
		if r.mounted[mp] {
			return fmt.Sprintf("%d %d %d\n", 4000*gib, 1310*gib, 2690*gib), nil
		}
		return "", fmt.Errorf("findmnt: exit status 1")
	case "dpkg":
		return "amd64\n", nil
	case "systemd-run":
		if len(args) > 0 && args[0] == "--unit=pk95-local-pbs" {
			r.pbsAt, r.pbsRemove = time.Now(), strings.Contains(args[len(args)-1], "purge proxmox-backup-server")
			return "Running as unit: pk95-local-pbs.service", nil
		}
		if len(args) > 0 && args[0] == "--unit=pk95-apt-upgrade" {
			r.upgradeAt, r.upgradeDone = time.Now(), false
			return "Running as unit: pk95-apt-upgrade.service", nil
		}
	case "systemctl":
		if len(args) == 2 && args[1] == "pk95-local-pbs" {
			if args[0] == "is-active" && r.pbsStep() {
				return "active\n", nil
			}
			return "inactive\n", nil
		}
		if len(args) == 2 && args[1] == "pk95-apt-upgrade" {
			if args[0] == "is-active" && !r.upgradeAt.IsZero() && time.Since(r.upgradeAt) < UpgradeDuration {
				return "active\n", nil
			}
			if args[0] == "is-active" {
				return "inactive\n", fmt.Errorf("systemctl: exit status 3")
			}
			return "", nil
		}
		if len(args) >= 2 {
			unit := args[len(args)-1]
			mp := shares.Root + "/" + strings.TrimSuffix(strings.TrimPrefix(unit, "mnt-pk95-"), ".mount")
			switch args[0] {
			case "start":
				r.mounted[mp] = true
			case "enable":
				r.mounted[mp] = true
			case "stop", "disable":
				r.mounted[mp] = false
			case "is-failed":
				return "inactive", nil
			}
		}
		return "", nil
	case "umount":
		if len(args) == 2 && args[0] == "-l" {
			keep := r.StaleMounts[:0]
			for _, m := range r.StaleMounts {
				if !strings.HasPrefix(m, args[1]+" ") {
					keep = append(keep, m)
				}
			}
			r.StaleMounts = keep
			r.unmounted = append(r.unmounted, args[1])
		}
		return "", nil
	case "sh":
		if len(args) >= 4 && strings.Contains(args[1], "# pk95-grow-info") {
			g := r.Grow[args[3]]
			if g == nil { // a datastore on the system disk (LVM)
				return "src=/dev/mapper/pve-root\nfs=ext4\ndisk=dm-0\npart=\nserial=\nfssize=0\n", nil
			}
			return fmt.Sprintf("src=%s\nfs=%s\ndisk=%s\npart=%s\nserial=%s\nfssize=%d\n", g.Dev, g.FS, g.Disk, g.Part, g.Serial, g.FSSize), nil
		}
		if len(args) >= 9 && strings.Contains(args[1], "# pk95-grow\n") {
			g := r.Grow[args[7]]
			want, _ := strconv.ParseInt(args[8], 10, 64)
			if g == nil {
				return "", fmt.Errorf("sh: exit status 1")
			}
			size := g.DiskSize()
			if size < want {
				return "Der Backup-Server sieht die größere Platte nicht.\n", fmt.Errorf("sh: exit status 3")
			}
			g.FSSize = size - size/60 // ext4 keeps some for itself
			if g.OnGrow != nil {
				g.OnGrow(g.FSSize)
			}
			return fmt.Sprintf("CHANGED: partition=%s\nresize2fs 1.47.2\nfssize=%d\n", g.Part, g.FSSize), nil
		}
		if len(args) >= 3 && strings.Contains(args[1], "/sys/block") {
			var out strings.Builder
			for _, d := range args[3:] {
				p := "/sys/devices/pci0000:00/0000:00:05.0/ata1/host0/target0:0:0/0:0:0:0/block/" + d
				if r.USB[d] {
					p = "/sys/devices/pci0000:00/0000:00:1e.0/usb3/3-1/3-1:1.0/host6/target6:0:0/6:0:0:0/block/" + d
				}
				out.WriteString(d + " " + p + "\n")
			}
			return out.String(), nil
		}
		if len(args) == 2 && strings.Contains(args[1], "findmnt") && strings.Contains(args[1], "/mnt/datastore") {
			return strings.Join(r.StaleMounts, "\n") + "\n", nil
		}
		if len(args) >= 3 && strings.Contains(args[1], "[ -b") {
			return "", nil // the devices of the stale mounts are gone
		}
		if len(args) == 2 && strings.Contains(args[1], "pk95-apt-upgrade") {
			return r.upgradeStatus(), nil
		}
		if len(args) == 2 && strings.Contains(args[1], "pk95-local-pbs") {
			return r.pbsStatus(), nil
		}
		// sh -c <script> sh <mount point> <folder> <disk UUID> <bound folder>: the datastore
		// folder on the disk is a real one, bound by PBS 4 to the mount point
		if len(args) >= 2 && strings.Contains(args[1], "# pk95-store-dir") {
			if len(args) != 7 || args[5] == "" || args[6] != "/"+args[4] {
				return "falsche Argumente\n", fmt.Errorf("sh: exit status 2")
			}
			return "PK95-DIR " + args[3] + "\n", nil
		}
		// datastore scan of a partition: sh -c <script> sh <device>
		if len(args) >= 4 && strings.Contains(args[1], ".chunks") {
			out, ok := r.scans[args[3]]
			if !ok {
				return "mount: wrong fs type", fmt.Errorf("sh: exit status 2")
			}
			return out, nil
		}
	case "id":
		if r.UID != "" {
			return r.UID + "\n", nil
		}
		return "0\n", nil
	case "proxmox-backup-manager":
		if len(args) >= 2 && args[0] == "user" && args[1] == "generate-token" {
			return `Result: {"tokenid": "root@pam!pk95proxbackup", "value": "demo"}`, nil
		}
		if len(args) >= 1 && (args[0] == "acl" || args[0] == "user") {
			return "", nil
		}
		return "proxmox-backup-server 4.0.18-1 running version: 4.0.18", nil
	}
	return "", nil
}

// WriteFile implements hostexec.Runner.
func (r *Runner) WriteFile(_ context.Context, path string, data []byte, _ os.FileMode) error {
	r.mu.Lock()
	r.files[path] = string(data)
	r.mu.Unlock()
	return nil
}

// RemoveFile implements hostexec.Runner.
func (r *Runner) RemoveFile(_ context.Context, path string) error {
	r.mu.Lock()
	delete(r.files, path)
	r.mu.Unlock()
	return nil
}

// Describe implements hostexec.Runner.
func (r *Runner) Describe() string { return "Demo" }

// lastHostRun is the newest seeded host backup (today 02:30 or yesterday).
func lastHostRun(now time.Time) int64 {
	t := time.Date(now.Year(), now.Month(), now.Day(), 2, 30, 4, 0, now.Location())
	if t.After(now) {
		t = t.AddDate(0, 0, -1)
	}
	return t.Unix()
}

// SeedHistory adds 90 recorded nights of backups to the demo (off in tests that count events).
var SeedHistory bool

// seedBackupHistory records 90 nights of the backup job as events (once per data directory),
// like the appliance does after each run: VM 102 failed four nights ago, VM 111 joined the job
// 60 days ago, one night the backup server could not be reached.
func seedBackupHistory(c *core.Core, cluster string, now time.Time) {
	if !SeedHistory {
		return
	}
	var done bool
	if c.St.GetSetting("demo-history", &done) == nil && done {
		return
	}
	guests := [][3]string{{"VM", "100", "dc01"}, {"VM", "101", "fileserver"}, {"VM", "102", "nextcloud"}, {"CT", "110", "pihole"}, {"VM", "111", "homeassistant"}}
	for d := 90; d >= 1; d-- {
		t := time.Date(now.Year(), now.Month(), now.Day()-d, 21, 42, 0, 0, now.Location())
		var rows []notify.Row
		ok := 0
		for _, g := range guests {
			if g[1] == "111" && d > 60 {
				continue
			}
			r := notify.Row{Kind: g[0], ID: g[1], Name: g[2], Status: "ok", Size: "4.2 GiB", Duration: "00:01:12"}
			if d == 4 && g[1] == "102" || d == 33 {
				r.Status, r.Info = "error", "job failed with err -5 - Input/output error"
				if d == 33 {
					r.Info = "Backup-Server nicht erreichbar"
				}
			} else {
				ok++
			}
			rows = append(rows, r)
		}
		status, sev, title := "ok", "info", fmt.Sprintf("Datensicherung erfolgreich – alle %d Server gesichert", ok)
		switch {
		case ok == 0:
			status, sev, title = "error", "critical", "Datensicherung fehlgeschlagen"
		case ok < len(rows):
			status, sev, title = "warning", "warning", fmt.Sprintf("Datensicherung unvollständig – %d von %d Servern gesichert", ok, len(rows))
		}
		b, _ := json.Marshal(notify.Details{Status: status, RowsTitle: "Gesicherte Server", Rows: rows, Link: "/sicherungen"})
		_, _ = c.St.AddEvent(appstore.Event{TS: t.Unix(), Severity: sev, Source: cluster, Title: title, Details: b})
	}
	_ = c.St.SetSetting("demo-history", true)
}
