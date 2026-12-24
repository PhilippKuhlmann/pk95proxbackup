package api

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
)

// Every error page of the web UI is German, in the design, names its code and offers one way on.
func TestErrorPages(t *testing.T) {
	for code, want := range map[int]string{
		http.StatusForbidden:           "Kein Zugriff",
		http.StatusNotFound:            "Diese Seite gibt es nicht",
		419:                            "Die Seite ist abgelaufen",
		http.StatusTooManyRequests:     "Zu viele Anfragen",
		http.StatusInternalServerError: "Da ist etwas schiefgelaufen",
	} {
		t.Run(strconv.Itoa(code), func(t *testing.T) {
			w := httptest.NewRecorder()
			errorPage(w, code, "abc123")
			body := w.Body.String()
			if w.Code != code || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
				t.Fatalf("%d %q", w.Code, w.Header().Get("Content-Type"))
			}
			for _, s := range []string{`<html lang="de">`, `class="pk"`, `data-error-page="` + strconv.Itoa(code) + `"`, "<h1>" + want + "</h1>",
				`class="pk-btn"`, "/ui/components.css?v=abc123", "<title>PK95 ProxBackup - " + want + "</title>"} {
				if !strings.Contains(body, s) {
					t.Fatalf("missing %q in\n%s", s, body)
				}
			}
		})
	}
}

// A handler that panics gets the error page (a browser) or JSON (the API), not a cut connection.
func TestRecovered(t *testing.T) {
	boom := func(w http.ResponseWriter, r *http.Request) {
		defer recovered(w, r)
		panic(errors.New("boom"))
	}
	r := httptest.NewRequest("GET", "/jobs", nil)
	r.Header.Set("Accept", "text/html")
	w := httptest.NewRecorder()
	boom(w, r)
	if w.Code != 500 || !strings.Contains(w.Body.String(), `data-error-page="500"`) {
		t.Fatalf("page: %d %s", w.Code, w.Body.String())
	}
	w = httptest.NewRecorder()
	boom(w, httptest.NewRequest("GET", "/api/jobs", nil))
	if w.Code != 500 || !strings.Contains(w.Body.String(), `"error"`) {
		t.Fatalf("api: %d %s", w.Code, w.Body.String())
	}
}
