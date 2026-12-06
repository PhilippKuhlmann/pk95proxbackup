package notify

import (
	"strings"
	"testing"
)

func TestChannelWants(t *testing.T) {
	s := Settings{MinSeverity: "warning", Channels: map[string]ChannelPrefs{
		ChannelTelegram: {MinSeverity: "critical", Off: []string{"changes", "report"}},
		ChannelHook:     {MinSeverity: "info", Off: []string{"updates"}, Levels: map[string]string{"updates": "problems", "reach": "off", "backups": "all", "space": "errors"}},
	}}
	for _, c := range []struct {
		ch   string
		m    Message
		want bool
	}{
		{ChannelMail, Message{Severity: "warning", Category: "changes"}, true},
		{ChannelMail, Message{Severity: "info", Category: "backups"}, false},         // below the general level
		{ChannelMail, Message{Severity: "error", Category: "updates"}, true},         // "error" counts like critical
		{ChannelTelegram, Message{Severity: "critical", Category: "changes"}, false}, // switched off
		{ChannelTelegram, Message{Severity: "warning", Category: "disks"}, false},    // own level: only errors
		{ChannelTelegram, Message{Severity: "critical", Category: "disks"}, true},
		{ChannelMail, Message{Severity: "info", Category: "report"}, true},      // the report ignores the level
		{ChannelTelegram, Message{Severity: "info", Category: "report"}, false}, // but not the switch
		{ChannelTelegram, Message{Severity: "info"}, true},                      // test messages always
		{ChannelHook, Message{Severity: "info", Category: "updates"}, false},    // only problems (levels win over off)
		{ChannelHook, Message{Severity: "warning", Category: "updates"}, true},
		{ChannelHook, Message{Severity: "critical", Category: "reach"}, false}, // off: not even errors
		{ChannelHook, Message{Severity: "info", Category: "backups"}, true},
		{ChannelHook, Message{Severity: "warning", Category: "space"}, false}, // only errors
		{ChannelHook, Message{Severity: "error", Category: "space"}, true},
		{ChannelMail, Message{Severity: "warning", Category: "space"}, true},
	} {
		if got := s.ChannelWants(c.ch, c.m); got != c.want {
			t.Errorf("%s %+v: got %v", c.ch, c.m, got)
		}
	}
}

// Each mail address gets the kinds of messages chosen for it; an address without its own choice
// gets those of the e-mail channel; test messages go to all.
func TestMailRecipients(t *testing.T) {
	s := Settings{MinSeverity: "info", MailTo: "Chef@firma.de, technik@firma.de, neu@firma.de", Channels: map[string]ChannelPrefs{
		ChannelMail:                 {Levels: map[string]string{"report": "off"}},
		MailKey("chef@firma.de"):    {Levels: map[string]string{"updates": "off", "backups": "all"}},
		MailKey("technik@firma.de"): {Levels: map[string]string{"backups": "off", "updates": "problems"}},
	}}
	for _, c := range []struct {
		m    Message
		want string
	}{
		{Message{Category: "backups", Severity: "info"}, "Chef@firma.de neu@firma.de"},
		{Message{Category: "updates", Severity: "info"}, "neu@firma.de"},
		{Message{Category: "updates", Severity: "critical"}, "technik@firma.de neu@firma.de"},
		{Message{Category: "report", Severity: "info"}, "Chef@firma.de technik@firma.de"},
		{Message{Category: "", Severity: "info"}, "Chef@firma.de technik@firma.de neu@firma.de"},
	} {
		got := strings.Join(s.MailRecipients(c.m), " ")
		if got != c.want {
			t.Errorf("%s/%s: %q, want %q", c.m.Category, c.m.Severity, got, c.want)
		}
		if s.ChannelWants(ChannelMail, c.m) != (c.want != "") {
			t.Errorf("%s/%s: ChannelWants", c.m.Category, c.m.Severity)
		}
	}
	// nobody wants it: the mail channel does not want it either
	s.Channels[MailKey("neu@firma.de")] = ChannelPrefs{Levels: map[string]string{"disks": "off"}}
	s.Channels[MailKey("chef@firma.de")] = ChannelPrefs{Levels: map[string]string{"disks": "off"}}
	s.Channels[MailKey("technik@firma.de")] = ChannelPrefs{Levels: map[string]string{"disks": "off"}}
	if s.ChannelWants(ChannelMail, Message{Category: "disks", Severity: "critical"}) {
		t.Fatal("disk message wanted by no address")
	}
}
