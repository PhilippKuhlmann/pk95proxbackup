package api

import (
	"encoding/binary"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"pk95proxbackup/internal/passkey"
	"pk95proxbackup/internal/store"
)

// Sign-in with a passkey (WebAuthn) instead of user name, password and code: the device holds the
// key and checks fingerprint, face or PIN, so a passkey counts as both factors. The password keeps
// working. A passkey belongs to the address it was made for and needs a host name with HTTPS.

const maxPasskeys = 20

// passkeyPurpose binds a challenge to the sign-in (user 0) or to a new passkey of one account.
func passkeyPurpose(userID int64, origin string) string {
	if userID == 0 {
		return "login " + origin
	}
	return "register " + strconv.FormatInt(userID, 10) + " " + origin
}

// passkeyHandle is the account ID stored with the passkey on the device.
func passkeyHandle(userID int64) []byte {
	return binary.BigEndian.AppendUint64(nil, uint64(userID))
}

// spendChallenge marks a challenge as used; false when it was used before.
func (s *Server) spendChallenge(ch string) bool {
	now := time.Now()
	s.limMu.Lock()
	defer s.limMu.Unlock()
	for k, until := range s.spent {
		if now.After(until) {
			delete(s.spent, k)
		}
	}
	if _, used := s.spent[ch]; used {
		return false
	}
	s.spent[ch] = now.Add(passkey.ChallengeTTL + 2*time.Minute)
	return true
}

func requestOrigin(w http.ResponseWriter, r *http.Request) (origin, rpID string, good bool) {
	origin, rpID, err := passkey.Origin(r.Header.Get("Origin"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return "", "", false
	}
	return origin, rpID, true
}

// startPasskeyLogin hands out a challenge. No account is named: the device offers its passkeys.
func (s *Server) startPasskeyLogin(w http.ResponseWriter, r *http.Request) {
	origin, rpID, good := requestOrigin(w, r)
	if !good {
		return
	}
	if has, err := s.C.St.HasPasskeys(origin); err != nil {
		fail(w, err)
		return
	} else if !has {
		writeErr(w, http.StatusNotFound, "Für diese Adresse ist kein Passkey eingerichtet. Bitte mit dem Passwort anmelden.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"challenge": s.challenges.New(passkeyPurpose(0, origin), time.Now()), "rp_id": rpID})
}

// loginPasskey completes the sign-in with the signature of the device.
func (s *Server) loginPasskey(w http.ResponseWriter, r *http.Request) {
	ip := s.clientIP(r)
	done, allowed := s.attempt(ip)
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return
	}
	bad := false
	defer func() { done(!bad) }()
	var req struct {
		ID         string `json:"id"`
		ClientData []byte `json:"client_data"`
		AuthData   []byte `json:"auth_data"`
		Signature  []byte `json:"signature"`
		UserHandle []byte `json:"user_handle"`
	}
	if !decode(w, r, &req) {
		return
	}
	origin, rpID, good := requestOrigin(w, r)
	if !good {
		return
	}
	ch := passkey.Challenge(req.ClientData)
	if !s.challenges.Valid(ch, passkeyPurpose(0, origin), time.Now()) {
		writeErr(w, http.StatusUnauthorized, "Anmeldung abgelaufen. Bitte noch einmal versuchen.")
		return
	}
	name := ""
	refuse := func(why, msg string) {
		bad = true
		log.Printf("Anmeldung mit Passkey abgelehnt (%s): %s", ip, why)
		_ = s.C.St.AddAudit(store.AuditEntry{TS: time.Now().Unix(), User: name, IP: ip, Action: "Anmeldung mit Passkey fehlgeschlagen", Status: http.StatusUnauthorized})
		time.Sleep(400 * time.Millisecond)
		writeErr(w, http.StatusUnauthorized, msg)
	}
	p, err := s.C.St.PasskeyByCredential(req.ID)
	if err != nil {
		if !errors.Is(err, store.ErrNotFound) {
			fail(w, err)
			return
		}
		refuse("unknown passkey", "Dieser Passkey ist hier nicht (mehr) eingetragen. Bitte mit dem Passwort anmelden.")
		return
	}
	u, err := s.C.St.UserByID(p.UserID)
	if err != nil {
		fail(w, err)
		return
	}
	name = u.Username
	const no = "Der Passkey wurde nicht angenommen. Bitte mit dem Passwort anmelden."
	if p.Origin != origin {
		refuse("made for "+p.Origin, no)
		return
	}
	if string(req.UserHandle) != string(passkeyHandle(u.ID)) {
		refuse("wrong account", no)
		return
	}
	count, err := passkey.Verify(req.ClientData, req.AuthData, req.Signature, p.PublicKey, ch, origin, rpID)
	if err != nil {
		refuse(err.Error(), no)
		return
	}
	if !s.spendChallenge(ch) {
		refuse("challenge used twice", no)
		return
	}
	fresh, err := s.C.St.UsePasskey(p.ID, count)
	if err != nil {
		fail(w, err)
		return
	}
	if !fresh {
		s.C.Event("warning", "Appliance", "Passkey abgelehnt", "Der Zähler des Passkeys „"+p.Name+"“ von Konto „"+u.Username+"“ ist nicht weitergelaufen – er könnte kopiert worden sein. Im Zweifel unter Einstellungen → Mein Konto entfernen und neu anlegen.")
		refuse("signature counter went back", no)
		return
	}
	if err := s.startSession(w, u.ID); err != nil {
		fail(w, err)
		return
	}
	s.loggedIn(r, u, "Anmeldung mit Passkey")
	writeJSON(w, http.StatusOK, map[string]any{"user": u.Username, "role": u.Role, "totp_required": s.mustSetUpTOTP(u)})
}

func (s *Server) listPasskeys(w http.ResponseWriter, r *http.Request) {
	list, err := s.C.St.Passkeys(currentUser(r).ID)
	if err != nil {
		fail(w, err)
		return
	}
	// The address to use when this page was opened by IP address.
	address, _, _ := passkey.Origin(s.C.PublicURL())
	writeJSON(w, http.StatusOK, map[string]any{"passkeys": list, "address": address})
}

// startPasskey checks the password and hands out what the browser needs to make a passkey.
func (s *Server) startPasskey(w http.ResponseWriter, r *http.Request) {
	ip := s.clientIP(r)
	done, allowed := s.attempt(ip)
	if !allowed {
		writeErr(w, http.StatusTooManyRequests, "Zu viele Fehlversuche. Bitte 15 Minuten warten.")
		return
	}
	bad := false
	defer func() { done(!bad) }()
	var req struct{ Name, Password string }
	if !decode(w, r, &req) {
		return
	}
	origin, rpID, good := requestOrigin(w, r)
	if !good {
		return
	}
	if passkeyName(w, req.Name) == "" {
		return
	}
	u := currentUser(r)
	if bcrypt.CompareHashAndPassword([]byte(u.Hash), []byte(req.Password)) != nil {
		bad = true
		time.Sleep(400 * time.Millisecond)
		fieldErrs(w, map[string]string{"password": "Passwort stimmt nicht."})
		return
	}
	list, err := s.C.St.Passkeys(u.ID)
	if err != nil {
		fail(w, err)
		return
	}
	if len(list) >= maxPasskeys {
		writeErr(w, http.StatusConflict, "Mehr als "+strconv.Itoa(maxPasskeys)+" Passkeys je Konto gehen nicht. Bitte erst einen entfernen.")
		return
	}
	exclude := []string{}
	for _, p := range list {
		if p.Origin == origin {
			exclude = append(exclude, p.CredentialID)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"challenge": s.challenges.New(passkeyPurpose(u.ID, origin), time.Now()), "rp_id": rpID, "rp_name": totpIssuer,
		"user_id": passkeyHandle(u.ID), "username": u.Username, "algs": []int{passkey.ES256, passkey.RS256}, "exclude": exclude,
	})
}

// passkeyName trims the name; "" (and an answer written) when it is missing or too long.
func passkeyName(w http.ResponseWriter, name string) string {
	name = strings.TrimSpace(name)
	if name == "" || len([]rune(name)) > 60 {
		fieldErrs(w, map[string]string{"name": "1–60 Zeichen, z. B. „MacBook“ oder „YubiKey“."})
		return ""
	}
	return name
}

// addPasskey stores the new passkey. The challenge proves that the password was checked.
func (s *Server) addPasskey(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name       string `json:"name"`
		ClientData []byte `json:"client_data"`
		AuthData   []byte `json:"auth_data"`
		PublicKey  []byte `json:"public_key"`
	}
	if !decode(w, r, &req) {
		return
	}
	origin, rpID, good := requestOrigin(w, r)
	if !good {
		return
	}
	name := passkeyName(w, req.Name)
	if name == "" {
		return
	}
	u := currentUser(r)
	ch := passkey.Challenge(req.ClientData)
	if !s.challenges.Valid(ch, passkeyPurpose(u.ID, origin), time.Now()) {
		writeErr(w, http.StatusBadRequest, "Einrichtung abgelaufen. Bitte noch einmal versuchen.")
		return
	}
	reg, err := passkey.Register(req.ClientData, req.AuthData, req.PublicKey, ch, origin, rpID)
	if err != nil {
		log.Printf("Passkey von %s abgelehnt: %v", u.Username, err)
		writeErr(w, http.StatusBadRequest, "Dieser Passkey lässt sich nicht verwenden. Bitte ein anderes Gerät oder einen anderen Passwort-Manager versuchen.")
		return
	}
	if !s.spendChallenge(ch) {
		writeErr(w, http.StatusBadRequest, "Einrichtung abgelaufen. Bitte noch einmal versuchen.")
		return
	}
	if _, err := s.C.St.PasskeyByCredential(reg.CredentialID); err == nil {
		writeErr(w, http.StatusConflict, "Dieser Passkey ist schon eingetragen.")
		return
	}
	if _, err := s.C.St.AddPasskey(store.Passkey{UserID: u.ID, CredentialID: reg.CredentialID, Name: name, Origin: origin, PublicKey: req.PublicKey, SignCount: reg.SignCount}); err != nil {
		fail(w, err)
		return
	}
	s.C.Event("info", "Appliance", "Passkey hinzugefügt", "Konto „"+u.Username+"“ kann sich jetzt mit dem Passkey „"+name+"“ anmelden ("+origin+").")
	ok(w)
}

func (s *Server) deletePasskey(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		fail(w, store.ErrNotFound)
		return
	}
	u := currentUser(r)
	if err := s.C.St.DeletePasskey(u.ID, id); err != nil {
		fail(w, err)
		return
	}
	s.C.Event("info", "Appliance", "Passkey entfernt", "Konto „"+u.Username+"“ hat einen Passkey entfernt.")
	ok(w)
}

// resetUserPasskeys removes all passkeys of another account (lost device) and ends its sessions.
func (s *Server) resetUserPasskeys(w http.ResponseWriter, r *http.Request) {
	u, good := s.userFromPath(w, r)
	if !good {
		return
	}
	if err := s.C.St.DeletePasskeys(u.ID); err != nil {
		fail(w, err)
		return
	}
	_ = s.C.St.EndSessions(u.ID)
	s.C.Event("warning", "Appliance", "Passkeys von „"+u.Username+"“ entfernt", "Alle Sitzungen des Kontos sind beendet (von "+currentUser(r).Username+").")
	ok(w)
}
