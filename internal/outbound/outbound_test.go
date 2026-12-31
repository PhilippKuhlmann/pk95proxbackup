package outbound

import (
	"context"
	"errors"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

func TestClosed(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(204) }))
	defer srv.Close()
	addr := srv.Listener.Addr().String()
	ctx := context.Background()

	open := Close()
	defer open()
	// Not even this machine, and no name is resolved: refused before the lookup.
	for _, a := range []string{addr, "example.com:443", "192.0.2.10:22"} {
		if conn, err := Dial(ctx, time.Second, a); !errors.Is(err, ErrClosed) {
			t.Errorf("%s: %v %v", a, conn, err)
		}
	}
	if _, err := Client(time.Second).Get(srv.URL); !errors.Is(err, ErrClosed) {
		t.Errorf("http: %v", err)
	}
	if _, err := Command(ctx, "true"); !errors.Is(err, ErrClosed) {
		t.Errorf("exec: %v", err)
	}
	if got := strings.Join(Refused(), ","); got != "tcp "+addr+",tcp example.com:443,tcp 192.0.2.10:22,tcp "+addr+",exec true" {
		t.Errorf("refused: %s", got)
	}
	// A routed address reaches the simulated server; the same name does not allow a process.
	Route("192.0.2.10:80", addr)
	resp, err := Client(time.Second).Get("http://192.0.2.10/")
	if err != nil || resp.StatusCode != 204 {
		t.Fatalf("routed: %v", err)
	}
	resp.Body.Close()

	open()
	Route("192.0.2.10:80", addr) // without effect while open
	conn, err := Dial(ctx, time.Second, addr)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	conn.Close()
}

// TestOnlyWayOut: no other file of the program dials or starts a process on its own, so the
// public demo cannot reach anything (tests and the incoming servers aside).
func TestOnlyWayOut(t *testing.T) {
	banned := regexp.MustCompile(`\b(net\.Dial\w*|net\.Resolver|net\.DefaultResolver|net\.Lookup\w+|tls\.Dial\w*|tls\.Dialer|ssh\.Dial|smtp\.(Dial|SendMail)|exec\.Command\w*|os\.StartProcess|http\.(Get|Post|PostForm|Head|DefaultClient|DefaultTransport)\b|http\.(Client|Transport)\{)`)
	for code, want := range map[string]bool{"http.Head(u)": true, "http.Get(u)": true, "http.DefaultTransport.(*http.Transport)": true, "http.Header{}": false} {
		if banned.MatchString(code) != want {
			t.Fatalf("%s: banned %v", code, !want)
		}
	}
	allowed := map[string][]string{
		// finds the own address by the routing table; a UDP socket that sends nothing
		"internal/core/local.go": {`net.Dial("udp", "192.0.2.1:9")`},
		// their transport dials through this package
		"internal/prox/client.go":       {"http.Client{", "http.Transport{"},
		"internal/fake/system.go":       {"DialContext: outbound.DialContext("},
		"internal/outbound/outbound.go": {""},
	}
	root := "../.."
	err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, p)
		rel = filepath.ToSlash(rel)
		if d.IsDir() {
			if rel == "data" || rel == ".claude" || rel == ".git" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(rel, ".go") || strings.HasSuffix(rel, "_test.go") {
			return nil
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
	lines:
		for i, line := range strings.Split(string(b), "\n") {
			code, _, _ := strings.Cut(line, " // ")
			if strings.HasPrefix(strings.TrimSpace(code), "//") || !banned.MatchString(code) {
				continue
			}
			for _, ok := range allowed[rel] {
				if strings.Contains(code, ok) {
					continue lines
				}
			}
			t.Errorf("%s:%d goes out past package outbound: %s", rel, i+1, strings.TrimSpace(line))
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
