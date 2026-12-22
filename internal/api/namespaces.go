package api

import (
	"context"
	"net/http"
	"time"

	"pk95proxbackup/internal/core"
)

// Namespaces of a datastore: list (everybody), create and delete (admin). Only empty namespaces
// nothing uses can be deleted; backups are never deleted here.

func (s *Server) listNamespaces(w http.ResponseWriter, r *http.Request) {
	_, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Minute)
	defer cancel()
	list, err := s.C.ListNamespaces(ctx, srv, r.PathValue("store"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (s *Server) createNamespace(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Parent string `json:"parent"`
		Name   string `json:"name"`
	}
	if !decode(w, r, &req) {
		return
	}
	_, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	store := r.PathValue("store")
	ns, errs, err := s.C.CreateNamespace(r.Context(), srv, store, req.Parent, req.Name)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		nsFail(w, err)
		return
	}
	s.C.Event("info", srv.Name, "Namespace angelegt", ns+" in "+store+" (von "+currentUser(r).Username+")")
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "ns": ns})
}

func (s *Server) deleteNamespace(w http.ResponseWriter, r *http.Request) {
	_, srv, err := s.C.PBS(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	store, ns := r.PathValue("store"), r.URL.Query().Get("ns")
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 2*time.Minute)
	defer cancel()
	if err := s.C.DeleteNamespace(ctx, srv, store, ns); err != nil {
		nsFail(w, err)
		return
	}
	s.C.Event("info", srv.Name, "Namespace gelöscht", ns+" in "+store+" – war leer (von "+currentUser(r).Username+")")
	ok(w)
}

// nsFail answers a refusal with 409 and the reason, a failure of the server as usual.
func nsFail(w http.ResponseWriter, err error) {
	if core.IsRefused(err) {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	fail(w, err)
}
