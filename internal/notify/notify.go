// Package notify sends notifications by e-mail (SMTP or Microsoft 365), Telegram and to a webhook (ntfy, Gotify, generic JSON).
package notify

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/smtp"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf8"

	"pk95proxbackup/internal/outbound"
)

// Settings configure the channels.
type Settings struct {
	MinSeverity string `json:"min_severity"` // info, warning, critical

	MailEnabled bool   `json:"mail_enabled"`
	MailVia     string `json:"mail_via,omitempty"` // ViaSMTP ("" as well), ViaMicrosoft
	// Microsoft is the way over Microsoft 365. It is not part of the stored settings: whoever
	// loads them puts it in.
	Microsoft MailService `json:"-"`

	SMTPHost string `json:"smtp_host"`
	SMTPPort int    `json:"smtp_port"`
	SMTPSec  string `json:"smtp_security"` // starttls, tls, none
	SMTPUser string `json:"smtp_user"`
	SMTPPass string `json:"smtp_password,omitempty"`
	MailFrom string `json:"mail_from"`
	MailTo   string `json:"mail_to"`
	// MailLinks shows the "Details ansehen" button in mails – only useful when the
	// recipients can log in to the appliance (customers usually cannot).
	MailLinks bool `json:"mail_links"`

	HookEnabled bool   `json:"hook_enabled"`
	HookKind    string `json:"hook_kind"` // ntfy, gotify, json
	HookURL     string `json:"hook_url"`
	HookToken   string `json:"hook_token,omitempty"`

	TelegramEnabled bool   `json:"telegram_enabled"`
	TelegramToken   string `json:"telegram_token,omitempty"`
	TelegramChat    string `json:"telegram_chat"`
	TelegramFiles   bool   `json:"telegram_files"` // screenshots and reports as photos/files

	// Channels: per channel the lowest severity and the categories switched off.
	Channels map[string]ChannelPrefs `json:"channels,omitempty"`
}

// Defaults are the settings on first start.
func Defaults() Settings {
	return Settings{MinSeverity: "warning", SMTPPort: 587, SMTPSec: "starttls", HookKind: "ntfy", TelegramFiles: true}
}

// Message is one notification.
type Message struct {
	Severity string
	Category string // see Categories; "" = always (test messages)
	Source   string
	Title    string
	Body     string
	Details  *Details
	Host     string // name of the appliance
	URL      string // address of the web UI
	Version  string
	Time     time.Time
	Button   string // text of the button in a mail; "" = "Details ansehen"
	// Attachments go along with the mail (Inline ones are shown in the HTML via cid:).
	Attachments []Attachment
	// Brand replaces "PK95 ProxBackup" in a mail with the IT service that sends it (reports for
	// customers).
	Brand *Brand
}

// Brand is who a mail comes from for its readers.
type Brand struct {
	Name    string
	Contact string // lines: phone, mail, web
	LogoCID string // inline attachment with the logo ("" = none)
}

// Attachment is a file sent with a mail.
type Attachment struct {
	Name        string
	ContentType string
	Data        []byte
	ContentID   string // set for inline images: <img src="cid:ContentID">
}

var rank = map[string]int{"info": 0, "warning": 1, "error": 2, "critical": 2}

// Send delivers the message to all enabled channels and joins their errors.
func Send(ctx context.Context, s Settings, m Message) error {
	return JoinResults(SendEach(ctx, s, m))
}

// SendEach delivers the message to all enabled channels and reports the result per channel
// it tried (nil = delivered). Channels that do not want the message are left out.
// The channels go out side by side: a mail server that does not answer (or a mail waiting for
// its second try) does not use up the time of the other channels.
func SendEach(ctx context.Context, s Settings, m Message) map[string]error {
	var (
		mu  sync.Mutex
		wg  sync.WaitGroup
		res = map[string]error{}
	)
	send := func(ch string, f func() error) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			err := f()
			mu.Lock()
			res[ch] = err
			mu.Unlock()
		}()
	}
	if s.MailEnabled {
		// each address gets the kinds of messages chosen for it
		if to := s.MailRecipients(m); len(to) > 0 || len(MailAddresses(s.MailTo)) == 0 {
			send(ChannelMail, func() error { return sendMail(ctx, s, m, to) })
		}
	}
	if s.HookEnabled && s.ChannelWants(ChannelHook, m) {
		send(ChannelHook, func() error { return sendHook(ctx, s, m) })
	}
	if s.TelegramEnabled && s.ChannelWants(ChannelTelegram, m) {
		send(ChannelTelegram, func() error { return sendTelegram(ctx, s, m) })
	}
	wg.Wait()
	return res
}

// JoinResults joins the errors of SendEach, each named by its channel.
func JoinResults(res map[string]error) error {
	var errs []error
	for _, ch := range []string{ChannelMail, ChannelHook, ChannelTelegram} {
		if err := res[ch]; err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", ChannelLabel(ch), err))
		}
	}
	return errors.Join(errs...)
}

// ChannelLabel names a channel in messages.
func ChannelLabel(ch string) string {
	switch ch {
	case ChannelMail:
		return "E-Mail"
	case ChannelHook:
		return "Webhook"
	case ChannelTelegram:
		return "Telegram"
	}
	return ch
}

// SendMail sends one mail to the given addresses, whatever the recipients of notifications are.
func SendMail(s Settings, m Message, to []string) error {
	return sendMail(context.Background(), s, m, to)
}

// sendMail delivers one mail. It gives up when ctx ends, at the latest after three minutes
// (attachments can be a few MB).
func sendMail(ctx context.Context, s Settings, m Message, to []string) error {
	if s.MailVia == ViaMicrosoft {
		return sendMicrosoft(ctx, s, m, to)
	}
	if s.SMTPHost == "" || len(to) == 0 || s.MailFrom == "" {
		return errors.New("Server, Absender und Empfänger angeben")
	}
	if outbound.Closed() {
		return nil // public demo: goes nowhere, counts as delivered
	}
	addr := net.JoinHostPort(s.SMTPHost, strconv.Itoa(s.SMTPPort))
	msg := BuildMail(s, m, to)

	tlsCfg := &tls.Config{ServerName: s.SMTPHost, MinVersion: tls.VersionTLS12}
	conn, err := mailDial(ctx, s.SMTPSec, addr, tlsCfg)
	if err != nil && retryWanted(ctx) && passingNetError(err) {
		// Nothing was sent yet, so a second try cannot deliver the mail twice.
		t := time.NewTimer(MailRetryWait)
		select {
		case <-ctx.Done():
			t.Stop()
			return err
		case <-t.C:
		}
		if conn, err = mailDial(ctx, s.SMTPSec, addr, tlsCfg); err != nil {
			return fmt.Errorf("%w (auch beim zweiten Versuch %s später)", err, MailRetryWait)
		}
	}
	if err != nil {
		return err
	}
	deadline := time.Now().Add(3 * time.Minute)
	if d, ok := ctx.Deadline(); ok && d.Before(deadline) {
		deadline = d
	}
	_ = conn.SetDeadline(deadline)
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()
	c, err := smtp.NewClient(conn, s.SMTPHost)
	if err != nil {
		conn.Close()
		return err
	}
	defer c.Close()
	if s.SMTPSec == "starttls" {
		if ok, _ := c.Extension("STARTTLS"); !ok {
			return errors.New("der Server bietet kein STARTTLS an – Verschlüsselung „TLS (465)“ oder, bei einem internen Mailserver, „keine“ wählen")
		}
		if err := c.StartTLS(tlsCfg); err != nil {
			return fmt.Errorf("STARTTLS: %w", err)
		}
	}
	if s.SMTPUser != "" {
		auth, err := mailAuth(c, s)
		if err != nil {
			return err
		}
		if err := c.Auth(auth); err != nil {
			return fmt.Errorf("Anmeldung: %w", err)
		}
	}
	if err := c.Mail(s.MailFrom); err != nil {
		return err
	}
	for _, t := range to {
		if err := c.Rcpt(t); err != nil {
			return err
		}
	}
	w, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write(msg); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	// The server accepted the mail with its answer to DATA: a failing QUIT does not undo
	// that, so the mail counts as delivered.
	_ = c.Quit()
	return nil
}

// mailDialTimeout bounds one connection attempt, handshake included.
const mailDialTimeout = 15 * time.Second

// mailDial connects to the mail server (tests replace it).
var mailDial = func(ctx context.Context, sec, addr string, cfg *tls.Config) (net.Conn, error) {
	if sec == "tls" {
		return outbound.DialTLS(ctx, mailDialTimeout, addr, cfg)
	}
	return outbound.Dial(ctx, mailDialTimeout, addr)
}

// MailRetryWait is the pause before the second connection attempt (tests shorten it).
var MailRetryWait = 20 * time.Second

type retryKey struct{}

// WithRetry marks ctx as the send of a message nobody is waiting for: should the connection
// to the mail server fail on a passing network error (DNS without answer, timeout, no route),
// the mail is tried once more after a short pause. Test messages and invitations go without
// it – the person who pressed the button sees the error at once.
func WithRetry(ctx context.Context) context.Context {
	return context.WithValue(ctx, retryKey{}, true)
}

// retryWanted tells whether ctx asks for a second try and leaves time for it.
func retryWanted(ctx context.Context) bool {
	if on, _ := ctx.Value(retryKey{}).(bool); !on {
		return false
	}
	d, ok := ctx.Deadline()
	return !ok || time.Until(d) >= MailRetryWait+mailDialTimeout
}

// passingNetError tells network errors that may be gone a moment later from lasting ones
// (unknown host name, refused certificate, wrong settings).
func passingNetError(err error) bool {
	var dns *net.DNSError
	if errors.As(err, &dns) {
		return dns.IsTimeout || dns.IsTemporary
	}
	if errors.Is(err, syscall.ECONNREFUSED) || errors.Is(err, syscall.ECONNRESET) ||
		errors.Is(err, syscall.ENETUNREACH) || errors.Is(err, syscall.EHOSTUNREACH) {
		return true
	}
	var ne net.Error
	return errors.As(err, &ne) && ne.Timeout()
}

// mailAuth picks PLAIN or LOGIN from what the server offers. Over an encrypted
// connection it uses Go's PlainAuth. With security "none" the admin chose an
// unencrypted connection on purpose (internal relay without STARTTLS), so the
// credentials are sent anyway – Go's PlainAuth would refuse with
// "unencrypted connection".
func mailAuth(c *smtp.Client, s Settings) (smtp.Auth, error) {
	ok, mechs := c.Extension("AUTH")
	if !ok {
		return nil, errors.New("der Server bietet keine Anmeldung an – Benutzer und Passwort leer lassen, wenn er Mails ohne Anmeldung annimmt")
	}
	offered := strings.Fields(strings.ToUpper(mechs))
	has := func(m string) bool {
		for _, o := range offered {
			if o == m {
				return true
			}
		}
		return false
	}
	switch {
	case has("PLAIN") && s.SMTPSec != "none":
		return smtp.PlainAuth("", s.SMTPUser, s.SMTPPass, s.SMTPHost), nil
	case has("PLAIN"):
		return plainAuth{user: s.SMTPUser, pass: s.SMTPPass}, nil
	case has("LOGIN"):
		return loginAuth{user: s.SMTPUser, pass: s.SMTPPass}, nil
	}
	return nil, fmt.Errorf("der Server bietet nur %s an – unterstützt werden PLAIN und LOGIN", strings.Join(offered, ", "))
}

// plainAuth is AUTH PLAIN without the TLS check of smtp.PlainAuth.
type plainAuth struct{ user, pass string }

func (a plainAuth) Start(*smtp.ServerInfo) (string, []byte, error) {
	return "PLAIN", []byte("\x00" + a.user + "\x00" + a.pass), nil
}

func (a plainAuth) Next(_ []byte, more bool) ([]byte, error) {
	if more {
		return nil, errors.New("unerwartete Rückfrage des Servers")
	}
	return nil, nil
}

// loginAuth is AUTH LOGIN (offered instead of PLAIN by e.g. Exchange).
type loginAuth struct{ user, pass string }

func (a loginAuth) Start(si *smtp.ServerInfo) (string, []byte, error) {
	return "LOGIN", nil, nil
}

func (a loginAuth) Next(from []byte, more bool) ([]byte, error) {
	if !more {
		return nil, nil
	}
	switch q := strings.ToLower(strings.TrimSpace(string(from))); {
	case strings.HasPrefix(q, "user"):
		return []byte(a.user), nil
	case strings.HasPrefix(q, "pass"):
		return []byte(a.pass), nil
	}
	return nil, fmt.Errorf("unerwartete Rückfrage des Servers: %q", from)
}

// mimeHeader renders a header value: control characters (CR/LF could start a new header)
// become spaces, non-ASCII text is encoded.
func mimeHeader(s string) string {
	s = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return ' '
		}
		return r
	}, s)
	for _, r := range s {
		if r > 127 {
			return "=?utf-8?B?" + b64(s) + "?="
		}
	}
	return s
}

// sendHook sends to the webhook. Its errors end up in the event log, which every account
// reads: they never contain the URL (it may carry a secret path) or the token.
func sendHook(ctx context.Context, s Settings, m Message) error {
	err := sendHookRaw(ctx, s, m)
	if err == nil {
		return nil
	}
	var ue *url.Error
	if errors.As(err, &ue) {
		err = fmt.Errorf("nicht erreichbar: %w", ue.Err)
	}
	return errors.New(redact(err.Error(), append(urlSecrets(s.HookURL), s.HookToken)...))
}

// urlSecrets returns the URL and the parts of it that may be a secret on their own and be
// echoed by a server: the path (an ntfy topic, a webhook key), longer path segments, query
// values and the password.
func urlSecrets(raw string) []string {
	out := []string{raw}
	u, err := url.Parse(raw)
	if err != nil {
		return out
	}
	if u.Path != "/" {
		out = append(out, u.Path)
	}
	for _, seg := range strings.Split(u.Path, "/") {
		if len(seg) >= 6 {
			out = append(out, seg)
		}
	}
	for _, vs := range u.Query() {
		out = append(out, vs...)
	}
	if pw, ok := u.User.Password(); ok {
		out = append(out, pw)
	}
	return out
}

// redact replaces each secret (and its URL-encoded forms) in text. A secret of fewer than
// four characters is replaced only where it stands alone (not inside a longer word), so
// that it does not tear up the rest of the text.
func redact(text string, secrets ...string) string {
	for _, sec := range secrets {
		if sec == "" {
			continue
		}
		for _, form := range []string{sec, url.QueryEscape(sec), url.PathEscape(sec)} {
			if len(sec) >= 4 {
				text = strings.ReplaceAll(text, form, "…")
			} else {
				text = replaceWord(text, form, "…")
			}
		}
	}
	return text
}

// replaceWord replaces old in s where it is not part of a longer word.
func replaceWord(s, old, repl string) string {
	word := func(b byte) bool {
		return b >= 'a' && b <= 'z' || b >= 'A' && b <= 'Z' || b >= '0' && b <= '9' || b >= 0x80
	}
	var b strings.Builder
	for {
		i := strings.Index(s, old)
		if i < 0 {
			b.WriteString(s)
			return b.String()
		}
		end := i + len(old)
		if (i > 0 && word(s[i-1])) || (end < len(s) && word(s[end])) {
			b.WriteString(s[:i+1])
			s = s[i+1:]
			continue
		}
		b.WriteString(s[:i] + repl)
		s = s[end:]
	}
}

func sendHookRaw(ctx context.Context, s Settings, m Message) error {
	if s.HookURL == "" {
		return errors.New("keine URL")
	}
	if outbound.Closed() {
		return nil // public demo: goes nowhere, counts as delivered
	}
	var req *http.Request
	var err error
	prio := map[string]string{"info": "3", "warning": "4", "critical": "5"}[m.Severity]
	switch s.HookKind {
	case "ntfy":
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, s.HookURL, strings.NewReader(hookText(m)))
		if err == nil {
			req.Header.Set("Title", mimeHeader("PK95 ProxBackup: "+m.Title))
			req.Header.Set("Priority", prio)
			req.Header.Set("Tags", map[string]string{"ok": "white_check_mark", "warning": "warning", "error": "x"}[m.Details.StatusOf(m.Severity)])
			if m.URL != "" {
				req.Header.Set("Click", m.URL+linkPath(m))
			}
			if s.HookToken != "" {
				req.Header.Set("Authorization", "Bearer "+s.HookToken)
			}
		}
	case "gotify":
		body, _ := json.Marshal(map[string]any{"title": "PK95 ProxBackup: " + m.Title, "message": hookText(m), "priority": map[string]int{"info": 2, "warning": 5, "critical": 8}[m.Severity]})
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, s.HookURL, bytes.NewReader(body))
		if err == nil {
			req.Header.Set("Content-Type", "application/json")
			// In the header, not in the URL: URLs end up in logs of proxies and servers.
			if s.HookToken != "" {
				req.Header.Set("X-Gotify-Key", s.HookToken)
			}
		}
	default:
		body, _ := json.Marshal(map[string]any{"source": "pk95proxbackup", "severity": m.Severity, "status": m.Details.StatusOf(m.Severity),
			"title": m.Title, "body": m.Body, "details": m.Details, "host": m.Host, "ts": time.Now().Unix()})
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, s.HookURL, bytes.NewReader(body))
		if err == nil {
			req.Header.Set("Content-Type", "application/json")
			if s.HookToken != "" {
				req.Header.Set("Authorization", "Bearer "+s.HookToken)
			}
		}
	}
	if err != nil {
		return err
	}
	// A redirect is not followed: it would carry the token (and the message) to wherever the
	// answer points, another host included.
	client := outbound.Client(20 * time.Second)
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 && resp.StatusCode < 400 {
		to := "eine andere Adresse"
		if loc, err := resp.Location(); err == nil && loc.Host != "" {
			to = loc.Scheme + "://" + loc.Host // without path and query: they may carry secrets
		}
		return fmt.Errorf("HTTP %d: Weiterleitung auf %s nicht gefolgt – bitte die Adresse des Ziels eintragen", resp.StatusCode, to)
	}
	if resp.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return fmt.Errorf("HTTP %d %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	return nil
}

// hookText is the push message: the text version without the title (it is the push title).
func hookText(m Message) string {
	t := Text(m)
	if i := strings.Index(t, "\n"); i >= 0 {
		t = t[i+1:]
	}
	if len(t) > 3500 {
		i := 3500
		for i > 0 && !utf8.RuneStart(t[i]) {
			i--
		}
		t = t[:i] + "\n…"
	}
	return strings.TrimSpace(t)
}

// BuildMail renders the complete MIME message:
//
//	multipart/mixed
//	├─ multipart/related
//	│  ├─ multipart/alternative (text/plain, text/html)
//	│  └─ inline images (Content-ID)
//	└─ attachments
func BuildMail(s Settings, m Message, to []string) []byte {
	if !s.MailLinks {
		m.URL = "" // recipients cannot open the appliance: no button, no link
	}
	var inline, files []Attachment
	for _, a := range m.Attachments {
		if a.ContentID != "" {
			inline = append(inline, a)
		} else {
			files = append(files, a)
		}
	}
	id := fmt.Sprint(time.Now().UnixNano())
	bMixed, bRel, bAlt := "pk95-mix-"+id, "pk95-rel-"+id, "pk95-alt-"+id
	var b bytes.Buffer
	fmt.Fprintf(&b, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=%q\r\n\r\n",
		s.MailFrom, strings.Join(to, ", "), mimeHeader(Subject(m)), time.Now().Format(time.RFC1123Z), bMixed)
	fmt.Fprintf(&b, "--%s\r\nContent-Type: multipart/related; boundary=%q\r\n\r\n", bMixed, bRel)
	fmt.Fprintf(&b, "--%s\r\nContent-Type: multipart/alternative; boundary=%q\r\n\r\n", bRel, bAlt)
	for _, part := range []struct{ ctype, body string }{{"text/plain", Text(m)}, {"text/html", HTML(m)}} {
		fmt.Fprintf(&b, "--%s\r\nContent-Type: %s; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n", bAlt, part.ctype)
		writeB64(&b, []byte(part.body))
	}
	fmt.Fprintf(&b, "--%s--\r\n", bAlt)
	for _, a := range inline {
		fmt.Fprintf(&b, "--%s\r\nContent-Type: %s; name=%q\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <%s>\r\nContent-Disposition: inline; filename=%q\r\n\r\n",
			bRel, a.ContentType, a.Name, a.ContentID, a.Name)
		writeB64(&b, a.Data)
	}
	fmt.Fprintf(&b, "--%s--\r\n", bRel)
	for _, a := range files {
		fmt.Fprintf(&b, "--%s\r\nContent-Type: %s; name=%q\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=%q\r\n\r\n",
			bMixed, a.ContentType, a.Name, a.Name)
		writeB64(&b, a.Data)
	}
	fmt.Fprintf(&b, "--%s--\r\n", bMixed)
	return b.Bytes()
}

func writeB64(b *bytes.Buffer, data []byte) {
	enc := base64.StdEncoding.EncodeToString(data)
	for len(enc) > 76 {
		b.WriteString(enc[:76] + "\r\n")
		enc = enc[76:]
	}
	b.WriteString(enc + "\r\n")
}
