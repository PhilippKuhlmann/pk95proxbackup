package notify

import (
	"context"
	"strings"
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
