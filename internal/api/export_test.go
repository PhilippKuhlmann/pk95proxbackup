package api

import "time"

// PermHintForTest exposes permHint.
var PermHintForTest = permHint

// SetRightsTimeoutForTest shortens the wait for new rights and returns a function to undo it.
func SetRightsTimeoutForTest(d time.Duration) func() {
	old := rightsTimeout
	rightsTimeout = d
	return func() { rightsTimeout = old }
}
