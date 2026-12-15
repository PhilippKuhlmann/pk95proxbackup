package app

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/api"
	"pk95proxbackup/internal/outbound"
)

// TestPublicDemo starts the whole program as the demo server does: ready without a setup, the
// background jobs run, nothing goes out, and nothing is left behind.
func TestPublicDemo(t *testing.T) {
	tmp, data := t.TempDir(), filepath.Join(t.TempDir(), "data")
	t.Setenv("TMPDIR", tmp)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := ln.Addr().String()
	ln.Close()
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	done := make(chan error, 1)
	// The redirect port would be taken by the address itself; the demo opens only one.
	go func() {
		done <- Run(ctx, Config{Version: "1.2.3", Listen: addr, HTTPPort: addr, DataDir: data, PublicDemo: true})
	}()

	jar, _ := cookiejar.New(nil)
	cl := &http.Client{Jar: jar, Timeout: 20 * time.Second}
	do := func(method, path, body string) (int, string) {
		req, _ := http.NewRequest(method, "http://"+addr+path, strings.NewReader(body))
		req.Header.Set("X-PK95", "1")
		resp, err := cl.Do(req)
		if err != nil {
			return 0, err.Error()
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}
	code := 0
	for i := 0; i < 100 && code != 200; i++ {
		select {
		case err := <-done:
			t.Fatalf("ended: %v", err)
		case <-time.After(100 * time.Millisecond):
		}
		code, _ = do("GET", "/api/session", "")
	}
	login, _ := json.Marshal(map[string]string{"username": api.DemoUser, "password": api.DemoPassword})
	if code, body := do("POST", "/api/login", string(login)); code != 200 {
		t.Fatalf("login: %d %s", code, body)
	}
	// The monitor has run: the overview knows all servers, the search for updates was answered.
	for i := 0; ; i++ {
		_, ov := do("GET", "/api/overview", "")
		_, up := do("GET", "/api/update", "")
		if strings.Contains(ov, "PBS Außenstelle") && strings.Contains(ov, "Proxmox-Cluster Musterstadt") && strings.Contains(up, `"latest":"1.2.3"`) {
			break
		}
		if i == 100 {
			t.Fatalf("not ready:\n%.500s\n%.500s", ov, up)
		}
		time.Sleep(100 * time.Millisecond)
	}
	if code, body := do("PUT", "/api/settings", "{}"); code != 403 || !strings.Contains(body, "In der Demo nicht möglich.") {
		t.Errorf("lock: %d %s", code, body)
	}
	if !outbound.Closed() {
		t.Error("the way out is open")
	}
	if r := outbound.Refused(); len(r) > 0 {
		t.Errorf("tried to get out: %v", r)
	}
	if e, _ := os.ReadDir(tmp); len(e) == 0 {
		t.Error("the data are not in the temporary directory")
	}

	stop()
	if err := <-done; err != nil {
		t.Fatalf("end: %v", err)
	}
	if _, err := os.Stat(data); !os.IsNotExist(err) {
		t.Errorf("the data directory was touched: %v", err)
	}
	if e, _ := os.ReadDir(tmp); len(e) != 0 {
		t.Errorf("left behind: %v", e)
	}
	if outbound.Closed() {
		t.Error("the way out stays closed")
	}
}
