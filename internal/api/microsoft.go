package api

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/graph"
)

// Microsoft 365: the access that sends mails. A sign-in goes over a code the person types in
// at Microsoft. The appliance asks Microsoft in the background whether that has happened and
// keeps the secret half of the code; the page only asks how far it is (waitMicrosoft).

// microsoftLogin is a sign-in that is going on. There is one at a time.
type microsoftLogin struct {
	user   int64
	cancel context.CancelFunc
	seen   time.Time // the page last asked

	state   string // waiting, making, done, error
	account string // who signed in
	err     string
}

const (
	msWaiting = "waiting"
	msMaking  = "making"
	msDone    = "done"
	msError   = "error"

	// microsoftLeft ends a sign-in nobody watches any more: the page was closed.
	microsoftLeft = 2 * time.Minute
	// microsoftMake is the time for making the app once the administrator has signed in.
	microsoftMake = 4 * time.Minute
)

func microsoftProblem(err error) string {
	if e, ok := errors.AsType[*graph.Error](err); ok {
		return e.Text
	}
	return err.Error()
}

// readMicrosoft reads the form. The secret belongs to the app it was made for.
func (s *Server) readMicrosoft(w http.ResponseWriter, r *http.Request) (core.Microsoft, bool) {
	var in struct {
		SignIn string `json:"sign_in"`
		Tenant string `json:"tenant"`
		App    string `json:"app"`
		Secret string `json:"secret"`
	}
	if !decode(w, r, &in) {
		return core.Microsoft{}, false
	}
	m := core.Microsoft{SignIn: in.SignIn, Tenant: strings.TrimSpace(in.Tenant), App: strings.TrimSpace(in.App), Secret: strings.TrimSpace(in.Secret)}
	errs := map[string]string{}
	if m.SignIn != core.MicrosoftApp && m.SignIn != core.MicrosoftPerson {
		errs["sign_in"] = "Bitte die Art der Anmeldung wählen."
	}
	if m.Tenant != "" && !graph.Tenant(m.Tenant, m.Person()) {
		errs["tenant"] = "Bitte die Verzeichnis-ID oder eine Domain des Mandanten eingeben."
	}
	if m.App != "" && !graph.App(m.App) {
		errs["app"] = "Bitte die Anwendungs-ID eingeben, zum Beispiel 00000000-0000-0000-0000-000000000000."
	}
	return m, !fieldErrs(w, errs)
}

// mergeMicrosoft takes over what only the appliance knows, as long as it is the same app.
func mergeMicrosoft(in, old core.Microsoft) core.Microsoft {
	if !in.SameApp(old) {
		return in
	}
	in.Token, in.Account, in.Object, in.Expires, in.Limited = old.Token, old.Account, old.Object, old.Expires, old.Limited
	if in.Secret == "" {
		in.Secret = old.Secret
	} else if in.Secret != old.Secret {
		in.Expires = "" // somebody brought a new one, and only they know how long it lasts
	}
	return in
}

func (s *Server) putMicrosoft(w http.ResponseWriter, r *http.Request) {
	in, good := s.readMicrosoft(w, r)
	if !good {
		return
	}
	if err := s.C.ChangeMicrosoft(func(m *core.Microsoft) bool { *m = mergeMicrosoft(in, *m); return true }); err != nil {
		fail(w, err)
		return
	}
	s.C.Graph.Forget()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "microsoft": s.C.Microsoft().View()})
}

// checkMicrosoft tries whether the app is let in, with the values of the form.
func (s *Server) checkMicrosoft(w http.ResponseWriter, r *http.Request) {
	in, good := s.readMicrosoft(w, r)
	if !good {
		return
	}
	m := mergeMicrosoft(in, s.C.Microsoft())
	if m.Tenant == "" || m.App == "" {
		writeErr(w, http.StatusUnprocessableEntity, "Bitte Mandant und Anwendungs-ID eingeben.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	if err := s.C.Graph.Check(ctx, s.C.GraphAccount(m, "")); err != nil {
		writeErr(w, http.StatusBadGateway, microsoftProblem(err))
		return
	}
	ok(w)
}

// signInMicrosoft gets a code for a person, for the app in the settings.
func (s *Server) signInMicrosoft(w http.ResponseWriter, r *http.Request) {
	m := s.C.Microsoft()
	if !m.Person() || m.Tenant == "" || m.App == "" {
		writeErr(w, http.StatusConflict, "Speichere zuerst Mandant und Anwendungs-ID.")
		return
	}
	code, err := s.C.Graph.Begin(r.Context(), m.Tenant, m.App)
	if err != nil {
		writeErr(w, http.StatusBadGateway, microsoftProblem(err))
		return
	}
	s.startMicrosoft(w, r, code, func(ctx context.Context, _ func()) (string, error) {
		token, account, err := s.C.Graph.Finish(ctx, m.Tenant, m.App, code.Device)
		if err != nil {
			return "", err
		}
		same := false
		err = s.C.ChangeMicrosoft(func(now *core.Microsoft) bool {
			if same = now.SameApp(m) && now.Person(); same {
				now.Token, now.Account = token, account
			}
			return same
		})
		if err == nil && !same {
			err = errors.New("Die Einstellungen haben sich geändert. Fang bitte noch einmal an.")
		}
		s.C.Graph.Forget()
		return account, err
	})
}

// signOutMicrosoft forgets the person who signed in.
func (s *Server) signOutMicrosoft(w http.ResponseWriter, _ *http.Request) {
	if err := s.C.ChangeMicrosoft(func(m *core.Microsoft) bool { m.Token, m.Account = "", ""; return true }); err != nil {
		fail(w, err)
		return
	}
	s.C.Graph.Forget()
	ok(w)
}

// setUpMicrosoft gets the code for an administrator of the company, so that the appliance may
// make the app itself.
func (s *Server) setUpMicrosoft(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Limited bool `json:"limited"`
	}
	if !decode(w, r, &in) {
		return
	}
	want, m := graph.Wanted{Limited: in.Limited}, s.C.Microsoft()
	if m.Object != "" && m.Limited == in.Limited { // the one from before gets a new secret
		want.App = m.App
	}
	code, err := s.C.Graph.BeginSetup(r.Context())
	if err != nil {
		writeErr(w, http.StatusBadGateway, microsoftProblem(err))
		return
	}
	s.startMicrosoft(w, r, code, func(ctx context.Context, making func()) (string, error) {
		made, err := s.C.Graph.FinishSetup(ctx, code.Device, want, making)
		if err != nil {
			return "", err
		}
		err = s.C.ChangeMicrosoft(func(m *core.Microsoft) bool {
			*m = core.Microsoft{SignIn: core.MicrosoftApp, Tenant: made.Tenant, App: made.App, Secret: made.Secret,
				Object: made.Object, Expires: made.Expires.Format(time.DateOnly), Limited: want.Limited}
			return true
		})
		s.C.Graph.Forget()
		return made.By, err
	})
}

// startMicrosoft answers with the code and asks Microsoft in the background until it was typed
// in. finish does one question; it calls making when the rest takes a while.
func (s *Server) startMicrosoft(w http.ResponseWriter, r *http.Request, code graph.Code, finish func(ctx context.Context, making func()) (string, error)) {
	life := time.Duration(code.Expires) * time.Second
	// Not the context of the request: it ends with this answer.
	ctx, cancel := context.WithTimeout(context.Background(), life+microsoftMake)
	l := &microsoftLogin{user: currentUser(r).ID, cancel: cancel, seen: time.Now(), state: msWaiting}
	s.msMu.Lock()
	if old := s.msLogin; old != nil {
		if old.state == msMaking { // half an app must not be left behind
			s.msMu.Unlock()
			cancel()
			writeErr(w, http.StatusConflict, "Es wird gerade schon ein Zugang eingerichtet.")
			return
		}
		old.cancel()
	}
	s.msLogin = l
	s.msMu.Unlock()

	set := func(state, account, problem string) {
		s.msMu.Lock()
		l.state, l.account, l.err = state, account, problem
		s.msMu.Unlock()
	}
	go func() {
		defer cancel()
		until := time.Now().Add(life)
		tick := time.NewTicker(code.Wait)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
			}
			s.msMu.Lock()
			left := time.Since(l.seen) > microsoftLeft
			s.msMu.Unlock()
			if left || time.Now().After(until) {
				set(msError, "", "Der Code ist abgelaufen. Fang bitte noch einmal an.")
				return
			}
			account, err := finish(ctx, func() { set(msMaking, "", "") })
			if errors.Is(err, graph.ErrWaiting) {
				continue
			}
			if err != nil {
				set(msError, "", microsoftProblem(err))
				return
			}
			set(msDone, account, "")
			return
		}
	}()
	writeJSON(w, http.StatusOK, map[string]any{"code": code.User, "url": code.URL, "minutes": code.Expires / 60})
}

// waitMicrosoft tells the page of the person who began it how far the sign-in is.
func (s *Server) waitMicrosoft(w http.ResponseWriter, r *http.Request) {
	s.msMu.Lock()
	defer s.msMu.Unlock()
	l := s.msLogin
	if l == nil || l.user != currentUser(r).ID {
		writeErr(w, http.StatusConflict, "Es läuft keine Anmeldung. Fang bitte noch einmal an.")
		return
	}
	l.seen = time.Now()
	writeJSON(w, http.StatusOK, map[string]any{"state": l.state, "account": l.account, "error": l.err})
}
