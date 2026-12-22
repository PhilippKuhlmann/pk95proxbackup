package core_test

import (
	"time"

	"pk95proxbackup/internal/notify"
)

// Mails to a server nobody listens on fail at once in tests, not after the pause before the
// second try.
func init() { notify.MailRetryWait = 10 * time.Millisecond }
