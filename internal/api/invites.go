package api

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/store"
)

// Invitations: an administrator creates an account without a password, the mail carries a link
// with a random token, and the new user chooses the password. The token stands behind the # of the
// link, so it reaches neither the log of a reverse proxy nor a Referer header, and a mail scanner
// that opens the link does not use it up.

const inviteTTL = 7 * 24 * time.Hour

// canInvite reports whether a mail server is set up (the notifications themselves may be off).
func canInvite(n notify.Settings) bool { return n.SMTPHost != "" && n.MailFrom != "" }

// inviteEmail checks the address and the mail set-up; the answer is written to errs.
func (s *Server) inviteEmail(email string, errs map[string]string) {
	switch {
	case !mailRe.MatchString(email):
		errs["email"] = "Bitte eine E-Mail-Adresse angeben."
	case !canInvite(s.C.NotifySettings()):
		errs["email"] = "Zum Einladen zuerst unter Benachrichtigungen den Mailserver eintragen."
	case s.C.PublicURL() == "":
		errs["email"] = "Zuerst unter Einstellungen → Zugriff die Adresse der Oberfläche eintragen – dorthin führt der Link."
	}
}

// sendInvite mails the link to the new user.
func (s *Server) sendInvite(u store.User, email, token, from string) error {
	body := "„" + from + "“ hat für Sie ein Konto angelegt. Bitte vergeben Sie jetzt Ihr eigenes Passwort."
	if u.TOTPRequired {
		body += "\n\nDanach richten Sie die Zwei-Faktor-Anmeldung ein. Dafür brauchen Sie eine Authenticator-App auf dem Telefon, z. B. Microsoft Authenticator oder Google Authenticator."
	}
	m := s.C.Message("info", "Zugang", "Ihr Zugang zur Datensicherung", body, &notify.Details{Status: "invite", Link: "/einladung#" + token,
		Facts: []notify.Fact{{Label: "Benutzername", Value: u.Username}, {Label: "Rolle", Value: roleNames[u.Role]}, {Label: "Adresse", Value: s.C.PublicURL()},
			{Label: "Link gültig bis", Value: time.Now().Add(inviteTTL).Format("02.01.2006 um 15:04 Uhr") + ", nur einmal"}}})
	m.Button = "Passwort vergeben"
	n := s.C.NotifySettings()
	n.MailLinks = true // the link is the point of this mail
	return notify.SendMail(n, m, []string{email})
}

// inviteUser sends a new link to an account that has not accepted its invitation yet.
func (s *Server) inviteUser(w http.ResponseWriter, r *http.Request) {
	var req struct{ Email string }
	if !decode(w, r, &req) {
		return
	}
	u, good := s.userFromPath(w, r)
	if !good {
		return
	}
	if u.Hash != "" {
		writeErr(w, http.StatusConflict, "Dieses Konto hat schon ein Passwort.")
		return
	}
	req.Email = strings.TrimSpace(req.Email)
	errs := map[string]string{}
	s.inviteEmail(req.Email, errs)
	if fieldErrs(w, errs) {
		return
	}
	// Send first: when the mail does not go out, the earlier link keeps working.
	token := randomToken(32)
	if err := s.sendInvite(u, req.Email, token, currentUser(r).Username); err != nil {
		writeErr(w, http.StatusBadGateway, "Die Einladung ging nicht raus: "+err.Error())
		return
	}
	if err := s.C.St.SetInvite(u.ID, token, req.Email, inviteTTL); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

const inviteGone = "Dieser Link gilt nicht mehr. Wenn du dein Passwort schon vergeben hast, melde dich damit an. Sonst bitte deinen Administrator um eine neue Einladung."

// checkInvite tells the page behind the link whose account it is.
func (s *Server) checkInvite(w http.ResponseWriter, r *http.Request) {
	done, allowed := s.attempt(s.clientIP(r))
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return
	}
	bad := false
	defer func() { done(!bad) }()
	var req struct{ Token string }
	if !decode(w, r, &req) {
		return
	}
	inv, err := s.C.St.InviteByToken(req.Token)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		fail(w, err)
		return
	}
	if err != nil || inv.Expired() {
		bad = err != nil // an expired link is no attempt to guess one
		writeErr(w, http.StatusGone, inviteGone)
		return
	}
	u, err := s.C.St.UserByID(inv.UserID)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u.Username, "role": roleNames[u.Role], "totp_required": u.TOTPRequired})
}

// acceptInvite sets the password the new user chose and signs in.
func (s *Server) acceptInvite(w http.ResponseWriter, r *http.Request) {
	done, allowed := s.attempt(s.clientIP(r))
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return
	}
	bad := false
	defer func() { done(!bad) }()
	var req struct{ Token, Password string }
	if !decode(w, r, &req) {
		return
	}
	if msg := validPassword(req.Password); msg != "" {
		fieldErrs(w, map[string]string{"password": msg})
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), 12)
	if err != nil {
		fail(w, err)
		return
	}
	id, err := s.C.St.AcceptInvite(req.Token, string(hash))
	if errors.Is(err, store.ErrNotFound) {
		bad = true
		writeErr(w, http.StatusGone, inviteGone)
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	u, err := s.C.St.UserByID(id)
	if err != nil {
		fail(w, err)
		return
	}
	// The browser signs in as the new account: the session it held before ends here, not
	// only its cookie.
	if c, err := r.Cookie(cookieName); err == nil {
		_ = s.C.St.DeleteSession(c.Value)
	}
	if err := s.startSession(w, r, u.ID); err != nil {
		fail(w, err)
		return
	}
	s.loggedIn(r, u, "Einladung angenommen")
	s.C.Event("info", "Appliance", "Konto „"+u.Username+"“ hat die Einladung angenommen", "Das Passwort ist vergeben, Rolle „"+roleNames[u.Role]+"“.")
	writeJSON(w, http.StatusOK, map[string]any{"user": u.Username, "role": u.Role, "totp_required": s.mustSetUpTOTP(u)})
}
