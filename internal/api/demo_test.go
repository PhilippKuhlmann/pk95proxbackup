package api_test

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/netip"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"golang.org/x/crypto/bcrypt"

	"pk95proxbackup/internal/api"
	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/outbound"
	"pk95proxbackup/internal/store"
	"pk95proxbackup/web"
)

const demoLocked = "In der Demo nicht möglich."

type demo struct {
	srv  *api.Server
	base string
	db   string
}

// publicDemo starts the API as in the public demo, behind a trusted proxy on this machine.
func publicDemo(t *testing.T) *demo {
	t.Helper()
	dir := t.TempDir()
	d := &demo{db: filepath.Join(dir, "t.db")}
	st, err := store.Open(d.db)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	t.Cleanup(outbound.Close())
	signer, _ := hostexec.LoadOrCreateKey(filepath.Join(dir, "key"))
	c := core.New(st, dir, "1.2.3", signer)
	hash, _ := bcrypt.GenerateFromPassword([]byte(api.DemoPassword), bcrypt.MinCost)
	if _, err := st.CreateUser(api.DemoUser, string(hash)); err != nil {
		t.Fatal(err)
	}
	old := fake.SeedHistory
	fake.SeedHistory = true
	t.Cleanup(func() { fake.SeedHistory = old })
	stop, err := fake.SetupPublic(c)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(stop)
	d.srv = api.New(c, web.FS, false)
	d.srv.Demo = true
	d.srv.Proxies = []netip.Prefix{netip.MustParsePrefix("127.0.0.1/32")}
	srv := httptest.NewServer(d.srv)
	t.Cleanup(srv.Close)
	d.base = srv.URL
	return d
}

// visitor is a browser of its own that comes through the proxy from address ip.
func (d *demo) visitor(ip string) func(method, path string, body any) (int, string) {
	jar, _ := cookiejar.New(nil)
	cl := &http.Client{Jar: jar}
	return func(method, path string, body any) (int, string) {
		var rd io.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rd = bytes.NewReader(b)
		}
		req, _ := http.NewRequest(method, d.base+path, rd)
		req.Header.Set("X-PK95", "1")
		req.Header.Set("X-Forwarded-For", ip)
		resp, err := cl.Do(req)
		if err != nil {
			return 0, err.Error()
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}
}

var demoLogin = map[string]string{"username": api.DemoUser, "password": api.DemoPassword}

// dump is the whole database without the sign-ins.
func (d *demo) dump(t *testing.T) string {
	t.Helper()
	db, err := sql.Open("sqlite", d.db)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	names := []string{}
	rows, err := db.Query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT IN ('sessions')")
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var n string
		_ = rows.Scan(&n)
		names = append(names, n)
	}
	rows.Close()
	sort.Strings(names)
	var b strings.Builder
	for _, n := range names {
		rows, err := db.Query("SELECT * FROM " + n + " ORDER BY 1, 2")
		if err != nil {
			t.Fatal(err)
		}
		cols, _ := rows.Columns()
		for rows.Next() {
			vals, ptr := make([]any, len(cols)), make([]any, len(cols))
			for i := range vals {
				ptr[i] = &vals[i]
			}
			if err := rows.Scan(ptr...); err != nil {
				t.Fatal(err)
			}
			fmt.Fprintf(&b, "%s %s\n", n, vals)
		}
		rows.Close()
	}
	if len(names) < 4 || b.Len() < 1000 {
		t.Fatalf("dump too small: %v", names)
	}
	return b.String()
}

// fill puts existing IDs into a route pattern.
func fill(path string) string {
	id := "local"
	for prefix, v := range map[string]string{"/api/pve/": "cluster", "/api/rotations/": "demo", "/api/shares/": "nas", "/api/restoretests/": "woche",
		"/api/archives/": "jahr", "/api/users/": "2", "/api/maintenance/": "patchday"} {
		if strings.HasPrefix(path, prefix) {
			id = v
		}
	}
	path = strings.NewReplacer("{id}", id, "{store}", "backup", "{node}", "pve1", "{vmid}", "100", "{key}", "a1", "{disk}", "a1").Replace(path)
	return regexp.MustCompile(`\{[^}]+\}`).ReplaceAllString(path, "x")
}

// TestDemoLocksEveryWriteRoute calls every route that is not a plain read, signed in and not.
func TestDemoLocksEveryWriteRoute(t *testing.T) {
	d := publicDemo(t)
	in, out := d.visitor("203.0.113.7"), d.visitor("203.0.113.8")
	if code, b := in("POST", "/api/login", demoLogin); code != 200 {
		t.Fatalf("login: %d %s", code, b)
	}
	open := api.DemoOpenForTest()
	// The short list of exceptions: whoever adds one has to come by here.
	exceptions := map[string]bool{"POST /api/login": true, "POST /api/logout": true, "POST /api/restoretests/schedule": true,
		"POST /api/rotations/space": true, "POST /api/pbs/{id}/datastores/{store}/prune-preview": true}
	// Reads that hand out secrets or files of a backup.
	secret := map[string]bool{"GET /api/enckeys/{key}": true, "GET /api/enckeys/{key}/paper": true, "GET /api/selfbackup/download": true, "GET /api/restore/download": true,
		"GET /api/microsoft/wait": true} // names who signs in, and only belongs to a sign-in that is locked

	before, writes := d.dump(t), fake.Writes.Load()
	known, locked := map[string]bool{}, 0
	for _, p := range d.srv.PatternsForTest() {
		known[p] = true
		method, path, _ := strings.Cut(p, " ")
		isWrite := method != "GET"
		if open[p] {
			if isWrite && !exceptions[p] {
				t.Errorf("%s is open in the demo", p)
			}
			if secret[p] {
				t.Errorf("%s hands out secrets in the demo", p)
			}
			continue
		}
		if !isWrite && !secret[p] {
			t.Errorf("%s: a read is either open or on the list of secrets", p)
		}
		locked++
		for who, do := range map[string]func(string, string, any) (int, string){"signed in": in, "signed out": out} {
			code, body := do(method, fill(path), map[string]any{"name": "x", "enabled": true})
			var ans map[string]string
			if _ = json.Unmarshal([]byte(body), &ans); code != 403 || len(ans) != 1 || ans["error"] != demoLocked {
				t.Errorf("%s (%s): %d %s", p, who, code, body)
			}
		}
	}
	if locked < 100 {
		t.Errorf("only %d locked routes", locked)
	}
	for p := range open {
		if !known[p] {
			t.Errorf("%s is open but does not exist", p)
		}
	}
	// Anything else that writes, also outside the API or with another spelling.
	for _, r := range [][2]string{{"POST", "/"}, {"PUT", "/einstellungen"}, {"DELETE", "/api/unbekannt"}, {"POST", "/api//settings"}, {"PATCH", "/api/settings"}, {"PUT", "/api/settings/"}} {
		if code, body := in(r[0], r[1], nil); code != 403 || !strings.Contains(body, demoLocked) {
			t.Errorf("%s %s: %d %s", r[0], r[1], code, body)
		}
	}
	if after := d.dump(t); after != before {
		t.Errorf("the data changed:\n%s", diffLines(before, after))
	}
	if n := fake.Writes.Load() - writes; n != 0 {
		t.Errorf("%d writes reached the simulated servers", n)
	}
	if r := outbound.Refused(); len(r) > 0 {
		t.Errorf("tried to get out: %v", r)
	}
}

func diffLines(a, b string) string {
	have := map[string]bool{}
	for _, l := range strings.Split(a, "\n") {
		have[l] = true
	}
	out := ""
	for _, l := range strings.Split(b, "\n") {
		if !have[l] {
			out += fmt.Sprintf("%.300s\n", l)
		}
	}
	return out
}

// demoReads are complete requests for the open routes that need parameters.
var demoReads = []string{
	"/api/zeitplan/preview?time=21:00&days=mon..sun", "/api/proof?von=2026-01-01&bis=2026-01-31", "/api/tasks/log?source=pbs&id=local&upid=x",
	"/api/guests/snapshots?cluster=cluster&node=pve1&type=qemu&vmid=100", "/api/guests/backups?cluster=cluster&type=vm&id=100&vmid=100",
	"/api/restore/source?server=local&store=backup", "/api/restoretests/report?run=latest", "/api/disaster/guests?server=local&store=backup&cluster=cluster",
	"/api/report/monthly.pdf", "/api/pbs/buero/datastores", "/api/pbs/buero/sync",
}

// TestDemoReads opens everything that can be looked at: it works, changes nothing, stays inside
// and shows only sample addresses.
func TestDemoReads(t *testing.T) {
	d := publicDemo(t)
	do := d.visitor("203.0.113.7")
	if code, b := do("POST", "/api/login", demoLogin); code != 200 {
		t.Fatalf("login: %d %s", code, b)
	}
	var paths []string
	for p := range api.DemoOpenForTest() {
		if method, path, _ := strings.Cut(p, " "); method == "GET" {
			paths = append(paths, fill(path))
		}
	}
	sort.Strings(paths)
	paths = append(paths, demoReads...)
	writes := fake.Writes.Load()
	var all strings.Builder
	for round := 0; round < 2; round++ { // the first one fills the caches
		for _, p := range paths {
			code, body := do("GET", p, nil)
			if code == 0 || code == 403 || code == 401 || code == 500 {
				t.Errorf("%s: %d %.200s", p, code, body)
			}
			if round == 1 && !strings.HasSuffix(p, ".pdf") {
				fmt.Fprintf(&all, "%s %s\n", p, body)
			}
		}
	}
	if n := fake.Writes.Load() - writes; n != 0 {
		t.Errorf("looking made %d writes to the simulated servers", n)
	}
	if r := outbound.Refused(); len(r) > 0 {
		t.Errorf("tried to get out: %v", r)
	}
	for _, bad := range sampleLeaks(all.String() + d.dump(t)) {
		t.Errorf("not a sample address: %s", bad)
	}
	for _, name := range []string{"203.0.113.7", "127.0.0.1:1", "Zuhause", "10.20.0.5"} { // the visitor and the demo for development
		if strings.Contains(all.String(), name) {
			t.Errorf("%q is shown", name)
		}
	}
}

// TestDemoBrowsingFilesGrantsNothing: without the demo, looking into a backup may add a storage
// and rights on the cluster.
func TestDemoBrowsingFilesGrantsNothing(t *testing.T) {
	d := publicDemo(t)
	do := d.visitor("203.0.113.7")
	do("POST", "/api/login", demoLogin)
	for _, s := range []string{"local&store=backup", "local&store=nas-backup", "buero&store=offsite", "local&store=usb-a"} {
		code, body := do("GET", "/api/pbs/"+strings.Replace(s, "&store=", "/datastores/", 1)+"/snapshots", nil)
		if code != 200 {
			t.Fatalf("%s: %d %s", s, code, body)
		}
		snap := regexp.MustCompile(`"backup-time":(\d+)`).FindStringSubmatch(body)
		at := "1"
		if snap != nil {
			at = snap[1]
		}
		writes := fake.Writes.Load()
		code, body = do("GET", "/api/restore/files?cluster=cluster&node=pve1&server="+s+"&pbs="+s+"&type=vm&id=100&bid=100&time="+at+"&path=", nil)
		if s == "local&store=usb-a" { // not a storage of the cluster: would have to be added
			if code != 403 || !strings.Contains(body, demoLocked) {
				t.Errorf("%s: %d %.200s", s, code, body)
			}
		} else if code != 200 || !strings.Contains(body, `"entries"`) {
			t.Errorf("%s: %d %.200s", s, code, body)
		}
		if n := fake.Writes.Load() - writes; n != 0 {
			t.Errorf("%s: %d writes", s, n)
		}
	}
}

var (
	ipRe     = regexp.MustCompile(`(?:^|[^\d.\w-])(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(?:[^\d.]|$)`)
	mailRe   = regexp.MustCompile(`[\w.+-]+@([\w-]+\.[a-z]{2,})\b`)
	allowNet = []netip.Prefix{netip.MustParsePrefix("192.168.10.0/24"), netip.MustParsePrefix("192.0.2.0/24"), netip.MustParsePrefix("198.51.100.0/24"),
		netip.MustParsePrefix("203.0.113.0/24"), netip.MustParsePrefix("127.0.0.0/8"), netip.MustParsePrefix("0.0.0.0/32")}
)

func sampleLeaks(text string) []string {
	var out []string
	for _, m := range ipRe.FindAllStringSubmatch(text, -1) {
		a, err := netip.ParseAddr(m[1])
		if err != nil {
			continue
		}
		ok := false
		for _, n := range allowNet {
			ok = ok || n.Contains(a)
		}
		if !ok {
			out = append(out, m[1])
		}
	}
	for _, m := range mailRe.FindAllStringSubmatch(text, -1) {
		if !strings.HasSuffix(m[1], ".example") && m[1] != "example.com" {
			out = append(out, m[0])
		}
	}
	// this machine itself
	if addrs, err := net.InterfaceAddrs(); err == nil {
		for _, a := range addrs {
			if n, ok := a.(*net.IPNet); ok && !n.IP.IsLoopback() && strings.Contains(text, `"`+n.IP.String()+`"`) {
				out = append(out, n.IP.String())
			}
		}
	}
	return out
}

// TestDemoVisitorsDoNotLockEachOther: everybody uses the same account, so the limit counts by
// address only.
func TestDemoVisitorsDoNotLockEachOther(t *testing.T) {
	d := publicDemo(t)
	a, b := d.visitor("203.0.113.7"), d.visitor("203.0.113.8")
	wrong := map[string]string{"username": api.DemoUser, "password": "falsch-falsch"}
	last := 0
	for i := 0; i < 12; i++ {
		last, _ = a("POST", "/api/login", wrong)
	}
	if last != 429 {
		t.Fatalf("the limit is off: %d", last)
	}
	if code, _ := a("POST", "/api/login", demoLogin); code != 429 {
		t.Errorf("locked visitor: %d", code)
	}
	if code, body := b("POST", "/api/login", demoLogin); code != 200 {
		t.Errorf("the other visitor is locked out: %d %s", code, body)
	}
	// A forged entry left of the proxy's own one does not help.
	if code, _ := d.visitor("198.51.100.1, 203.0.113.7")("POST", "/api/login", demoLogin); code != 429 {
		t.Errorf("forged address: %d", code)
	}
	// IPv6: one line has a whole /64.
	for i := 0; i < 12; i++ {
		last, _ = d.visitor(fmt.Sprintf("2001:db8:1:1::%x", i+1))("POST", "/api/login", wrong)
	}
	if last != 429 {
		t.Errorf("IPv6 by /64: %d", last)
	}
	if code, _ := d.visitor("2001:db8:1:2::1")("POST", "/api/login", demoLogin); code != 200 {
		t.Errorf("next IPv6 line: %d", code)
	}
	// Nothing about the visitors is kept where others can read it.
	_, log := b("GET", "/api/audit", nil)
	if strings.Contains(log, "203.0.113.") || strings.Contains(log, `"user":"demo"`) {
		t.Errorf("audit log shows visitors: %s", log)
	}
}

func TestDemoSession(t *testing.T) {
	d := publicDemo(t)
	_, body := d.visitor("203.0.113.7")("GET", "/api/session", nil)
	if !strings.Contains(body, `"setup":false`) || !strings.Contains(body, `"demo":{"password":"pk95-demo-2026","username":"demo"}`) {
		t.Errorf("session: %s", body)
	}
	// Behind the HTTPS proxy the cookie is only for HTTPS.
	for proto, want := range map[string]bool{"https": true, "http": false} {
		b, _ := json.Marshal(demoLogin)
		req, _ := http.NewRequest("POST", d.base+"/api/login", bytes.NewReader(b))
		req.Header.Set("X-PK95", "1")
		req.Header.Set("X-Forwarded-For", "203.0.113.9")
		req.Header.Set("X-Forwarded-Proto", proto)
		resp, err := http.DefaultClient.Do(req)
		if err != nil || len(resp.Cookies()) != 1 {
			t.Fatalf("%s: %v %v", proto, err, resp)
		}
		resp.Body.Close()
		if c := resp.Cookies()[0]; c.Secure != want || !c.HttpOnly {
			t.Errorf("%s: cookie %v", proto, c)
		}
	}
	// Outside the demo nothing of it shows.
	cl, _ := setup(t)
	if _, out := cl.do("GET", "/api/session", nil, false); out["demo"] != nil {
		t.Errorf("demo without demo: %v", out)
	}
}

func TestClientIP(t *testing.T) {
	proxies, err := api.ParseProxies(" 192.0.2.10, 198.51.100.0/24 ,2001:db8:ff::/48,")
	if err != nil || len(proxies) != 3 {
		t.Fatalf("%v %v", proxies, err)
	}
	for _, bad := range []string{"proxy", "192.0.2.0/33", "192.0.2.10;192.0.2.11"} {
		if _, err := api.ParseProxies(bad); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
	for _, c := range []struct {
		name, peer string
		proxies    []netip.Prefix
		xff        []string
		want       string
	}{
		{"not set: header not read", "192.0.2.10:1", nil, []string{"203.0.113.7"}, "192.0.2.10"},
		{"stranger: header not read", "192.0.2.11:1", proxies, []string{"203.0.113.7"}, "192.0.2.11"},
		{"proxy", "192.0.2.10:1", proxies, []string{"203.0.113.7"}, "203.0.113.7"},
		{"forged left part", "192.0.2.10:1", proxies, []string{"192.168.1.1, 203.0.113.7"}, "203.0.113.7"},
		{"two proxies", "192.0.2.10:1", proxies, []string{"192.168.1.1, 203.0.113.7, 198.51.100.3"}, "203.0.113.7"},
		{"forged own line", "192.0.2.10:1", proxies, []string{"192.168.1.1", "203.0.113.7"}, "203.0.113.7"},
		{"no header", "192.0.2.10:1", proxies, nil, "192.0.2.10"},
		{"empty", "192.0.2.10:1", proxies, []string{""}, "192.0.2.10"},
		{"invalid", "192.0.2.10:1", proxies, []string{"203.0.113.7, unbekannt"}, "192.0.2.10"},
		{"invalid behind a proxy", "192.0.2.10:1", proxies, []string{"unbekannt, 198.51.100.3"}, "192.0.2.10"},
		{"only proxies", "192.0.2.10:1", proxies, []string{"198.51.100.3"}, "192.0.2.10"},
		{"IPv4 in IPv6", "[::ffff:192.0.2.10]:1", proxies, []string{"::ffff:203.0.113.7"}, "203.0.113.7"},
		{"IPv6", "[2001:db8:ff::1]:1", proxies, []string{"2001:db8:1::7"}, "2001:db8:1::7"},
	} {
		srv := &api.Server{Demo: true, Proxies: c.proxies}
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = c.peer
		for _, v := range c.xff {
			r.Header.Add("X-Forwarded-For", v)
		}
		if got := srv.ClientIPForTest(r); got != c.want {
			t.Errorf("%s: %s, want %s", c.name, got, c.want)
		}
	}
}
