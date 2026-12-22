package api_test

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/api"
	"pk95proxbackup/internal/fake"
)

// Linux servers: administrators set them up, operators may only start a backup, viewers only
// look; their backups are browsed by administrators like host backups.
func TestLinuxServersAPI(t *testing.T) {
	old := fake.HostBackupDuration
	fake.HostBackupDuration = 0
	t.Cleanup(func() { fake.HostBackupDuration = old })
	admin, c := setup(t)
	if code, out := admin.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	body := map[string]any{"name": "web01", "host": "192.168.10.30", "port": 22, "server": "local", "store": "backup", "paths": []string{"/etc", "/var/www", "/home"},
		"excludes": []string{"*.log"}, "time": "01:30", "keep": 14, "enabled": true}
	if code, out := admin.do("POST", "/api/linuxservers", map[string]any{"name": "", "server": "local", "store": "backup"}, true); code != 422 || !strings.Contains(fmt.Sprint(out["fields"]), "host") {
		t.Fatalf("validation: %d %v", code, out)
	}
	code, out := admin.do("POST", "/api/linuxservers", body, true)
	if code != 200 || out["id"] != "web01" {
		t.Fatalf("create: %d %v", code, out)
	}

	for _, u := range []map[string]any{
		{"username": "leser", "password": "lesen-lesen-1", "role": "viewer"},
		{"username": "bediener", "password": "bedienen-bedienen", "role": "operator"},
	} {
		if code, out := admin.do("POST", "/api/users", u, true); code != 200 {
			t.Fatalf("create %v: %d %v", u["username"], code, out)
		}
	}
	viewer, op := second(t, admin, "leser", "lesen-lesen-1"), second(t, admin, "bediener", "bedienen-bedienen")
	for _, who := range []*client{viewer, op} {
		for _, r := range [][2]string{{"POST", "/api/linuxservers"}, {"PUT", "/api/linuxservers/web01"}, {"DELETE", "/api/linuxservers/web01"},
			{"POST", "/api/linuxservers/web01/check"}, {"POST", "/api/linuxservers/web01/install"}} {
			if code, _ := who.do(r[0], r[1], body, true); code != 403 {
				t.Errorf("%s %s by a non-admin: %d", r[0], r[1], code)
			}
		}
	}
	if code, _ := viewer.do("POST", "/api/linuxservers/web01/run", nil, true); code != 403 {
		t.Errorf("viewer starts a backup: %d", code)
	}
	if code, out := viewer.do("GET", "/api/linuxservers", nil, false); code != 200 || len(out["servers"].([]any)) != 1 || out["ssh_key"] == "" {
		t.Fatalf("viewer list: %d %v", code, out)
	}
	if strings.Contains(fmt.Sprint(out), "demo-secret") {
		t.Fatal("the token secret is shown")
	}

	// check → client missing → install, with the output
	code, out = admin.do("POST", "/api/linuxservers/web01/check", nil, true)
	if code != 200 || out["installable"] != true || out["client"] != "" {
		t.Fatalf("check: %d %v", code, out)
	}
	code, out = admin.do("POST", "/api/linuxservers/web01/install", nil, true)
	if code != 200 || out["ok"] != true || !strings.Contains(fmt.Sprint(out["output"]), "proxmox-backup-client") {
		t.Fatalf("install: %d %v", code, out)
	}
	if code, out := op.do("POST", "/api/linuxservers/web01/run", nil, true); code != 200 {
		t.Fatalf("operator run: %d %v", code, out)
	}
	if err := c.RunLinuxBackup(t.Context(), "web01"); err != nil && !strings.Contains(err.Error(), "läuft bereits") {
		t.Fatal(err)
	}
	var snaps []any
	for range 100 {
		_, out = admin.do("GET", "/api/linuxservers", nil, false)
		v := out["servers"].([]any)[0].(map[string]any)
		if snaps = v["snapshots"].([]any); len(snaps) > 0 && v["running"] == false {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if len(snaps) == 0 {
		t.Fatalf("no backup: %v", out)
	}
	tm := num(snaps[0].(map[string]any)["time"])
	q := "/api/restore/files?cluster=cluster&pbs=local&store=backup&type=host&bid=web01&time=" + tm
	code, out = admin.do("GET", q, nil, false)
	if code != 200 || !strings.Contains(fmt.Sprint(out["volume"]), ":backup/host/web01/") || !strings.Contains(fmt.Sprint(out["entries"]), "var-www.pxar.didx") {
		t.Fatalf("files: %d %v", code, out)
	}
	if code, _ := op.do("GET", q, nil, false); code != 403 {
		t.Fatalf("operator reads the backup of a Linux server: %d", code)
	}

	// preset for a Backup Server without SSH access
	if code, out := admin.do("GET", "/api/linuxservers/preset/buero", nil, false); code != 409 || !strings.Contains(fmt.Sprint(out["error"]), "SSH") {
		t.Fatalf("preset: %d %v", code, out)
	}
	if code, out := admin.do("DELETE", "/api/linuxservers/web01", nil, true); code != 200 {
		t.Fatalf("delete: %d %v", code, out)
	}
	if code, _ := admin.do("DELETE", "/api/linuxservers/web01", nil, true); code != 404 {
		t.Fatalf("delete again: %d", code)
	}
	for _, p := range []string{"POST /api/linuxservers", "PUT /api/linuxservers/{id}", "DELETE /api/linuxservers/{id}", "POST /api/linuxservers/{id}/run"} {
		if api.ActionNameForTest(p) == "" {
			t.Errorf("no audit text for %s", p)
		}
		if api.DemoOpenForTest()[p] {
			t.Errorf("%s open in the public demo", p)
		}
	}
	if !api.DemoOpenForTest()["GET /api/linuxservers"] {
		t.Error("list locked in the public demo")
	}
}
