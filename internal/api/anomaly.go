package api

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"pk95proxbackup/internal/core"
)

type anomalyView struct {
	core.BackupAnomaly
	Text string `json:"text"`
}

func anomalyViews(list []core.BackupAnomaly) []anomalyView {
	out := make([]anomalyView, 0, len(list))
	for _, a := range list {
		out = append(out, anomalyView{BackupAnomaly: a, Text: core.AnomalyText(a)})
	}
	return out
}

// listAnomalies returns the unusual backups (open and answered).
func (s *Server) listAnomalies(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"anomalies": anomalyViews(s.C.Anomalies())})
}

// ackAnomaly marks an unusual backup as checked.
func (s *Server) ackAnomaly(w http.ResponseWriter, r *http.Request) {
	n, err := s.C.AckAnomaly(r.Context(), r.PathValue("id"), currentUser(r).Username)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"closed": n})
}

// getAnomalyRules returns the limits and what the appliance learned as normal per guest.
func (s *Server) getAnomalyRules(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"rules": s.C.AnomalyRules(), "shipped": core.DefaultAnomalyRule, "guests": s.C.AnomalyNormals(r.Context())})
}

// putAnomalyRules stores the limits for all guests.
func (s *Server) putAnomalyRules(w http.ResponseWriter, r *http.Request) {
	var req core.AnomalyRule
	if !decode(w, r, &req) {
		return
	}
	rules := s.C.AnomalyRules()
	rules.Default = req
	if fieldErrs(w, s.C.SetAnomalyRules(rules)) {
		return
	}
	s.C.Event("info", "Appliance", "Grenzen für auffällige Sicherungen geändert", describeRule(s.C.AnomalyRules().Default)+" (von "+currentUser(r).Username+").")
	ok(w)
}

// putGuestAnomalyRule stores the limits of one guest; an empty rule goes back to the common ones.
func (s *Server) putGuestAnomalyRule(w http.ResponseWriter, r *http.Request) {
	var req core.AnomalyRule
	if !decode(w, r, &req) {
		return
	}
	key := r.PathValue("type") + "/" + r.PathValue("vmid")
	rules := s.C.AnomalyRules()
	rules.Guests[key] = req
	errs := s.C.SetAnomalyRules(rules)
	for k, v := range errs { // the form knows the fields without the guest in front
		delete(errs, k)
		errs[strings.TrimPrefix(k, key+".")] = v
	}
	if fieldErrs(w, errs) {
		return
	}
	what := "wie bei allen Gästen"
	if _, own := s.C.AnomalyRules().Guests[key]; own {
		what = describeRule(s.C.AnomalyRules().For(r.PathValue("type"), r.PathValue("vmid")))
	}
	s.C.Event("info", "Appliance", "Grenzen für auffällige Sicherungen von "+strings.ToUpper(r.PathValue("type"))+" "+r.PathValue("vmid")+" geändert",
		what+" (von "+currentUser(r).Username+").")
	ok(w)
}

func describeRule(r core.AnomalyRule) string {
	if r.Off {
		return "nicht prüfen"
	}
	out := fmt.Sprintf("auffällig ab dem %s-Fachen der üblichen neuen Daten, mindestens %s GiB", fmtNum(r.Factor), fmtNum(r.MinUpGiB))
	if r.ShrinkPct > 0 {
		out += fmt.Sprintf(", oder unter %d %% der üblichen Größe", r.ShrinkPct)
	}
	return out
}

func fmtNum(f float64) string {
	return strings.Replace(strconv.FormatFloat(f, 'f', -1, 64), ".", ",", 1)
}
