package api

import (
	"net/http"
	"strconv"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/store"
	"pk95proxbackup/internal/totp"
)

// Two-factor sign-in with an authenticator app (TOTP). After the password, the login answers with a
// short-lived ticket; the code (or a recovery code) is then sent with the ticket to /api/login/totp.

const (
	totpIssuer    = "PK95 ProxBackup"
	ticketTTL     = 5 * time.Minute
	ticketTries   = 5
	recoveryCount = 10
)

// TOTPState is stored per user under the setting "totp:<user id>".
type TOTPState struct {
	Secret   string   `json:"secret,omitempty"`
	Enabled  bool     `json:"enabled"`
	Since    int64    `json:"since,omitempty"`
	LastStep int64    `json:"last_step,omitempty"` // last accepted time step (no code twice)
	Recovery []string `json:"recovery,omitempty"`  // SHA-256 of unused recovery codes
	Pending  string   `json:"pending,omitempty"`   // secret being set up, not confirmed yet
}

type loginTicket struct {
	user  int64
	until time.Time
	tries int
}

// totpMu serializes read-modify-write of TOTP states (used steps, recovery codes).
var totpMu sync.Mutex

// TOTPKey is the setting key of a user's TOTP state.
func TOTPKey(userID int64) string { return "totp:" + strconv.FormatInt(userID, 10) }

// loadTOTP reads a user's TOTP state for display; a read error shows as switched off.
// Sign-in uses readTOTP instead, which fails closed.
func loadTOTP(st *store.Store, userID int64) TOTPState {
	t, _ := readTOTP(st, userID)
	return t
}

// readTOTP reads a user's TOTP state. A missing state is "off"; a read error is returned, so
// sign-in can refuse instead of treating an unreadable state as "no second factor".
func readTOTP(st *store.Store, userID int64) (TOTPState, error) {
	var t TOTPState
	err := st.GetSetting(TOTPKey(userID), &t)
	return t, err
}

// DisableTOTP switches two-factor sign-in off for a user (console rescue: pk95proxbackup -totp-off).
func DisableTOTP(st *store.Store, username string) error {
	u, err := st.UserByName(username)
	if err != nil {
		return err
	}
	return st.DeleteSetting(TOTPKey(u.ID))
}

func (s *Server) newTicket(userID int64) string {
	tok := randomToken(24)
	s.limMu.Lock()
	defer s.limMu.Unlock()
	now := time.Now()
	for k, t := range s.tickets {
		if now.After(t.until) {
			delete(s.tickets, k)
		}
	}
	s.tickets[tok] = &loginTicket{user: userID, until: now.Add(ticketTTL)}
	return tok
}

// dropTickets ends the sign-ins of a user that wait for the TOTP code: after a new password or
// a reset of the second factor, a password typed before must not finish a login.
func (s *Server) dropTickets(userID int64) {
	s.limMu.Lock()
	defer s.limMu.Unlock()
	for k, t := range s.tickets {
		if t.user == userID {
			delete(s.tickets, k)
		}
	}
}

// loginTOTP completes the login with the code of the authenticator app or a recovery code.
func (s *Server) loginTOTP(w http.ResponseWriter, r *http.Request) {
	ip := s.clientIP(r)
	done, allowed := s.attempt(ip)
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return
	}
	bad := false
	defer func() { done(!bad) }()
	var req struct{ Ticket, Code string }
	if !decode(w, r, &req) {
		return
	}
	expired := "Anmeldung abgelaufen. Bitte Benutzername und Passwort erneut eingeben."
	s.limMu.Lock()
	t := s.tickets[req.Ticket]
	if t != nil && time.Now().After(t.until) {
		delete(s.tickets, req.Ticket)
		t = nil
	}
	// Reserve the try before the code is checked: requests at the same time count as well.
	spent := t != nil && t.tries >= ticketTries
	if t != nil && !spent {
		t.tries++
	}
	if spent {
		delete(s.tickets, req.Ticket)
	}
	s.limMu.Unlock()
	if spent {
		writeErr(w, http.StatusUnauthorized, "Zu viele falsche Codes. Bitte erneut anmelden.")
		return
	}
	if t == nil {
		writeErr(w, http.StatusUnauthorized, expired)
		return
	}
	u, err := s.C.St.UserByID(t.user)
	if err != nil {
		writeErr(w, http.StatusUnauthorized, expired)
		return
	}
	totpMu.Lock()
	st, err := readTOTP(s.C.St, u.ID)
	if err != nil {
		totpMu.Unlock()
		fail(w, err)
		return
	}
	usedRecovery, okCode := false, false
	if st.Enabled {
		if step, ok := totp.Verify(st.Secret, req.Code, time.Now(), st.LastStep); ok {
			st.LastStep, okCode = step, true
		} else if rest, ok := totp.UseRecovery(st.Recovery, req.Code); ok {
			st.Recovery, okCode, usedRecovery = rest, true, true
		}
		// The used step or recovery code must be stored, or it could be used again.
		if okCode {
			if err := s.C.St.SetSetting(TOTPKey(u.ID), st); err != nil {
				totpMu.Unlock()
				fail(w, err)
				return
			}
		}
	} else {
		okCode = true // switched off in the meantime (console rescue): the password was enough
	}
	totpMu.Unlock()
	if !okCode {
		bad = true
		s.limMu.Lock()
		gone := t.tries >= ticketTries
		if gone {
			delete(s.tickets, req.Ticket)
		}
		s.limMu.Unlock()
		time.Sleep(400 * time.Millisecond)
		if gone {
			writeErr(w, http.StatusUnauthorized, "Zu viele falsche Codes. Bitte erneut anmelden.")
			return
		}
		fieldErrs(w, map[string]string{"code": "Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben."})
		return
	}
	s.limMu.Lock()
	delete(s.tickets, req.Ticket)
	s.limMu.Unlock()
	if err := s.startSession(w, r, u.ID); err != nil {
		fail(w, err)
		return
	}
	how := "Anmeldung mit Code"
	if usedRecovery {
		how = "Anmeldung mit Wiederherstellungscode"
	}
	s.loggedIn(r, u, how)
	resp := map[string]any{"user": u.Username, "role": u.Role, "totp_required": s.mustSetUpTOTP(u)}
	if usedRecovery {
		resp["recovery_left"] = len(st.Recovery)
		s.C.Event("warning", "Appliance", "Anmeldung mit Wiederherstellungscode",
			"Konto „"+u.Username+"“ hat sich mit einem Wiederherstellungscode angemeldet. Übrig: "+strconv.Itoa(len(st.Recovery))+".")
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) getTOTP(w http.ResponseWriter, r *http.Request) {
	st := loadTOTP(s.C.St, currentUser(r).ID)
	writeJSON(w, http.StatusOK, map[string]any{"enabled": st.Enabled, "since": st.Since, "recovery_left": len(st.Recovery)})
}

// setupTOTP creates a new secret to scan; it becomes active only after enableTOTP confirms a code.
func (s *Server) setupTOTP(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	totpMu.Lock()
	defer totpMu.Unlock()
	st := loadTOTP(s.C.St, u.ID)
	if st.Enabled {
		writeErr(w, http.StatusConflict, "Die Zwei-Faktor-Anmeldung ist bereits eingeschaltet.")
		return
	}
	st.Pending = totp.NewSecret()
	if err := s.C.St.SetSetting(TOTPKey(u.ID), st); err != nil {
		fail(w, err)
		return
	}
	account := u.Username
	if h := core.Hostname(); h != "" {
		account += "@" + h
	}
	uri := totp.URI(totpIssuer, account, st.Pending)
	svg, err := totp.QRSVG(uri)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"secret": totp.GroupSecret(st.Pending), "uri": uri, "qr": svg, "account": account, "issuer": totpIssuer})
}

func (s *Server) enableTOTP(w http.ResponseWriter, r *http.Request) {
	var req struct{ Code, Password string }
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	// Switching it on ends the other sessions: a session alone (without the password) must
	// not be enough to lock the owner out.
	if !s.checkPassword(w, r, u, req.Password, "password") {
		return
	}
	totpMu.Lock()
	st := loadTOTP(s.C.St, u.ID)
	if st.Enabled {
		totpMu.Unlock()
		writeErr(w, http.StatusConflict, "Die Zwei-Faktor-Anmeldung ist bereits eingeschaltet.")
		return
	}
	if st.Pending == "" {
		totpMu.Unlock()
		writeErr(w, http.StatusBadRequest, "Bitte die Einrichtung neu starten.")
		return
	}
	step, ok := totp.Verify(st.Pending, req.Code, time.Now(), 0)
	if !ok {
		totpMu.Unlock()
		fieldErrs(w, map[string]string{"code": "Code stimmt nicht. Uhrzeit des Telefons prüfen und den aktuellen Code eingeben."})
		return
	}
	codes, hashes := totp.NewRecoveryCodes(recoveryCount)
	st = TOTPState{Secret: st.Pending, Enabled: true, Since: time.Now().Unix(), LastStep: step, Recovery: hashes}
	err := s.C.St.SetSetting(TOTPKey(u.ID), st)
	totpMu.Unlock()
	if err != nil {
		fail(w, err)
		return
	}
	if c, err := r.Cookie(cookieName); err == nil {
		_ = s.C.St.EndOtherSessions(u.ID, c.Value)
	}
	s.C.Event("info", "Appliance", "Zwei-Faktor-Anmeldung eingeschaltet", "Konto „"+u.Username+"“ meldet sich jetzt mit Passwort und Code aus der Authenticator-App an.")
	writeJSON(w, http.StatusOK, map[string]any{"recovery": codes})
}

// checkPassword verifies the current password for sensitive account changes. It counts
// against the sign-in limit like /api/account/confirm, so a session alone cannot be used to
// guess the password. field names the form field for the error.
func (s *Server) checkPassword(w http.ResponseWriter, r *http.Request, u store.User, pw, field string) bool {
	ip := s.clientIP(r)
	done, allowed := s.attempt(ip)
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return false
	}
	if bcrypt.CompareHashAndPassword([]byte(u.Hash), []byte(pw)) != nil {
		done(false)
		s.addAudit(store.AuditEntry{TS: time.Now().Unix(), User: u.Username, IP: ip, Action: "Passwortprüfung fehlgeschlagen", Status: http.StatusUnprocessableEntity})
		time.Sleep(400 * time.Millisecond)
		fieldErrs(w, map[string]string{field: "Passwort stimmt nicht."})
		return false
	}
	done(true)
	return true
}

func (s *Server) disableTOTP(w http.ResponseWriter, r *http.Request) {
	var req struct{ Password string }
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	if !s.checkPassword(w, r, u, req.Password, "password") {
		return
	}
	totpMu.Lock()
	err := s.C.St.DeleteSetting(TOTPKey(u.ID))
	totpMu.Unlock()
	if err != nil {
		fail(w, err)
		return
	}
	s.C.Event("warning", "Appliance", "Zwei-Faktor-Anmeldung ausgeschaltet", "Konto „"+u.Username+"“ meldet sich wieder nur mit dem Passwort an.")
	ok(w)
}

func (s *Server) newRecoveryCodes(w http.ResponseWriter, r *http.Request) {
	var req struct{ Password string }
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	if !s.checkPassword(w, r, u, req.Password, "password") {
		return
	}
	totpMu.Lock()
	st := loadTOTP(s.C.St, u.ID)
	if !st.Enabled {
		totpMu.Unlock()
		writeErr(w, http.StatusBadRequest, "Die Zwei-Faktor-Anmeldung ist nicht eingeschaltet.")
		return
	}
	codes, hashes := totp.NewRecoveryCodes(recoveryCount)
	st.Recovery = hashes
	err := s.C.St.SetSetting(TOTPKey(u.ID), st)
	totpMu.Unlock()
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"recovery": codes})
}
