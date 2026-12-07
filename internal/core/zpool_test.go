package core_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
	"pk95proxbackup/internal/prox"
)

func TestParseZScan(t *testing.T) {
	z := core.ParseZScan("resilver in progress since Mon Dec 7 16:09:11 2026\n\t484G / 6.40T scanned at 3.19G/s, 120G / 6.40T issued\n\t118G resilvered, 1.83% done, 05:12:40 to go")
	if z.Kind != "resilver" || !z.Running || z.Percent != 1.83 || z.ETA != "05:12:40" || z.Since == 0 || z.DoneAt != 0 {
		t.Fatalf("running resilver: %+v", z)
	}
	z = core.ParseZScan("scrub repaired 0B in 04:58:18 with 0 errors on Sun Jun 14 05:31:02 2026")
	want := time.Date(2026, 6, 14, 5, 31, 2, 0, time.Local).Unix()
	if z.Kind != "scrub" || z.Running || z.DoneAt != want || z.Errors != 0 {
		t.Fatalf("finished scrub: %+v", z)
	}
	z = core.ParseZScan("resilver in progress since Mon Dec 7 15:46:02 2026 0B resilvered, 0.00% done, no estimated completion time")
	if z.Percent != 0 || z.ETA != "" {
		t.Fatalf("start of a resilver: %+v", z)
	}
	if z := core.ParseZScan("none requested"); z.Kind != "" || z.Percent != -1 {
		t.Fatalf("no scan: %+v", z)
	}
}

func poolOf(c *core.Core, name string) (core.ZPoolState, bool) {
	for _, z := range c.ZPools() {
		if z.Name == name {
			return z, true
		}
	}
	return core.ZPoolState{}, false
}

func devOf(z core.ZPoolState, serial string) (core.ZPoolDev, bool) {
	for _, d := range z.Devices {
		if d.Serial == serial {
			return d, true
		}
	}
	return core.ZPoolDev{}, false
}

// A RAIDZ1 pool loses a disk: the appliance reports it, finds the failed disk by its serial
// number, offers the new disk (not the pool disks, not the virtual system disk), clears it only
// with the right serial number and hands out the replace command.
func TestZPoolReplace(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pbs := fake.Current.Offsite
	fake.DemoZFS(pbs)
	c.CheckDisksNow(ctx)

	z, ok := poolOf(c, "hddpool")
	if !ok {
		t.Fatalf("pool not listed: %+v", c.ZPools())
	}
	if z.Health != "DEGRADED" || z.Status != "error" || len(z.Problems) == 0 || !strings.Contains(z.Problems[0], "ZC1A91E7") {
		t.Fatalf("degraded pool: %+v", z)
	}
	if z.Source != "pbs:buero" || z.LastScrub == 0 {
		t.Fatalf("host/last scrub: %+v", z)
	}
	bad, ok := devOf(z, "ZC1A91E7")
	if !ok || !bad.Replace || !bad.Present || bad.Disk != "sdd" || bad.Smart != "error" {
		t.Fatalf("failed disk: %+v", bad)
	}
	if good, _ := devOf(z, "ZC1BMAZ9"); good.Replace || good.Disk != "sdc" {
		t.Fatalf("healthy disk: %+v", good)
	}
	evs, _ := c.St.Events(ctx, "", 0, 30)
	found := false
	for _, e := range evs {
		if strings.Contains(e.Title, "ZFS-Pool eingeschränkt: hddpool") && e.Severity == "critical" {
			found = true
		}
	}
	if !found {
		t.Fatal("no event for the degraded pool")
	}

	info, err := c.ZReplaceInfo(ctx, z.ID, bad.Name)
	if err != nil {
		t.Fatal(err)
	}
	if len(info.Candidates) != 1 || info.Candidates[0].Name != "sdg" {
		t.Fatalf("candidates: %+v", info.Candidates)
	}
	cd := info.Candidates[0]
	if cd.Empty || !cd.Stable || cd.TooSmall || cd.ByID != "/dev/disk/by-id/wwn-0x5000c500d41c4b34" {
		t.Fatalf("new disk: %+v", cd)
	}
	if cd.Command != "zpool replace hddpool /dev/disk/by-id/wwn-0x5000c500b4c31be7-part1 /dev/disk/by-id/wwn-0x5000c500d41c4b34" {
		t.Fatalf("command: %s", cd.Command)
	}
	if info.Offline != "zpool offline hddpool /dev/disk/by-id/wwn-0x5000c500b4c31be7-part1" || !info.CanWipe {
		t.Fatalf("offline/wipe: %+v", info)
	}

	// a disk of the pool is never cleared; the serial number must match
	if _, err := c.WipeForReplace(ctx, z.ID, bad.Name, "sdc", "ZC1BMAZ9"); err == nil {
		t.Fatal("pool disk cleared")
	}
	if _, err := c.WipeForReplace(ctx, z.ID, bad.Name, "sdg", "ZC1BMAZ9"); err == nil {
		t.Fatal("cleared with the wrong serial number")
	}
	info, err = c.WipeForReplace(ctx, z.ID, bad.Name, "sdg", "WJG1VT5L")
	if err != nil {
		t.Fatal(err)
	}
	if len(info.Candidates) != 1 || !info.Candidates[0].Empty {
		t.Fatalf("after clearing: %+v", info.Candidates)
	}

	// The old disk is pulled and the names move up: the new disk is now sdd. ZFS lists the
	// missing disk by its GUID – it is found by its WWN, not by the name sdd.
	pbs.PullDisk("sdd")
	nd, _ := pbs.PullDisk("sdg")
	nd.Name, nd.DevPath = "sdd", "/dev/sdd"
	pbs.PlugDisk(nd)
	pbs.SetSmart("sdd", fake.SmartATA("passed", 0, 0, 14, 33))
	pbs.SetZPool(fake.ZPool{Name: "hddpool", State: "DEGRADED", Size: z.Size, Alloc: z.Alloc, Errors: "No known data errors",
		Scan: "resilver in progress since Mon Dec 7 16:09:11 2026 484G / 6.40T scanned at 3.19G/s, 120G / 6.40T issued 118G resilvered, 12.50% done, 03:40:00 to go",
		Devs: []fake.ZDev{{Name: "raidz1-0", State: "DEGRADED"},
			{Name: "/dev/disk/by-id/wwn-0x5000c500b699bcb6-part1", State: "ONLINE", Depth: 1},
			{Name: "replacing-1", State: "DEGRADED", Depth: 1},
			{Name: "18385667572075453293", State: "UNAVAIL", Depth: 2, Msg: "was /dev/disk/by-id/wwn-0x5000c500b4c31be7-part1"},
			{Name: "/dev/disk/by-id/wwn-0x5000c500d41c4b34", State: "ONLINE", Depth: 2},
			{Name: "/dev/disk/by-id/wwn-0x5000cca250de6aea-part1", State: "ONLINE", Depth: 1},
			{Name: "/dev/disk/by-id/wwn-0x5000c500b2bef023-part1", State: "ONLINE", Depth: 1}}})
	c.CheckDisksNow(ctx)
	z, _ = poolOf(c, "hddpool")
	gone, ok := devOf(z, "ZC1A91E7")
	if !ok || gone.Present || gone.Disk != "" || !gone.InReplace || gone.Replace {
		t.Fatalf("missing disk: %+v", gone)
	}
	if nw, ok := devOf(z, "WJG1VT5L"); !ok || nw.Disk != "sdd" || !nw.InReplace {
		t.Fatalf("new disk: %+v", nw)
	}
	if !z.Scan.Running || z.Scan.Kind != "resilver" || z.Scan.Percent != 12.5 || z.LastScrub == 0 {
		t.Fatalf("resilver: %+v", z.Scan)
	}

	// resilver done: the pool is whole again
	pbs.SetZPool(fake.ZPool{Name: "hddpool", State: "ONLINE", Size: z.Size, Alloc: z.Alloc, Errors: "No known data errors",
		Scan: "resilvered 1.60T in 05:12:40 with 0 errors on Mon Dec 7 21:21:51 2026",
		Devs: []fake.ZDev{{Name: "raidz1-0", State: "ONLINE"},
			{Name: "/dev/disk/by-id/wwn-0x5000c500b699bcb6-part1", State: "ONLINE", Depth: 1},
			{Name: "/dev/disk/by-id/wwn-0x5000c500d41c4b34", State: "ONLINE", Depth: 1},
			{Name: "/dev/disk/by-id/wwn-0x5000cca250de6aea-part1", State: "ONLINE", Depth: 1},
			{Name: "/dev/disk/by-id/wwn-0x5000c500b2bef023-part1", State: "ONLINE", Depth: 1}}})
	c.CheckDisksNow(ctx)
	z, _ = poolOf(c, "hddpool")
	// the last scrub was half a year ago: now one is due (the event of the pool asks for it)
	if z.Health != "ONLINE" || z.Status != "warning" || len(z.Problems) != 1 || !strings.Contains(z.Problems[0], "kein Scrub") {
		t.Fatalf("whole again: %+v", z)
	}
	if nw, _ := devOf(z, "WJG1VT5L"); nw.Replace || nw.InReplace {
		t.Fatalf("new disk after the resilver: %+v", nw)
	}
	evs, _ = c.St.Events(ctx, "", 0, 30)
	found = false
	for _, e := range evs {
		if strings.Contains(e.Title, "ZFS-Pool wieder vollständig: hddpool") {
			found = true
		}
	}
	if !found {
		t.Fatal("no event for the pool being whole again")
	}
	for _, e := range evs {
		if strings.Contains(e.Title, "ohne Scrub: hddpool") {
			t.Fatal("second message about the scrub next to the one of the pool")
		}
	}
}

// A pool that is fine but has not seen a scrub for 40 days gets a warning – once.
func TestZPoolScrubOverdue(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	pbs := fake.Current.Offsite
	pbs.PlugDisk(prox.Disk{Name: "sdc", DevPath: "/dev/sdc", Size: 4000 << 30, Vendor: "ATA", Model: "WDC WD40EFRX", Serial: "WD-1", WWN: "0x50014ee2b1c2d3e4", DiskType: "hdd", Used: "zfs"})
	dev := []fake.ZDev{{Name: "/dev/disk/by-id/wwn-0x50014ee2b1c2d3e4", State: "ONLINE"}}
	scrubbed := func(t time.Time) string {
		return "scrub repaired 0B in 01:00:00 with 0 errors on " + t.Format("Mon Jan 2 15:04:05 2006")
	}
	pbs.SetZPool(fake.ZPool{Name: "tank", State: "ONLINE", Size: 4000 << 30, Alloc: 100 << 30, Errors: "No known data errors", Scan: scrubbed(time.Now().AddDate(0, 0, -45)), Devs: dev})
	c.CheckDisksNow(ctx)
	c.CheckDisksNow(ctx)
	z, ok := poolOf(c, "tank")
	if !ok || z.Status != "warning" || len(z.Problems) != 1 || !strings.Contains(z.Problems[0], "kein Scrub") {
		t.Fatalf("overdue scrub: %+v", z)
	}
	evs, _ := c.St.Events(ctx, "", 0, 50)
	n := 0
	for _, e := range evs {
		if strings.Contains(e.Title, "ZFS-Pool ohne Scrub: tank") {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("overdue scrub reported %d times", n)
	}
	// a fresh scrub clears it
	pbs.SetZPool(fake.ZPool{Name: "tank", State: "ONLINE", Size: 4000 << 30, Alloc: 100 << 30, Errors: "No known data errors", Scan: scrubbed(time.Now().Add(-time.Hour)), Devs: dev})
	c.CheckDisksNow(ctx)
	if z, _ := poolOf(c, "tank"); z.Status != "ok" || z.ScrubWarned {
		t.Fatalf("after scrub: %+v", z)
	}
}
