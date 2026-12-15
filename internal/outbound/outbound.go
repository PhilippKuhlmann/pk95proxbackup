// Package outbound is the one way out of the program: every TCP connection and every process
// starts here. The public demo closes it (Close); then only the addresses of the simulated
// servers answer (Route), nothing is resolved, dialled or executed outside the program.
package outbound

import (
	"context"
	"crypto/tls"
	"errors"
	"net"
	"net/http"
	"os/exec"
	"sync"
	"time"
)

// ErrClosed is returned for everything that would leave the program in the demo.
var ErrClosed = errors.New("in der Demo gibt es keine Verbindungen nach außen")

var (
	mu      sync.Mutex
	closed  bool
	routes  map[string]string // address → where the simulated server listens
	refused []string
)

// Close shuts the way out. The returned function opens it again (tests).
func Close() (open func()) {
	mu.Lock()
	defer mu.Unlock()
	closed, routes, refused = true, map[string]string{}, nil
	return func() {
		mu.Lock()
		defer mu.Unlock()
		closed, routes, refused = false, nil, nil
	}
}

// Closed reports whether the way out is shut.
func Closed() bool {
	mu.Lock()
	defer mu.Unlock()
	return closed
}

// Route lets connections to addr (host:port) reach the simulated server at target. It only
// counts while the way out is shut.
func Route(addr, target string) {
	mu.Lock()
	defer mu.Unlock()
	if closed {
		routes[addr] = target
	}
}

// Refused lists what was refused since Close (tests).
func Refused() []string {
	mu.Lock()
	defer mu.Unlock()
	return append([]string{}, refused...)
}

// maxRefused bounds the list: the demo runs for hours.
const maxRefused = 100

func resolve(what, addr string) (string, error) {
	mu.Lock()
	defer mu.Unlock()
	if !closed {
		return addr, nil
	}
	if t, ok := routes[addr]; ok && what == "tcp" {
		return t, nil
	}
	if len(refused) < maxRefused {
		refused = append(refused, what+" "+addr)
	}
	return "", ErrClosed
}

// Dial connects to addr; a shut way out refuses before the name is resolved.
func Dial(ctx context.Context, timeout time.Duration, addr string) (net.Conn, error) {
	target, err := resolve("tcp", addr)
	if err != nil {
		return nil, err
	}
	return (&net.Dialer{Timeout: timeout}).DialContext(ctx, "tcp", target)
}

// DialTLS connects to addr and completes the handshake within timeout.
func DialTLS(ctx context.Context, timeout time.Duration, addr string, cfg *tls.Config) (*tls.Conn, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	raw, err := Dial(ctx, timeout, addr)
	if err != nil {
		return nil, err
	}
	if cfg.ServerName == "" {
		cfg = cfg.Clone()
		cfg.ServerName, _, _ = net.SplitHostPort(addr)
	}
	conn := tls.Client(raw, cfg)
	if err := conn.HandshakeContext(ctx); err != nil {
		raw.Close()
		return nil, err
	}
	return conn, nil
}

// DialContext is the dial function of an HTTP transport.
func DialContext(timeout time.Duration) func(ctx context.Context, network, addr string) (net.Conn, error) {
	return func(ctx context.Context, _, addr string) (net.Conn, error) { return Dial(ctx, timeout, addr) }
}

var transport = func() *http.Transport {
	t := http.DefaultTransport.(*http.Transport).Clone()
	t.DialContext = DialContext(30 * time.Second)
	return t
}()

// Client is an HTTP client for servers on the internet or in the LAN (GitHub, webhooks,
// Telegram); the Proxmox servers have their own with pinned certificates (package prox).
func Client(timeout time.Duration) *http.Client {
	return &http.Client{Timeout: timeout, Transport: transport}
}

// Command is exec.CommandContext; a shut way out starts no process.
func Command(ctx context.Context, name string, args ...string) (*exec.Cmd, error) {
	if _, err := resolve("exec", name); err != nil {
		return nil, err
	}
	return exec.CommandContext(ctx, name, args...), nil
}
