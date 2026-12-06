package api

import (
	"net/http"
	"strconv"
)

// putNoBackup marks a guest as deliberately not backed up, or takes the mark away (see
// core/nobackup.go).
func (s *Server) putNoBackup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		On   bool   `json:"on"`
		Note string `json:"note"`
	}
	if !decode(w, r, &req) {
		return
	}
	vmid, err := strconv.Atoi(r.PathValue("vmid"))
	if err != nil || vmid <= 0 {
		writeErr(w, http.StatusBadRequest, "Gast unbekannt.")
		return
	}
	if err := s.C.SetNoBackup(r.Context(), r.PathValue("cluster"), vmid, req.On, req.Note, currentUser(r).Username); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	ok(w)
}
