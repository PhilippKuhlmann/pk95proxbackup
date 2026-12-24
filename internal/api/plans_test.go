package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

// The pictures of the sign-in page come without a session, in the demo too, under the strict CSP.
func TestSignInPicturesWithoutLogin(t *testing.T) {
	cl, _ := setup(t)
	for name, base := range map[string]string{"appliance": cl.base, "demo": publicDemo(t).base} {
		for _, path := range []string{"/ui/plans/proxbackup.svg", "/ui/plans/proxbackup-dark.svg"} {
			resp, err := http.Get(base + path)
			if err != nil {
				t.Fatal(err)
			}
			body, _ := io.ReadAll(resp.Body)
			resp.Body.Close()
			if resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "image/svg+xml" || !strings.HasPrefix(string(body), "<svg ") {
				t.Errorf("%s %s: %d %q", name, path, resp.StatusCode, resp.Header.Get("Content-Type"))
			}
			if csp := resp.Header.Get("Content-Security-Policy"); !strings.Contains(csp, "default-src 'self'; img-src 'self' data:;") {
				t.Errorf("%s %s: CSP %q", name, path, csp)
			}
		}
	}
}
