package core

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"pk95proxbackup/internal/prox"
)

// The folder check before a disk is cleaned up runs as it does on the server, with findmnt
// standing in (mounting needs root): PBS 4 binds the datastore folder of the disk to
// /mnt/datastore/<name>, older setups mount the whole disk there. Both are the real datastore;
// a link in either place is not. The script needs GNU realpath and stat, so Linux only.
func TestStoreDirScript(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("needs GNU realpath and stat")
	}
	bin := t.TempDir()
	stub := "#!/bin/sh\ncase \"$*\" in *--mountpoint*) exit 0;; esac\nexit 0\n"
	if err := os.WriteFile(filepath.Join(bin, "findmnt"), []byte(stub), 0o755); err != nil {
		t.Fatal(err)
	}
	run := func(mp, rel string) (string, error) {
		cmd := exec.Command("sh", "-c", storeDirScript, "sh", mp, rel)
		cmd.Env = append(os.Environ(), "PATH="+bin+":"+os.Getenv("PATH"))
		out, err := cmd.CombinedOutput()
		return strings.TrimSpace(string(out)), err
	}
	mkdir := func(p string) {
		if err := os.MkdirAll(p, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	base, _ := filepath.EvalSymlinks(t.TempDir())

	// PBS 4: the mount point is the datastore, its folder name on the disk is not below it
	bound := filepath.Join(base, "bound", "usb-usb2")
	mkdir(filepath.Join(bound, ".chunks", "0000"))
	mkdir(filepath.Join(bound, "vm", "100"))
	if out, err := run(bound, "usb-usb2"); err != nil {
		t.Fatalf("bind-mounted datastore refused: %v %q", err, out)
	}
	// whole disk at the mount point, the datastore is its folder
	whole := filepath.Join(base, "whole", "usb-usb1")
	mkdir(filepath.Join(whole, "usb-usb1", ".chunks", "0000"))
	if out, err := run(whole, "usb-usb1"); err != nil {
		t.Fatalf("datastore folder on a mounted disk refused: %v %q", err, out)
	}
	// a link instead of the folder, or for the chunk store, is refused
	other := filepath.Join(base, "other")
	mkdir(filepath.Join(other, ".chunks"))
	linked := filepath.Join(base, "linked", "usb-x")
	mkdir(linked)
	if err := os.Symlink(other, filepath.Join(linked, "usb-x")); err != nil {
		t.Fatal(err)
	}
	if out, err := run(linked, "usb-x"); err == nil || !strings.Contains(out, "Verweis") {
		t.Fatalf("linked datastore folder accepted: %v %q", err, out)
	}
	chunks := filepath.Join(base, "chunks", "usb-y")
	mkdir(chunks)
	if err := os.Symlink(filepath.Join(other, ".chunks"), filepath.Join(chunks, ".chunks")); err != nil {
		t.Fatal(err)
	}
	if out, err := run(chunks, "usb-y"); err == nil || !strings.Contains(out, "Verweis") {
		t.Fatalf("linked chunk store accepted: %v %q", err, out)
	}
	// a link inside the backup tree is refused as before
	mkdir(filepath.Join(bound, "ct"))
	if err := os.Symlink(other, filepath.Join(bound, "ct", "200")); err != nil {
		t.Fatal(err)
	}
	if out, err := run(bound, "usb-usb2"); err == nil || !strings.Contains(out, "Verweis im Datastore") {
		t.Fatalf("link in the backup tree accepted: %v %q", err, out)
	}
}

// The space measurement and the folder check look at the same place: the mount point for a
// removable datastore, the configured path for any other.
func TestStoreRoot(t *testing.T) {
	if got := storeRoot(prox.DatastoreConfig{Name: "usb-usb2", Path: "usb-usb2", BackingDevice: "fd04e77c"}); got != "/mnt/datastore/usb-usb2" {
		t.Fatalf("removable: %q", got)
	}
	if got := storeRoot(prox.DatastoreConfig{Name: "local", Path: "/mnt/datastore/local"}); got != "/mnt/datastore/local" {
		t.Fatalf("fixed: %q", got)
	}
}
