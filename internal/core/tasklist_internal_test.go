package core

import (
	"fmt"
	"testing"
)

func row(typ, guest, target string, start, end int64, status string) TaskRow {
	t := TaskInfo{Source: "pbs:a", Server: "A", UPID: fmt.Sprintf("%s-%s-%d", typ, guest, start), Type: typ, StartTime: start, EndTime: end, Status: status}
	return TaskRow{TaskInfo: t, Result: taskResult(t), Guest: guest, Target: target}
}

// A night with a task per guest is one line; other datastores, other nights, jobs of their own
// and what still runs are not.
func TestPageTasksJoins(t *testing.T) {
	var all []TaskRow
	add := func(r TaskRow) { all = append([]TaskRow{r}, all...) } // newest first
	for night := int64(0); night < 2; night++ {
		at := 100000 + night*86400
		for g := int64(0); g < 40; g++ {
			status := "OK"
			if night == 1 && g == 3 {
				status = "connection error"
			}
			add(row("backup", fmt.Sprintf("%d x", 100+g), "local", at+g*60, at+g*60+50, status))
			if g == 5 {
				add(row("garbage_collection", "", "local", at+g*60+1, at+g*60+20, "OK"))
			}
		}
		add(row("backup", "7 other", "usb", at+41*60, at+42*60, "OK"))
	}
	add(row("backup", "100 x", "local", 100000+86400+41*60, 0, ""))

	p := pageTasks(all, TaskQuery{Page: 1})
	if p.Total != 85 || len(p.Lines) != 7 || p.Pages != 1 {
		t.Fatalf("total %d, lines %d, pages %d", p.Total, len(p.Lines), p.Pages)
	}
	var night *TaskLine
	for i, l := range p.Lines {
		if l.Count == 40 && l.Errors == 1 {
			night = &p.Lines[i]
		}
	}
	if night == nil || night.Start != 186400 || night.End != 186400+39*60+50 {
		t.Fatalf("second night: %+v", night)
	}
	if k := p.Kinds[0]; k.Kind != "backup" || k.Count != 83 || k.Errors != 1 || k.Running != 1 || k.Last == nil || k.Last.Result != "running" {
		t.Fatalf("backups: %+v", k)
	}

	// errors stand on their own, with their reason
	p = pageTasks(all, TaskQuery{State: "error", Page: 1})
	if p.Total != 1 || p.Lines[0].Tasks[0].Guest != "103 x" {
		t.Fatalf("errors: %+v", p.Lines)
	}
	// the numbers of the kinds do not depend on the chosen kind
	p = pageTasks(all, TaskQuery{Kind: "cleanup", Page: 1})
	if p.Total != 2 || p.Kinds[0].Count != 83 || p.Kinds[3].Count != 2 {
		t.Fatalf("cleanup: %d %+v", p.Total, p.Kinds)
	}
	if p = pageTasks(all, TaskQuery{Search: "OTHER", Page: 1}); p.Total != 2 {
		t.Fatalf("search: %d", p.Total)
	}
}

func TestPageTasksPages(t *testing.T) {
	var all []TaskRow
	for i := int64(60); i > 0; i-- {
		all = append(all, row("prunejob", "", "s", i*100, i*100+5, "OK"))
	}
	for _, c := range []struct{ ask, page, lines int }{{0, 1, 25}, {1, 1, 25}, {3, 3, 10}, {99, 3, 10}} {
		p := pageTasks(all, TaskQuery{Page: c.ask})
		if p.Page != c.page || p.Pages != 3 || len(p.Lines) != c.lines {
			t.Errorf("page %d: got %d of %d with %d lines", c.ask, p.Page, p.Pages, len(p.Lines))
		}
	}
	if p := pageTasks(nil, TaskQuery{Page: 2}); p.Page != 1 || p.Pages != 1 || p.Lines == nil {
		t.Errorf("empty list: %+v", p)
	}
}

func TestTaskSubject(t *testing.T) {
	names := map[string]string{"vm/100": "dc01", "ct/110": "pihole"}
	targets := map[string]string{"pk95r-x-a": "Wechselplatte Platte A"}
	for _, c := range []struct{ src, typ, id, guest, target string }{
		{"pbs:a", "backup", "local:vm/100", "100 dc01", "local"},
		{"pbs:a", "backup", `local:ct\x2f110`, "110 pihole", "local"},
		{"pbs:a", "verify_snapshot", "local:ns/kunde:vm/100/2026-01-01T00:00:00Z", "100 dc01", "local"},
		{"pbs:a", "syncjob", "-:local:usb::pk95r-x-a", "", "Wechselplatte Platte A"},
		{"pbs:a", "syncjob", "buero:offsite:backup::pk95-sync", "", "offsite → backup"},
		{"pbs:a", "garbage_collection", "local", "", "local"},
		{"pve:c", "vzdump", "110", "110 pihole", ""},
		{"pve:c", "vzdump", "", "", ""},
	} {
		if g, tg := taskSubject(TaskInfo{Source: c.src, Type: c.typ, ID: c.id}, names, targets); g != c.guest || tg != c.target {
			t.Errorf("%s %s: %q %q, want %q %q", c.typ, c.id, g, tg, c.guest, c.target)
		}
	}
}
