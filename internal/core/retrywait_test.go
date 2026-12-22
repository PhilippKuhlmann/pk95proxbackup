package core_test

import (
	"time"

	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
)

// Mails to a server nobody listens on fail at once in tests, not after the pause before the
// second try; a task whose server is gone is given up after a second.
func init() {
	notify.MailRetryWait = 10 * time.Millisecond
	prox.TaskOutage = time.Second
}
