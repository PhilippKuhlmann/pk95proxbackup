package prox

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

// PruneSpec is a retention setting in Proxmox VE's property-string form
// ("keep-last=3,keep-daily=7"). Newer Proxmox VE versions return it as an object
// ({"keep-last":3,"keep-daily":"7"}); both forms are read into the string form.
type PruneSpec string

// pruneKeys is the order Proxmox VE itself writes the keep options in.
var pruneKeys = []string{"keep-all", "keep-last", "keep-hourly", "keep-daily", "keep-weekly", "keep-monthly", "keep-yearly"}

func (p *PruneSpec) UnmarshalJSON(b []byte) error {
	if string(b) == "null" {
		*p = ""
		return nil
	}
	var s string
	if err := json.Unmarshal(b, &s); err == nil {
		*p = PruneSpec(s)
		return nil
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(b, &m); err != nil {
		return fmt.Errorf("prune-backups: %w", err)
	}
	keys := make([]string, 0, len(m))
	for _, k := range pruneKeys {
		if _, ok := m[k]; ok {
			keys = append(keys, k)
		}
	}
	// Keys this code does not know yet follow in a stable order.
	var rest []string
	for k := range m {
		if !contains(pruneKeys, k) {
			rest = append(rest, k)
		}
	}
	sort.Strings(rest)
	var parts []string
	for _, k := range append(keys, rest...) {
		var v flexString
		if json.Unmarshal(m[k], &v) != nil || v == "" {
			continue
		}
		parts = append(parts, k+"="+string(v))
	}
	*p = PruneSpec(strings.Join(parts, ","))
	return nil
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}
