package prox

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

func guestPath(node, typ string, vmid int) string {
	kind := "qemu"
	if typ == "lxc" || typ == "ct" {
		kind = "lxc"
	}
	return "/nodes/" + url.PathEscape(node) + "/" + kind + "/" + strconv.Itoa(vmid)
}

// GuestConfig returns the configuration of a VM or container (raw key/value map).
func (p *PVE) GuestConfig(ctx context.Context, node, typ string, vmid int) (map[string]any, error) {
	var out map[string]any
	err := p.Do(ctx, http.MethodGet, guestPath(node, typ, vmid)+"/config", nil, &out)
	return out, err
}

// SetGuestConfig changes options of a VM or container.
func (p *PVE) SetGuestConfig(ctx context.Context, node, typ string, vmid int, params Params) error {
	return p.Do(ctx, http.MethodPut, guestPath(node, typ, vmid)+"/config", params, nil)
}

// GuestStatus is GET …/status/current.
type GuestStatus struct {
	Status    string `json:"status"`    // running, stopped
	QMPStatus string `json:"qmpstatus"` // running, paused, …
	Agent     int    `json:"agent"`     // 1 = guest agent enabled in the config
	Uptime    int64  `json:"uptime"`
	Lock      string `json:"lock"`
}

// GuestStatus returns the current state of a guest.
func (p *PVE) GuestStatus(ctx context.Context, node, typ string, vmid int) (GuestStatus, error) {
	var st GuestStatus
	err := p.Do(ctx, http.MethodGet, guestPath(node, typ, vmid)+"/status/current", nil, &st)
	return st, err
}

// GuestAction starts, stops or shuts down a guest and returns the task.
func (p *PVE) GuestAction(ctx context.Context, node, typ string, vmid int, action string, params Params) (string, error) {
	var upid string
	err := p.Do(ctx, http.MethodPost, guestPath(node, typ, vmid)+"/status/"+action, params, &upid)
	return upid, err
}

// DestroyGuest deletes a guest with its disks (purge also removes it from jobs and HA).
func (p *PVE) DestroyGuest(ctx context.Context, node, typ string, vmid int) (string, error) {
	var upid string
	params := Params{"purge": true, "destroy-unreferenced-disks": true}
	if typ == "lxc" || typ == "ct" {
		params["force"] = true
	}
	err := p.Do(ctx, http.MethodDelete, guestPath(node, typ, vmid), params, &upid)
	return upid, err
}

// ReassignDisk moves a disk of a stopped VM to another VM on the same node (Proxmox VE 7.2+:
// move_disk with target-vmid) and attaches it there as targetDisk. It returns the task.
func (p *PVE) ReassignDisk(ctx context.Context, node string, vmid int, disk string, target int, targetDisk string) (string, error) {
	var upid string
	err := p.Do(ctx, http.MethodPost, guestPath(node, "qemu", vmid)+"/move_disk",
		Params{"disk": disk, "target-vmid": target, "target-disk": targetDisk}, &upid)
	return upid, err
}

// AgentPing asks the QEMU guest agent of a VM whether it answers.
func (p *PVE) AgentPing(ctx context.Context, node string, vmid int) error {
	return p.Do(ctx, http.MethodPost, guestPath(node, "qemu", vmid)+"/agent/ping", nil, nil)
}

// AgentFileRead reads a (small) file inside a VM through the guest agent.
func (p *PVE) AgentFileRead(ctx context.Context, node string, vmid int, file string) (string, error) {
	var out struct {
		Content string `json:"content"`
	}
	err := p.Do(ctx, http.MethodGet, guestPath(node, "qemu", vmid)+"/agent/file-read", Params{"file": file}, &out)
	return out.Content, err
}

// AgentFileWriteMax is the most characters Proxmox VE takes as content of one agent/file-write.
const AgentFileWriteMax = 61440

// AgentFileWrite writes a file inside a VM through the guest agent. content is base64 already
// (encode=0, so binary data passes unchanged) and at most AgentFileWriteMax characters long; an
// existing file is replaced.
func (p *PVE) AgentFileWrite(ctx context.Context, node string, vmid int, file, content string) error {
	return p.Do(ctx, http.MethodPost, guestPath(node, "qemu", vmid)+"/agent/file-write",
		Params{"file": file, "content": content, "encode": false}, nil)
}

// AgentExec runs a program inside a VM through the guest agent and waits for it (at most until
// ctx ends). It returns what the program wrote and its exit code.
func (p *PVE) AgentExec(ctx context.Context, node string, vmid int, command []string) (string, int, error) {
	var started struct {
		PID int `json:"pid"`
	}
	if err := p.Do(ctx, http.MethodPost, guestPath(node, "qemu", vmid)+"/agent/exec", Params{"command": command}, &started); err != nil {
		return "", 0, err
	}
	for {
		var st struct {
			Exited   int    `json:"exited"`
			ExitCode int    `json:"exitcode"`
			Out      string `json:"out-data"`
			Err      string `json:"err-data"`
		}
		if err := p.Do(ctx, http.MethodGet, guestPath(node, "qemu", vmid)+"/agent/exec-status", Params{"pid": started.PID}, &st); err != nil {
			return "", 0, err
		}
		if st.Exited != 0 {
			return st.Out + st.Err, st.ExitCode, nil
		}
		select {
		case <-ctx.Done():
			return "", 0, ctx.Err()
		case <-time.After(time.Second):
		}
	}
}

// AgentOSInfo returns the pretty name of the guest OS (via the agent).
func (p *PVE) AgentOSInfo(ctx context.Context, node string, vmid int) (string, string) {
	var os struct {
		Result struct {
			PrettyName string `json:"pretty-name"`
			Name       string `json:"name"`
		} `json:"result"`
	}
	var host struct {
		Result struct {
			HostName string `json:"host-name"`
		} `json:"result"`
	}
	_ = p.Do(ctx, http.MethodGet, guestPath(node, "qemu", vmid)+"/agent/get-osinfo", nil, &os)
	_ = p.Do(ctx, http.MethodGet, guestPath(node, "qemu", vmid)+"/agent/get-host-name", nil, &host)
	name := os.Result.PrettyName
	if name == "" {
		name = os.Result.Name
	}
	return name, host.Result.HostName
}

// NodeStatus is GET /nodes/{node}/status (memory).
type PVENodeStatus struct {
	Memory struct {
		Total int64 `json:"total"`
		Used  int64 `json:"used"`
		Free  int64 `json:"free"`
	} `json:"memory"`
	CPUInfo struct {
		CPUs int `json:"cpus"`
	} `json:"cpuinfo"`
}

// NodeStatus returns memory and CPUs of a node.
func (p *PVE) NodeStatus(ctx context.Context, node string) (PVENodeStatus, error) {
	var st PVENodeStatus
	err := p.Do(ctx, http.MethodGet, "/nodes/"+url.PathEscape(node)+"/status", nil, &st)
	return st, err
}

// StorageStatus returns total/used/avail of a storage on a node.
func (p *PVE) StorageStatus(ctx context.Context, node, storage string) (NodeStorage, error) {
	var st NodeStorage
	err := p.Do(ctx, http.MethodGet, "/nodes/"+url.PathEscape(node)+"/storage/"+url.PathEscape(storage)+"/status", nil, &st)
	return st, err
}

// Bridges lists the bridges (Linux bridge, OVS, SDN vnets) of a node.
func (p *PVE) Bridges(ctx context.Context, node string) ([]string, error) {
	var list []struct {
		Iface string `json:"iface"`
	}
	if err := p.Do(ctx, http.MethodGet, "/nodes/"+url.PathEscape(node)+"/network", Params{"type": "any_bridge"}, &list); err != nil {
		return nil, err
	}
	out := make([]string, 0, len(list))
	for _, b := range list {
		out = append(out, b.Iface)
	}
	return out, nil
}

// StopTask aborts a running task.
func (p *PVE) StopTask(ctx context.Context, upid string) error {
	return p.Do(ctx, http.MethodDelete, "/nodes/"+url.PathEscape(UPIDNode(upid))+"/tasks/"+url.PathEscape(upid), nil, nil)
}

// WaitTaskCtx waits for a task until it stops or the context ends.
func (p *PVE) WaitTaskCtx(ctx context.Context, upid string) (TaskStatus, error) {
	return p.WaitTask(ctx, upid, 1000*time.Hour)
}
