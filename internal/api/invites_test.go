package api_test

import (
	"encoding/base64"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"regexp"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
)

var inviteLinkRe = regexp.MustCompile(`https://backup\.example\.org/einladung#([A-Za-z0-9_-]{43})`)

// mailText decodes the plain text part of a mail caught by the sink.
func mailText(t *testing.T, m sunkMail) string {
	t.Helper()
	_, rest, found := strings.Cut(m.data, "Content-Type: text/plain")
	if !found {
		t.Fatalf("no text part: %s", m.data)
	}
	_, rest, _ = strings.Cut(rest, "\r\n\r\n")
	rest, _, _ = strings.Cut(rest, "\r\n--")
	b, err := base64.StdEncoding.DecodeString(strings.ReplaceAll(rest, "\r\n", ""))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func (s *smtpSink) last(t *testing.T, n int) sunkMail {
	t.Helper()
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.mails) != n {
		t.Fatalf("%d mails, want %d", len(s.mails), n)
	}
	return s.mails[n-1]
}

// inviteReady signs in and sets up mail (notifications off, links off) and the public address.
func inviteReady(t *testing.T) (*client, *core.Core, *smtpSink) {
	t.Helper()
	admin, c := setup(t)
	if code, out := admin.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	sink := newSMTPSink(t)
	setMail(t, admin, sink.port)
	if code, out := admin.do("PUT", "/api/settings/access", map[string]any{"public_url": "https://backup.example.org"}, true); code != 200 {
		t.Fatalf("access: %d %v", code, out)
	}
	return admin, c, sink
}

func setMail(t *testing.T, admin *client, port int) {
	t.Helper()
	if code, out := admin.do("PUT", "/api/settings", map[string]any{"notify": map[string]any{"mail_enabled": false, "smtp_host": "127.0.0.1", "smtp_port": port,
		"smtp_security": "none", "mail_from": "backup@example.org", "mail_to": "chef@example.org"}}, true); code != 200 {
		t.Fatalf("mail settings: %d %v", code, out)
	}
}

func accountOf(t *testing.T, admin *client, name string) map[string]any {
	t.Helper()
	_, out := admin.do("GET", "/api/users", nil, false)
	for _, u := range out["users"].([]any) {
		if m := u.(map[string]any); m["username"] == name {
			return m
		}
	}
	return nil
}

func visitor(admin *client) *client {
	jar, _ := cookiejar.New(nil)
	return &client{t: admin.t, base: admin.base, http: &http.Client{Jar: jar}}
}

func TestInvite(t *testing.T) {
	admin, _, sink := inviteReady(t)
	code, out := admin.do("POST", "/api/users", map[string]any{"username": "neu", "role": "operator", "totp_required": true, "invite": true, "email": " neu@example.org "}, true)
	if code != 200 {
		t.Fatalf("invite: %d %v", code, out)
	}
	mail := sink.last(t, 1)
	if strings.Join(mail.to, " ") != "neu@example.org" {
		t.Fatalf("recipients %v", mail.to)
	}
	text := mailText(t, mail)
	link := inviteLinkRe.FindStringSubmatch(text)
	if link == nil || !strings.Contains(text, "Zwei-Faktor") || !strings.Contains(text, "Bediener") {
		t.Fatalf("mail text:\n%s", text)
	}
	token := link[1]
	inv, _ := accountOf(t, admin, "neu")["invite"].(map[string]any)
	if inv["email"] != "neu@example.org" || inv["expired"] != false {
		t.Fatalf("account list: %v", inv)
	}
	if _, out := admin.do("GET", "/api/users", nil, false); strings.Contains(fmt.Sprint(out), token) {
		t.Fatal("token readable in the account list")
	}

	// nobody signs in without a password
	c := visitor(admin)
	if code, _ := c.do("POST", "/api/login", map[string]string{"username": "neu", "password": ""}, false); code != 401 {
		t.Fatalf("sign-in without password: %d", code)
	}
	if code, out := c.do("POST", "/api/invite/check", map[string]string{"token": token}, false); code != 200 || out["user"] != "neu" || out["totp_required"] != true {
		t.Fatalf("check: %d %v", code, out)
	}
	for _, pw := range []string{"kurz", strings.Repeat("x", 73)} {
		if code, _ := c.do("POST", "/api/invite/accept", map[string]string{"token": token, "password": pw}, false); code != 422 {
			t.Fatalf("password of %d characters: %d", len(pw), code)
		}
	}
	if code, out := c.do("POST", "/api/invite/accept", map[string]string{"token": token, "password": "mein-passwort-1"}, false); code != 200 || out["user"] != "neu" || out["totp_required"] != true {
		t.Fatalf("accept: %d %v", code, out)
	}
	// signed in, but two-factor sign-in comes first
	if code, out := c.do("GET", "/api/overview", nil, false); code != 403 || out["totp_required"] != true {
		t.Fatalf("overview before two-factor: %d %v", code, out)
	}
	second(t, admin, "neu", "mein-passwort-1")
	if accountOf(t, admin, "neu")["invite"] != nil {
		t.Fatal("invitation still open")
	}

	// the link works once, and an account with a password gets no new one
	if code, _ := c.do("POST", "/api/invite/accept", map[string]string{"token": token, "password": "fremdes-passwort"}, false); code != 410 {
		t.Fatalf("link used twice: %d", code)
	}
	if code, _ := c.do("POST", "/api/invite/check", map[string]string{"token": token}, false); code != 410 {
		t.Fatalf("check of a used link: %d", code)
	}
	if code, _ := admin.do("POST", "/api/users/"+num(accountOf(t, admin, "neu")["id"])+"/invite", map[string]string{"email": "neu@example.org"}, true); code != 409 {
		t.Fatalf("invitation for an account with a password: %d", code)
	}
}

func TestInviteAgain(t *testing.T) {
	admin, app, sink := inviteReady(t)
	if code, out := admin.do("POST", "/api/users", map[string]any{"username": "neu", "role": "admin", "invite": true, "email": "falsch@example.org"}, true); code != 200 {
		t.Fatalf("invite: %d %v", code, out)
	}
	first := inviteLinkRe.FindStringSubmatch(mailText(t, sink.last(t, 1)))[1]
	path := "/api/users/" + num(accountOf(t, admin, "neu")["id"])

	// an invited administrator cannot sign in yet: the only other one stays
	if code, _ := admin.do("PUT", "/api/users/"+num(accountOf(t, admin, "admin")["id"]), map[string]any{"role": "viewer"}, true); code != 409 {
		t.Fatalf("last administrator with a password demoted: %d", code)
	}

	// a mail that does not go out leaves the earlier link alone
	setMail(t, admin, 1)
	if code, _ := admin.do("POST", path+"/invite", map[string]string{"email": "neu@example.org"}, true); code != 502 {
		t.Fatalf("mail server gone: %d", code)
	}
	c := visitor(admin)
	if code, _ := c.do("POST", "/api/invite/check", map[string]string{"token": first}, false); code != 200 {
		t.Fatalf("earlier link after a failed mail: %d", code)
	}
	setMail(t, admin, sink.port)
	if code, out := admin.do("POST", path+"/invite", map[string]string{"email": "neu@example.org"}, true); code != 200 {
		t.Fatalf("again: %d %v", code, out)
	}
	again := inviteLinkRe.FindStringSubmatch(mailText(t, sink.last(t, 2)))[1]
	if code, _ := c.do("POST", "/api/invite/check", map[string]string{"token": first}, false); code != 410 {
		t.Fatalf("replaced link: %d", code)
	}

	// expired
	id := int64(accountOf(t, admin, "neu")["id"].(float64))
	if err := app.St.SetInvite(id, again, "neu@example.org", -time.Minute); err != nil {
		t.Fatal(err)
	}
	if code, _ := c.do("POST", "/api/invite/accept", map[string]string{"token": again, "password": "mein-passwort-1"}, false); code != 410 {
		t.Fatalf("expired link: %d", code)
	}
	if inv := accountOf(t, admin, "neu")["invite"].(map[string]any); inv["expired"] != true {
		t.Fatalf("account list: %v", inv)
	}

	// a password set by the administrator ends the invitation
	if err := app.St.SetInvite(id, again, "neu@example.org", time.Hour); err != nil {
		t.Fatal(err)
	}
	if code, _ := admin.do("POST", path+"/password", map[string]string{"password": "vom-admin-gesetzt"}, true); code != 200 {
		t.Fatal("set password")
	}
	if code, _ := c.do("POST", "/api/invite/accept", map[string]string{"token": again, "password": "mein-passwort-1"}, false); code != 410 {
		t.Fatalf("link after a password was set: %d", code)
	}
	if err := app.St.SetInvite(id, again, "neu@example.org", time.Hour); err == nil {
		t.Fatal("invitation stored for an account with a password")
	}
}

func TestInviteNotPossible(t *testing.T) {
	admin := login(t)
	body := map[string]any{"username": "neu", "role": "viewer", "invite": true, "email": "neu@example.org"}
	if code, out := admin.do("POST", "/api/users", body, true); code != 422 || !strings.Contains(fmt.Sprint(out["fields"]), "Mailversand") {
		t.Fatalf("without mail server: %d %v", code, out)
	}
	setMail(t, admin, 1) // nobody listens there
	for _, bad := range []string{"", "neu", "a@b.de, c@d.de", "a@b.de\r\nBcc: x@y.de"} {
		if code, _ := admin.do("POST", "/api/users", map[string]any{"username": "neu", "role": "viewer", "invite": true, "email": bad}, true); code != 422 {
			t.Errorf("address %q: %d", bad, code)
		}
	}
	if code, _ := admin.do("POST", "/api/users", body, true); code != 502 {
		t.Fatalf("mail server gone: %d", code)
	}
	if accountOf(t, admin, "neu") != nil {
		t.Fatal("account left behind although the mail did not go out")
	}
	// administrators only
	if code, _ := admin.do("POST", "/api/users", map[string]any{"username": "bediener", "password": "bedienen-bedienen", "role": "operator"}, true); code != 200 {
		t.Fatal("create operator")
	}
	op := second(t, admin, "bediener", "bedienen-bedienen")
	for _, p := range []string{"/api/users", "/api/users/1/invite"} {
		if code, _ := op.do("POST", p, body, true); code != 403 {
			t.Errorf("operator POST %s: %d", p, code)
		}
	}
}
