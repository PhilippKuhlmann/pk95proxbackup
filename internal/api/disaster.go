package api

import (
	"context"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/prox"
)

// Disaster recovery (see core/disaster.go): the guests of a source with a suggested stage and
// an estimate, starting, following and stopping a run.

func (s *Server) listDisaster(w http.ResponseWriter, r *http.Request) {
	runs := s.C.DisasterRuns()
	if len(runs) > 10 {
		runs = runs[:10]
	}
	writeJSON(w, http.StatusOK, map[string]any{"runs": runs, "active": s.C.ActiveDisaster()})
}

// drGuestView is a guest the source holds, as the recovery form shows it.
type drGuestView struct {
	Type      string `json:"type"` // vm, ct
	ID        int    `json:"id"`
	Name      string `json:"name"`
	Backup    int64  `json:"backup"` // newest backup
	Count     int    `json:"count"`
	Size      int64  `json:"size"`
	Encrypted bool   `json:"encrypted"`
	Present   string `json:"present,omitempty"` // on the target Proxmox VE: its status
	Node      string `json:"node,omitempty"`
	Est       int64  `json:"est"`
	Basis     string `json:"basis"`
	Stage     int    `json:"stage"` // suggestion
}

var (
	stage1Re = regexp.MustCompile(`(?i)(^|[^a-z])(dc|ad|dns|domain|pihole|unbound|bind|firewall|opnsense|pfsense|router|gw|gateway)([^a-z]|$)`)
	stage2Re = regexp.MustCompile(`(?i)(sql|db|database|maria|postgres|mongo|redis|ldap)`)
)

// suggestStage: infrastructure first (directory, DNS, firewall), then databases, then the rest.
func suggestStage(name string) int {
	switch {
	case stage1Re.MatchString(name):
		return 1
	case stage2Re.MatchString(name):
		return 2
	}
	return 3
}

func (s *Server) disasterGuests(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	pbs, srv, err := s.C.PBS(q.Get("pbs"))
	if err != nil {
		fail(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	store := q.Get("store")
	all, err := s.sourceGuests(ctx, srv, store)
	if err != nil {
		fail(w, err)
		return
	}
	snaps, err := pbs.AllSnapshots(ctx, store)
	if err != nil {
		fail(w, err)
		return
	}
	// The backups the recovery restores from (see core.DRCandidates): a guest with backups in
	// two namespaces counts once, with its newest backup there.
	snaps = s.C.DRCandidates(ctx, q.Get("cluster"), srv.ID, store, snaps)
	newest := map[string]prox.Snapshot{}
	for _, sn := range snaps {
		k := sn.Type + "/" + sn.ID
		if sn.Time > newest[k].Time {
			newest[k] = sn
		}
	}
	var list []sourceGuest
	at := map[string]int{}
	for _, g := range all {
		typ := map[bool]string{true: "ct", false: "vm"}[g.Type == "lxc"]
		k := typ + "/" + strconv.Itoa(g.VMID)
		if sn, ok := newest[k]; ok && sn.NS != g.NS {
			continue // another guest with the same ID, or not the namespace restored from
		}
		if i, ok := at[k]; ok {
			if g.Last > list[i].Last {
				list[i] = g
			}
			continue
		}
		at[k] = len(list)
		list = append(list, g)
	}
	present := map[int]prox.Guest{}
	if pve, _, err := s.C.PVE(q.Get("cluster")); err == nil {
		if gs, err := pve.Guests(ctx); err == nil {
			for _, g := range gs {
				present[g.VMID] = g
			}
		}
	}
	out := []drGuestView{}
	sizes := map[int]int64{}
	for _, g := range list {
		typ := "vm"
		if g.Type == "lxc" {
			typ = "ct"
		}
		sn := newest[typ+"/"+strconv.Itoa(g.VMID)]
		v := drGuestView{Type: typ, ID: g.VMID, Name: g.Name, Backup: sn.Time, Count: g.Count, Size: sn.Size, Encrypted: sn.Fingerprint != "", Stage: suggestStage(g.Name)}
		if v.Backup == 0 {
			v.Backup = g.Last
		}
		if p, ok := present[g.VMID]; ok {
			v.Present, v.Node = p.Status, p.Node
		}
		sizes[g.VMID] = sn.Size
		out = append(out, v)
	}
	est := s.C.RestoreEstimates(q.Get("cluster"), sizes)
	for i := range out {
		if e, ok := est[out[i].ID]; ok {
			out[i].Est, out[i].Basis = e.Total(), e.Basis
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"guests": out})
}

// startDisaster starts a recovery; replacing guests that exist needs the password again.
func (s *Server) startDisaster(w http.ResponseWriter, r *http.Request) {
	var req core.DRRequest
	if !decode(w, r, &req) {
		return
	}
	if req.Replace && !s.takeConfirm(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	id, errs, err := s.C.StartDisasterRecovery(ctx, req, currentUser(r).Username)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id})
}

func (s *Server) cancelDisaster(w http.ResponseWriter, r *http.Request) {
	if !s.C.CancelDisaster() {
		writeErr(w, http.StatusConflict, "Es läuft keine Notfall-Wiederherstellung.")
		return
	}
	ok(w)
}
