package notify

import (
	"context"
	"errors"
	"fmt"
	"time"

	"pk95proxbackup/internal/outbound"
)

// Ways a mail goes out (Settings.MailVia).
const (
	ViaSMTP      = "smtp"
	ViaMicrosoft = "graph"
)

// MailService sends mails without a mail server of our own (Microsoft 365).
type MailService interface {
	// Ready reports whether it can send in the name of from.
	Ready(from string) bool
	Send(ctx context.Context, from string, to []string, subject, html string, files []Attachment) error
}

// MailReady reports whether the way for mails is set up. The notifications by mail may still
// be switched off.
func (s Settings) MailReady() bool {
	if s.MailVia == ViaMicrosoft {
		return s.Microsoft != nil && s.Microsoft.Ready(s.MailFrom)
	}
	return s.SMTPHost != "" && s.MailFrom != ""
}

func sendMicrosoft(ctx context.Context, s Settings, m Message, to []string) error {
	if len(to) == 0 {
		return errors.New("Empfänger angeben")
	}
	if !s.MailReady() {
		return errors.New("Microsoft 365 ist nicht verbunden – unter Benachrichtigungen → Microsoft 365 einrichten")
	}
	if outbound.Closed() {
		return nil // public demo: goes nowhere, counts as delivered
	}
	if !s.MailLinks {
		m.URL = "" // recipients cannot open the appliance: no button, no link
	}
	send := func() error { return s.Microsoft.Send(ctx, s.MailFrom, to, Subject(m), HTML(m), m.Attachments) }
	err := send()
	// As with a mail server: once more, when Microsoft surely has not taken the mail yet.
	var e interface{ NotSent() bool }
	if err != nil && errors.As(err, &e) && e.NotSent() && retryWanted(ctx) {
		t := time.NewTimer(MailRetryWait)
		defer t.Stop()
		select {
		case <-ctx.Done():
			return err
		case <-t.C:
		}
		if err = send(); err != nil {
			return fmt.Errorf("%w (auch beim zweiten Versuch %s später)", err, MailRetryWait)
		}
	}
	return err
}
