package api

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"net/http"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"pk95proxbackup/internal/store"
)

// API tokens let monitoring systems (Checkmk, Zabbix, Uptime Kuma, PK95 Monitoring) read the
// state of the appliance. A token reads GET /api/status and nothing else: it is no way into the
// rest of the API. Only its SHA-256 is stored; the token itself is shown once when it is made.

const (
	kindAPIToken = "apitoken"
	// tokenPrefix marks the tokens of this appliance (secret scanners can look for it).
	tokenPrefix = "pk95pb_"
	// maxAPITokens keeps the list small.
	maxAPITokens = 50
	// tokenUseEvery: how often the last use is written back (a monitor asks every minute).
	tokenUseEvery = 5 * time.Minute
)

type apiToken struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Hash      string `json:"hash"` // hex SHA-256 of the secret part
	Created   int64  `json:"created"`
	CreatedBy string `json:"created_by"`
	Expires   int64  `json:"expires,omitempty"` // 0: does not expire
	LastUsed  int64  `json:"last_used,omitempty"`
	LastIP    string `json:"last_ip,omitempty"`
}

// apiTokenView is a token as the list shows it (without its hash).
type apiTokenView struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Created   int64  `json:"created"`
	CreatedBy string `json:"created_by"`
	Expires   int64  `json:"expires,omitempty"`
	Expired   bool   `json:"expired,omitempty"`
	LastUsed  int64  `json:"last_used,omitempty"`
	LastIP    string `json:"last_ip,omitempty"`
}

func tokenHash(secret string) string {
	h := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(h[:])
}

func (s *Server) apiTokens() ([]apiToken, error) {
	list, err := store.List[apiToken](s.C.St, kindAPIToken)
	sort.SliceStable(list, func(i, j int) bool { return list[i].Created > list[j].Created })
	return list, err
}

func (s *Server) listAPITokens(w http.ResponseWriter, r *http.Request) {
	list, err := s.apiTokens()
	if err != nil {
		fail(w, err)
		return
	}
	now := time.Now().Unix()
	out := make([]apiTokenView, 0, len(list))
	for _, t := range list {
		out = append(out, apiTokenView{ID: t.ID, Name: t.Name, Created: t.Created, CreatedBy: t.CreatedBy, Expires: t.Expires,
			Expired: t.Expires > 0 && t.Expires <= now, LastUsed: t.LastUsed, LastIP: t.LastIP})
	}
	writeJSON(w, http.StatusOK, map[string]any{"tokens": out})
}

// createAPIToken makes a token and returns it once; the appliance keeps only its hash.
func (s *Server) createAPIToken(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name string `json:"name"`
		Days int    `json:"days"` // 0: does not expire
	}
	if !decode(w, r, &in) {
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	errs := map[string]string{}
	if in.Name == "" {
		errs["name"] = "Einen Namen angeben, z. B. „Checkmk“."
	} else if utf8.RuneCountInString(in.Name) > 60 || strings.ContainsAny(in.Name, "\r\n\t") {
		errs["name"] = "Höchstens 60 Zeichen in einer Zeile."
	}
	if in.Days < 0 || in.Days > 3650 {
		errs["days"] = "Zwischen 0 (läuft nicht ab) und 3650 Tagen."
	}
	if fieldErrs(w, errs) {
		return
	}
	list, err := s.apiTokens()
	if err != nil {
		fail(w, err)
		return
	}
	if len(list) >= maxAPITokens {
		writeErr(w, http.StatusConflict, "Es gibt schon 50 Tokens – zuerst nicht mehr gebrauchte widerrufen.")
		return
	}
	idb, secb := make([]byte, 6), make([]byte, 32)
	if _, err := rand.Read(idb); err != nil {
		fail(w, err)
		return
	}
	if _, err := rand.Read(secb); err != nil {
		fail(w, err)
		return
	}
	id, secret := hex.EncodeToString(idb), base64.RawURLEncoding.EncodeToString(secb)
	t := apiToken{ID: id, Name: in.Name, Hash: tokenHash(secret), Created: time.Now().Unix(), CreatedBy: currentUser(r).Username}
	if in.Days > 0 {
		t.Expires = time.Now().AddDate(0, 0, in.Days).Unix()
	}
	if err := s.C.St.Put(kindAPIToken, id, t); err != nil {
		fail(w, err)
		return
	}
	until := "läuft nicht ab"
	if t.Expires > 0 {
		until = "gültig bis " + time.Unix(t.Expires, 0).Format("02.01.2006")
	}
	s.C.Event("warning", "Appliance", "API-Token „"+t.Name+"“ angelegt", "Liest den Zustand der Appliance (/api/status), "+until+" (von "+t.CreatedBy+").")
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "name": t.Name, "token": tokenPrefix + id + "_" + secret, "expires": t.Expires})
}

func (s *Server) deleteAPIToken(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var t apiToken
	if err := s.C.St.Get(kindAPIToken, id, &t); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "Diesen Token gibt es nicht.")
			return
		}
		fail(w, err)
		return
	}
	if err := s.C.St.Delete(kindAPIToken, id); err != nil {
		fail(w, err)
		return
	}
	s.C.Event("info", "Appliance", "API-Token „"+t.Name+"“ widerrufen", "von "+currentUser(r).Username)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// bearerToken returns the token of an "Authorization: Bearer" header ("" without one).
func bearerToken(r *http.Request) string {
	h := r.Header.Get("Authorization")
	if len(h) > 7 && strings.EqualFold(h[:7], "Bearer ") {
		return strings.TrimSpace(h[7:])
	}
	return ""
}

var (
	// errBadToken is all a caller with a wrong, revoked or expired token learns.
	errBadToken     = errors.New("API-Token ungültig, abgelaufen oder widerrufen.")
	errTokenLockout = errors.New("Zu viele Fehlversuche. Bitte 15 Minuten warten.")
)

// checkAPIToken verifies a token. Wrong tokens count as failed logins of the caller's address,
// so guessing is as slow as at the login.
func (s *Server) checkAPIToken(r *http.Request, raw string) (apiToken, error) {
	ip := s.clientIP(r)
	done, allowed := s.attempt(ip)
	if !allowed {
		return apiToken{}, errTokenLockout
	}
	t, good := s.lookupAPIToken(raw, time.Now())
	done(good)
	if !good {
		return apiToken{}, errBadToken
	}
	if now := time.Now().Unix(); now-t.LastUsed >= int64(tokenUseEvery/time.Second) || t.LastIP != ip {
		t.LastUsed, t.LastIP = now, ip
		_ = s.C.St.Put(kindAPIToken, t.ID, t)
	}
	return t, nil
}

func (s *Server) lookupAPIToken(raw string, now time.Time) (apiToken, bool) {
	rest, ok := strings.CutPrefix(raw, tokenPrefix)
	if !ok {
		return apiToken{}, false
	}
	id, secret, ok := strings.Cut(rest, "_")
	if !ok || len(id) != 12 || secret == "" {
		return apiToken{}, false
	}
	if _, err := hex.DecodeString(id); err != nil {
		return apiToken{}, false
	}
	var t apiToken
	if err := s.C.St.Get(kindAPIToken, id, &t); err != nil {
		return apiToken{}, false
	}
	if subtle.ConstantTimeCompare([]byte(tokenHash(secret)), []byte(t.Hash)) != 1 {
		return apiToken{}, false
	}
	if t.Expires > 0 && t.Expires <= now.Unix() {
		return apiToken{}, false
	}
	return t, true
}
