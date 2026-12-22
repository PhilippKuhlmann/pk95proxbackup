package notify

import (
	"bufio"
	"context"
	"encoding/base64"
	"net"
	"net/smtp"
	"strings"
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
