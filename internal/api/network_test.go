package api_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/prox"
)

func flowsOf(t *testing.T, out map[string]any) []core.NetFlow {
	t.Helper()
	b, _ := json.Marshal(out["flows"])
	var list []core.NetFlow
	if err := json.Unmarshal(b, &list); err != nil {
		t.Fatal(err)
	}
	return list
}

func findFlow(list []core.NetFlow, from, to, port string) *core.NetFlow {
	for i, f := range list {
		if f.From == from && f.To == to && f.Port == port {
			return &list[i]
		}
	}
	return nil
}

func TestNetworkFlows(t *testing.T) {
	cl, c := setup(t)
	if code, out := cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); code != 200 {
		t.Fatalf("setup: %d %v", code, out)
	}
	ns := c.NotifySettings()
	ns.MailEnabled, ns.SMTPHost, ns.SMTPPort = true, "mail.example.org", 465
	ns.HookEnabled, ns.HookURL = true, "https://hooks.example.org/services/geheim"
	if err := c.St.SetSetting("notify", ns); err != nil {
		t.Fatal(err)
	}
	// The office server fetches copies from the appliance.
	office, _, err := c.PBS("buero")
	if err != nil {
		t.Fatal(err)
	}
	if err := office.Do(t.Context(), "POST", "/config/remote", prox.Params{"name": "zentrale", "host": "192.168.10.20", "auth-id": "x@pbs", "password": "x"}, nil); err != nil {
		t.Fatal(err)
	}
	if err := office.CreateJob(t.Context(), "sync", prox.Params{"id": "kopie", "store": "offsite", "remote": "zentrale", "remote-store": "backup"}); err != nil {
		t.Fatal(err)
	}

	code, out := cl.do("GET", "/api/network", nil, false)
	if code != 200 || len(out["problems"].([]any)) != 0 {
		t.Fatalf("list: %d %v", code, out["problems"])
	}
	list := flowsOf(t, out)
	const me, pve, pbs = "Diese Appliance", "Cluster Zuhause", "PBS Büro (extern)"
	for _, w := range []struct {
		from, to, port string
		optional       bool
	}{
		{"Browser", me, "443", false},
		{"Browser", me, "80", true},
		{me, pve, "22", false}, // host backup is on
		{pve, me, "8007", false},
		{pbs, me, "8007", false}, // the copy job: the target opens the connection
		{me, pbs, "22", true},    // no SSH set up
		{me, "Synology NAS", "2049", false},
		{me, "Mailserver", "465", false},
		{me, "Webhook", "443", false},
		{me, "GitHub", "443", false},
		{me, "DNS-Server", "53", false},
	} {
		f := findFlow(list, w.from, w.to, w.port)
		if f == nil {
			t.Errorf("missing: %s → %s %s", w.from, w.to, w.port)
		} else if f.Optional != w.optional || f.Status != "" {
			t.Errorf("%s → %s %s: optional %v, status %q", w.from, w.to, w.port, f.Optional, f.Status)
		}
	}
	if b, _ := json.Marshal(out); strings.Contains(string(b), "geheim") {
		t.Error("the path of the webhook is in the list")
	}

	c.NetDial = func(_ context.Context, addr string) error {
		if addr == "mail.example.org:465" {
			return errors.New("dial tcp: i/o timeout")
		}
		return nil
	}
	code, out = cl.do("POST", "/api/network/check", nil, true)
	if code != 200 {
		t.Fatalf("check: %d %v", code, out)
	}
	list = flowsOf(t, out)
	for _, w := range [][4]string{{me, "Mailserver", "465", "fail"}, {me, "Synology NAS", "2049", "ok"}, {pve, me, "8007", "ok"}, {pbs, me, "8007", "unknown"}, {"Browser", me, "443", "unknown"}} {
		f := findFlow(list, w[0], w[1], w[2])
		if f == nil || f.Status != w[3] || (w[3] != "ok") != (f.Note != "") {
			t.Errorf("%v: %+v", w, f)
		}
	}

	// A Proxmox VE that does not answer is named, its known connections stay.
	dead, _ := c.Cluster("cluster")
	dead.Port, dead.Peers = 1, nil
	if err := c.St.Put(core.KindPVE, "cluster", dead); err != nil {
		t.Fatal(err)
	}
	_, out = cl.do("GET", "/api/network", nil, false)
	if p := out["problems"].([]any); len(p) != 1 || !strings.HasPrefix(p[0].(string), pve) {
		t.Errorf("problems %v", p)
	}
	if findFlow(flowsOf(t, out), me, pve, "1") == nil {
		t.Error("connection to the unreachable Proxmox VE missing")
	}
}
