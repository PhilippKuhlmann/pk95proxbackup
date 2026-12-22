package core_test

import (
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"pk95proxbackup/internal/core"
)

// stageRestore lays out a data folder with the current files ("alt") and a staged restore
// ("neu") as RestoreConfig leaves it.
func stageRestore(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	write := func(p, s string) {
		if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	for _, f := range []string{"pk95proxbackup.db", "pk95proxbackup.db-wal", "ssh_ed25519", "cert.pem", "key.pem"} {
		write(filepath.Join(dir, f), "alt")
	}
	write(filepath.Join(dir, "before-restore.db"), "älter")
	for _, f := range []string{"pk95proxbackup.db", "ssh_ed25519", "cert.pem", "key.pem"} {
		write(filepath.Join(dir, "restore-staging", "data", f), "neu")
	}
	write(filepath.Join(dir, "restore-staging", "READY"), `{"host":"x"}`)
	return dir
}

func readOr(dir, f string) string {
	b, err := os.ReadFile(filepath.Join(dir, f))
	if err != nil {
		return "-"
	}
	return string(b)
}

// state is what a start finds: either the whole restore or the whole previous state.
func checkState(t *testing.T, dir, when string) {
	t.Helper()
	db, key, cert, wal := readOr(dir, "pk95proxbackup.db"), readOr(dir, "ssh_ed25519"), readOr(dir, "cert.pem"), readOr(dir, "pk95proxbackup.db-wal")
	switch {
	case db == "neu" && key == "neu" && cert == "neu" && wal == "-":
		if readOr(dir, "before-restore.db") != "alt" || readOr(dir, "before-restore.db-wal") != "alt" {
			t.Fatalf("%s: previous database not kept: %q %q", when, readOr(dir, "before-restore.db"), readOr(dir, "before-restore.db-wal"))
		}
	case db == "alt" && key == "alt" && cert == "alt" && wal == "alt":
	default:
		t.Fatalf("%s: half a restore: db %q key %q cert %q wal %q", when, db, key, cert, wal)
	}
	if _, err := os.Stat(filepath.Join(dir, "restore-staging", "READY")); err == nil {
		t.Fatalf("%s: restore still pending", when)
	}
}

// An interruption at any step of swapping in a restored configuration: the next start
// finishes the restore or keeps the previous state – never an empty or half database.
func TestStagedRestoreSurvivesInterruption(t *testing.T) {
	t.Cleanup(func() { core.SetRestoreRename(nil) })
	for crashAt := 1; crashAt <= 12; crashAt++ {
		dir := stageRestore(t)
		n := 0
		core.SetRestoreRename(func(a, b string) error {
			n++
			if n == crashAt {
				panic("power loss")
			}
			return os.Rename(a, b)
		})
		func() {
			defer func() { _ = recover() }()
			_ = core.ApplyStagedRestore(dir)
		}()
		core.SetRestoreRename(nil)
		if err := core.ApplyStagedRestore(dir); err != nil {
			t.Fatalf("crash at rename %d: start: %v", crashAt, err)
		}
		checkState(t, dir, "crash at rename "+strconv.Itoa(crashAt))
		if crashAt > n { // no crash happened: every step was covered
			break
		}
	}
	// A rename that keeps failing: the previous state comes back.
	dir := stageRestore(t)
	n := 0
	core.SetRestoreRename(func(a, b string) error {
		if n++; n == 7 {
			return errors.New("read-only file system")
		}
		return os.Rename(a, b)
	})
	if err := core.ApplyStagedRestore(dir); err == nil {
		t.Fatal("a failed swap must say so")
	}
	core.SetRestoreRename(nil)
	if err := core.ApplyStagedRestore(dir); err != nil {
		t.Fatal(err)
	}
	if readOr(dir, "pk95proxbackup.db") != "alt" || readOr(dir, "ssh_ed25519") != "alt" {
		t.Fatalf("not rolled back: db %q key %q", readOr(dir, "pk95proxbackup.db"), readOr(dir, "ssh_ed25519"))
	}
}

// A start after the old swap stopped between the database and the other files (database
// already restored, key still staged) does not end without a database.
func TestStagedRestoreResumesHalfSwap(t *testing.T) {
	dir := stageRestore(t)
	for _, suf := range []string{"", "-wal"} {
		_ = os.Remove(filepath.Join(dir, "before-restore.db"+suf))
		if err := os.Rename(filepath.Join(dir, "pk95proxbackup.db"+suf), filepath.Join(dir, "before-restore.db"+suf)); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Rename(filepath.Join(dir, "restore-staging", "data", "pk95proxbackup.db"), filepath.Join(dir, "pk95proxbackup.db")); err != nil {
		t.Fatal(err)
	}
	_ = core.ApplyStagedRestore(dir)
	if db := readOr(dir, "pk95proxbackup.db"); db != "neu" && db != "alt" {
		t.Fatalf("database after the start: %q", db)
	}
}
