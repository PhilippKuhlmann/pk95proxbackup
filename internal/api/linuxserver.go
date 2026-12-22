package api

import (
	"context"
	"net/http"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/hostexec"
)

// Linux servers (and the configuration of connected Backup Servers) backed up over SSH, see
// core/linuxserver.go.

func (s *Server) getLinuxServers(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, map[string]any{"servers": s.C.LinuxServerViews(ctx), "ssh_key": hostexec.PublicKey(s.C.Signer),
		"default_paths": core.LinuxDefaultPaths})
}

// linuxServerReq is what the form sends; the ID comes from the name (new) or the path.
type linuxServerReq struct {
	Name     string   `json:"name"`
	Host     string   `json:"host"`
	Port     int      `json:"port"`
	PBS      string   `json:"pbs"`
	Server   string   `json:"server"`
	Store    string   `json:"store"`
	NS       string   `json:"ns"`
	Paths    []string `json:"paths"`
	Excludes []string `json:"excludes"`
	Time     string   `json:"time"`
	Keep     int      `json:"keep"`
	Enabled  bool     `json:"enabled"`
}

func (q linuxServerReq) server(id string) core.LinuxServer {
	return core.LinuxServer{ID: id, Name: q.Name, Host: q.Host, Port: q.Port, PBS: q.PBS, Server: q.Server, Store: q.Store, NS: q.NS,
		Paths: q.Paths, Excludes: q.Excludes, Time: q.Time, Keep: q.Keep, Enabled: q.Enabled}
}

func (s *Server) saveLinuxServer(w http.ResponseWriter, r *http.Request, id string, create bool) {
	var req linuxServerReq
	if !decode(w, r, &req) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	ls, errs, err := s.C.SaveLinuxServer(ctx, req.server(id), create)
	if err != nil {
		fail(w, err)
		return
	}
	if fieldErrs(w, errs) {
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": ls.ID})
}

func (s *Server) postLinuxServer(w http.ResponseWriter, r *http.Request) {
	s.saveLinuxServer(w, r, "", true)
}

func (s *Server) putLinuxServer(w http.ResponseWriter, r *http.Request) {
	s.saveLinuxServer(w, r, r.PathValue("id"), false)
}

func (s *Server) deleteLinuxServer(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	if err := s.C.DeleteLinuxServer(ctx, r.PathValue("id")); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

func (s *Server) checkLinuxServer(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	res, err := s.C.CheckLinuxServer(ctx, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// installLinuxClient installs proxmox-backup-client on the server; the output is shown, also
// when the installation fails.
func (s *Server) installLinuxClient(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 11*time.Minute)
	defer cancel()
	out, err := s.C.InstallLinuxClient(ctx, r.PathValue("id"))
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": err.Error(), "output": out})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "output": out})
}

func (s *Server) runLinuxServer(w http.ResponseWriter, r *http.Request) {
	if err := s.C.StartLinuxBackup(r.PathValue("id")); err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	ok(w)
}

// linuxPreset proposes the backup of a connected Backup Server's configuration.
func (s *Server) linuxPreset(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	ls, warn, err := s.C.LinuxPreset(ctx, r.PathValue("pbs"))
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"server": ls, "warning": warn})
}
