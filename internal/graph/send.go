package graph

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
)

// maxMail bounds a whole mail as it goes over the line, attachments included: Graph takes about 4 MB in one request.
// More would need the right to write into the mailbox (Mail.ReadWrite), which is more than sending should have.
const maxMail = 3_900_000

// File goes along with a mail.
type File struct {
	Name, Type string
	Data       []byte
	ContentID  string // of a picture the HTML shows as cid:…, "" = an attachment
}

// Mail is one mail to be sent.
type Mail struct {
	To      []string
	Subject string
	HTML    string
	Files   []File
}

type address struct {
	Email map[string]string `json:"emailAddress"`
}

type attachment struct {
	Kind      string `json:"@odata.type"`
	Name      string `json:"name"`
	Type      string `json:"contentType"`
	Data      []byte `json:"contentBytes"`
	Inline    bool   `json:"isInline"`
	ContentID string `json:"contentId,omitempty"`
}

func (m Mail) body() ([]byte, error) {
	to, files := []address{}, []attachment{}
	for _, a := range m.To {
		to = append(to, address{map[string]string{"address": a}})
	}
	for _, f := range m.Files {
		files = append(files, attachment{"#microsoft.graph.fileAttachment", f.Name, f.Type, f.Data, f.ContentID != "", f.ContentID})
	}
	return json.Marshal(map[string]any{"saveToSentItems": false, "message": map[string]any{
		"subject": strings.Join(strings.Fields(m.Subject), " "), "body": map[string]string{"contentType": "HTML", "content": m.HTML},
		"toRecipients": to, "attachments": files}})
}

// lighter leaves out the largest attachment, pictures in the text only when nothing else is left.
func (m Mail) lighter() (Mail, bool) {
	worst := -1
	for i, f := range m.Files {
		if worst < 0 {
			worst = i
			continue
		}
		w := m.Files[worst]
		if inline := f.ContentID != ""; inline != (w.ContentID != "") {
			if !inline {
				worst = i
			}
		} else if len(f.Data) > len(w.Data) {
			worst = i
		}
	}
	if worst < 0 {
		return m, false
	}
	if id := m.Files[worst].ContentID; id != "" {
		m.HTML = regexp.MustCompile(`<img[^>]*"cid:`+regexp.QuoteMeta(id)+`"[^>]*>`).ReplaceAllString(m.HTML, "")
	}
	m.Files = append(append([]File{}, m.Files[:worst]...), m.Files[worst+1:]...)
	return m, true
}

const tooLarge = `<p style="font-family:sans-serif;font-size:13px;color:#6b7280;text-align:center">Ein Teil der Anhänge fehlt, weil die Mail für Microsoft 365 sonst zu groß wäre. Du findest alles in der Appliance.</p>`

// Send sends a mail. It does not stay in the folder of sent mails.
func (c *Client) Send(ctx context.Context, a Account, m Mail) error {
	ctx, cancel := context.WithTimeout(ctx, mailTime)
	defer cancel()
	body, err := m.body()
	for less := false; err == nil && len(body) > maxMail; body, err = m.body() {
		if m, less = m.lighter(); !less {
			return &Error{Text: "Die Mail ist für Microsoft 365 zu groß.", err: errors.New("too large without attachments")}
		}
		if !strings.Contains(m.HTML, tooLarge) {
			if head, tail, ok := strings.Cut(m.HTML, "</body>"); ok {
				m.HTML = head + tooLarge + "</body>" + tail
			} else {
				m.HTML += tooLarge
			}
		}
	}
	if err != nil {
		return err
	}
	r, err := c.do(ctx, a, "POST", c.API+a.who()+"/sendMail", http.Header{"Content-Type": {"application/json"}}, body)
	if err != nil {
		return err
	}
	return r.Body.Close()
}
