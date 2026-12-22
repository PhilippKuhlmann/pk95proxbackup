package core

import (
	"context"
	"log"
	"time"

	"pk95proxbackup/internal/notify"
)

// notifySource is the event source of messages about the notification channels themselves.
const notifySource = "Benachrichtigungen"

// NotifyFailure is a notification channel whose last delivery failed. It stays until the
// channel delivers again (a message or the test button) or is switched off.
type NotifyFailure struct {
	Channel string `json:"channel"`
	Label   string `json:"label"`
	Error   string `json:"error"`
	Since   int64  `json:"since"` // first failure in a row
	Last    int64  `json:"last"`
	Count   int    `json:"count"`
}

var notifyChannels = []string{notify.ChannelMail, notify.ChannelHook, notify.ChannelTelegram}

func channelOn(s notify.Settings, ch string) bool {
	switch ch {
	case notify.ChannelMail:
		return s.MailEnabled
	case notify.ChannelHook:
		return s.HookEnabled
	case notify.ChannelTelegram:
		return s.TelegramEnabled
	}
	return false
}

func switchOff(s *notify.Settings, ch string) {
	switch ch {
	case notify.ChannelMail:
		s.MailEnabled = false
	case notify.ChannelHook:
		s.HookEnabled = false
	case notify.ChannelTelegram:
		s.TelegramEnabled = false
	}
}

// notifyHealth reads the failing channels; the caller holds notifyMu.
func (c *Core) notifyHealth() map[string]NotifyFailure {
	m := map[string]NotifyFailure{}
	_ = c.St.GetSetting("notify_health", &m)
	if m == nil {
		m = map[string]NotifyFailure{}
	}
	return m
}

// NotifyFailures lists the switched-on channels whose last delivery failed.
func (c *Core) NotifyFailures() []NotifyFailure {
	c.notifyMu.Lock()
	m := c.notifyHealth()
	c.notifyMu.Unlock()
	ns := c.NotifySettings()
	out := []NotifyFailure{}
	for _, ch := range notifyChannels {
		if f, ok := m[ch]; ok && channelOn(ns, ch) {
			out = append(out, f)
		}
	}
	return out
}

// deliver sends a notification and keeps track of the channels that fail.
func (c *Core) deliver(ctx context.Context, ns notify.Settings, m notify.Message) error {
	// Nobody waits for these messages: a passing network error gets a second try.
	res := notify.SendEach(notify.WithRetry(ctx), ns, m)
	c.noteDelivery(res, false)
	return notify.JoinResults(res)
}

// ClearNotifyFailure forgets the failures of a channel after the admin fixed it. Should it
// still fail, the next message reports it again.
func (c *Core) ClearNotifyFailure(ch, who string) bool {
	c.notifyMu.Lock()
	m := c.notifyHealth()
	_, had := m[ch]
	if had {
		delete(m, ch)
		if err := c.St.SetSetting("notify_health", m); err != nil {
			log.Printf("notify_health: %v", err)
		}
	}
	c.notifyMu.Unlock()
	if had {
		c.Record("info", notifySource, "Störung bei Benachrichtigung per "+notify.ChannelLabel(ch)+" als behoben markiert",
			"Von "+who+". Schlägt der Versand weiter fehl, meldet die nächste Nachricht es erneut.")
	}
	return had
}

// NoteTestDelivery takes the result of a test message: a channel that delivered works again.
// Failures are not recorded – the person who pressed the button sees them.
func (c *Core) NoteTestDelivery(res map[string]error) {
	c.noteDelivery(res, true)
}

// noteDelivery records which channels failed or work again. A channel that starts failing
// is reported once – in the log of the appliance and over the channels that still work –
// and once more when it delivers again.
func (c *Core) noteDelivery(res map[string]error, onlyHeal bool) {
	now := time.Now().Unix()
	var broke, healed []string
	c.notifyMu.Lock()
	m := c.notifyHealth()
	changed := false
	for _, ch := range notifyChannels {
		err, tried := res[ch]
		if !tried {
			continue
		}
		f, had := m[ch]
		if err == nil {
			if had {
				delete(m, ch)
				healed = append(healed, ch)
				changed = true
			}
			continue
		}
		if onlyHeal {
			continue
		}
		if !had {
			f = NotifyFailure{Channel: ch, Label: notify.ChannelLabel(ch), Since: now}
			broke = append(broke, ch)
		}
		f.Error, f.Last, f.Count = err.Error(), now, f.Count+1
		m[ch] = f
		changed = true
	}
	if changed {
		if err := c.St.SetSetting("notify_health", m); err != nil {
			log.Printf("notify_health: %v", err)
		}
	}
	c.notifyMu.Unlock()

	for _, ch := range broke {
		title := "Benachrichtigung per " + notify.ChannelLabel(ch) + " fehlgeschlagen"
		body := res[ch].Error() + "\n\nSolange das so ist, kommen über diesen Weg keine Meldungen an. " +
			"Die Einstellungen unter Benachrichtigungen prüfen und eine Testnachricht schicken."
		c.Record("warning", notifySource, title, body)
		if c.muteNotice() {
			continue
		}
		// Tell it over the channels that still work.
		other := c.NotifySettings()
		for _, x := range notifyChannels {
			if res[x] != nil {
				switchOff(&other, x)
			}
		}
		msg := c.Message("warning", notifySource, title, body, nil)
		msg.Category = EventCategory(notifySource, title)
		if !other.WantsAny(msg) {
			continue
		}
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
			defer cancel()
			if err := c.deliver(ctx, other, msg); err != nil {
				log.Printf("notify: %v", err)
			}
		}()
	}
	for _, ch := range healed {
		c.Event("info", notifySource, "Benachrichtigung per "+notify.ChannelLabel(ch)+" funktioniert wieder", "")
	}
}
