package core

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/notify"
)

// Swap plan: each disk of a set can be assigned to weekdays, optionally only in certain weeks
// (the n-th of that weekday in the month, or odd/even calendar weeks), or two disks taking
// turns day by day (a/b). A common scheme is one disk each for Monday to Thursday and five
// Friday disks, one for each Friday of the month.
// With CheckPlan set, the appliance reports a wrong disk.

// PlanWeeks are the allowed values of RotDisk.Week.
var PlanWeeks = map[string]string{"": "jede Woche", "1": "1.", "2": "2.", "3": "3.", "4": "4.", "5": "5.", "odd": "ungerade KW", "even": "gerade KW", "a": "abwechselnd A", "b": "abwechselnd B"}

// HasPlan reports whether any disk of the set is assigned to days.
func (r Rotation) HasPlan() bool {
	for _, d := range r.Disks {
		if len(d.Days) > 0 {
			return true
		}
	}
	return false
}

func isoWeekday(t time.Time) int {
	wd := int(t.Weekday())
	if wd == 0 {
		return 7
	}
	return wd
}

// PlannedOn reports whether the disk is planned for the day of t.
func (d RotDisk) PlannedOn(t time.Time) bool {
	wd := isoWeekday(t)
	hit := false
	for _, x := range d.Days {
		if x == wd {
			hit = true
		}
	}
	if !hit {
		return false
	}
	switch d.Week {
	case "":
		return true
	case "odd", "even":
		_, w := t.ISOWeek()
		return (w%2 == 1) == (d.Week == "odd")
	case "a", "b":
		return (dayNumber(t)%2 == 0) == (d.Week == "a")
	}
	n, err := strconv.Atoi(d.Week)
	return err == nil && (t.Day()-1)/7+1 == n
}

// dayNumber counts the calendar days since 1 January 1970. Two disks taking turns by its
// parity alternate every day – across month ends and, for Monday to Friday, across the
// weekend too (Friday to Monday are three days).
func dayNumber(t time.Time) int64 {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC).Unix() / 86400
}

// PlannedDisks returns the disks planned for the day of t.
func (r Rotation) PlannedDisks(t time.Time) []RotDisk {
	var out []RotDisk
	for _, d := range r.Disks {
		if d.PlannedOn(t) {
			out = append(out, d)
		}
	}
	return out
}

// PlanText describes when a disk is planned ("Montag", "1. Freitag im Monat").
func (d RotDisk) PlanText() string {
	if len(d.Days) == 0 {
		return ""
	}
	var names []string
	for _, x := range d.Days {
		if x >= 1 && x <= 7 {
			names = append(names, weekdays[x])
		}
	}
	days := strings.Join(names, ", ")
	if len(d.Days) == 5 && !slices.Contains(d.Days, 6) && !slices.Contains(d.Days, 7) {
		days = "Montag bis Freitag"
	}
	switch d.Week {
	case "":
		return days
	case "odd":
		return days + " in ungeraden Kalenderwochen"
	case "even":
		return days + " in geraden Kalenderwochen"
	case "a", "b":
		return days + ", abwechselnd (" + strings.ToUpper(d.Week) + ")"
	}
	return d.Week + ". " + days + " im Monat"
}

// ValidatePlan checks the assignment: valid days and weeks, and no day with two disks.
func (r *Rotation) ValidatePlan() string {
	for i := range r.Disks {
		d := &r.Disks[i]
		seen := map[int]bool{}
		var days []int
		for _, x := range d.Days {
			if x < 1 || x > 7 {
				return "Ungültiger Wochentag bei „" + d.Label + "“."
			}
			if !seen[x] {
				seen[x] = true
				days = append(days, x)
			}
		}
		d.Days = days
		if _, ok := PlanWeeks[d.Week]; !ok {
			return "Ungültige Woche bei „" + d.Label + "“."
		}
		if len(d.Days) == 0 {
			d.Week = ""
		}
	}
	// Two disks on one day? Try a whole year from a Monday on.
	day := time.Date(2026, 1, 5, 12, 0, 0, 0, time.Local)
	for i := 0; i < 371; i++ {
		t := day.AddDate(0, 0, i)
		if p := r.PlannedDisks(t); len(p) > 1 {
			return fmt.Sprintf("„%s“ und „%s“ sind beide für %s eingeplant (z. B. am %s).", p[0].Label, p[1].Label, weekdays[isoWeekday(t)], t.Format("02.01.2006"))
		}
	}
	return ""
}

// planState tells which disk is due today and whether it is plugged in.
type planState struct {
	Today    string // label of the planned disk ("" = nothing planned today)
	TodayKey string
	Next     string // label and day of the next planned disk after today
	State    string // "", ok, swap (another disk is plugged in), missing (none)
	Plugged  []string
	PastTime bool // the daily copy time has passed
}

func (r Rotation) planState(st RotationState, now time.Time) planState {
	var ps planState
	if !r.HasPlan() {
		return ps
	}
	if p := r.PlannedDisks(now); len(p) > 0 {
		ps.Today, ps.TodayKey = p[0].Label, p[0].Key
	}
	for i := 1; i <= 35; i++ {
		t := now.AddDate(0, 0, i)
		if p := r.PlannedDisks(t); len(p) > 0 {
			when := weekdays[isoWeekday(t)] + ", " + t.Format("02.01.")
			if i == 1 {
				when = "morgen"
			}
			ps.Next = "„" + p[0].Label + "“ " + when
			break
		}
	}
	todayOK := false
	for _, d := range st.Disks {
		if d.Present {
			ps.Plugged = append(ps.Plugged, d.Label)
			if d.Key == ps.TodayKey {
				todayOK = true
			}
		}
	}
	ps.PastTime = r.Time != "" && now.Format("15:04") >= r.Time
	switch {
	case ps.Today == "":
	case todayOK:
		ps.State = "ok"
	case len(ps.Plugged) > 0:
		ps.State = "swap"
	default:
		ps.State = "missing"
	}
	return ps
}

type planRuntime struct {
	mu      sync.Mutex
	present map[string]bool // rotation/disk → plugged in at the last look
	started map[string]bool // rotations looked at since the start
}

// checkPlan reports a wrong disk: when one is plugged in on a day another is planned, and
// at the copy time when the planned disk is not there. Each only once a day.
func (c *Core) checkPlan(r Rotation, st RotationState, now time.Time) {
	c.plan.mu.Lock()
	if c.plan.present == nil {
		c.plan.present, c.plan.started = map[string]bool{}, map[string]bool{}
	}
	first := !c.plan.started[r.ID]
	c.plan.started[r.ID] = true
	var plugged []DiskState
	for _, d := range st.Disks {
		key := rtKey(r, d.RotDisk)
		if d.Present && !c.plan.present[key] && !first {
			plugged = append(plugged, d)
		}
		c.plan.present[key] = d.Present
	}
	c.plan.mu.Unlock()
	if !r.CheckPlan || !r.HasPlan() || st.Error != "" {
		return
	}
	ps := r.planState(st, now)
	if ps.Today == "" {
		return
	}
	once := func(what string) bool { return c.oncePerDay("plan:"+r.ID+":"+what, now) }
	det := func(status string) *notify.Details {
		var rows []notify.Row
		for _, d := range r.Disks {
			if t := d.PlanText(); t != "" {
				row := notify.Row{Kind: "USB", ID: d.Label, Status: "ok", Info: t}
				if d.Key == ps.TodayKey {
					row.Info += " – heute dran"
				}
				rows = append(rows, row)
			}
		}
		return &notify.Details{Status: status, Link: "/wechselplatten", RowsTitle: "Wechselplan", Rows: rows,
			Facts: []notify.Fact{{Label: "Satz", Value: r.Name}, {Label: "Heute dran", Value: "„" + ps.Today + "“"}}}
	}
	for _, d := range plugged {
		if d.Key != ps.TodayKey && once("wrong-"+d.Key) {
			c.EventDetails("warning", rotationSource, "Falsche Festplatte angesteckt: „"+d.Label+"“",
				"Laut Wechselplan ist heute die Festplatte „"+ps.Today+"“ dran. Bitte „"+d.Label+"“ wieder abziehen und „"+ps.Today+"“ anschließen.", det("warning"))
		}
	}
	if ps.PastTime && ps.State != "ok" && once("due") {
		body := "Laut Wechselplan sollte heute die Festplatte „" + ps.Today + "“ angeschlossen sein, "
		if ps.State == "swap" {
			body += "angeschlossen ist aber „" + strings.Join(ps.Plugged, "“, „") + "“. Bitte die Festplatten tauschen."
		} else {
			body += "es ist aber keine Festplatte des Satzes angeschlossen. Bitte „" + ps.Today + "“ anschließen."
		}
		c.EventDetails("warning", rotationSource, "Heute ist Festplatte „"+ps.Today+"“ dran", body, det("warning"))
	}
}

// SetPlan stores the swap plan of a set: days and weeks per disk and whether to check it.
func (c *Core) SetPlan(id string, check bool, plan map[string]RotDisk) (Rotation, string, error) {
	r, err := c.Rotation(id)
	if err != nil {
		return r, "", err
	}
	for i := range r.Disks {
		if p, ok := plan[r.Disks[i].Key]; ok {
			r.Disks[i].Days, r.Disks[i].Week = p.Days, p.Week
			if l := strings.TrimSpace(p.Label); l != "" {
				r.Disks[i].Label = l
			}
		}
	}
	r.CheckPlan = check
	if msg := r.ValidatePlan(); msg != "" {
		return r, msg, nil
	}
	if r.CheckPlan && !r.HasPlan() {
		return r, "Zum Prüfen mindestens einer Platte Wochentage zuordnen.", nil
	}
	if err := c.St.Put(KindRotation, r.ID, r); err != nil {
		return r, "", err
	}
	c.RequestRefresh()
	return r, "", nil
}

var weekdayShort = []string{"", "Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"}

// staleness tells whether a disk has not been used for too long (ref: its last good copy).
// With a swap plan, a disk counts as long unused once it missed two of its own turns – a
// Friday disk after two Fridays, a disk for the 1st Friday of the month after two months.
// Without a plan, the disks of a set take turns: one missed round plus a day.
// diskStale tells whether a disk counts as long not plugged in. A disk that is plugged in
// (and maybe being copied right now) never does, however old its last copy is.
func (r Rotation) diskStale(d RotDisk, present bool, lastOK int64, now time.Time) (bool, string) {
	if present {
		return false, ""
	}
	ref := lastOK
	if ref == 0 {
		ref = d.Added
	}
	return r.staleness(d, ref, now)
}

func (r Rotation) staleness(d RotDisk, ref int64, now time.Time) (bool, string) {
	if len(r.Disks) < 2 && len(d.Days) == 0 {
		return false, ""
	}
	last := time.Unix(ref, 0)
	if len(d.Days) > 0 {
		var turns []time.Time
		day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
		for i := 1; i <= 400 && len(turns) < 2; i++ {
			t := day.AddDate(0, 0, -i)
			if d.PlannedOn(t) {
				turns = append(turns, t)
			}
		}
		if len(turns) == 2 {
			if last.Before(turns[1]) {
				return true, fmt.Sprintf("laut Wechselplan (%s) zuletzt am %s %s und am %s %s dran", d.PlanText(),
					weekdayShort[isoWeekday(turns[0])], turns[0].Format("02.01."), weekdayShort[isoWeekday(turns[1])], turns[1].Format("02.01."))
			}
			return false, ""
		}
	}
	days := len(r.Disks)*r.RhythmDays() + r.RhythmDays() + 1
	if now.Sub(last) > time.Duration(days)*24*time.Hour {
		every := "täglich"
		if r.Rhythm == "weekly" {
			every = "wöchentlich"
		}
		return true, fmt.Sprintf("bei %s wechselnden %d Platten ist jede spätestens alle %d Tage dran – ohne Wechselplan gilt sie nach %d Tagen als vergessen",
			every, len(r.Disks), len(r.Disks)*r.RhythmDays(), days)
	}
	return false, ""
}
