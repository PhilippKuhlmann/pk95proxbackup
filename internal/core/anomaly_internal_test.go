package core

import (
	"path/filepath"
	"testing"

	"pk95proxbackup/internal/store"
)

func TestJudgeBackup(t *testing.T) {
	const gib = 1 << 30
	hist := func(up, size int64, n int) []backupSample {
		var h []backupSample
		for i := 0; i < n; i++ {
			h = append(h, backupSample{T: int64(i), Up: up + int64(i%3)*up/10, Size: size})
		}
		return h
	}
	for _, c := range []struct {
		name string
		h    []backupSample
		s    backupSample
		want string
	}{
		{"too little history", hist(gib/10, 50*gib, 4), backupSample{Up: 40 * gib, Size: 50 * gib}, ""},
		{"normal day", hist(gib, 50*gib, 10), backupSample{Up: 2 * gib, Size: 50 * gib}, ""},
		{"ransomware-like jump", hist(gib, 50*gib, 10), backupSample{Up: 20 * gib, Size: 50 * gib}, "burst"},
		// a tiny guest that usually sends 2 MiB: 900 MiB is many times more, but below 1 GiB
		{"small absolute jump", hist(2<<20, 4*gib, 10), backupSample{Up: 900 << 20, Size: 4 * gib}, ""},
		{"much smaller", hist(gib/10, 50*gib, 10), backupSample{Up: gib / 10, Size: 20 * gib}, "shrink"},
		{"small guest shrinks", hist(1<<20, 500<<20, 10), backupSample{Up: 1 << 20, Size: 100 << 20}, ""},
	} {
		if got, _, _ := judgeBackup(c.h, c.s, 0, DefaultAnomalyRule); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}

// A backup marked as checked is the new normal from there on: the same amount again is fine,
// a jump against it is still unusual, and the old values before it no longer count.
func TestJudgeBackupSinceChecked(t *testing.T) {
	const gib = 1 << 30
	var h []backupSample
	for i := int64(1); i <= 20; i++ {
		h = append(h, backupSample{T: i, Up: 60 << 20, Size: 3 * gib}) // the guest that had the ID before
	}
	h = append(h, backupSample{T: 21, Up: 20 * gib, Size: 24 * gib}) // checked: the new one
	for _, c := range []struct {
		name  string
		s     backupSample
		since int64
		want  string
	}{
		{"same again, without the check", backupSample{T: 22, Up: 20 * gib, Size: 24 * gib}, 0, "burst"},
		{"same again", backupSample{T: 22, Up: 20 * gib, Size: 24 * gib}, 21, ""},
		{"jump against the new normal", backupSample{T: 22, Up: 120 * gib, Size: 24 * gib}, 21, "burst"},
		{"much smaller than the new normal", backupSample{T: 22, Up: gib / 10, Size: 5 * gib}, 21, "shrink"},
		{"later ones do not count for an earlier backup", backupSample{T: 21, Up: 20 * gib, Size: 24 * gib}, 21, ""},
	} {
		if got, _, _ := judgeBackup(h, c.s, c.since, DefaultAnomalyRule); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}

// State written by 1.25.0 (tasks marked read without numbers) is read again once.
func TestAnomalyStateUpgrade(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	c := &Core{St: st}
	old := anomalyState{Seen: map[string]int64{"UPID:x": 1}, LastScan: map[string]int64{"local": 1}, Behind: map[string]bool{"local": true},
		List: []BackupAnomaly{{ID: "a"}}}
	if err := st.SetSetting("anomalies", old); err != nil {
		t.Fatal(err)
	}
	got := c.anomalyState()
	if len(got.Seen) != 0 || len(got.LastScan) != 0 || len(got.Behind) != 0 || len(got.List) != 1 || got.Version != anomalyVersion {
		t.Fatalf("upgrade: %+v", got)
	}
	_ = st.SetSetting("anomalies", got)
	got.Seen["UPID:y"] = 2
	_ = st.SetSetting("anomalies", got)
	if len(c.anomalyState().Seen) != 1 {
		t.Fatal("current state must be kept")
	}
}

// Own limits: a lower factor finds smaller jumps, "off" finds nothing, and without a size check
// a much smaller backup is fine.
func TestJudgeBackupRules(t *testing.T) {
	const gib = 1 << 30
	var h []backupSample
	for i := int64(1); i <= 10; i++ {
		h = append(h, backupSample{T: i, Up: gib, Size: 50 * gib})
	}
	jump := backupSample{T: 11, Up: 3 * gib, Size: 50 * gib}
	small := backupSample{T: 11, Up: gib, Size: 20 * gib}
	for _, c := range []struct {
		name string
		s    backupSample
		rule AnomalyRule
		want string
	}{
		{"3 GiB is no jump by default", jump, DefaultAnomalyRule, ""},
		{"but with factor 2", jump, AnomalyRule{Factor: 2}.over(DefaultAnomalyRule), "burst"},
		{"not below the minimum", jump, AnomalyRule{Factor: 2, MinUpGiB: 4}.over(DefaultAnomalyRule), ""},
		{"off", jump, AnomalyRule{Off: true, Factor: 2}.over(DefaultAnomalyRule), ""},
		{"smaller by default", small, DefaultAnomalyRule, "shrink"},
		{"smaller, size not checked", small, AnomalyRule{ShrinkPct: -1}.over(DefaultAnomalyRule), ""},
		{"smaller, only below 25 %", small, AnomalyRule{ShrinkPct: 25}.over(DefaultAnomalyRule), ""},
	} {
		if got, _, _ := judgeBackup(h, c.s, 0, c.rule); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}

func TestAnomalyRules(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	c := &Core{St: st}
	if r := c.AnomalyRules(); r.Default != DefaultAnomalyRule || r.For("vm", "100") != DefaultAnomalyRule {
		t.Fatalf("shipped: %+v", r)
	}
	bad := AnomalyRules{Default: AnomalyRule{Factor: 1, MinUpGiB: 0, ShrinkPct: 99}, Guests: map[string]AnomalyRule{"vm/1": {Factor: 500}, "x/1": {}}}
	errs := c.SetAnomalyRules(bad)
	for _, k := range []string{"factor", "min_up_gib", "shrink_pct", "vm/1.factor", "guests"} {
		if errs[k] == "" {
			t.Errorf("no error for %s: %v", k, errs)
		}
	}
	ok := AnomalyRules{Default: AnomalyRule{Factor: 3, MinUpGiB: 0.5, ShrinkPct: -1}, Guests: map[string]AnomalyRule{"ct/110": {Off: true}, "vm/101": {Factor: 10}, "vm/102": {}}}
	if errs := c.SetAnomalyRules(ok); len(errs) > 0 {
		t.Fatal(errs)
	}
	r := c.AnomalyRules()
	if _, kept := r.Guests["vm/102"]; kept || !r.For("ct", "110").Off {
		t.Fatalf("guests: %+v", r.Guests)
	}
	if g := r.For("vm", "101"); g.Factor != 10 || g.MinUpGiB != 0.5 || g.ShrinkPct != -1 {
		t.Fatalf("own factor, the rest common: %+v", g)
	}
}
