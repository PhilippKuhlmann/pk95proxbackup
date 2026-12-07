package core_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/fake"
)

// Built-in and USB disks can each be left to another monitoring: then the appliance shows
// nothing about them and reports nothing.
func TestDiskWatch(t *testing.T) {
	c := newCore(t)
	ctx := context.Background()
	if w := c.DiskWatchSettings(); !w.Internal || !w.USB {
		t.Fatalf("default: %+v", w)
	}

	// built-in disks off: a failing NVMe of a Proxmox VE node stays quiet
	if err := c.SetDiskWatch(core.DiskWatch{Internal: false, USB: true}); err != nil {
		t.Fatal(err)
	}
	fake.Current.PVE.SetNodeSmart("pve1", "/dev/nvme0n1", fake.PVESmartNVMe(3, 20, 9130, 41))
	c.CheckDisksNow(ctx)
	list := c.DiskHealths()
	if len(list) == 0 {
		t.Fatal("no USB disk listed")
	}
	for _, h := range list {
		if !h.Removable() {
			t.Fatalf("built-in disk shown: %s %s", h.Host, h.Disk)
		}
	}
	if strings.Contains(eventTitles(t, c), "Samsung SSD 980 PRO") {
		t.Fatal("unwatched disk reported")
	}

	// on again: checked right away and reported
	if err := c.SetDiskWatch(core.DiskWatch{Internal: true, USB: true}); err != nil {
		t.Fatal(err)
	}
	found := false
	for i := 0; i < 100 && !found; i++ {
		c.CheckDisksNow(ctx)
		for _, h := range c.DiskHealths() {
			found = found || (h.Serial == "S5GXNF0R123456" && h.Status == "error")
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !found || !strings.Contains(eventTitles(t, c), "Festplatte bald tauschen: Samsung SSD 980 PRO") {
		t.Fatalf("watched again but not reported:\n%s", eventTitles(t, c))
	}

	// USB disks off: neither the list nor the rotation page show them
	if err := c.SetDiskWatch(core.DiskWatch{Internal: true, USB: false}); err != nil {
		t.Fatal(err)
	}
	for _, h := range c.DiskHealths() {
		if h.Removable() {
			t.Fatalf("USB disk shown: %s %s", h.Host, h.Disk)
		}
	}
	for _, r := range c.RotationStates(ctx) {
		for _, d := range r.Disks {
			if d.Health != nil {
				t.Fatalf("rotation disk health shown: %+v", d.Health)
			}
		}
	}

	// both off: nothing at all
	if err := c.SetDiskWatch(core.DiskWatch{}); err != nil {
		t.Fatal(err)
	}
	c.CheckDisksNow(ctx)
	if n := len(c.DiskHealths()); n != 0 {
		t.Fatalf("%d disks shown with the monitoring off", n)
	}
}
