package core

import (
	"fmt"
	"maps"
	"time"
)

// Outages of Backup Servers and Proxmox VE: a server that misses a check is not reported at
// once. Updates and restarts of its services take a minute or two, and a message about that only
// teaches people to ignore messages. Only an outage that lasts is sent; a short one is written to
// the log of the appliance. The overview shows a missing server at once either way.

const (
	// outageDelay is how long a server must be away before it is reported.
	outageDelay = 5 * time.Minute
	outagesKey  = "outages"
)

// outage is a server that does not answer. It is stored, so that a restart of the appliance
// (its own update, for example) neither loses an outage nor reports it twice.
type outage struct {
	Since    int64  `json:"since"`
	Reported bool   `json:"reported,omitempty"`
	Error    string `json:"error,omitempty"`
}

func (c *Core) outages() map[string]outage {
	m := map[string]outage{}
	_ = c.St.GetSetting(outagesKey, &m)
	return m
}

// watchOutages follows which servers answer. planned are the Backup Servers the appliance
// restarted itself: followRestarts reports those.
func (c *Core) watchOutages(cur *Overview, planned map[string]bool, now time.Time) {
	old := c.outages()
	next := map[string]outage{} // servers that were removed drop out
	for _, s := range cur.Servers {
		if key := "pbs:" + s.ID; !planned[s.ID] {
			c.watchOutage(old, next, key, s.Name, "Backup-Server", s.Online, s.Error, now)
		}
	}
	for _, s := range cur.Clusters {
		c.watchOutage(old, next, "pve:"+s.ID, s.Name, "Proxmox VE", s.Online, s.Error, now)
	}
	if !maps.Equal(old, next) {
		_ = c.St.SetSetting(outagesKey, next)
	}
}

func (c *Core) watchOutage(old, next map[string]outage, key, name, what string, online bool, errText string, now time.Time) {
	o, away := old[key]
	since := time.Unix(o.Since, 0)
	switch {
	case !online && !away:
		next[key] = outage{Since: now.Unix(), Error: errText}
	case !online:
		if !o.Reported && now.Sub(since) >= outageDelay {
			o.Reported = true
			c.Event("critical", name, what+" nicht erreichbar",
				fmt.Sprintf("Seit %s keine Antwort (%s). %s", clockText(since, now), outageMinutes(now.Sub(since)), errText))
		}
		next[key] = o
	case away && o.Reported:
		c.Event("info", name, what+" wieder erreichbar",
			fmt.Sprintf("Keine Antwort seit %s, nach %s wieder da.", clockText(since, now), outageMinutes(now.Sub(since))))
	case away:
		c.Record("info", name, what+" war kurz nicht erreichbar",
			fmt.Sprintf("Keine Antwort seit %s, nach %s wieder da. %s", clockText(since, now), outageMinutes(now.Sub(since)), o.Error))
	}
}

// clockText is a time of day, with the date when it was not today.
func clockText(t, now time.Time) string {
	if t.Format(time.DateOnly) == now.Format(time.DateOnly) {
		return t.Format("15:04") + " Uhr"
	}
	return t.Format("02.01. 15:04") + " Uhr"
}

func outageMinutes(d time.Duration) string {
	m := int(d.Minutes() + 0.5)
	switch {
	case m <= 1:
		return "etwa einer Minute"
	case m < 120:
		return fmt.Sprintf("etwa %d Minuten", m)
	}
	return fmt.Sprintf("etwa %d Stunden", int(d.Hours()+0.5))
}
