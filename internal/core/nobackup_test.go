package core_test

import (
	"context"
	"strings"
	"testing"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/prox"
)

func clusterOf(t *testing.T, ov core.Overview) core.ClusterState {
	t.Helper()
	if len(ov.Clusters) != 1 {
		t.Fatalf("clusters: %+v", ov.Clusters)
	}
	return ov.Clusters[0]
}

// A guest marked as not backed up on purpose is not reported as "in no backup job" – at once
// on the overview, and grey in the chain.
func TestNoBackupMark(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	before := clusterOf(t, c.BuildOverview(ctx))
	if before.NotBackedUp == 0 {
		t.Fatal("the demo has guests in no job")
	}
	if err := c.SetNoBackup(ctx, before.ID, 999, true, "", "admin"); err == nil {
		t.Fatal("unknown guest marked")
	}
	if err := c.SetNoBackup(ctx, before.ID, 112, true, strings.Repeat("x", 201), "admin"); err == nil {
		t.Fatal("overlong reason taken")
	}
	if err := c.SetNoBackup(ctx, before.ID, 112, true, " Testsystem ", "admin"); err != nil {
		t.Fatal(err)
	}
	if st := clusterOf(t, c.CachedOverview(ctx)); st.NotBackedUp != before.NotBackedUp-1 || st.NoBackup != 1 {
		t.Fatalf("overview after marking: %d in no job, %d marked", st.NotBackedUp, st.NoBackup)
	}
	gs, _ := c.Coverage(ctx)
	g := guestOf(t, gs, 112)
	if g.NoBackup == nil || g.NoBackup.Note != "Testsystem" || g.NoBackup.By != "admin" || g.Chain.State != "none" || g.Chain.Backup.Note != "bewusst nicht gesichert" {
		t.Fatalf("marked guest: %+v %+v", g.NoBackup, g.Chain)
	}
	if sum := c.RefreshCoverage(ctx); strings.Contains(strings.Join(sum.Names, " "), "112 ") {
		t.Fatalf("marked guest counted: %+v", sum)
	}

	// taken away: reported again
	if err := c.SetNoBackup(ctx, before.ID, 112, false, "", "admin"); err != nil {
		t.Fatal(err)
	}
	if st := clusterOf(t, c.CachedOverview(ctx)); st.NotBackedUp != before.NotBackedUp || st.NoBackup != 0 {
		t.Fatalf("overview after taking the mark away: %+v", st)
	}
}

// A mark goes away when the guest comes into a job, and does not cover another guest that has
// the ID now.
func TestNoBackupMarkGoesAway(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	cl := clusterOf(t, c.BuildOverview(ctx)).ID
	if err := c.SetNoBackup(ctx, cl, 112, true, "", "admin"); err != nil {
		t.Fatal(err)
	}
	marks := c.NoBackups()
	m := marks[cl+"/112"]
	m.Name = "ein-anderer"
	marks[cl+"/112"] = m
	_ = c.St.SetSetting("nobackup", marks)
	gs, _ := c.Coverage(ctx)
	if g := guestOf(t, gs, 112); g.NoBackup != nil || g.Chain.Backup.State != "bad" {
		t.Fatalf("mark of another guest applied: %+v", g.Chain)
	}
	if len(c.NoBackups()) != 0 {
		t.Fatalf("stale mark kept: %v", c.NoBackups())
	}

	if err := c.SetNoBackup(ctx, cl, 112, true, "", "admin"); err != nil {
		t.Fatal(err)
	}
	fake.Current.PVE.AddJob(prox.BackupJob{ID: "backup-112", Schedule: "21:00", Storage: "pbs-appliance", VMID: "112"})
	gs, _ = c.Coverage(ctx)
	if g := guestOf(t, gs, 112); !g.InJob || g.NoBackup != nil {
		t.Fatalf("guest in a job: %+v", g)
	}
	if len(c.NoBackups()) != 0 {
		t.Fatalf("mark of a guest in a job kept: %v", c.NoBackups())
	}
}
