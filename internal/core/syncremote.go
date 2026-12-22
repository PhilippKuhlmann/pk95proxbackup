package core

import (
	"context"
	"errors"
	"fmt"
	"net"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"pk95proxbackup/internal/prox"
)

// Copies between two Backup Servers: the target pulls from the source. On the target the
// appliance keeps a "remote" (address, fingerprint, login) for the source. The login is a
// token of its own on the source that may only read the datastores that are copied — not the
// appliance's admin token. The target has to reach the source over the network (TCP 8007).

const syncUser = "pk95-sync@pbs"

// SourceAddress is how other servers reach a Backup Server by default.
func SourceAddress(s PBSServer) string {
	host := s.Address()
	if s.Local {
		host = s.PublicHost
		if host == "" {
			host = PrimaryIP()
		}
	}
	if s.Port != 0 && s.Port != 8007 && !s.Local {
		host = net.JoinHostPort(host, strconv.Itoa(s.Port))
	}
	return host
}

// splitHostPort reads "host", "host:port" or "[v6]:port".
func splitHostPort(s string) (string, int, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return "", 0, errors.New("Adresse fehlt")
	}
	if h, p, err := net.SplitHostPort(s); err == nil {
		n, err := strconv.Atoi(p)
		if err != nil || n < 1 || n > 65535 {
			return "", 0, errors.New("ungültiger Port")
		}
		return h, n, nil
	}
	if strings.ContainsAny(s, " /") {
		return "", 0, errors.New("nur Name oder IP, optional mit :Port")
	}
	return strings.Trim(s, "[]"), 8007, nil
}

type syncToken struct {
	TokenID string `json:"token_id"`
	Secret  string `json:"secret"`
	// Stores are the source datastores the appliance granted this token, so the grants can be
	// renewed with a new token and taken back when no copy needs them.
	Stores []string `json:"stores,omitempty"`
}

var tokenNameRe = regexp.MustCompile(`[^A-Za-z0-9._-]`)

// RemoteFor makes sure the target server has a remote pointing at the source server that may
// read the given datastore, and returns its name ("" when both are the same server). host is
// the address under which the target reaches the source ("" = the current one or the default).
func (c *Core) RemoteFor(ctx context.Context, target *prox.PBS, targetSrv PBSServer, sourceID, sourceStore, host string) (string, error) {
	if sourceID == targetSrv.ID {
		return "", nil
	}
	src, err := c.Server(sourceID)
	if err != nil {
		return "", fmt.Errorf("Quell-Server: %w", err)
	}
	name := JobID("pk95", src.ID)
	// Keep an address set before, unless a new one is given.
	if host == "" {
		if rs, err := target.Remotes(ctx); err == nil {
			for _, r := range rs {
				if r.Name == name && r.Host != "" {
					host = r.Host
					if r.Port != 0 && r.Port != 8007 {
						host = net.JoinHostPort(r.Host, strconv.Itoa(r.Port))
					}
				}
			}
		}
	}
	if host == "" {
		host = SourceAddress(src)
	}
	h, port, err := splitHostPort(host)
	if err != nil {
		return "", fmt.Errorf("Adresse der Quelle: %w", err)
	}
	// Datastores the remote must be able to read: this one, plus those granted before (kept in
	// the token's record). The jobs the target lists are not trusted for this: whoever runs
	// the target could name any datastore of the source there.
	stores := map[string]bool{}
	if sourceStore != "" {
		stores[sourceStore] = true
	}
	// The target only ever gets the read-only token: never the appliance's own login on the
	// source, which may administer it.
	tok, err := c.syncTokenFor(ctx, src, targetSrv, stores)
	if err != nil {
		return "", fmt.Errorf("Lesezugang für %s auf %s einrichten: %w", targetSrv.Name, src.Name, err)
	}
	err = target.PutRemote(ctx, prox.Remote{Name: name, Host: h, Port: port, AuthID: tok.TokenID, Fingerprint: src.Fingerprint,
		Comment: "PK95 ProxBackup: " + src.Name}, tok.Secret)
	if err != nil {
		return "", fmt.Errorf("Remote auf %s anlegen: %w", targetSrv.Name, err)
	}
	return name, nil
}

// syncTokenFor returns the read-only token on the source for copies to the target (created
// once) and grants it read access to the datastores. Only datastores that exist on the source
// are granted: the names of existing jobs come from the target.
func (c *Core) syncTokenFor(ctx context.Context, src, target PBSServer, stores map[string]bool) (syncToken, error) {
	pbs := c.PBSClient(src)
	have, err := pbs.Datastores(ctx)
	if err != nil {
		return syncToken{}, err
	}
	exists := map[string]bool{}
	for _, d := range have {
		exists[d.Name] = true
	}
	for s := range stores {
		if !exists[s] {
			delete(stores, s)
		}
	}
	tok, err := c.syncToken(ctx, pbs, src, target, stores, exists, false)
	if err != nil {
		// a cached token may have been deleted on the source: create it once more
		tok, err = c.syncToken(ctx, pbs, src, target, stores, exists, true)
	}
	return tok, err
}

func (c *Core) syncToken(ctx context.Context, pbs *prox.PBS, src, target PBSServer, stores, exists map[string]bool, fresh bool) (syncToken, error) {
	key := syncTokenKey(src.ID, target.ID)
	var tok syncToken
	_ = c.St.GetSetting(key, &tok)
	if tok.TokenID != "" && len(tok.Stores) == 0 {
		tok.Stores = grantedStores(ctx, pbs, tok.TokenID) // record of an older version
	}
	if fresh {
		tok.TokenID, tok.Secret = "", ""
	}
	if tok.TokenID == "" {
		if err := pbs.EnsureUser(ctx, syncUser, "PK95 ProxBackup: Kopien zu anderen Backup-Servern"); err != nil {
			return tok, err
		}
		id, secret, err := pbs.NewToken(ctx, syncUser, "to-"+tokenNameRe.ReplaceAllString(target.ID, "-"), "liest für Kopierjobs auf "+target.Name)
		if err != nil {
			return tok, err
		}
		tok.TokenID, tok.Secret = id, secret
	}
	if fresh {
		var still []string
		for _, s := range tok.Stores {
			if exists[s] {
				stores[s] = true // a new token needs the earlier grants again
				still = append(still, s)
			}
		}
		tok.Stores = still
	}
	for s := range stores {
		// The user needs the right as well: a token never has more than its user.
		for _, id := range []string{tok.TokenID, syncUser} {
			if err := pbs.SetACL(ctx, "/datastore/"+s, "DatastoreReader", id); err != nil {
				return tok, err
			}
		}
		if !slices.Contains(tok.Stores, s) {
			tok.Stores = append(tok.Stores, s)
		}
	}
	slices.Sort(tok.Stores)
	if err := c.St.SetSetting(key, tok); err != nil {
		return tok, err
	}
	return tok, nil
}

func syncTokenKey(srcID, targetID string) string { return "synctoken:" + srcID + ">" + targetID }

// grantedStores lists the datastores a token has a right on.
func grantedStores(ctx context.Context, pbs *prox.PBS, token string) []string {
	acls, err := pbs.ACLs(ctx)
	if err != nil {
		return nil
	}
	var out []string
	for _, a := range acls {
		if s, ok := strings.CutPrefix(a.Path, "/datastore/"); ok && a.UGID == token && !strings.Contains(s, "/") && !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	return out
}

// RetireSyncGrants takes back the read rights on source servers that copies to target no
// longer need, after a copy job was removed: only datastores a remaining job of the target
// still copies keep their grant. With no job left the token is deleted. The target's job list
// can only keep rights the appliance granted, never add any.
func (c *Core) RetireSyncGrants(ctx context.Context, target *prox.PBS, targetSrv PBSServer) error {
	servers, err := c.Servers()
	if err != nil {
		return err
	}
	jobs, err := target.Jobs(ctx, "sync")
	if err != nil {
		return err
	}
	var errs []string
	for _, src := range servers {
		if src.ID == targetSrv.ID {
			continue
		}
		key := syncTokenKey(src.ID, targetSrv.ID)
		var tok syncToken
		if c.St.GetSetting(key, &tok) != nil || tok.TokenID == "" {
			continue
		}
		pbs := c.PBSClient(src)
		if len(tok.Stores) == 0 {
			tok.Stores = grantedStores(ctx, pbs, tok.TokenID)
		}
		name := JobID("pk95", src.ID)
		need := map[string]bool{}
		for _, j := range jobs {
			if j.Remote == name {
				need[j.RemoteStore] = true
			}
		}
		var keep []string
		for _, s := range tok.Stores {
			if need[s] {
				keep = append(keep, s)
				continue
			}
			if err := pbs.RemoveACL(ctx, "/datastore/"+s, "DatastoreReader", tok.TokenID); err != nil {
				errs = append(errs, src.Name+": "+err.Error())
				keep = append(keep, s) // try again next time
			}
		}
		if len(keep) == 0 {
			if err := removeToken(ctx, pbs, tok.TokenID); err != nil {
				errs = append(errs, src.Name+": "+err.Error())
				continue
			}
			_ = c.St.DeleteSetting(key)
			continue
		}
		tok.Stores = keep
		_ = c.St.SetSetting(key, tok)
	}
	if len(errs) > 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	return nil
}

// forgetSyncStore drops a removed datastore of a source server from the records of its copy
// tokens (their rights on it are gone with clearDatastoreGrants). A token left without any
// datastore is deleted.
func (c *Core) forgetSyncStore(ctx context.Context, pbs *prox.PBS, srcID, store string) error {
	servers, err := c.Servers()
	if err != nil {
		return err
	}
	var errs []string
	for _, target := range servers {
		key := syncTokenKey(srcID, target.ID)
		var tok syncToken
		if target.ID == srcID || c.St.GetSetting(key, &tok) != nil || tok.TokenID == "" || !slices.Contains(tok.Stores, store) {
			continue
		}
		tok.Stores = slices.DeleteFunc(tok.Stores, func(s string) bool { return s == store })
		if len(tok.Stores) == 0 {
			if err := removeToken(ctx, pbs, tok.TokenID); err != nil {
				errs = append(errs, tok.TokenID+": "+err.Error())
			}
			_ = c.St.DeleteSetting(key)
			continue
		}
		_ = c.St.SetSetting(key, tok)
	}
	if len(errs) > 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	return nil
}

// RevokeSyncTo takes back the read tokens other Backup Servers hold for copies to a server
// that is removed from the appliance: its copy jobs from them stop working.
func (c *Core) RevokeSyncTo(ctx context.Context, targetID string) error {
	servers, err := c.Servers()
	if err != nil {
		return err
	}
	var errs []string
	for _, src := range servers {
		key := syncTokenKey(src.ID, targetID)
		var tok syncToken
		if src.ID == targetID || c.St.GetSetting(key, &tok) != nil || tok.TokenID == "" {
			continue
		}
		cctx, cancel := context.WithTimeout(ctx, 30*time.Second)
		err := removeToken(cctx, c.PBSClient(src), tok.TokenID)
		cancel()
		if err != nil {
			errs = append(errs, src.Name+": "+err.Error())
			continue
		}
		_ = c.St.DeleteSetting(key)
	}
	if len(errs) > 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	return nil
}

// RemoteCheck is the result of letting the target connect to the source.
type RemoteCheck struct {
	OK     bool     `json:"ok"`
	Host   string   `json:"host"`
	Stores []string `json:"stores"`
	Error  string   `json:"error,omitempty"`
	Hint   string   `json:"hint,omitempty"`
}

// CheckRemote sets up the remote and lets the target list the datastores of the source: the
// connection is tested from where it is used, not from the appliance.
func (c *Core) CheckRemote(ctx context.Context, targetID, sourceID, sourceStore, host string) RemoteCheck {
	res := RemoteCheck{Stores: []string{}}
	target, tsrv, err := c.PBS(targetID)
	if err != nil {
		res.Error = err.Error()
		return res
	}
	src, err := c.Server(sourceID)
	if err != nil {
		res.Error = err.Error()
		return res
	}
	if host == "" {
		host = SourceAddress(src)
	}
	res.Host = host
	name, err := c.RemoteFor(ctx, target, tsrv, sourceID, sourceStore, host)
	if err != nil {
		res.Error = err.Error()
		return res
	}
	if name == "" {
		res.OK = true
		return res
	}
	stores, err := target.ScanRemote(ctx, name)
	if err != nil {
		res.Error = err.Error()
		res.Hint = remoteHint(err.Error(), tsrv.Name, src.Name, host)
		return res
	}
	res.OK, res.Stores = true, stores
	return res
}

// remoteHint explains a failed connection from the target to the source.
func remoteHint(msg, target, source, host string) string {
	m := strings.ToLower(msg)
	switch {
	case strings.Contains(m, "timed out") || strings.Contains(m, "timeout") || strings.Contains(m, "no route") || strings.Contains(m, "unreachable"):
		return target + " erreicht " + source + " unter " + host + " nicht (keine Antwort). Netzwerk, VPN und Firewall prüfen: TCP-Port 8007 muss vom Ziel zur Quelle offen sein."
	case strings.Contains(m, "refused"):
		return "Unter " + host + " antwortet kein Backup-Server (Verbindung abgelehnt). Adresse und Port prüfen."
	case strings.Contains(m, "fingerprint") || strings.Contains(m, "certificate") || strings.Contains(m, "tls") || strings.Contains(m, "ssl"):
		return "Unter " + host + " antwortet ein anderer Server als " + source + " (Zertifikat passt nicht). Adresse prüfen – oder bei " + source + " unter „Backup-Server“ den Fingerabdruck aktualisieren."
	case strings.Contains(m, "401") || strings.Contains(m, "authentication") || strings.Contains(m, "permission"):
		return source + " lehnt die Anmeldung ab. Verbindung zu " + source + " unter „Backup-Server“ neu speichern."
	case strings.Contains(m, "resolve") || strings.Contains(m, "lookup") || strings.Contains(m, "name or service"):
		return "Der Name " + host + " lässt sich auf " + target + " nicht auflösen. IP-Adresse eintragen oder DNS prüfen."
	}
	return target + " konnte " + source + " unter " + host + " nicht abfragen."
}
