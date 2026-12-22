package core

import "testing"

// A datastore path on a foreign disk never starts a part with '-' (it would read as an
// option of a command it reaches).
func TestImportPathNoOption(t *testing.T) {
	for _, p := range []string{"usb-montag", "kunden/mueller_1", ".pbs"} {
		r := ImportRequest{Name: "x", UUID: "u", Path: p}
		if errs := r.Validate(); errs["path"] != "" {
			t.Errorf("%q rejected: %v", p, errs)
		}
	}
	for _, p := range []string{"-x", "a/-b", "a/../b", "a b"} {
		r := ImportRequest{Name: "x", UUID: "u", Path: p}
		if errs := r.Validate(); errs["path"] == "" {
			t.Errorf("%q accepted", p)
		}
	}
}
