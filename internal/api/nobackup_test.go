package api_test

import (
	"io"
	"strings"
	"testing"
)

// Administrators mark a guest as not backed up on purpose; the guest list and the overview
// show it.
func TestNoBackupMark(t *testing.T) {
	admin, _ := adminAndCore(t)
	viewer := account(t, admin, "leser", "viewer")
	if code, _ := viewer.do("PUT", "/api/guests/nobackup/cluster/112", map[string]any{"on": true}, true); code != 403 {
		t.Fatalf("viewer marked: %d", code)
	}
	if code, _ := admin.do("PUT", "/api/guests/nobackup/cluster/abc", map[string]any{"on": true}, true); code != 400 {
		t.Fatalf("bad id: %d", code)
	}
	if code, out := admin.do("PUT", "/api/guests/nobackup/cluster/112", map[string]any{"on": true, "note": "Testsystem"}, true); code != 200 {
		t.Fatalf("mark: %d %v", code, out)
	}
	_, out := admin.do("GET", "/api/guests", nil, false)
	found := false
	for _, x := range out["guests"].([]any) {
		g := x.(map[string]any)
		if g["vmid"] == float64(112) {
			nb, _ := g["no_backup"].(map[string]any)
			found = nb != nil && nb["note"] == "Testsystem" && nb["by"] == "admin"
		} else if g["no_backup"] != nil {
			t.Fatalf("guest %v marked too", g["vmid"])
		}
	}
	if !found {
		t.Fatal("mark not in the guest list")
	}
	_, out = admin.do("GET", "/api/overview", nil, false)
	cl := out["overview"].(map[string]any)["clusters"].([]any)[0].(map[string]any)
	if cl["no_backup"] != float64(1) {
		t.Fatalf("overview: %v", cl)
	}
	// The handbook lists it up front, with the reason.
	resp, err := admin.http.Get(admin.base + "/api/handbook/document")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	doc := string(b)
	first, six := strings.Index(doc, "Bewusst nicht gesichert"), strings.Index(doc, "6. Wo liegt welcher Server")
	if first < 0 || first > six || !strings.Contains(doc[first:six], "test-win11") || !strings.Contains(doc[first:six], "Testsystem") ||
		!strings.Contains(doc, "Dazu 1 bewusst nicht gesichert") {
		t.Fatalf("handbook:\n%s", doc)
	}
	if code, _ := admin.do("PUT", "/api/guests/nobackup/cluster/112", map[string]any{"on": false}, true); code != 200 {
		t.Fatalf("unmark: %d", code)
	}
}
