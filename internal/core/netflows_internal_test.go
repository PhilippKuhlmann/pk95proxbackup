package core

import (
	"context"
	"errors"
	"net"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"pk95proxbackup/internal/shares"
)

func TestAptHosts(t *testing.T) {
	dir := t.TempDir()
	for name, text := range map[string]string{
		"sources.list":                     "# deb http://alt.example.org/debian trixie main\ndeb [signed-by=/x] http://deb.debian.org/debian/ trixie main\n",
		"sources.list.d/pbs.sources":       "Types: deb\nURIs: http://download.proxmox.com/debian/pbs\nSuites: trixie\n",
		"sources.list.d/ent.sources":       "Types: deb\nURIs: https://enterprise.proxmox.com/debian/pbs\nEnabled: no\n\nTypes: deb\nURIs: https://mirror.example.org:8443/debian\n",
		"sources.list.d/old.sources.bak":   "URIs: http://nie.example.org/\n",
		"mirrors/debian-security.list":     "https://security.debian.org/debian-security\n",
		"preferences.d/not-a-source.list2": "http://nie.example.org/\n",
	} {
		f := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(f), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(f, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	want := map[int][]string{80: {"deb.debian.org", "download.proxmox.com"}, 443: {"security.debian.org"}, 8443: {"mirror.example.org"}}
	if got := aptHosts(dir); !reflect.DeepEqual(got, want) {
		t.Fatalf("hosts %v, want %v", got, want)
	}
}

func TestFlowShareTarget(t *testing.T) {
	c := &Core{}
	for _, x := range []struct {
		share shares.Share
		host  string
		port  string
	}{
		{shares.Share{Type: "nfs", Source: "192.168.10.5:/volume1/pbs"}, "192.168.10.5", "2049"},
		{shares.Share{Type: "nfs", Source: "[fd00::5]:/pbs"}, "fd00::5", "2049"},
		{shares.Share{Type: "cifs", Source: "//nas.local/backup/pbs"}, "nas.local", "445"},
		{shares.Share{Type: "cifs", Source: "//nas.local/backup", Options: "vers=3.0,port=4450"}, "nas.local", "4450"},
	} {
		f := c.flowShare(NetFlow{}, PBSServer{Local: true}, x.share)
		if f.ToAddrs[0] != x.host || f.Port != x.port {
			t.Errorf("%s: %v %s, want %s %s", x.share.Source, f.ToAddrs, f.Port, x.host, x.port)
		}
	}
}

// One closed address fails the connection; what cannot be tried is not reported as closed.
func TestJudgeProbes(t *testing.T) {
	p := []netProbe{{label: "a:1"}, {label: "b:1"}}
	no := errNoProbe("Nur mit SSH prüfbar.")
	refused := &net.OpError{Op: "dial", Err: errors.New("connect: connection refused")}
	for _, x := range []struct {
		errs   []error
		status string
		note   string
	}{
		{[]error{nil, nil}, "ok", ""},
		{[]error{no, no}, "unknown", "Nur mit SSH prüfbar."},
		{[]error{nil, no}, "unknown", "Nur mit SSH prüfbar."},
		{[]error{nil, refused}, "fail", "b:1: abgewiesen – dort läuft auf dem Port nichts, oder eine Firewall weist ab"},
		{[]error{context.DeadlineExceeded, nil}, "fail", "a:1: keine Antwort – meist blockt eine Firewall"},
	} {
		if s, n := judgeProbes(p, x.errs); s != x.status || n != x.note {
			t.Errorf("%v: %s %q, want %s %q", x.errs, s, n, x.status, x.note)
		}
	}
}
