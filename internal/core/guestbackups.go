package core

import (
	"cmp"
	"context"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"
)

// Deleting all backups of a guest (a VM or container that is gone or not wanted any more): where
// they lie on all Backup Servers and datastores, and removing them there. Protected backups stay
// (their protection is lifted on purpose, one by one); USB disks that are not plugged in are
// listed but can only be cleaned when they are.

// GuestBackupPlace is a datastore that holds backups of a guest.
type GuestBackupPlace struct {
	Server     string `json:"server"`
	ServerName string `json:"server_name"`
	Store      string `json:"store"`
	NS         string `json:"ns,omitempty"` // namespace
	Kind       string `json:"kind"`         // fixed, cloud, usb, archive
	Label      string `json:"label,omitempty"`
	Count      int    `json:"count"`
	Protected  int    `json:"protected"`
	Last       int64  `json:"last"`
	Mounted    bool   `json:"mounted"` // false: a disk that is not plugged in (known from its last read)
	// Cluster names the Proxmox VE whose storages write there ("" for copies and USB disks).
	Cluster string `json:"cluster,omitempty"`
	Guest   string `json:"guest,omitempty"` // name in the newest backup there
	// Match: the backups there belong to the guest the dialog is for (see backupOwners); only
	// those are chosen at first. VM 100 of another cluster is another guest.
	Match bool `json:"match"`
}

// GuestBackups is what the appliance knows about the backups of a guest.
type GuestBackups struct {
	Type   string             `json:"type"`
	ID     string             `json:"bid"`
	Name   string             `json:"name"`
	Places []GuestBackupPlace `json:"places"`
	InJob  []string           `json:"in_job"` // clusters whose backup jobs still save the guest
	Errors []string           `json:"errors"`
}

// checkGuestID accepts "vm" or "ct" and a plain VMID.
func checkGuestID(typ, id string) error {
	if typ != "vm" && typ != "ct" {
		return fmt.Errorf("unbekannter Typ „%s“", typ)
	}
	if n, err := strconv.Atoi(id); err != nil || n < 1 || strconv.Itoa(n) != id {
		return fmt.Errorf("„%s“ ist keine VM- oder Container-ID", id)
	}
	return nil
}

// FindGuestBackups lists the datastores with backups of a guest; cluster is the Proxmox VE the
// guest belongs to ("": the one that has it, if only one does).
func (c *Core) FindGuestBackups(ctx context.Context, typ, id, cluster string) (GuestBackups, error) {
	if err := checkGuestID(typ, id); err != nil {
		return GuestBackups{}, err
	}
	out := GuestBackups{Type: typ, ID: id, Places: []GuestBackupPlace{}, InJob: []string{}, Errors: []string{}}
	rots, _ := c.Rotations()
	archives, _ := c.Archives()
	label := map[string][2]string{} // server|store → kind, label
	for _, r := range rots {
		for _, d := range r.Disks {
			label[usageKey(r.ServerID, d.Store)] = [2]string{"usb", r.Name + " · " + d.Label}
		}
	}
	for _, a := range archives {
		label[usageKey(a.ServerID, a.Store)] = [2]string{"archive", a.Name}
	}
	servers, _ := c.Servers()
	var mu sync.Mutex
	var wg sync.WaitGroup
	group := typ + "/" + id
	var newest int64
	for _, srv := range servers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			pbs := c.PBSClient(srv)
			usage, err := pbs.Usage(ctx)
			if err != nil {
				mu.Lock()
				out.Errors = append(out.Errors, srv.Name+": "+err.Error())
				mu.Unlock()
				return
			}
			cloud := map[string]bool{}
			if cfgs, err := pbs.Datastores(ctx); err == nil {
				for _, d := range cfgs {
					cloud[d.Name] = strings.Contains(d.Backend, "type=s3")
				}
			}
			for _, u := range usage {
				pl := GuestBackupPlace{Server: srv.ID, ServerName: srv.Name, Store: u.Store, Kind: "fixed", Mounted: u.MountStatus != "notmounted"}
				if l, ok := label[usageKey(srv.ID, u.Store)]; ok {
					pl.Kind, pl.Label = l[0], l[1]
				} else if cloud[u.Store] {
					pl.Kind = "cloud"
				}
				if !pl.Mounted {
					if g, ok := c.StoreContentCached(srv.ID, u.Store).Groups[group]; ok && g.Count > 0 {
						for ns, n := range g.namespaces() {
							x := pl
							x.Count, x.Last, x.NS = n.Count, n.Last, ns
							mu.Lock()
							out.Places = append(out.Places, x)
							mu.Unlock()
						}
					}
					continue
				}
				snaps, err := pbs.AllSnapshots(ctx, u.Store)
				if err != nil {
					mu.Lock()
					out.Errors = append(out.Errors, srv.Name+" / "+u.Store+": "+err.Error())
					mu.Unlock()
					continue
				}
				// one place per namespace that holds backups of the guest
				byNS := map[string]*GuestBackupPlace{}
				var order []string
				for _, sn := range snaps {
					if sn.Type != typ || sn.ID != id {
						continue
					}
					p := byNS[sn.NS]
					if p == nil {
						x := pl
						x.NS = sn.NS
						p = &x
						byNS[sn.NS] = p
						order = append(order, sn.NS)
					}
					p.Count++
					if sn.Protected {
						p.Protected++
					}
					if sn.Time > p.Last {
						p.Last = sn.Time
						p.Guest = strings.TrimSpace(strings.SplitN(sn.Comment, "\n", 2)[0])
					}
					mu.Lock()
					if sn.Comment != "" && sn.Time > newest {
						newest, out.Name = sn.Time, sn.Comment
					}
					mu.Unlock()
				}
				mu.Lock()
				for _, ns := range order {
					out.Places = append(out.Places, *byNS[ns])
				}
				mu.Unlock()
			}
		}()
	}
	// still in a backup job of a cluster? And which cluster writes where.
	clusters, _ := c.Clusters()
	owners := newBackupOwners()
	clusterName := map[string]string{}
	var has []string // clusters with this guest
	unsure := false  // a cluster did not say which guests it has or where it writes
	liveName := ""
	for _, cl := range clusters {
		clusterName[cl.ID] = cl.Name
		wg.Add(1)
		go func() {
			defer wg.Done()
			pve := c.PVEClient(cl)
			guests, err := pve.Guests(ctx)
			if err != nil {
				mu.Lock()
				out.Errors = append(out.Errors, cl.Name+": "+err.Error())
				unsure = true
				mu.Unlock()
				return
			}
			var written []string
			if sts, err := pve.Storages(ctx); err == nil {
				written = c.storageNamespaces(sts)
			} else {
				mu.Lock()
				out.Errors = append(out.Errors, cl.Name+": Speicher nicht lesbar ("+err.Error()+")")
				unsure = true
				mu.Unlock()
			}
			mu.Lock()
			owners.add(cl.ID, written, guests)
			mu.Unlock()
			for _, g := range guests {
				if strconv.Itoa(g.VMID) != id || (g.Type == "lxc") != (typ == "ct") {
					continue
				}
				mu.Lock()
				has = append(has, cl.ID)
				mu.Unlock()
				nb, err := pve.NotBackedUp(ctx)
				if err != nil {
					mu.Lock()
					out.Errors = append(out.Errors, cl.Name+": Sicherungsjobs nicht lesbar ("+err.Error()+")")
					mu.Unlock()
					return
				}
				in := true
				for _, x := range nb {
					if x.VMID == g.VMID {
						in = false
					}
				}
				mu.Lock()
				liveName = g.Name
				if in {
					out.InJob = append(out.InJob, cl.Name)
				}
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if liveName != "" {
		out.Name = liveName
	}
	if cluster == "" && len(has) == 1 {
		cluster = has[0]
	}
	vmid, _ := strconv.Atoi(id)
	for i := range out.Places {
		p := &out.Places[i]
		var names []string
		for _, cl := range owners.writersOf(p.Server, p.Store, p.NS) {
			names = append(names, cmp.Or(clusterName[cl], cl))
		}
		sort.Strings(names)
		p.Cluster = strings.Join(names, ", ")
		switch {
		case unsure && len(names) == 0: // may belong to the cluster that did not answer
		case cluster != "":
			p.Match = owners.belongs(cluster, vmid, p.Server, p.Store, p.NS)
		default: // the guest is gone: all its backups, unless another cluster has the ID
			p.Match = !unsure && len(owners.vmids[vmid]) == 0
		}
	}
	sort.Strings(out.Errors)
	sort.Slice(out.Places, func(i, j int) bool {
		a, b := out.Places[i], out.Places[j]
		if a.ServerName != b.ServerName {
			return a.ServerName < b.ServerName
		}
		if a.Store != b.Store {
			return a.Store < b.Store
		}
		return a.NS < b.NS
	})
	sort.Strings(out.InJob)
	return out, nil
}

// GuestDeleteResult says what deleting the backups of a guest did.
type GuestDeleteResult struct {
	Deleted int      `json:"deleted"`
	Kept    []string `json:"kept"`   // protected backups left, per datastore
	Failed  []string `json:"failed"` // datastores that could not be cleaned
}

// DeleteGuestBackups removes the backups of a guest from the given datastores
// ("server/store" or "server/store/namespace"). Protected backups stay.
func (c *Core) DeleteGuestBackups(ctx context.Context, typ, id string, places []string) (GuestDeleteResult, error) {
	res := GuestDeleteResult{Kept: []string{}, Failed: []string{}}
	if err := checkGuestID(typ, id); err != nil {
		return res, err
	}
	for _, p := range places {
		srvID, rest, ok := strings.Cut(p, "/")
		store, ns, _ := strings.Cut(rest, "/")
		if !ok || store == "" {
			res.Failed = append(res.Failed, p+": unbekannter Datastore")
			continue
		}
		pbs, srv, err := c.PBS(srvID)
		if err != nil {
			res.Failed = append(res.Failed, p+": "+err.Error())
			continue
		}
		where := srv.Name + " / " + store
		if ns != "" {
			where += " / " + ns
		}
		snaps, err := pbs.Snapshots(ctx, store, ns)
		if err != nil {
			res.Failed = append(res.Failed, where+": "+err.Error())
			continue
		}
		var mine []int64
		protected := 0
		for _, sn := range snaps {
			if sn.Type == typ && sn.ID == id {
				if sn.Protected {
					protected++
				} else {
					mine = append(mine, sn.Time)
				}
			}
		}
		deleted := 0
		if protected == 0 && len(mine) > 0 {
			// the whole group at once (owner and notes go too)
			if err := pbs.DeleteGroup(ctx, store, ns, typ, id); err != nil {
				res.Failed = append(res.Failed, where+": "+err.Error())
				continue
			}
			deleted = len(mine)
		} else {
			for _, t := range mine {
				if err := pbs.DeleteSnapshot(ctx, store, ns, typ, id, t); err != nil {
					res.Failed = append(res.Failed, where+": "+err.Error())
					break
				}
				deleted++
			}
		}
		if protected > 0 {
			res.Kept = append(res.Kept, fmt.Sprintf("%s: %d geschützt", where, protected))
		}
		res.Deleted += deleted
		c.forgetSnapshots(srv.ID, store, ns, typ, id, deleted)
		if groups, err := pbs.AllGroups(ctx, store); err == nil {
			c.SaveContent(srv.ID, store, groups)
		}
	}
	return res, nil
}
