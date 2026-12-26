package notify

import (
	"slices"
	"strings"
)

// Category is a kind of message the user can switch on or off per channel.
type Category struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Hint  string `json:"hint"`
}

// Categories in the order the settings page shows them.
var Categories = []Category{
	{"backups", "Sicherungen", "Ergebnis der Sicherungsjobs in Proxmox VE, Sicherung der Appliance-Konfiguration"},
	{"copies", "Kopierjobs", "Kopien zwischen Backup-Servern und in die Cloud"},
	{"usb", "USB- und Archiv-Platten", "Kopie fertig, Wechsel fällig, falsche oder beschädigte Platte"},
	{"checks", "Prüfungen und Restore-Tests", "Beschädigte Sicherungen, Ergebnis der Restore-Tests"},
	{"protection", "Auffällige Sicherungen und Löschschutz", "Ungewöhnlich viele neue Daten, viele Sicherungen auf einmal gelöscht"},
	{"space", "Speicherplatz", "Datastore bald oder ganz voll"},
	{"disks", "Festplatten", "SMART-Werte der Platten unter den Sicherungen"},
	{"reach", "Erreichbarkeit", "Backup-Server oder Proxmox VE seit fünf Minuten nicht erreichbar, Freigabe weg, ein Benachrichtigungsweg gestört"},
	{"tasks", "Andere fehlgeschlagene Aufgaben", "Fehler, die in keine andere Gruppe gehören"},
	{"updates", "Updates und Neustarts", "Neue Versionen, eingespielte Updates, Neustarts"},
	{"security", "Anmeldung, Konten und Schlüssel", "Zwei-Faktor-Anmeldung, Konten, Passwörter, Schlüssel"},
	{"changes", "Änderungen an der Einrichtung", "Datastore angelegt, Job gespeichert, Speicher eingetragen …"},
	{"report", "Monatsbericht", "Der Bericht am 1. jedes Monats mit PDF – für den Kunden eine eigene Adresse anlegen und nur das hier einschalten"},
}

// Channel names in Settings.Channels.
const (
	ChannelMail     = "mail"
	ChannelTelegram = "telegram"
	ChannelHook     = "hook"
)

// Levels of a category in one channel.
const (
	LevelAll      = "all"      // every message of this kind
	LevelProblems = "problems" // warnings and errors only
	LevelErrors   = "errors"   // errors only
	LevelOff      = "off"      // nothing
)

// ChannelPrefs say which messages one channel gets. Both filters apply: the level of the
// category and the lowest severity. The settings page now saves MinSeverity "info" with a level
// for every category, so the levels alone decide; "" (never edited, or older settings) means the
// general setting.
type ChannelPrefs struct {
	MinSeverity string            `json:"min_severity,omitempty"` // "" = the general setting
	Off         []string          `json:"off,omitempty"`          // categories switched off (older settings)
	Levels      map[string]string `json:"levels,omitempty"`       // category → all, problems, errors, off
}

// Level is the level of a category in this channel.
func (p ChannelPrefs) Level(cat string) string {
	if l := p.Levels[cat]; l == LevelAll || l == LevelProblems || l == LevelErrors || l == LevelOff {
		return l
	}
	if slices.Contains(p.Off, cat) {
		return LevelOff
	}
	return LevelAll
}

// ChannelWants reports whether a channel gets a message. Messages without category (test
// messages) always go out; the monthly report ignores the severity.
// For e-mail it reports whether at least one address gets it (see MailRecipients).
func (s Settings) ChannelWants(ch string, m Message) bool {
	if ch == ChannelMail && len(MailAddresses(s.MailTo)) > 0 {
		return len(s.MailRecipients(m)) > 0
	}
	return s.prefsWant(s.Channels[ch], m)
}

// MailKey is the key of one e-mail address in Settings.Channels: each address can get its own
// kinds of messages ("mail:chef@example.de"); without one it has those of the e-mail channel.
func MailKey(addr string) string { return ChannelMail + ":" + strings.ToLower(strings.TrimSpace(addr)) }

// MailAddresses splits a list of addresses ("a@x.de, b@y.de").
func MailAddresses(list string) []string {
	var out []string
	for _, a := range strings.Split(list, ",") {
		if a = strings.TrimSpace(a); a != "" {
			out = append(out, a)
		}
	}
	return out
}

// MailPrefs are the kinds of messages an address gets: its own, else those of the e-mail channel.
func (s Settings) MailPrefs(addr string) ChannelPrefs {
	if p, ok := s.Channels[MailKey(addr)]; ok {
		return p
	}
	return s.Channels[ChannelMail]
}

// MailRecipients lists the addresses that get a message.
func (s Settings) MailRecipients(m Message) []string {
	var out []string
	for _, a := range MailAddresses(s.MailTo) {
		if s.prefsWant(s.MailPrefs(a), m) {
			out = append(out, a)
		}
	}
	return out
}

// prefsWant reports whether prefs let a message through. Messages without category (test
// messages) always go out; the monthly report ignores the severity.
func (s Settings) prefsWant(p ChannelPrefs, m Message) bool {
	if m.Category == "" {
		return true
	}
	switch p.Level(m.Category) {
	case LevelOff:
		return false
	case LevelProblems:
		if rank[m.Severity] < rank["warning"] {
			return false
		}
	case LevelErrors:
		if rank[m.Severity] < rank["critical"] {
			return false
		}
	}
	if m.Category == "report" {
		return true
	}
	min := p.MinSeverity
	if min == "" {
		min = s.MinSeverity
	}
	return rank[m.Severity] >= rank[min]
}

// WantsAny reports whether at least one enabled channel gets the message.
func (s Settings) WantsAny(m Message) bool {
	return (s.MailEnabled && s.ChannelWants(ChannelMail, m)) || (s.TelegramEnabled && s.ChannelWants(ChannelTelegram, m)) ||
		(s.HookEnabled && s.ChannelWants(ChannelHook, m))
}
