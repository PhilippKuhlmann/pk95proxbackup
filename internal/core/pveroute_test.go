package core_test

import (
	"context"
	"strings"
	"testing"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

func pveCluster(t *testing.T, ov core.Overview) core.ClusterState {
	t.Helper()
	for _, cl := range ov.Clusters {
		if cl.ID == "cluster" {
			return cl
		}
	}
	t.Fatal("cluster missing")
	return core.ClusterState{}
}

// The cluster is entered with pve1. The appliance learns pve2 with its certificate, carries on
// over it while pve1 is down and goes back once pve1 answers again.
func TestPVEFailover(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pve := fake.Current.PVE
	defer pve.SetDown("pve1", false)
	defer pve.SetDown("pve2", false)

	if st := pveCluster(t, c.BuildOverview(ctx)); !st.Online || st.Via != "" {
		t.Fatalf("start: %+v", st)
	}
	cl, _ := c.Cluster("cluster")
	if len(cl.Peers) != 1 || cl.Peers[0].Node != "pve2" || cl.Peers[0].Fingerprint == "" || cl.PeersAt == 0 {
		t.Fatalf("learned nodes: %+v", cl.Peers)
	}

	pve.SetDown("pve1", true)
	st := pveCluster(t, c.BuildOverview(ctx))
	if !st.Online || st.Via != "pve2" || st.ViaWhy == "" || st.Guests == 0 {
		t.Fatalf("pve1 down: %+v", st)
	}
	if !strings.Contains(eventTitles(t, c), "Proxmox VE über Knoten pve2") || strings.Contains(eventTitles(t, c), "Proxmox VE nicht erreichbar") {
		t.Fatalf("events:\n%s", eventTitles(t, c))
	}
	// everything else of the appliance goes over pve2 now
	if g, err := c.PVEClient(cl).Guests(ctx); err != nil || len(g) == 0 {
		t.Fatalf("guests over pve2: %v", err)
	}

	pve.SetDown("pve2", true)
	if st := pveCluster(t, c.BuildOverview(ctx)); st.Online {
		t.Fatalf("all nodes down but online: %+v", st)
	}

	pve.SetDown("pve1", false)
	pve.SetDown("pve2", false)
	if st := pveCluster(t, c.BuildOverview(ctx)); !st.Online || st.Via != "" {
		t.Fatalf("pve1 back: %+v", st)
	}
	if node, _, _ := c.PVERoute("cluster"); node != "" || !strings.Contains(eventTitles(t, c), "Proxmox VE wieder über") {
		t.Fatalf("not back on pve1: %q\n%s", node, eventTitles(t, c))
	}

	// a node whose certificate does not match the learned one is not used
	cl, _ = c.Cluster("cluster")
	cl.Peers[0].Fingerprint = strings.Repeat("AB:", 31) + "AB"
	if err := c.St.Put(core.KindPVE, cl.ID, cl); err != nil {
		t.Fatal(err)
	}
	pve.SetDown("pve1", true)
	if st := pveCluster(t, c.BuildOverview(ctx)); st.Online || st.Via != "" {
		t.Fatalf("fallback with a foreign certificate: %+v", st)
	}
}
