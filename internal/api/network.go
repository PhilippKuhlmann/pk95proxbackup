package api

import (
	"net/http"

	"pk95proxbackup/internal/core"
)

func (s *Server) writeNetwork(w http.ResponseWriter, r *http.Request, check bool) {
	flows, problems := s.C.NetFlows(r.Context())
	if check {
		s.C.CheckNetFlows(r.Context(), flows)
	}
	writeJSON(w, http.StatusOK, struct {
		Flows    []core.NetFlow `json:"flows"`
		Problems []string       `json:"problems"`
	}{flows, problems})
}

// getNetwork lists which connections the setup needs.
func (s *Server) getNetwork(w http.ResponseWriter, r *http.Request) { s.writeNetwork(w, r, false) }

// checkNetwork also tries them.
func (s *Server) checkNetwork(w http.ResponseWriter, r *http.Request) { s.writeNetwork(w, r, true) }
