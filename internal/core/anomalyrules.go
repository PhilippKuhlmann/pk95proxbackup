package core

import (
	"context"

	"math"
	"regexp"
	"sort"
	"strings"
)

// The limits that make a backup unusual: for all guests, and different ones (or none) for
// guests whose data changes a lot by nature, like a database server.

// AnomalyRule is one set of limits. In a guest's own rule a zero value means the default.
type AnomalyRule struct {
	Off       bool    `json:"off,omitempty"`        // do not check this guest
	Factor    float64 `json:"factor,omitempty"`     // unusual from this many times the usual new data …
	MinUpGiB  float64 `json:"min_up_gib,omitempty"` // … and at least this much new data
	ShrinkPct int     `json:"shrink_pct,omitempty"` // unusual below this share of the usual size; -1: never
}

// AnomalyRules are the limits for all guests and those of single guests ("vm/102").
type AnomalyRules struct {
	Default AnomalyRule            `json:"default"`
	Guests  map[string]AnomalyRule `json:"guests"`
}

// DefaultAnomalyRule are the limits as shipped.
var DefaultAnomalyRule = AnomalyRule{Factor: anomalyBurstFactor, MinUpGiB: float64(anomalyBurstMin) / (1 << 30), ShrinkPct: 50}

// AnomalyRules returns the stored limits, filled up with the shipped ones.
func (c *Core) AnomalyRules() AnomalyRules {
	var r AnomalyRules
	_ = c.St.GetSetting("anomaly_rules", &r)
	r.Default = r.Default.over(DefaultAnomalyRule)
	r.Default.Off = false
	if r.Guests == nil {
		r.Guests = map[string]AnomalyRule{}
	}
	return r
}

var guestKey = regexp.MustCompile(`^(vm|ct)/[0-9]{1,9}$`)

// SetAnomalyRules checks and stores the limits. The errors name the field.
func (c *Core) SetAnomalyRules(r AnomalyRules) map[string]string {
	errs := map[string]string{}
	r.Default.Off = false
	r.Default.check("", false, errs)
	for k, g := range r.Guests {
		if !guestKey.MatchString(k) {
			errs["guests"] = "Unbekannter Gast " + k + "."
			continue
		}
		g.check(k+".", true, errs)
		if g == (AnomalyRule{}) {
			delete(r.Guests, k) // nothing of its own left
		}
	}
	if len(errs) > 0 {
		return errs
	}
	if err := c.St.SetSetting("anomaly_rules", r); err != nil {
		errs["factor"] = err.Error()
	}
	return errs
}

func (r AnomalyRule) check(prefix string, own bool, errs map[string]string) {
	if r.Factor != 0 || !own {
		if r.Factor < 1.5 || r.Factor > 100 || math.IsNaN(r.Factor) {
			errs[prefix+"factor"] = "Zwischen 1,5 und 100."
		}
	}
	if r.MinUpGiB != 0 || !own {
		if r.MinUpGiB < 0.1 || r.MinUpGiB > 10000 || math.IsNaN(r.MinUpGiB) {
			errs[prefix+"min_up_gib"] = "Zwischen 0,1 und 10000 GiB."
		}
	}
	if r.ShrinkPct != 0 && r.ShrinkPct != -1 && (r.ShrinkPct < 5 || r.ShrinkPct > 95) {
		errs[prefix+"shrink_pct"] = "Zwischen 5 und 95 %, oder aus."
	}
}

// over fills the zero values of r from base.
func (r AnomalyRule) over(base AnomalyRule) AnomalyRule {
	out := base
	out.Off = r.Off
	if r.Factor != 0 {
		out.Factor = r.Factor
	}
	if r.MinUpGiB != 0 {
		out.MinUpGiB = r.MinUpGiB
	}
	if r.ShrinkPct != 0 {
		out.ShrinkPct = r.ShrinkPct
	}
	return out
}

// For returns the limits that apply to a guest.
func (r AnomalyRules) For(typ, id string) AnomalyRule {
	return r.Guests[typ+"/"+id].over(r.Default)
}

func (r AnomalyRule) minUp() int64 { return int64(r.MinUpGiB * (1 << 30)) }

// GuestNormal is what counts as normal for the backups of a guest on one datastore, and from
// where on a backup is unusual.
type GuestNormal struct {
	ServerID   string      `json:"server_id"`
	ServerName string      `json:"server_name"`
	Store      string      `json:"store"`
	NS         string      `json:"ns,omitempty"`
	Type       string      `json:"type"`
	GuestID    string      `json:"guest_id"`
	Name       string      `json:"name,omitempty"`
	Count      int         `json:"count"`           // backups the normal value is taken from
	Need       int         `json:"need"`            // backups needed before anything is judged
	Since      int64       `json:"since,omitempty"` // counted from this checked backup on
	NormalUp   int64       `json:"normal_up"`
	NormalSize int64       `json:"normal_size,omitempty"`
	BurstAt    int64       `json:"burst_at,omitempty"`  // unusual from this much new data
	ShrinkAt   int64       `json:"shrink_at,omitempty"` // unusual below this size
	Last       int64       `json:"last"`
	LastUp     int64       `json:"last_up"`
	LastSize   int64       `json:"last_size,omitempty"`
	Rule       AnomalyRule `json:"rule"`
	Own        bool        `json:"own"` // the guest has limits of its own
}

// AnomalyNormals lists the normal values the appliance learned, by guest and datastore.
func (c *Core) AnomalyNormals(ctx context.Context) []GuestNormal {
	st := c.anomalyState()
	rules := c.AnomalyRules()
	servers := map[string]string{}
	if list, err := c.Servers(); err == nil {
		for _, s := range list {
			servers[s.ID] = s.Name
		}
	}
	var names map[string]string
	out := []GuestNormal{}
	for key, hist := range st.Hist {
		parts := strings.Split(key, "|")
		typ, id, ok := strings.Cut(parts[len(parts)-1], "/")
		if len(parts) != 4 || !ok || len(hist) == 0 {
			continue
		}
		if names == nil {
			names = c.guestNames(ctx)
		}
		guest := BackupAnomaly{ServerID: parts[0], Store: parts[1], NS: parts[2], Type: typ, GuestID: id}
		last := hist[len(hist)-1]
		since := normalSince(st.List, guest, math.MaxInt64)
		base, need := normalBase(hist, math.MaxInt64, since)
		rule := rules.For(typ, id)
		_, own := rules.Guests[typ+"/"+id]
		g := GuestNormal{ServerID: parts[0], ServerName: servers[parts[0]], Store: parts[1], NS: parts[2], Type: typ, GuestID: id, Name: names[typ+"/"+id],
			Count: len(base), Need: need, Since: since, Last: last.T, LastUp: last.Up, LastSize: last.Size, Rule: rule, Own: own}
		g.NormalUp, g.NormalSize = normalValues(base, need)
		if len(base) >= need && !rule.Off {
			g.BurstAt, g.ShrinkAt = limits(g.NormalUp, g.NormalSize, rule)
		}
		out = append(out, g)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if a.Type+a.GuestID != b.Type+b.GuestID {
			return len(a.GuestID) < len(b.GuestID) || len(a.GuestID) == len(b.GuestID) && a.GuestID+a.Type < b.GuestID+b.Type
		}
		return a.Last > b.Last
	})
	return out
}

// limits turns the normal values into the amounts from where on a backup is unusual (0: never).
func limits(normalUp, normalSize int64, r AnomalyRule) (burstAt, shrinkAt int64) {
	burstAt = max(r.minUp(), int64(float64(max(normalUp, anomalyBurstFloor))*r.Factor))
	if r.ShrinkPct > 0 && normalSize >= anomalyShrinkMin {
		shrinkAt = normalSize * int64(r.ShrinkPct) / 100
	}
	return burstAt, shrinkAt
}
