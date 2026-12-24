package core

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// The folder check before a disk is cleaned up (or backed up onto) runs as it does on the
// server, with findmnt standing in, since mounting needs root. Each mount on the mount point
// must be the datastore's own disk (UUID) and either its folder bound there by PBS 4 or the
// whole disk; anything else is refused, whatever the folders on the disk look like. The script
// needs GNU realpath and stat, so Linux only.
func TestStoreDirScript(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("needs GNU realpath and stat")
	}
	bin := t.TempDir()
	stub := "#!/bin/sh\ncase \"$*\" in *UUID,FSROOT*) [ -z \"$PK95_MOUNTS\" ] || printf '%s\\n' \"$PK95_MOUNTS\";; esac\nexit 0\n"
	if err := os.WriteFile(filepath.Join(bin, "findmnt"), []byte(stub), 0o755); err != nil {
		t.Fatal(err)
	}
	const uuid = "0f1e2d3c-4b5a-4968-8776-655443322110"
	run := func(mounts, mp, rel string) (string, error) {
		cmd := exec.Command("sh", "-c", storeDirScript, "sh", mp, rel, uuid, findmntEscape("/"+rel))
		cmd.Env = append(os.Environ(), "PATH="+bin+":"+os.Getenv("PATH"), "PK95_MOUNTS="+mounts)
		out, err := cmd.CombinedOutput()
		return strings.TrimSpace(string(out)), err
	}
	mkdir := func(p string) {
		if err := os.MkdirAll(p, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	link := func(to, at string) {
		if err := os.Symlink(to, at); err != nil {
			t.Fatal(err)
		}
	}
	base, _ := filepath.EvalSymlinks(t.TempDir())
	ok := func(name, mounts, mp, rel, dir string) {
		t.Helper()
		out, err := run(mounts, mp, rel)
		if err != nil || out != "PK95-DIR "+dir {
			t.Fatalf("%s: refused: %v %q", name, err, out)
		}
	}
	refused := func(name, mounts, mp, rel, why string) {
		t.Helper()
		out, err := run(mounts, mp, rel)
		if err == nil || !strings.Contains(out, why) {
			t.Fatalf("%s: accepted or wrong reason: %v %q", name, err, out)
		}
	}

	// PBS 4: the datastore folder of the disk is bound to the mount point
	bound := filepath.Join(base, "bound", "usb-b")
	mkdir(filepath.Join(bound, ".chunks", "0000"))
	mkdir(filepath.Join(bound, "vm", "100"))
	ok("bound folder", uuid+" /usb-b", bound, "usb-b", bound)
	ok("UUID in capitals", strings.ToUpper(uuid)+" /usb-b", bound, "usb-b", bound)
	// the whole disk at the mount point: the datastore is its folder
	whole := filepath.Join(base, "whole", "usb-w")
	mkdir(filepath.Join(whole, "usb-w", ".chunks", "0000"))
	ok("whole disk", uuid+" /", whole, "usb-w", filepath.Join(whole, "usb-w"))
	// a folder name with a space, as findmnt -r writes it
	spaced := filepath.Join(base, "spaced", "usb-s")
	mkdir(filepath.Join(spaced, ".chunks"))
	ok("name with a space", uuid+` /usb\x20daten`, spaced, "usb daten", spaced)

	// what PBS bound comes from elsewhere: refused, even though the folder looks like a datastore
	refused("other disk", "11111111-2222-4333-8444-555555555555 /usb-b", bound, "usb-b", "andere Platte")
	refused("other folder of the disk", uuid+" /backup", bound, "usb-b", "anderer Ordner")
	refused("stacked, one wrong", uuid+" /usb-b\n"+uuid+" /backup", bound, "usb-b", "anderer Ordner")
	refused("stacked, disk and folder", uuid+" /usb-b\n"+uuid+" /", bound, "usb-b", "mehrfach")
	refused("not mounted", "", bound, "usb-b", "nicht eingehängt")
	refused("no UUID", " /usb-b", bound, "usb-b", "nicht lesbar")

	// whole disk: links where the datastore should be are refused as before
	other := filepath.Join(base, "other")
	mkdir(filepath.Join(other, ".chunks"))
	linked := filepath.Join(base, "linked", "usb-l")
	mkdir(linked)
	link(other, filepath.Join(linked, "usb-l"))
	refused("linked datastore folder", uuid+" /", linked, "usb-l", "Verweis")
	chunks := filepath.Join(base, "chunks", "usb-c")
	mkdir(chunks)
	link(filepath.Join(other, ".chunks"), filepath.Join(chunks, ".chunks"))
	refused("linked chunk store", uuid+" /usb-c", chunks, "usb-c", "Verweis")
	mkdir(filepath.Join(bound, "ct"))
	link(other, filepath.Join(bound, "ct", "200"))
	refused("link in the backup tree", uuid+" /usb-b", bound, "usb-b", "Verweis im Datastore")
}

// The bound folder is compared in the form findmnt -r writes it.
func TestFindmntEscape(t *testing.T) {
	if got := findmntEscape("/usb daten\\x"); got != `/usb\x20daten\x5cx` {
		t.Fatalf("%q", got)
	}
	if got := findmntEscape("/usb-usb2"); got != "/usb-usb2" {
		t.Fatalf("%q", got)
	}
}
