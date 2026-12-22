package fake

import (
	"context"
	"errors"
	"fmt"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/core"
	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/prox"
)

// LinuxShell simulates the SSH login to a Linux server (or a Backup Server whose configuration
// is backed up): the check, the installation of proxmox-backup-client and the backup, which lands
// as host/<id> in a datastore of a simulated Backup Server. The token secret must come on
// standard input and the token must have the right on the datastore (and namespace).
type LinuxShell struct {
	Targets map[string]*PBS // address in the repository → server
	OS      string          // PRETTY_NAME
	Like    string          // ID and ID_LIKE
	Client  string          // version of proxmox-backup-client ("" = not installed)
	Missing []string        // folders the server does not have
	Fail    string          // message of a failing backup ("" = works)
	Refuse  string          // SSH login refused with this message

	mu       sync.Mutex
	runs     int
	installs int
	script   string
	stdin    string
}

// Runs counts the backups that were started.
func (l *LinuxShell) Runs() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.runs
}

// Installs counts the installations of the client.
func (l *LinuxShell) Installs() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.installs
}

// Last returns the script and standard input of the last backup.
func (l *LinuxShell) Last() (string, string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.script, l.stdin
}

// Set changes the simulation under the lock.
func (l *LinuxShell) Set(f func(*LinuxShell)) {
	l.mu.Lock()
	defer l.mu.Unlock()
	f(l)
}

// Run implements hostexec.Runner.
func (l *LinuxShell) Run(ctx context.Context, name string, args ...string) (string, error) {
	return l.RunInput(ctx, nil, name, args...)
}

var (
	shVarRe = regexp.MustCompile(`(?m)^(ID|NS|REPO)=('(?:[^']|'\\'')*'|\S*)$`)
	shDirRe = regexp.MustCompile(`(?m)^if \[ -d ('(?:[^']|'\\'')*'|\S+) \]`)
)

func shUnquote(s string) string {
	if strings.HasPrefix(s, "'") && strings.HasSuffix(s, "'") && len(s) >= 2 {
		return strings.ReplaceAll(s[1:len(s)-1], `'\''`, "'")
	}
	return s
}

// RunInput implements hostexec.InputRunner.
func (l *LinuxShell) RunInput(ctx context.Context, stdin []byte, name string, args ...string) (string, error) {
	l.mu.Lock()
	refuse := l.Refuse
	l.mu.Unlock()
	if refuse != "" {
		return "", errors.New("SSH-Anmeldung an server: " + refuse)
	}
	script := ""
	if name == "bash" && len(args) == 2 && args[0] == "-c" {
		script = args[1]
	}
	switch {
	case strings.HasPrefix(script, "# pk95-linuxcheck"):
		l.mu.Lock()
		defer l.mu.Unlock()
		out := fmt.Sprintf("PK95-OS: %s\nPK95-LIKE: %s\n", l.OS, l.Like)
		if l.Client != "" {
			out += "PK95-CLIENT: client version: " + l.Client + "\n"
		}
		return out, nil
	case strings.HasPrefix(script, "# pk95-linuxinstall"):
		l.mu.Lock()
		defer l.mu.Unlock()
		if !strings.Contains(" "+l.Like+" ", " debian ") && !strings.Contains(" "+l.Like+" ", " ubuntu ") {
			return "PK95-ERR: Installation nur unter Debian und Ubuntu – bitte von Hand einrichten\n", errors.New("bash: exit status 3")
		}
		l.installs++
		l.Client = "3.4.1"
		return "Hit:1 http://deb.debian.org/debian bookworm InRelease\nReading package lists...\nThe following NEW packages will be installed:\n  proxmox-backup-client\n" +
			"Setting up proxmox-backup-client (3.4.1-1) ...\nPK95-CLIENT: client version: 3.4.1\nPK95-OK\n", nil
	case strings.HasPrefix(script, "# pk95-linuxbackup"):
		return l.backup(ctx, script, string(stdin))
	}
	return "", fmt.Errorf("%s: nicht simuliert", name)
}

func (l *LinuxShell) backup(ctx context.Context, script, stdin string) (string, error) {
	select {
	case <-ctx.Done():
		return "", ctx.Err()
	case <-time.After(HostBackupDuration()):
	}
	l.mu.Lock()
	l.runs++
	l.script, l.stdin = script, stdin
	fail, client, missing := l.Fail, l.Client, slices.Clone(l.Missing)
	l.mu.Unlock()
	if client == "" {
		return "PK95-ERR: proxmox-backup-client ist nicht installiert\n", errors.New("bash: exit status 3")
	}
	if fail != "" {
		return "PK95-ERR: " + fail + "\n", errors.New("bash: exit status 3")
	}
	vars := map[string]string{}
	for _, m := range shVarRe.FindAllStringSubmatch(script, -1) {
		vars[m[1]] = shUnquote(m[2])
	}
	// REPO: token@host[:port]:store
	repo := vars["REPO"]
	at := strings.LastIndex(repo, "@")
	colon := strings.LastIndex(repo, ":")
	if at < 0 || colon < at {
		return "Error: invalid repository\n", errors.New("bash: exit status 255")
	}
	token, hostPort, st := repo[:at], repo[at+1:colon], repo[colon+1:]
	host := hostPort
	if strings.HasPrefix(host, "[") {
		host = strings.TrimPrefix(host[:strings.Index(host, "]")], "[")
	} else if h, _, ok := strings.Cut(host, ":"); ok {
		host = h
	}
	pbs := l.Targets[host]
	if pbs == nil {
		return "Error: error trying to connect: tcp connect error: Connection refused (os error 111)\n", errors.New("bash: exit status 255")
	}
	pw, _, _ := strings.Cut(stdin, "\n")
	if pw != "00000000-demo-secret" {
		return "Error: authentication failed - invalid credentials\n", errors.New("bash: exit status 255")
	}
	if !slices.Contains(ACLRoles(prox.NamespacePath(st, vars["NS"]), token), "DatastoreBackup") {
		return "Error: permission check failed.\n", errors.New("bash: exit status 255")
	}
	var out strings.Builder
	for _, m := range shDirRe.FindAllStringSubmatch(script, -1) {
		if d := shUnquote(m[1]); slices.Contains(missing, d) {
			out.WriteString("PK95-SKIP: " + d + "\n")
		}
	}
	now := time.Now()
	pbs.mu.Lock()
	if pbs.stores[st] == nil {
		pbs.mu.Unlock()
		return "Error: datastore '" + st + "' does not exist\n", errors.New("bash: exit status 255")
	}
	pbs.AddSnapshotNS(st, vars["NS"], "host", vars["ID"], now.Unix(), 18*mib+int64(now.Day())*mib/5)
	snaps := pbs.stores[st].snaps
	snaps[len(snaps)-1].Owner = token
	pbs.mu.Unlock()
	fmt.Fprintf(&out, "Starting backup: [%s]:host/%s/%s\nUpload directory '/etc' to '%s' as etc.pxar.didx\nDuration: 2.91s\nEnd Time: %s\nPK95-OK\n",
		vars["NS"], vars["ID"], now.UTC().Format("2006-01-02T15:04:05Z"), repo, now.Format(time.RFC1123))
	return out.String(), nil
}

// WriteFile implements hostexec.Runner.
func (l *LinuxShell) WriteFile(context.Context, string, []byte, os.FileMode) error {
	return errors.New("nicht simuliert")
}

// RemoveFile implements hostexec.Runner.
func (l *LinuxShell) RemoveFile(context.Context, string) error { return errors.New("nicht simuliert") }

// Describe implements hostexec.Runner.
func (l *LinuxShell) Describe() string { return "root@linux" }

// LinuxHosts are the simulated Linux servers by ID (made on first use: Debian 12 without the
// client).
type LinuxHosts struct {
	mu      sync.Mutex
	targets map[string]*PBS
	shells  map[string]*LinuxShell
}

// Shell returns the simulated server of a Linux server ID.
func (h *LinuxHosts) Shell(id string) *LinuxShell {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.shells[id] == nil {
		h.shells[id] = &LinuxShell{Targets: h.targets, OS: "Debian GNU/Linux 12 (bookworm)", Like: "debian", Missing: []string{"/var/www", "/srv"}}
	}
	return h.shells[id]
}

func setupLinux(c *core.Core, targets map[string]*PBS) *LinuxHosts {
	h := &LinuxHosts{targets: targets, shells: map[string]*LinuxShell{}}
	c.LinuxRunner = func(s core.LinuxServer) hostexec.Runner { return h.Shell(s.ID) }
	return h
}

// seedLinux adds a web server with two weeks of backups to the demo (once).
func seedLinux(c *core.Core, h *LinuxHosts, local *PBS, now time.Time) {
	if l, err := c.LinuxServers(); err != nil || len(l) > 0 {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	ls, errs, err := c.SaveLinuxServer(ctx, core.LinuxServer{Name: "web01", Host: "192.168.10.30", Port: 22, Server: "local", Store: "backup",
		Paths: core.LinuxDefaultPaths, Excludes: []string{"/var/www/*/cache"}, Time: "01:30", Keep: 30, Enabled: true}, true)
	if err != nil || errs != nil {
		return
	}
	sh := h.Shell(ls.ID)
	sh.Set(func(l *LinuxShell) { l.Client, l.Missing = "3.4.1", []string{"/srv"} })
	var last int64
	local.mu.Lock()
	for d := 13; d >= 0; d-- {
		t := time.Date(now.Year(), now.Month(), now.Day()-d, 1, 30, 12, 0, now.Location())
		if t.After(now) {
			continue
		}
		local.AddSnapshotNS("backup", "", "host", ls.ID, t.Unix(), 640*mib+int64(t.Day())*mib)
		snaps := local.stores["backup"].snaps
		snaps[len(snaps)-1].Owner = core.LinuxHostsUser + "!lx-" + ls.ID
		last = t.Unix()
	}
	local.mu.Unlock()
	c.SeedLinuxState(ls.ID, core.LinuxState{HostKey: "ssh-ed25519 AAAAdemoweb01", LastRun: last, LastOK: last, Duration: 41, Skipped: []string{"/srv"},
		OS: "Debian GNU/Linux 12 (bookworm)", Client: "3.4.1", CheckedAt: last})
}

// HasLogin reports whether a user or token exists on the simulated server.
func (p *PBS) HasLogin(id string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.users[id]
}

// SetACLForTest replaces the roles granted on path to authID (nil: none).
func SetACLForTest(path, authID string, roles []string) {
	aclMu.Lock()
	defer aclMu.Unlock()
	acls[path+"|"+authID] = roles
}
