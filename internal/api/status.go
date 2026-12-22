package api

import (
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"pk95proxbackup/internal/core"
)

// GET /api/status is for monitoring: the state of the dashboard in one answer, as JSON or (with
// ?format=prometheus) as Prometheus metrics. It takes an API token ("Authorization: Bearer
// pk95pb_…") or the session of a signed-in user. The answer is 200 whatever the state; the
// state is in the body ("status": ok, warning, critical).

type statusIssue struct {
	Severity string `json:"severity"` // warning, critical
	Text     string `json:"text"`
	Link     string `json:"link,omitempty"` // the page that deals with it, when the address is known
}

type statusServer struct {
	Name    string `json:"name"`
	Online  bool   `json:"online"`
	Version string `json:"version,omitempty"`
}

type statusCluster struct {
	Name        string `json:"name"`
	Online      bool   `json:"online"`
	Guests      int    `json:"guests"`
	NotBackedUp int    `json:"not_backed_up"`
}

type statusDatastore struct {
	Server     string `json:"server"`
	Store      string `json:"store"`
	Used       int64  `json:"used"`
	Total      int64  `json:"total"`
	Percent    int    `json:"percent"`
	FullInDays *int   `json:"full_in_days,omitempty"` // only when full within 30 days
}

type statusRotation struct {
	Name        string `json:"name"`
	LastCopy    int64  `json:"last_copy"`
	Overdue     bool   `json:"overdue"`
	DisksInside int    `json:"disks_plugged_in"`
}

type statusOut struct {
	Status    string `json:"status"` // ok, warning, critical
	Summary   string `json:"summary"`
	Appliance struct {
		Name    string `json:"name"`
		Version string `json:"version"`
		URL     string `json:"url,omitempty"`
	} `json:"appliance"`
	Time   int64 `json:"time"`
	Counts struct {
		Critical int `json:"critical"`
		Warning  int `json:"warning"`
	} `json:"counts"`
	Issues []statusIssue `json:"issues"`
	ovFacts
	BackupServers []statusServer    `json:"backup_servers"`
	Clusters      []statusCluster   `json:"clusters"`
	Datastores    []statusDatastore `json:"datastores"`
	Rotations     []statusRotation  `json:"rotations"`
}

func (s *Server) getStatus(w http.ResponseWriter, r *http.Request) {
	raw := bearerToken(r)
	if raw == "" {
		// a signed-in user (any role) sees the same
		s.auth("GET /api/status", s.writeStatus).ServeHTTP(w, r)
		return
	}
	if _, err := s.checkAPIToken(r, raw); err != nil {
		code := http.StatusUnauthorized
		if errors.Is(err, errTokenLockout) {
			code = http.StatusTooManyRequests
		}
		w.Header().Set("WWW-Authenticate", `Bearer realm="pk95proxbackup"`)
		writeErr(w, code, err.Error())
		return
	}
	s.writeStatus(w, r)
}

func (s *Server) writeStatus(w http.ResponseWriter, r *http.Request) {
	format := r.URL.Query().Get("format")
	if format != "" && format != "json" && format != "prometheus" {
		writeErr(w, http.StatusBadRequest, "Unbekanntes Format – json oder prometheus.")
		return
	}
	// Monitoring sees what an administrator sees on the dashboard.
	d := s.overviewData(r.Context(), false, true)
	out := s.statusOf(&d, time.Now())
	if format == "prometheus" {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write([]byte(prometheusText(&out)))
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) statusOf(d *ovData, now time.Time) statusOut {
	var out statusOut
	out.Time = now.Unix()
	out.Appliance.Name, out.Appliance.Version, out.Appliance.URL = core.Hostname(), s.C.Version, s.C.PublicURL()
	base := strings.TrimRight(out.Appliance.URL, "/")
	out.Issues = []statusIssue{}
	for _, i := range d.Issues {
		sev := "warning"
		if i.Tone == "error" {
			sev = "critical"
			out.Counts.Critical++
		} else {
			out.Counts.Warning++
		}
		link := ""
		if base != "" {
			link = base + i.Href
		}
		out.Issues = append(out.Issues, statusIssue{Severity: sev, Text: i.Text, Link: link})
	}
	errs, warns := out.Counts.Critical, out.Counts.Warning
	switch {
	case errs > 0:
		out.Status = "critical"
		out.Summary = fmt.Sprintf("%d %s", errs, plural(errs, "Problem", "Probleme"))
		if warns > 0 {
			out.Summary += fmt.Sprintf(" und %d %s", warns, plural(warns, "Hinweis", "Hinweise"))
		}
	case warns > 0:
		out.Status = "warning"
		out.Summary = fmt.Sprintf("%d %s", warns, plural(warns, "Hinweis", "Hinweise"))
	default:
		out.Status, out.Summary = "ok", "Alles in Ordnung"
	}
	out.ovFacts = d.facts()
	full := map[string]int{}
	for _, x := range d.Space {
		full[x.ServerID+"\x00"+x.Store] = max(x.DaysLeft, 0)
	}
	out.BackupServers, out.Datastores = []statusServer{}, []statusDatastore{}
	for _, sv := range d.Overview.Servers {
		out.BackupServers = append(out.BackupServers, statusServer{Name: sv.Name, Online: sv.Online, Version: sv.Version})
		for _, ds := range sv.Datastores {
			if ds.Total == 0 || ds.MountStatus == "notmounted" {
				continue // a USB disk that is not plugged in
			}
			x := statusDatastore{Server: sv.Name, Store: ds.Store, Used: ds.Used, Total: ds.Total, Percent: pct(ds.Used, ds.Total)}
			if n, ok := full[sv.ID+"\x00"+ds.Store]; ok {
				x.FullInDays = &n
			}
			out.Datastores = append(out.Datastores, x)
		}
	}
	out.Clusters = []statusCluster{}
	for _, c := range d.Overview.Clusters {
		out.Clusters = append(out.Clusters, statusCluster{Name: c.Name, Online: c.Online, Guests: c.Guests, NotBackedUp: c.NotBackedUp})
	}
	out.Rotations = []statusRotation{}
	for _, x := range d.Overview.Rotations {
		in := 0
		for _, dk := range x.Disks {
			if dk.Present {
				in++
			}
		}
		out.Rotations = append(out.Rotations, statusRotation{Name: x.Name, LastCopy: x.LastCopy, Overdue: x.Overdue, DisksInside: in})
	}
	return out
}

// prometheusText writes the status in the text format of Prometheus (version 0.0.4).
func prometheusText(o *statusOut) string {
	var b strings.Builder
	metric := func(name, help string) {
		fmt.Fprintf(&b, "# HELP %s %s\n# TYPE %s gauge\n", name, help, name)
	}
	val := func(name string, v any, labels ...string) {
		b.WriteString(name)
		if len(labels) > 0 {
			b.WriteByte('{')
			for i := 0; i+1 < len(labels); i += 2 {
				if i > 0 {
					b.WriteByte(',')
				}
				fmt.Fprintf(&b, "%s=\"%s\"", labels[i], promEscape(labels[i+1]))
			}
			b.WriteByte('}')
		}
		fmt.Fprintf(&b, " %v\n", v)
	}
	bool01 := func(v bool) int {
		if v {
			return 1
		}
		return 0
	}
	state := map[string]int{"ok": 0, "warning": 1, "critical": 2}[o.Status]
	metric("pk95pb_info", "Version of the appliance.")
	val("pk95pb_info", 1, "name", o.Appliance.Name, "version", o.Appliance.Version)
	metric("pk95pb_status", "Overall state: 0 ok, 1 warning, 2 critical.")
	val("pk95pb_status", state)
	metric("pk95pb_issues", "Hints on the dashboard by severity.")
	val("pk95pb_issues", o.Counts.Critical, "severity", "critical")
	val("pk95pb_issues", o.Counts.Warning, "severity", "warning")
	metric("pk95pb_last_backup_timestamp_seconds", "End of the newest successful backup (0: none).")
	val("pk95pb_last_backup_timestamp_seconds", o.LastBackup)
	metric("pk95pb_last_usb_copy_timestamp_seconds", "Newest copy to a rotation disk (0: none).")
	val("pk95pb_last_usb_copy_timestamp_seconds", o.LastUSBCopy)
	metric("pk95pb_last_restore_test_timestamp_seconds", "End of the newest finished restore test (0: none).")
	val("pk95pb_last_restore_test_timestamp_seconds", o.LastRestoreTest)
	metric("pk95pb_backup_server_up", "Backup server reachable.")
	for _, x := range o.BackupServers {
		val("pk95pb_backup_server_up", bool01(x.Online), "server", x.Name)
	}
	metric("pk95pb_cluster_up", "Proxmox VE cluster reachable.")
	for _, x := range o.Clusters {
		val("pk95pb_cluster_up", bool01(x.Online), "cluster", x.Name)
	}
	metric("pk95pb_guests_not_backed_up", "VMs and containers in no backup job.")
	for _, x := range o.Clusters {
		val("pk95pb_guests_not_backed_up", x.NotBackedUp, "cluster", x.Name)
	}
	metric("pk95pb_datastore_used_bytes", "Used space of a datastore.")
	for _, x := range o.Datastores {
		val("pk95pb_datastore_used_bytes", x.Used, "server", x.Server, "store", x.Store)
	}
	metric("pk95pb_datastore_size_bytes", "Size of a datastore.")
	for _, x := range o.Datastores {
		val("pk95pb_datastore_size_bytes", x.Total, "server", x.Server, "store", x.Store)
	}
	rots := append([]statusRotation{}, o.Rotations...)
	sort.Slice(rots, func(i, j int) bool { return rots[i].Name < rots[j].Name })
	metric("pk95pb_rotation_last_copy_timestamp_seconds", "Newest copy of a rotation set (0: none).")
	for _, x := range rots {
		val("pk95pb_rotation_last_copy_timestamp_seconds", x.LastCopy, "rotation", x.Name)
	}
	metric("pk95pb_rotation_overdue", "Rotation set overdue (1) or not (0).")
	for _, x := range rots {
		val("pk95pb_rotation_overdue", bool01(x.Overdue), "rotation", x.Name)
	}
	return b.String()
}

func promEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`).Replace(s)
}
