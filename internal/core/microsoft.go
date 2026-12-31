package core

import (
	"context"
	"strings"
	"time"

	"pk95proxbackup/internal/graph"
	"pk95proxbackup/internal/notify"
)

// Microsoft 365 as the way for mails. The access belongs to one tenant and one app; the
// secret of the app and the long token of a person stay on the appliance: the pages only
// learn whether there is one (MicrosoftView).

const microsoftKey = "microsoft"

// Ways into Microsoft 365.
const (
	MicrosoftApp    = "app"    // an app of the company with a secret
	MicrosoftPerson = "person" // somebody signed in once
)

// Microsoft is the stored access to Microsoft 365.
type Microsoft struct {
	SignIn string `json:"sign_in"`
	Tenant string `json:"tenant"`
	App    string `json:"app"`
	Secret string `json:"secret,omitempty"` // of the app
	Token  string `json:"token,omitempty"`  // long token of the person, a new one with each use
	// What the appliance found out or made itself: who signed in, and the app it had made.
	Account string `json:"account,omitempty"`
	Object  string `json:"object,omitempty"`  // of the app in the company, Exchange asks for it
	Expires string `json:"expires,omitempty"` // last day of the secret, 2006-01-02
	Limited bool   `json:"limited,omitempty"` // the right to send is given in Exchange, for one mailbox
}

// MicrosoftView is what the pages may see.
type MicrosoftView struct {
	Microsoft
	HasSecret bool `json:"has_secret"`
	Connected bool `json:"connected"`
}

// Person reports whether a person signed in, instead of an app of the company.
func (m Microsoft) Person() bool { return m.SignIn == MicrosoftPerson }

// Connected reports whether there is everything to ask Microsoft for access.
func (m Microsoft) Connected() bool {
	if m.Tenant == "" || m.App == "" {
		return false
	}
	if m.Person() {
		return m.Token != "" && m.Account != ""
	}
	return m.Secret != ""
}

// View leaves the secrets out.
func (m Microsoft) View() MicrosoftView {
	v := MicrosoftView{Microsoft: m, HasSecret: m.Secret != "", Connected: m.Connected()}
	v.Secret, v.Token = "", ""
	return v
}

// SameApp reports whether the access is for the same app: a secret or a sign-in is worth
// nothing with another one, and must not be sent there.
func (m Microsoft) SameApp(o Microsoft) bool {
	return strings.EqualFold(m.Tenant, o.Tenant) && strings.EqualFold(m.App, o.App)
}

// Microsoft returns the access to Microsoft 365.
func (c *Core) Microsoft() Microsoft {
	m := Microsoft{SignIn: MicrosoftApp}
	_ = c.St.GetSetting(microsoftKey, &m)
	return m
}

// ChangeMicrosoft changes the access; f returns false to leave it as it is. Sending may store
// a new long token at any time, so nobody writes it without this.
func (c *Core) ChangeMicrosoft(f func(m *Microsoft) bool) error {
	c.microsoftMu.Lock()
	defer c.microsoftMu.Unlock()
	m := c.Microsoft()
	if !f(&m) {
		return nil
	}
	return c.St.SetSetting(microsoftKey, m)
}

// GraphAccount is the access as package graph needs it, for the mailbox from.
func (c *Core) GraphAccount(m Microsoft, from string) graph.Account {
	return graph.Account{Tenant: m.Tenant, App: m.App, Secret: m.Secret, Person: m.Person(), Mailbox: from,
		Load: func(context.Context) (string, error) { return c.Microsoft().Token, nil },
		Keep: func(_ context.Context, token string) error {
			return c.ChangeMicrosoft(func(now *Microsoft) bool {
				if !now.SameApp(m) || now.Token == "" { // signed out or another app meanwhile
					return false
				}
				now.Token = token
				return true
			})
		}}
}

// MicrosoftMail is the way for mails over Microsoft 365.
func (c *Core) MicrosoftMail() notify.MailService { return microsoftMail{c} }

type microsoftMail struct{ c *Core }

func (s microsoftMail) Ready(from string) bool {
	m := s.c.Microsoft()
	return m.Connected() && (m.Person() || from != "")
}

func (s microsoftMail) Send(ctx context.Context, from string, to []string, subject, html string, files []notify.Attachment) error {
	mail := graph.Mail{To: to, Subject: subject, HTML: html}
	for _, f := range files {
		mail.Files = append(mail.Files, graph.File{Name: f.Name, Type: f.ContentType, Data: f.Data, ContentID: f.ContentID})
	}
	return s.c.Graph.Send(ctx, s.c.GraphAccount(s.c.Microsoft(), from), mail)
}

// microsoftWarn is how long before its end the secret of the app is a hint on the overview.
const microsoftWarn = 30 * 24 * time.Hour

// MicrosoftExpiry tells when the secret of the app ends, if mails need it and it is time to
// say so.
func (c *Core) MicrosoftExpiry(now time.Time) (end time.Time, over, soon bool) {
	ns, m := c.NotifySettings(), c.Microsoft()
	if !ns.MailEnabled || ns.MailVia != notify.ViaMicrosoft || m.Person() || m.Expires == "" {
		return time.Time{}, false, false
	}
	end, err := time.ParseInLocation(time.DateOnly, m.Expires, now.Location())
	if err != nil {
		return time.Time{}, false, false
	}
	return end, now.After(end), end.Sub(now) < microsoftWarn
}
