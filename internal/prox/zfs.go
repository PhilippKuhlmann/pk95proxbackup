package prox

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// ZFS pools of a Backup Server or a Proxmox VE node: the list (GET …/disks/zfs) and the state
// of one pool (GET …/disks/zfs/{name}, the parsed "zpool status"). Both APIs only read: there is
// no replace, offline or scrub – that stays a command in the shell of the server.

// ZPool is an entry of the pool list.
type ZPool struct {
	Name   string  `json:"name"`
	Health string  `json:"health"` // ONLINE, DEGRADED, FAULTED, …
	Size   flexInt `json:"size"`
	Alloc  flexInt `json:"alloc"`
	Free   flexInt `json:"free"`
	Frag   flexInt `json:"frag"`
}

// ZPoolStatus is the state of a pool with its devices.
type ZPoolStatus struct {
	Name    string
	State   string
	Status  string // what zpool status says is wrong ("One or more devices …")
	Action  string
	Scan    string // last or running scrub/resilver
	Errors  string // "No known data errors"
	Devices []ZDev // the vdev tree, depth first; the pool line itself is left out
}

// ZDev is a line of the vdev tree: a group (raidz1-0, mirror-0, logs …) or a disk.
type ZDev struct {
	Name  string `json:"name"` // wwn-0x…-part1, /dev/disk/by-id/…, sdc, or the GUID of a missing disk
	Depth int    `json:"depth"`
	State string `json:"state"`
	Read  int64  `json:"read"`
	Write int64  `json:"write"`
	Cksum int64  `json:"cksum"`
	Msg   string `json:"msg,omitempty"` // "was /dev/disk/by-id/…" for a missing disk
	Leaf  bool   `json:"leaf"`
}

// flexInt is a number Proxmox sends as number or as text.
type flexInt int64

func (f *flexInt) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), `"`)
	*f = 0
	if n, err := strconv.ParseInt(s, 10, 64); err == nil {
		*f = flexInt(n)
	} else if x, err := strconv.ParseFloat(s, 64); err == nil {
		*f = flexInt(x)
	}
	return nil
}

type zTree struct {
	Name     string          `json:"name"`
	State    string          `json:"state"`
	Status   string          `json:"status"`
	Action   string          `json:"action"`
	Scan     string          `json:"scan"`
	Errors   string          `json:"errors"`
	Read     flexInt         `json:"read"`
	Write    flexInt         `json:"write"`
	Cksum    flexInt         `json:"cksum"`
	Msg      string          `json:"msg"`
	Leaf     json.RawMessage `json:"leaf"`
	Children []zTree         `json:"children"`
}

// parseZTree flattens the tree Proxmox builds from "zpool status". The root carries the pool's
// fields; its first child is usually the pool line itself ("hddpool"), whose children are the
// vdevs. Further top-level children are "logs", "cache" and "spares".
func parseZTree(t zTree) ZPoolStatus {
	st := ZPoolStatus{Name: t.Name, State: t.State, Status: oneLine(t.Status), Action: oneLine(t.Action), Scan: oneLine(t.Scan), Errors: oneLine(t.Errors), Devices: []ZDev{}}
	var walk func(n zTree, depth int)
	walk = func(n zTree, depth int) {
		leaf := len(n.Children) == 0
		if l := strings.Trim(string(n.Leaf), `"`); l == "1" || l == "true" {
			leaf = true
		}
		st.Devices = append(st.Devices, ZDev{Name: n.Name, Depth: depth, State: n.State, Read: int64(n.Read), Write: int64(n.Write), Cksum: int64(n.Cksum), Msg: oneLine(n.Msg), Leaf: leaf})
		for _, c := range n.Children {
			walk(c, depth+1)
		}
	}
	for _, c := range t.Children {
		if c.Name == t.Name && len(c.Children) > 0 {
			if st.State == "" {
				st.State = c.State
			}
			for _, v := range c.Children {
				walk(v, 0)
			}
			continue
		}
		walk(c, 0)
	}
	return st
}

func oneLine(s string) string { return strings.Join(strings.Fields(s), " ") }

// ZPools lists the ZFS pools of the Backup Server.
func (p *PBS) ZPools(ctx context.Context) ([]ZPool, error) {
	var out []ZPool
	err := p.Do(ctx, http.MethodGet, "/nodes/localhost/disks/zfs", nil, &out)
	return out, err
}

// ZPoolStatus reads the state of a pool of the Backup Server.
func (p *PBS) ZPoolStatus(ctx context.Context, name string) (ZPoolStatus, error) {
	var t zTree
	if err := p.Do(ctx, http.MethodGet, "/nodes/localhost/disks/zfs/"+url.PathEscape(name), nil, &t); err != nil {
		return ZPoolStatus{}, err
	}
	if t.Name == "" {
		t.Name = name
	}
	return parseZTree(t), nil
}

// NodeZPools lists the ZFS pools of a Proxmox VE node.
func (p *PVE) NodeZPools(ctx context.Context, node string) ([]ZPool, error) {
	var out []ZPool
	err := p.Do(ctx, http.MethodGet, "/nodes/"+url.PathEscape(node)+"/disks/zfs", nil, &out)
	return out, err
}

// NodeZPoolStatus reads the state of a pool of a Proxmox VE node.
func (p *PVE) NodeZPoolStatus(ctx context.Context, node, name string) (ZPoolStatus, error) {
	var t zTree
	if err := p.Do(ctx, http.MethodGet, "/nodes/"+url.PathEscape(node)+"/disks/zfs/"+url.PathEscape(name), nil, &t); err != nil {
		return ZPoolStatus{}, err
	}
	if t.Name == "" {
		t.Name = name
	}
	return parseZTree(t), nil
}
