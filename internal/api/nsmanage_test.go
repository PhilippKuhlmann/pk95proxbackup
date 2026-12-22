package api_test

import (
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

const nsURL = "/api/pbs/local/datastores/backup/namespaces"

// nsList reads the namespaces of local/backup: namespace → entry.
func nsList(t *testing.T, cl *client) map[string]map[string]any {
	t.Helper()
	code, out := cl.do("GET", nsURL, nil, false)
	if code != 200 || out["mounted"] != true {
		t.Fatalf("namespaces: %d %v", code, out)
	}
	m := map[string]map[string]any{}
	for _, x := range out["namespaces"].([]any) {
		n := x.(map[string]any)
		m[n["ns"].(string)] = n
	}
	return m
}

func usesText(n map[string]any) string {
	var l []string
	for _, u := range n["uses"].([]any) {
		l = append(l, u.(map[string]any)["label"].(string))
	}
	return strings.Join(l, " | ")
}

func delNS(cl *client, ns string) (int, map[string]any) {
	return cl.do("DELETE", nsURL+"?ns="+url.QueryEscape(ns), nil, true)
}

// The namespaces of a datastore: listed with their backups and users, created by name, and
// deleted only when empty and unused – never with backups.
func TestNamespacesOfDatastore(t *testing.T) {
	admin, c := setup(t)
	if code, out := admin.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	pbs := fake.Current.Local
	when := time.Now().Add(-2 * time.Hour).Unix()
	pbs.AddSnapshotNS("backup", "kunde-b", "vm", "300", when, 10<<30)
	pbs.AddSnapshotNS("backup", "kunde-b", "vm", "300", when+60, 12<<30)
	pbs.AddSnapshotNS("backup", "kunde-b", "ct", "301", when, 2<<30)
	pbs.AddSnapshotNS("backup", "oben/voll", "vm", "302", when, 1<<30)
	pbs.AddSnapshotNS("backup", core.SelfBackupNS, "host", "pk95proxbackup", when, 1<<20)

	// a Proxmox VE storage in its own namespace (adding it creates the namespace)
	if code, out := admin.do("POST", "/api/pve/cluster/storages", map[string]string{"pbs": "local", "store": "backup", "name": "pbs-kunde", "namespace": "kunde-a"}, true); code != 200 {
		t.Fatalf("storage: %d %v", code, out)
	}
	// a Linux server in a namespace, and a copy job that sends one elsewhere
	for _, x := range [][2]string{{"", "linux"}, {"linux", "web"}, {"", "leer"}, {"leer", "kind"}, {"", "kopie"}} {
		if code, out := admin.do("POST", nsURL, map[string]string{"parent": x[0], "name": x[1]}, true); code != 200 {
			t.Fatalf("create %v: %d %v", x, code, out)
		}
	}
	if err := c.St.Put(core.KindLinuxServer, "mail01", core.LinuxServer{ID: "mail01", Name: "mail01", Server: "local", Store: "backup", NS: "linux/web", Paths: []string{"/etc"}, Time: "02:00"}); err != nil {
		t.Fatal(err)
	}
	fake.Current.Offsite.AddJob("sync", map[string]string{"id": "pk95-holt-kopie", "store": "offsite", "remote": "pk95-local", "remote-store": "backup", "remote-ns": "kopie"}, 0, "")

	m := nsList(t, admin)
	for _, ns := range []string{"", "kunde-a", "kunde-b", "oben", "oben/voll", "linux", "linux/web", "leer", "leer/kind", "kopie", core.SelfBackupNS} {
		if m[ns] == nil {
			t.Fatalf("namespace %q missing: %v", ns, m)
		}
	}
	if b := m["kunde-b"]; b["groups"].(float64) != 2 || b["snapshots"].(float64) != 3 || int64(b["size"].(float64)) != 24<<30 {
		t.Fatalf("kunde-b: %v", b)
	}
	for ns, want := range map[string]string{"kunde-a": "Proxmox VE", "linux/web": "Linux-Server „mail01“", "kopie": "Kopierjob pk95-holt-kopie auf",
		core.SelfBackupNS: "Sicherung der Appliance"} {
		if !strings.Contains(usesText(m[ns]), want) {
			t.Errorf("%s: uses %q, want %q", ns, usesText(m[ns]), want)
		}
	}
	if !strings.Contains(usesText(m["kunde-a"]), "pbs-kunde") {
		t.Errorf("kunde-a: the storage is not named: %v", usesText(m["kunde-a"]))
	}
	// only what is empty and unused may go
	for ns, deletable := range map[string]bool{"": false, "kunde-a": false, "kunde-b": false, "oben": false, "linux": false, "linux/web": false,
		"leer": true, "leer/kind": true, "kopie": false, core.SelfBackupNS: false} {
		if m[ns]["deletable"] != deletable {
			t.Errorf("%q deletable = %v (%v)", ns, m[ns]["deletable"], m[ns]["reason"])
		}
	}

	// creating: checked like the Backup Server does
	for _, x := range []struct{ parent, name, field, text string }{
		{"", "", "name", "Namen"},
		{"", "-strich", "name", "Buchstaben"},
		{"", "mit leer", "name", "Buchstaben"},
		{"", "a/b", "name", "Ohne /"},
		{"", strings.Repeat("x", 32), "name", "31"},
		{"a/b/c/d/e/f/g", "h", "parent", "7 Ebenen"},
		{"gibtsnicht", "x", "parent", "gibt es nicht"},
		{"", "kunde-b", "name", "schon"},
		{"leer", "kind", "name", "schon"},
		{"", core.SelfBackupNS, "name", "Appliance"},
		{core.SelfBackupNS, "x", "name", "Appliance"},
	} {
		code, out := admin.do("POST", nsURL, map[string]string{"parent": x.parent, "name": x.name}, true)
		fields, _ := out["fields"].(map[string]any)
		if code != 422 || !strings.Contains(fmt.Sprint(fields[x.field]), x.text) {
			t.Errorf("create %q in %q: %d %v", x.name, x.parent, code, out)
		}
	}
	if code, out := admin.do("POST", nsURL, map[string]string{"parent": "leer/kind", "name": "enkel_1.x"}, true); code != 200 || out["ns"] != "leer/kind/enkel_1.x" {
		t.Fatalf("create nested: %d %v", code, out)
	}

	// deleting: refused with the reason, backups stay
	for ns, why := range map[string]string{
		"":                "Wurzel",
		core.SelfBackupNS: "Appliance",
		"kunde-b":         "Enthält 3 Sicherungen",
		"oben":            "Darunter liegt 1 Sicherung",
		"kunde-a":         "Proxmox VE",
		"linux":           "Darunter benutzt: linux/web von Linux-Server",
		"linux/web":       "Linux-Server",
		"kopie":           "Kopierjob",
		"gibtsnicht":      "nicht (mehr)",
	} {
		code, out := delNS(admin, ns)
		if code != 409 || !strings.Contains(fmt.Sprint(out["error"]), why) {
			t.Errorf("delete %q: %d %v (want %q)", ns, code, out, why)
		}
	}
	if m := nsList(t, admin); m["kunde-b"]["snapshots"].(float64) != 3 || m["oben/voll"]["snapshots"].(float64) != 1 {
		t.Fatalf("backups gone after refused deletes: %v %v", m["kunde-b"], m["oben/voll"])
	}
	// an empty, unused namespace goes with its empty children
	if code, out := delNS(admin, "leer"); code != 200 {
		t.Fatalf("delete leer: %d %v", code, out)
	}
	m = nsList(t, admin)
	for _, ns := range []string{"leer", "leer/kind", "leer/kind/enkel_1.x"} {
		if m[ns] != nil {
			t.Errorf("%s still there", ns)
		}
	}
	// the copy job gone: its namespace may go too
	if code, out := admin.do("DELETE", "/api/pbs/buero/sync/pk95-holt-kopie", nil, true); code != 200 {
		t.Fatalf("delete copy job: %d %v", code, out)
	}
	if code, out := delNS(admin, "kopie"); code != 200 {
		t.Fatalf("delete kopie: %d %v", code, out)
	}
	found := false
	evs, err := c.St.Events(t.Context(), "", 0, 50)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range evs {
		if e.Title == "Namespace gelöscht" && strings.Contains(e.Body, "kopie in backup") && strings.Contains(e.Body, "admin") {
			found = true
		}
	}
	if !found {
		t.Error("no event for the deletion")
	}
}

// The simulated Backup Server refuses to delete a namespace with backups unless delete-groups
// is set, like Proxmox Backup Server – the appliance never sets it.
func TestFakeRefusesNonEmptyNamespace(t *testing.T) {
	_, c := setup(t)
	fake.Current.Local.AddSnapshotNS("backup", "a/b", "vm", "1", time.Now().Unix(), 1<<20)
	ctx := t.Context()
	cl, _, err := c.PBS("local")
	if err != nil {
		t.Fatal(err)
	}
	if err := cl.DeleteNamespace(ctx, "backup", "a"); err == nil || !strings.Contains(err.Error(), "not empty") {
		t.Fatalf("delete non-empty: %v", err)
	}
	nss, err := cl.Namespaces(ctx, "backup")
	if err != nil || !strings.Contains(strings.Join(nss, ","), "a/b") {
		t.Fatalf("namespaces after refused delete: %v %v", nss, err)
	}
	if err := cl.DeleteNamespace(ctx, "backup", ""); err == nil {
		t.Fatal("root deleted")
	}
}

// Who may do what, and a datastore whose disk is not plugged in.
func TestNamespacesRolesAndUnplugged(t *testing.T) {
	admin, _ := adminAndCore(t)
	viewer, op := account(t, admin, "leser", "viewer"), account(t, admin, "bediener", "operator")
	if code, out := admin.do("POST", nsURL, map[string]string{"name": "frei"}, true); code != 200 {
		t.Fatalf("create: %d %v", code, out)
	}
	if code, out := viewer.do("GET", nsURL, nil, false); code != 200 || out["namespaces"] == nil {
		t.Fatalf("viewer list: %d %v", code, out)
	}
	for _, who := range []*client{viewer, op} {
		if code, _ := who.do("POST", nsURL, map[string]string{"name": "x"}, true); code != 403 {
			t.Errorf("create by a non-admin: %d", code)
		}
		if code, _ := delNS(who, "frei"); code != 403 {
			t.Errorf("delete by a non-admin: %d", code)
		}
	}
	if m := nsList(t, admin); m["frei"] == nil || m["x"] != nil {
		t.Fatalf("after the refused calls: %v", m)
	}

	fake.Current.Local.SetMounted("usb-a", false)
	code, out := admin.do("GET", "/api/pbs/local/datastores/usb-a/namespaces", nil, false)
	if code != 200 || out["mounted"] != false {
		t.Fatalf("unplugged: %d %v", code, out)
	}
	if code, out := admin.do("POST", "/api/pbs/local/datastores/usb-a/namespaces", map[string]string{"name": "x"}, true); code != 409 || !strings.Contains(fmt.Sprint(out["error"]), "nicht eingehängt") {
		t.Fatalf("create on an unplugged disk: %d %v", code, out)
	}
	fake.Current.Local.SetMounted("usb-a", true)
	if code, out = admin.do("GET", "/api/pbs/local/datastores/usb-a/namespaces", nil, false); code != 200 || out["mounted"] != true {
		t.Fatalf("plugged in: %d %v", code, out)
	}
	b, _ := json.Marshal(out)
	if !strings.Contains(string(b), "Wechselplatten-Satz") {
		t.Errorf("the disk of the rotation set is not named: %s", b)
	}
}

// The public demo shows the namespaces but creates and deletes none.
func TestNamespacesInDemo(t *testing.T) {
	d := publicDemo(t)
	do := d.visitor("203.0.113.7")
	if code, b := do("POST", "/api/login", demoLogin); code != 200 {
		t.Fatalf("login: %d %s", code, b)
	}
	if code, b := do("GET", nsURL, nil); code != 200 || !strings.Contains(b, `"mounted":true`) {
		t.Fatalf("list: %d %s", code, b)
	}
	for _, m := range []string{"POST", "DELETE"} {
		if code, b := do(m, nsURL+"?ns=x", map[string]string{"name": "x"}); code != 403 || !strings.Contains(b, demoLocked) {
			t.Errorf("%s: %d %s", m, code, b)
		}
	}
}
