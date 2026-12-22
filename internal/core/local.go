package core

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"strings"
	"sync"

	"pk95proxbackup/internal/outbound"
	"pk95proxbackup/internal/prox"
)

const localTokenName = "pk95proxbackup"

// HasLocalPBS reports whether Proxmox Backup Server is installed on this machine.
func HasLocalPBS() bool {
	_, err := os.Stat("/usr/sbin/proxmox-backup-manager")
	return err == nil
}

// HasPBS reports whether Proxmox Backup Server is installed on this machine.
func (c *Core) HasPBS() bool {
	if c.LocalPBS != nil {
		return c.LocalPBS()
	}
	return HasLocalPBS()
}

// ensureLocalMu keeps two registrations (monitor and the end of an installation) apart: each
// deletes and generates the token, so the second would make the first one's secret invalid.
var ensureLocalMu sync.Mutex

// EnsureLocalServer registers the PBS of this appliance with its own API token once.
func (c *Core) EnsureLocalServer(ctx context.Context) error {
	ensureLocalMu.Lock()
	defer ensureLocalMu.Unlock()
	servers, err := c.Servers()
	if err != nil {
		return err
	}
	for _, s := range servers {
		if s.Local {
			return nil
		}
	}
	if !c.HasPBS() {
		return nil
	}
	fp, err := prox.FetchFingerprint(ctx, c.LocalPBSHost, c.LocalPBSPort)
	if err != nil {
		return fmt.Errorf("lokaler PBS noch nicht bereit: %w", err)
	}
	r := c.LocalRunner
	_, _ = r.Run(ctx, "proxmox-backup-manager", "user", "delete-token", "root@pam", localTokenName)
	// Prints "Result: { "tokenid": …, "value": … }" (the command has no --output-format).
	out, err := r.Run(ctx, "proxmox-backup-manager", "user", "generate-token", "root@pam", localTokenName)
	if err != nil {
		if strings.Contains(out, "value") {
			return errors.New("Token anlegen fehlgeschlagen") // the output may hold the secret
		}
		return err
	}
	var tok struct {
		TokenID string `json:"tokenid"`
		Value   string `json:"value"`
	}
	// The output holds the secret: it never goes into an error (shown to viewers).
	i, j := strings.Index(out, "{"), strings.LastIndex(out, "}")
	if i < 0 || j < i {
		return errors.New("Token-Antwort nicht lesbar")
	}
	if err := json.Unmarshal([]byte(out[i:j+1]), &tok); err != nil || tok.TokenID == "" || tok.Value == "" {
		return errors.New("Token-Antwort nicht lesbar")
	}
	if _, err := r.Run(ctx, "proxmox-backup-manager", "acl", "update", "/", "Admin", "--auth-id", tok.TokenID); err != nil {
		return err
	}
	host := Hostname()
	s := PBSServer{
		ID: "local", Name: "Diese Appliance (" + host + ")", Local: true, Host: c.LocalPBSHost, Port: c.LocalPBSPort,
		PublicHost: PrimaryIP(), AuthID: tok.TokenID, Secret: tok.Value, Fingerprint: fp,
	}
	if err := c.St.Put(KindPBS, s.ID, s); err != nil {
		return err
	}
	c.Event("info", "Appliance", "Lokaler Backup-Server eingebunden", "Der Proxmox Backup Server dieser Appliance ist als „"+s.Name+"“ eingetragen.")
	return nil
}

// PrimaryIP returns the address of the interface with the default route.
func PrimaryIP() string {
	if i := identity.Load(); i != nil {
		if len(i.IPs) == 0 {
			return ""
		}
		return i.IPs[0]
	}
	conn, err := net.Dial("udp", "192.0.2.1:9") // no packet is sent
	if err == nil {
		defer conn.Close()
		if a, ok := conn.LocalAddr().(*net.UDPAddr); ok {
			return a.IP.String()
		}
	}
	return ""
}

// LocalIPs lists the non-loopback addresses of this machine.
func LocalIPs() []string {
	if i := identity.Load(); i != nil {
		return append([]string{}, i.IPs...)
	}
	var out []string
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		if n, ok := a.(*net.IPNet); ok && !n.IP.IsLoopback() && !n.IP.IsLinkLocalUnicast() {
			out = append(out, n.IP.String())
		}
	}
	return out
}

// ReadSelfUUID reads the SMBIOS UUID of this VM.
func ReadSelfUUID() string {
	b, err := os.ReadFile("/sys/class/dmi/id/product_uuid")
	if err != nil {
		cmd, err := outbound.Command(context.Background(), "dmidecode", "-s", "system-uuid")
		if err != nil {
			return ""
		}
		out, err := cmd.Output()
		if err != nil {
			return ""
		}
		b = out
	}
	return strings.ToLower(strings.TrimSpace(string(b)))
}
