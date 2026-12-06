package core_test

import (
	"slices"
	"strings"
	"testing"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/notify"
)

// Older monthly report settings with own recipients move into "Was wohin": everyone keeps
// getting what they got.
func TestMoveMonthlyRecipients(t *testing.T) {
	report := notify.Message{Category: "report", Severity: "info"}
	update := notify.Message{Category: "updates", Severity: "info"}
	for _, c := range []struct {
		name     string
		set      core.MonthlySettings
		mail     string // who gets the report by mail
		telegram bool
	}{
		{"own addresses", core.MonthlySettings{To: "chef@kunde.example"}, "chef@kunde.example", true},
		{"only to the customer", core.MonthlySettings{To: "chef@kunde.example", CustomerOnly: true}, "chef@kunde.example", false},
		{"only to the customer, copy to me", core.MonthlySettings{To: "chef@kunde.example, it@service.example", CustomerOnly: true, CopyToMe: true},
			"it@service.example technik@service.example chef@kunde.example", false},
		{"nothing of its own", core.MonthlySettings{CopyToMe: true}, "it@service.example technik@service.example", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			cr := newCore(t)
			ns := notify.Defaults()
			ns.MinSeverity = "info"
			ns.MailEnabled, ns.TelegramEnabled, ns.MailTo = true, true, "it@service.example, technik@service.example"
			ns.Channels = map[string]notify.ChannelPrefs{notify.MailKey("technik@service.example"): {Off: []string{"changes"}}}
			_ = cr.St.SetSetting("notify", ns)
			c.set.Enabled, c.set.Customer = true, "Musterfirma"
			_ = cr.St.SetSetting("monthly", c.set)
			if err := cr.MoveMonthlyRecipientsForTest(); err != nil {
				t.Fatal(err)
			}
			ns = cr.NotifySettings()
			if got := strings.Join(ns.MailRecipients(report), " "); got != c.mail {
				t.Errorf("report by mail: %q, want %q", got, c.mail)
			}
			if ns.ChannelWants(notify.ChannelTelegram, report) != c.telegram {
				t.Errorf("report by telegram: want %v", c.telegram)
			}
			if got := ns.MailRecipients(update); !slices.Equal(got, []string{"it@service.example", "technik@service.example"}) {
				t.Errorf("updates: %v", got) // the customer gets only the report
			}
			if ns.MailPrefs("technik@service.example").Level("changes") != notify.LevelOff {
				t.Error("own choice lost")
			}
			m := cr.Monthly()
			if m.To != "" || m.CustomerOnly || m.CopyToMe || !m.Enabled || m.Customer != "Musterfirma" {
				t.Errorf("monthly after moving: %+v", m)
			}
			if err := cr.MoveMonthlyRecipientsForTest(); err != nil || cr.NotifySettings().MailTo != ns.MailTo {
				t.Errorf("second move changed something: %v", err)
			}
		})
	}
}
