package notify

import (
	"bufio"
	"context"
	"crypto/tls"
	"encoding/base64"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/smtp"
	"strings"
	"syscall"
	"testing"
	"time"
)

// smtpStub is a minimal SMTP server without STARTTLS, like an internal relay.
// It accepts one connection and records the credentials it was given.
type smtpStub struct {
	port  int
	auth  string // offered AUTH mechanisms, "" = no AUTH
	creds chan string
	// quitFail answers QUIT with an error (the mail was accepted before).
	quitFail bool
}

func newSMTPStub(t *testing.T, auth string) *smtpStub {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	st := &smtpStub{port: ln.Addr().(*net.TCPAddr).Port, auth: auth, creds: make(chan string, 1)}
	go func() {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
		r := bufio.NewReader(conn)
		say := func(s string) { _, _ = conn.Write([]byte(s + "\r\n")) }
		eof := false
		read := func() string {
			l, err := r.ReadString('\n')
			eof = err != nil
			return strings.TrimRight(l, "\r\n")
		}
		dec := func(s string) string { b, _ := base64.StdEncoding.DecodeString(s); return string(b) }
		say("220 relay ESMTP")
		for {
			line := read()
			cmd := strings.ToUpper(line)
			switch {
			case eof:
				return
			case strings.HasPrefix(cmd, "EHLO"):
				say("250-relay")
				if st.auth != "" {
					say("250-AUTH " + st.auth)
				}
				say("250 8BITMIME")
			case strings.HasPrefix(cmd, "AUTH PLAIN "):
				st.creds <- strings.ReplaceAll(dec(line[len("AUTH PLAIN "):]), "\x00", "|")
				say("235 ok")
			case cmd == "AUTH LOGIN":
				say("334 " + base64.StdEncoding.EncodeToString([]byte("Username:")))
				u := dec(read())
				say("334 " + base64.StdEncoding.EncodeToString([]byte("Password:")))
				st.creds <- "|" + u + "|" + dec(read())
				say("235 ok")
			case strings.HasPrefix(cmd, "MAIL"), strings.HasPrefix(cmd, "RCPT"):
				say("250 ok")
			case cmd == "DATA":
				say("354 go")
				for l := read(); l != "." && !eof; l = read() {
				}
				say("250 queued")
			case cmd == "QUIT" && st.quitFail:
				say("421 closing")
				return
			case cmd == "QUIT":
				say("221 bye")
				return
			default:
				say("502 unknown")
			}
		}
	}()
	return st
}

func (st *smtpStub) settings(sec string) Settings {
	return Settings{SMTPHost: "127.0.0.1", SMTPPort: st.port, SMTPSec: sec,
		SMTPUser: "pk95backup", SMTPPass: "geheim", MailFrom: "backup@example.org"}
}

var testMsg = Message{Severity: "info", Title: "Test", Body: "Hallo", Time: time.Unix(0, 0)}

// Security "none" logs in over the plain connection (PLAIN or LOGIN).
func TestMailLoginWithoutEncryption(t *testing.T) {
	for _, mechs := range []string{"PLAIN LOGIN", "LOGIN"} {
		st := newSMTPStub(t, mechs)
		if err := sendMail(context.Background(), st.settings("none"), testMsg, []string{"admin@example.org"}); err != nil {
			t.Fatalf("%s: %v", mechs, err)
		}
		if got := <-st.creds; got != "|pk95backup|geheim" {
			t.Errorf("%s: credentials %q", mechs, got)
		}
	}
}

// Go's PlainAuth refuses non-localhost servers without TLS ("unencrypted
// connection") – the reason mails failed on internal relays. The own PLAIN
// used for "none" must not.
func TestPlainAuthWithoutTLSForRemoteHost(t *testing.T) {
	si := &smtp.ServerInfo{Name: "mail.intern.example", TLS: false, Auth: []string{"PLAIN"}}
	if _, _, err := smtp.PlainAuth("", "u", "p", si.Name).Start(si); err == nil {
		t.Fatal("expected Go's PlainAuth to refuse an unencrypted connection")
	}
	if _, resp, err := (plainAuth{user: "u", pass: "p"}).Start(si); err != nil || string(resp) != "\x00u\x00p" {
		t.Fatalf("plainAuth: %q %v", resp, err)
	}
}

func TestMailErrorsExplainSetting(t *testing.T) {
	cases := []struct{ auth, sec, want string }{
		{"PLAIN", "starttls", "kein STARTTLS"},
		{"", "none", "keine Anmeldung"},
		{"CRAM-MD5", "none", "nur CRAM-MD5"},
	}
	for _, c := range cases {
		st := newSMTPStub(t, c.auth)
		err := sendMail(context.Background(), st.settings(c.sec), testMsg, []string{"admin@example.org"})
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("auth %q sec %s: got %v, want %q", c.auth, c.sec, err, c.want)
		}
	}
	// Without a user the relay takes the mail without AUTH.
	st := newSMTPStub(t, "")
	s := st.settings("none")
	s.SMTPUser, s.SMTPPass = "", ""
	if err := sendMail(context.Background(), s, testMsg, []string{"admin@example.org"}); err != nil {
		t.Fatal(err)
	}
}

// A mail the server accepted (250 after DATA) counts as delivered even if QUIT fails.
func TestMailAcceptedDespiteQuitError(t *testing.T) {
	st := newSMTPStub(t, "")
	st.quitFail = true
	s := st.settings("none")
	s.SMTPUser, s.SMTPPass = "", ""
	if err := sendMail(context.Background(), s, testMsg, []string{"admin@example.org"}); err != nil {
		t.Fatal(err)
	}
}

// A server that never answers holds a send only as long as the caller's context.
func TestMailHonoursContext(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		c, err := ln.Accept()
		if err == nil {
			time.Sleep(10 * time.Second)
			c.Close()
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	s := Settings{SMTPHost: "127.0.0.1", SMTPPort: ln.Addr().(*net.TCPAddr).Port, SMTPSec: "none", MailFrom: "a@example.org"}
	start := time.Now()
	if err := sendMail(ctx, s, testMsg, []string{"b@example.org"}); err == nil {
		t.Fatal("no error from a silent server")
	}
	if d := time.Since(start); d > 5*time.Second {
		t.Fatalf("context ignored: %v", d)
	}
}

// fakeDial lets the first n attempts fail with err, then connects for real.
func fakeDial(t *testing.T, n int, err error) *int {
	t.Helper()
	calls := 0
	orig, wait := mailDial, MailRetryWait
	MailRetryWait = 10 * time.Millisecond
	mailDial = func(ctx context.Context, sec, addr string, cfg *tls.Config) (net.Conn, error) {
		calls++
		if calls <= n {
			return nil, err
		}
		return orig(ctx, sec, addr, cfg)
	}
	t.Cleanup(func() { mailDial, MailRetryWait = orig, wait })
	return &calls
}

var dnsTimeout = &net.DNSError{Err: "i/o timeout", Name: "smtp.example.org", Server: "10.0.0.1:53", IsTimeout: true}

func plainStub(t *testing.T) Settings {
	s := newSMTPStub(t, "").settings("none")
	s.SMTPUser, s.SMTPPass = "", ""
	return s
}

// A DNS server that does not answer once does not cost a background message.
func TestMailRetriesPassingNetError(t *testing.T) {
	s := plainStub(t)
	calls := fakeDial(t, 1, dnsTimeout)
	if err := sendMail(WithRetry(context.Background()), s, testMsg, []string{"admin@example.org"}); err != nil {
		t.Fatal(err)
	}
	if *calls != 2 {
		t.Fatalf("%d attempts, want 2", *calls)
	}
}

// The second try is the last one, and its error says so.
func TestMailRetriesOnlyOnce(t *testing.T) {
	s := plainStub(t)
	calls := fakeDial(t, 5, syscall.ECONNREFUSED)
	err := sendMail(WithRetry(context.Background()), s, testMsg, []string{"admin@example.org"})
	if err == nil || !strings.Contains(err.Error(), "zweiten Versuch") {
		t.Fatalf("err = %v", err)
	}
	if *calls != 2 {
		t.Fatalf("%d attempts, want 2", *calls)
	}
}

// No second try for lasting errors, for sends someone waits for, or without time for it.
func TestMailNoRetry(t *testing.T) {
	short, cancel := context.WithTimeout(WithRetry(context.Background()), 5*time.Second)
	defer cancel()
	for name, c := range map[string]struct {
		ctx context.Context
		err error
	}{
		"unknown host":   {WithRetry(context.Background()), &net.DNSError{Err: "no such host", Name: "x.example.org", IsNotFound: true}},
		"certificate":    {WithRetry(context.Background()), errors.New("tls: failed to verify certificate")},
		"test message":   {context.Background(), dnsTimeout},
		"no time for it": {short, dnsTimeout},
	} {
		t.Run(name, func(t *testing.T) {
			s := plainStub(t)
			calls := fakeDial(t, 1, c.err)
			if err := sendMail(c.ctx, s, testMsg, []string{"admin@example.org"}); err == nil {
				t.Fatal("no error")
			}
			if *calls != 1 {
				t.Fatalf("%d attempts, want 1", *calls)
			}
		})
	}
}

// A mail server that hangs does not hold back the other channels.
func TestChannelsGoOutSideBySide(t *testing.T) {
	hookSeen := make(chan struct{}, 1)
	hook := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case hookSeen <- struct{}{}:
		default:
		}
	}))
	defer hook.Close()
	release := make(chan struct{})
	orig := mailDial
	mailDial = func(ctx context.Context, sec, addr string, cfg *tls.Config) (net.Conn, error) {
		<-release
		return nil, syscall.ECONNREFUSED
	}
	t.Cleanup(func() { mailDial = orig })
	s := Settings{MailEnabled: true, SMTPHost: "127.0.0.1", SMTPPort: 25, MailFrom: "a@example.org", MailTo: "b@example.org",
		HookEnabled: true, HookURL: hook.URL}
	done := make(chan map[string]error)
	go func() { done <- SendEach(context.Background(), s, testMsg) }()
	select {
	case <-hookSeen:
	case <-time.After(5 * time.Second):
		close(release)
		<-done
		t.Fatal("the hook waited for the mail")
	}
	close(release)
	res := <-done
	if res[ChannelHook] != nil || res[ChannelMail] == nil {
		t.Fatalf("res = %v", res)
	}
}
