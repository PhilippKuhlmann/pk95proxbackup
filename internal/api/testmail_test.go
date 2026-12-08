package api_test

import (
	"fmt"
	"strings"
	"testing"
)

// The test mail can go to an own address instead of the saved recipients.
func TestTestMailToOwnAddress(t *testing.T) {
	cl := login(t)
	sink := newSMTPSink(t)
	body := map[string]any{"notify": map[string]any{"mail_enabled": true, "smtp_host": "127.0.0.1", "smtp_port": sink.port,
		"smtp_security": "none", "mail_from": "backup@example.org", "mail_to": "chef@example.org, technik@example.org"}}

	if code, out := cl.do("POST", "/api/settings/test?status=ok&to=keine-adresse", body, true); code != 422 || fmt.Sprint(out["fields"]) == "map[]" {
		t.Fatalf("invalid address: %d %v", code, out)
	}
	off := map[string]any{"notify": map[string]any{"mail_enabled": false, "hook_enabled": true, "hook_url": "http://127.0.0.1:1/x"}}
	if code, out := cl.do("POST", "/api/settings/test?to=ich%40example.org", off, true); code != 422 {
		t.Fatalf("mail switched off: %d %v", code, out)
	}
	if code, out := cl.do("POST", "/api/settings/test?status=ok&to=ich%40example.org", body, true); code != 200 {
		t.Fatalf("test mail: %d %v", code, out)
	}
	sink.mu.Lock()
	defer sink.mu.Unlock()
	if len(sink.mails) != 1 || strings.Join(sink.mails[0].to, " ") != "ich@example.org" {
		t.Fatalf("mails %v, want one to ich@example.org only", sink.mails)
	}
	// Nothing failed: nothing to mark as fixed.
	if code, _ := cl.do("DELETE", "/api/settings/notify-failures/mail", nil, true); code != 404 {
		t.Fatalf("clear without failure: %d", code)
	}
}
