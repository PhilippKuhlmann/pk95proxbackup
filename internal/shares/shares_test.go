package shares

import (
	"context"
	"os"
	"strings"
	"testing"
)

func TestValidate(t *testing.T) {
	ok := Share{ID: "nas_1", Name: "NAS", Type: "nfs", Source: "192.168.1.5:/volume1/pbs"}
	if errs := ok.Validate(); len(errs) != 0 {
		t.Fatalf("valid nfs share rejected: %v", errs)
	}
	cifs := Share{ID: "smb", Name: "SMB", Type: "cifs", Source: `\\nas\backup`, Username: "u", Password: "p"}
	if errs := cifs.Validate(); len(errs) != 0 || cifs.Source != "//nas/backup" {
		t.Fatalf("windows path not normalized: %v %q", errs, cifs.Source)
	}
	for _, bad := range []Share{
		{ID: "Bad-Id", Name: "x", Type: "nfs", Source: "h:/x"},
		{ID: "ok", Name: "x", Type: "nfs", Source: "no-colon"},
		{ID: "ok", Name: "x", Type: "cifs", Source: "//h"},
		{ID: "ok", Name: "x", Type: "nfs", Source: "h:/x", Options: "a b"},
		{ID: "ok", Name: "x", Type: "cifs", Source: "//h/s", Password: "a\nb"},
		{ID: "ok", Name: "x", Type: "zfs", Source: "h:/x"},
		{ID: "ok", Name: "x", Type: "nfs", Source: "-oexec:/x"},
		{ID: "ok", Name: "x", Type: "cifs", Source: "//-h/s"},
		{ID: "ok", Name: "x", Type: "nfs", Source: `h:/x\`},
	} {
		if errs := bad.Validate(); len(errs) == 0 {
			t.Errorf("invalid share accepted: %+v", bad)
		}
	}
}

func TestUnit(t *testing.T) {
	s := Share{ID: "nas", Name: "NAS", Type: "cifs", Source: "//nas/pbs", Username: "u", Password: "p", Options: "vers=3.1.1"}
	u := s.Unit()
	for _, want := range []string{"Where=/mnt/pk95/nas", "What=//nas/pbs", "Type=cifs", "credentials=/etc/pk95proxbackup/cifs-nas.cred", "uid=34", "vers=3.1.1", "nofail"} {
		if !strings.Contains(u, want) {
			t.Errorf("unit misses %q:\n%s", want, u)
		}
	}
	if strings.Contains(u, "vers=3.0") {
		t.Error("default vers must not be added when the user set one")
	}
	if strings.Contains(u, "password") {
		t.Error("password must only be in the credentials file")
	}
	if s.UnitName() != "mnt-pk95-nas.mount" {
		t.Errorf("unit name %q", s.UnitName())
	}
}

// "%" is a systemd specifier and a trailing backslash continues the line: neither may
// change the unit.
func TestUnitEscapes(t *testing.T) {
	s := Share{ID: "nas", Name: `100% NAS \`, Type: "nfs", Source: "nas:/pbs%i"}
	u := s.Unit()
	if !strings.Contains(u, "Description=PK95 ProxBackup Freigabe 100%% NAS\n") {
		t.Errorf("description not escaped:\n%s", u)
	}
	if !strings.Contains(u, "What=nas:/pbs%%i\n") {
		t.Errorf("source not escaped:\n%s", u)
	}
}

type recRunner struct {
	files map[string]bool
	runs  [][]string
}

func (r *recRunner) Run(_ context.Context, name string, args ...string) (string, error) {
	r.runs = append(r.runs, append([]string{name}, args...))
	return "", nil
}
func (r *recRunner) WriteFile(_ context.Context, path string, _ []byte, _ os.FileMode) error {
	r.files[path] = true
	return nil
}
func (r *recRunner) RemoveFile(_ context.Context, path string) error {
	delete(r.files, path)
	return nil
}
func (r *recRunner) Describe() string { return "test" }

// A test of share "foo" never touches the credentials of a real share "test_foo".
func TestTestUsesOwnCredentials(t *testing.T) {
	r := &recRunner{files: map[string]bool{"/etc/pk95proxbackup/cifs-test_foo.cred": true}}
	s := Share{ID: "foo", Name: "x", Type: "cifs", Source: "//nas/s", Username: "u", Password: "p"}
	if err := Test(context.Background(), r, &s); err != nil {
		t.Fatal(err)
	}
	if !r.files["/etc/pk95proxbackup/cifs-test_foo.cred"] {
		t.Fatal("credentials of share test_foo removed")
	}
	for _, run := range r.runs {
		if run[0] == "mount" && !strings.Contains(strings.Join(run, " "), "credentials=/run/pk95proxbackup/test-foo.cred") {
			t.Fatalf("mount uses %v", run)
		}
	}
}
