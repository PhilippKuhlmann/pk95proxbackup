package notify

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"unicode/utf8"
)

// Webhook errors land in the event log every account reads: no token, no URL.
func TestHookErrorHidesSecrets(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for _, kind := range []string{"gotify", "ntfy", "webhook"} {
		s := Settings{HookEnabled: true, HookKind: kind, HookURL: "http://127.0.0.1:1/geheim-pfad-123/message", HookToken: "Token+Geheim/42"}
		err := sendHook(ctx, s, Message{Title: "t", Severity: "info"})
		if err == nil {
			t.Fatalf("%s: no error", kind)
		}
		for _, secret := range []string{"Token+Geheim/42", "Token%2BGeheim%2F42", "geheim-pfad-123"} {
			if strings.Contains(err.Error(), secret) {
				t.Fatalf("%s: error shows %q: %v", kind, secret, err)
			}
		}
	}
}

// Parts of the webhook URL that a server echoes alone are hidden too; short secrets only
// where they stand alone.
func TestRedact(t *testing.T) {
	sec := urlSecrets("https://ntfy.example.org/backup-alarm-x7?auth=k3y")
	got := redact("HTTP 403 topic backup-alarm-x7 denied, key k3y, k3yboard", append(sec, "ab")...)
	if strings.Contains(got, "backup-alarm-x7") || strings.Contains(got, " k3y,") || !strings.Contains(got, "k3yboard") {
		t.Fatalf("got %q", got)
	}
	if got := redact("about ab.", "ab"); got != "about …." {
		t.Fatalf("got %q", got)
	}
}

func TestHookTextCutsAtCharacter(t *testing.T) {
	m := Message{Title: "t", Severity: "info", Body: strings.Repeat("ä", 3000)}
	if txt := hookText(m); !utf8.ValidString(txt) {
		t.Fatal("hook text cut inside a character")
	}
}

func TestMimeHeaderNoLineBreak(t *testing.T) {
	for _, in := range []string{"a\r\nBcc: x@example.org", "ä\r\nBcc: x@example.org"} {
		if h := mimeHeader(in); strings.ContainsAny(h, "\r\n") {
			t.Fatalf("%q -> %q", in, h)
		}
	}
}

// Gotify: an unreachable server; the error does not show the token.
func TestGotifyUnreachableHidesToken(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	s := Settings{HookEnabled: true, HookKind: "gotify", HookURL: "http://127.0.0.1:1/message", HookToken: "AbCdEf.GotifyKey"}
	err := sendHook(ctx, s, Message{Title: "t", Severity: "info"})
	if err == nil || strings.Contains(err.Error(), "GotifyKey") || strings.Contains(err.Error(), "127.0.0.1:1/message") {
		t.Fatalf("error: %v", err)
	}
}

// Gotify gets its token in the header X-Gotify-Key, never in the URL.
func TestGotifyTokenInHeader(t *testing.T) {
	var key, query string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key, query = r.Header.Get("X-Gotify-Key"), r.URL.RawQuery
	}))
	defer srv.Close()
	s := Settings{HookEnabled: true, HookKind: "gotify", HookURL: srv.URL + "/message", HookToken: "AbCdEf.GotifyKey"}
	if err := sendHook(context.Background(), s, Message{Title: "t", Severity: "info"}); err != nil {
		t.Fatal(err)
	}
	if key != "AbCdEf.GotifyKey" || strings.Contains(query, "GotifyKey") {
		t.Fatalf("header %q, query %q", key, query)
	}
}

// A redirect is not followed: neither token nor message go to the other address, and the
// error names the target without its path and query.
func TestHookDoesNotFollowRedirect(t *testing.T) {
	var reached atomic.Int32
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { reached.Add(1) }))
	defer other.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL+"/sammeln?token=fremd-geheim", http.StatusTemporaryRedirect)
	}))
	defer srv.Close()
	for _, kind := range []string{"gotify", "ntfy", "json"} {
		s := Settings{HookEnabled: true, HookKind: kind, HookURL: srv.URL + "/message", HookToken: "AbCdEf.GotifyKey"}
		err := sendHook(context.Background(), s, Message{Title: "t", Severity: "info"})
		if err == nil || !strings.Contains(err.Error(), "Weiterleitung") || strings.Contains(err.Error(), "fremd-geheim") || strings.Contains(err.Error(), "GotifyKey") {
			t.Fatalf("%s: %v", kind, err)
		}
	}
	if n := reached.Load(); n != 0 {
		t.Fatalf("redirect followed %d times", n)
	}
}
