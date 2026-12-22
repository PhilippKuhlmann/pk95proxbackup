package core

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

// A pool whose status cannot be read once is still listed: its record stays. Only a pool that
// is no longer listed is forgotten.
func TestZPoolKeptOnFailedStatus(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	c := New(st, dir, "test", nil)
	id := "pbs:x//tank"
	if err := st.Put(KindZPool, id, ZPoolState{ID: id, Source: "pbs:x", Name: "tank", Health: "ONLINE", FirstSeen: 1}); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	listed := func(context.Context) ([]prox.ZPool, error) {
		return []prox.ZPool{{Name: "tank", Health: "ONLINE"}}, nil
	}
	broken := func(context.Context, string) (prox.ZPoolStatus, error) {
		return prox.ZPoolStatus{}, errors.New("timeout")
	}
	c.scanZPools(ctx, "pbs:x", "x", "", listed, broken, time.Now())
	var z ZPoolState
	if err := st.Get(KindZPool, id, &z); err != nil || z.FirstSeen != 1 {
		t.Fatalf("record lost after one failed status: %v %+v", err, z)
	}
	none := func(context.Context) ([]prox.ZPool, error) { return nil, nil }
	c.scanZPools(ctx, "pbs:x", "x", "", none, broken, time.Now())
	if err := st.Get(KindZPool, id, &z); err == nil {
		t.Fatal("a pool that is gone must be forgotten")
	}
}

// The reminder of an overdue set whose disks never got a copy does not say "vom noch nie".
func TestRemindNeverCopied(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	c := New(st, dir, "test", nil)
	r := Rotation{ID: "r", Name: "Satz"}
	rs := RotationState{Rotation: r, Overdue: true, Disks: []DiskState{{RotDisk: RotDisk{Label: "A"}}}}
	c.remind(r, rs, time.Date(2026, 12, 1, 10, 0, 0, 0, time.Local))
	evs, _ := st.Events(context.Background(), "", 0, 5)
	if len(evs) != 1 {
		t.Fatalf("events: %+v", evs)
	}
	if b := evs[0].Body; !strings.Contains(b, "noch nie gesichert") || strings.Contains(b, "vom noch nie") {
		t.Fatalf("text: %q", b)
	}
}
