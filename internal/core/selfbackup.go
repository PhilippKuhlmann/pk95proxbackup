package core

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"golang.org/x/crypto/scrypt"

	"pk95proxbackup/internal/outbound"
	"pk95proxbackup/internal/prox"
	"pk95proxbackup/internal/store"
)

// Self backup: the configuration of the appliance (its database with connections, plans and
// accounts, its SSH key and certificate, and the configuration of the local Proxmox Backup
// Server) is encrypted with a recovery password and stored once a day as backup group
// host/pk95proxbackup in the namespace pk95-appliance of the datastores of this appliance. The
// rotation disks copy it along, so a new appliance can be set up from any of them, or from a
// downloaded file. Versions up to 1.81 stored it in the root namespace, where every storage
// token of a root-namespace Proxmox VE storage may read it; those copies are still found and
// removed once the new place has a backup.

const (
	selfBackupType = "host"
	selfBackupID   = "pk95proxbackup"
	selfBackupFile = "pk95proxbackup.conf.blob"
	selfBackupKeep = 14
	selfBackupMax  = 256 << 20
	configMagic    = "PK95CFG1" // up to 1.81: only the magic is authenticated
	configMagic2   = "PK95CFG2" // also authenticates what the archive was made for (configBinding)
)

// SelfBackupNS is the namespace of the configuration backup. No Proxmox VE storage of the
// appliance gets a right on it (see GrantStorageRead and registerPBSStorage).
const SelfBackupNS = "pk95-appliance"

// IsSelfBackupNS reports whether ns is the namespace of the configuration backup or below it.
func IsSelfBackupNS(ns string) bool {
	ns = strings.Trim(ns, "/")
	return ns == SelfBackupNS || strings.HasPrefix(ns, SelfBackupNS+"/")
}

// configBinding says what a sealed configuration backup was made for. It is authenticated
// together with the archive, so an archive put into another snapshot, namespace or file no
// longer matches where it is found.
type configBinding struct {
	Kind  string `json:"kind"` // "datastore" or "file"
	NS    string `json:"ns,omitempty"`
	Group string `json:"group,omitempty"` // type/id
	Time  int64  `json:"time"`            // backup time of the snapshot (file: when it was made)
}

// SystemRoot is where the system files of the backup are read from and written to.
var SystemRoot = "/"

// systemFiles are the configuration files of this machine that belong in the backup.
var systemFiles = []string{"etc/proxmox-backup", "etc/pk95proxbackup", "etc/systemd/system/mnt-datastore-*.mount", "etc/systemd/system/mnt-pk95-*.mount"}

var dataFiles = []string{"pk95proxbackup.db", "ssh_ed25519", "cert.pem", "key.pem"}

// SelfBackupSettings are the stored settings (the key never leaves the appliance).
type SelfBackupSettings struct {
	Enabled   bool     `json:"enabled"`
	Salt      []byte   `json:"salt,omitempty"`
	Key       []byte   `json:"key,omitempty"`
	LastRun   int64    `json:"last_run"`
	LastOK    int64    `json:"last_ok"`
	LastError string   `json:"last_error,omitempty"`
	LastSize  int64    `json:"last_size"`
	Targets   []string `json:"targets"`        // "server name: store", where the last run wrote
	Dest      []string `json:"dest,omitempty"` // chosen datastores "server id/store"; none: automatic
}

// SelfBackupInfo is what the settings page shows.
type SelfBackupInfo struct {
	Enabled   bool     `json:"enabled"`
	HasKey    bool     `json:"has_key"`
	LastRun   int64    `json:"last_run"`
	LastOK    int64    `json:"last_ok"`
	LastError string   `json:"last_error,omitempty"`
	LastSize  int64    `json:"last_size"`
	Targets   []string `json:"targets"`
	Dest      []string `json:"dest"`
	DestNames []string `json:"dest_names"` // "server name: store" of the chosen datastores
	Running   bool     `json:"running"`
}

// SelfBackupChoice is a datastore the backup can go to.
type SelfBackupChoice struct {
	ID     string `json:"id"` // "server id/store"
	Server string `json:"server"`
	Store  string `json:"store"`
	Auto   bool   `json:"auto"` // part of the automatic choice
}

type selfBackupRuntime struct {
	mu   sync.Mutex
	busy bool
}

// ConfigManifest describes a configuration backup.
type ConfigManifest struct {
	Format  int    `json:"format"`
	Version string `json:"version"`
	Host    string `json:"host"`
	Created int64  `json:"created"`
	PBS     bool   `json:"pbs"`
	Files   int    `json:"files"`
}

func (c *Core) selfBackupSettings() SelfBackupSettings {
	var s SelfBackupSettings
	_ = c.St.GetSetting("selfbackup", &s)
	return s
}

// SelfBackup returns the state of the configuration backup.
func (c *Core) SelfBackup() SelfBackupInfo {
	s := c.selfBackupSettings()
	if s.Targets == nil {
		s.Targets = []string{}
	}
	if s.Dest == nil {
		s.Dest = []string{}
	}
	servers, _ := c.Servers()
	names := []string{}
	for _, d := range s.Dest {
		id, st, _ := strings.Cut(d, "/")
		name := id
		for _, srv := range servers {
			if srv.ID == id {
				name = srv.Name
			}
		}
		names = append(names, name+": "+st)
	}
	c.selfBackup.mu.Lock()
	busy := c.selfBackup.busy
	c.selfBackup.mu.Unlock()
	return SelfBackupInfo{Enabled: s.Enabled, HasKey: len(s.Key) == 32, LastRun: s.LastRun, LastOK: s.LastOK, LastError: s.LastError,
		LastSize: s.LastSize, Targets: s.Targets, Dest: s.Dest, DestNames: names, Running: busy}
}

// ValidRecoveryPassword checks a new recovery password.
func ValidRecoveryPassword(p string) string {
	if len([]rune(p)) < 12 {
		return "Mindestens 12 Zeichen."
	}
	return ""
}

// SetSelfBackup turns the backup on or off and sets a new recovery password (if not empty).
func (c *Core) SetSelfBackup(enabled bool, password string) error {
	s := c.selfBackupSettings()
	if password != "" {
		if m := ValidRecoveryPassword(password); m != "" {
			return errors.New(m)
		}
		salt := make([]byte, 16)
		if _, err := rand.Read(salt); err != nil {
			return err
		}
		key, err := deriveConfigKey(password, salt)
		if err != nil {
			return err
		}
		s.Salt, s.Key = salt, key
	}
	if enabled && len(s.Key) != 32 {
		return errors.New("Zuerst ein Wiederherstellungs-Passwort festlegen.")
	}
	s.Enabled = enabled
	return c.St.SetSetting("selfbackup", s)
}

func deriveConfigKey(password string, salt []byte) ([]byte, error) {
	return scrypt.Key([]byte(password), salt, 1<<15, 8, 1, 32)
}

func sealConfig(key, salt, plain []byte, b configBinding) ([]byte, error) {
	bj, err := json.Marshal(b)
	if err != nil {
		return nil, err
	}
	if len(bj) > 0xffff {
		return nil, errors.New("binding too long")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	head := append([]byte(configMagic2), salt...)
	head = binary.BigEndian.AppendUint16(head, uint16(len(bj)))
	head = append(head, bj...)
	out := append(slices.Clone(head), nonce...)
	return gcm.Seal(out, nonce, plain, head), nil
}

var errNotConfig = errors.New("Das ist keine Konfigurationssicherung von PK95 ProxBackup.")

// splitConfig reads the header of a sealed backup: the salt, what it was made for (nil in the
// first format), the authenticated header and the rest (nonce and ciphertext).
func splitConfig(data []byte) (salt []byte, bind *configBinding, aad, rest []byte, err error) {
	const tail = 12 + 16 // nonce, tag
	switch {
	case len(data) >= len(configMagic)+16+tail && string(data[:len(configMagic)]) == configMagic:
		return data[len(configMagic) : len(configMagic)+16], nil, []byte(configMagic), data[len(configMagic)+16:], nil
	case len(data) >= len(configMagic2)+16+2 && string(data[:len(configMagic2)]) == configMagic2:
		off := len(configMagic2) + 16
		n := int(binary.BigEndian.Uint16(data[off:]))
		end := off + 2 + n
		if len(data) < end+tail {
			return nil, nil, nil, nil, errNotConfig
		}
		var b configBinding
		if json.Unmarshal(data[off+2:end], &b) != nil {
			return nil, nil, nil, nil, errNotConfig
		}
		return data[len(configMagic2):off], &b, data[:end], data[end:], nil
	}
	return nil, nil, nil, nil, errNotConfig
}

// OpenConfig decrypts a configuration backup with the recovery password.
func OpenConfig(data []byte, password string) ([]byte, error) {
	plain, _, err := openConfig(data, password)
	return plain, err
}

func openConfig(data []byte, password string) ([]byte, *configBinding, error) {
	salt, bind, aad, rest, err := splitConfig(data)
	if err != nil {
		return nil, nil, err
	}
	key, err := deriveConfigKey(password, salt)
	if err != nil {
		return nil, nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, nil, err
	}
	plain, err := gcm.Open(nil, rest[:gcm.NonceSize()], rest[gcm.NonceSize():], aad)
	if err != nil {
		return nil, nil, errors.New("Das Wiederherstellungs-Passwort stimmt nicht (oder die Datei ist beschädigt).")
	}
	return plain, bind, nil
}

// buildConfigArchive packs the configuration as tar.gz.
func (c *Core) buildConfigArchive() ([]byte, ConfigManifest, error) {
	host := Hostname()
	man := ConfigManifest{Format: 1, Version: c.Version, Host: host, Created: time.Now().Unix()}
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	add := func(name string, data []byte, mode int64, mod time.Time, owner ...int) error {
		man.Files++
		h := &tar.Header{Name: name, Mode: mode, Size: int64(len(data)), ModTime: mod, Typeflag: tar.TypeReg, Uid: -1, Gid: -1}
		if len(owner) == 2 {
			h.Uid, h.Gid = owner[0], owner[1]
		}
		if err := tw.WriteHeader(h); err != nil {
			return err
		}
		_, err := tw.Write(data)
		return err
	}
	// A consistent copy of the database.
	tmp := filepath.Join(c.DataDir, ".selfbackup-"+NewID(4)+".db")
	if err := c.St.Backup(tmp); err != nil {
		return nil, man, fmt.Errorf("Datenbank kopieren: %w", err)
	}
	db, err := os.ReadFile(tmp)
	os.Remove(tmp)
	if err != nil {
		return nil, man, err
	}
	if err := add("data/pk95proxbackup.db", db, 0o600, time.Now()); err != nil {
		return nil, man, err
	}
	for _, f := range dataFiles[1:] {
		if b, err := os.ReadFile(filepath.Join(c.DataDir, f)); err == nil {
			if err := add("data/"+f, b, 0o600, time.Now()); err != nil {
				return nil, man, err
			}
		}
	}
	for _, pattern := range systemFiles {
		matches, _ := filepath.Glob(filepath.Join(SystemRoot, pattern))
		for _, m := range matches {
			_ = filepath.WalkDir(m, func(p string, d fs.DirEntry, err error) error {
				if err != nil || d.IsDir() || !d.Type().IsRegular() {
					return nil
				}
				if strings.HasSuffix(p, ".lck") || strings.HasSuffix(p, ".lock") || strings.HasSuffix(p, ".tmp") || strings.Contains(filepath.Base(p), ".tmp-") {
					return nil
				}
				info, err := d.Info()
				if err != nil || info.Size() > 16<<20 {
					return nil
				}
				b, err := readRegular(p, 16<<20)
				if err != nil {
					return nil
				}
				rel, err := filepath.Rel(SystemRoot, p)
				if err != nil {
					return nil
				}
				rel = filepath.ToSlash(rel)
				if strings.HasPrefix(rel, "etc/proxmox-backup/") {
					man.PBS = true
				}
				uid, gid := fileOwner(info)
				return add("root/"+rel, b, int64(info.Mode().Perm()), info.ModTime(), uid, gid)
			})
		}
	}
	mb, _ := json.MarshalIndent(man, "", "  ")
	if err := add("manifest.json", mb, 0o600, time.Now()); err != nil {
		return nil, man, err
	}
	if err := tw.Close(); err != nil {
		return nil, man, err
	}
	if err := gz.Close(); err != nil {
		return nil, man, err
	}
	return buf.Bytes(), man, nil
}

// ExportConfig returns the encrypted configuration (for download).
func (c *Core) ExportConfig() ([]byte, ConfigManifest, error) {
	s := c.selfBackupSettings()
	if len(s.Key) != 32 {
		return nil, ConfigManifest{}, errors.New("Zuerst ein Wiederherstellungs-Passwort festlegen.")
	}
	plain, man, err := c.buildConfigArchive()
	if err != nil {
		return nil, man, err
	}
	sealed, err := sealConfig(s.Key, s.Salt, plain, configBinding{Kind: "file", Time: man.Created})
	return sealed, man, err
}

func (c *Core) scheduleSelfBackup(now time.Time) {
	s := c.selfBackupSettings()
	if !s.Enabled || len(s.Key) != 32 {
		return
	}
	// Daily; after a failure try again after an hour.
	if s.LastOK > 0 && now.Unix()-s.LastOK < 24*3600 || s.LastRun > s.LastOK && now.Unix()-s.LastRun < 3600 {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
		defer cancel()
		_ = c.RunSelfBackup(ctx)
	}()
}

// fixedStores lists the fixed (not removable, not in maintenance) datastores of a server.
func (c *Core) fixedStores(ctx context.Context, s PBSServer) ([]string, error) {
	cfgs, err := c.PBSClient(s).Datastores(ctx)
	if err != nil {
		return nil, err
	}
	var stores []string
	for _, d := range cfgs {
		if d.BackingDevice == "" && d.Maintenance == "" {
			stores = append(stores, d.Name)
		}
	}
	sort.Strings(stores)
	return stores, nil
}

// SelfBackupChoices lists the datastores the backup can go to; Auto marks the automatic
// choice: the fixed datastores of this appliance's PBS, or of all Backup Servers when there is none.
func (c *Core) SelfBackupChoices(ctx context.Context) []SelfBackupChoice {
	servers, _ := c.Servers()
	hasLocal := slices.ContainsFunc(servers, func(s PBSServer) bool { return s.Local })
	out := []SelfBackupChoice{}
	for _, s := range servers {
		stores, err := c.fixedStores(ctx, s)
		if err != nil {
			continue
		}
		for _, st := range stores {
			out = append(out, SelfBackupChoice{ID: s.ID + "/" + st, Server: s.Name, Store: st, Auto: s.Local || !hasLocal})
		}
	}
	return out
}

// SetSelfBackupDest stores the chosen datastores (none: automatic).
func (c *Core) SetSelfBackupDest(ctx context.Context, dest []string) error {
	known := map[string]bool{}
	for _, ch := range c.SelfBackupChoices(ctx) {
		known[ch.ID] = true
	}
	var clean []string
	for _, d := range dest {
		if !known[d] {
			return fmt.Errorf("Datastore „%s“ gibt es nicht (mehr).", d)
		}
		if !slices.Contains(clean, d) {
			clean = append(clean, d)
		}
	}
	s := c.selfBackupSettings()
	s.Dest = clean
	return c.St.SetSetting("selfbackup", s)
}

// selfBackupTargets are the datastores that receive the backup: the chosen ones, or else the
// automatic choice (see SelfBackupChoices). Missing names chosen datastores that are gone.
func (c *Core) selfBackupTargets(ctx context.Context, dest []string) (servers []PBSServer, stores [][]string, missing []string) {
	all, _ := c.Servers()
	if len(dest) > 0 {
		for _, s := range all {
			var want []string
			for _, d := range dest {
				if strings.HasPrefix(d, s.ID+"/") {
					want = append(want, strings.TrimPrefix(d, s.ID+"/"))
				}
			}
			if len(want) == 0 {
				continue
			}
			have, err := c.fixedStores(ctx, s)
			if err != nil {
				for _, w := range want {
					missing = append(missing, s.Name+": "+w+" (Server nicht erreichbar)")
				}
				continue
			}
			var ok []string
			for _, w := range want {
				if slices.Contains(have, w) {
					ok = append(ok, w)
				} else {
					missing = append(missing, s.Name+": "+w+" (Datastore nicht gefunden)")
				}
			}
			if len(ok) > 0 {
				servers, stores = append(servers, s), append(stores, ok)
			}
		}
		for _, d := range dest {
			id, _, _ := strings.Cut(d, "/")
			if !slices.ContainsFunc(all, func(s PBSServer) bool { return s.ID == id }) {
				missing = append(missing, d+" (Backup-Server nicht mehr eingetragen)")
			}
		}
		return servers, stores, missing
	}
	local := slices.ContainsFunc(all, func(s PBSServer) bool { return s.Local })
	for _, s := range all {
		if local && !s.Local {
			continue
		}
		if st, err := c.fixedStores(ctx, s); err == nil && len(st) > 0 {
			servers, stores = append(servers, s), append(stores, st)
		}
	}
	return servers, stores, nil
}

// RunSelfBackup writes the encrypted configuration into the datastores now.
func (c *Core) RunSelfBackup(ctx context.Context) error {
	c.selfBackup.mu.Lock()
	if c.selfBackup.busy {
		c.selfBackup.mu.Unlock()
		return errors.New("Die Sicherung läuft gerade.")
	}
	c.selfBackup.busy = true
	c.selfBackup.mu.Unlock()
	defer func() {
		c.selfBackup.mu.Lock()
		c.selfBackup.busy = false
		c.selfBackup.mu.Unlock()
	}()
	s := c.selfBackupSettings()
	wasOK := s.LastError == ""
	s.LastRun = time.Now().Unix()
	err := c.runSelfBackup(ctx, &s)
	cur := c.selfBackupSettings() // keeps a password changed meanwhile
	cur.LastRun, cur.LastSize, cur.Targets = s.LastRun, s.LastSize, s.Targets
	cur.LastError = errText(err)
	if err == nil {
		cur.LastOK = s.LastRun
	}
	_ = c.St.SetSetting("selfbackup", cur)
	if err != nil && wasOK {
		c.Event("warning", "Appliance", "Konfiguration der Appliance nicht gesichert", err.Error())
	} else if err == nil && !wasOK {
		c.Event("info", "Appliance", "Konfiguration der Appliance wieder gesichert", "Ziel: "+strings.Join(cur.Targets, ", "))
	}
	return err
}

func (c *Core) runSelfBackup(ctx context.Context, s *SelfBackupSettings) error {
	if len(s.Key) != 32 {
		return errors.New("Kein Wiederherstellungs-Passwort festgelegt.")
	}
	plain, _, err := c.buildConfigArchive()
	if err != nil {
		return err
	}
	servers, stores, missing := c.selfBackupTargets(ctx, s.Dest)
	if len(servers) == 0 {
		if len(missing) > 0 {
			return errors.New("Gewähltes Ziel nicht erreichbar: " + strings.Join(missing, "; "))
		}
		return errors.New("Kein Datastore gefunden, in den die Konfiguration geschrieben werden kann.")
	}
	upload := c.UploadSelfBackup
	if upload == nil {
		upload = uploadWithClient
	}
	s.Targets = []string{}
	var errs []string
	for _, m := range missing {
		errs = append(errs, "nicht erreichbar: "+m)
	}
	for i, srv := range servers {
		pbs := c.PBSClient(srv)
		for _, st := range stores[i] {
			if err := c.storeSelfBackup(ctx, pbs, srv, st, s, plain, upload); err != nil {
				errs = append(errs, st+": "+err.Error())
				continue
			}
			s.Targets = append(s.Targets, srv.Name+": "+st)
			c.pruneSelfBackups(ctx, pbs, srv, st)
		}
	}
	if len(s.Targets) == 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	if len(errs) > 0 && len(s.Dest) > 0 {
		// A chosen target was missed: say so, although the others have the backup.
		return errors.New("Nicht überall gesichert – " + strings.Join(errs, "; "))
	}
	if len(errs) > 0 {
		log.Printf("selfbackup: %s", strings.Join(errs, "; "))
	}
	return nil
}

// storeSelfBackup seals the archive for one datastore (bound to the snapshot it becomes) and
// uploads it into the namespace of the configuration backup, which it creates when missing.
func (c *Core) storeSelfBackup(ctx context.Context, pbs *prox.PBS, srv PBSServer, st string, s *SelfBackupSettings, plain []byte,
	upload func(context.Context, PBSServer, string, string, int64, []byte) error) error {
	if err := pbs.EnsureNamespace(ctx, st, SelfBackupNS); err != nil {
		return fmt.Errorf("Namespace %s anlegen: %w", SelfBackupNS, err)
	}
	// The Backup Server takes only a time after the last backup of the group.
	t := time.Now().Unix()
	if snaps, err := pbs.Snapshots(ctx, st, SelfBackupNS); err == nil {
		for _, sn := range snaps {
			if sn.Type == selfBackupType && sn.ID == selfBackupID && sn.Time >= t {
				t = sn.Time + 1
			}
		}
	}
	sealed, err := sealConfig(s.Key, s.Salt, plain, configBinding{Kind: "datastore", NS: SelfBackupNS, Group: selfBackupType + "/" + selfBackupID, Time: t})
	if err != nil {
		return err
	}
	s.LastSize = int64(len(sealed))
	return upload(ctx, srv, st, SelfBackupNS, t, sealed)
}

// pruneSelfBackups keeps the newest backups of the configuration and removes those that
// versions up to 1.81 wrote into the root namespace (readable there by the storage tokens of
// root-namespace storages). Only snapshots the appliance's own login wrote are touched in the
// root namespace: a Proxmox VE node named pk95proxbackup may have its host backups there.
func (c *Core) pruneSelfBackups(ctx context.Context, pbs *prox.PBS, srv PBSServer, st string) {
	if snaps, err := pbs.Snapshots(ctx, st, SelfBackupNS); err == nil {
		var mine []prox.Snapshot
		for _, sn := range snaps {
			if sn.Type == selfBackupType && sn.ID == selfBackupID && !foreignConfigOwner(sn.Owner) {
				mine = append(mine, sn)
			}
		}
		sort.Slice(mine, func(i, j int) bool { return mine[i].Time > mine[j].Time })
		for i := selfBackupKeep; i < len(mine); i++ {
			if !mine[i].Protected && pbs.DeleteSnapshot(ctx, st, SelfBackupNS, selfBackupType, selfBackupID, mine[i].Time) == nil {
				c.ForgetSnapshot(srv.ID, st, SelfBackupNS, selfBackupType, selfBackupID) // no deletion alarm
			}
		}
	}
	old, err := pbs.Snapshots(ctx, st, "")
	if err != nil {
		return
	}
	for _, sn := range old {
		if sn.Type == selfBackupType && sn.ID == selfBackupID && sn.Owner != "" && sn.Owner == srv.AuthID && !sn.Protected {
			if err := pbs.DeleteSnapshot(ctx, st, "", selfBackupType, selfBackupID, sn.Time); err != nil {
				log.Printf("selfbackup: old copy in %s: %v", st, err)
				continue
			}
			c.ForgetSnapshot(srv.ID, st, "", selfBackupType, selfBackupID)
		}
	}
}

// uploadWithClient stores the backup with proxmox-backup-client as host/pk95proxbackup.
func uploadWithClient(ctx context.Context, srv PBSServer, st, ns string, t int64, data []byte) error {
	bin, err := exec.LookPath("proxmox-backup-client")
	if err != nil {
		return errors.New("proxmox-backup-client ist nicht installiert (apt install proxmox-backup-client)")
	}
	dir, err := os.MkdirTemp("", "pk95cfg")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, "pk95proxbackup.conf")
	if err := os.WriteFile(file, data, 0o600); err != nil {
		return err
	}
	host := srv.Host
	if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	port := srv.Port
	if port == 0 {
		port = 8007
	}
	repo := srv.AuthID + "@" + host + ":" + strconv.Itoa(port) + ":" + st
	ctx, cancel := context.WithTimeout(ctx, 10*time.Minute)
	defer cancel()
	args := []string{"backup", "pk95proxbackup.conf:" + file, "--repository", repo,
		"--backup-type", selfBackupType, "--backup-id", selfBackupID, "--backup-time", strconv.FormatInt(t, 10)}
	if ns != "" {
		args = append(args, "--ns", ns)
	}
	cmd, err := outbound.Command(ctx, bin, args...)
	if err != nil {
		return err
	}
	cmd.Env = append(os.Environ(), "PBS_PASSWORD="+srv.Secret, "PBS_FINGERPRINT="+srv.Fingerprint, "LC_ALL=C")
	out, err := cmd.CombinedOutput()
	if err != nil {
		msg := strings.TrimSpace(string(out))
		if i := strings.LastIndex(msg, "\n"); i >= 0 {
			msg = msg[i+1:]
		}
		if msg == "" {
			msg = err.Error()
		}
		return errors.New(strings.ReplaceAll(msg, srv.Secret, "…"))
	}
	return nil
}

// FoundConfig is a configuration backup found in a datastore.
type FoundConfig struct {
	ServerID   string `json:"server_id"`
	ServerName string `json:"server_name"`
	Store      string `json:"store"`
	NS         string `json:"ns,omitempty"`
	Time       int64  `json:"time"`
	Size       int64  `json:"size"`
}

// configNamespaces are where configuration backups lie: their own namespace, and the root
// namespace for those of versions up to 1.81.
var configNamespaces = []string{SelfBackupNS, ""}

// FindConfigBackups lists the configuration backups in all reachable datastores.
func (c *Core) FindConfigBackups(ctx context.Context) []FoundConfig {
	out := []FoundConfig{}
	servers, _ := c.Servers()
	for _, s := range servers {
		pbs := c.PBSClient(s)
		us, err := pbs.Usage(ctx)
		if err != nil {
			continue
		}
		for _, u := range us {
			if u.MountStatus == "notmounted" {
				continue
			}
			for _, ns := range configNamespaces {
				snaps, err := pbs.Snapshots(ctx, u.Store, ns)
				if err != nil {
					continue
				}
				for _, sn := range snaps {
					if sn.Type == selfBackupType && sn.ID == selfBackupID && !foreignConfigOwner(sn.Owner) {
						out = append(out, FoundConfig{ServerID: s.ID, ServerName: s.Name, Store: u.Store, NS: ns, Time: sn.Time, Size: sn.Size})
					}
				}
			}
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Time > out[j].Time })
	return out
}

// LoadConfigBackup downloads a configuration backup from a datastore (from its own namespace,
// or from the root namespace where versions up to 1.81 put it).
func (c *Core) LoadConfigBackup(ctx context.Context, serverID, st string, t int64) ([]byte, error) {
	pbs, _, err := c.PBS(serverID)
	if err != nil {
		return nil, err
	}
	var lastErr error
	listed := false
	for _, ns := range configNamespaces {
		snaps, err := pbs.Snapshots(ctx, st, ns)
		if err != nil {
			lastErr = err // a datastore without the namespace yet
			continue
		}
		listed = true
		i := slices.IndexFunc(snaps, func(sn prox.Snapshot) bool {
			return sn.Type == selfBackupType && sn.ID == selfBackupID && sn.Time == t
		})
		if i < 0 {
			continue
		}
		if foreignConfigOwner(snaps[i].Owner) {
			return nil, fmt.Errorf("diese Konfigurationssicherung hat nicht die Appliance geschrieben (Besitzer %s)", snaps[i].Owner)
		}
		data, err := pbs.SnapshotFileMax(ctx, st, ns, selfBackupType, selfBackupID, t, selfBackupFile, selfBackupMax)
		if err != nil {
			return nil, err
		}
		if err := checkStoredConfig(data, ns, t); err != nil {
			return nil, err
		}
		rememberConfigOrigin(data, configOrigin{NS: ns, Time: t})
		return data, nil
	}
	if !listed && lastErr != nil {
		return nil, lastErr
	}
	return nil, errors.New("diese Konfigurationssicherung gibt es nicht mehr")
}

// checkStoredConfig checks that a backup found in a snapshot was made for that snapshot. The
// header read here is authenticated when the archive is opened. Archives in the namespace of
// the configuration backup always carry it; older ones in the root namespace do not.
func checkStoredConfig(data []byte, ns string, t int64) error {
	_, bind, _, _, err := splitConfig(data)
	if err != nil {
		if ns == "" {
			return nil // reported when it is opened
		}
		return err
	}
	if bind == nil {
		if ns == "" {
			return nil
		}
		return errors.New("diese Konfigurationssicherung hat das alte Format an der neuen Stelle – die Appliance hat sie dort nicht abgelegt")
	}
	if bind.Kind != "datastore" || bind.NS != ns || bind.Group != selfBackupType+"/"+selfBackupID || bind.Time != t {
		return fmt.Errorf("diese Konfigurationssicherung gehört nicht zu diesem Stand (sie wurde für %s gemacht)", bindingText(*bind))
	}
	return nil
}

func bindingText(b configBinding) string {
	if b.Kind != "datastore" {
		return "eine Datei vom " + fmtTime(b.Time)
	}
	where := b.Group
	if b.NS != "" {
		where = b.NS + " / " + where
	}
	return where + " vom " + fmtTime(b.Time)
}

// configOrigin is the snapshot LoadConfigBackup read an archive from.
type configOrigin struct {
	NS   string
	Time int64
	at   time.Time
}

// loadedConfigs remembers where archives were loaded from (by their content), so that
// RestoreConfig can compare an archive with the snapshot it came from.
var loadedConfigs = struct {
	sync.Mutex
	m map[[32]byte]configOrigin
}{m: map[[32]byte]configOrigin{}}

func rememberConfigOrigin(data []byte, o configOrigin) {
	o.at = time.Now()
	loadedConfigs.Lock()
	defer loadedConfigs.Unlock()
	for k, v := range loadedConfigs.m {
		if time.Since(v.at) > time.Hour {
			delete(loadedConfigs.m, k)
		}
	}
	loadedConfigs.m[sha256.Sum256(data)] = o
}

func loadedConfigOrigin(data []byte) (configOrigin, bool) {
	loadedConfigs.Lock()
	defer loadedConfigs.Unlock()
	o, ok := loadedConfigs.m[sha256.Sum256(data)]
	return o, ok && time.Since(o.at) <= time.Hour
}

// checkConfigOrigin refuses an archive whose content does not belong to where it was found:
// one bound to another snapshot, or one whose content is much older or newer than the snapshot
// (an older archive put there with a new time would roll the appliance back).
func checkConfigOrigin(data []byte, bind *configBinding, man ConfigManifest) error {
	origin, fromStore := loadedConfigOrigin(data)
	if fromStore && bind != nil && (bind.Kind != "datastore" || bind.NS != origin.NS || bind.Time != origin.Time) {
		return fmt.Errorf("Diese Konfigurationssicherung gehört nicht zu dem Stand, aus dem sie geladen wurde (sie wurde für %s gemacht). Sie wurde nicht eingespielt.", bindingText(*bind))
	}
	at := int64(0)
	switch {
	case fromStore:
		at = origin.Time
	case bind != nil && bind.Kind == "datastore":
		at = bind.Time
	}
	if at != 0 && (at < man.Created-configSkewBefore || at > man.Created+configSkewAfter) {
		return fmt.Errorf("Diese Konfigurationssicherung passt nicht zu ihrem Zeitpunkt: abgelegt am %s, ihr Inhalt stammt aber vom %s. Sie wurde nicht eingespielt – bitte einen anderen Stand wählen.",
			fmtTime(at), fmtTime(man.Created))
	}
	return nil
}

// A backup is stored right after its content is packed: a few minutes, never hours, apart.
const (
	configSkewBefore = 15 * 60
	configSkewAfter  = 6 * 3600
)

// foreignConfigOwner reports whether a "host/pk95proxbackup" snapshot was written by a login
// the appliance hands to Proxmox VE: those tokens may write backups into the datastore, so
// they could plant a snapshot of that name (with any time) to be restored instead.
func foreignConfigOwner(owner string) bool {
	return owner == ApplianceStorageUser || strings.HasPrefix(owner, ApplianceStorageUser+"!")
}

func stagingDir(dataDir string) string      { return filepath.Join(dataDir, "restore-staging") }
func restoreDonePath(dataDir string) string { return filepath.Join(dataDir, "restore-done.json") }

// RestoreConfig checks and unpacks a configuration backup, writes the system files back
// and restarts the program, which then swaps in the restored database (ApplyStagedRestore).
func (c *Core) RestoreConfig(ctx context.Context, data []byte, password string) (ConfigManifest, error) {
	plain, bind, err := openConfig(data, password)
	if err != nil {
		return ConfigManifest{}, err
	}
	man, files, err := readConfigArchive(plain)
	if err != nil {
		return man, err
	}
	// before anything is written: the archive must belong to where it was found
	if err := checkConfigOrigin(data, bind, man); err != nil {
		return man, err
	}
	stage := stagingDir(c.DataDir)
	_ = os.RemoveAll(stage)
	if err := os.MkdirAll(filepath.Join(stage, "data"), 0o700); err != nil {
		return man, err
	}
	for name, f := range files {
		if strings.HasPrefix(name, "data/") {
			if err := os.WriteFile(filepath.Join(stage, name), f.data, 0o600); err != nil {
				return man, err
			}
		}
	}
	// The database must open (this also migrates it to the running version).
	st, err := store.Open(filepath.Join(stage, "data", "pk95proxbackup.db"))
	if err != nil {
		_ = os.RemoveAll(stage)
		return man, fmt.Errorf("Die Datenbank der Sicherung lässt sich nicht öffnen: %w", err)
	}
	// Sessions of the backup are not restored: everyone signs in again after the restore.
	if err := st.ClearSessions(); err != nil {
		st.Close()
		_ = os.RemoveAll(stage)
		return man, fmt.Errorf("Sitzungen der Sicherung entfernen: %w", err)
	}
	st.Close()
	for _, suf := range []string{"-wal", "-shm"} {
		os.Remove(filepath.Join(stage, "data", "pk95proxbackup.db"+suf))
	}
	if err := c.applySystemFiles(ctx, files); err != nil {
		_ = os.RemoveAll(stage)
		return man, err
	}
	mb, _ := json.Marshal(man)
	if err := os.WriteFile(filepath.Join(stage, "READY"), mb, 0o600); err != nil {
		return man, err
	}
	log.Printf("Konfiguration von %s (Stand %s) wird eingespielt", man.Host, fmtTime(man.Created))
	if c.Restart != nil {
		time.AfterFunc(time.Second, c.Restart)
	}
	return man, nil
}

type archFile struct {
	data     []byte
	mode     int64
	uid, gid int
}

// fileOwner returns the numeric owner of a file (-1 when unknown). PBS reads its
// configuration as user backup, so the owner must survive a restore.
func fileOwner(info fs.FileInfo) (int, int) {
	if st, ok := info.Sys().(*syscall.Stat_t); ok {
		return int(st.Uid), int(st.Gid)
	}
	return -1, -1
}

// readConfigArchive unpacks the tar.gz and accepts only the files a backup contains.
func readConfigArchive(plain []byte) (ConfigManifest, map[string]archFile, error) {
	var man ConfigManifest
	gz, err := gzip.NewReader(bytes.NewReader(plain))
	if err != nil {
		return man, nil, errors.New("Sicherung beschädigt (gzip)")
	}
	tr := tar.NewReader(gz)
	files := map[string]archFile{}
	allowedData := map[string]bool{}
	for _, f := range dataFiles {
		allowedData["data/"+f] = true
	}
	total := int64(0)
	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return man, nil, errors.New("Sicherung beschädigt (tar)")
		}
		if h.Typeflag != tar.TypeReg {
			continue
		}
		name := path.Clean(h.Name)
		ok := name == "manifest.json" || allowedData[name]
		if strings.HasPrefix(name, "root/") && !strings.Contains(name, "..") {
			rel := strings.TrimPrefix(name, "root/")
			for _, pattern := range systemFiles {
				if m, _ := path.Match(pattern, rel); m || strings.HasPrefix(rel, pattern+"/") {
					ok = true
				}
			}
		}
		if !ok {
			return man, nil, fmt.Errorf("unerwartete Datei %q in der Sicherung", h.Name)
		}
		total += h.Size
		if total > 1<<30 {
			return man, nil, errors.New("Sicherung zu groß")
		}
		b, err := io.ReadAll(io.LimitReader(tr, h.Size))
		if err != nil {
			return man, nil, err
		}
		files[name] = archFile{data: b, mode: h.Mode, uid: h.Uid, gid: h.Gid}
	}
	m, ok := files["manifest.json"]
	if !ok || json.Unmarshal(m.data, &man) != nil || man.Format != 1 {
		return man, nil, errors.New("Sicherung ohne gültiges Inhaltsverzeichnis")
	}
	if _, ok := files["data/pk95proxbackup.db"]; !ok {
		return man, nil, errors.New("Die Sicherung enthält keine Datenbank.")
	}
	return man, files, nil
}

// applySystemFiles writes the configuration of the local PBS and the mount units back and
// restarts the services that read them.
func (c *Core) applySystemFiles(ctx context.Context, files map[string]archFile) error {
	r := c.LocalRunner
	pbs, units := false, []string{}
	names := make([]string, 0, len(files))
	for n := range files {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		if !strings.HasPrefix(n, "root/") {
			continue
		}
		rel := strings.TrimPrefix(n, "root/")
		if strings.HasPrefix(rel, "etc/proxmox-backup/") {
			if SystemRoot == "/" && !c.HasPBS() {
				continue // no PBS here: its configuration has no use
			}
			pbs = true
		}
		mode := os.FileMode(files[n].mode) & 0o777
		if mode == 0 {
			mode = 0o600
		}
		dst := filepath.Join(SystemRoot, rel)
		if err := r.WriteFile(ctx, dst, files[n].data, mode); err != nil {
			return fmt.Errorf("%s zurückschreiben: %w", rel, err)
		}
		if f := files[n]; f.uid >= 0 && f.gid >= 0 {
			// -h: never the target of a link put in place of the file meanwhile
			if _, err := r.Run(ctx, "chown", "-h", strconv.Itoa(f.uid)+":"+strconv.Itoa(f.gid), "--", dst); err != nil {
				log.Printf("restore: chown %s: %v", rel, err)
			}
		}
		if strings.HasSuffix(rel, ".mount") {
			units = append(units, path.Base(rel))
		}
	}
	if len(units) > 0 {
		_, _ = r.Run(ctx, "systemctl", "daemon-reload")
		for _, u := range units {
			// A datastore disk that is not attached yet only fails to mount; that is fine.
			_, _ = r.Run(ctx, "systemctl", "enable", u)
			_, _ = r.Run(ctx, "systemctl", "start", u)
		}
	}
	if pbs {
		if _, err := r.Run(ctx, "systemctl", "restart", "proxmox-backup", "proxmox-backup-proxy"); err != nil {
			log.Printf("restore: restart pbs: %v", err)
		}
	}
	return nil
}

// restoreRename moves a file during ApplyStagedRestore (a test interrupts it there).
var restoreRename = os.Rename

// ApplyStagedRestore runs before the database is opened: a restore prepared by RestoreConfig
// replaces the database, the SSH key and the certificate. The previous database stays as
// before-restore.db.
//
// An interruption (crash, power loss) at any point never leaves the appliance with an empty
// or half database: the current files are first set aside in the staging folder (marked
// done by MOVED), then the restored ones are moved in. A start after an interruption picks
// up where it stopped; when the restored files cannot be put in place, the set-aside files
// come back and the restore is dropped.
func ApplyStagedRestore(dataDir string) error {
	stage := stagingDir(dataDir)
	man, err := os.ReadFile(filepath.Join(stage, "READY"))
	if err != nil {
		return nil
	}
	const db = "pk95proxbackup.db"
	prev := filepath.Join(stage, "previous")
	moved := filepath.Join(stage, "MOVED")
	current := append(slices.Clone(dataFiles), db+"-wal", db+"-shm")
	exists := func(p string) bool { _, err := os.Lstat(p); return err == nil }

	// 1. Set the current files aside, once.
	if !exists(moved) {
		if err := os.MkdirAll(prev, 0o700); err != nil {
			return err
		}
		for _, f := range current {
			if exists(filepath.Join(dataDir, f)) {
				if err := restoreRename(filepath.Join(dataDir, f), filepath.Join(prev, f)); err != nil {
					return rollbackRestore(dataDir, stage, current, err)
				}
			}
		}
		syncDir(prev)
		syncDir(dataDir)
		if err := writeSynced(moved, nil); err != nil {
			return rollbackRestore(dataDir, stage, current, err)
		}
		syncDir(stage)
	}
	// 2. Move the restored files in (those still in the staging folder).
	for _, f := range dataFiles {
		src := filepath.Join(stage, "data", f)
		if !exists(src) {
			continue
		}
		if err := restoreRename(src, filepath.Join(dataDir, f)); err != nil {
			return rollbackRestore(dataDir, stage, current, err)
		}
	}
	syncDir(dataDir)
	if !exists(filepath.Join(dataDir, db)) {
		return rollbackRestore(dataDir, stage, current, errors.New("die wiederhergestellte Datenbank fehlt"))
	}
	// 3. The previous database becomes before-restore.db (an older one goes).
	old := filepath.Join(dataDir, "before-restore.db")
	if exists(filepath.Join(prev, db)) {
		for _, suf := range []string{"", "-wal", "-shm"} {
			os.Remove(old + suf)
		}
	}
	// The main file first: once it is moved, the older files are gone and are not removed
	// again by a repeat (which would take the -wal just moved).
	for _, suf := range []string{"", "-wal", "-shm"} {
		if src := filepath.Join(prev, db+suf); exists(src) {
			os.Remove(old + suf)
			if err := restoreRename(src, old+suf); err != nil {
				return err // the restore is in place; the next start tries again
			}
		}
	}
	syncDir(dataDir)
	_ = os.WriteFile(restoreDonePath(dataDir), man, 0o600)
	// Accounts exist again: the one-time setup code is no longer needed.
	os.Remove(filepath.Join(dataDir, "setup-code"))
	// READY first: a stage without it is never applied again.
	os.Remove(filepath.Join(stage, "READY"))
	syncDir(stage)
	return os.RemoveAll(stage)
}

// rollbackRestore puts the set-aside files back and drops the staged restore: the appliance
// starts as it was before.
func rollbackRestore(dataDir, stage string, files []string, cause error) error {
	prev := filepath.Join(stage, "previous")
	if _, err := os.Stat(filepath.Join(stage, "MOVED")); err == nil || dirHas(prev) {
		for _, f := range files {
			src, dst := filepath.Join(prev, f), filepath.Join(dataDir, f)
			if _, err := os.Lstat(src); err == nil {
				if err := os.Rename(src, dst); err != nil {
					return fmt.Errorf("Wiederherstellung abgebrochen (%v), alter Stand nicht zurückgelegt: %w", cause, err)
				}
			} else if _, err := os.Stat(filepath.Join(stage, "MOVED")); err == nil {
				os.Remove(dst) // there was none before the restore
			}
		}
		syncDir(dataDir)
	}
	os.Remove(filepath.Join(stage, "READY"))
	syncDir(stage)
	_ = os.RemoveAll(stage)
	return fmt.Errorf("Wiederherstellung abgebrochen, der vorherige Stand bleibt: %w", cause)
}

func dirHas(dir string) bool {
	es, err := os.ReadDir(dir)
	return err == nil && len(es) > 0
}

// writeSynced writes a file and flushes it to the disk.
func writeSynced(p string, data []byte) error {
	f, err := os.OpenFile(p, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

// syncDir flushes the entries of a directory (renames in it) to the disk.
func syncDir(dir string) {
	if f, err := os.Open(dir); err == nil {
		_ = f.Sync()
		f.Close()
	}
}

// readRegular reads a regular file without following a symlink in its place (the type
// checked while listing the directory may have changed since).
func readRegular(p string, limit int64) ([]byte, error) {
	f, err := os.OpenFile(p, os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	fi, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !fi.Mode().IsRegular() || fi.Size() > limit {
		return nil, fmt.Errorf("%s: keine normale Datei", p)
	}
	return io.ReadAll(io.LimitReader(f, limit))
}
