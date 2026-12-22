package hostexec

import (
	"context"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

// A link planted where a temporary file could go, or in place of the directory, is never
// followed: the file it points to stays as it was.
func TestLocalWriteFileFollowsNoLink(t *testing.T) {
	dir := t.TempDir()
	victim := filepath.Join(dir, "victim")
	if err := os.WriteFile(victim, []byte("unverändert"), 0o600); err != nil {
		t.Fatal(err)
	}
	conf := filepath.Join(dir, "conf")
	_ = os.Mkdir(conf, 0o700)
	target := filepath.Join(conf, "user.cfg")
	_ = os.Symlink(victim, target+".tmp")
	if err := (Local{}).WriteFile(context.Background(), target, []byte("neu"), 0o640); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(victim); string(b) != "unverändert" {
		t.Fatalf("link followed: %q", b)
	}
	if b, _ := os.ReadFile(target); string(b) != "neu" {
		t.Fatalf("file: %q", b)
	}
	if fi, _ := os.Stat(target); fi.Mode().Perm() != 0o640 {
		t.Fatalf("mode %v", fi.Mode())
	}
	// a directory replaced by a link is refused
	linked := filepath.Join(dir, "linked")
	_ = os.Symlink(dir, linked)
	if err := (Local{}).WriteFile(context.Background(), filepath.Join(linked, "x"), []byte("x"), 0o600); err == nil {
		t.Fatal("wrote through a linked directory")
	}
}

// A server that accepts the connection and never answers ends the handshake at the
// deadline, and a cancelled context ends it at once.
func TestSSHHandshakeBounded(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			defer c.Close() // silent server
		}
	}()
	key, err := LoadOrCreateKey(filepath.Join(t.TempDir(), "key"))
	if err != nil {
		t.Fatal(err)
	}
	host, port, _ := net.SplitHostPort(ln.Addr().String())
	p, _ := strconv.Atoi(port)
	s := &SSH{Host: host, Port: p, User: "root", Signer: key}

	old := handshakeTimeout
	handshakeTimeout = 200 * time.Millisecond
	defer func() { handshakeTimeout = old }()
	start := time.Now()
	if _, err := s.Run(context.Background(), "true"); err == nil {
		t.Fatal("handshake with a silent server succeeded")
	}
	if d := time.Since(start); d > 5*time.Second {
		t.Fatalf("deadline ignored: %v", d)
	}

	handshakeTimeout = time.Minute
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	start = time.Now()
	if _, err := s.Run(ctx, "true"); err == nil {
		t.Fatal("handshake with a silent server succeeded")
	}
	if d := time.Since(start); d > 5*time.Second {
		t.Fatalf("cancel ignored: %v", d)
	}
}

func TestOutputTail(t *testing.T) {
	long := strings.Repeat("ä", 400) // 800 bytes
	got := outputTail([]byte(long), errors.New("x"))
	if !utf8.ValidString(got) || len(got) > 600 || len(got) < 598 {
		t.Fatalf("tail %d bytes, valid %v", len(got), utf8.ValidString(got))
	}
	if got := outputTail(nil, errors.New("exit 1")); got != "exit 1" {
		t.Fatalf("got %q", got)
	}
}

// A secret reaches the command on its standard input, not in its arguments.
func TestLocalRunInput(t *testing.T) {
	var r InputRunner = Local{}
	out, err := r.RunInput(t.Context(), []byte("geheim\n"), "sh", "-c", `IFS= read -r x; echo "got:$x"`)
	if err != nil || strings.TrimSpace(out) != "got:geheim" {
		t.Fatalf("%q %v", out, err)
	}
	var _ InputRunner = &SSH{}
}
