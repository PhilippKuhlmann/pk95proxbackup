package core_test

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

// waitLocalPBS follows an installation or removal until it ends.
func waitLocalPBS(t *testing.T, c *core.Core) core.LocalPBSOp {
	t.Helper()
	ctx := context.Background()
	for i := 0; i < 300; i++ {
		if op := c.LocalPBSStatus(ctx); op.State != "running" {
			return op
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("installation or removal does not end")
	return core.LocalPBSOp{}
}

// The Backup Server of the appliance can only be taken away when nothing uses it any more and
// the host name is typed; afterwards it can be installed again and is registered by itself.
func TestLocalPBSRemoveAndInstall(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	oldDur, oldPoll := fake.UpgradeDuration, core.LocalPBSPoll
	fake.UpgradeDuration, core.LocalPBSPoll = 100*time.Millisecond, 20*time.Millisecond
	defer func() { fake.UpgradeDuration, core.LocalPBSPoll = oldDur, oldPoll }()

	chk, err := c.LocalPBSRemovalCheck(ctx)
	if err != nil {
		t.Fatal(err)
	}
	all := ""
	for _, b := range chk.Blockers {
		all += b.What + "\n"
	}
	for _, want := range []string{"Freigabe", "Wechselplatten-Satz", "Speicher „pbs-appliance“"} {
		if !strings.Contains(all, want) {
			t.Errorf("blocker %q missing:\n%s", want, all)
		}
	}
	if len(chk.Stores) == 0 || chk.Snapshots == 0 {
		t.Errorf("what would be lost: %+v", chk)
	}
	if _, err := c.StartLocalPBSRemoval(ctx, "admin", chk.Confirm); err == nil || !strings.Contains(err.Error(), "Noch in Gebrauch") {
		t.Fatalf("removal while in use: %v", err)
	}

	// take away everything that uses it
	shs, _ := c.Shares()
	for _, x := range shs {
		_ = c.St.Delete(core.KindShare, x.ID)
	}
	rots, _ := c.Rotations()
	for _, x := range rots {
		_ = c.St.Delete(core.KindRotation, x.ID)
	}
	archs, _ := c.Archives()
	for _, x := range archs {
		_ = c.St.Delete(core.KindArchive, x.ID)
	}
	plans, _ := c.RestoreTestPlans()
	for _, x := range plans {
		_ = c.St.Delete(core.KindRTPlan, x.ID)
	}
	fake.Current.PVE.RemoveStorage("pbs-appliance")
	chk, err = c.LocalPBSRemovalCheck(ctx)
	if err != nil || len(chk.Blockers) > 0 {
		t.Fatalf("still in use: %v %+v", err, chk.Blockers)
	}
	if host, _ := os.Hostname(); chk.Confirm != host {
		t.Fatalf("confirm word %q", chk.Confirm)
	}
	if _, err := c.StartLocalPBSRemoval(ctx, "admin", "falsch"); err == nil {
		t.Fatal("removed without the host name")
	}
	if _, err := c.StartLocalPBSRemoval(ctx, "admin", chk.Confirm); err != nil {
		t.Fatal(err)
	}
	if _, err := c.StartLocalPBSInstall(ctx, "admin"); err == nil {
		t.Fatal("second run while one runs")
	}
	if op := waitLocalPBS(t, c); op.State != "ok" || op.Action != "remove" || len(op.Log) == 0 {
		t.Fatalf("removal: %+v", op)
	}
	if v := c.LocalPBSState(ctx); v.Installed || v.CanInstall != "" {
		t.Fatalf("after the removal: %+v", v)
	}
	servers, _ := c.Servers()
	for _, s := range servers {
		if s.Local {
			t.Fatal("the removed server is still registered")
		}
	}

	// and back again
	if _, err := c.StartLocalPBSInstall(ctx, "admin"); err != nil {
		t.Fatal(err)
	}
	if op := waitLocalPBS(t, c); op.State != "ok" || op.Action != "install" || op.Error != "" {
		t.Fatalf("installation: %+v", op)
	}
	if v := c.LocalPBSState(ctx); !v.Installed || v.Server == "" {
		t.Fatalf("after the installation: %+v", v)
	}
	if _, err := c.StartLocalPBSInstall(ctx, "admin"); err == nil {
		t.Fatal("installed twice")
	}
}
