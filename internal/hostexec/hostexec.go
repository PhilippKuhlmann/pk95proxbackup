// Package hostexec runs commands and writes files on the machine of a Backup Server:
// locally (PBS inside this appliance) or over SSH (an existing PBS elsewhere).
package hostexec

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/pem"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/ssh"

	"pk95proxbackup/internal/outbound"
)

// Runner executes commands on a host.
type Runner interface {
	// Run executes name with args and returns combined output.
	Run(ctx context.Context, name string, args ...string) (string, error)
	// WriteFile writes a file with the given mode (creating parent directories).
	WriteFile(ctx context.Context, path string, data []byte, mode os.FileMode) error
	// RemoveFile deletes a file (missing is fine).
	RemoveFile(ctx context.Context, path string) error
	// Describe names the host for messages.
	Describe() string
}

// InputRunner runs a command with data on its standard input: the way to hand a secret to a
// command without putting it into the command line (visible in the process list) or a file.
type InputRunner interface {
	RunInput(ctx context.Context, stdin []byte, name string, args ...string) (string, error)
}

// Local runs on this machine.
type Local struct {
	Timeout time.Duration // per command; 0 = two minutes
}

// Run implements Runner.
func (l Local) Run(ctx context.Context, name string, args ...string) (string, error) {
	return l.RunInput(ctx, nil, name, args...)
}

// RunInput implements InputRunner.
func (l Local) RunInput(ctx context.Context, stdin []byte, name string, args ...string) (string, error) {
	limit := l.Timeout
	if limit <= 0 {
		limit = 2 * time.Minute
	}
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	cmd, err := outbound.Command(ctx, name, args...)
	if err != nil {
		return "", err
	}
	cmd.Env = append(os.Environ(), "LC_ALL=C")
	if stdin != nil {
		cmd.Stdin = bytes.NewReader(stdin)
	}
	out, err := cmd.CombinedOutput()
	if err != nil {
		return string(out), fmt.Errorf("%s: %s", name, outputTail(out, err))
	}
	return string(out), nil
}

// WriteFile implements Runner. The file is written to a new temporary file next to it and
// renamed into place: nothing on the way follows a link someone else planted (a fixed
// "<path>.tmp" could be a symlink to any file when the directory belongs to another user,
// e.g. /etc/proxmox-backup to the PBS user "backup").
func (Local) WriteFile(_ context.Context, path string, data []byte, mode os.FileMode) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if fi, err := os.Lstat(dir); err != nil {
		return err
	} else if fi.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("%s ist ein symbolischer Link, nicht geschrieben", dir)
	}
	f, err := os.CreateTemp(dir, "."+filepath.Base(path)+".tmp-*") // O_EXCL: never an existing file or link
	if err != nil {
		return err
	}
	tmp := f.Name()
	ok := false
	defer func() {
		if !ok {
			_ = os.Remove(tmp)
		}
	}()
	if err := f.Chmod(mode); err != nil {
		f.Close()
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
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		return err
	}
	ok = true
	return nil
}

// RemoveFile implements Runner.
func (Local) RemoveFile(_ context.Context, path string) error {
	err := os.Remove(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

// Describe implements Runner.
func (Local) Describe() string { return "diese Appliance" }

// outputTail returns the last 600 bytes of a command's output (where the error usually
// is), cut at a character boundary, or err's text when there was no output.
func outputTail(out []byte, err error) string {
	s := strings.TrimSpace(string(out))
	if s == "" {
		return err.Error()
	}
	if len(s) > 600 {
		i := len(s) - 600
		for i < len(s) && !utf8.RuneStart(s[i]) {
			i++
		}
		s = s[i:]
	}
	return s
}

// ---- SSH ----

// SSH runs commands on a remote host as the given user (normally root).
type SSH struct {
	Host    string
	Port    int
	User    string
	Signer  ssh.Signer
	HostKey string // known host key (authorized_keys format); empty = learn on first use
	OnLearn func(key string)
	Timeout time.Duration // per command; 0 = two minutes
	mu      sync.Mutex
	learned string
}

// Describe implements Runner.
func (s *SSH) Describe() string { return s.User + "@" + s.Host }

func (s *SSH) dial(ctx context.Context) (*ssh.Client, error) {
	port := s.Port
	if port == 0 {
		port = 22
	}
	cfg := &ssh.ClientConfig{
		User:    s.User,
		Auth:    []ssh.AuthMethod{ssh.PublicKeys(s.Signer)},
		Timeout: 10 * time.Second,
		HostKeyCallback: func(_ string, _ net.Addr, key ssh.PublicKey) error {
			got := strings.TrimSpace(string(ssh.MarshalAuthorizedKey(key)))
			s.mu.Lock()
			defer s.mu.Unlock()
			want := s.HostKey
			if want == "" {
				want = s.learned
			}
			if want == "" {
				s.learned = got
				if s.OnLearn != nil {
					s.OnLearn(got)
				}
				return nil
			}
			if got != want {
				return errors.New("SSH-Hostschlüssel hat sich geändert, Verbindung abgelehnt")
			}
			return nil
		},
	}
	conn, err := outbound.Dial(ctx, 10*time.Second, net.JoinHostPort(s.Host, strconv.Itoa(port)))
	if err != nil {
		return nil, fmt.Errorf("SSH zu %s nicht erreichbar: %w", s.Host, err)
	}
	// ClientConfig.Timeout only covers net.Dial, not the handshake on a connection we
	// opened ourselves: a server that accepts TCP and then stays silent would block here
	// forever. A deadline bounds the handshake and a cancelled ctx closes the connection.
	_ = conn.SetDeadline(time.Now().Add(handshakeTimeout))
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	c, chans, reqs, err := ssh.NewClientConn(conn, conn.RemoteAddr().String(), cfg)
	if !stop() {
		if err == nil {
			c.Close()
		}
		conn.Close()
		return nil, ctx.Err()
	}
	if err != nil {
		conn.Close()
		return nil, fmt.Errorf("SSH-Anmeldung an %s: %w", s.Host, err)
	}
	_ = conn.SetDeadline(time.Time{})
	return ssh.NewClient(c, chans, reqs), nil
}

// handshakeTimeout bounds the SSH handshake (key exchange and login).
var handshakeTimeout = 20 * time.Second

// lockedBuffer collects session output; the session's copy goroutines write to it while
// exec may already read it after a cancel or timeout.
type lockedBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *lockedBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *lockedBuffer) Bytes() []byte {
	b.mu.Lock()
	defer b.mu.Unlock()
	return bytes.Clone(b.buf.Bytes())
}

func (b *lockedBuffer) String() string { return string(b.Bytes()) }

// ShellQuote quotes one argument for a POSIX shell.
func ShellQuote(s string) string {
	if s != "" && strings.IndexFunc(s, func(r rune) bool {
		return !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || strings.ContainsRune("-_./:=@,+", r))
	}) < 0 {
		return s
	}
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

func (s *SSH) exec(ctx context.Context, command string, stdin []byte) (string, error) {
	c, err := s.dial(ctx)
	if err != nil {
		return "", err
	}
	defer c.Close()
	sess, err := c.NewSession()
	if err != nil {
		return "", err
	}
	defer sess.Close()
	out := &lockedBuffer{}
	sess.Stdout = out
	sess.Stderr = out
	if stdin != nil {
		sess.Stdin = bytes.NewReader(stdin)
	}
	done := make(chan error, 1)
	go func() { done <- sess.Run("LC_ALL=C " + command) }()
	limit := s.Timeout
	if limit <= 0 {
		limit = 2 * time.Minute
	}
	select {
	case err = <-done:
	case <-ctx.Done():
		_ = sess.Signal(ssh.SIGKILL)
		return out.String(), ctx.Err()
	case <-time.After(limit):
		_ = sess.Signal(ssh.SIGKILL)
		return out.String(), errors.New("Zeitüberschreitung")
	}
	if err != nil {
		return out.String(), fmt.Errorf("%s", outputTail(out.Bytes(), err))
	}
	return out.String(), nil
}

// Run implements Runner.
func (s *SSH) Run(ctx context.Context, name string, args ...string) (string, error) {
	return s.RunInput(ctx, nil, name, args...)
}

// RunInput implements InputRunner: stdin goes through the encrypted session only.
func (s *SSH) RunInput(ctx context.Context, stdin []byte, name string, args ...string) (string, error) {
	parts := []string{ShellQuote(name)}
	for _, a := range args {
		parts = append(parts, ShellQuote(a))
	}
	return s.exec(ctx, strings.Join(parts, " "), stdin)
}

// WriteFile implements Runner.
func (s *SSH) WriteFile(ctx context.Context, path string, data []byte, mode os.FileMode) error {
	q := ShellQuote(path)
	tmp := ShellQuote(path + ".tmp")
	cmd := fmt.Sprintf("mkdir -p %s && umask 077 && cat > %s && chmod %o %s && mv %s %s",
		ShellQuote(filepath.Dir(path)), tmp, mode, tmp, tmp, q)
	_, err := s.exec(ctx, cmd, data)
	return err
}

// RemoveFile implements Runner.
func (s *SSH) RemoveFile(ctx context.Context, path string) error {
	_, err := s.exec(ctx, "rm -f "+ShellQuote(path), nil)
	return err
}

// LoadOrCreateKey returns the appliance's SSH key (ed25519) stored at path.
func LoadOrCreateKey(path string) (ssh.Signer, error) {
	if b, err := os.ReadFile(path); err == nil {
		return ssh.ParsePrivateKey(b)
	}
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	block, err := ssh.MarshalPrivateKey(priv, "pk95proxbackup")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(path, pem.EncodeToMemory(block), 0o600); err != nil {
		return nil, err
	}
	return ssh.NewSignerFromKey(priv)
}

// PublicKey renders the public key in authorized_keys form.
func PublicKey(s ssh.Signer) string {
	return strings.TrimSpace(string(ssh.MarshalAuthorizedKey(s.PublicKey()))) + " pk95proxbackup"
}
