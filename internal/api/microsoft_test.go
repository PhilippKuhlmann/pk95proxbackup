package api_test

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/notify"
)

func msLogin(t *testing.T) (*client, *core.Core, *fake.Microsoft) {
	t.Helper()
	cl, c := setup(t)
	if code, out := cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	ms := fake.Current.Microsoft
	ms.Lock()
	ms.After = 0 // only when the test says so
	ms.Unlock()
	return cl, c, ms
}

func msWait(t *testing.T, cl *client, want string) map[string]any {
	t.Helper()
	for range 200 {
		code, out := cl.do("GET", "/api/microsoft/wait", nil, true)
		if code != 200 {
			t.Fatalf("wait: %d %v", code, out)
		}
		if out["state"] == want {
			return out
		}
		if out["state"] == "error" || out["state"] == "done" {
			t.Fatalf("want %s: %v", want, out)
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("never %s", want)
	return nil
}

func typed(ms *fake.Microsoft) { ms.Lock(); ms.Typed = true; ms.Unlock() }

var graphMail = map[string]any{"mail_enabled": true, "mail_via": "graph", "mail_from": fake.MSMailbox, "mail_to": "it@example.org"}

func TestMicrosoftByHand(t *testing.T) {
	cl, c, ms := msLogin(t)
	if code, out := cl.do("PUT", "/api/settings", map[string]any{"notify": graphMail}, true); code != 422 || out["fields"].(map[string]any)["mail_via"] == nil {
		t.Fatalf("not connected yet: %d %v", code, out)
	}
	if code, out := cl.do("PUT", "/api/microsoft", map[string]any{"sign_in": "app", "tenant": "x/y", "app": "z"}, true); code != 422 || len(out["fields"].(map[string]any)) != 2 {
		t.Fatalf("nonsense: %d %v", code, out)
	}
	good := map[string]any{"sign_in": "app", "tenant": fake.MSTenant, "app": fake.MSApp, "secret": fake.MSSecret}
	bad := map[string]any{"sign_in": "app", "tenant": fake.MSTenant, "app": fake.MSApp, "secret": "falsch"}
	if code, out := cl.do("POST", "/api/microsoft/check", bad, true); code != 502 || !strings.Contains(out["error"].(string), "Clientschlüssel stimmt nicht") {
		t.Fatalf("wrong secret: %d %v", code, out)
	}
	for _, r := range [][2]string{{"POST", "/api/microsoft/check"}, {"PUT", "/api/microsoft"}} {
		if code, out := cl.do(r[0], r[1], good, true); code != 200 {
			t.Fatalf("%v: %d %v", r, code, out)
		}
	}
	// The pages learn that there is a secret, not which.
	_, out := cl.do("GET", "/api/settings", nil, true)
	raw, _ := json.Marshal(out)
	if v := out["microsoft"].(map[string]any); v["has_secret"] != true || v["connected"] != true || strings.Contains(string(raw), fake.MSSecret) {
		t.Fatalf("view: %s", raw)
	}
	if code, out := cl.do("PUT", "/api/settings", map[string]any{"notify": graphMail}, true); code != 200 {
		t.Fatalf("settings: %d %v", code, out)
	}
	if code, out := cl.do("POST", "/api/settings/test?status=restoretest", map[string]any{"notify": graphMail}, true); code != 200 {
		t.Fatalf("test mail: %d %v", code, out)
	}
	if len(ms.Sent) != 1 || len(ms.Sent[0]["message"].(map[string]any)["attachments"].([]any)) < 2 {
		t.Fatalf("sent: %d", len(ms.Sent))
	}
	if !c.NotifySettings().MailReady() {
		t.Fatal("invitations and the monthly report need it as well")
	}
	// Without a new secret the old one stays, but only for the same app.
	delete(good, "secret")
	cl.do("PUT", "/api/microsoft", good, true)
	if c.Microsoft().Secret != fake.MSSecret {
		t.Fatal("secret lost")
	}
	good["app"] = fake.MSMade
	cl.do("PUT", "/api/microsoft", good, true)
	if m := c.Microsoft(); m.Secret != "" || m.Connected() {
		t.Fatal("the secret of another app was kept")
	}
	if code, _ := cl.do("POST", "/api/settings/test", map[string]any{"notify": graphMail}, true); code != 422 {
		t.Fatalf("not connected any more: %d", code)
	}
}

func TestMicrosoftPerson(t *testing.T) {
	cl, c, ms := msLogin(t)
	if code, _ := cl.do("POST", "/api/microsoft/signin", nil, true); code != 409 {
		t.Fatalf("without an app: %d", code)
	}
	if code, _ := cl.do("GET", "/api/microsoft/wait", nil, true); code != 409 {
		t.Fatalf("nothing goes on: %d", code)
	}
	if code, out := cl.do("PUT", "/api/microsoft", map[string]any{"sign_in": "person", "tenant": fake.MSTenant, "app": fake.MSApp}, true); code != 200 {
		t.Fatalf("app: %d %v", code, out)
	}
	code, out := cl.do("POST", "/api/microsoft/signin", nil, true)
	if raw, _ := json.Marshal(out); code != 200 || out["code"] != "ABCD-EFGH" || strings.Contains(string(raw), "device_code") {
		t.Fatalf("code: %d %s", code, raw)
	}
	msWait(t, cl, "waiting")
	typed(ms)
	if out := msWait(t, cl, "done"); out["account"] != fake.MSPerson {
		t.Fatalf("who: %v", out)
	}
	mail := map[string]any{"mail_enabled": true, "mail_via": "graph", "mail_to": "it@example.org"} // the account is the sender
	if code, out := cl.do("PUT", "/api/settings", map[string]any{"notify": mail}, true); code != 200 {
		t.Fatalf("settings: %d %v", code, out)
	}
	for range 2 {
		c.Graph.Forget()
		if err := notify.Send(t.Context(), c.NotifySettings(), notify.Message{Severity: "critical", Title: "x"}); err != nil {
			t.Fatal(err)
		}
	}
	if got := c.Microsoft().Token; got != ms.Long || !strings.HasSuffix(got, "++") {
		t.Fatalf("the new long token was not kept: %q, Microsoft wants %q", got, ms.Long)
	}
	if code, _ := cl.do("DELETE", "/api/microsoft/signin", nil, true); code != 200 {
		t.Fatal(code)
	}
	if m := c.Microsoft(); m.Token != "" || m.Connected() {
		t.Fatal("still signed in")
	}
}

func TestMicrosoftSetup(t *testing.T) {
	cl, c, ms := msLogin(t)
	if code, out := cl.do("POST", "/api/microsoft/setup", map[string]any{"limited": true}, true); code != 200 {
		t.Fatalf("begin: %d %v", code, out)
	}
	typed(ms)
	msWait(t, cl, "done")
	m := c.Microsoft()
	if !m.Connected() || m.App != fake.MSMade || !m.Limited || m.Object == "" || m.Expires == "" || len(ms.Rights) != 0 {
		t.Fatalf("made: %+v, rights %v", m.View(), ms.Rights)
	}
	// 30 days before the secret ends the overview says so.
	_ = c.St.SetSetting("notify", map[string]any{"mail_enabled": true, "mail_via": "graph", "mail_from": fake.MSMailbox, "mail_to": "it@example.org"})
	end, _ := time.ParseInLocation(time.DateOnly, m.Expires, time.Local)
	for days, want := range map[int][2]bool{-60: {false, false}, -10: {false, true}, 2: {true, true}} {
		if _, over, soon := c.MicrosoftExpiry(end.AddDate(0, 0, days)); over != want[0] || soon != want[1] {
			t.Errorf("%d days: over %v soon %v", days, over, soon)
		}
	}
	// An administrator who may not do it: a plain message, the old access stays.
	ms.Lock()
	ms.Admin = false
	ms.Unlock()
	cl.do("POST", "/api/microsoft/setup", map[string]any{}, true)
	if out := msWait(t, cl, "error"); !strings.Contains(out["error"].(string), "globaler Administrator") || c.Microsoft().Secret != m.Secret {
		t.Fatalf("refused: %v", out)
	}
}

func TestMicrosoftIsForAdministrators(t *testing.T) {
	cl, _, _ := msLogin(t)
	if code, out := cl.do("POST", "/api/users", map[string]any{"username": "bediener", "password": "0123456789", "role": "operator"}, true); code != 200 {
		t.Fatalf("user: %d %v", code, out)
	}
	cl.do("POST", "/api/logout", nil, false)
	if code, _ := cl.do("POST", "/api/login", map[string]string{"username": "bediener", "password": "0123456789"}, false); code != 200 {
		t.Fatal(code)
	}
	for _, r := range [][2]string{{"PUT", "/api/microsoft"}, {"POST", "/api/microsoft/check"}, {"POST", "/api/microsoft/signin"}, {"DELETE", "/api/microsoft/signin"}, {"POST", "/api/microsoft/setup"}, {"GET", "/api/microsoft/wait"}} {
		if code, _ := cl.do(r[0], r[1], map[string]any{}, true); code != 403 {
			t.Errorf("%v: %d", r, code)
		}
	}
}
