package core

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"pk95proxbackup/internal/prox"
)

// Guests that are deliberately not backed up (a test VM, something rebuilt from scratch in
// minutes): they are not counted or shown as "in no backup job". A mark holds the guest's name:
// a new guest that gets the same ID later is not covered by it.

// NoBackup is the mark of one guest.
type NoBackup struct {
	Name string `json:"name"`
	Note string `json:"note,omitempty"`
	By   string `json:"by,omitempty"`
	At   int64  `json:"at"`
}

var noBackupMu sync.Mutex

func noBackupKey(cluster string, vmid int) string { return cluster + "/" + strconv.Itoa(vmid) }

// NoBackups returns the marks by "cluster/vmid".
func (c *Core) NoBackups() map[string]NoBackup {
	m := map[string]NoBackup{}
	_ = c.St.GetSetting("nobackup", &m)
	if m == nil {
		m = map[string]NoBackup{}
	}
	return m
}

// noBackupOf returns the mark of a guest (nil: none, or one for another guest with that ID).
func noBackupOf(marks map[string]NoBackup, cluster string, g prox.Guest) *NoBackup {
	if m, ok := marks[noBackupKey(cluster, g.VMID)]; ok && m.Name == g.Name {
		return &m
	}
	return nil
}

// SetNoBackup marks a guest as deliberately not backed up (on) or takes the mark away.
func (c *Core) SetNoBackup(ctx context.Context, cluster string, vmid int, on bool, note, by string) error {
	note = strings.TrimSpace(note)
	if utf8.RuneCountInString(note) > 200 {
		return errors.New("Begründung höchstens 200 Zeichen.")
	}
	key := noBackupKey(cluster, vmid)
	if !on {
		noBackupMu.Lock()
		defer noBackupMu.Unlock()
		m := c.NoBackups()
		delete(m, key)
		return c.St.SetSetting("nobackup", m)
	}
	cl, err := c.Cluster(cluster)
	if err != nil {
		return errors.New("Proxmox VE unbekannt.")
	}
	guests, err := c.PVEClient(cl).Guests(ctx)
	if err != nil {
		return err
	}
	name, found := "", false
	for _, g := range guests {
		if g.VMID == vmid && g.Template == 0 {
			name, found = g.Name, true
		}
	}
	if !found {
		return errors.New("Gast " + strconv.Itoa(vmid) + " gibt es auf " + cl.Name + " nicht.")
	}
	noBackupMu.Lock()
	defer noBackupMu.Unlock()
	m := c.NoBackups()
	m[key] = NoBackup{Name: name, Note: note, By: by, At: time.Now().Unix()}
	return c.St.SetSetting("nobackup", m)
}

// withNoBackup counts the guests in no backup job without the marked ones. It works on the
// lists the overview keeps, so a new mark shows at once.
func (c *Core) withNoBackup(ov Overview) Overview {
	marks := c.NoBackups()
	cls := make([]ClusterState, len(ov.Clusters))
	for i, s := range ov.Clusters {
		if s.nb != nil {
			s.NotBackedUp, s.NoBackup = 0, 0
			for _, g := range s.nb {
				if noBackupOf(marks, s.ID, g) != nil {
					s.NoBackup++
				} else {
					s.NotBackedUp++
				}
			}
		}
		cls[i] = s
	}
	ov.Clusters = cls
	return ov
}

// pruneNoBackup drops the marks of guests that are in a backup job again or gone (deleted,
// renamed), on the clusters that said which guests are in no job.
func (c *Core) pruneNoBackup(guests []GuestCoverage, known map[string]bool, marks map[string]NoBackup) {
	keep := map[string]bool{}
	for _, g := range guests {
		if g.NoBackup != nil {
			keep[noBackupKey(g.Cluster, g.VMID)] = true
		}
	}
	var drop []string
	for k := range marks {
		if i := strings.LastIndex(k, "/"); i > 0 && known[k[:i]] && !keep[k] {
			drop = append(drop, k)
		}
	}
	if len(drop) == 0 {
		return
	}
	noBackupMu.Lock()
	defer noBackupMu.Unlock()
	cur := c.NoBackups()
	for _, k := range drop {
		if cur[k].At == marks[k].At { // not set again meanwhile
			delete(cur, k)
		}
	}
	_ = c.St.SetSetting("nobackup", cur)
}
