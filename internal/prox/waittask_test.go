package prox_test

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"pk95proxbackup/internal/prox"
)

// statusServer answers task status queries: the first down queries fail (an outage), then
// the task is stopped with exit ("" = it keeps running).
func statusServer(t *testing.T, down int32, exit string) (*prox.PVE, *atomic.Int32) {
	t.Helper()
	var calls atomic.Int32
	ts := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls.Add(1) <= down {
			http.Error(w, "proxy restarting", http.StatusServiceUnavailable)
			return
		}
		if exit == "" {
			fmt.Fprint(w, `{"data":{"status":"running"}}`)
			return
		}
		fmt.Fprintf(w, `{"data":{"status":"stopped","exitstatus":%q}}`, exit)
	}))
	ts.StartTLS()
	t.Cleanup(ts.Close)
	sum := sha256.Sum256(ts.Certificate().Raw)
	host, port, _ := net.SplitHostPort(ts.Listener.Addr().String())
	p, _ := strconv.Atoi(port)
	return prox.NewPVE(host, p, prox.FormatFingerprint(fmt.Sprintf("%x", sum[:])), "root@pam!t", "secret"), &calls
}

const upid = "UPID:pve1:00001234:00005678:6745A1B2:qmrestore:100:root@pam:"

// A status query that fails for a moment does not turn a restore into a failure.
func TestWaitTaskRidesOutShortOutage(t *testing.T) {
	pve, calls := statusServer(t, 2, "OK")
	if _, err := pve.WaitTask(context.Background(), upid, time.Minute); err != nil {
		t.Fatalf("short outage: %v (%d queries)", err, calls.Load())
	}
}

// A task that failed is a failure; a status that stays unreadable is no failure but unknown.
func TestWaitTaskFailedOrUnknown(t *testing.T) {
	pve, _ := statusServer(t, 0, "restore failed: no space left")
	_, err := pve.WaitTask(context.Background(), upid, time.Minute)
	if err == nil || errors.Is(err, prox.ErrTaskUnknown) {
		t.Fatalf("failed task: %v", err)
	}

	old := prox.TaskOutage
	prox.TaskOutage = 2 * time.Second
	t.Cleanup(func() { prox.TaskOutage = old })
	pve, _ = statusServer(t, 1000, "OK")
	start := time.Now()
	_, err = pve.WaitTask(context.Background(), upid, time.Minute)
	if !errors.Is(err, prox.ErrTaskUnknown) {
		t.Fatalf("unreadable status: %v", err)
	}
	if d := time.Since(start); d < 2*time.Second || d > 20*time.Second {
		t.Fatalf("gave up after %v", d)
	}
	// The time limit while it runs: unknown too.
	pve, _ = statusServer(t, 0, "")
	if _, err := pve.WaitTask(context.Background(), upid, 0); !errors.Is(err, prox.ErrTaskUnknown) {
		t.Fatalf("time limit: %v", err)
	}
}
