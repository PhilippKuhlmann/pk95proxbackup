package core

import (
	"context"
	"sort"
	"sync"
	"time"
)

// Upcoming is one scheduled start, as the overview lists it under "Als Nächstes".
type Upcoming struct {
	Start    int64  `json:"start"`
	Group    string `json:"group"` // backup, copy, usb, restoretest, host, update
	Title    string `json:"title"`
	Sub      string `json:"sub"`
	Link     string `json:"link"`
	Duration int64  `json:"duration,omitempty"` // typical run time in seconds
}

// upcomingGroups are the runs the overview names; housekeeping (prune, gc, verify) and
// maintenance windows (shown as a callout) stay on the time plan.
var upcomingGroups = map[string]bool{"backup": true, "copy": true, "usb": true, "restoretest": true, "host": true, "update": true}

type upcomingRuntime struct {
	mu    sync.Mutex
	built time.Time
	list  []Upcoming
}

// UpcomingRuns returns the next n scheduled starts from now on (built at most once a minute,
// as the time plan asks every Proxmox VE and Backup Server).
func (c *Core) UpcomingRuns(ctx context.Context, now time.Time, n int) []Upcoming {
	c.upcoming.mu.Lock()
	defer c.upcoming.mu.Unlock()
	if now.Sub(c.upcoming.built) >= time.Minute || c.upcoming.list == nil {
		c.upcoming.list = upcomingFrom(c.Timeline(ctx, now), now)
		c.upcoming.built = now
	}
	out := []Upcoming{}
	for _, u := range c.upcoming.list {
		if len(out) == n {
			break
		}
		if u.Start >= now.Unix() {
			out = append(out, u)
		}
	}
	return out
}

func upcomingFrom(tl Timeline, now time.Time) []Upcoming {
	list := []Upcoming{}
	for _, it := range tl.Items {
		if !it.Enabled || it.Problem != "" || !upcomingGroups[it.Group] {
			continue
		}
		dur := it.Typical
		if dur == 0 && !it.Estimated {
			dur = it.Duration
		}
		for _, s := range it.Starts {
			if s >= now.Unix() {
				list = append(list, Upcoming{Start: s, Group: it.Group, Title: it.Title, Sub: it.Sub, Link: it.Link, Duration: dur})
			}
		}
	}
	sort.SliceStable(list, func(i, j int) bool { return list[i].Start < list[j].Start })
	return list
}
