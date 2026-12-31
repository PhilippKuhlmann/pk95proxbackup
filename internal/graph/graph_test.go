package graph_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/graph"
)

func start(t *testing.T) (*fake.Microsoft, *graph.Client) {
	t.Helper()
	s := fake.NewMicrosoft()
	t.Cleanup(func() {
		s.Close()
		if len(s.Odd) > 0 {
			t.Errorf("unexpected requests: %v", s.Odd)
		}
	})
	return s, s.Client()
}

var app = graph.Account{Tenant: fake.MSTenant, App: fake.MSApp, Secret: fake.MSSecret, Mailbox: fake.MSMailbox}

func TestOnlyATenantIsATenant(t *testing.T) {
	for s, want := range map[string]bool{"11111111-2222-3333-4444-555555555555": true, "firma.onmicrosoft.com": true, "firma.de": true, "common": false, "": false, "../x": false, "a/b.de": false, "firma.de?x=1": false, "firma": false, "firma.de/": false} {
		if graph.Tenant(s, false) != want {
			t.Error(s)
		}
	}
	if !graph.Tenant("consumers", true) || graph.App("x") {
		t.Error("consumers")
	}
}

// A redirect must not take the secret of the app along.
func TestTheSecretFollowsNoRedirect(t *testing.T) {
	thief := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Error("somebody else was asked") }))
	defer thief.Close()
	there := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, thief.URL, http.StatusTemporaryRedirect)
	}))
	defer there.Close()
	c := graph.New()
	c.Login, c.API = there.URL, there.URL
	if err := c.Check(t.Context(), graph.Account{Tenant: "firma.de", App: "x", Secret: "geheim"}); err == nil || strings.Contains(err.Error(), "geheim") {
		t.Error(err)
	}
}

func files(m map[string]any) (names []string) {
	for _, a := range m["message"].(map[string]any)["attachments"].([]any) {
		names = append(names, a.(map[string]any)["name"].(string))
	}
	return names
}

func TestSend(t *testing.T) {
	s, c := start(t)
	m := graph.Mail{To: []string{"it@example.org", "chef@example.org"}, Subject: "Alles\r\nBcc: x", HTML: `<body><img src="cid:shot@pk95" alt="x"></body>`,
		Files: []graph.File{{Name: "shot.jpg", Type: "image/jpeg", Data: []byte("jpg"), ContentID: "shot@pk95"}, {Name: "bericht.pdf", Type: "application/pdf", Data: []byte("pdf")}}}
	if err := c.Send(t.Context(), app, m); err != nil {
		t.Fatal(err)
	}
	s.Expire() // the short token is not valid any more: a new one, and the mail goes out once
	if err := c.Send(t.Context(), app, m); err != nil || len(s.Sent) != 2 {
		t.Fatal(err, len(s.Sent))
	}
	sent := s.Sent[0]
	msg := sent["message"].(map[string]any)
	if sent["saveToSentItems"] != false || msg["subject"] != "Alles Bcc: x" || len(msg["toRecipients"].([]any)) != 2 || msg["body"].(map[string]any)["contentType"] != "HTML" {
		t.Fatalf("mail: %v", sent)
	}
	shot, pdf := msg["attachments"].([]any)[0].(map[string]any), msg["attachments"].([]any)[1].(map[string]any)
	if shot["isInline"] != true || shot["contentId"] != "shot@pk95" || shot["contentBytes"] != "anBn" || pdf["isInline"] != false || pdf["contentId"] != nil {
		t.Fatalf("attachments: %v %v", shot, pdf)
	}
}

// Graph takes about 4 MB: the largest attachment stays behind, and the mail says so.
func TestSendTooLarge(t *testing.T) {
	s, c := start(t)
	big := make([]byte, 2_000_000)
	m := graph.Mail{To: []string{"it@example.org"}, HTML: `<body><p>Text</p><img class="a" src="cid:one" alt=""></body>`,
		Files: []graph.File{{Name: "one.jpg", Data: big, ContentID: "one"}, {Name: "gross.html", Data: big}, {Name: "klein.pdf", Data: []byte("x")}}}
	if err := c.Send(t.Context(), app, m); err != nil {
		t.Fatal(err)
	}
	html := s.Sent[0]["message"].(map[string]any)["body"].(map[string]any)["content"].(string)
	if got := strings.Join(files(s.Sent[0]), " "); got != "one.jpg klein.pdf" || strings.Count(html, "Teil der Anhänge fehlt") != 1 || !strings.HasSuffix(html, "</body>") {
		t.Fatalf("%s\n%s", got, html)
	}
	m.Files[0].Data = make([]byte, 4_000_000)
	if err := c.Send(t.Context(), app, m); err != nil {
		t.Fatal(err)
	}
	html = s.Sent[1]["message"].(map[string]any)["body"].(map[string]any)["content"].(string)
	if len(files(s.Sent[1])) != 0 || strings.Contains(html, "<img") || !strings.Contains(html, "<p>Text</p>") {
		t.Fatalf("a picture that is not there must not be shown: %v %s", files(s.Sent[1]), html)
	}
}

func TestErrorsArePlain(t *testing.T) {
	s, c := start(t)
	mail := graph.Mail{To: []string{"it@example.org"}}
	wrong := app
	wrong.Secret = "falsch"
	for name, x := range map[string]struct {
		a    graph.Account
		want string
	}{
		"secret":  {wrong, "Der geheime Clientschlüssel stimmt nicht"},
		"tenant":  {graph.Account{Tenant: "firma.de", App: fake.MSApp, Secret: "x"}, "Diesen Mandanten kennt Microsoft nicht"},
		"mailbox": {graph.Account{Tenant: fake.MSTenant, App: fake.MSApp, Secret: fake.MSSecret, Mailbox: "nix@example.org"}, "Das Postfach nix@example.org gibt es"},
	} {
		if err := c.Send(t.Context(), x.a, mail); err == nil || !strings.Contains(err.Error(), x.want) || strings.Contains(err.Error(), "falsch") {
			t.Errorf("%s: %v", name, err)
		}
	}
	s.Denied = true
	if err := c.Send(t.Context(), app, mail); err == nil || !strings.Contains(err.Error(), "Mail.Send") {
		t.Error(err)
	}
	s.Denied, s.Busy = false, 1
	err := c.Send(t.Context(), app, mail)
	if e, ok := errors.AsType[*graph.Error](err); !ok || !e.NotSent() {
		t.Errorf("busy: %v", err)
	}
	s.Server.Close()
	c.Forget()
	err = c.Send(t.Context(), app, mail)
	if e, ok := errors.AsType[*graph.Error](err); !ok || !e.NotSent() {
		t.Errorf("no connection: %v", err)
	}
}

// Signing in comes before the mail: a connection that breaks off then, not only one that was never made, cannot have
// delivered anything. One that breaks off while the mail is being sent may have.
func TestBrokenConnection(t *testing.T) {
	var cut atomic.Bool
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/login/") && !cut.Load() {
			_, _ = w.Write([]byte(`{"access_token":"x","expires_in":3600}`))
			return
		}
		panic(http.ErrAbortHandler)
	}))
	defer s.Close()
	c := graph.New()
	c.Login, c.API = s.URL+"/login", s.URL+"/v1.0"
	for _, signingIn := range []bool{true, false} {
		cut.Store(signingIn)
		err := c.Send(t.Context(), app, graph.Mail{To: []string{"it@example.org"}})
		if e, ok := errors.AsType[*graph.Error](err); !ok || e.NotSent() != signingIn {
			t.Errorf("while signing in %v: %v", signingIn, err)
		}
	}
}

func TestPersonSignsIn(t *testing.T) {
	s, c := start(t)
	code, err := c.Begin(t.Context(), fake.MSTenant, fake.MSApp)
	if err != nil || code.User == "" {
		t.Fatal(err)
	}
	if _, _, err := c.Finish(t.Context(), fake.MSTenant, fake.MSApp, code.Device); !errors.Is(err, graph.ErrWaiting) {
		t.Fatal(err)
	}
	s.Typed = true
	long, who, err := c.Finish(t.Context(), fake.MSTenant, fake.MSApp, code.Device)
	if err != nil || long == "" || who != fake.MSPerson {
		t.Fatal(long, who, err)
	}
	// Microsoft hands out a new long token with each use: the last one must be kept.
	a := graph.Account{Tenant: fake.MSTenant, App: fake.MSApp, Person: true,
		Load: func(context.Context) (string, error) { return long, nil },
		Keep: func(_ context.Context, v string) error { long = v; return nil }}
	for range 3 {
		c.Forget()
		if err := c.Send(t.Context(), a, graph.Mail{To: []string{"it@example.org"}}); err != nil {
			t.Fatal(err)
		}
	}
	if long != "long-1+++" || len(s.Sent) != 3 {
		t.Fatal(long, len(s.Sent))
	}
}

func TestSetup(t *testing.T) {
	s, c := start(t)
	finish := func(want graph.Wanted) (*graph.Made, error) {
		t.Helper()
		code, err := c.BeginSetup(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return c.FinishSetup(t.Context(), code.Device, want, func() {})
	}
	if _, err := finish(graph.Wanted{}); !errors.Is(err, graph.ErrWaiting) {
		t.Fatal(err)
	}
	s.Typed, s.Slow = true, 3
	made, err := finish(graph.Wanted{})
	if err != nil || made.App != fake.MSMade || made.Tenant != fake.MSTenant || made.By != "admin@example.org" {
		t.Fatal(made, err)
	}
	if strings.Join(s.Rights, " ") != "role-send" {
		t.Fatalf("the app may only send: %v", s.Rights)
	}
	a := graph.Account{Tenant: made.Tenant, App: made.App, Secret: made.Secret, Mailbox: fake.MSMailbox}
	if err := c.Send(t.Context(), a, graph.Mail{To: []string{"it@example.org"}}); err != nil {
		t.Fatal(err)
	}
	// Once more: the same app with a new secret, no right given twice.
	again, err := finish(graph.Wanted{App: made.App})
	if err != nil || again.App != made.App || again.Secret == made.Secret {
		t.Fatal(again, err)
	}
}

func TestSetupLeavesNothingBehind(t *testing.T) {
	s, c := start(t)
	s.Typed, s.NoKey = true, true
	if _, err := c.FinishSetup(t.Context(), "device", graph.Wanted{}, func() {}); err == nil {
		t.Fatal("no error")
	}
	if _, there := s.Apps[fake.MSMade]; there {
		t.Fatal("half an app was left")
	}
	s.NoKey = false
	if _, err := c.FinishSetup(t.Context(), "device", graph.Wanted{Limited: true}, func() {}); err != nil || len(s.Rights) != 0 {
		t.Fatalf("limited: Exchange gives the right, not we: %v %v", err, s.Rights)
	}
	s.Admin = false
	if _, err := c.FinishSetup(t.Context(), "device", graph.Wanted{}, func() {}); err == nil || !strings.Contains(err.Error(), "globaler Administrator") {
		t.Fatal(err)
	}
}
