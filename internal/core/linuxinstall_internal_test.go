package core

import (
	"os/exec"
	"strings"
	"testing"
)

// The install script parses, carries the keyring checksum and writes the Proxmox client
// repository only for Debian 13 after checking that checksum.
func TestLinuxInstallScript(t *testing.T) {
	bash, err := exec.LookPath("bash")
	if err != nil {
		t.Skip("no bash")
	}
	if out, err := exec.Command(bash, "-n", "-c", linuxInstallScript).CombinedOutput(); err != nil {
		t.Fatalf("syntax: %v\n%s", err, out)
	}
	for _, want := range []string{
		proxmoxKeyringTrixieSHA256 + "  $tmp\" | sha256sum -c",
		"https://enterprise.proxmox.com/debian/proxmox-archive-keyring-trixie.gpg",
		`URIs: http://download.proxmox.com/debian/pbs-client\nSuites: trixie`,
		"Signed-By: %s",
	} {
		if !strings.Contains(linuxInstallScript, want) {
			t.Errorf("script lacks %q", want)
		}
	}
	// the checksum is checked before the keyring is put in place
	if strings.Index(linuxInstallScript, "sha256sum -c") > strings.Index(linuxInstallScript, `install -m 0644 "$tmp" "$key"`) {
		t.Error("keyring installed before its checksum is checked")
	}
}
