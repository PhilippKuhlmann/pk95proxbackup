package api_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"regexp"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/totp"
)

// The public POST routes (no session to check) refuse a cross-site form: without X-PK95 and
// without a JSON body.
func TestPublicPostNeedsOwnPage(t *testing.T) {
	cl, _ := setup(t)
	form := func(path, body string) int {
		req, _ := http.NewRequest("POST", cl.base+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "text/plain")
		resp, err := cl.http.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	for _, p := range []string{"/api/setup", "/api/login", "/api/logout", "/api/invite/accept", "/api/login/totp", "/api/setup/restore"} {
		if code := form(p, `{"code":"ABCD-EFGH","username":"admin","password":"0123456789"}`); code != 403 {
			t.Errorf("%s as text/plain form: %d", p, code)
		}
	}
	// The page sends JSON (and X-PK95): that works.
	if code, out := cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
}

// The SPA and the documents keep scripts and forms to themselves.
func TestContentSecurityPolicy(t *testing.T) {
	cl := login(t)
	resp, err := cl.http.Get(cl.base + "/")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if csp := resp.Header.Get("Content-Security-Policy"); !strings.Contains(csp, "form-action 'self'") || !strings.Contains(csp, "base-uri 'none'") {
		t.Fatalf("SPA CSP: %q", csp)
	}
	resp, err = cl.http.Get(cl.base + "/api/handbook/document")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	csp := resp.Header.Get("Content-Security-Policy")
	if resp.StatusCode != 200 || strings.Contains(csp, "unsafe-inline'; base") || strings.Contains(csp, "script-src 'unsafe-inline'") {
		t.Fatalf("document CSP: %d %q", resp.StatusCode, csp)
	}
	if strings.Contains(string(body), "onclick=") {
		t.Fatal("inline event handler left in the document")
	}
	// The one script of the document is the one the hash allows.
	m := regexp.MustCompile(`<script>([^<]*)</script>`).FindAllStringSubmatch(string(body), -1)
	if len(m) != 1 {
		t.Fatalf("scripts: %d", len(m))
	}
	h := sha256.Sum256([]byte(m[0][1]))
	if !strings.Contains(csp, "'sha256-"+base64.StdEncoding.EncodeToString(h[:])+"'") {
		t.Fatalf("script hash not in CSP %q", csp)
	}
}

// Backup IDs go into a PVE volume name: only numbers for guests, host names for hosts.
func TestBackupIDValidated(t *testing.T) {
	cl := login(t)
	for _, bid := range []string{"100/../../x", "-1", "abc", "1e3"} {
		q := "/api/restore/files?cluster=cluster&pbs=local&store=backup&type=vm&time=1794168000&bid=" + url.QueryEscape(bid)
		if code, _ := cl.do("GET", q, nil, false); code != 400 {
			t.Errorf("bid %q: %d", bid, code)
		}
	}
	if code, _ := cl.do("GET", "/api/restore/files?cluster=cluster&pbs=local&store=backup&type=host&time=1794168000&bid="+url.QueryEscape("pve1:x"), nil, true); code != 400 {
		t.Errorf("host bid with colon: %d", code)
	}
	body := map[string]any{"cluster": "cluster", "node": "pve1", "pbs": "local", "store": "backup", "type": "vm", "bid": "abc", "time": 1794168000, "storage": "local-lvm", "vmid": 900}
	if code, _ := cl.do("POST", "/api/restore", body, true); code != 400 {
		t.Errorf("restore with bid abc: %d", code)
	}
	body["bid"], body["type"] = "100", "lxc"
	if code, _ := cl.do("POST", "/api/restore", body, true); code != 400 {
		t.Errorf("restore with type lxc: %d", code)
	}
}

// A password reset ends sign-ins that only wait for the TOTP code.
func TestPasswordResetDropsTOTPTickets(t *testing.T) {
	admin := login(t)
	if code, out := admin.do("POST", "/api/users", map[string]any{"username": "zweit", "password": "zweit-zweit-1", "role": "operator"}, true); code != 200 {
		t.Fatalf("create: %d %v", code, out)
	}
	u := second(t, admin, "zweit", "zweit-zweit-1")
	_, out := u.do("POST", "/api/account/totp/setup", nil, true)
	secret := strings.ReplaceAll(out["secret"].(string), " ", "")
	now := totp.Step(time.Now())
	c0, _ := totp.CodeAt(secret, now)
	if st, out := u.do("POST", "/api/account/totp/enable", map[string]string{"code": c0, "password": "zweit-zweit-1"}, true); st != 200 {
		t.Fatalf("enable: %d %v", st, out)
	}
	attacker := visitor(admin)
	_, out = attacker.do("POST", "/api/login", map[string]string{"username": "zweit", "password": "zweit-zweit-1"}, false)
	ticket, _ := out["ticket"].(string)
	if ticket == "" {
		t.Fatalf("no ticket: %v", out)
	}
	id := num(accountOf(t, admin, "zweit")["id"])
	if code, out := admin.do("POST", "/api/users/"+id+"/password", map[string]string{"password": "neues-passwort-1"}, true); code != 200 {
		t.Fatalf("reset: %d %v", code, out)
	}
	c1, _ := totp.CodeAt(secret, now+1)
	if st, out := attacker.do("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": c1}, false); st != 401 {
		t.Fatalf("ticket survived the password reset: %d %v", st, out)
	}
}

// Accepting an invitation ends the session the browser held before.
func TestAcceptInviteEndsOldSession(t *testing.T) {
	admin, _, sink := inviteReady(t)
	if code, out := admin.do("POST", "/api/users", map[string]any{"username": "alt", "password": "alt-alt-alt-1", "role": "viewer"}, true); code != 200 {
		t.Fatalf("create: %d %v", code, out)
	}
	if code, out := admin.do("POST", "/api/users", map[string]any{"username": "neu", "role": "viewer", "invite": true, "email": "neu@example.org"}, true); code != 200 {
		t.Fatalf("invite: %d %v", code, out)
	}
	token := inviteLinkRe.FindStringSubmatch(mailText(t, sink.last(t, 1)))[1]
	b := second(t, admin, "alt", "alt-alt-alt-1")
	base, _ := url.Parse(b.base)
	old := b.http.Jar.Cookies(base)
	if code, out := b.do("POST", "/api/invite/accept", map[string]string{"token": token, "password": "mein-passwort-1"}, false); code != 200 {
		t.Fatalf("accept: %d %v", code, out)
	}
	jar, _ := cookiejar.New(nil)
	jar.SetCookies(base, old)
	again := &client{t: t, base: b.base, http: &http.Client{Jar: jar}}
	if code, _ := again.do("GET", "/api/overview", nil, false); code != 401 {
		t.Fatalf("old session still valid: %d", code)
	}
}

// The setup code is checked before the upload is read; a file before the code is refused.
func TestSetupRestoreCodeFirst(t *testing.T) {
	cl, _ := setup(t)
	var b bytes.Buffer
	mw := multipart.NewWriter(&b)
	fw, _ := mw.CreateFormFile("file", "x.pk95cfg")
	_, _ = fw.Write(bytes.Repeat([]byte("x"), 1<<20))
	_ = mw.WriteField("code", "ABCD-EFGH")
	_ = mw.WriteField("password", "abcdefghijkl")
	_ = mw.Close()
	req, _ := http.NewRequest("POST", cl.base+"/api/setup/restore", &b)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("X-PK95", "1")
	resp, err := cl.http.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	out, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 422 || !strings.Contains(string(out), `"code"`) {
		t.Fatalf("file before code: %d %s", resp.StatusCode, out)
	}
}

// A stored secret goes only to the server it was entered for.
func TestStoredSecretNotSentElsewhere(t *testing.T) {
	cl, c := setup(t)
	cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false)
	pve, err := c.Cluster("cluster")
	if err != nil {
		t.Fatal(err)
	}
	pve.Secret, pve.Host = "", "198.51.100.10"
	if code, out := cl.do("PUT", "/api/pve/cluster", pve, true); code != 422 || out["fields"].(map[string]any)["secret"] == nil {
		t.Fatalf("PVE secret to a new host: %d %v", code, out)
	}
	srv, err := c.Server("buero")
	if err != nil {
		t.Fatal(err)
	}
	srv.Secret, srv.Host = "", "198.51.100.11"
	if code, out := cl.do("PUT", "/api/pbs/buero", srv, true); code != 422 || out["fields"].(map[string]any)["secret"] == nil {
		t.Fatalf("PBS secret to a new host: %d %v", code, out)
	}
	mail := map[string]any{"mail_enabled": true, "smtp_host": "mail.example.org", "smtp_port": 587, "smtp_security": "starttls",
		"smtp_user": "backup", "smtp_password": "geheim", "mail_from": "backup@example.org", "mail_to": "chef@example.org"}
	if code, out := cl.do("PUT", "/api/settings", map[string]any{"notify": mail}, true); code != 200 {
		t.Fatalf("mail: %d %v", code, out)
	}
	mail["smtp_password"] = ""
	if code, out := cl.do("PUT", "/api/settings", map[string]any{"notify": mail}, true); code != 200 {
		t.Fatalf("same server, password kept: %d %v", code, out)
	}
	if c.NotifySettings().SMTPPass != "geheim" {
		t.Fatal("password lost on the same server")
	}
	mail["smtp_host"] = "mail.example.net"
	if code, out := cl.do("PUT", "/api/settings", map[string]any{"notify": mail}, true); code != 422 || out["fields"].(map[string]any)["smtp_password"] == nil {
		t.Fatalf("SMTP password to a new server: %d %v", code, out)
	}
	// Addresses are checked like under "Was wohin".
	mail["smtp_host"], mail["mail_to"] = "mail.example.org", "chef@example.org, kein-name"
	if code, out := cl.do("PUT", "/api/settings", map[string]any{"notify": mail}, true); code != 422 || out["fields"].(map[string]any)["mail_to"] == nil {
		t.Fatalf("bad recipient: %d %v", code, out)
	}
	mail["mail_to"], mail["mail_from"] = "chef@example.org", "a@"
	if code, out := cl.do("PUT", "/api/settings", map[string]any{"notify": mail}, true); code != 422 || out["fields"].(map[string]any)["mail_from"] == nil {
		t.Fatalf("bad sender: %d %v", code, out)
	}
}

// Viewers do not get the mail recipients.
func TestPVEMailRecipientsForAdmins(t *testing.T) {
	admin := login(t)
	if code, out := admin.do("PUT", "/api/settings", map[string]any{"notify": map[string]any{"mail_enabled": true, "smtp_host": "mail.example.org", "smtp_port": 25,
		"smtp_security": "none", "mail_from": "backup@example.org", "mail_to": "chef@example.org"}}, true); code != 200 {
		t.Fatalf("mail: %d %v", code, out)
	}
	if code, out := admin.do("POST", "/api/users", map[string]any{"username": "leser", "password": "lesen-lesen-1", "role": "viewer"}, true); code != 200 {
		t.Fatalf("create: %d %v", code, out)
	}
	viewer := second(t, admin, "leser", "lesen-lesen-1")
	if _, out := admin.do("GET", "/api/pve/cluster/mail", nil, false); out["appliance_to"] != "chef@example.org" {
		t.Fatalf("admin: %v", out)
	}
	if code, out := viewer.do("GET", "/api/pve/cluster/mail", nil, false); code != 200 || out["appliance_to"] != "" {
		t.Fatalf("viewer: %d %v", code, out)
	}
}

// A Proxmox VE stays while a set backs up onto USB disks through it; a set whose Proxmox VE
// is gone can still be removed.
func TestDirectSetKeepsCluster(t *testing.T) {
	cl, c := setup(t)
	cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false)
	direct := core.Rotation{ID: "dir", Name: "Direkt", ServerID: "local", Mode: "direct", Cluster: "cluster", Rhythm: "daily", Time: "21:00",
		Disks: []core.RotDisk{{Key: "x1", Store: "usb-x", Label: "X", Storage: "pk95-usb-x"}}}
	if err := c.St.Put(core.KindRotation, direct.ID, direct); err != nil {
		t.Fatal(err)
	}
	if code, out := cl.do("DELETE", "/api/pve/cluster", nil, true); code != 409 {
		t.Fatalf("delete PVE with a direct set: %d %v", code, out)
	}
	direct.ID, direct.Cluster = "weg", "gone"
	direct.Disks = append(direct.Disks, core.RotDisk{Key: "y2", Store: "usb-y", Label: "Y", Storage: "pk95-usb-y"})
	if err := c.St.Put(core.KindRotation, direct.ID, direct); err != nil {
		t.Fatal(err)
	}
	if code, out := cl.do("DELETE", "/api/rotations/weg/disks/x1", nil, true); code != 200 {
		t.Fatalf("remove disk of a set without its PVE: %d %v", code, out)
	}
	if code, out := cl.do("DELETE", "/api/rotations/weg", nil, true); code != 200 {
		t.Fatalf("remove set without its PVE: %d %v", code, out)
	}
}

// A datastore is a disk of one set only.
func TestRotationDiskInOneSet(t *testing.T) {
	cl, c := setup(t)
	cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false)
	other := core.Rotation{ID: "zwei", Name: "Zweiter", ServerID: "local", SourceServer: "local", SourceStore: "backup", Rhythm: "daily", Time: "23:00", Disks: []core.RotDisk{}}
	if err := c.St.Put(core.KindRotation, other.ID, other); err != nil {
		t.Fatal(err)
	}
	code, out := cl.do("POST", "/api/rotations/zwei/disks", map[string]string{"label": "Montag", "store": "usb-a"}, true)
	if code != 422 || !strings.Contains(out["fields"].(map[string]any)["store"].(string), "USB täglich") {
		t.Fatalf("disk of another set: %d %v", code, out)
	}
}

// Copy jobs of the rotation sets are changed only through their set.
func TestSaveSyncKeepsRotationJobs(t *testing.T) {
	cl := login(t)
	body := map[string]any{"store": "usb-a", "source_server": "local", "source_store": "backup", "schedule": "daily"}
	if code, out := cl.do("PUT", "/api/pbs/local/sync/pk95r-demo-a1", body, true); code != 409 {
		t.Fatalf("change a set's job: %d %v", code, out)
	}
}

// Unmounting a share sets its datastore offline and mounting lifts it again, but a
// maintenance mode an administrator set in PBS stays.
func TestShareMaintenanceMode(t *testing.T) {
	cl, c := setup(t)
	cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false)
	srv, err := c.Server("local")
	if err != nil {
		t.Fatal(err)
	}
	pbs := c.PBSClient(srv)
	mode := func() string {
		cfgs, err := pbs.Datastores(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		for _, x := range cfgs {
			if x.Name == "nas-backup" {
				return x.Maintenance
			}
		}
		return "?"
	}
	if code, out := cl.do("POST", "/api/shares/nas/unmount", nil, true); code != 200 || mode() != "offline" {
		t.Fatalf("unmount: %d %v %q", code, out, mode())
	}
	if code, out := cl.do("POST", "/api/shares/nas/mount", nil, true); code != 200 || mode() != "" {
		t.Fatalf("mount: %d %v %q", code, out, mode())
	}
	if err := pbs.UpdateDatastore(context.Background(), "nas-backup", prox.Params{"maintenance-mode": "read-only"}); err != nil {
		t.Fatal(err)
	}
	cl.do("POST", "/api/shares/nas/unmount", nil, true)
	cl.do("POST", "/api/shares/nas/mount", nil, true)
	if mode() != "read-only" {
		t.Fatalf("administrator's maintenance mode changed: %q", mode())
	}
}

// A trusted proxy given in another spelling of its address is still the same proxy.
func TestTrustedProxyCanonical(t *testing.T) {
	cl := login(t)
	if code, out := cl.do("PUT", "/api/settings/access", map[string]any{"trusted_proxies": []string{"::ffff:127.0.0.1"}}, true); code != 200 {
		t.Fatalf("access: %d %v", code, out)
	}
	if _, out := cl.doWith("GET", "/api/settings", nil, false, map[string]string{"X-Forwarded-For": "198.51.100.7"}); out["client_ip"] != "198.51.100.7" {
		t.Fatalf("client ip: %v", out["client_ip"])
	}
}
