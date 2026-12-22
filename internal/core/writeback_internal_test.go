package core

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
)

func TestGuestPath(t *testing.T) {
	for _, c := range []struct {
		in        string
		windows   bool
		dir, name string
		bad       bool
	}{
		{in: "/etc/hosts", dir: "/etc", name: "hosts"},
		{in: "/hosts", dir: "/", name: "hosts"},
		{in: " /home/anna//Angebot Müller.docx ", dir: "/home/anna", name: "Angebot Müller.docx"},
		{in: "etc/hosts", bad: true},
		{in: "/etc/", bad: true},
		{in: "/", bad: true},
		{in: "", bad: true},
		{in: "/etc/../shadow", bad: true},
		{in: "/etc/./hosts", bad: true},
		{in: "/etc/ho\x00sts", bad: true},
		{in: "/etc/ho\nsts", bad: true},
		{in: `C:\Users\anna\Notizen.txt`, bad: true}, // a Windows path for a Linux guest
		{in: `C:\Users\anna\Notizen.txt`, windows: true, dir: `C:\Users\anna`, name: "Notizen.txt"},
		{in: `d:/Daten/Preisliste 2026.xlsx`, windows: true, dir: `D:\Daten`, name: "Preisliste 2026.xlsx"},
		{in: `C:\boot.ini`, windows: true, dir: `C:\`, name: "boot.ini"},
		{in: `C:\Users\..\Windows\win.ini`, windows: true, bad: true},
		{in: `C:\Users\a?b.txt`, windows: true, bad: true},
		{in: `C:Users\x.txt`, windows: true, bad: true},
		{in: `\\server\share\x.txt`, windows: true, bad: true},
		{in: "/etc/hosts", windows: true, bad: true},
		{in: `C:\Users\`, windows: true, bad: true},
	} {
		dir, name, err := GuestPath(c.in, c.windows)
		if c.bad {
			if err == nil {
				t.Errorf("%q (windows %v): want an error, got %q %q", c.in, c.windows, dir, name)
			}
			continue
		}
		if err != nil || dir != c.dir || name != c.name {
			t.Errorf("%q (windows %v): %q %q %v, want %q %q", c.in, c.windows, dir, name, err, c.dir, c.name)
		}
	}
}

func TestWritebackOriginal(t *testing.T) {
	mp := func(m string) string { return map[string]string{"mp0": "/daten"}[m] }
	for _, c := range []struct {
		raw, typ string
		windows  bool
		want     string
	}{
		{"drive-scsi0.img.fidx/part/2/etc/nginx/nginx.conf", "vm", false, "/etc/nginx/nginx.conf"},
		{"/drive-scsi0.img.fidx/lvm/pve/root/etc/hosts", "vm", false, "/etc/hosts"},
		{"drive-scsi0.img.fidx/part/4/Users/Administrator/Desktop/Notizen.txt", "vm", true, `C:\Users\Administrator\Desktop\Notizen.txt`},
		{"root.pxar.didx/etc/hosts", "ct", false, "/etc/hosts"},
		{"/mp0.pxar.didx/Buchhaltung/2026/Oktober.xlsx", "ct", false, "/daten/Buchhaltung/2026/Oktober.xlsx"},
		{"mp1.pxar.didx/x.txt", "ct", false, "/x.txt"},
	} {
		if got := WritebackOriginal(c.raw, c.typ, c.windows, mp); got != c.want {
			t.Errorf("%s: %q, want %q", c.raw, got, c.want)
		}
	}
}

func TestWritebackNames(t *testing.T) {
	if s, e := altName("Rechnung-2026-10.pdf", "20261222-1405"); s != "Rechnung-2026-10.wiederhergestellt-20261222-1405" || e != ".pdf" {
		t.Errorf("pdf: %q %q", s, e)
	}
	if s, e := altName(".bashrc", "20261222-1405"); s != ".bashrc.wiederhergestellt-20261222-1405" || e != "" {
		t.Errorf("dotfile: %q %q", s, e)
	}
	if got := finalName(`C:\Daten`, "a.txt", "20261222-1405", 3, true); got != `C:\Daten\a.wiederhergestellt-20261222-1405-3.txt` {
		t.Errorf("windows: %q", got)
	}
	if got := finalName("/", "a.txt", "x", 0, false); got != "/a.txt" {
		t.Errorf("root: %q", got)
	}
	if got := psQuote("it's ‘x’"); got != `'it''s ‘‘x’’'` {
		t.Errorf("psQuote: %s", got)
	}
}

// guestScripts runs the guest commands for real, in a folder of this machine: sh (Linux guests,
// containers) and, where installed, pwsh (Windows guests – the same .NET calls).
func TestWritebackGuestScripts(t *testing.T) {
	shells := []struct {
		name    string
		windows bool
		bin     string
	}{{"sh", false, "sh"}, {"powershell", true, "pwsh"}}
	for _, sh := range shells {
		t.Run(sh.name, func(t *testing.T) {
			if _, err := exec.LookPath(sh.bin); err != nil {
				t.Skip(sh.bin + " not installed")
			}
			if !sh.windows {
				if _, err := exec.LookPath("sha256sum"); err != nil {
					t.Skip("sha256sum not installed")
				}
			}
			dir := filepath.Join(t.TempDir(), "Ordner mit 'Quote' und Ümlaut")
			if err := os.MkdirAll(dir, 0o755); err != nil {
				t.Fatal(err)
			}
			run := func(script, ps string, args ...string) (string, int) {
				cmd := wbCommand(sh.windows, script, ps, args)
				if sh.windows {
					cmd[0] = "pwsh"
				}
				out, err := exec.Command(cmd[0], cmd[1:]...).CombinedOutput()
				code := 0
				if ee, ok := err.(*exec.ExitError); ok {
					code = ee.ExitCode()
				} else if err != nil {
					t.Fatal(err)
				}
				return string(out), code
			}
			name := "Angebot Müller's.docx"
			old := []byte("alter Inhalt\n")
			if err := os.WriteFile(filepath.Join(dir, name), old, 0o640); err != nil {
				t.Fatal(err)
			}
			data := make([]byte, 2*writebackChunk+1234)
			_, _ = rand.Read(data)
			sum := sha256.Sum256(data)
			sha := hex.EncodeToString(sum[:])
			// parts as agent/file-write leaves them
			put := func(id string, data []byte) string {
				n := 0
				for off := 0; off < len(data); off += writebackChunk {
					n++
					if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf(".pk95-%s.%05d", id, n)), data[off:min(off+writebackChunk, len(data))], 0o600); err != nil {
						t.Fatal(err)
					}
				}
				return strconv.Itoa(n)
			}
			w := &wbWrite{dir: dir, name: name, data: data, sha: sha, stamp: "20261222-1405", gst: &wbGuest{windows: sh.windows}}
			leftovers := func() []string {
				m, _ := filepath.Glob(filepath.Join(dir, ".pk95-*"))
				return m
			}

			if out, _ := run(wbShPrepare, wbPSPrepare, dir+"/fehlt", name); wbMarker(out) != "PK95-NODIR" {
				t.Fatalf("missing folder: %q", out)
			}
			if out, _ := run(wbShPrepare, wbPSPrepare, dir, name); !strings.HasPrefix(wbMarker(out), "PK95-EXISTS") {
				t.Fatalf("prepare: %q", out)
			}
			if out, _ := run(wbShPrepare, wbPSPrepare, dir, "neu.txt"); wbMarker(out) != "PK95-NEW" {
				t.Fatalf("prepare new: %q", out)
			}
			// without overwrite: next to it, twice
			for k := 1; k <= 2; k++ {
				w.id = "a" + strconv.Itoa(k)
				out, code := run(wbShFinish, wbPSFinish, w.finishArgs(put(w.id, data))...)
				got, err := w.finished(out, nil)
				if err != nil || got != k || code != 0 {
					t.Fatalf("copy %d: %d %v %q", k, got, err, out)
				}
				b, _ := os.ReadFile(finalName(dir, name, w.stamp, k, false))
				if !bytes.Equal(b, data) {
					t.Fatalf("copy %d: content differs (%d bytes)", k, len(b))
				}
			}
			if b, _ := os.ReadFile(filepath.Join(dir, name)); !bytes.Equal(b, old) {
				t.Fatal("the original was touched")
			}
			// a part lost on the way: nothing is replaced, nothing stays behind
			w.id, w.over = "b1", true
			parts := put(w.id, data)
			os.Remove(filepath.Join(dir, ".pk95-b1.00002"))
			out, _ := run(wbShFinish, wbPSFinish, w.finishArgs(parts)...)
			if _, err := w.finished(out, nil); err == nil {
				t.Fatalf("missing part accepted: %q", out)
			}
			// a wrong checksum
			w.id = "b2"
			parts = put(w.id, data)
			w.sha = strings.Repeat("0", 64)
			out, _ = run(wbShFinish, wbPSFinish, w.finishArgs(parts)...)
			if _, err := w.finished(out, nil); err == nil || !strings.Contains(err.Error(), "nicht vollständig") {
				t.Fatalf("wrong checksum: %v %q", err, out)
			}
			w.sha = sha
			if b, _ := os.ReadFile(filepath.Join(dir, name)); !bytes.Equal(b, old) {
				t.Fatal("a failed check replaced the original")
			}
			if l := leftovers(); len(l) > 0 {
				t.Fatalf("left behind: %v", l)
			}
			// overwrite
			w.id = "c1"
			out, _ = run(wbShFinish, wbPSFinish, w.finishArgs(put(w.id, data))...)
			if k, err := w.finished(out, nil); err != nil || k != 0 {
				t.Fatalf("overwrite: %d %v %q", k, err, out)
			}
			if b, _ := os.ReadFile(filepath.Join(dir, name)); !bytes.Equal(b, data) {
				t.Fatal("overwrite: content differs")
			}
			if !sh.windows {
				if fi, _ := os.Stat(filepath.Join(dir, name)); fi.Mode().Perm() != 0o640 && runtime.GOOS == "linux" {
					t.Fatalf("rights not kept: %v", fi.Mode())
				}
			}
			// an empty file
			w.id, w.data, w.name = "d1", nil, "leer.txt"
			e := sha256.Sum256(nil)
			w.sha = hex.EncodeToString(e[:])
			out, _ = run(wbShFinish, wbPSFinish, w.finishArgs("0")...)
			if k, err := w.finished(out, nil); err != nil || k != 0 {
				t.Fatalf("empty: %d %v %q", k, err, out)
			}
			// cleanup takes the parts of an interrupted run
			put("e1", data)
			run(wbShCleanup, wbPSCleanup, dir, "", "e1")
			if l := leftovers(); len(l) > 0 {
				t.Fatalf("cleanup left: %v", l)
			}
		})
	}
}
