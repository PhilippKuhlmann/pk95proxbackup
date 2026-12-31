// Package core holds the appliance logic: connections to Backup Servers and Proxmox VE,
// network shares, USB rotation sets, the monitor and notifications.
package core

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/crypto/ssh"

	"pk95proxbackup/internal/graph"
	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/notify"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/shares"
	"pk95proxbackup/internal/store"
)

// Object kinds in the store.
const (
	KindPBS      = "pbs"
	KindPVE      = "pve"
	KindShare    = "share"
	KindRotation = "rotation"
)

// PBSServer is a connection to a Proxmox Backup Server.
type PBSServer struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Local       bool   `json:"local"` // PBS inside this appliance
	Host        string `json:"host"`
	Port        int    `json:"port"`
	PublicHost  string `json:"public_host"` // address Proxmox VE uses to reach this PBS
	AuthID      string `json:"auth_id"`
	Secret      string `json:"secret,omitempty"`
	Fingerprint string `json:"fingerprint"`
	SSHEnabled  bool   `json:"ssh_enabled"`
	SSHHost     string `json:"ssh_host,omitempty"`
	SSHPort     int    `json:"ssh_port,omitempty"`
	SSHUser     string `json:"ssh_user,omitempty"`
	SSHHostKey  string `json:"ssh_host_key,omitempty"`
}

// Address is how others reach this server.
func (s PBSServer) Address() string {
	if s.PublicHost != "" {
		return s.PublicHost
	}
	return s.Host
}

// PVECluster is a connection to Proxmox VE (a single node or a cluster).
type PVECluster struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Host        string `json:"host"`
	Port        int    `json:"port"`
	TokenID     string `json:"token_id"`
	Secret      string `json:"secret,omitempty"`
	Fingerprint string `json:"fingerprint"`
	// Peers are the other nodes of the cluster, learned over the API with their certificates:
	// the appliance falls back to them when the entered node does not answer.
	Peers   []PVEPeer `json:"peers,omitempty"`
	PeersAt int64     `json:"peers_at,omitempty"`
}

// Core is the appliance logic shared by the API and the monitor.
type Core struct {
	St      *store.Store
	DataDir string
	Version string
	Signer  ssh.Signer
	// LocalRunner runs commands on this machine (replaced in demo mode).
	LocalRunner hostexec.Runner
	// LocalPBS tells whether Proxmox Backup Server is installed here (nil: HasLocalPBS), and
	// LocalPBSHost/Port where its API answers (demo mode: the simulated server).
	LocalPBS     func() bool
	LocalPBSHost string
	LocalPBSPort int
	// PVEPeerAddr maps a node of /cluster/status to where its API answers (demo mode: the
	// simulated nodes; nil: the address of the node with the port of the connection).
	PVEPeerAddr func(node, ip string) (string, int)
	// SSHRunner replaces the SSH connection to a Backup Server (demo mode; nil = real SSH).
	SSHRunner func(s PBSServer) hostexec.Runner
	// SelfUUID returns the SMBIOS UUID of this VM (for USB passthrough).
	SelfUUID func() string
	// EnsureStorage returns (and if needed adds) the PVE storage of a datastore that can read
	// backups encrypted with the key keyFP (empty: not encrypted). Set by the API. One added
	// for a restore test (ForRestoreTest) is removed after the run, see rtstorage.go.
	EnsureStorage func(ctx context.Context, pve *prox.PVE, cl PVECluster, srv PBSServer, store, ns, keyFP, node string) (string, error)
	// ReportHTML renders the restore test report; images returns the picture of a result
	// as content type and data (set by the API).
	ReportHTML func(run RestoreTestRun, images func(file string) (string, []byte)) []byte
	// MonthlyHTML renders the monthly report as HTML page, MonthlyPDF as PDF (set by the API).
	MonthlyHTML func(rep MonthlyReport) []byte
	MonthlyPDF  func(rep MonthlyReport) []byte
	// Restart stops the program so that it starts again (set by the app; nil = not possible).
	Restart func()
	// InstallBinary replaces the program with a downloaded release (nil = swap the file on
	// disk; the demo sets a simulation).
	InstallBinary func(ctx context.Context, bin []byte, version string) error
	// UploadSelfBackup stores the encrypted configuration in a namespace of a datastore with
	// backup time t (nil = with proxmox-backup-client; the demo sets a simulation).
	UploadSelfBackup func(ctx context.Context, srv PBSServer, store, ns string, t int64, data []byte) error
	// NetDial replaces the TCP connection that checks a port (demo, tests; nil = connect).
	NetDial func(ctx context.Context, addr string) error
	// NodeRunner replaces the SSH connection to a Proxmox VE node (demo, tests; nil = SSH).
	NodeRunner func(cl PVECluster, node string) hostexec.Runner
	// LinuxRunner replaces the SSH connection to a Linux server (demo, tests; nil = SSH).
	LinuxRunner func(s LinuxServer) hostexec.Runner
	// Graph talks to Microsoft 365 (demo, tests: to the simulated one).
	Graph *graph.Client

	mu      sync.Mutex
	rotBusy map[string]bool
	rotRT   map[string]*diskRuntime
	// directBusy: disks of direct sets that Proxmox VE is backing up onto right now
	directBusy map[string]bool
	maint      *Maintenance         // cached setting "maintenance"
	notifyMu   sync.Mutex           // setting "notify_health"
	maintOp    sync.Mutex           // one start or end of a maintenance at a time
	maintWrite sync.Mutex           // changes of the maintenance state, in order
	planMu     sync.Mutex           // changes of the planned maintenance windows
	monthlyMu  sync.Mutex           // changes of the monthly report settings
	tries      map[string]time.Time // see tryNow
	taskList   taskCache            // the task page

	// sync tasks seen running at the last RunningTasks call
	runningSync map[string]bool
	ov          Overview
	ovAt        time.Time
	ovMu        sync.Mutex
	refresh     chan struct{}
	microsoftMu sync.Mutex                       // read-modify-write of the access to Microsoft 365
	lastUse     map[string][]prox.DatastoreUsage // last known usage per Backup Server, monitor loop only
	// contentScanned: the datastores were read since the start (see scheduleContentScan)
	contentScanned atomic.Bool
	health         healthRuntime
	pveRoute       pveRouteRuntime
	update         updateRuntime
	upgrades       upgradeRuntime
	selfBackup     selfBackupRuntime
	localPBS       localPBSRuntime
	hostBackup     hostBackupRuntime
	linux          linuxRuntime
	diskRestore    diskRestoreRuntime
	writeback      writebackRuntime
	rtStorage      rtStorageRuntime
	space          spaceRuntime
	jobRuns        jobRunsRuntime
	upcoming       upcomingRuntime
	plan           planRuntime
	unplug         unplugRuntime
	usageAt        map[string]time.Time // last usage value written per datastore
	diskSeen       map[string]string    // rotation disk → "present/mounted" at the last look
	foreign        foreignRuntime
	anomaly        anomalyRuntime
}

// New creates the core.
func New(st *store.Store, dataDir, version string, signer ssh.Signer) *Core {
	return &Core{
		St: st, DataDir: dataDir, Version: version, Signer: signer,
		LocalRunner: hostexec.Local{}, LocalPBSHost: "127.0.0.1", LocalPBSPort: 8007,
		rotBusy: map[string]bool{},
		rotRT:   map[string]*diskRuntime{},
		refresh: make(chan struct{}, 1),
		Graph:   graph.New(),
	}
}

// NewID returns a short random id.
func NewID(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// ---- connections ----

// Servers lists the Backup Servers.
func (c *Core) Servers() ([]PBSServer, error) { return store.List[PBSServer](c.St, KindPBS) }

// Server loads one Backup Server.
func (c *Core) Server(id string) (PBSServer, error) {
	var s PBSServer
	err := c.St.Get(KindPBS, id, &s)
	return s, err
}

// Clusters lists the Proxmox VE connections.
func (c *Core) Clusters() ([]PVECluster, error) { return store.List[PVECluster](c.St, KindPVE) }

// Cluster loads one Proxmox VE connection.
func (c *Core) Cluster(id string) (PVECluster, error) {
	var s PVECluster
	err := c.St.Get(KindPVE, id, &s)
	return s, err
}

// PBSClient returns an API client for a Backup Server.
func (c *Core) PBSClient(s PBSServer) *prox.PBS {
	port := s.Port
	if port == 0 {
		port = 8007
	}
	return prox.NewPBS(s.Host, port, s.Fingerprint, s.AuthID, s.Secret)
}

// PBS loads a server and returns its client.
func (c *Core) PBS(id string) (*prox.PBS, PBSServer, error) {
	s, err := c.Server(id)
	if err != nil {
		return nil, s, err
	}
	return c.PBSClient(s), s, nil
}

// PVEClient returns an API client for a Proxmox VE connection – over another node of the
// cluster while the entered one does not answer (see pveroute.go).
func (c *Core) PVEClient(s PVECluster) *prox.PVE {
	if p, ok := c.pveVia(s); ok {
		return prox.NewPVE(p.Host, p.port(s), p.Fingerprint, s.TokenID, s.Secret)
	}
	return c.PrimaryPVEClient(s)
}

// PrimaryPVEClient returns an API client for the entered node itself.
func (c *Core) PrimaryPVEClient(s PVECluster) *prox.PVE {
	port := s.Port
	if port == 0 {
		port = 8006
	}
	return prox.NewPVE(s.Host, port, s.Fingerprint, s.TokenID, s.Secret)
}

// PVE loads a cluster and returns its client.
func (c *Core) PVE(id string) (*prox.PVE, PVECluster, error) {
	s, err := c.Cluster(id)
	if err != nil {
		return nil, s, err
	}
	return c.PVEClient(s), s, nil
}

// ErrNoShell means a server can only be reached over its API.
var ErrNoShell = errors.New("für diese Funktion braucht die Appliance Zugriff auf die Kommandozeile des Backup-Servers: SSH-Zugang beim Server einrichten")

// Runner returns the command runner for a Backup Server.
func (c *Core) Runner(s PBSServer) (hostexec.Runner, error) {
	if s.Local {
		return c.LocalRunner, nil
	}
	if !s.SSHEnabled {
		return nil, ErrNoShell
	}
	if c.SSHRunner != nil {
		return c.SSHRunner(s), nil
	}
	host := s.SSHHost
	if host == "" {
		host = s.Host
	}
	user := s.SSHUser
	if user == "" {
		user = "root"
	}
	id := s.ID
	return &hostexec.SSH{
		Host: host, Port: s.SSHPort, User: user, Signer: c.Signer, HostKey: s.SSHHostKey,
		OnLearn: func(key string) {
			// Trust on first use: remember the host key.
			if cur, err := c.Server(id); err == nil && cur.SSHHostKey == "" {
				cur.SSHHostKey = key
				_ = c.St.Put(KindPBS, id, cur)
			}
		},
	}, nil
}

// EnableSSH tries the SSH access to a Backup Server and switches it on only when it works:
// the appliance's key is accepted, the user is root (updates and mounts need it) and the
// machine is a Backup Server. It returns the PBS version line.
func (c *Core) EnableSSH(ctx context.Context, id, host string, port int, user string) (string, error) {
	srv, err := c.Server(id)
	if err != nil {
		return "", err
	}
	if srv.Local {
		return "", errors.New("die Appliance braucht für sich selbst kein SSH")
	}
	host, user = strings.TrimSpace(host), strings.TrimSpace(user)
	if host == "" {
		host = srv.Host
	}
	if port == 0 {
		port = 22
	}
	if user == "" {
		user = "root"
	}
	if port < 1 || port > 65535 {
		return "", errors.New("Port 1 bis 65535")
	}
	cand := srv
	cand.SSHEnabled, cand.SSHHost, cand.SSHPort, cand.SSHUser = true, host, port, user
	if host != srv.SSHHost || port != srv.SSHPort || user != srv.SSHUser {
		cand.SSHHostKey = "" // another machine or account: learn its key anew
	}
	run, err := c.Runner(cand)
	if err != nil {
		return "", err
	}
	learned := ""
	if r, ok := run.(*hostexec.SSH); ok {
		r.OnLearn = func(key string) { learned = key }
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	uid, err := run.Run(ctx, "id", "-u")
	if err != nil {
		return "", sshProblem(err, host, port)
	}
	if strings.TrimSpace(uid) != "0" {
		return "", fmt.Errorf("der Benutzer %s ist nicht root – Updates und Freigaben brauchen root. Als Benutzer root eintragen", user)
	}
	ver, err := run.Run(ctx, "proxmox-backup-manager", "versions")
	if err != nil {
		return "", fmt.Errorf("auf %s läuft kein Proxmox Backup Server (proxmox-backup-manager fehlt)", host)
	}
	if learned != "" {
		cand.SSHHostKey = learned
	}
	if err := c.St.Put(KindPBS, id, cand); err != nil {
		return "", err
	}
	line := strings.TrimSpace(strings.SplitN(ver, "\n", 2)[0])
	c.Event("info", srv.Name, "SSH-Zugang eingerichtet", user+"@"+host+" – "+line)
	return line, nil
}

// sshProblem words a failed SSH connection.
func sshProblem(err error, host string, port int) error {
	m := err.Error()
	switch {
	case strings.Contains(m, "unable to authenticate"):
		return errors.New("der Server lehnt den Schlüssel der Appliance ab – den Befehl aus Schritt 1 als root auf dem Server ausführen")
	case strings.Contains(m, "nicht erreichbar"):
		return fmt.Errorf("SSH auf %s:%d nicht erreichbar – Adresse und Port prüfen, läuft dort ein SSH-Server?", host, port)
	}
	return err
}

// ---- shares ----

// Shares lists the network shares.
func (c *Core) Shares() ([]shares.Share, error) { return store.List[shares.Share](c.St, KindShare) }

// ---- events and notifications ----

// NotifySettings returns the notification settings.
func (c *Core) NotifySettings() notify.Settings {
	s := notify.Defaults()
	_ = c.St.GetSetting("notify", &s)
	s.Microsoft = c.MicrosoftMail()
	return s
}

// Event records an event and sends it as notification when configured.
func (c *Core) Event(severity, source, title, body string) {
	c.EventDetails(severity, source, title, body, nil)
}

// EventDetails records an event with structured details (guests, facts, log excerpt).
func (c *Core) EventDetails(severity, source, title, body string, d *notify.Details) {
	c.EventWithFiles(severity, source, title, body, d, nil)
}

// Record writes an event to the log of the appliance without sending it anywhere (steps whose
// result follows in its own message).
func (c *Core) Record(severity, source, title, body string) {
	c.event(severity, source, title, body, nil, nil, false)
}

// EventWithFiles is EventDetails with attachments for the notification mail.
func (c *Core) EventWithFiles(severity, source, title, body string, d *notify.Details, files []notify.Attachment) {
	c.event(severity, source, title, body, d, files, true)
}

func (c *Core) event(severity, source, title, body string, d *notify.Details, files []notify.Attachment, send bool) {
	ev := store.Event{Severity: severity, Source: source, Title: title, Body: body}
	if d != nil {
		if b, err := json.Marshal(d); err == nil {
			ev.Details = b
		}
	}
	if _, err := c.St.AddEvent(ev); err != nil {
		log.Printf("event: %v", err)
	}
	log.Printf("[%s] %s: %s %s", severity, source, title, strings.ReplaceAll(body, "\n", " "))
	if !send || c.muteNotice() {
		return
	}
	ns := c.NotifySettings()
	msg := c.Message(severity, source, title, body, d)
	msg.Category = EventCategory(source, title)
	if ns.WantsAny(msg) {
		msg.Attachments = files
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
			defer cancel()
			if err := c.deliver(ctx, ns, msg); err != nil {
				log.Printf("notify: %v", err)
			}
		}()
	}
}

// Message builds a notification with the appliance's name and address.
func (c *Core) Message(severity, source, title, body string, d *notify.Details) notify.Message {
	host := Hostname()
	return notify.Message{Severity: severity, Source: source, Title: title, Body: body, Details: d,
		Host: host, URL: c.PublicURL(), Version: c.Version, Time: time.Now()}
}

// RequestRefresh asks the monitor to rebuild the overview soon.
func (c *Core) RequestRefresh() {
	select {
	case c.refresh <- struct{}{}:
	default:
	}
}

// JobID builds a PBS job id (max 32 chars, [A-Za-z0-9_-]).
func JobID(prefix, name string) string {
	id := prefix + "-" + name
	if len(id) <= 32 {
		return id
	}
	return id[:23] + "-" + NewID(4)
}

func errText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func fmtTime(ts int64) string {
	if ts == 0 {
		return "nie"
	}
	return time.Unix(ts, 0).Format("02.01.2006 15:04")
}
