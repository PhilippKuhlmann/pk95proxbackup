package fake

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf16"

	"pk95proxbackup/internal/prox"
)

// Writing files from a backup back into running guests: the guests have small file systems in
// memory (the files of their backups), written to by agent/file-write and the guest commands
// of the appliance (agent/exec in VMs, pct exec and pct push in containers), so tests can read
// back what arrived.

// GuestFile is a file inside a simulated guest.
type GuestFile struct {
	Data  []byte
	UID   int
	GID   int
	Perms string // octal, "644"
}

type guestFS struct {
	windows bool
	files   map[string]*GuestFile // by key (see fsKey)
	dirs    map[string]bool
}

type execResult struct {
	out  string
	code int
}

// SetAgent gives a running demo guest a guest agent with a Linux or Windows ("windows") system.
func (p *PVE) SetAgent(id int, os string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.agentOS == nil {
		p.agentOS = map[int]string{}
	}
	p.agentOS[id] = os
}

// SetBackupFile sets the content of a file in every backup (path as listed, with or without
// the leading slash); the listing shows its size.
func (p *PVE) SetBackupFile(raw string, data []byte) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.backupFiles == nil {
		p.backupFiles = map[string][]byte{}
	}
	p.backupFiles[strings.TrimPrefix(raw, "/")] = data
}

func (p *PVE) backupFile(raw string) ([]byte, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	b, ok := p.backupFiles[strings.TrimPrefix(raw, "/")]
	return b, ok
}

// GuestFile returns a file of a guest (for tests).
func (p *PVE) GuestFile(id int, name string) (GuestFile, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	fs := p.fsOf(id)
	f, ok := fs.files[fs.key(name)]
	if !ok {
		return GuestFile{}, false
	}
	return GuestFile{Data: slices.Clone(f.Data), UID: f.UID, GID: f.GID, Perms: f.Perms}, true
}

// SetGuestFile puts a file into a guest (for tests).
func (p *PVE) SetGuestFile(id int, name string, f GuestFile) {
	p.mu.Lock()
	defer p.mu.Unlock()
	fs := p.fsOf(id)
	fs.files[fs.key(name)] = &f
}

// GuestTempFiles lists the temporary files of the write-back left in a guest (for tests).
func (p *PVE) GuestTempFiles(id int) []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	var out []string
	for k := range p.fsOf(id).files {
		if strings.Contains(k, ".pk95-") {
			out = append(out, k)
		}
	}
	slices.Sort(out)
	return out
}

// FileWrites counts the agent/file-write calls into a guest (for tests).
func (p *PVE) FileWrites(id int) int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.fileWrites[id]
}

// fsOf returns the file system of a guest (p.mu held): the files of its backups, Windows ones
// on C:.
func (p *PVE) fsOf(id int) *guestFS {
	if p.gfs == nil {
		p.gfs = map[int]*guestFS{}
	}
	if fs := p.gfs[id]; fs != nil {
		return fs
	}
	fs := &guestFS{windows: p.agentOS[id] == "windows", files: map[string]*GuestFile{}, dirs: map[string]bool{}}
	tree, root, sep := fileTree, "/", "/"
	if fs.windows {
		tree, root, sep = winTree, `C:\`, `\`
	}
	fs.dirs[fs.key(root)] = true
	fs.dirs[fs.key("/tmp")] = !fs.windows
	for _, f := range tree {
		segs := strings.Split(f, "/")
		for i := 1; i < len(segs); i++ {
			fs.dirs[fs.key(root+strings.Join(segs[:i], sep))] = true
		}
		full := root + strings.Join(segs, sep)
		fs.files[fs.key(full)] = &GuestFile{Data: []byte("Inhalt vor der Wiederherstellung: " + full + "\n"), Perms: "644"}
	}
	p.gfs[id] = fs
	return fs
}

// key normalizes a path: Windows ignores the letter case and takes both slashes.
func (fs *guestFS) key(name string) string {
	if !fs.windows {
		return path.Clean(name)
	}
	name = strings.ToLower(strings.ReplaceAll(name, "/", `\`))
	for strings.Contains(name, `\\`) {
		name = strings.ReplaceAll(name, `\\`, `\`)
	}
	if len(name) > 3 {
		name = strings.TrimSuffix(name, `\`)
	}
	return name
}

func (fs *guestFS) join(dir, name string) string {
	if fs.windows {
		return strings.TrimSuffix(dir, `\`) + `\` + name
	}
	return dir + "/" + name
}

func (fs *guestFS) parent(name string) string {
	k := fs.key(name)
	if fs.windows {
		i := strings.LastIndex(k, `\`)
		if i <= 2 {
			return k[:3]
		}
		return k[:i]
	}
	return path.Dir(k)
}

// write stores a file; its folder must exist.
func (fs *guestFS) write(name string, data []byte, uid, gid int, perms string) error {
	if !fs.dirs[fs.parent(name)] {
		return fmt.Errorf("No such file or directory")
	}
	if fs.dirs[fs.key(name)] {
		return fmt.Errorf("Is a directory")
	}
	fs.files[fs.key(name)] = &GuestFile{Data: data, UID: uid, GID: gid, Perms: perms}
	return nil
}

// fileWrite answers agent/file-write (p.mu held): like Proxmox VE, at most 61440 characters,
// base64 already when encode=0.
func (p *PVE) fileWrite(id int, file, content, encode string) (int, string) {
	if len(content) > 61440 {
		return 400, "Parameter verification failed. content: value may only be 61440 characters long"
	}
	data := []byte(content)
	if encode == "0" {
		b, err := base64.StdEncoding.DecodeString(content)
		if err != nil {
			return 500, "guest-file-write: invalid base64"
		}
		data = b
	}
	if err := p.fsOf(id).write(file, data, 0, 0, "644"); err != nil {
		return 500, "guest-file-open failed: " + err.Error()
	}
	if p.fileWrites == nil {
		p.fileWrites = map[int]int{}
	}
	p.fileWrites[id]++
	return 0, ""
}

var psVarRe = regexp.MustCompile(`^\$(\w+) = (.*)$`)

// writebackCommand runs a guest command of the write-back (p.mu held): "sh -c <script> $0 args"
// or "powershell … -EncodedCommand". ok is false for any other command.
func (p *PVE) writebackCommand(id int, command []string) (execResult, bool) {
	var script string
	var args []string
	switch {
	case len(command) >= 4 && command[0] == "sh" && command[1] == "-c":
		script, args = command[2], command[4:]
	case len(command) == 5 && strings.HasPrefix(command[0], "powershell") && command[3] == "-EncodedCommand":
		b, err := base64.StdEncoding.DecodeString(command[4])
		if err != nil || len(b)%2 != 0 {
			return execResult{"invalid command", 1}, true
		}
		u := make([]uint16, len(b)/2)
		for i := range u {
			u[i] = uint16(b[2*i]) | uint16(b[2*i+1])<<8
		}
		script = string(utf16.Decode(u))
		vals := map[string]string{}
		for _, l := range strings.Split(script, "\n") {
			if m := psVarRe.FindStringSubmatch(l); m != nil {
				v := m[2]
				switch {
				case v == "$true":
					v = "1"
				case v == "$false":
					v = "0"
				case len(v) >= 2 && strings.HasPrefix(v, "'") && strings.HasSuffix(v, "'"):
					v = strings.ReplaceAll(v[1:len(v)-1], "''", "'")
				}
				vals[m[1]] = v
			}
		}
		for _, n := range []string{"d", "n", "id", "size", "sha", "over", "alt", "ext", "parts"} {
			args = append(args, vals[n])
		}
	default:
		return execResult{}, false
	}
	step, ok := strings.CutPrefix(strings.SplitN(script, "\n", 2)[0], "# pk95-writeback ")
	if !ok {
		return execResult{}, false
	}
	for len(args) < 9 {
		args = append(args, "")
	}
	return p.fsOf(id).writeback(step, args), true
}

// writeback does what the guest commands of the appliance do (see core/writeback.go).
func (fs *guestFS) writeback(step string, a []string) execResult {
	d, n := a[0], a[1]
	switch step {
	case "prepare":
		f := fs.join(d, n)
		switch {
		case !fs.dirs[fs.key(d)]:
			return execResult{"PK95-NODIR\n", 3}
		case fs.dirs[fs.key(f)]:
			return execResult{"PK95-ISDIR\n", 4}
		}
		if x := fs.files[fs.key(f)]; x != nil {
			if fs.windows {
				return execResult{"PK95-EXISTS\r\n", 0}
			}
			return execResult{fmt.Sprintf("PK95-EXISTS %d %d %s\n", x.UID, x.GID, x.Perms), 0}
		}
		return execResult{"PK95-NEW\n", 0}
	case "cleanup":
		pre := fs.key(fs.join(d, ".pk95-"+a[2])) + "."
		for k := range fs.files {
			if strings.HasPrefix(k, pre) {
				delete(fs.files, k)
			}
		}
		return execResult{"", 0}
	case "finish":
		p := fs.join(d, ".pk95-"+a[2])
		t := fs.key(p + ".tmp")
		if a[8] != "-" {
			var data []byte
			parts, _ := strconv.Atoi(a[8])
			for i := 1; i <= parts; i++ {
				x := fs.files[fs.key(fmt.Sprintf("%s.%05d", p, i))]
				if x == nil {
					fs.writeback("cleanup", a)
					return execResult{"cat: No such file or directory\nPK95-ERR\n", 5}
				}
				data = append(data, x.Data...)
				delete(fs.files, fs.key(fmt.Sprintf("%s.%05d", p, i)))
			}
			fs.files[t] = &GuestFile{Data: data, Perms: "644"}
		}
		tmp := fs.files[t]
		if tmp == nil {
			return execResult{"PK95-ERR\n", 5}
		}
		sum := sha256.Sum256(tmp.Data)
		if strconv.Itoa(len(tmp.Data)) != a[3] || hex.EncodeToString(sum[:]) != a[4] {
			delete(fs.files, t)
			return execResult{fmt.Sprintf("PK95-MISMATCH %d %x\n", len(tmp.Data), sum), 6}
		}
		o := fs.key(fs.join(d, n))
		f, k := o, 0
		taken := func(f string) bool { return fs.files[f] != nil || fs.dirs[f] }
		if a[5] != "1" && taken(f) {
			k, f = 1, fs.key(fs.join(d, a[6]+a[7]))
			for taken(f) {
				k++
				f = fs.key(fs.join(d, a[6]+"-"+strconv.Itoa(k)+a[7]))
			}
		}
		if x := fs.files[o]; x != nil {
			tmp.UID, tmp.GID, tmp.Perms = x.UID, x.GID, x.Perms
		}
		fs.files[f] = tmp
		delete(fs.files, t)
		return execResult{"PK95-OK " + strconv.Itoa(k) + "\n", 0}
	}
	return execResult{"unknown step", 1}
}

// PushFile is pct push into a container: the folder must exist.
func (p *PVE) PushFile(id int, name string, data []byte, user, group, perms string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	g := p.guest(id)
	if g == nil || g.Type != "lxc" {
		return fmt.Errorf("Configuration file 'lxc/%d.conf' does not exist", id)
	}
	if g.Status != "running" {
		return fmt.Errorf("CT %d not running", id)
	}
	uid, _ := strconv.Atoi(user)
	gid, _ := strconv.Atoi(group)
	if err := p.fsOf(id).write(name, slices.Clone(data), uid, gid, strings.TrimPrefix(perms, "0")); err != nil {
		return fmt.Errorf("error opening '%s': %v", name, err)
	}
	return nil
}

// ContainerCommand is pct exec of a write-back command; ok is false for any other command.
func (p *PVE) ContainerCommand(id int, command []string) (string, int, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	r, ok := p.writebackCommand(id, command)
	return r.out, r.code, ok
}

// liveAgent answers the guest agent of a running demo guest (p.mu held).
func (p *PVE) liveAgent(w http.ResponseWriter, m string, g *prox.Guest, op string, f url.Values) {
	id := g.VMID
	if g.Status != "running" {
		apiErr(w, 500, "VM "+strconv.Itoa(id)+" is not running")
		return
	}
	switch {
	case op == "agent/ping":
		data(w, map[string]any{})
	case op == "agent/get-osinfo":
		if p.agentOS[id] == "windows" {
			data(w, map[string]any{"result": map[string]string{"pretty-name": "Windows Server 2022 Standard", "name": "Microsoft Windows"}})
			return
		}
		data(w, map[string]any{"result": map[string]string{"pretty-name": "Debian GNU/Linux 13 (trixie)", "name": "Debian GNU/Linux"}})
	case op == "agent/get-host-name":
		data(w, map[string]any{"result": map[string]string{"host-name": g.Name}})
	case op == "agent/file-write" && m == "POST":
		if code, msg := p.fileWrite(id, f.Get("file"), f.Get("content"), f.Get("encode")); code != 0 {
			apiErr(w, code, msg)
			return
		}
		data(w, nil)
	case op == "agent/exec" && m == "POST":
		r, ok := p.writebackCommand(id, f["command"])
		if !ok {
			r = execResult{"command not found (demo)", 127}
		}
		if p.execOut == nil {
			p.execOut = map[int]execResult{}
		}
		p.execPID++
		pid := 5000 + p.execPID
		p.execOut[pid] = r
		data(w, map[string]any{"pid": pid})
	case op == "agent/exec-status":
		r, ok := p.execOut[atoi(f.Get("pid"))]
		if !ok {
			apiErr(w, 500, "no such process")
			return
		}
		delete(p.execOut, atoi(f.Get("pid")))
		data(w, map[string]any{"exited": 1, "exitcode": r.code, "out-data": r.out})
	default:
		apiErr(w, 500, "guest agent command not supported (demo): "+op)
	}
}
