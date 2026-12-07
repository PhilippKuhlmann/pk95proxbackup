package api_test

import (
	"os"
	"testing"
)

// Taking the Backup Server of the appliance away is for administrators, wants the password once
// more and the host name typed, and is refused while something still uses it.
func TestLocalPBSRemovalGuards(t *testing.T) {
	admin, _ := adminAndCore(t)
	viewer := account(t, admin, "leser", "viewer")
	if code, out := viewer.do("GET", "/api/localpbs", nil, false); code != 200 || out["installed"] != true {
		t.Fatalf("state: %d %v", code, out)
	}
	if code, _ := viewer.do("GET", "/api/localpbs/removal", nil, false); code != 403 {
		t.Fatalf("viewer checked the removal: %d", code)
	}
	if code, _ := viewer.do("POST", "/api/localpbs/install", nil, true); code != 403 {
		t.Fatalf("viewer installed: %d", code)
	}
	code, out := admin.do("GET", "/api/localpbs/removal", nil, false)
	if code != 200 || len(out["blockers"].([]any)) == 0 {
		t.Fatalf("removal check: %d %v", code, out)
	}
	host, _ := os.Hostname()
	if code, out := admin.do("POST", "/api/localpbs/remove", map[string]any{"confirm": host}, true); code != 403 || out["confirm_required"] != true {
		t.Fatalf("removed without the password: %d %v", code, out)
	}
	hdr := map[string]string{"X-PK95-Confirm": confirmToken(t, admin, "0123456789")}
	if code, out := admin.doWith("POST", "/api/localpbs/remove", map[string]any{"confirm": host}, true, hdr); code != 422 || out["fields"].(map[string]any)["confirm"] == nil {
		t.Fatalf("removed while in use: %d %v", code, out)
	}
	if code, _ := admin.do("POST", "/api/localpbs/install", nil, true); code != 409 {
		t.Fatalf("installed twice: %d", code)
	}
}
