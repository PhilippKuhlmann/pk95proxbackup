package core

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
)

// The Proxmox Backup Server inside the appliance can be installed later or taken away again
// from the web UI. Both run as a systemd unit on this machine (like the package upgrades) and
// are followed until they end: an installed server is then registered as "Diese Appliance",
// a removed one taken out of the connections. Removing it is only allowed when nothing uses it
// any more (Proxmox VE storages, rotation sets, shares, copy jobs of other servers …).

const (
	localPBSUnit = "pk95-local-pbs"
	localPBSLog  = "/var/log/pk95-local-pbs.log"
	localPBSRC   = "/var/log/pk95-local-pbs.rc"
	localPBSKey  = "localpbs-op"
	// the appliance chose to run without a local PBS (see install/appliance.sh)
	noPBSMark = "/etc/pk95proxbackup/no-local-pbs"
	// same keyring as install/appliance.sh
	proxmoxKeyringURL    = "https://enterprise.proxmox.com/debian/proxmox-archive-keyring-trixie.gpg"
	proxmoxKeyringSHA256 = "136673be77aba35dcce385b28737689ad64fd785a797e57897589aed08db6e45"
	proxmoxKeyring       = "/usr/share/keyrings/proxmox-archive-keyring.gpg"
)

// localPBSInstallScript installs Proxmox Backup Server (pbs-no-subscription) like
// install/appliance.sh does; Debian stops updating itself, the web UI does it from now on.
const localPBSInstallScript = `exec >` + localPBSLog + ` 2>&1
(
set -e
if [ ! -s ` + proxmoxKeyring + ` ]; then
  echo "== Schlüsselbund von Proxmox laden"
  curl -fsSL --retry 3 -o /tmp/pk95-keyring.gpg ` + proxmoxKeyringURL + `
  echo "` + proxmoxKeyringSHA256 + `  /tmp/pk95-keyring.gpg" | sha256sum -c --quiet -
  install -m 0644 /tmp/pk95-keyring.gpg ` + proxmoxKeyring + `
  rm -f /tmp/pk95-keyring.gpg
fi
rm -f /etc/apt/sources.list.d/pbs-client.sources
cat > /etc/apt/sources.list.d/proxmox.sources <<'EOF'
Types: deb
URIs: http://download.proxmox.com/debian/pbs
Suites: trixie
Components: pbs-no-subscription
Signed-By: ` + proxmoxKeyring + `
EOF
echo "== apt-get update"
apt-get -q -o DPkg::Lock::Timeout=600 update
echo "== Proxmox Backup Server installieren"
apt-get -q -y -o DPkg::Lock::Timeout=600 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold install proxmox-backup-server
rm -f /etc/apt/sources.list.d/pbs-enterprise.list /etc/apt/sources.list.d/pbs-enterprise.sources
apt-get -q update >/dev/null || true
if [ -f ` + noPBSMark + ` ] && [ -f /etc/apt/apt.conf.d/20auto-upgrades ]; then
  sed -i 's/Unattended-Upgrade "1"/Unattended-Upgrade "0"/' /etc/apt/apt.conf.d/20auto-upgrades
fi
rm -f ` + noPBSMark + `
echo "== Fertig"
)
echo $? > ` + localPBSRC

// localPBSRemoveScript takes Proxmox Backup Server away (the client stays for the backup of
// the appliance) and lets Debian install its security updates by itself again.
const localPBSRemoveScript = `exec >` + localPBSLog + ` 2>&1
(
set -e
echo "== Proxmox Backup Server entfernen"
apt-get -q -y -o DPkg::Lock::Timeout=600 purge proxmox-backup-server
echo "== Automatische Sicherheitsupdates für Debian"
apt-get -q -y -o DPkg::Lock::Timeout=600 install unattended-upgrades
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
mkdir -p /etc/pk95proxbackup
touch ` + noPBSMark + `
echo "== Fertig"
)
echo $? > ` + localPBSRC

// localPBSStatusScript prints the unit state, the exit code (if done) and the end of the log.
const localPBSStatusScript = `systemctl is-active ` + localPBSUnit + `; echo "--rc"; cat ` + localPBSRC + ` 2>/dev/null; echo "--log"; tail -n 60 ` + localPBSLog + ` 2>/dev/null; true`

// LocalPBSPoll is how often a running installation or removal is looked at (tests shorten it).
var LocalPBSPoll = 5 * time.Second

// localPBSMax is how long one may take at most.
const localPBSMax = time.Hour

// LocalPBSOp is the last (or running) installation or removal.
type LocalPBSOp struct {
	Action   string   `json:"action"` // install, remove
	State    string   `json:"state"`  // running, ok, failed ("" = never)
	Started  int64    `json:"started"`
	Finished int64    `json:"finished,omitempty"`
	By       string   `json:"by"`
	Log      []string `json:"log"`
	Error    string   `json:"error,omitempty"`
}

// LocalPBSView is what the settings page shows.
type LocalPBSView struct {
	Installed  bool       `json:"installed"`        // installed here or registered
	Server     string     `json:"server,omitempty"` // name of the registered server
	CanInstall string     `json:"can_install"`      // "" or why it cannot be installed
	Op         LocalPBSOp `json:"op"`
}

type localPBSRuntime struct {
	mu        sync.Mutex
	following bool
}

func (c *Core) localPBSOp() LocalPBSOp {
	var op LocalPBSOp
	_ = c.St.GetSetting(localPBSKey, &op)
	if op.Log == nil {
		op.Log = []string{}
	}
	return op
}

func (c *Core) localServer() (PBSServer, bool) {
	servers, _ := c.Servers()
	for _, s := range servers {
		if s.Local {
			return s, true
		}
	}
	return PBSServer{}, false
}

// LocalPBSState tells whether this appliance has its own Backup Server and how a change goes.
func (c *Core) LocalPBSState(ctx context.Context) LocalPBSView {
	v := LocalPBSView{Op: c.localPBSOp()}
	srv, ok := c.localServer()
	v.Installed = ok || c.HasPBS()
	if ok {
		v.Server = srv.Name
	}
	if !v.Installed {
		v.CanInstall = c.localPBSInstallable(ctx)
	}
	return v
}

// localPBSInstallable tells why Proxmox Backup Server cannot be installed here ("" = it can).
func (c *Core) localPBSInstallable(ctx context.Context) string {
	out, err := c.LocalRunner.Run(ctx, "dpkg", "--print-architecture")
	if err != nil {
		return "Nur auf Debian möglich."
	}
	if a := strings.TrimSpace(out); a != "amd64" {
		return "Proxmox Backup Server gibt es nur für amd64 (diese VM: " + a + ")."
	}
	return ""
}

// StartLocalPBSInstall installs Proxmox Backup Server on this machine in the background.
func (c *Core) StartLocalPBSInstall(ctx context.Context, by string) (LocalPBSOp, error) {
	c.localPBS.mu.Lock()
	defer c.localPBS.mu.Unlock()
	if c.localPBSOp().State == "running" {
		return LocalPBSOp{}, errors.New("Es läuft schon eine Installation oder Entfernung.")
	}
	if _, ok := c.localServer(); ok || c.HasPBS() {
		return LocalPBSOp{}, errors.New("Diese Appliance hat schon einen eigenen Backup-Server.")
	}
	if why := c.localPBSInstallable(ctx); why != "" {
		return LocalPBSOp{}, errors.New(why)
	}
	return c.startLocalPBS(ctx, "install", by, localPBSInstallScript, "Proxmox Backup Server wird installiert",
		"Eigener Backup-Server wird installiert (von "+by+"). Das dauert einige Minuten.")
}

func (c *Core) startLocalPBS(ctx context.Context, action, by, script, desc, text string) (LocalPBSOp, error) {
	run := c.LocalRunner
	if out, _ := run.Run(ctx, "systemctl", "is-active", localPBSUnit); isActive(out) {
		return LocalPBSOp{}, errors.New("Es läuft schon eine Installation oder Entfernung.")
	}
	_, _ = run.Run(ctx, "systemctl", "reset-failed", localPBSUnit)
	if _, err := run.Run(ctx, "rm", "-f", localPBSRC); err != nil {
		return LocalPBSOp{}, err
	}
	if _, err := run.Run(ctx, "systemd-run", "--unit="+localPBSUnit, "--description=PK95 ProxBackup: "+desc,
		"--setenv=DEBIAN_FRONTEND=noninteractive", "--setenv=APT_LISTCHANGES_FRONTEND=none",
		"/bin/sh", "-c", script); err != nil {
		return LocalPBSOp{}, fmt.Errorf("nicht gestartet: %w", err)
	}
	op := LocalPBSOp{Action: action, State: "running", Started: time.Now().Unix(), By: by, Log: []string{}}
	_ = c.St.SetSetting(localPBSKey, op)
	c.Record("info", "Appliance", desc, text)
	go c.followLocalPBS()
	return op, nil
}

// followLocalPBS watches a running installation or removal until it ends.
func (c *Core) followLocalPBS() {
	c.localPBS.mu.Lock()
	if c.localPBS.following {
		c.localPBS.mu.Unlock()
		return
	}
	c.localPBS.following = true
	c.localPBS.mu.Unlock()
	defer func() {
		c.localPBS.mu.Lock()
		c.localPBS.following = false
		c.localPBS.mu.Unlock()
	}()
	for {
		time.Sleep(LocalPBSPoll)
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		op := c.LocalPBSStatus(ctx)
		cancel()
		if op.State != "running" {
			return
		}
	}
}

// resumeLocalPBS follows a run that was going on when the program stopped.
func (c *Core) resumeLocalPBS() {
	if c.localPBSOp().State == "running" {
		go c.followLocalPBS()
	}
}

// LocalPBSStatus reads the state of a running installation or removal and finishes it.
func (c *Core) LocalPBSStatus(ctx context.Context) LocalPBSOp {
	c.localPBS.mu.Lock()
	defer c.localPBS.mu.Unlock()
	op := c.localPBSOp()
	if op.State != "running" {
		return op
	}
	out, err := c.LocalRunner.Run(ctx, "sh", "-c", localPBSStatusScript)
	if err != nil {
		return op
	}
	state, rest, _ := strings.Cut(out, "--rc")
	rc, logText, _ := strings.Cut(rest, "--log")
	state, rc = strings.TrimSpace(state), strings.TrimSpace(rc)
	op.Log = tailLines(logText, 40)
	age := time.Since(time.Unix(op.Started, 0))
	if isActive(state) || (rc == "" && age < upgradeGrace) {
		if age > localPBSMax {
			return c.finishLocalPBS(ctx, op, "Keine Rückmeldung nach einer Stunde.")
		}
		_ = c.St.SetSetting(localPBSKey, op)
		return op
	}
	switch rc {
	case "":
		return c.finishLocalPBS(ctx, op, "Der Vorgang wurde abgebrochen (kein Ergebnis).")
	case "0":
		return c.finishLocalPBS(ctx, op, "")
	}
	return c.finishLocalPBS(ctx, op, "Fehler (Rückgabewert "+rc+"), Einzelheiten im Protokoll.")
}

func (c *Core) finishLocalPBS(ctx context.Context, op LocalPBSOp, failure string) LocalPBSOp {
	op.Finished = time.Now().Unix()
	op.State, op.Error = "ok", failure
	if failure != "" {
		op.State = "failed"
	}
	if op.State == "ok" && op.Action == "install" {
		// The new server is registered right away (the monitor would do it within minutes).
		var err error
		for i := 0; i < 6; i++ {
			if err = c.EnsureLocalServer(ctx); err == nil {
				break
			}
			time.Sleep(5 * time.Second)
		}
		if err != nil {
			op.Error = "Installiert, aber noch nicht eingetragen: " + err.Error() + " – die Appliance versucht es weiter."
		}
		c.RequestRefresh()
	}
	if op.State == "ok" && op.Action == "remove" {
		if srv, ok := c.localServer(); ok {
			_ = c.St.Delete(KindPBS, srv.ID)
		}
		c.RequestRefresh()
	}
	_ = c.St.SetSetting(localPBSKey, op)
	switch {
	case op.Action == "install" && op.State == "ok":
		c.Event("info", "Appliance", "Eigener Backup-Server installiert", "Proxmox Backup Server läuft jetzt in dieser Appliance. Als Nächstes einen Datastore anlegen (Datastores).")
	case op.Action == "remove" && op.State == "ok":
		c.Event("info", "Appliance", "Eigener Backup-Server entfernt", "Proxmox Backup Server ist deinstalliert. Debian spielt seine Sicherheitsupdates jetzt selbst ein.")
	case op.Action == "install":
		c.Event("critical", "Appliance", "Backup-Server nicht installiert", failure)
	default:
		c.Event("critical", "Appliance", "Backup-Server nicht entfernt", failure)
	}
	return op
}

// RemovalBlocker is something that still uses the Backup Server of the appliance.
type RemovalBlocker struct {
	What string `json:"what"`
	Link string `json:"link"`
}

// RemovalCheck tells whether the Backup Server of the appliance can be taken away.
type RemovalCheck struct {
	Server    string           `json:"server"`
	Confirm   string           `json:"confirm"` // to be typed: the host name of the appliance
	Stores    []string         `json:"stores"`
	Groups    int              `json:"groups"`    // backed up servers …
	Snapshots int              `json:"snapshots"` // … and their backups, lost with the server
	Blockers  []RemovalBlocker `json:"blockers"`
	Notes     []string         `json:"notes"`
}

func confirmWord() string {
	h := Hostname()
	if h == "" {
		return "entfernen"
	}
	return h
}

// LocalPBSRemovalCheck lists what still uses the Backup Server of the appliance.
func (c *Core) LocalPBSRemovalCheck(ctx context.Context) (RemovalCheck, error) {
	chk := RemovalCheck{Confirm: confirmWord(), Stores: []string{}, Blockers: []RemovalBlocker{}, Notes: []string{}}
	local, ok := c.localServer()
	if !ok {
		if c.HasPBS() {
			return chk, errors.New("Der Backup-Server dieser Appliance ist noch nicht eingetragen – in ein paar Minuten noch einmal versuchen.")
		}
		return chk, errors.New("Diese Appliance hat keinen eigenen Backup-Server.")
	}
	chk.Server = local.Name
	block := func(what, link string) { chk.Blockers = append(chk.Blockers, RemovalBlocker{What: what, Link: link}) }

	// what is stored there
	pbs := c.PBSClient(local)
	cfgs, err := pbs.Datastores(ctx)
	if err != nil {
		return chk, fmt.Errorf("Backup-Server nicht erreichbar: %w", err)
	}
	for _, d := range cfgs {
		chk.Stores = append(chk.Stores, d.Name)
		// every namespace: backups of a cluster in its own namespace are lost just the same
		groups, err := pbs.AllGroups(ctx, d.Name)
		if err != nil && d.BackingDevice == "" { // a removable disk keeps its content
			chk.Notes = append(chk.Notes, "Inhalt von „"+d.Name+"“ nicht lesbar ("+err.Error()+") – was dort liegt, ist unten nicht mitgezählt.")
		}
		if err == nil {
			for _, g := range groups {
				// the appliance's own configuration backups (own or root namespace, written by it)
				if (g.NS == "" || IsSelfBackupNS(g.NS)) && g.Type == selfBackupType && g.ID == selfBackupID && !foreignConfigOwner(g.Owner) {
					continue
				}
				chk.Groups++
				chk.Snapshots += g.Count
			}
		}
	}
	sort.Strings(chk.Stores)

	// things of the appliance on this server
	sh, _ := c.Shares()
	for _, x := range sh {
		if x.ServerID == local.ID {
			block("Freigabe „"+x.Name+"“", "/freigaben")
		}
	}
	rots, _ := c.Rotations()
	for _, x := range rots {
		if x.ServerID == local.ID || x.SourceServer == local.ID {
			block("Wechselplatten-Satz „"+x.Name+"“", "/wechselplatten")
		}
	}
	archs, _ := c.Archives()
	for _, x := range archs {
		if x.ServerID == local.ID || x.SourceServer == local.ID {
			block("Archiv-Platte „"+x.Name+"“", "/wechselplatten")
		}
	}
	plans, _ := c.RestoreTestPlans()
	for _, p := range plans {
		if p.PBS == local.ID {
			block("Restore-Test „"+p.Name+"“", "/restoretests")
		}
	}
	sb := c.selfBackupSettings()
	mineDest := func(d string) bool { return strings.HasPrefix(d, local.ID+"/") }
	otherChoice := func(ch SelfBackupChoice) bool { return !mineDest(ch.ID) }
	if slices.ContainsFunc(sb.Dest, mineDest) {
		block("Ziel der Sicherung der Appliance", "/einstellungen/sicherung")
	} else if sb.Enabled && len(sb.Dest) == 0 && !slices.ContainsFunc(c.SelfBackupChoices(ctx), otherChoice) {
		block("Sicherung der Appliance – ohne diesen Server hätte sie kein Ziel mehr", "/einstellungen/sicherung")
	}

	// Proxmox VE backs up to it
	clusters, _ := c.Clusters()
	for _, cl := range clusters {
		sts, err := c.PVEClient(cl).Storages(ctx)
		if err != nil {
			block("Proxmox VE „"+cl.Name+"“ nicht erreichbar – seine Speicher lassen sich nicht prüfen", "/proxmox-ve")
			continue
		}
		for _, st := range sts {
			if st.Type != "pbs" {
				continue
			}
			if srv, ok := c.MatchServer(st); ok && srv.ID == local.ID {
				block("Speicher „"+st.Storage+"“ in Proxmox VE „"+cl.Name+"“", "/jobs")
			}
		}
	}

	// other Backup Servers copy from it
	addrs := append(LocalIPs(), local.PublicHost, confirmWord())
	servers, _ := c.Servers()
	for _, srv := range servers {
		if srv.ID == local.ID {
			continue
		}
		p := c.PBSClient(srv)
		remotes, err := p.Remotes(ctx)
		if err != nil {
			chk.Notes = append(chk.Notes, "„"+srv.Name+"“ nicht erreichbar – ob er von dieser Appliance kopiert, ließ sich nicht prüfen.")
			continue
		}
		mine := map[string]bool{}
		for _, r := range remotes {
			if r.Host != "" && slices.Contains(addrs, r.Host) {
				mine[r.Name] = true
			}
		}
		if len(mine) == 0 {
			continue
		}
		jobs, _ := p.Jobs(ctx, "sync")
		for _, j := range jobs {
			if mine[j.Remote] {
				block("Kopierjob „"+j.ID+"“ auf „"+srv.Name+"“ holt von dieser Appliance", "/kopierjobs")
			}
		}
	}
	return chk, nil
}

// StartLocalPBSRemoval takes the Backup Server of the appliance away – only when nothing uses
// it any more and the host name was typed as confirmation.
func (c *Core) StartLocalPBSRemoval(ctx context.Context, by, confirm string) (LocalPBSOp, error) {
	c.localPBS.mu.Lock()
	defer c.localPBS.mu.Unlock()
	if c.localPBSOp().State == "running" {
		return LocalPBSOp{}, errors.New("Es läuft schon eine Installation oder Entfernung.")
	}
	chk, err := c.LocalPBSRemovalCheck(ctx)
	if err != nil {
		return LocalPBSOp{}, err
	}
	if len(chk.Blockers) > 0 {
		return LocalPBSOp{}, fmt.Errorf("Noch in Gebrauch: %s.", chk.Blockers[0].What)
	}
	if strings.TrimSpace(confirm) != chk.Confirm {
		return LocalPBSOp{}, fmt.Errorf("Zum Bestätigen „%s“ eintippen.", chk.Confirm)
	}
	msg := fmt.Sprintf("Eigener Backup-Server wird entfernt (von %s).", by)
	if len(chk.Stores) > 0 {
		msg += fmt.Sprintf(" Datastores %s mit %d Sicherungen sind danach nicht mehr erreichbar.", strings.Join(chk.Stores, ", "), chk.Snapshots)
	}
	return c.startLocalPBS(ctx, "remove", by, localPBSRemoveScript, "Proxmox Backup Server wird entfernt", msg)
}
