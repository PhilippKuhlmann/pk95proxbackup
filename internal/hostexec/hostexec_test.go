package hostexec

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

// A link planted where a temporary file could go, or in place of the directory, is never
// followed: the file it points to stays as it was.
func TestLocalWriteFileFollowsNoLink(t *testing.T) {
	dir := t.TempDir()
	victim := filepath.Join(dir, "victim")
	if err := os.WriteFile(victim, []byte("unverändert"), 0o600); err != nil {
		t.Fatal(err)
	}
	conf := filepath.Join(dir, "conf")
	_ = os.Mkdir(conf, 0o700)
	target := filepath.Join(conf, "user.cfg")
	_ = os.Symlink(victim, target+".tmp")
	if err := (Local{}).WriteFile(context.Background(), target, []byte("neu"), 0o640); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(victim); string(b) != "unverändert" {
		t.Fatalf("link followed: %q", b)
	}
	if b, _ := os.ReadFile(target); string(b) != "neu" {
		t.Fatalf("file: %q", b)
	}
	if fi, _ := os.Stat(target); fi.Mode().Perm() != 0o640 {
		t.Fatalf("mode %v", fi.Mode())
	}
	// a directory replaced by a link is refused
	linked := filepath.Join(dir, "linked")
	_ = os.Symlink(dir, linked)
	if err := (Local{}).WriteFile(context.Background(), filepath.Join(linked, "x"), []byte("x"), 0o600); err == nil {
		t.Fatal("wrote through a linked directory")
	}
}
