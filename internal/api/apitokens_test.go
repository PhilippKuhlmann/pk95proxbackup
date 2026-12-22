package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

// raw does a GET with an optional bearer token and returns status, content type and body.
func raw(t *testing.T, base, path, token string) (int, string, string) {
	t.Helper()
	req, _ := http.NewRequest("GET", base+path, nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, resp.Header.Get("Content-Type"), string(b)
}

func newToken(t *testing.T, admin *client, name string, days int) (id, token string) {
	t.Helper()
	code, out := admin.do("POST", "/api/apitokens", map[string]any{"name": name, "days": days}, true)
	if code != 200 {
		t.Fatalf("create token: %d %v", code, out)
	}
	id, _ = out["id"].(string)
	token, _ = out["token"].(string)
	if id == "" || !strings.HasPrefix(token, "pk95pb_"+id+"_") {
		t.Fatalf("token %q", token)
	}
	return id, token
}

// A monitoring system reads the state with a token: the same hints as the dashboard.
func TestStatusWithAPIToken(t *testing.T) {
	admin := login(t)
	anon := &client{t: t, base: admin.base, http: &http.Client{}}
	if code, _ := anon.do("GET", "/api/status", nil, false); code != 401 {
		t.Fatalf("status without token: %d", code)
	}
	_, token := newToken(t, admin, "Checkmk", 30)
	code, out := anon.doWith("GET", "/api/status", nil, false, map[string]string{"Authorization": "Bearer " + token})
	if code != 200 {
		t.Fatalf("status: %d %v", code, out)
	}
	switch out["status"] {
	case "ok", "warning", "critical":
	default:
		t.Fatalf("status %v", out["status"])
	}
	if out["summary"] == "" || out["appliance"].(map[string]any)["version"] != "test" {
		t.Fatalf("status: %v", out)
	}
	// The hints are those of the dashboard.
	_, ov := admin.do("GET", "/api/overview", nil, false)
	var want, got []string
	for _, i := range ov["issues"].([]any) {
		want = append(want, i.(map[string]any)["text"].(string))
	}
	for _, i := range out["issues"].([]any) {
		got = append(got, i.(map[string]any)["text"].(string))
	}
	if strings.Join(want, "\n") != strings.Join(got, "\n") {
		t.Fatalf("hints differ:\n%v\n%v", want, got)
	}
	if len(out["backup_servers"].([]any)) == 0 || len(out["clusters"].([]any)) == 0 {
		t.Fatalf("servers missing: %v", out)
	}

	// Prometheus format
	code, ctype, body := raw(t, admin.base, "/api/status?format=prometheus", token)
	if code != 200 || !strings.HasPrefix(ctype, "text/plain") || !strings.Contains(body, "\npk95pb_status ") || !strings.Contains(body, `pk95pb_backup_server_up{server="`) {
		t.Fatalf("prometheus: %d %s\n%s", code, ctype, body)
	}
	if code, _, _ := raw(t, admin.base, "/api/status?format=xml", token); code != 400 {
		t.Fatalf("unknown format: %d", code)
	}

	// The token opens nothing else.
	for _, p := range []string{"/api/overview", "/api/apitokens", "/api/users", "/api/settings"} {
		if code, _ := anon.doWith("GET", p, nil, false, map[string]string{"Authorization": "Bearer " + token}); code != 401 {
			t.Fatalf("%s with token: %d", p, code)
		}
	}
	// The list shows no hash, but when the token was used.
	_, list := admin.do("GET", "/api/apitokens", nil, false)
	tk := list["tokens"].([]any)[0].(map[string]any)
	if tk["hash"] != nil || tk["last_used"] == nil || tk["name"] != "Checkmk" || tk["expires"] == nil {
		t.Fatalf("list: %v", tk)
	}
}

func TestAPITokenRejected(t *testing.T) {
	admin := login(t)
	id, token := newToken(t, admin, "Zabbix", 0)
	secret := token[len("pk95pb_"+id+"_"):]
	for _, bad := range []string{
		token[:len(token)-1] + "x",          // wrong secret
		"pk95pb_000000000000_" + secret,     // unknown id
		"pk95pb_" + id,                      // no secret
		"pk95pb_" + id + "_" + secret + "x", // longer secret
		"irgendwas",
	} {
		if code, _, body := raw(t, admin.base, "/api/status", bad); code != 401 || strings.Contains(body, "Zabbix") {
			t.Fatalf("%q: %d %s", bad, code, body)
		}
	}
	if code, _, _ := raw(t, admin.base, "/api/status", token); code != 200 {
		t.Fatalf("good token: %d", code)
	}
	// Revoked: no answer any more.
	if code, out := admin.do("DELETE", "/api/apitokens/"+id, nil, true); code != 200 {
		t.Fatalf("revoke: %d %v", code, out)
	}
	if code, _, _ := raw(t, admin.base, "/api/status", token); code != 401 {
		t.Fatalf("revoked token: %d", code)
	}
	if code, _ := admin.do("DELETE", "/api/apitokens/"+id, nil, true); code != 404 {
		t.Fatalf("revoke twice: %d", code)
	}
}

// Guessing tokens is as slow as guessing passwords.
func TestAPITokenGuessingLocksOut(t *testing.T) {
	admin := login(t)
	_, token := newToken(t, admin, "Uptime Kuma", 0)
	for range 10 {
		raw(t, admin.base, "/api/status", "pk95pb_000000000000_falsch")
	}
	if code, _, _ := raw(t, admin.base, "/api/status", token); code != 429 {
		t.Fatalf("after 10 wrong tokens: %d", code)
	}
}

func TestAPITokenAdminOnly(t *testing.T) {
	admin := login(t)
	if code, _ := admin.do("POST", "/api/users", map[string]any{"username": "leser", "password": "lesen-lesen-1", "role": "viewer"}, true); code != 200 {
		t.Fatal("create viewer")
	}
	viewer := second(t, admin, "leser", "lesen-lesen-1")
	if code, _ := viewer.do("POST", "/api/apitokens", map[string]any{"name": "x"}, true); code != 403 {
		t.Fatalf("viewer creates token: %d", code)
	}
	if code, _ := viewer.do("GET", "/api/apitokens", nil, false); code != 403 {
		t.Fatalf("viewer lists tokens: %d", code)
	}
	// A signed-in user reads the status without a token.
	if code, out := viewer.do("GET", "/api/status", nil, false); code != 200 || out["status"] == nil {
		t.Fatalf("viewer status: %d %v", code, out)
	}
	for _, in := range []map[string]any{{"name": ""}, {"name": strings.Repeat("x", 61)}, {"name": "a\nb"}, {"name": "x", "days": -1}, {"name": "x", "days": 4000}} {
		if code, _ := admin.do("POST", "/api/apitokens", in, true); code != 422 {
			t.Fatalf("%v: %d", in, code)
		}
	}
}
