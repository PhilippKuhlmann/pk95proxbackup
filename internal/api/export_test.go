package api

import (
	"net/http"
	"time"
)

// PermHintForTest exposes permHint.
var PermHintForTest = permHint

// SetRightsTimeoutForTest shortens the wait for new rights and returns a function to undo it.
func SetRightsTimeoutForTest(d time.Duration) func() {
	old := rightsTimeout
	rightsTimeout = d
	return func() { rightsTimeout = old }
}

// PatternsForTest lists all registered routes of the API.
func (s *Server) PatternsForTest() []string { return s.patterns }

// DemoOpenForTest lists the routes the public demo leaves open.
func DemoOpenForTest() map[string]bool { return demoOpen }

// ClientIPForTest exposes clientIP.
func (s *Server) ClientIPForTest(r *http.Request) string { return s.clientIP(r) }

// ActionNameForTest is how the audit log words a route ("" if it has no name).
func ActionNameForTest(pattern string) string { return actionNames[pattern] }
