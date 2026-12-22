package prox_test

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net"
	"net/http/httptest"
	"strconv"
	"testing"

	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/prox"
)

func startFakePBS(t *testing.T) (*fake.PBS, *prox.PBS) {
	t.Helper()
	srv := fake.NewPBS("pbs", 1<<40)
	ts := httptest.NewUnstartedServer(srv)
	ts.StartTLS()
	t.Cleanup(ts.Close)
	sum := sha256.Sum256(ts.Certificate().Raw)
	host, port, _ := net.SplitHostPort(ts.Listener.Addr().String())
	p, _ := strconv.Atoi(port)
	return srv, prox.NewPBS(host, p, prox.FormatFingerprint(fmt.Sprintf("%x", sum[:])), "root@pam", "secret")
}

// An update keeps the remote and can put port and comment back to their defaults.
func TestPutRemoteUpdatesInPlace(t *testing.T) {
	_, c := startFakePBS(t)
	ctx := context.Background()
	r := prox.Remote{Name: "src", Host: "10.0.0.1", Port: 8008, AuthID: "sync@pbs!t", Fingerprint: "aa:bb", Comment: "alt"}
	if err := c.PutRemote(ctx, r, "pw"); err != nil {
		t.Fatal(err)
	}
	r.Port, r.Comment, r.Host = 0, "", "10.0.0.2"
	if err := c.PutRemote(ctx, r, ""); err != nil {
		t.Fatal(err)
	}
	rs, err := c.Remotes(ctx)
	if err != nil || len(rs) != 1 {
		t.Fatalf("%v %v", rs, err)
	}
	got := rs[0]
	if got.Host != "10.0.0.2" || got.Port != 0 || got.Comment != "" || got.Fingerprint != "aa:bb" || got.AuthID != "sync@pbs!t" {
		t.Fatalf("remote after update: %+v", got)
	}
}

// PBS before 3.3 refuses sync-direction; the jobs are listed anyway.
func TestSyncJobsOnOldPBS(t *testing.T) {
	srv, c := startFakePBS(t)
	srv.AddStore("ds", "/mnt/ds", "", 1<<30, 0)
	ctx := context.Background()
	if err := c.CreateJob(ctx, "sync", prox.Params{"id": "j1", "store": "ds", "remote-store": "ds"}); err != nil {
		t.Fatal(err)
	}
	srv.SetLegacySync(true)
	jobs, err := c.Jobs(ctx, "sync")
	if err != nil || len(jobs) != 1 || jobs[0].ID != "j1" {
		t.Fatalf("%+v %v", jobs, err)
	}
}

// SMART values come from "raw"; an answer with only the deprecated "value" still works.
func TestSmartReadsRaw(t *testing.T) {
	srv, c := startFakePBS(t)
	ctx := context.Background()
	srv.SetSmart("sda", map[string]any{"status": "PASSED", "attributes": []map[string]any{
		{"id": 5, "name": "Reallocated_Sector_Ct", "value": "100", "raw": "7", "normalized": 100},
		{"id": 197, "name": "Current_Pending_Sector", "value": "3", "normalized": 100},
	}})
	r, err := c.Smart(ctx, "sda")
	if err != nil {
		t.Fatal(err)
	}
	if r.Reallocated != 7 || r.Pending != 3 {
		t.Fatalf("%+v", r)
	}
}
