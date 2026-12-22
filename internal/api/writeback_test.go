package api_test

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

// wbQuery is the query of the file browser for a file of a backup.
func wbQuery(typ string, id int, raw string) string {
	return fmt.Sprintf("cluster=cluster&pbs=local&store=backup&type=%s&bid=%d&time=1794168000&path=%s", typ, id,
		url.QueryEscape(base64.StdEncoding.EncodeToString([]byte(raw))))
}

// wbWait polls a write-back until it ends.
func wbWait(t *testing.T, cl *client, job map[string]any) map[string]any {
	t.Helper()
	var j map[string]any
	for i := 0; i < 400; i++ {
		_, j = cl.do("GET", "/api/restore/writeback/"+fmt.Sprint(job["id"]), nil, false)
		if j["phase"] == "done" || j["phase"] == "error" {
			return j
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("write-back does not end: %v", j)
	return nil
}

func wbLogin(t *testing.T) (*client, *core.Core) {
	cl, c := setup(t)
	if code, out := cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	return cl, c
}

func random(n int) []byte {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return b
}

// A Linux VM: the file goes in parts through the guest agent and arrives byte for byte; an
// existing file stays unless overwriting is asked for.
func TestWritebackVMLinux(t *testing.T) {
	admin := login(t)
	if code, out := admin.do("POST", "/api/users", map[string]any{"username": "bediener", "password": "bedienen-123", "role": "operator"}, true); code != 200 {
		t.Fatalf("create operator: %d %v", code, out)
	}
	op := second(t, admin, "bediener", "bedienen-123")
	pve := fake.Current.PVE
	raw := "drive-scsi0.img.fidx/part/2/home/anna/Dokumente/Rechnung-2026-10.pdf"
	data := random(150000) // more than three parts of 61440 base64 characters
	pve.SetBackupFile(raw, data)
	q := wbQuery("vm", 100, raw)

	code, info := op.do("GET", "/api/restore/writeback?"+q, nil, false)
	if code != 200 || info["os"] != "linux" || info["target"] != "/home/anna/Dokumente/Rechnung-2026-10.pdf" || info["size"] != float64(len(data)) {
		t.Fatalf("info: %d %v", code, info)
	}
	before, _ := pve.GuestFile(100, "/home/anna/Dokumente/Rechnung-2026-10.pdf")

	// no overwrite: next to the original
	code, job := op.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": info["target"]}, true)
	if code != 200 || job["phase"] != "read" {
		t.Fatalf("start: %d %v", code, job)
	}
	j := wbWait(t, op, job)
	final := fmt.Sprint(j["final"])
	if j["phase"] != "done" || j["replaced"] != false || !strings.HasPrefix(final, "/home/anna/Dokumente/Rechnung-2026-10.wiederhergestellt-") || !strings.HasSuffix(final, ".pdf") {
		t.Fatalf("job: %v", j)
	}
	if f, ok := pve.GuestFile(100, final); !ok || !bytes.Equal(f.Data, data) {
		t.Fatalf("copy does not match (%v, %d bytes)", ok, len(f.Data))
	}
	if f, _ := pve.GuestFile(100, "/home/anna/Dokumente/Rechnung-2026-10.pdf"); !bytes.Equal(f.Data, before.Data) {
		t.Fatal("the original was replaced without asking")
	}
	if n := pve.FileWrites(100); n != 4 {
		t.Fatalf("parts written: %d, want 4", n)
	}
	// a second copy in the same minute gets a number
	_, job = op.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": info["target"]}, true)
	if j2 := wbWait(t, op, job); j2["phase"] != "done" || !strings.HasSuffix(fmt.Sprint(j2["final"]), "-2.pdf") {
		t.Fatalf("second copy: %v", j2)
	}

	// overwrite: replaced in place
	_, job = op.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": info["target"], "overwrite": true}, true)
	j = wbWait(t, op, job)
	if j["phase"] != "done" || j["replaced"] != true || j["final"] != "/home/anna/Dokumente/Rechnung-2026-10.pdf" {
		t.Fatalf("overwrite: %v", j)
	}
	if f, _ := pve.GuestFile(100, "/home/anna/Dokumente/Rechnung-2026-10.pdf"); !bytes.Equal(f.Data, data) {
		t.Fatal("overwrite: content does not match")
	}
	// another, new place
	_, job = op.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": "/tmp/rechnung.pdf"}, true)
	if j = wbWait(t, op, job); j["final"] != "/tmp/rechnung.pdf" {
		t.Fatalf("new file: %v", j)
	}
	if tmp := pve.GuestTempFiles(100); len(tmp) > 0 {
		t.Fatalf("temporary files left in the guest: %v", tmp)
	}
	// a folder that does not exist: a clear error, nothing left behind
	_, job = op.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": "/gibt/es/nicht.pdf"}, true)
	if j = wbWait(t, op, job); j["phase"] != "error" || !strings.Contains(fmt.Sprint(j["error"]), "gibt es im Gast nicht") {
		t.Fatalf("missing folder: %v", j)
	}
	// field errors for the path
	for _, bad := range []string{"", "home/anna/x.pdf", "/home/anna/../x.pdf", "/home/anna/", `C:\Users\x.pdf`} {
		if code, out := op.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": bad}, true); code != 422 || out["fields"] == nil {
			t.Errorf("target %q: %d %v", bad, code, out)
		}
	}
	// recorded as event and in the audit log
	_, ev := admin.do("GET", "/api/events?severity=&before=0", nil, false)
	if !slices.ContainsFunc(ev["events"].([]any), func(e any) bool {
		m := e.(map[string]any)
		return strings.Contains(fmt.Sprint(m["title"]), "Datei in VM 100 zurückgeschrieben") && strings.Contains(fmt.Sprint(m["body"]), "bediener")
	}) {
		t.Fatal("no event with who and where")
	}
	_, audit := admin.do("GET", "/api/audit", nil, false)
	if !strings.Contains(fmt.Sprint(audit), "in den Gast zurückgeschrieben") {
		t.Fatal("not in the audit log")
	}
}

// A Windows VM: the path is a Windows path, the guest command is PowerShell.
func TestWritebackVMWindows(t *testing.T) {
	admin := login(t)
	pve := fake.Current.PVE
	raw := "drive-scsi0.img.fidx/part/4/Users/Administrator/Desktop/Notizen.txt"
	data := random(70000)
	pve.SetBackupFile(raw, data)
	q := wbQuery("vm", 101, raw)
	code, info := admin.do("GET", "/api/restore/writeback?"+q, nil, false)
	if code != 200 || info["os"] != "windows" || info["target"] != `C:\Users\Administrator\Desktop\Notizen.txt` {
		t.Fatalf("info: %d %v", code, info)
	}
	if code, out := admin.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": "/home/x.txt"}, true); code != 422 {
		t.Fatalf("linux path for windows: %d %v", code, out)
	}
	_, job := admin.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": `c:/users/public/documents/Notizen.txt`}, true)
	j := wbWait(t, admin, job)
	if j["phase"] != "done" || j["final"] != `C:\users\public\documents\Notizen.txt` {
		t.Fatalf("job: %v", j)
	}
	if f, ok := pve.GuestFile(101, `C:\Users\Public\Documents\Notizen.txt`); !ok || !bytes.Equal(f.Data, data) {
		t.Fatal("content does not match")
	}
	// next to the existing one
	_, job = admin.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": info["target"]}, true)
	j = wbWait(t, admin, job)
	if final := fmt.Sprint(j["final"]); j["phase"] != "done" || !strings.HasPrefix(final, `C:\Users\Administrator\Desktop\Notizen.wiederhergestellt-`) {
		t.Fatalf("copy: %v", j)
	}
	if tmp := pve.GuestTempFiles(101); len(tmp) > 0 {
		t.Fatalf("temporary files left: %v", tmp)
	}
}

// A container: over the node with pct push; owner and rights of the file it replaces stay.
func TestWritebackContainer(t *testing.T) {
	admin, c := wbLogin(t)
	pve := fake.Current.PVE
	raw := "root.pxar.didx/home/anna/.bashrc"
	data := random(5000)
	pve.SetBackupFile(raw, data)
	pve.SetGuestFile(110, "/home/anna/.bashrc", fake.GuestFile{Data: []byte("alt"), UID: 1000, GID: 1000, Perms: "600"})
	q := wbQuery("ct", 110, raw)
	code, info := admin.do("GET", "/api/restore/writeback?"+q, nil, false)
	if code != 200 || info["target"] != "/home/anna/.bashrc" || info["os"] != "linux" {
		t.Fatalf("info: %d %v", code, info)
	}
	_, job := admin.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": "/home/anna/.bashrc", "overwrite": true}, true)
	j := wbWait(t, admin, job)
	if j["phase"] != "done" || j["final"] != "/home/anna/.bashrc" || j["replaced"] != true {
		t.Fatalf("job: %v", j)
	}
	f, _ := pve.GuestFile(110, "/home/anna/.bashrc")
	if !bytes.Equal(f.Data, data) || f.UID != 1000 || f.GID != 1000 || f.Perms != "600" {
		t.Fatalf("file: uid %d gid %d perms %s, same content %v", f.UID, f.GID, f.Perms, bytes.Equal(f.Data, data))
	}
	// without overwrite: next to it, a new file belongs to root
	_, job = admin.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": "/home/anna/.bashrc"}, true)
	if j = wbWait(t, admin, job); !strings.HasPrefix(fmt.Sprint(j["final"]), "/home/anna/.bashrc.wiederhergestellt-") {
		t.Fatalf("copy: %v", j)
	}
	_, job = admin.do("POST", "/api/restore/writeback?"+q, map[string]any{"target": "/root/bashrc-alt"}, true)
	j = wbWait(t, admin, job)
	if f, _ := pve.GuestFile(110, "/root/bashrc-alt"); j["phase"] != "done" || f.UID != 0 || f.Perms != "644" || !bytes.Equal(f.Data, data) {
		t.Fatalf("new file: %v uid %d perms %s", j, f.UID, f.Perms)
	}
	if tmp := pve.GuestTempFiles(110); len(tmp) > 0 {
		t.Fatalf("temporary files left in the container: %v", tmp)
	}
	if left := c.NodeRunner(core.PVECluster{ID: "cluster"}, "pve2").(*fake.NodeShell).Files(); len(left) > 0 {
		t.Fatalf("temporary files left on the node: %v", left)
	}
	// without SSH access to the nodes
	c.NodeRunner = nil
	if err := c.St.SetSetting("hostbackup", map[string]core.HostBackupConf{}); err != nil {
		t.Fatal(err)
	}
	if code, out := admin.do("GET", "/api/restore/writeback?"+q, nil, false); code != 409 || !strings.Contains(fmt.Sprint(out["error"]), "SSH-Zugang einrichten") {
		t.Fatalf("no ssh: %d %v", code, out)
	}
}

// What may not be written back, and who may not.
func TestWritebackRefused(t *testing.T) {
	admin, c := wbLogin(t)
	pve := fake.Current.PVE
	raw := "drive-scsi0.img.fidx/part/2/etc/hostname"
	q := wbQuery("vm", 100, raw)
	body := map[string]any{"target": "/etc/hostname", "overwrite": true}

	for _, u := range []map[string]any{{"username": "leser", "password": "lesen-lesen-1", "role": "viewer"}, {"username": "kunde", "password": "kunde-kunde-1", "role": "files"}} {
		if code, out := admin.do("POST", "/api/users", u, true); code != 200 {
			t.Fatalf("create %v: %d %v", u["role"], code, out)
		}
		cl := second(t, admin, u["username"].(string), u["password"].(string))
		if code, _ := cl.do("GET", "/api/restore/writeback?"+q, nil, false); code != 403 {
			t.Errorf("%v may look: %d", u["role"], code)
		}
		if code, _ := cl.do("POST", "/api/restore/writeback?"+q, body, true); code != 403 {
			t.Errorf("%v may write: %d", u["role"], code)
		}
	}
	// host backups
	hq := "cluster=cluster&pbs=local&store=backup&type=host&bid=pve1&time=1794168000&storage=pbs-appliance&path=" + url.QueryEscape(base64.StdEncoding.EncodeToString([]byte("etc.pxar.didx/hostname")))
	if code, out := admin.do("POST", "/api/restore/writeback?"+hq, body, true); code != 400 || !strings.Contains(fmt.Sprint(out["error"]), "Host-Sicherungen") {
		t.Errorf("host backup: %d %v", code, out)
	}
	// a guest that is gone: no other guest takes the file
	if code, out := admin.do("GET", "/api/restore/writeback?"+wbQuery("vm", 250, raw), nil, false); code != 409 || !strings.Contains(fmt.Sprint(out["error"]), "denselben Gast") {
		t.Errorf("deleted guest: %d %v", code, out)
	}
	// the same ID in another cluster is another guest
	var cl core.PVECluster
	if err := c.St.Get(core.KindPVE, "cluster", &cl); err != nil {
		t.Fatal(err)
	}
	cl.ID, cl.Name = "zweit", "Zweitstandort"
	if err := c.St.Put(core.KindPVE, "zweit", cl); err != nil {
		t.Fatal(err)
	}
	other := strings.Replace(q, "cluster=cluster", "cluster=zweit", 1)
	if code, out := admin.do("POST", "/api/restore/writeback?"+other, body, true); code != 403 || !strings.Contains(fmt.Sprint(out["error"]), "von dem sie stammt") {
		t.Errorf("other cluster: %d %v", code, out)
	}
	// too large
	pve.SetBackupFile("drive-scsi0.img.fidx/part/2/var/log/syslog", make([]byte, core.WritebackMax+1))
	if code, out := admin.do("POST", "/api/restore/writeback?"+wbQuery("vm", 100, "drive-scsi0.img.fidx/part/2/var/log/syslog"), map[string]any{"target": "/var/log/syslog"}, true); code != 409 || !strings.Contains(fmt.Sprint(out["error"]), "100,0 MiB") {
		t.Errorf("too large: %d %v", code, out)
	}
	// a folder
	if code, out := admin.do("POST", "/api/restore/writeback?"+wbQuery("vm", 100, "drive-scsi0.img.fidx/part/2/etc/nginx"), map[string]any{"target": "/etc/nginx"}, true); code != 409 || !strings.Contains(fmt.Sprint(out["error"]), "Nur einzelne Dateien") {
		t.Errorf("folder: %d %v", code, out)
	}
	// a VM that is off, a VM without guest agent
	if code, out := admin.do("GET", "/api/restore/writeback?"+wbQuery("vm", 112, raw), nil, false); code != 409 || !strings.Contains(fmt.Sprint(out["error"]), "läuft nicht") {
		t.Errorf("stopped: %d %v", code, out)
	}
	if code, out := admin.do("POST", "/api/restore/writeback?"+wbQuery("vm", 111, raw), body, true); code != 409 || !strings.Contains(fmt.Sprint(out["error"]), "Gast-Agent") {
		t.Errorf("no agent: %d %v", code, out)
	}
	// no job was started by any of them
	if n := pve.FileWrites(100) + pve.FileWrites(111) + pve.FileWrites(112); n != 0 {
		t.Errorf("written anyway: %d", n)
	}
}
