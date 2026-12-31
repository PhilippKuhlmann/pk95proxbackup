package notify_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/notify"
)

type passing struct{}

func (passing) Error() string { return "überlastet" }
func (passing) NotSent() bool { return true }

type service struct {
	fails []error
	calls int
	html  string
}

func (s *service) Ready(from string) bool { return from != "" }
func (s *service) Send(_ context.Context, _ string, _ []string, _, html string, _ []notify.Attachment) error {
	s.calls++
	s.html = html
	if len(s.fails) >= s.calls {
		return s.fails[s.calls-1]
	}
	return nil
}

func TestMicrosoftSecondTry(t *testing.T) {
	old := notify.MailRetryWait
	notify.MailRetryWait = time.Millisecond
	defer func() { notify.MailRetryWait = old }()
	for name, x := range map[string]struct {
		ctx   context.Context
		fails []error
		calls int
		good  bool
	}{
		"busy once":                   {notify.WithRetry(t.Context()), []error{passing{}}, 2, true},
		"busy twice":                  {notify.WithRetry(t.Context()), []error{passing{}, passing{}}, 2, false},
		"may have been sent":          {notify.WithRetry(t.Context()), []error{errors.New("abgebrochen")}, 1, false},
		"somebody waits for the test": {t.Context(), []error{passing{}}, 1, false},
	} {
		s := &service{fails: x.fails}
		set := notify.Settings{MailEnabled: true, MailVia: notify.ViaMicrosoft, MailFrom: "a@example.org", MailTo: "b@example.org", Microsoft: s}
		if err := notify.Send(x.ctx, set, notify.Message{Title: "x", URL: "https://backup.example.org"}); (err == nil) != x.good || s.calls != x.calls {
			t.Errorf("%s: %d calls, %v", name, s.calls, err)
		}
		if strings.Contains(s.html, "backup.example.org") {
			t.Errorf("%s: link although switched off", name)
		}
	}
	if (notify.Settings{MailVia: notify.ViaMicrosoft, MailFrom: "a@example.org"}).MailReady() {
		t.Error("ready without a service")
	}
}
