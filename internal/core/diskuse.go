package core

import (
	"context"
	"errors"
	"fmt"
	"net"
	"path"
	"regexp"
	"slices"
	"sort"
	"strings"
	"time"

	"pk95proxbackup/internal/prox"
)

// Which disks of the Proxmox VE nodes matter for the backup: the physical disks under the
// virtual disks of this appliance (where its datastores live). The way down is
// VM disk → storage → LVM volume group / ZFS pool / directory → physical disk.

// SelfVM is the VM this appliance runs in.
type SelfVM struct {
	Cluster     string
	ClusterName string
	Node        string
	VMID        int
	Name        string
	Config      map[string]any
	running     bool
}

var smbiosUUIDRe = regexp.MustCompile(`uuid=([0-9a-fA-F-]{36})`)

// FindSelfVM looks for the VM whose SMBIOS UUID matches this machine.
func (c *Core) FindSelfVM(ctx context.Context) (*SelfVM, error) {
	uuid := ""
	if c.SelfUUID != nil {
		uuid = c.SelfUUID()
	}
	if uuid == "" {
		return nil, errors.New("die SMBIOS-UUID dieser Maschine ist nicht lesbar – läuft die Appliance in einer Proxmox-VM?")
	}
	clusters, _ := c.Clusters()
	if len(clusters) == 0 {
		return nil, errors.New("zuerst unter „Proxmox VE“ die Verbindung zu dem System eintragen, auf dem diese VM läuft")
	}
	// The SMBIOS UUID is part of the VM configuration and is copied with a clone: every VM
	// carrying it is collected, and the result must be unique (the network card's MAC address
	// decides between running copies). Passthrough must never reach another VM.
	var found []SelfVM
	for _, cl := range clusters {
		pve := c.PVEClient(cl)
		guests, err := pve.Guests(ctx)
		if err != nil {
			continue
		}
		for _, g := range guests {
			if g.Type != "qemu" {
				continue
			}
			cfg, err := pve.GuestConfig(ctx, g.Node, "qemu", g.VMID)
			if err != nil {
				continue
			}
			sm, _ := cfg["smbios1"].(string)
			if m := smbiosUUIDRe.FindStringSubmatch(sm); m != nil && strings.EqualFold(m[1], uuid) {
				found = append(found, SelfVM{Cluster: cl.ID, ClusterName: cl.Name, Node: g.Node, VMID: g.VMID, Name: g.Name, Config: cfg, running: g.Status == "running"})
			}
		}
	}
	if len(found) > 1 {
		found = narrowSelf(found, localMACs())
	}
	switch len(found) {
	case 0:
		return nil, errors.New("diese VM wurde in keinem eingetragenen Proxmox VE gefunden")
	case 1:
		return &found[0], nil
	}
	var names []string
	for _, f := range found {
		names = append(names, fmt.Sprintf("VM %d auf %s (%s)", f.VMID, f.Node, f.ClusterName))
	}
	return nil, fmt.Errorf("mehrere VMs tragen die SMBIOS-UUID dieser Maschine: %s – die Appliance kann sich nicht eindeutig zuordnen. Bitte bei der Kopie unter Optionen → SMBIOS eine neue UUID erzeugen", strings.Join(names, ", "))
}

// IsSelfVM reports whether VM vmid in any connected cluster carries this machine's SMBIOS UUID,
// i.e. whether a backup "vm/<vmid>" may be a backup of the appliance itself (its database and
// SSH key). Only the guest with that ID is read in each cluster, so this is cheap. Clusters
// that do not answer are skipped.
func (c *Core) IsSelfVM(ctx context.Context, vmid int) bool {
	uuid := ""
	if c.SelfUUID != nil {
		uuid = c.SelfUUID()
	}
	if uuid == "" {
		return false
	}
	clusters, _ := c.Clusters()
	for _, cl := range clusters {
		pve := c.PVEClient(cl)
		guests, err := pve.Guests(ctx)
		if err != nil {
			continue
		}
		for _, g := range guests {
			if g.Type != "qemu" || g.VMID != vmid {
				continue
			}
			cfg, err := pve.GuestConfig(ctx, g.Node, "qemu", g.VMID)
			if err != nil {
				continue
			}
			sm, _ := cfg["smbios1"].(string)
			if m := smbiosUUIDRe.FindStringSubmatch(sm); m != nil && strings.EqualFold(m[1], uuid) {
				return true
			}
		}
	}
	return false
}

var netMACRe = regexp.MustCompile(`(?i)(?:^|[=,])((?:[0-9a-f]{2}:){5}[0-9a-f]{2})(?:,|$)`)

// narrowSelf keeps the running VMs, then those with a network card of this machine.
func narrowSelf(vms []SelfVM, macs map[string]bool) []SelfVM {
	var running []SelfVM
	for _, v := range vms {
		if v.running {
			running = append(running, v)
		}
	}
	if len(running) > 0 {
		vms = running
	}
	if len(vms) < 2 || len(macs) == 0 {
		return vms
	}
	var mine []SelfVM
	for _, v := range vms {
		for k, val := range v.Config {
			if !strings.HasPrefix(k, "net") {
				continue
			}
			if m := netMACRe.FindStringSubmatch(fmt.Sprint(val)); m != nil && macs[strings.ToLower(m[1])] {
				mine = append(mine, v)
				break
			}
		}
	}
	if len(mine) > 0 {
		return mine
	}
	return vms
}

// localMACs are the hardware addresses of this machine's network cards.
func localMACs() map[string]bool {
	out := map[string]bool{}
	if identity.Load() != nil {
		return out
	}
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagLoopback == 0 && len(i.HardwareAddr) == 6 {
			out[strings.ToLower(i.HardwareAddr.String())] = true
		}
	}
	return out
}

var (
	driveKeyRe = regexp.MustCompile(`^(scsi|virtio|sata|ide)\d+$`)
	partRe     = regexp.MustCompile(`^(/dev/(?:nvme\d+n\d+|mmcblk\d+))p\d+$|^(/dev/[a-z]+)\d+$`)
	zfsPartRe  = regexp.MustCompile(`-part\d+$`)
)

// parentDisk turns a partition (/dev/sdb3, /dev/nvme0n1p3) into its disk.
func parentDisk(dev string) string {
	if m := partRe.FindStringSubmatch(dev); m != nil {
		if m[1] != "" {
			return m[1]
		}
		return m[2]
	}
	return dev
}

// matchDisk finds the node disk a name from the LVM/ZFS tree or a passthrough path stands for.
func matchDisk(name string, disks []prox.NodeDisk) (prox.NodeDisk, bool) {
	name = strings.TrimSpace(name)
	if strings.HasPrefix(name, "/dev/") && !strings.HasPrefix(name, "/dev/disk/") {
		dev := parentDisk(name)
		for _, d := range disks {
			if d.DevPath == dev {
				return d, true
			}
		}
	}
	base := zfsPartRe.ReplaceAllString(path.Base(name), "")
	for _, d := range disks {
		if base == path.Base(d.DevPath) || parentDisk("/dev/"+base) == d.DevPath {
			return d, true
		}
	}
	return matchDiskID(name, disks)
}

// matchDiskID finds a disk by what stays with it: the serial number or the WWN/EUI in a by-id
// name. Unlike sdc, these never point at another disk after a reboot or a swap.
func matchDiskID(name string, disks []prox.NodeDisk) (prox.NodeDisk, bool) {
	for _, d := range disks {
		if s := strings.TrimSpace(d.Serial); len(s) >= 6 && strings.Contains(name, s) {
			return d, true
		}
	}
	// by-id names after the WWN/EUI: nvme-eui.0025384541401846-part3, wwn-0x5000c500a1b2c3d4
	lower := strings.ToLower(name)
	for _, d := range disks {
		w := strings.ToLower(strings.TrimSpace(d.WWN))
		if w == "" || w == "unknown" {
			continue
		}
		for _, cand := range []string{w, strings.TrimPrefix(w, "eui."), strings.TrimPrefix(w, "0x")} {
			if len(cand) >= 8 && strings.Contains(lower, cand) {
				return d, true
			}
		}
	}
	return prox.NodeDisk{}, false
}

// vdisk is a virtual disk a backup server sees ("drive-scsi1" in the serial number).
type vdisk struct {
	key  string // scsi1
	size int64
}

// backupVM is a VM that holds backups: this appliance or a backup server running as VM.
type backupVM struct {
	server  string // id of the Backup Server running in it
	label   string // "der Appliance-VM", "von PBS01"
	cluster PVECluster
	node    string
	vmid    int
	name    string
	cfg     map[string]any
}

var driveSerialRe = regexp.MustCompile(`^drive-((?:scsi|virtio|sata|ide)\d+)$`)

// driveSize reads "size=1536G" of a drive entry (bytes, 0 = not given; sizeRe: restoretest.go).
func driveSize(val string) int64 {
	m := sizeRe.FindStringSubmatch(val)
	if m == nil {
		return 0
	}
	var f float64
	_, _ = fmt.Sscan(m[1], &f)
	mult := map[string]float64{"": 1, "K": 1 << 10, "M": 1 << 20, "G": 1 << 30, "T": 1 << 40}[m[2]]
	return int64(f * mult)
}

func sameSize(a, b int64) bool {
	d := a - b
	if d < 0 {
		d = -d
	}
	return d <= 1<<30 || d*100 <= a
}

// backupVMsKeep is how long the appliance trusts which VMs hold backups: finding them reads the
// configuration of every VM, the disk check runs every few minutes.
const backupVMsKeep = 6 * time.Hour

// backupVMRef is a VM found by findBackupVMs (stored, without its configuration).
type backupVMRef struct {
	Server  string `json:"server"`
	Label   string `json:"label"`
	Cluster string `json:"cluster"`
	Node    string `json:"node"`
	VMID    int    `json:"vmid"`
	Name    string `json:"name"`
}

type backupVMCache struct {
	At    int64         `json:"at"`
	Sig   string        `json:"sig"` // connected servers and clusters: a change looks again
	VMs   []backupVMRef `json:"vms"`
	Trace []string      `json:"trace"`
}

// backupVMSig names the connected Backup Servers and clusters.
func (c *Core) backupVMSig() string {
	var ids []string
	servers, _ := c.Servers()
	for _, s := range servers {
		ids = append(ids, "s:"+s.ID)
	}
	clusters, _ := c.Clusters()
	for _, cl := range clusters {
		ids = append(ids, "c:"+cl.ID)
	}
	sort.Strings(ids)
	return strings.Join(ids, ",")
}

// backupVMs returns the VMs whose disks hold backups. What findBackupVMs found is kept for some
// hours; in between only the configuration of those VMs is read again, and a VM that is gone or
// moved makes it look again at once.
func (c *Core) backupVMs(ctx context.Context, trace *[]string) []backupVM {
	var cache backupVMCache
	_ = c.St.GetSetting("backupvms", &cache)
	sig := c.backupVMSig()
	if cache.Sig == sig && time.Since(time.Unix(cache.At, 0)) < backupVMsKeep {
		if out, ok := c.cachedBackupVMs(ctx, cache.VMs); ok {
			*trace = append(*trace, cache.Trace...)
			return out
		}
	}
	var lines []string
	out := c.findBackupVMs(ctx, &lines)
	*trace = append(*trace, lines...)
	cache = backupVMCache{At: time.Now().Unix(), Sig: sig, VMs: []backupVMRef{}, Trace: lines}
	for _, v := range out {
		cache.VMs = append(cache.VMs, backupVMRef{Server: v.server, Label: v.label, Cluster: v.cluster.ID, Node: v.node, VMID: v.vmid, Name: v.name})
	}
	_ = c.St.SetSetting("backupvms", cache)
	return out
}

// cachedBackupVMs reads the configuration of the VMs found before; false when one is gone (or
// is no longer this appliance).
func (c *Core) cachedBackupVMs(ctx context.Context, refs []backupVMRef) ([]backupVM, bool) {
	uuid := ""
	if c.SelfUUID != nil {
		uuid = c.SelfUUID()
	}
	out := []backupVM{}
	for _, r := range refs {
		cl, err := c.Cluster(r.Cluster)
		if err != nil {
			return nil, false
		}
		cfg, err := c.PVEClient(cl).GuestConfig(ctx, r.Node, "qemu", r.VMID)
		if err != nil {
			return nil, false
		}
		if r.Label == "der Appliance-VM" {
			sm, _ := cfg["smbios1"].(string)
			if m := smbiosUUIDRe.FindStringSubmatch(sm); m == nil || !strings.EqualFold(m[1], uuid) {
				return nil, false
			}
		}
		out = append(out, backupVM{server: r.Server, label: r.Label, cluster: cl, node: r.Node, vmid: r.VMID, name: r.Name, cfg: cfg})
	}
	return out, true
}

// findBackupVMs finds the VMs whose disks hold backups: this appliance (by its SMBIOS UUID) and
// every backup server whose disks are virtual (by the drive names and sizes it sees).
func (c *Core) findBackupVMs(ctx context.Context, trace *[]string) []backupVM {
	var out []backupVM
	self, selfErr := c.FindSelfVM(ctx)
	if self != nil {
		if cl, err := c.Cluster(self.Cluster); err == nil {
			local := ""
			if servers, err := c.Servers(); err == nil {
				for _, s := range servers {
					if s.Local {
						local = s.ID
					}
				}
			}
			out = append(out, backupVM{server: local, label: "der Appliance-VM", cluster: cl, node: self.Node, vmid: self.VMID, name: self.Name, cfg: self.Config})
			*trace = append(*trace, fmt.Sprintf("Diese Appliance läuft als VM %d „%s“ auf %s.", self.VMID, self.Name, self.Node))
		}
	} else if selfErr != nil {
		*trace = append(*trace, "Die VM dieser Appliance wurde nicht gefunden: "+selfErr.Error()+".")
	}
	// Backup servers with virtual disks.
	type want struct {
		srv   PBSServer
		disks []vdisk
	}
	var wants []want
	servers, _ := c.Servers()
	for _, s := range servers {
		if s.Local && self != nil {
			continue // that is this appliance
		}
		disks, err := c.PBSClient(s).Disks(ctx)
		if err != nil {
			continue
		}
		var vd []vdisk
		for _, d := range disks {
			if m := driveSerialRe.FindStringSubmatch(strings.TrimSpace(d.Serial)); m != nil {
				vd = append(vd, vdisk{key: m[1], size: d.Size})
			}
		}
		if len(vd) > 0 {
			wants = append(wants, want{s, vd})
		}
	}
	if len(wants) == 0 {
		return out
	}
	// Look at the configuration of every VM once.
	type cand struct {
		cl  PVECluster
		g   prox.Guest
		cfg map[string]any
	}
	var vms []cand
	clusters, _ := c.Clusters()
	for _, cl := range clusters {
		pve := c.PVEClient(cl)
		guests, err := pve.Guests(ctx)
		if err != nil {
			continue
		}
		for _, g := range guests {
			if g.Type != "qemu" || g.Template != 0 {
				continue
			}
			if cfg, err := pve.GuestConfig(ctx, g.Node, "qemu", g.VMID); err == nil {
				vms = append(vms, cand{cl, g, cfg})
			}
		}
	}
	for _, w := range wants {
		var hits []cand
		for _, v := range vms {
			if self != nil && v.cl.ID == self.Cluster && v.g.VMID == self.VMID {
				continue
			}
			all := true
			for _, d := range w.disks {
				val, ok := v.cfg[d.key].(string)
				if !ok || !sameSize(driveSize(val), d.size) {
					all = false
					break
				}
			}
			if all {
				hits = append(hits, v)
			}
		}
		if len(hits) > 1 { // several VMs with the same disks: the name decides
			var named []cand
			for _, h := range hits {
				if strings.EqualFold(h.g.Name, w.srv.Name) || strings.EqualFold(h.g.Name, strings.Split(w.srv.Host, ".")[0]) {
					named = append(named, h)
				}
			}
			hits = named
		}
		var desc []string
		for _, d := range w.disks {
			desc = append(desc, d.key+" "+fmtBytes(d.size))
		}
		if len(hits) != 1 {
			*trace = append(*trace, fmt.Sprintf("%s hat virtuelle Platten (%s), aber dazu passt %s VM.", w.srv.Name, strings.Join(desc, ", "),
				map[bool]string{true: "keine", false: "mehr als eine"}[len(hits) == 0]))
			continue
		}
		h := hits[0]
		*trace = append(*trace, fmt.Sprintf("%s läuft als VM %d „%s“ auf %s (Platten %s).", w.srv.Name, h.g.VMID, h.g.Name, h.g.Node, strings.Join(desc, ", ")))
		out = append(out, backupVM{server: w.srv.ID, label: "von " + w.srv.Name, cluster: h.cl, node: h.g.Node, vmid: h.g.VMID, name: h.g.Name, cfg: h.cfg})
	}
	return out
}

// nodeLayout caches what lies on the disks of a node.
type nodeLayout struct {
	disks    []prox.NodeDisk
	storages map[string]prox.Storage
	vgs      []prox.VolumeGroup
	vgsRead  bool
	pools    map[string][]string
	dirs     []prox.NodeDirectory
	dirsRead bool
}

// backupDiskUses returns the physical disks of the Proxmox VE nodes under the virtual disks of
// the VMs that hold backups: key "pve:<cluster>|<node>|<devpath>" → what they hold. ok is false
// when no such VM is found (then nobody can tell which disks of the nodes matter). trace says
// how each disk was followed down.
func (c *Core) backupDiskUses(ctx context.Context) (map[string]string, bool, []string) {
	trace := []string{}
	vms := c.backupVMs(ctx, &trace)
	if len(vms) == 0 {
		return nil, false, trace
	}
	out := map[string]map[string][]string{} // disk → "who|where" → drives
	layouts := map[string]*nodeLayout{}
	for _, vm := range vms {
		pve := c.PVEClient(vm.cluster)
		lk := vm.cluster.ID + "|" + vm.node
		lay := layouts[lk]
		if lay == nil {
			lay = &nodeLayout{storages: map[string]prox.Storage{}, pools: map[string][]string{}}
			lay.disks, _ = pve.NodeDisks(ctx, vm.node)
			if list, err := pve.Storages(ctx); err == nil {
				for _, s := range list {
					lay.storages[s.Storage] = s
				}
			}
			layouts[lk] = lay
		}
		keys := make([]string, 0, len(vm.cfg))
		for k := range vm.cfg {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, key := range keys {
			if !driveKeyRe.MatchString(key) {
				continue
			}
			val := fmt.Sprint(vm.cfg[key])
			if strings.Contains(val, "media=cdrom") || strings.HasPrefix(val, "none") {
				continue
			}
			vol, _, _ := strings.Cut(val, ",")
			who := strings.TrimPrefix(strings.TrimPrefix(vm.label, "der "), "von ")
			where := ""
			step := fmt.Sprintf("%s %s (%s):", strings.TrimPrefix(vm.label, "der "), key, fmtBytes(driveSize(val)))
			var names []string
			if strings.HasPrefix(vol, "/dev/") {
				where = "durchgereicht"
				names = []string{vol}
				step += " durchgereicht " + vol
			} else {
				stName, _, _ := strings.Cut(vol, ":")
				st := lay.storages[stName]
				where = "auf " + stName
				switch st.Type {
				case "lvm", "lvmthin":
					if !lay.vgsRead {
						lay.vgs, _ = pve.NodeLVM(ctx, vm.node)
						lay.vgsRead = true
					}
					for _, vg := range lay.vgs {
						if vg.Name == st.VGName {
							names = append(names, vg.PVs...)
						}
					}
					step += fmt.Sprintf(" Speicher %s (LVM %s) → %s", stName, st.VGName, strings.Join(names, ", "))
				case "zfspool":
					pool, _, _ := strings.Cut(st.Pool, "/")
					if _, done := lay.pools[pool]; !done {
						lay.pools[pool], _ = pve.NodeZFSDevices(ctx, vm.node, pool)
					}
					names = lay.pools[pool]
					step += fmt.Sprintf(" Speicher %s (ZFS-Pool %s) → %s", stName, pool, strings.Join(names, ", "))
				case "dir":
					if !lay.dirsRead {
						lay.dirs, _ = pve.NodeDirectories(ctx, vm.node)
						lay.dirsRead = true
					}
					for _, d := range lay.dirs {
						if d.Path != "" && underDir(st.Path, d.Path) {
							names = append(names, d.Device)
						}
					}
					step += fmt.Sprintf(" Speicher %s (Verzeichnis %s) → %s", stName, st.Path, strings.Join(names, ", "))
				case "":
					step += " Speicher " + stName + " unbekannt"
				default:
					step += fmt.Sprintf(" Speicher %s (%s) liegt nicht auf Platten des Knotens", stName, st.Type)
				}
			}
			var found []string
			for _, n := range names {
				if d, ok := matchDisk(n, lay.disks); ok {
					k := "pve:" + vm.cluster.ID + "|" + vm.node + "|" + d.DevPath
					if out[k] == nil {
						out[k] = map[string][]string{}
					}
					g := who + "|" + where
					if !slices.Contains(out[k][g], key) {
						out[k][g] = append(out[k][g], key)
					}
					if !slices.Contains(found, d.DevPath) {
						found = append(found, d.DevPath)
					}
				}
			}
			if len(found) > 0 {
				step += " ⇒ " + vm.node + ": " + strings.Join(found, ", ")
			} else if len(names) > 0 {
				step += " ⇒ keine dieser Geräte unter den Platten von " + vm.node + " gefunden"
			}
			trace = append(trace, step)
		}
	}
	res := map[string]string{}
	for k, groups := range out {
		var parts []string
		for g, drives := range groups {
			who, where, _ := strings.Cut(g, "|")
			parts = append(parts, who+": "+strings.Join(drives, ", ")+" "+where)
		}
		sort.Strings(parts)
		res[k] = strings.Join(parts, "; ")
	}
	return res, true, trace
}

// underDir reports whether path lies in dir (/mnt/pve/data2 is not in /mnt/pve/data).
func underDir(p, dir string) bool {
	p, dir = path.Clean(p), path.Clean(dir)
	return p == dir || dir == "/" || strings.HasPrefix(p, dir+"/")
}
