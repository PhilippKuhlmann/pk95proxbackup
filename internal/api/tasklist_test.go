package api_test

import (
	"strings"
	"testing"

	"pk95proxbackup/internal/api"
	"pk95proxbackup/web"
)

// The task page: all servers, older runs than the overview has, filters, and the changes for
// administrators only.
func TestTaskList(t *testing.T) {
	admin, _ := setup(t)
	if code, out := admin.do("POST", "/api/setup", map[string]string{"code": "abcd-efgh", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	get := func(q string) map[string]any {
		t.Helper()
		code, out := admin.do("GET", "/api/tasks?"+q, nil, false)
		if code != 200 {
			t.Fatalf("%s: %d %v", q, code, out)
		}
		return out
	}
	week := get("days=7")
	if n := len(week["sources"].([]any)); n < 3 {
		t.Fatalf("sources: %v", week["sources"])
	}
	if len(week["errors"].([]any)) != 0 {
		t.Fatalf("errors: %v", week["errors"])
	}
	// the simulated cluster list ends after a few tasks, the nodes know the older nights
	if a, b := get("days=1&kind=backup")["total"].(float64), get("days=30&kind=backup")["total"].(float64); a == 0 || b < a+10 {
		t.Fatalf("backups of a day %v, of a month %v", a, b)
	}
	for _, l := range get("state=error&days=30")["lines"].([]any) {
		for _, x := range l.(map[string]any)["tasks"].([]any) {
			if x.(map[string]any)["result"] != "error" {
				t.Fatalf("not an error: %v", x)
			}
		}
	}
	for _, q := range []string{"kind=quatsch", "state=quatsch"} {
		if code, _ := admin.do("GET", "/api/tasks?"+q, nil, false); code != 422 {
			t.Fatalf("%s: %d", q, code)
		}
	}

	// a change shows up, signing in does not
	if code, out := admin.do("PUT", "/api/zeitplan/arbeitszeit", map[string]any{"enabled": true, "weekdays": []int{1}, "from": "08:00", "to": "17:00"}, true); code != 200 {
		t.Fatalf("change: %d %v", code, out)
	}
	admin.do("POST", "/api/login", map[string]string{"username": "admin", "password": "0123456789"}, false)
	changes := get("kind=changes")
	entries := changes["entries"].([]any)
	if changes["total"] != float64(len(entries)) || entries[0].(map[string]any)["action"] != "Arbeitszeit geändert" {
		t.Fatalf("changes: %v", entries)
	}
	for _, e := range entries {
		if strings.HasPrefix(e.(map[string]any)["action"].(string), "Anmeldung") {
			t.Fatalf("a sign-in is no change: %v", e)
		}
	}

	viewer := account(t, admin, "leser", "viewer")
	if code, out := viewer.do("GET", "/api/tasks?days=7", nil, false); code != 200 || out["changes"] != nil {
		t.Fatalf("viewer: %d %v", code, out["changes"])
	}
	if code, _ := viewer.do("GET", "/api/tasks?kind=changes", nil, false); code != 403 {
		t.Fatalf("a viewer reads the changes: %d", code)
	}
}

// Every change has a name in the audit log: nobody should read "PUT /api/…" there.
func TestChangesHaveNames(t *testing.T) {
	_, c := setup(t)
	for _, p := range api.New(c, web.FS, false).PatternsForTest() {
		// signing in and the first set-up happen before there is an account to log
		if strings.Contains(p, "/api/login") || strings.Contains(p, "/api/invite/") || strings.Contains(p, "/api/setup") {
			continue
		}
		if !strings.HasPrefix(p, "GET ") && strings.Contains(p, " /api/") && api.ActionNameForTest(p) == "" {
			t.Errorf("no name for %s", p)
		}
	}
}

// The limits for unusual backups: everyone reads them, administrators change them, for all
// guests or one.
func TestAnomalyRulesAPI(t *testing.T) {
	admin, _ := setup(t)
	if code, out := admin.do("POST", "/api/setup", map[string]string{"code": "abcd-efgh", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	viewer := account(t, admin, "leser", "viewer")
	if code, out := viewer.do("GET", "/api/anomalies/rules", nil, false); code != 200 || out["rules"] == nil || out["shipped"] == nil {
		t.Fatalf("read: %d %v", code, out)
	}
	if code, _ := viewer.do("PUT", "/api/anomalies/rules", map[string]any{"factor": 3, "min_up_gib": 1, "shrink_pct": 50}, true); code != 403 {
		t.Fatalf("a viewer changed the limits: %d", code)
	}
	if code, out := admin.do("PUT", "/api/anomalies/rules", map[string]any{"factor": 1, "min_up_gib": 1, "shrink_pct": 50}, true); code != 422 || out["fields"].(map[string]any)["factor"] == nil {
		t.Fatalf("bad factor: %d %v", code, out)
	}
	if code, out := admin.do("PUT", "/api/anomalies/rules", map[string]any{"factor": 3, "min_up_gib": 0.5, "shrink_pct": -1}, true); code != 200 {
		t.Fatalf("common: %d %v", code, out)
	}
	if code, out := admin.do("PUT", "/api/anomalies/rules/vm/102", map[string]any{"factor": 500}, true); code != 422 || out["fields"].(map[string]any)["factor"] == nil {
		t.Fatalf("bad guest factor must name the field of the form: %d %v", code, out)
	}
	if code, out := admin.do("PUT", "/api/anomalies/rules/vm/102", map[string]any{"off": true}, true); code != 200 {
		t.Fatalf("guest: %d %v", code, out)
	}
	if code, _ := admin.do("PUT", "/api/anomalies/rules/xx/102", map[string]any{"off": true}, true); code != 422 {
		t.Fatalf("unknown guest type: %d", code)
	}
	_, out := admin.do("GET", "/api/anomalies/rules", nil, false)
	rules := out["rules"].(map[string]any)
	if rules["default"].(map[string]any)["factor"] != 3.0 || rules["guests"].(map[string]any)["vm/102"].(map[string]any)["off"] != true {
		t.Fatalf("stored: %v", rules)
	}
	changes := 0
	_, ch := admin.do("GET", "/api/tasks?kind=changes", nil, false)
	for _, e := range ch["entries"].([]any) {
		if strings.Contains(e.(map[string]any)["action"].(string), "auffällige Sicherungen") {
			changes++
		}
	}
	if changes != 2 {
		t.Fatalf("changes in the log: %d", changes)
	}
}
