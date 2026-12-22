package api

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"pk95proxbackup/internal/core"
)

// Writing a single file from a backup back into its running guest (see core/writeback.go).
// The backup is named by the same query as the file browser and the download uses; the guest
// is always the one the backup belongs to – there is no parameter for another one.

// writebackSource reads the query, checks the backup is a guest's and that the cluster asked
// for is the one its guest lives in.
func (s *Server) writebackSource(w http.ResponseWriter, r *http.Request) (core.WritebackSource, bool) {
	q := r.URL.Query()
	typ := q.Get("type")
	if typ == "host" {
		writeErr(w, http.StatusBadRequest, "Host-Sicherungen lassen sich nicht in einen Gast zurückschreiben – bitte herunterladen.")
		return core.WritebackSource{}, false
	}
	if typ != "vm" && typ != "ct" {
		writeErr(w, http.StatusBadRequest, "Sicherung nicht angegeben.")
		return core.WritebackSource{}, false
	}
	if p := q.Get("path"); p == "" || !b64PathRe.MatchString(p) {
		writeErr(w, http.StatusBadRequest, "Ungültiger Pfad.")
		return core.WritebackSource{}, false
	}
	v, good := s.resolveVolume(w, r)
	if !good {
		return core.WritebackSource{}, false
	}
	srv, err := s.C.Server(q.Get("pbs"))
	if err != nil {
		fail(w, err)
		return core.WritebackSource{}, false
	}
	vmid, _ := strconv.Atoi(v.id)
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	owner, found := s.writebackCluster(ctx, srv, q.Get("store"), q.Get("ns"), typ, vmid)
	kind := map[string]string{"vm": "VM", "ct": "Container"}[typ]
	if !found {
		writeErr(w, http.StatusConflict, fmt.Sprintf("%s %d gibt es in keinem verbundenen Proxmox VE mehr. Zurückschreiben geht nur in denselben Gast – die Datei bitte herunterladen.", kind, vmid))
		return core.WritebackSource{}, false
	}
	if owner != v.cluster.ID {
		writeErr(w, http.StatusForbidden, fmt.Sprintf("Diese Sicherung gehört zu %s %d in einem anderen Proxmox VE. Zurückschreiben geht nur in den Gast, von dem sie stammt.", kind, vmid))
		return core.WritebackSource{}, false
	}
	return core.WritebackSource{Cluster: v.cluster, ReadNode: v.node, Storage: v.storage, Volume: v.volume, Path: q.Get("path"),
		Type: typ, VMID: vmid, Time: v.time}, true
}

// writebackCluster is the cluster whose guest a backup belongs to, decided as the restore page
// does (sourceGuests): the cluster that has a guest of that type and ID, with the same ID in
// several clusters the one that writes into the datastore and namespace of the backup.
func (s *Server) writebackCluster(ctx context.Context, srv core.PBSServer, store, ns, typ string, vmid int) (string, bool) {
	want := map[string]string{"vm": "qemu", "ct": "lxc"}[typ]
	clusters, _ := s.C.Clusters()
	first := ""
	for _, cl := range clusters {
		pve := s.C.PVEClient(cl)
		list, err := pve.Guests(ctx)
		if err != nil {
			continue
		}
		has := false
		for _, g := range list {
			if g.VMID == vmid && g.Type == want {
				has = true
			}
		}
		if !has {
			continue
		}
		if first == "" {
			first = cl.ID
		}
		sts, err := pve.Storages(ctx)
		if err != nil {
			continue
		}
		for _, st := range sts {
			if m, ok := s.matchServer(st); ok && m.ID == srv.ID && st.Type == "pbs" && st.Datastore == store && st.Namespace == ns {
				return cl.ID, true
			}
		}
	}
	return first, first != ""
}

// writebackInfo checks the guest and suggests the target: GET /api/restore/writeback.
func (s *Server) writebackInfo(w http.ResponseWriter, r *http.Request) {
	src, good := s.writebackSource(w, r)
	if !good {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Minute)
	defer cancel()
	info, err := s.C.WritebackInfo(ctx, src)
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, info)
}

// writeback starts writing the file into the guest: POST /api/restore/writeback.
func (s *Server) writeback(w http.ResponseWriter, r *http.Request) {
	var req core.WritebackRequest
	if !decode(w, r, &req) {
		return
	}
	src, good := s.writebackSource(w, r)
	if !good {
		return
	}
	req.By = currentUser(r).Username
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Minute)
	defer cancel()
	job, errs, err := s.C.StartWriteback(ctx, src, req)
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	if fieldErrs(w, errs) {
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (s *Server) writebackJob(w http.ResponseWriter, r *http.Request) {
	job, ok := s.C.Writeback(r.PathValue("id"))
	if !ok {
		writeErr(w, http.StatusNotFound, "Unbekannter Vorgang.")
		return
	}
	writeJSON(w, http.StatusOK, job)
}
