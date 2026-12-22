package api

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/shares"
	"pk95proxbackup/internal/store"
)

func (s *Server) overview(w http.ResponseWriter, r *http.Request) {
	var ov core.Overview
	if r.URL.Query().Get("fresh") == "1" {
		ov = s.C.BuildOverview(r.Context())
	} else {
		ov = s.C.CachedOverview(r.Context())
	}
	out := map[string]any{"overview": ov}
	// The newest finished restore test, for the status line of the dashboard.
	for _, run := range s.C.RestoreTestRuns() {
		if run.Status == "running" {
			continue
		}
		okN := 0
		for _, x := range run.Results {
			if x.Status == "ok" {
				okN++
			}
		}
		out["restore_test"] = map[string]any{"plan": run.PlanName, "status": run.Status, "end": run.End, "ok": okN, "total": len(run.Results)}
		break
	}
	// Guests whose backup chain is broken (refreshed every ten minutes).
	out["coverage"] = s.C.CoverageSummaryInfo()
	// Datastores that will be full within 30 days.
	out["space"] = s.C.SpaceIssues(ov)
	// Unusual backups nobody has looked at yet.
	out["anomalies"] = anomalyViews(s.C.OpenAnomalies())
	// Damaged backups found by verifications of the last week.
	out["damaged"] = s.C.RecentDamage(7 * 24 * time.Hour)
	out["host_issues"] = s.C.HostBackupIssues()
	// Notification channels that failed with their last message.
	out["notify_failures"] = s.C.NotifyFailures()
	out["handbook"] = s.C.HandbookStatusInfo()
	// Encryption keys without a copy outside the appliance.
	unsaved := []string{}
	for _, k := range s.C.EncKeys() {
		if k.Saved == 0 {
			unsaved = append(unsaved, k.Name)
		}
	}
	out["unsaved_keys"] = unsaved
	// Disks with problems, archive disks that lay unchecked too long.
	type diskIssue struct {
		Status  string `json:"status"`
		Label   string `json:"label"`
		Host    string `json:"host"`
		Use     string `json:"use"`
		Problem string `json:"problem"`
		Present bool   `json:"present"`
	}
	disks := []diskIssue{}
	counts := map[string]int{}
	for _, h := range s.C.DiskHealths() {
		if !h.Relevant {
			continue
		}
		counts[h.Status]++
		if h.Status == "error" || h.Status == "warning" {
			p := ""
			if len(h.Problems) > 0 {
				p = h.Problems[0]
			}
			disks = append(disks, diskIssue{Status: h.Status, Label: core.DiskLabel(h.DiskHealth), Host: h.Host, Use: h.Use, Problem: p, Present: h.Present})
		}
	}
	out["disk_health"] = map[string]any{"counts": counts, "issues": disks}
	pools := []map[string]string{}
	for _, z := range s.C.ZPools() {
		if z.Status != "ok" && len(z.Problems) > 0 {
			pools = append(pools, map[string]string{"status": z.Status, "host": z.Host, "name": z.Name, "health": z.Health, "problem": z.Problems[0]})
		}
	}
	out["zpools"] = pools
	stale := []map[string]any{}
	if list, err := s.C.Archives(); err == nil {
		for _, a := range list {
			if a.Status == "running" {
				continue
			}
			if last := s.C.ArchiveLastSeen(a); last > 0 && time.Since(time.Unix(last, 0)) > core.ArchiveCheckAfter {
				stale = append(stale, map[string]any{"id": a.ID, "name": a.Name, "last_seen": last})
			}
		}
	}
	out["stale_archives"] = stale
	up := s.C.Update()
	out["update"] = map[string]any{"available": up.Available, "latest": up.Latest, "current": up.Current}
	out["server_health"] = s.C.ServerHealths()
	sb := s.C.SelfBackup()
	out["selfbackup"] = map[string]any{"enabled": sb.Enabled, "has_key": sb.HasKey, "last_ok": sb.LastOK, "last_error": sb.LastError}
	writeJSON(w, http.StatusOK, out)
}

// taskList is the task page: the tasks of all servers, filtered and in pages. The changes made in
// the web UI come from the audit log, which only administrators read.
func (s *Server) taskList(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	days, _ := strconv.Atoi(q.Get("days"))
	if days != 1 && days != 30 {
		days = 7
	}
	page, _ := strconv.Atoi(q.Get("page"))
	kind := q.Get("kind")
	if kind != "" && kind != "changes" && !slices.Contains(core.TaskKinds, kind) {
		writeErr(w, http.StatusUnprocessableEntity, "Diese Art von Aufgaben gibt es nicht.")
		return
	}
	state := q.Get("state")
	if state != "" && state != "error" && state != "running" {
		writeErr(w, http.StatusUnprocessableEntity, "Diesen Zustand gibt es nicht.")
		return
	}
	now := time.Now()
	admin := currentUser(r).Role == "admin"
	if kind == "changes" && !admin {
		writeErr(w, http.StatusForbidden, "Änderungen sehen nur Administratoren.")
		return
	}
	tq := core.TaskQuery{Kind: kind, State: state, Source: q.Get("source"), Search: q.Get("q"), Days: days, Page: page, Fresh: q.Get("fresh") == "1"}
	if kind == "changes" {
		tq.Kind = ""
	}
	out := struct {
		core.TaskPage
		Days    int                `json:"days"`
		Changes *changesPage       `json:"changes,omitempty"`
		Entries []store.AuditEntry `json:"entries,omitempty"`
	}{TaskPage: s.C.TaskList(r.Context(), tq, now), Days: days}
	if admin {
		all, err := s.auditEntries("", 5000)
		if err != nil {
			fail(w, err)
			return
		}
		since, search := now.AddDate(0, 0, -days).Unix(), strings.ToLower(strings.TrimSpace(tq.Search))
		var list []store.AuditEntry
		for _, e := range all {
			if e.TS >= since && isChange(e) && (search == "" || strings.Contains(strings.ToLower(e.User+" "+e.Action+" "+e.Target), search)) {
				list = append(list, e)
			}
		}
		out.Changes = &changesPage{Count: len(list)}
		if len(list) > 0 {
			out.Changes.Last = &list[0]
		}
		if kind == "changes" {
			const size = 25
			out.Lines, out.Total = []core.TaskLine{}, len(list)
			out.Pages = max(1, (len(list)+size-1)/size)
			out.Page = min(max(1, page), out.Pages)
			out.Entries = list[min(len(list), (out.Page-1)*size):min(len(list), out.Page*size)]
		}
	}
	writeJSON(w, http.StatusOK, out)
}

// changesPage tells about the changes made in the web UI.
type changesPage struct {
	Count int               `json:"count"`
	Last  *store.AuditEntry `json:"last,omitempty"`
}

// isChange leaves out of the audit log what changed nothing: signing in and out, refused
// requests, and looking at something.
func isChange(e store.AuditEntry) bool {
	if e.Status >= 300 || strings.HasPrefix(e.Action, "GET ") {
		return false
	}
	for _, p := range []string{"Anmeldung", "Abmeldung", "Passwortbestätigung"} {
		if strings.HasPrefix(e.Action, p) {
			return false
		}
	}
	return !readOnlyActions[e.Action]
}

// readOnlyActions are the recorded accesses that read something.
var readOnlyActions = func() map[string]bool {
	out := map[string]bool{}
	for pattern, name := range actionNames {
		if strings.HasPrefix(pattern, "GET ") || strings.HasSuffix(pattern, "/check") || strings.HasSuffix(pattern, "/test") || slices.Contains([]string{"POST /api/probe",
			"POST /api/pbs/{id}/test-ssh", "POST /api/pbs/{id}/health", "POST /api/pbs/{id}/datastores/{store}/prune-preview", "POST /api/restoretests/schedule", "POST /api/rotations/space",
			"POST /api/account/confirm", "POST /api/account/totp/setup", "POST /api/account/passkeys/start", "POST /api/settings/telegram/chats"}, pattern) {
			out[name] = true
		}
	}
	return out
}()

func (s *Server) running(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"tasks": s.C.RunningTasks(r.Context()), "time": time.Now().Unix(), "maintenance": s.C.MaintenanceState()})
}

// ---- maintenance mode ----

func (s *Server) getMaintenance(w http.ResponseWriter, r *http.Request) {
	type next struct {
		Reason string `json:"reason"`
		Start  int64  `json:"start"`
		End    int64  `json:"end"`
	}
	out := struct {
		core.Maintenance
		Next *next `json:"next,omitempty"` // the next planned window
	}{Maintenance: s.C.MaintenanceState()}
	if p, w := s.C.NextMaint(time.Now()); w[0] > 0 {
		out.Next = &next{Reason: p.Reason, Start: w[0], End: w[1]}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) startMaintenance(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Until     int64  `json:"until"`
		Reason    string `json:"reason"`
		PauseJobs bool   `json:"pause_jobs"`
		Mute      bool   `json:"mute"`
	}
	if !decode(w, r, &req) {
		return
	}
	if len([]rune(req.Reason)) > 200 {
		fieldErrs(w, map[string]string{"reason": "Höchstens 200 Zeichen."})
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 2*time.Minute)
	defer cancel()
	m, err := s.C.StartMaintenance(ctx, time.Unix(req.Until, 0), req.Reason, currentUser(r).Username, req.PauseJobs, req.Mute)
	if err != nil {
		fieldErrs(w, map[string]string{"until": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, m)
}

func (s *Server) listMaintPlans(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"plans": s.C.MaintPlanViews()})
}

func (s *Server) saveMaintPlan(w http.ResponseWriter, r *http.Request) {
	var req core.MaintPlan
	if !decode(w, r, &req) {
		return
	}
	p, errs := s.C.SaveMaintPlan(req)
	if fieldErrs(w, errs) {
		return
	}
	s.C.Event("info", "Wartung", "Wartung geplant: "+p.Reason, p.ScheduleText()+" – von "+currentUser(r).Username)
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) deleteMaintPlan(w http.ResponseWriter, r *http.Request) {
	if err := s.C.DeleteMaintPlan(r.PathValue("id")); err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	ok(w)
}

func (s *Server) endMaintenance(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 2*time.Minute)
	defer cancel()
	m, err := s.C.EndMaintenance(ctx, "von "+currentUser(r).Username+" beendet")
	if err != nil && !m.Active && len(m.Paused) == 0 {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, m)
}

func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	before, _ := strconv.ParseInt(q.Get("before"), 10, 64)
	evs, err := s.C.St.Events(r.Context(), q.Get("severity"), before, 100)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"events": evs, "more": len(evs) == 100})
}

func (s *Server) system(w http.ResponseWriter, r *http.Request) {
	host := core.Hostname()
	writeJSON(w, http.StatusOK, map[string]any{
		"version": s.C.Version, "hostname": host, "ips": core.LocalIPs(), "ssh_key": hostexec.PublicKey(s.C.Signer),
		"local_pbs": s.C.HasPBS(), "user": currentUser(r).Username, "time": time.Now().Unix(),
	})
}

func (s *Server) getSettings(w http.ResponseWriter, r *http.Request) {
	ns := s.C.NotifySettings()
	hasPass, hasToken, hasTG := ns.SMTPPass != "", ns.HookToken != "", ns.TelegramToken != ""
	ns.SMTPPass, ns.HookToken, ns.TelegramToken = "", "", ""
	clientIP, proxyIP := s.clientIP(r), remoteIP(r)
	if s.Demo {
		clientIP, proxyIP = demoClientIP, demoClientIP // the proxy in front of the demo is nobody's business
	}
	writeJSON(w, http.StatusOK, map[string]any{"notify": ns, "categories": notify.Categories, "has_smtp_password": hasPass, "has_hook_token": hasToken, "has_telegram_token": hasTG,
		"access": s.C.Access(), "sessions": s.C.Sessions(), "session_choices": map[string]any{"idle_minutes": core.SessionIdleChoices, "max_hours": core.SessionMaxChoices}, "seen_proxy": s.C.SeenProxy(), "public_url": s.C.PublicURL(), "client_ip": clientIP, "remote_ip": proxyIP,
		"notify_failures": s.C.NotifyFailures()})
}

func (s *Server) putAccess(w http.ResponseWriter, r *http.Request) {
	var req core.Access
	if !decode(w, r, &req) {
		return
	}
	errs := map[string]string{}
	req.PublicURL = strings.TrimRight(strings.TrimSpace(req.PublicURL), "/")
	if req.PublicURL != "" {
		u, err := url.Parse(req.PublicURL)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || (u.Path != "" && u.Path != "/") {
			errs["public_url"] = "Vollständige Adresse wie https://backup.example.org"
		}
	}
	var proxies []string
	for _, p := range req.TrustedProxies {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if net.ParseIP(p) == nil {
			if _, _, err := net.ParseCIDR(p); err != nil {
				errs["trusted_proxies"] = p + " ist keine IP-Adresse."
			}
		}
		proxies = append(proxies, p)
	}
	req.TrustedProxies = proxies
	if fieldErrs(w, errs) {
		return
	}
	if err := s.C.St.SetSetting("access", req); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

// putSessions stores when sign-ins end.
func (s *Server) putSessions(w http.ResponseWriter, r *http.Request) {
	var req core.SessionPolicy
	if !decode(w, r, &req) {
		return
	}
	if !core.ValidSessionPolicy(req) {
		fieldErrs(w, map[string]string{"idle_minutes": "Die Abmeldung bei Inaktivität muss vor der Höchstdauer liegen."})
		return
	}
	if err := s.C.St.SetSetting("sessions", req); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

var mailRe = regexp.MustCompile(`^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$`)

// putChannels stores who gets which messages: the mail recipients, the choice per recipient and
// channel, and the default level.
func (s *Server) putChannels(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Channels    map[string]notify.ChannelPrefs `json:"channels"`
		MinSeverity string                         `json:"min_severity"` // the default of all recipients ("" keeps it)
		MailTo      *string                        `json:"mail_to"`      // the mail recipients (nil keeps them)
	}
	if !decode(w, r, &req) {
		return
	}
	n := s.C.NotifySettings()
	if req.MailTo != nil {
		var list []string
		seen := map[string]bool{}
		for _, a := range notify.MailAddresses(*req.MailTo) {
			if !mailRe.MatchString(a) {
				fieldErrs(w, map[string]string{"mail_to": "„" + a + "“ ist keine E-Mail-Adresse."})
				return
			}
			if k := strings.ToLower(a); !seen[k] {
				seen[k] = true
				list = append(list, a)
			}
		}
		n.MailTo = strings.Join(list, ", ")
	}
	known := map[string]bool{}
	for _, c := range notify.Categories {
		known[c.Key] = true
	}
	// each mail address of the settings can have its own choice ("mail:<address>")
	addrs := map[string]bool{}
	for _, a := range notify.MailAddresses(n.MailTo) {
		addrs[notify.MailKey(a)] = true
	}
	out := map[string]notify.ChannelPrefs{}
	for ch, p := range req.Channels {
		if ch != notify.ChannelMail && ch != notify.ChannelTelegram && ch != notify.ChannelHook && !addrs[ch] {
			continue
		}
		if p.MinSeverity != "" && p.MinSeverity != "info" && p.MinSeverity != "warning" && p.MinSeverity != "critical" {
			p.MinSeverity = ""
		}
		levels := map[string]string{}
		for k := range known {
			if l := p.Level(k); l != notify.LevelAll {
				levels[k] = l
			}
		}
		p.Off, p.Levels = nil, levels
		out[ch] = p
	}
	// the choice of the e-mail channel stays the start for addresses added later
	if _, sent := out[notify.ChannelMail]; !sent {
		if p, had := n.Channels[notify.ChannelMail]; had {
			out[notify.ChannelMail] = p
		}
	}
	n.Channels = out
	if req.MinSeverity == "info" || req.MinSeverity == "warning" || req.MinSeverity == "critical" {
		n.MinSeverity = req.MinSeverity
	}
	if err := s.C.St.SetSetting("notify", n); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

func (s *Server) readNotify(w http.ResponseWriter, r *http.Request) (notify.Settings, bool) {
	var req struct {
		Notify notify.Settings `json:"notify"`
	}
	if !decode(w, r, &req) {
		return req.Notify, false
	}
	n := req.Notify
	cur := s.C.NotifySettings()
	errs := map[string]string{}
	// A stored password or token goes only to the server it was entered for: with another
	// server it has to be typed again.
	n.SMTPHost = strings.TrimSpace(n.SMTPHost)
	if n.SMTPPass == "" && cur.SMTPPass != "" {
		if strings.EqualFold(n.SMTPHost, cur.SMTPHost) {
			n.SMTPPass = cur.SMTPPass
		} else if n.MailEnabled && n.SMTPUser != "" {
			errs["smtp_password"] = secretAgain
		}
	}
	if n.HookToken == "" && cur.HookToken != "" {
		if sameOrigin(n.HookURL, cur.HookURL) {
			n.HookToken = cur.HookToken
		} else if n.HookEnabled {
			errs["hook_token"] = secretAgain
		}
	}
	n.TelegramToken, n.TelegramChat = strings.TrimSpace(n.TelegramToken), strings.TrimSpace(n.TelegramChat)
	if n.TelegramToken == "" {
		n.TelegramToken = cur.TelegramToken
	}
	if n.Channels == nil { // the choice per channel is saved on its own (putChannels)
		n.Channels = cur.Channels
	}
	if strings.TrimSpace(n.MailTo) == "" { // the recipients are set under "Was wohin" (putChannels)
		n.MailTo = cur.MailTo
	} else {
		for _, a := range notify.MailAddresses(n.MailTo) {
			if !mailRe.MatchString(a) {
				errs["mail_to"] = "„" + a + "“ ist keine E-Mail-Adresse."
				break
			}
		}
	}
	if n.MinSeverity == "" { // set under "Was wohin", not on the channels form
		n.MinSeverity = cur.MinSeverity
	}
	if n.MinSeverity != "info" && n.MinSeverity != "warning" && n.MinSeverity != "critical" {
		n.MinSeverity = "warning"
	}
	if n.SMTPPort == 0 {
		n.SMTPPort = 587
	}
	if n.MailEnabled {
		if n.SMTPHost == "" || !hostRe.MatchString(n.SMTPHost) {
			errs["smtp_host"] = "SMTP-Server angeben."
		}
		n.MailFrom = strings.TrimSpace(n.MailFrom)
		if !mailRe.MatchString(n.MailFrom) {
			errs["mail_from"] = "Absenderadresse angeben, z. B. backup@firma.de."
		}
	}
	if n.HookEnabled && !strings.HasPrefix(n.HookURL, "http://") && !strings.HasPrefix(n.HookURL, "https://") {
		errs["hook_url"] = "URL mit http:// oder https:// angeben."
	}
	if n.TelegramEnabled {
		if !notify.ValidTelegramToken(n.TelegramToken) {
			errs["telegram_token"] = "Bot-Token von @BotFather angeben, z. B. 123456789:AA…"
		}
		if !notify.ValidTelegramChat(n.TelegramChat) {
			errs["telegram_chat"] = "Chat-ID angeben oder mit „Chat-ID ermitteln“ auslesen."
		}
	}
	if fieldErrs(w, errs) {
		return n, false
	}
	return n, true
}

// telegramChats reads the chats that wrote to the bot, to pick the chat id.
func (s *Server) telegramChats(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Token string `json:"token"`
	}
	if !decode(w, r, &req) {
		return
	}
	token := strings.TrimSpace(req.Token)
	if token == "" {
		token = s.C.NotifySettings().TelegramToken
	}
	if !notify.ValidTelegramToken(token) {
		fieldErrs(w, map[string]string{"telegram_token": "Zuerst den Bot-Token von @BotFather eintragen."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	chats, err := notify.TelegramChats(ctx, token)
	if err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"chats": chats})
}

func (s *Server) putSettings(w http.ResponseWriter, r *http.Request) {
	n, good := s.readNotify(w, r)
	if !good {
		return
	}
	if err := s.C.St.SetSetting("notify", n); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

func (s *Server) testNotify(w http.ResponseWriter, r *http.Request) {
	n, good := s.readNotify(w, r)
	if !good {
		return
	}
	// An own address sends only the test mail, to that address (not saved).
	if to := strings.TrimSpace(r.URL.Query().Get("to")); to != "" {
		if !mailRe.MatchString(to) {
			fieldErrs(w, map[string]string{"test_to": "„" + to + "“ ist keine E-Mail-Adresse."})
			return
		}
		if !n.MailEnabled {
			fieldErrs(w, map[string]string{"test_to": "Zuerst „Per E-Mail benachrichtigen“ einschalten."})
			return
		}
		n.MailTo, n.HookEnabled, n.TelegramEnabled = to, false, false
	}
	if !n.MailEnabled && !n.HookEnabled && !n.TelegramEnabled {
		writeErr(w, http.StatusBadRequest, "Keinen Weg eingeschaltet.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	status := r.URL.Query().Get("status")
	res := notify.SendEach(ctx, n, s.sampleMessage(status))
	s.C.NoteTestDelivery(res) // a channel that delivered works again
	if err := notify.JoinResults(res); err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "notify_failures": s.C.NotifyFailures()})
}

// clearNotifyFailure marks a failing notification channel as fixed.
func (s *Server) clearNotifyFailure(w http.ResponseWriter, r *http.Request) {
	if !s.C.ClearNotifyFailure(r.PathValue("channel"), currentUser(r).Username) {
		writeErr(w, http.StatusNotFound, "Für diesen Weg ist keine Störung vermerkt.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "notify_failures": s.C.NotifyFailures()})
}

// sampleMessage is a backup report with made-up guests: for the test mail and the preview.
func (s *Server) sampleMessage(status string) notify.Message {
	now := time.Now()
	rows := []notify.Row{
		{Kind: "VM", ID: "100", Name: "dc01", Status: "ok", Duration: "1 Min. 5 s", Size: "32.00 GiB"},
		{Kind: "VM", ID: "101", Name: "fileserver", Status: "ok", Duration: "6 Min. 41 s", Size: "420.00 GiB"},
		{Kind: "CT", ID: "110", Name: "pihole", Status: "ok", Duration: "21 s", Size: "4.00 GiB"},
	}
	sev := "info"
	title := "Testnachricht: Datensicherung erfolgreich – alle 3 Server wurden gesichert"
	body := "Die Datensicherung war erfolgreich: alle 3 Server wurden gesichert. Sie müssen nichts tun."
	d := &notify.Details{Status: "ok", RowsTitle: "Gesicherte Server", Link: "/sicherungen"}
	forward := " Bitte leiten Sie diese Nachricht an Ihren IT-Betreuer weiter."
	switch status {
	case "warning":
		rows = append([]notify.Row{{Kind: "VM", ID: "112", Name: "test-win11", Status: "error", Info: "unable to find configuration file for VM 112"}}, rows...)
		sev, d.Status = "warning", "warning"
		title = "Testnachricht: Datensicherung unvollständig – 3 von 4 Servern gesichert"
		body = "3 von 4 Servern wurden gesichert. Nicht gesichert: test-win11 (112)." + forward
		d.Log = []string{"ERROR: Backup of VM 112 failed - unable to find configuration file for VM 112", "INFO: Backup job finished with errors"}
	case "error":
		rows = []notify.Row{{Kind: "VM", ID: "100", Name: "dc01", Status: "error", Info: "backup connect failed: No route to host"},
			{Kind: "VM", ID: "101", Name: "fileserver", Status: "error", Info: "backup connect failed: No route to host"}}
		sev, d.Status = "critical", "error"
		title = "Testnachricht: Datensicherung fehlgeschlagen"
		body = "Die Datensicherung hat nicht funktioniert, keiner der 2 Server wurde gesichert." + forward
		d.Log = []string{"ERROR: Backup of VM 100 failed - backup connect failed: command error: error trying to connect: tcp connect error: No route to host", "TASK ERROR: job errors"}
	case "restoretest":
		return s.sampleRestoreTest()
	case "usb":
		rows = []notify.Row{{Kind: "VM", ID: "100", Name: "dc01", Status: "ok", Time: now.Add(-6 * time.Hour).Unix(), Size: "32.0 GiB"},
			{Kind: "VM", ID: "101", Name: "fileserver", Status: "ok", Time: now.Add(-6 * time.Hour).Unix(), Size: "420 GiB"},
			{Kind: "CT", ID: "110", Name: "pihole", Status: "ok", Time: now.Add(-6 * time.Hour).Unix(), Size: "4.0 GiB"}}
		d = &notify.Details{Status: "ok", RowsTitle: "Diese Server sind auf der Festplatte gesichert", Link: "/wechselplatten", Rows: rows,
			Facts: []notify.Fact{{Label: "Festplatte", Value: "„USB1“"}, {Label: "Beginn", Value: now.Add(-89 * time.Minute).Format("02.01.2006 um 15:04 Uhr")},
				{Label: "Fertig", Value: now.Format("02.01.2006 um 15:04 Uhr")}, {Label: "Dauer", Value: "1 Std. 29 Min. (davon Kopie 1 Std. 27 Min.)"},
				{Label: "Kopiert", Value: "487,49 GiB mit durchschnittlich 96 MiB/s"}, {Label: "Enthält", Value: "3 Server"}, {Label: "Festplatte belegt", Value: "24 % (456 GiB von 1,8 TiB)"}}}
		return s.C.Message("info", "USB-Sicherung", "Testnachricht: USB-Sicherung fertig – Festplatte „USB1“ kann abgezogen werden",
			"Alle Daten wurden erfolgreich auf die Festplatte „USB1“ gesichert. Sie können die Festplatte jetzt abziehen und an einem sicheren Ort aufbewahren, am besten außer Haus.", d)
	}
	d.Rows = rows
	d.Facts = []notify.Fact{{Label: "System", Value: "PVE (Beispiel)"}, {Label: "Beginn", Value: now.Add(-9 * time.Minute).Format("02.01.2006 um 15:04 Uhr")},
		{Label: "Fertig", Value: now.Format("02.01.2006 um 15:04 Uhr")}, {Label: "Dauer", Value: "8 Min. 7 s"}, {Label: "Datenmenge", Value: "456 GiB"},
		{Label: "Gesichert nach", Value: "pbs-backup"}}
	return s.C.Message(sev, "Datensicherung", title, body, d)
}

func (s *Server) previewMail(w http.ResponseWriter, r *http.Request) {
	m := s.sampleMessage(r.URL.Query().Get("status"))
	if !s.C.NotifySettings().MailLinks {
		m.URL = "" // as the recipients will see it
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:")
	_, _ = w.Write([]byte(notify.HTMLPreview(m)))
}

// sampleScreen draws a made-up login screen for the restore test example.
func sampleScreen(label string, bg color.RGBA) []byte {
	img := image.NewRGBA(image.Rect(0, 0, 800, 500))
	for y := 0; y < 500; y++ {
		for x := 0; x < 800; x++ {
			c := bg
			if x > 250 && x < 550 && y > 170 && y < 330 {
				c = color.RGBA{240, 240, 240, 255}
			}
			if x > 280 && x < 520 && y > 250 && y < 270 {
				c = color.RGBA{180, 180, 180, 255}
			}
			img.SetRGBA(x, y, c)
		}
	}
	_ = label
	var b bytes.Buffer
	_ = jpeg.Encode(&b, img, &jpeg.Options{Quality: 75})
	return b.Bytes()
}

func (s *Server) sampleRestoreTest() notify.Message {
	now := time.Now()
	shots := map[string][]byte{"vm-100.png": sampleScreen("dc01", color.RGBA{0, 90, 158, 255}), "vm-101.png": sampleScreen("fileserver", color.RGBA{40, 40, 48, 255})}
	run := core.RestoreTestRun{ID: now.Format("20060102-150405"), PlanName: "Wöchentlicher Test (Beispiel)", By: "Zeitplan", Status: "ok",
		Start: now.Add(-14 * time.Minute).Unix(), End: now.Unix(), Cluster: "PVE (Beispiel)", Node: "pve1", Storage: "local-zfs", Source: "PBS / backup",
		Results: []core.RestoreTestResult{
			{Type: "vm", VMID: "100", Name: "dc01", Status: "ok", TestID: 990000, BackupTime: now.Add(-9 * time.Hour).Unix(), Started: now.Add(-14 * time.Minute).Unix(),
				RestoreEnd: now.Add(-11 * time.Minute).Unix(), Finished: now.Add(-8 * time.Minute).Unix(), Restore: 182, Boot: 64, DiskBytes: 64 << 30,
				OS: "Windows Server 2022 Standard", Hostname: "DC01", Info: "Betriebssystem antwortet", Notes: "Netzwerk getrennt", Screenshot: "vm-100.png"},
			{Type: "vm", VMID: "101", Name: "fileserver", Status: "ok", TestID: 990001, BackupTime: now.Add(-9 * time.Hour).Unix(), Started: now.Add(-8 * time.Minute).Unix(),
				RestoreEnd: now.Add(-4 * time.Minute).Unix(), Finished: now.Add(-2 * time.Minute).Unix(), Restore: 236, Boot: 41, DiskBytes: 420 << 30,
				OS: "Debian GNU/Linux 13 (trixie)", Hostname: "fileserver", Info: "Betriebssystem antwortet", Notes: "Netzwerk getrennt; hostpci0 entfernt", Screenshot: "vm-101.png"},
			{Type: "ct", VMID: "110", Name: "pihole", Status: "ok", TestID: 990002, BackupTime: now.Add(-9 * time.Hour).Unix(), Started: now.Add(-2 * time.Minute).Unix(),
				RestoreEnd: now.Add(-110 * time.Second).Unix(), Finished: now.Unix(), Restore: 10, Boot: 95, DiskBytes: 8 << 30, Info: "Container läuft", Notes: "Netzwerk getrennt"},
		}}
	d := &notify.Details{Status: "ok", RowsTitle: "Getestete Server",
		Facts: []notify.Fact{{Label: "System", Value: run.Cluster}, {Label: "Getestet auf", Value: "pve1 / local-zfs"}, {Label: "Sicherungen aus", Value: run.Source},
			{Label: "Beginn", Value: time.Unix(run.Start, 0).Format("02.01.2006 um 15:04 Uhr")}, {Label: "Dauer", Value: "14 Min. 0 s"}},
		Note: "Der vollständige Bericht mit allen Zeiten und Bildern hängt als Datei an (im Browser öffnen, drucken oder ablegen)."}
	var files []notify.Attachment
	for _, r := range run.Results {
		kind := map[string]string{"vm": "VM", "ct": "CT"}[r.Type]
		info := r.Info
		if r.OS != "" {
			info += " (" + r.OS + ")"
		}
		d.Rows = append(d.Rows, notify.Row{Kind: kind, ID: r.VMID, Name: r.Name, Status: "ok", Size: core.HumanSize(r.DiskBytes), Info: info,
			Duration: fmt.Sprintf("Restore %s · Start %s", secs(r.Restore), secs(r.Boot))})
		if b := shots[r.Screenshot]; b != nil {
			cid := "shot-" + r.VMID + "@pk95"
			files = append(files, notify.Attachment{Name: r.Type + "-" + r.VMID + ".jpg", ContentType: "image/jpeg", Data: b, ContentID: cid})
			d.Images = append(d.Images, notify.Image{CID: cid, Caption: r.VMID + " " + r.Name + " – " + r.Info, Status: "ok"})
		}
	}
	report, _ := s.renderReport(run, func(f string) (string, []byte) { return "image/jpeg", shots[f] }, false)
	files = append(files, notify.Attachment{Name: "Restore-Test-" + run.ID + ".html", ContentType: "text/html; charset=utf-8", Data: report})
	m := s.C.Message("info", "Wiederherstellungstest", "Testnachricht: Wiederherstellungstest erfolgreich – alle 3 Server lassen sich aus der Sicherung starten",
		"Alle 3 Server wurden testweise aus der Sicherung wiederhergestellt und gestartet. Ihre Sicherungen sind einsatzbereit. Sie müssen nichts tun.", d)
	m.Attachments = files
	return m
}

// ---- shares ----

func (s *Server) listShares(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"shares": s.C.ShareStates(r.Context())})
}

// storedShare reads a stored share (empty when there is none).
func (s *Server) storedShare(id string) shares.Share {
	var sh shares.Share
	_ = s.C.St.Get(core.KindShare, id, &sh)
	return sh
}

// keepSharePassword fills in the stored password of a share when none was typed, but only for
// the same source and user: it must not go to another server.
func keepSharePassword(sh *shares.Share, old shares.Share, errs map[string]string) {
	if sh.Password != "" || old.Password == "" {
		return
	}
	if strings.EqualFold(strings.TrimSpace(sh.Source), strings.TrimSpace(old.Source)) && sh.Username == old.Username {
		sh.Password = old.Password
		return
	}
	if errs["password"] == "" {
		errs["password"] = secretAgain
	}
}

func (s *Server) readShare(w http.ResponseWriter, r *http.Request, id string) (shares.Share, core.PBSServer, bool) {
	var req shares.Share
	if !decode(w, r, &req) {
		return req, core.PBSServer{}, false
	}
	if id != "" {
		var cur shares.Share
		if err := s.C.St.Get(core.KindShare, id, &cur); err != nil {
			fail(w, err)
			return req, core.PBSServer{}, false
		}
		req.ID, req.Store, req.ServerID = cur.ID, cur.Store, cur.ServerID
	}
	errs := req.Validate()
	if id != "" {
		keepSharePassword(&req, s.storedShare(id), errs)
	}
	srv, err := s.C.Server(req.ServerID)
	if err != nil {
		errs["server_id"] = "Backup-Server wählen."
	} else if !srv.Local && !srv.SSHEnabled {
		errs["server_id"] = "Für diesen Server ist kein SSH-Zugang eingerichtet (Backup-Server → Bearbeiten)."
	}
	if id == "" {
		var x shares.Share
		if s.C.St.Get(core.KindShare, req.ID, &x) == nil {
			errs["id"] = "Diese Kennung ist schon vergeben."
		}
	}
	if fieldErrs(w, errs) {
		return req, srv, false
	}
	return req, srv, true
}

func (s *Server) saveShare(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	sh, srv, good := s.readShare(w, r, id)
	if !good {
		return
	}
	run, err := s.C.Runner(srv)
	if err != nil {
		fail(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 3*time.Minute)
	defer cancel()
	if err := shares.Install(ctx, run, &sh); err != nil {
		// Keep the definition so it can be fixed; the unit is in place.
		_ = s.C.St.Put(core.KindShare, sh.ID, sh)
		writeErr(w, http.StatusBadGateway, "Gespeichert, aber: "+err.Error())
		return
	}
	if err := s.C.St.Put(core.KindShare, sh.ID, sh); err != nil {
		fail(w, err)
		return
	}
	verb := "eingerichtet"
	if id != "" {
		verb = "geändert"
	}
	s.C.Event("info", "Freigaben", "Freigabe "+sh.Name+" "+verb, sh.Source+" → "+srv.Name+":"+sh.MountPoint())
	s.C.RequestRefresh()
	ok(w)
}

func (s *Server) testShare(w http.ResponseWriter, r *http.Request) {
	sh, srv, good := s.readShare(w, r, "")
	if !good {
		// readShare rejects taken ids; a test of an existing share is fine.
		return
	}
	if of := r.URL.Query().Get("of"); of != "" && sh.Password == "" {
		errs := map[string]string{}
		if keepSharePassword(&sh, s.storedShare(of), errs); fieldErrs(w, errs) {
			return
		}
	}
	run, err := s.C.Runner(srv)
	if err != nil {
		fail(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	if err := shares.Test(ctx, run, &sh); err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	ok(w)
}

func (s *Server) deleteShare(w http.ResponseWriter, r *http.Request) {
	var sh shares.Share
	if err := s.C.St.Get(core.KindShare, r.PathValue("id"), &sh); err != nil {
		fail(w, err)
		return
	}
	if sh.Store != "" {
		writeErr(w, http.StatusConflict, "Auf der Freigabe liegt der Datastore "+sh.Store+". Zuerst den Datastore entfernen.")
		return
	}
	if srv, err := s.C.Server(sh.ServerID); err == nil {
		if run, err := s.C.Runner(srv); err == nil {
			if err := shares.Remove(r.Context(), run, &sh); err != nil {
				fail(w, err)
				return
			}
		}
	}
	if err := s.C.St.Delete(core.KindShare, sh.ID); err != nil {
		fail(w, err)
		return
	}
	_ = s.C.St.DeleteSetting(shareOfflineKey(sh.ID))
	s.C.Event("info", "Freigaben", "Freigabe "+sh.Name+" entfernt", "Die Daten auf der Freigabe bleiben erhalten.")
	s.C.RequestRefresh()
	ok(w)
}

// shareOfflineKey is the setting that marks the maintenance mode of a share's datastore as set
// by the appliance (unmount).
func shareOfflineKey(id string) string { return "share-offline:" + id }

// maintenanceMode reads the maintenance mode of a datastore ("" none). When it cannot be read,
// it counts as set, so the appliance does not take over a mode that is not its own.
func maintenanceMode(ctx context.Context, pbs *prox.PBS, store string) string {
	cfgs, err := pbs.Datastores(ctx)
	if err != nil {
		return "unknown"
	}
	for _, c := range cfgs {
		if c.Name == store {
			return c.Maintenance
		}
	}
	return ""
}

func (s *Server) shareAction(w http.ResponseWriter, r *http.Request) {
	var sh shares.Share
	if err := s.C.St.Get(core.KindShare, r.PathValue("id"), &sh); err != nil {
		fail(w, err)
		return
	}
	srv, err := s.C.Server(sh.ServerID)
	if err != nil {
		fail(w, err)
		return
	}
	run, err := s.C.Runner(srv)
	if err != nil {
		fail(w, err)
		return
	}
	ctx := r.Context()
	pbs := s.C.PBSClient(srv)
	// The datastore on the share goes offline while the share is away, so PBS does not write
	// into the empty mount point. Only a maintenance mode the appliance set itself is lifted
	// again: one an administrator set in PBS stays.
	mark := shareOfflineKey(sh.ID)
	lift := func() {
		if err := pbs.UpdateDatastore(ctx, sh.Store, prox.Params{"delete": "maintenance-mode"}); err == nil {
			_ = s.C.St.DeleteSetting(mark)
		}
	}
	switch r.PathValue("action") {
	case "mount":
		err = shares.Mount(ctx, run, &sh, true)
		var ours bool
		if err == nil && sh.Store != "" && s.C.St.GetSetting(mark, &ours) == nil && ours {
			lift()
		}
	case "unmount":
		offline := false
		if sh.Store != "" && maintenanceMode(ctx, pbs, sh.Store) == "" {
			if e := pbs.UpdateDatastore(ctx, sh.Store, prox.Params{"maintenance-mode": "offline"}); e == nil {
				offline = true
				_ = s.C.St.SetSetting(mark, true)
			}
		}
		err = shares.Mount(ctx, run, &sh, false)
		if err != nil && offline { // still mounted: the datastore can be used again
			lift()
		}
	default:
		writeErr(w, http.StatusNotFound, "Unbekannte Aktion.")
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	s.C.RequestRefresh()
	ok(w)
}

// ---- rotation ----

func (s *Server) listRotations(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"rotations": s.C.RotationStates(r.Context())})
}

// rotationSpace estimates what one disk of a set needs and whether its disks hold that.
func (s *Server) rotationSpace(w http.ResponseWriter, r *http.Request) {
	rot, err := s.C.Rotation(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	var st *core.RotationState
	for _, x := range s.C.RotationStates(r.Context()) {
		if x.ID == rot.ID {
			st = &x
		}
	}
	e, err := s.C.RotationSpace(r.Context(), rot, st)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, e)
}

// rotationSpacePreview estimates for a set as entered in the form (not saved yet); a known set
// keeps its disks.
func (s *Server) rotationSpacePreview(w http.ResponseWriter, r *http.Request) {
	var req core.Rotation
	if !decode(w, r, &req) {
		return
	}
	req.Disks = nil
	if req.ID != "" {
		if cur, err := s.C.Rotation(req.ID); err == nil {
			req.Disks = cur.Disks
		}
	}
	assumed := len(req.Disks) == 0
	if assumed { // a new set: as with two disks
		req.Disks = []core.RotDisk{{Key: "1"}, {Key: "2"}}
	}
	_ = req.Validate()
	if req.Direct() && req.Cluster == "" || !req.Direct() && (req.SourceServer == "" || req.SourceStore == "") {
		writeJSON(w, http.StatusOK, core.SpaceEstimate{Fits: "unknown"})
		return
	}
	e, err := s.C.RotationSpace(r.Context(), req, nil)
	if err != nil {
		fail(w, err)
		return
	}
	if assumed {
		e.Note = "Gerechnet mit zwei Platten im Wechsel."
	}
	writeJSON(w, http.StatusOK, e)
}

func (s *Server) saveRotation(w http.ResponseWriter, r *http.Request) {
	var req core.Rotation
	if !decode(w, r, &req) {
		return
	}
	s.rotMu.Lock()
	defer s.rotMu.Unlock()
	id := r.PathValue("id")
	var cur core.Rotation
	if id != "" {
		var err error
		cur, err = s.C.Rotation(id)
		if err != nil {
			fail(w, err)
			return
		}
		req.ID, req.Disks, req.CheckPlan = cur.ID, cur.Disks, cur.CheckPlan
		if req.ServerID != cur.ServerID && len(cur.Disks) > 0 {
			fieldErrs(w, map[string]string{"server_id": "Der Server lässt sich nur ändern, solange keine Platte im Satz ist."})
			return
		}

	} else {
		req.ID = core.NewID(3)
		req.Disks = []core.RotDisk{}
	}
	errs := req.Validate()
	if _, err := s.C.Server(req.ServerID); err != nil && errs["server_id"] == "" {
		errs["server_id"] = "Backup-Server wählen."
	}
	if _, err := s.C.Cluster(req.Cluster); req.Direct() && err != nil && errs["cluster"] == "" {
		errs["cluster"] = "Proxmox VE wählen, das sichert."
	}
	if fieldErrs(w, errs) {
		return
	}
	// Switching what goes onto the disks: the old jobs go, the backups on the disks stay (the
	// monitor hands their groups to the new writer once a disk is mounted). The new jobs come
	// first: if they cannot be set up, the old ones still run.
	switched := id != "" && (cur.Direct() != req.Direct() || cur.Direct() && req.Cluster != cur.Cluster)
	if switched && cur.Direct() && req.Direct() { // another Proxmox VE: its own storages
		for i := range req.Disks {
			req.Disks[i].Storage = ""
		}
	}
	if req.Direct() {
		if err := s.directStorages(r.Context(), &req); err != nil {
			fail(w, err)
			return
		}
	}
	if err := s.C.ApplyRotation(r.Context(), req); err != nil {
		fail(w, err)
		return
	}
	if err := s.C.St.Put(core.KindRotation, req.ID, req); err != nil {
		fail(w, err)
		return
	}
	if switched {
		if err := s.removeRotationJobs(r.Context(), cur); err != nil {
			s.C.Event("warning", "Wechselplatten", "Alte Jobs von „"+cur.Name+"“ nicht entfernt", err.Error())
			fail(w, fmt.Errorf("Gespeichert, aber die bisherigen Jobs ließen sich nicht entfernen: %w", err))
			return
		}
	}
	if switched && len(req.Disks) > 0 {
		what := "Die Platten bekommen wieder eine Kopie der Sicherungen von einem Datastore."
		if req.Direct() {
			what = "Proxmox VE sichert jetzt direkt auf die angesteckte Platte."
		}
		s.C.Event("info", "Wechselplatten", "Satz „"+req.Name+"“ umgestellt", what+" Die Sicherungen auf den Platten bleiben erhalten; sobald eine Platte eingehängt ist, übergibt die Appliance sie an den neuen Schreiber.")
	}
	s.C.RequestRefresh()
	writeJSON(w, http.StatusOK, map[string]any{"id": req.ID})
}

func (s *Server) saveRotationPlan(w http.ResponseWriter, r *http.Request) {
	var req struct {
		CheckPlan bool `json:"check_plan"`
		Disks     []struct {
			Key   string `json:"key"`
			Label string `json:"label"`
			Days  []int  `json:"days"`
			Week  string `json:"week"`
		} `json:"disks"`
	}
	if !decode(w, r, &req) {
		return
	}
	plan := map[string]core.RotDisk{}
	for _, d := range req.Disks {
		if len([]rune(strings.TrimSpace(d.Label))) > 40 {
			fieldErrs(w, map[string]string{"plan": "Namen höchstens 40 Zeichen."})
			return
		}
		plan[d.Key] = core.RotDisk{Label: d.Label, Days: d.Days, Week: d.Week}
	}
	s.rotMu.Lock()
	_, msg, err := s.C.SetPlan(r.PathValue("id"), req.CheckPlan, plan)
	s.rotMu.Unlock()
	if err != nil {
		fail(w, err)
		return
	}
	if msg != "" {
		fieldErrs(w, map[string]string{"plan": msg})
		return
	}
	ok(w)
}

// clusterGone reports a direct set whose Proxmox VE is no longer connected: there is no job
// left there that the appliance could remove.
func (s *Server) clusterGone(rot core.Rotation) bool {
	if !rot.Direct() {
		return false
	}
	_, err := s.C.Cluster(rot.Cluster)
	return errors.Is(err, store.ErrNotFound)
}

// removeRotationJobs removes the jobs that write onto the disks of a set.
func (s *Server) removeRotationJobs(ctx context.Context, rot core.Rotation) error {
	if s.clusterGone(rot) {
		return nil
	}
	if rot.Direct() {
		return s.C.RemoveDirect(ctx, rot)
	}
	for _, d := range rot.Disks {
		if err := s.C.RemoveRotationDisk(ctx, rot, d); err != nil {
			return err
		}
	}
	return nil
}

func (s *Server) deleteRotation(w http.ResponseWriter, r *http.Request) {
	s.rotMu.Lock()
	defer s.rotMu.Unlock()
	rot, err := s.C.Rotation(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	if !s.clusterGone(rot) {
		for _, d := range rot.Disks {
			if err := s.C.RemoveRotationDisk(r.Context(), rot, d); err != nil {
				fail(w, err)
				return
			}
		}
	}
	body := "Die Datastores auf den Platten bleiben erhalten."
	if rot.Direct() {
		if err := s.removeRotationJobs(r.Context(), rot); err != nil {
			fail(w, err)
			return
		}
		body = "Der Sicherungsjob in Proxmox VE ist gelöscht. Die Platten, ihre Sicherungen und ihre Speicher in Proxmox VE (zum Wiederherstellen) bleiben erhalten."
	}
	if err := s.C.St.Delete(core.KindRotation, rot.ID); err != nil {
		fail(w, err)
		return
	}
	s.C.ForgetRotation(rot)
	s.C.Event("warning", "Wechselplatten", "Satz „"+rot.Name+"“ entfernt", body)
	s.C.RequestRefresh()
	ok(w)
}

func (s *Server) addRotationDisk(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Label   string `json:"label"`
		Store   string `json:"store"` // existing removable datastore …
		Disk    string `json:"disk"`  // … or a disk to prepare
		FS      string `json:"fs"`
		Confirm string `json:"confirm"` // disk name typed again
	}
	if !decode(w, r, &req) {
		return
	}
	rot, err := s.C.Rotation(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	errs := map[string]string{}
	req.Label = strings.TrimSpace(req.Label)
	if req.Label == "" {
		errs["label"] = "Bezeichnung angeben, z. B. „Montag“ oder „Woche A“ – sie steht am besten auch auf der Platte."
	}
	if !storeRe.MatchString(req.Store) {
		errs["store"] = "Datastore-Name: 3–32 Zeichen, Buchstaben, Ziffern, - und _."
	}
	s.diskTaken(rot, req.Store, req.Label, errs)
	if req.Disk != "" && req.Confirm != req.Disk {
		errs["confirm"] = "Zur Bestätigung den Namen der Platte (" + req.Disk + ") eintippen."
	}
	if fieldErrs(w, errs) {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 30*time.Minute)
	defer cancel()
	pbs, _, err := s.C.PBS(rot.ServerID)
	if err != nil {
		fail(w, err)
		return
	}
	if req.Disk != "" {
		if err := s.C.PrepareDisk(ctx, rot.ServerID, req.Disk, req.Store, req.FS, true); err != nil {
			fail(w, err)
			return
		}
	} else {
		cfgs, err := pbs.Datastores(ctx)
		if err != nil {
			fail(w, err)
			return
		}
		found := false
		for _, c := range cfgs {
			if c.Name == req.Store {
				found = true
				if c.BackingDevice == "" {
					fieldErrs(w, map[string]string{"store": "Das ist kein Wechsel-Datastore (removable)."})
					return
				}
			}
		}
		if !found {
			fieldErrs(w, map[string]string{"store": "Datastore nicht gefunden."})
			return
		}
	}
	// Preparing a disk takes minutes: the set may have changed meanwhile. Read it again and
	// change it under the lock, so no other change of the set gets lost.
	s.rotMu.Lock()
	defer s.rotMu.Unlock()
	serverID := rot.ServerID
	if rot, err = s.C.Rotation(rot.ID); err != nil {
		fail(w, err)
		return
	}
	if rot.ServerID != serverID {
		writeErr(w, http.StatusConflict, "Der Satz wurde inzwischen geändert. Bitte erneut versuchen.")
		return
	}
	errs = map[string]string{}
	if s.diskTaken(rot, req.Store, req.Label, errs); fieldErrs(w, errs) {
		return
	}
	d := core.RotDisk{Key: core.NewID(2), Store: req.Store, Label: req.Label, Added: time.Now().Unix()}
	if rot.Direct() {
		if d.Storage, err = s.directStorage(ctx, rot, d.Store); err != nil {
			fail(w, fmt.Errorf("Platte in Proxmox VE eintragen: %w", err))
			return
		}
	}
	rot.Disks = append(rot.Disks, d)
	if err := s.C.ApplyRotation(ctx, rot); err != nil {
		fail(w, err)
		return
	}
	if err := s.C.St.Put(core.KindRotation, rot.ID, rot); err != nil {
		fail(w, err)
		return
	}
	s.C.Event("info", "Wechselplatten", "Platte "+d.Label+" zu „"+rot.Name+"“ hinzugefügt", "Datastore "+d.Store)
	s.C.RequestRefresh()
	ok(w)
}

// diskTaken notes in errs when the datastore is already a disk of a set on the same server
// (this one or another: two sets on one disk would overwrite each other's plan) or the label is
// used in the set.
func (s *Server) diskTaken(rot core.Rotation, store, label string, errs map[string]string) {
	for _, d := range rot.Disks {
		if d.Store == store {
			errs["store"] = "Diese Platte ist schon im Satz."
		}
		if strings.EqualFold(d.Label, label) {
			errs["label"] = "Diese Bezeichnung gibt es schon."
		}
	}
	if errs["store"] != "" {
		return
	}
	rots, _ := s.C.Rotations()
	for _, o := range rots {
		if o.ID == rot.ID || o.ServerID != rot.ServerID {
			continue
		}
		for _, d := range o.Disks {
			if d.Store == store {
				errs["store"] = "Diese Platte gehört schon zum Satz „" + o.Name + "“."
			}
		}
	}
}

func (s *Server) findDisk(w http.ResponseWriter, r *http.Request) (core.Rotation, core.RotDisk, bool) {
	rot, err := s.C.Rotation(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return rot, core.RotDisk{}, false
	}
	for _, d := range rot.Disks {
		if d.Key == r.PathValue("key") {
			return rot, d, true
		}
	}
	writeErr(w, http.StatusNotFound, "Platte nicht im Satz.")
	return rot, core.RotDisk{}, false
}

func (s *Server) removeRotationDisk(w http.ResponseWriter, r *http.Request) {
	s.rotMu.Lock()
	defer s.rotMu.Unlock()
	rot, d, good := s.findDisk(w, r)
	if !good {
		return
	}
	if !s.clusterGone(rot) {
		if err := s.C.RemoveRotationDisk(r.Context(), rot, d); err != nil {
			fail(w, err)
			return
		}
	}
	keep := rot.Disks[:0]
	for _, x := range rot.Disks {
		if x.Key != d.Key {
			keep = append(keep, x)
		}
	}
	rot.Disks = keep
	if err := s.C.St.Put(core.KindRotation, rot.ID, rot); err != nil {
		fail(w, err)
		return
	}
	s.C.ForgetRotationDisk(rot, d)
	s.C.Event("info", "Wechselplatten", "Platte "+d.Label+" aus „"+rot.Name+"“ entfernt", "Der Datastore "+d.Store+" und die Daten auf der Platte bleiben erhalten.")
	s.C.RequestRefresh()
	ok(w)
}

func (s *Server) rotationDiskAction(w http.ResponseWriter, r *http.Request) {
	rot, d, good := s.findDisk(w, r)
	if !good {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 10*time.Minute)
	defer cancel()
	var err error
	switch r.PathValue("action") {
	case "run":
		err = s.C.RunRotationDisk(ctx, rot, d)
	case "eject":
		err = s.C.EjectRotationDisk(ctx, rot, d)
	case "adopt":
		// Take a disk that belongs to no datastore over as this disk (formats it).
		var req struct {
			Disk string `json:"disk"`
		}
		if !decode(w, r, &req) {
			return
		}
		if err := s.C.CheckAdopt(ctx, rot, d, req.Disk); err != nil {
			writeErr(w, http.StatusConflict, err.Error())
			return
		}
		go func() {
			bctx, bcancel := context.WithTimeout(context.Background(), time.Hour)
			defer bcancel()
			if err := s.C.AdoptDisk(bctx, rot, d, req.Disk); err != nil {
				s.C.EventDetails("critical", "USB-Sicherung", "Festplatte „"+d.Label+"“ konnte nicht neu aufgesetzt werden", err.Error(), nil)
			}
		}()
	case "rebuild":
		// Formatting and creating the datastore can take a while: in the background.
		go func() {
			bctx, bcancel := context.WithTimeout(context.Background(), time.Hour)
			defer bcancel()
			if err := s.C.RebuildDisk(bctx, rot, d, false); err != nil {
				s.C.EventDetails("critical", "USB-Sicherung", "Festplatte „"+d.Label+"“ konnte nicht neu aufgesetzt werden", err.Error(), nil)
			}
		}()
	default:
		writeErr(w, http.StatusNotFound, "Unbekannte Aktion.")
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

// ---- USB passthrough to this VM ----

type selfVM struct {
	Cluster     string   `json:"cluster"`
	ClusterName string   `json:"cluster_name"`
	Node        string   `json:"node"`
	VMID        int      `json:"vmid"`
	Name        string   `json:"name"`
	USB         []string `json:"usb"` // current usbN entries "usb0=host=2-1"
}

// findSelf looks for the VM whose SMBIOS UUID matches this machine.
func (s *Server) findSelf(ctx context.Context) (*selfVM, error) {
	vm, err := s.C.FindSelfVM(ctx)
	if err != nil {
		return nil, err
	}
	v := &selfVM{Cluster: vm.Cluster, ClusterName: vm.ClusterName, Node: vm.Node, VMID: vm.VMID, Name: vm.Name, USB: []string{}}
	for k, val := range vm.Config {
		if strings.HasPrefix(k, "usb") {
			v.USB = append(v.USB, k+"="+fmt.Sprint(val))
		}
	}
	sort.Strings(v.USB)
	return v, nil
}

func (s *Server) passthroughInfo(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	self, err := s.findSelf(ctx)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"error": err.Error()})
		return
	}
	pve, _, err := s.C.PVE(self.Cluster)
	if err != nil {
		fail(w, err)
		return
	}
	devs, err := pve.USBDevices(ctx, self.Node)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"self": self, "error": "USB-Geräte des Hosts nicht lesbar: " + err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"self": self, "devices": devs})
}

func (s *Server) passthrough(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Port   string `json:"port"`   // "2-1.3" (bus-port) for port passthrough
		Remove string `json:"remove"` // "usb1"
		// Password of root@pam: Proxmox VE lets only root@pam itself pass a host USB port
		// through (an API token never qualifies). Used for one login, never stored.
		Password string `json:"password"`
		// The VM the administrator saw in the dialog: the change goes only to that VM.
		Cluster string `json:"cluster"`
		VMID    int    `json:"vmid"`
	}
	if !decode(w, r, &req) {
		return
	}
	self, err := s.findSelf(r.Context())
	if err != nil {
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	if req.Cluster != self.Cluster || req.VMID != self.VMID {
		writeErr(w, http.StatusConflict, fmt.Sprintf("Diese VM ist jetzt %d %s in %s – bitte den Dialog neu laden und prüfen.", self.VMID, self.Name, self.ClusterName))
		return
	}
	pve, cl, err := s.C.PVE(self.Cluster)
	if err != nil {
		fail(w, err)
		return
	}
	if req.Remove != "" {
		if !regexp.MustCompile(`^usb\d{1,2}$`).MatchString(req.Remove) {
			writeErr(w, http.StatusBadRequest, "Ungültig.")
			return
		}
		params := prox.Params{"delete": req.Remove}
		if s.setAsRoot(w, r, pve, self, params, req.Password, fmt.Sprintf("qm set %d -delete %s", self.VMID, req.Remove)) {
			ok(w)
		}
		return
	}
	if !regexp.MustCompile(`^\d+-[\d.]+$`).MatchString(req.Port) {
		writeErr(w, http.StatusBadRequest, "Ungültiger USB-Anschluss.")
		return
	}
	used := map[string]bool{}
	for _, u := range self.USB {
		k, v, _ := strings.Cut(u, "=")
		used[k] = true
		if strings.Contains(v, "host="+req.Port) {
			writeErr(w, http.StatusConflict, "Dieser Anschluss ist schon durchgereicht ("+k+").")
			return
		}
	}
	slot := ""
	for i := 0; i < 14; i++ {
		if !used["usb"+strconv.Itoa(i)] {
			slot = "usb" + strconv.Itoa(i)
			break
		}
	}
	if slot == "" {
		writeErr(w, http.StatusConflict, "Alle USB-Plätze der VM sind belegt.")
		return
	}
	val := "host=" + req.Port + ",usb3=1"
	if !s.setAsRoot(w, r, pve, self, prox.Params{slot: val}, req.Password, fmt.Sprintf("qm set %d -%s %s", self.VMID, slot, val)) {
		return
	}
	s.C.Event("info", cl.Name, "USB-Anschluss "+req.Port+" an die Appliance durchgereicht", fmt.Sprintf("VM %d (%s), %s. Jede Platte an diesem Anschluss erscheint in der Appliance.", self.VMID, self.Name, slot))
	ok(w)
}

// setAsRoot changes the configuration of the appliance VM: with the API token first; when
// Proxmox VE keeps that to root@pam, with a one-time root login if a password came along,
// otherwise the answer carries the command for the shell of the host. It reports success;
// on failure it has answered already.
func (s *Server) setAsRoot(w http.ResponseWriter, r *http.Request, pve *prox.PVE, self *selfVM, params prox.Params, password, command string) bool {
	err := pve.SetGuestConfig(r.Context(), self.Node, "qemu", self.VMID, params)
	if err == nil {
		return true
	}
	if !prox.RootOnly(err) {
		fail(w, err)
		return false
	}
	if password == "" {
		writeJSON(w, http.StatusConflict, map[string]any{"need_root": true, "node": self.Node, "command": command,
			"error": "Proxmox VE lässt USB-Anschlüsse nur root@pam selbst durchreichen – das API-Token der Appliance genügt dafür nicht."})
		return false
	}
	root, err := pve.LoginRoot(r.Context(), password)
	if err != nil {
		writeJSON(w, http.StatusConflict, map[string]any{"need_root": true, "node": self.Node, "command": command, "error": err.Error()})
		return false
	}
	if err := root.SetGuestConfig(r.Context(), self.Node, "qemu", self.VMID, params); err != nil {
		writeJSON(w, http.StatusConflict, map[string]any{"need_root": true, "node": self.Node, "command": command, "error": err.Error()})
		return false
	}
	return true
}

// overviewJobs lists the jobs with their last runs for the overview.
func (s *Server) overviewJobs(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, map[string]any{"jobs": s.C.JobCards(ctx)})
}

// overviewNext lists the next scheduled backups, copies and tests ("Als Nächstes").
func (s *Server) overviewNext(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, map[string]any{"next": s.C.UpcomingRuns(ctx, time.Now(), 5)})
}

// secretAgain asks for a stored password or token again because the server it goes to changed.
const secretAgain = "Neues Ziel: bitte das Passwort bzw. den Token erneut eingeben."

// sameEndpoint reports the same host and port (a stored secret may go there again).
func sameEndpoint(host string, port int, curHost string, curPort int) bool {
	return curHost != "" && strings.EqualFold(strings.TrimSpace(host), strings.TrimSpace(curHost)) && port == curPort
}

// sameOrigin reports two URLs with the same scheme, host and port.
func sameOrigin(a, b string) bool {
	ua, err1 := url.Parse(strings.TrimSpace(a))
	ub, err2 := url.Parse(strings.TrimSpace(b))
	return err1 == nil && err2 == nil && ua.Host != "" && strings.EqualFold(ua.Scheme, ub.Scheme) && strings.EqualFold(ua.Host, ub.Host)
}
