package fake

import (
	"net/http"
	"strings"
	"time"

	"pk95proxbackup/internal/prox"
)

// ZFS pools of the simulated Backup Server, served like PBS does (GET /nodes/localhost/disks/zfs
// and …/zfs/{name}). Replacing a disk happens in the shell, so tests and the demo change the
// pool with SetZPool.

// ZPool is a simulated pool.
type ZPool struct {
	Name, State, Status, Action, Scan, Errors string
	Size, Alloc                               int64
	Devs                                      []ZDev // depth first; depth 0 hangs under the pool line
}

// ZDev is a line of the vdev tree.
type ZDev struct {
	Name, State        string
	Depth              int
	Read, Write, Cksum int64
	Msg                string
}

// SetZPool adds or replaces a pool.
func (p *PBS) SetZPool(z ZPool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.zpools == nil {
		p.zpools = map[string]ZPool{}
	}
	p.zpools[z.Name] = z
}

// DropZPool removes a pool.
func (p *PBS) DropZPool(name string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	delete(p.zpools, name)
}

// serveZFS answers the two ZFS routes; false when the path is none of them.
func (p *PBS) serveZFS(w http.ResponseWriter, path string) bool {
	if path == "/nodes/localhost/disks/zfs" {
		out := []map[string]any{}
		for _, z := range p.zpools {
			out = append(out, map[string]any{"name": z.Name, "health": z.State, "size": z.Size, "alloc": z.Alloc, "free": z.Size - z.Alloc, "frag": 3, "dedup": 1})
		}
		data(w, out)
		return true
	}
	name, ok := strings.CutPrefix(path, "/nodes/localhost/disks/zfs/")
	if !ok {
		return false
	}
	z, ok := p.zpools[name]
	if !ok {
		apiErr(w, 500, "zpool '"+name+"' not found")
		return true
	}
	data(w, zfsTree(z))
	return true
}

// zfsTree builds the answer of PBS: the root carries the pool's fields, its child is the pool
// line with the vdevs below.
func zfsTree(z ZPool) map[string]any {
	type node = map[string]any
	pool := node{"name": z.Name, "state": z.State, "read": 0, "write": 0, "cksum": 0, "leaf": 0, "children": []node{}}
	stack := []node{pool}
	for i, d := range z.Devs {
		n := node{"name": d.Name, "state": d.State, "read": d.Read, "write": d.Write, "cksum": d.Cksum, "leaf": 1}
		if d.Msg != "" {
			n["msg"] = d.Msg
		}
		if i+1 < len(z.Devs) && z.Devs[i+1].Depth > d.Depth {
			n["leaf"], n["children"] = 0, []node{}
		}
		stack = stack[:d.Depth+1]
		parent := stack[d.Depth]
		parent["children"] = append(parent["children"].([]node), n)
		stack = append(stack, n)
	}
	root := node{"name": z.Name, "state": z.State, "errors": z.Errors, "leaf": 0, "children": []node{pool}}
	for k, v := range map[string]string{"status": z.Status, "action": z.Action, "scan": z.Scan} {
		if v != "" {
			root[k] = v
		}
	}
	return root
}

// DemoZFS gives the office server four built-in disks in a RAIDZ1 pool: one Seagate failed
// (FAULTED, with pending sectors), and a new disk lies in the server that still carries the
// metadata of an old RAID controller – the case "Platte tauschen" is made for.
func DemoZFS(p *PBS) {
	type disk struct{ name, model, serial, wwn string }
	pool := []disk{
		{"sdc", "ST4000NM0035-1V4107", "ZC1BMAZ9", "0x5000c500b699bcb6"},
		{"sdd", "ST4000NM0035-1V4107", "ZC1A91E7", "0x5000c500b4c31be7"},
		{"sde", "HGST HUS724040ALA640", "PN1334PEJ4XAVS", "0x5000cca250de6aea"},
		{"sdf", "ST4000NM0035-1V4107", "ZC1856RM", "0x5000c500b2bef023"},
	}
	size := int64(4000787030016)
	z := ZPool{Name: "hddpool", State: "DEGRADED", Size: 4 * size * 98 / 100, Alloc: 6400 * gib, Errors: "No known data errors",
		Status: "One or more devices are faulted in response to persistent errors. Sufficient replicas exist for the pool to continue functioning in a degraded state.",
		Action: "Replace the faulted device, or use 'zpool clear' to mark the device repaired.",
		Scan:   "scrub repaired 0B in 04:58:18 with 0 errors on " + time.Now().AddDate(0, -6, 0).Format("Mon Jan 2 15:04:05 2006"),
		Devs:   []ZDev{{Name: "raidz1-0", State: "DEGRADED"}}}
	for _, d := range pool {
		p.PlugDisk(prox.Disk{Name: d.name, DevPath: "/dev/" + d.name, Size: size, Vendor: "ATA", Model: d.model, Serial: d.serial, WWN: d.wwn, DiskType: "hdd", Used: "zfs", GPT: true,
			Partitions: []prox.Partition{{Name: d.name + "1", DevPath: "/dev/" + d.name + "1", Size: size - 8*1024*1024, Used: "zfs"}, {Name: d.name + "9", DevPath: "/dev/" + d.name + "9", Size: 8 * 1024 * 1024, Used: "zfs"}}})
		dev := ZDev{Name: "/dev/disk/by-id/wwn-" + d.wwn + "-part1", State: "ONLINE", Depth: 1}
		if d.name == "sdd" {
			dev.State, dev.Read, dev.Cksum, dev.Msg = "FAULTED", 3, 2, "too many errors"
		}
		z.Devs = append(z.Devs, dev)
	}
	p.SetZPool(z)
	p.SetSmart("sdc", SmartATA("passed", 1, 0, 30905, 49))
	p.SetSmart("sdd", SmartATA("passed", 2033, 12, 30816, 50))
	p.SetSmart("sde", SmartATA("passed", 30, 0, 55997, 50))
	p.SetSmart("sdf", SmartATA("passed", 0, 0, 39154, 51))
	p.SetSmart("sdg", SmartATA("passed", 0, 0, 12, 33))
	p.PlugDisk(prox.Disk{Name: "sdg", DevPath: "/dev/sdg", Size: size, Vendor: "ATA", Model: "ST4000NM000A-2HZ100", Serial: "WJG1VT5L", WWN: "0x5000c500d41c4b34", DiskType: "hdd", Used: "filesystem"})
}
