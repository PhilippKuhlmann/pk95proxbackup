package core_test

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"pk95proxbackup/internal/notify"
)

// A channel that stops delivering is reported once – in the log and over the channels
// that still work – stays visible until it delivers again, and then reports that.
func TestNotifyFailureReportedOnce(t *testing.T) {
	c := newCore(t)
	var mu sync.Mutex
	var hooks []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		hooks = append(hooks, string(b))
		mu.Unlock()
	}))
	defer srv.Close()
	ns := notify.Defaults()
	ns.MailEnabled, ns.SMTPHost, ns.SMTPPort, ns.SMTPSec = true, "127.0.0.1", 1, "none" // nothing listens
	ns.MailFrom, ns.MailTo = "backup@example.org", "admin@example.org"
	ns.HookEnabled, ns.HookKind, ns.HookURL = true, "json", srv.URL
	if err := c.St.SetSetting("notify", ns); err != nil {
		t.Fatal(err)
	}
	hookSaw := func(s string) bool {
		mu.Lock()
		defer mu.Unlock()
		for _, h := range hooks {
			if strings.Contains(h, s) {
				return true
			}
		}
		return false
	}
	waitFor := func(what string, ok func() bool) {
		t.Helper()
		for end := time.Now().Add(10 * time.Second); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
			if ok() {
				return
			}
		}
		t.Fatalf("timed out: %s", what)
	}
	titles := func() []string {
		evs, err := c.St.Events(context.Background(), "info", 0, 100)
		if err != nil {
			t.Fatal(err)
		}
		var out []string
		for _, e := range evs {
			if e.Source == "Benachrichtigungen" {
				out = append(out, e.Title)
			}
		}
		return out
	}

	c.Event("error", "Test", "Sicherung fehlgeschlagen: VM 100", "")
	waitFor("mail failure noted", func() bool { return len(c.NotifyFailures()) == 1 })
	waitFor("warning over the webhook", func() bool { return hookSaw("Benachrichtigung per E-Mail fehlgeschlagen") })
	f := c.NotifyFailures()[0]
	if f.Channel != notify.ChannelMail || f.Count != 1 || f.Error == "" || f.Since == 0 {
		t.Fatalf("failure: %+v", f)
	}

	c.Event("error", "Test", "Sicherung fehlgeschlagen: VM 101", "")
	waitFor("second failure counted", func() bool { fs := c.NotifyFailures(); return len(fs) == 1 && fs[0].Count == 2 })
	waitFor("second message over the webhook", func() bool { return hookSaw("VM 101") })
	if got := titles(); len(got) != 1 || got[0] != "Benachrichtigung per E-Mail fehlgeschlagen" {
		t.Fatalf("events about the channels: %v", got)
	}

	// Switched off, the channel is no problem to show.
	off := ns
	off.MailEnabled = false
	_ = c.St.SetSetting("notify", off)
	if fs := c.NotifyFailures(); len(fs) != 0 {
		t.Fatalf("switched-off channel still listed: %v", fs)
	}
	_ = c.St.SetSetting("notify", ns)

	// A test message that went out heals the channel; failed tests change nothing.
	c.NoteTestDelivery(map[string]error{notify.ChannelMail: io.EOF})
	if fs := c.NotifyFailures(); len(fs) != 1 || fs[0].Count != 2 {
		t.Fatalf("failed test changed the state: %v", fs)
	}
	c.NoteTestDelivery(map[string]error{notify.ChannelMail: nil})
	if fs := c.NotifyFailures(); len(fs) != 0 {
		t.Fatalf("still failing after a delivered test: %v", fs)
	}
	if got := titles(); len(got) != 2 || got[0] != "Benachrichtigung per E-Mail funktioniert wieder" {
		t.Fatalf("events about the channels: %v", got)
	}
}

// After fixing the cause the admin can mark the channel as fixed; it is logged who did.
func TestClearNotifyFailure(t *testing.T) {
	c := newCore(t)
	ns := notify.Defaults()
	ns.MailEnabled, ns.SMTPHost, ns.SMTPPort, ns.SMTPSec = true, "127.0.0.1", 1, "none" // nothing listens
	ns.MailFrom, ns.MailTo = "backup@example.org", "admin@example.org"
	if err := c.St.SetSetting("notify", ns); err != nil {
		t.Fatal(err)
	}
	if c.ClearNotifyFailure(notify.ChannelMail, "admin") {
		t.Fatal("cleared a channel that never failed")
	}
	c.Event("error", "Test", "Sicherung fehlgeschlagen: VM 100", "")
	noted := func() bool {
		evs, _ := c.St.Events(context.Background(), "info", 0, 10)
		return len(evs) > 0 && evs[0].Title == "Benachrichtigung per E-Mail fehlgeschlagen"
	}
	for end := time.Now().Add(10 * time.Second); !noted(); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("mail failure not noted")
		}
	}
	if !c.ClearNotifyFailure(notify.ChannelMail, "admin") || len(c.NotifyFailures()) != 0 {
		t.Fatalf("not cleared: %v", c.NotifyFailures())
	}
	evs, _ := c.St.Events(context.Background(), "info", 0, 10)
	if len(evs) == 0 || evs[0].Title != "Störung bei Benachrichtigung per E-Mail als behoben markiert" || !strings.Contains(evs[0].Body, "admin") {
		t.Fatalf("event: %+v", evs)
	}
}
