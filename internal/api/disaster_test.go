package api_test

import "testing"

// The guests of a source come with a stage suggested by their name and an estimate; viewers
// cannot start a recovery, replacing needs the password once more.
func TestDisasterAPI(t *testing.T) {
	admin, _ := adminAndCore(t)
	code, out := admin.do("GET", "/api/disaster/guests?pbs=local&store=backup&cluster=cluster", nil, false)
	if code != 200 {
		t.Fatalf("guests: %d %v", code, out)
	}
	by := map[float64]map[string]any{}
	for _, x := range out["guests"].([]any) {
		g := x.(map[string]any)
		by[g["id"].(float64)] = g
	}
	if g := by[100]; g == nil || g["stage"] != float64(1) || g["present"] != "running" || g["est"].(float64) <= 0 || g["backup"].(float64) == 0 {
		t.Fatalf("dc01: %v", g)
	}
	if g := by[250]; g == nil || g["present"] != nil || g["stage"] != float64(3) {
		t.Fatalf("deleted guest: %v", g)
	}
	req := map[string]any{"cluster": "cluster", "node": "pve1", "storage": "local-lvm", "server": "local", "store": "backup",
		"guests": []map[string]any{{"type": "vm", "id": "250", "stage": 1}}}
	viewer := account(t, admin, "leser", "viewer")
	if code, _ := viewer.do("POST", "/api/disaster", req, true); code != 403 {
		t.Fatalf("viewer started a recovery: %d", code)
	}
	req["replace"] = true
	if code, out := admin.do("POST", "/api/disaster", req, true); code != 403 || out["confirm_required"] != true {
		t.Fatalf("replace without password: %d %v", code, out)
	}
	req["replace"] = false
	req["guests"] = []map[string]any{{"type": "vm", "id": "100", "stage": 1}}
	if code, out := admin.do("POST", "/api/disaster", req, true); code != 422 {
		t.Fatalf("taken ID: %d %v", code, out)
	}
	if code, out := admin.do("GET", "/api/disaster", nil, false); code != 200 || out["runs"] == nil {
		t.Fatalf("list: %d %v", code, out)
	}
	if code, _ := admin.do("POST", "/api/disaster/cancel", nil, true); code != 409 {
		t.Fatalf("cancel with nothing running: %d", code)
	}
}
