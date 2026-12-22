package core

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf16"

	"pk95proxbackup/internal/hostexec"
	"pk95proxbackup/internal/prox"
)

// Writing a single file from a backup straight back into the running guest it came from – only
// into that guest (same cluster, same ID), never into another one.
//
// VMs: through the QEMU guest agent. agent/file-write takes at most 61440 characters, so the
// file goes in parts (base64, encode=0: binary data passes unchanged) into hidden files next to
// the target; one guest command (sh -c, or PowerShell on Windows) then joins them into a
// temporary file, checks size and SHA-256 and moves it into place with a rename. agent/exec
// with input-data was not taken: it carries text, so binary data would have to be encoded
// again and decoded by a program in the guest, and every call needs a process and polling.
//
// Containers: over the SSH access to the node (the one of the host backup). The file goes to a
// temporary file on the node, pct push puts it next to the target inside the container, and
// pct exec checks it and moves it into place the same way.
//
// Nothing is overwritten unless asked: an existing file stays, the new one is named
// "<name>.wiederhergestellt-YYYYMMDD-HHMM<ext>" next to it.

// WritebackMax is the largest file that is written back (bigger ones: download).
const WritebackMax = 100 << 20

// writebackChunk is the raw size of one part: its base64 form fills agent/file-write.
const writebackChunk = prox.AgentFileWriteMax / 4 * 3

// writebackParallel is how many write-backs run at once (each holds its file in memory).
const writebackParallel = 3

// WritebackSource is a file inside a backup, as the file browser reads it.
type WritebackSource struct {
	Cluster  PVECluster
	ReadNode string // node that reads the backup
	Storage  string // PVE storage of the datastore
	Volume   string // storage:backup/vm/100/<time>
	Path     string // base64 path of the file inside the backup
	Type     string // vm, ct
	VMID     int
	Time     int64
}

// WritebackInfo describes where a file of a backup would go.
type WritebackInfo struct {
	Type   string `json:"type"` // vm, ct
	VMID   int    `json:"vmid"`
	Name   string `json:"name"`
	Node   string `json:"node"`
	OS     string `json:"os"`     // linux, windows
	Source string `json:"source"` // path inside the backup
	Target string `json:"target"` // suggested path in the guest: where the file was
	Size   int64  `json:"size"`
	Max    int64  `json:"max"`
}

// WritebackRequest is where the file goes.
type WritebackRequest struct {
	Target    string `json:"target"`
	Overwrite bool   `json:"overwrite"`
	By        string `json:"-"`
}

// WritebackJob is a running or finished write-back.
type WritebackJob struct {
	ID          string  `json:"id"`
	ClusterName string  `json:"cluster_name"`
	Type        string  `json:"type"`
	VMID        int     `json:"vmid"`
	Name        string  `json:"name"`
	Node        string  `json:"node"`
	OS          string  `json:"os"`
	Time        int64   `json:"time"`
	Source      string  `json:"source"`
	Target      string  `json:"target"`
	Overwrite   bool    `json:"overwrite"`
	Final       string  `json:"final,omitempty"` // where the file is now
	Replaced    bool    `json:"replaced"`        // an existing file was replaced
	Size        int64   `json:"size"`
	Written     int64   `json:"written"`
	Percent     float64 `json:"percent"`
	SHA256      string  `json:"sha256,omitempty"`
	Phase       string  `json:"phase"` // read, write, verify, done, error
	Error       string  `json:"error,omitempty"`
	By          string  `json:"by"`
	Started     int64   `json:"started"`
	Ended       int64   `json:"ended,omitempty"`
}

type writebackRuntime struct {
	mu   sync.Mutex
	jobs map[string]*WritebackJob
}

// Writeback returns a copy of a job.
func (c *Core) Writeback(id string) (WritebackJob, bool) {
	c.writeback.mu.Lock()
	defer c.writeback.mu.Unlock()
	j, ok := c.writeback.jobs[id]
	if !ok {
		return WritebackJob{}, false
	}
	return *j, true
}

func (c *Core) setWriteback(j *WritebackJob, f func(*WritebackJob)) {
	c.writeback.mu.Lock()
	f(j)
	c.writeback.mu.Unlock()
}

// wbGuest is the running guest a file goes into.
type wbGuest struct {
	pve     *prox.PVE
	g       prox.Guest
	windows bool
	run     hostexec.Runner // containers: the shell on the node
}

func wbKind(typ string) string {
	if typ == "ct" {
		return "Container"
	}
	return "VM"
}

// writebackGuest finds the guest of the backup and checks it can take a file: it exists in the
// cluster, runs, and its guest agent answers (VMs) or the node can be reached by SSH (containers).
func (c *Core) writebackGuest(ctx context.Context, src WritebackSource) (*wbGuest, error) {
	pve := c.PVEClient(src.Cluster)
	guests, err := pve.Guests(ctx)
	if err != nil {
		return nil, err
	}
	want := "qemu"
	if src.Type == "ct" {
		want = "lxc"
	}
	kind := wbKind(src.Type)
	var g *prox.Guest
	for i := range guests {
		if guests[i].VMID == src.VMID && guests[i].Type == want {
			g = &guests[i]
		}
	}
	switch {
	case g == nil:
		return nil, fmt.Errorf("%s %d gibt es in %s nicht (mehr). Zurückschreiben geht nur in denselben Gast – die Datei bitte herunterladen.", kind, src.VMID, src.Cluster.Name)
	case g.Template == 1:
		return nil, fmt.Errorf("%s %d ist eine Vorlage, in die sich nichts schreiben lässt.", kind, src.VMID)
	case g.Status != "running":
		return nil, fmt.Errorf("%s %d %s läuft nicht – zum Zurückschreiben muss %s laufen.", kind, src.VMID, g.Name, map[string]string{"VM": "die VM", "Container": "der Container"}[kind])
	}
	out := &wbGuest{pve: pve, g: *g}
	if want == "qemu" {
		if err := pve.AgentPing(ctx, g.Node, g.VMID); err != nil {
			return nil, fmt.Errorf("Der Gast-Agent von VM %d antwortet nicht (%v). Er muss in der VM installiert sein und laufen und in Proxmox VE unter Optionen → QEMU Guest Agent eingeschaltet sein.", g.VMID, err)
		}
		name, _ := pve.AgentOSInfo(ctx, g.Node, g.VMID)
		out.windows = strings.Contains(strings.ToLower(name), "windows")
		if name == "" {
			if cfg, err := pve.GuestConfig(ctx, g.Node, "qemu", g.VMID); err == nil {
				ost, _ := cfg["ostype"].(string)
				out.windows = strings.HasPrefix(ost, "w")
			}
		}
		return out, nil
	}
	run, err := c.nodeShell(ctx, pve, src.Cluster, g.Node)
	if errors.Is(err, errNoNodeShell) {
		return nil, errors.New("Für Container braucht das Zurückschreiben den SSH-Zugang zu den Proxmox-VE-Knoten – unter Proxmox-VE-Hosts → SSH-Zugang einrichten.")
	}
	if err != nil {
		return nil, fmt.Errorf("SSH-Zugang zu %s: %w", g.Node, err)
	}
	out.run = run
	return out, nil
}

func tooLarge(size int64) error {
	return fmt.Errorf("Die Datei ist %s groß – zurückschreiben geht bis %s. Größere Dateien bitte herunterladen und selbst in den Gast kopieren.", HumanSize(size), HumanSize(WritebackMax))
}

// writebackEntry checks in the listing of its folder that the path names a file of the backup
// that is small enough, and returns it with its decoded path.
func (c *Core) writebackEntry(ctx context.Context, pve *prox.PVE, src WritebackSource) (prox.FileEntry, string, error) {
	b, err := base64.StdEncoding.DecodeString(src.Path)
	if err != nil {
		return prox.FileEntry{}, "", errors.New("Ungültiger Pfad.")
	}
	raw := strings.TrimSuffix(string(b), "/")
	i := strings.LastIndex(raw, "/")
	if i <= 0 {
		return prox.FileEntry{}, "", errors.New("Bitte eine einzelne Datei wählen.")
	}
	entries, err := pve.FileRestoreList(ctx, src.ReadNode, src.Storage, src.Volume, base64.StdEncoding.EncodeToString([]byte(raw[:i])))
	if err != nil {
		return prox.FileEntry{}, "", fmt.Errorf("Dateien der Sicherung nicht lesbar: %w", err)
	}
	want := strings.TrimPrefix(raw, "/")
	for _, e := range entries {
		p, err := base64.StdEncoding.DecodeString(e.Filepath)
		if err != nil || strings.TrimPrefix(strings.TrimSuffix(string(p), "/"), "/") != want {
			continue
		}
		if e.Type != "f" {
			return prox.FileEntry{}, "", errors.New("Nur einzelne Dateien lassen sich in den Gast zurückschreiben – Ordner bitte herunterladen.")
		}
		if e.Size > WritebackMax {
			return prox.FileEntry{}, "", tooLarge(e.Size)
		}
		return e, raw, nil
	}
	return prox.FileEntry{}, "", errors.New("Die Datei ist in dieser Sicherung nicht zu finden.")
}

var (
	mpArchiveRe = regexp.MustCompile(`^(mp\d+)\.pxar\.didx$`)
	mpPathRe    = regexp.MustCompile(`(?:^|,)mp=([^,]+)`)
)

// WritebackOriginal is the path a file of a backup had in the guest: the path inside the
// backup without disk and partition (VMs) or archive (containers; a mount point archive maps to
// its mount point, mountpoint returns it for "mp0"). Windows paths get C: – the drive letter of
// another partition is not in the backup.
func WritebackOriginal(raw, typ string, windows bool, mountpoint func(mp string) string) string {
	segs := strings.Split(strings.Trim(raw, "/"), "/")
	prefix := "/"
	if typ == "ct" {
		if m := mpArchiveRe.FindStringSubmatch(segs[0]); m != nil && mountpoint != nil {
			if mp := strings.TrimSuffix(mountpoint(m[1]), "/"); mp != "" {
				prefix = mp + "/"
			}
		}
		segs = segs[1:]
	} else {
		drop := 1
		if len(segs) > 1 {
			switch segs[1] {
			case "part", "zpool":
				drop = 3
			case "lvm":
				drop = 4
			default:
				drop = 2
			}
		}
		segs = segs[min(drop, len(segs)):]
	}
	if windows {
		return `C:\` + strings.Join(segs, `\`)
	}
	return prefix + strings.Join(segs, "/")
}

var winBadChars = regexp.MustCompile(`[<>:"|?*]`)

// GuestPath checks the target path of a file inside a guest – absolute, "/…" for Linux and
// "C:\…" for Windows, no NUL or control characters, no ".." – and splits it into folder and name.
func GuestPath(p string, windows bool) (dir, name string, err error) {
	p = strings.TrimSpace(p)
	if p == "" {
		return "", "", errors.New("Zielpfad angeben.")
	}
	if strings.IndexFunc(p, func(r rune) bool { return r < 32 || r == 127 }) >= 0 {
		return "", "", errors.New("Der Pfad enthält Steuerzeichen.")
	}
	if len(p) > 4096 {
		return "", "", errors.New("Der Pfad ist zu lang.")
	}
	sep, root := "/", "/"
	rest := p
	if windows {
		p = strings.ReplaceAll(p, "/", `\`)
		if len(p) < 3 || !(p[0] >= 'A' && p[0] <= 'Z' || p[0] >= 'a' && p[0] <= 'z') || p[1] != ':' || p[2] != '\\' {
			return "", "", errors.New(`Ein vollständiger Windows-Pfad, z. B. C:\Users\Name\Datei.txt.`)
		}
		sep, root, rest = `\`, strings.ToUpper(p[:1])+`:\`, p[3:]
	} else {
		if !strings.HasPrefix(p, "/") {
			return "", "", errors.New("Ein vollständiger Pfad, z. B. /home/name/datei.txt.")
		}
		rest = p[1:]
	}
	if strings.HasSuffix(p, sep) {
		return "", "", errors.New("Der Pfad muss auf einen Dateinamen enden.")
	}
	var segs []string
	for _, s := range strings.Split(rest, sep) {
		switch {
		case s == "":
			continue
		case s == "." || s == "..":
			return "", "", errors.New("Der Pfad darf kein „.“ oder „..“ enthalten.")
		case windows && winBadChars.MatchString(s):
			return "", "", errors.New(`Unter Windows sind < > : " | ? * in Namen nicht erlaubt.`)
		}
		segs = append(segs, s)
	}
	if len(segs) == 0 {
		return "", "", errors.New("Der Pfad muss auf einen Dateinamen enden.")
	}
	name = segs[len(segs)-1]
	if len(name) > 255 {
		return "", "", errors.New("Der Dateiname ist zu lang.")
	}
	return root + strings.Join(segs[:len(segs)-1], sep), name, nil
}

// guestJoin puts a name into a folder of the guest.
func guestJoin(dir, name string, windows bool) string {
	sep := "/"
	if windows {
		sep = `\`
	}
	if strings.HasSuffix(dir, sep) {
		return dir + name
	}
	return dir + sep + name
}

// altName splits a name for the copy next to an existing file: "Rechnung.pdf" becomes
// "Rechnung.wiederhergestellt-20261222-1405" and ".pdf" (".bashrc" keeps its name whole).
func altName(name, stamp string) (string, string) {
	stem, ext := name, ""
	if i := strings.LastIndex(name, "."); i > 0 {
		stem, ext = name[:i], name[i:]
	}
	return stem + ".wiederhergestellt-" + stamp, ext
}

// finalName is where the guest put the file: k = 0 the target itself, 1 the copy next to it,
// from 2 on the copy with a number.
func finalName(dir, name, stamp string, k int, windows bool) string {
	if k == 0 {
		return guestJoin(dir, name, windows)
	}
	stem, ext := altName(name, stamp)
	if k > 1 {
		stem += "-" + strconv.Itoa(k)
	}
	return guestJoin(dir, stem+ext, windows)
}

// WritebackInfo checks the guest and suggests where a file of a backup goes.
func (c *Core) WritebackInfo(ctx context.Context, src WritebackSource) (WritebackInfo, error) {
	gst, err := c.writebackGuest(ctx, src)
	if err != nil {
		return WritebackInfo{}, err
	}
	e, raw, err := c.writebackEntry(ctx, gst.pve, src)
	if err != nil {
		return WritebackInfo{}, err
	}
	info := WritebackInfo{Type: src.Type, VMID: src.VMID, Name: gst.g.Name, Node: gst.g.Node, OS: "linux", Source: raw, Size: e.Size, Max: WritebackMax}
	if gst.windows {
		info.OS = "windows"
	}
	mountpoint := func(mp string) string {
		cfg, err := gst.pve.GuestConfig(ctx, gst.g.Node, "lxc", gst.g.VMID)
		if err != nil {
			return ""
		}
		v, _ := cfg[mp].(string)
		if m := mpPathRe.FindStringSubmatch(v); m != nil {
			return m[1]
		}
		return ""
	}
	info.Target = WritebackOriginal(raw, src.Type, gst.windows, mountpoint)
	return info, nil
}

// StartWriteback checks the request and writes the file into the guest in the background.
func (c *Core) StartWriteback(ctx context.Context, src WritebackSource, req WritebackRequest) (WritebackJob, map[string]string, error) {
	gst, err := c.writebackGuest(ctx, src)
	if err != nil {
		return WritebackJob{}, nil, err
	}
	dir, name, err := GuestPath(req.Target, gst.windows)
	if err != nil {
		return WritebackJob{}, map[string]string{"target": err.Error()}, nil
	}
	e, raw, err := c.writebackEntry(ctx, gst.pve, src)
	if err != nil {
		return WritebackJob{}, nil, err
	}
	j := &WritebackJob{ID: NewID(6), ClusterName: src.Cluster.Name, Type: src.Type, VMID: src.VMID, Name: gst.g.Name, Node: gst.g.Node, OS: "linux",
		Time: src.Time, Source: raw, Target: guestJoin(dir, name, gst.windows), Overwrite: req.Overwrite, Size: e.Size, Percent: -1,
		Phase: "read", By: req.By, Started: time.Now().Unix()}
	if gst.windows {
		j.OS = "windows"
	}
	c.writeback.mu.Lock()
	running := 0
	for _, x := range c.writeback.jobs {
		if x.Ended == 0 {
			running++
		}
	}
	if running >= writebackParallel {
		c.writeback.mu.Unlock()
		return WritebackJob{}, nil, errors.New("Es werden schon drei Dateien zurückgeschrieben – bitte warten, bis eine fertig ist.")
	}
	if c.writeback.jobs == nil {
		c.writeback.jobs = map[string]*WritebackJob{}
	}
	c.writeback.jobs[j.ID] = j
	started := *j
	c.writeback.mu.Unlock()
	go c.runWriteback(gst, src, j, dir, name)
	return started, nil, nil
}

func (c *Core) runWriteback(gst *wbGuest, src WritebackSource, j *WritebackJob, dir, name string) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Hour)
	defer cancel()
	kind := wbKind(j.Type)
	what := fmt.Sprintf("%s aus der Sicherung vom %s nach %s %d %s, von %s.", j.Source, fmtTime(j.Time), kind, j.VMID, j.Name, j.By)
	fail := func(err error) {
		c.setWriteback(j, func(j *WritebackJob) { j.Phase, j.Error, j.Ended = "error", err.Error(), time.Now().Unix() })
		c.Event("warning", j.ClusterName, fmt.Sprintf("Datei nicht in %s %d zurückgeschrieben", kind, j.VMID), "Ziel "+j.Target+": "+err.Error()+"\n"+what)
		c.pruneWritebacks()
	}
	data, err := readBackupFile(ctx, gst.pve, src)
	if err != nil {
		fail(err)
		return
	}
	sum := sha256.Sum256(data)
	sha := hex.EncodeToString(sum[:])
	c.setWriteback(j, func(j *WritebackJob) { j.Size, j.SHA256, j.Phase, j.Percent = int64(len(data)), sha, "write", 0 })
	stamp := time.Now().Format("20060102-1504")
	w := &wbWrite{c: c, gst: gst, j: j, dir: dir, name: name, data: data, sha: sha, stamp: stamp, id: NewID(4), over: j.Overwrite}
	var k int
	var existed bool
	if j.Type == "ct" {
		k, existed, err = w.container(ctx)
	} else {
		k, existed, err = w.vm(ctx)
	}
	if err != nil {
		fail(err)
		return
	}
	final := finalName(dir, name, stamp, k, gst.windows)
	c.setWriteback(j, func(j *WritebackJob) {
		j.Phase, j.Final, j.Replaced, j.Percent, j.Ended = "done", final, k == 0 && existed, 100, time.Now().Unix()
	})
	how := "neu angelegt"
	if k == 0 && existed {
		how = "die vorhandene Datei ersetzt"
	} else if k > 0 {
		how = "neben die vorhandene Datei gelegt, die bleibt"
	}
	c.Event("info", j.ClusterName, fmt.Sprintf("Datei in %s %d zurückgeschrieben: %s", kind, j.VMID, final),
		fmt.Sprintf("%s\n%s, %s geprüft (SHA-256 %s), %s.", what, HumanSize(int64(len(data))), final, sha, how))
	c.pruneWritebacks()
}

// readBackupFile reads the file out of the backup (at most WritebackMax).
func readBackupFile(ctx context.Context, pve *prox.PVE, src WritebackSource) ([]byte, error) {
	resp, err := pve.FileRestoreDownload(ctx, src.ReadNode, src.Storage, src.Volume, src.Path, false)
	if err != nil {
		return nil, fmt.Errorf("Datei aus der Sicherung nicht lesbar: %w", err)
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, WritebackMax+1))
	if err != nil {
		return nil, fmt.Errorf("Datei aus der Sicherung nicht lesbar: %w", err)
	}
	if len(data) > WritebackMax {
		return nil, tooLarge(int64(len(data)))
	}
	return data, nil
}

// wbWrite is one file on its way into a guest.
type wbWrite struct {
	c     *Core
	gst   *wbGuest
	j     *WritebackJob
	dir   string
	name  string
	data  []byte
	sha   string
	stamp string
	id    string // of the temporary files: <dir>/.pk95-<id>.00001 …, <dir>/.pk95-<id>.tmp
	over  bool
}

// The guest commands. Values come as arguments (sh) or quoted literals (PowerShell), never
// spliced into the command. Output lines starting with PK95- say how it went; the final name
// comes back as a number (see finalName), so no path has to survive the console encoding.

const wbShPrepare = `# pk95-writeback prepare
d=$1 f=$1/$2
[ -d "$d" ] || { echo PK95-NODIR; exit 3; }
[ -d "$f" ] && { echo PK95-ISDIR; exit 4; }
if [ -e "$f" ] || [ -L "$f" ]; then echo "PK95-EXISTS $(stat -c '%u %g %a' "$f" 2>/dev/null)"; else echo PK95-NEW; fi
`

// wbShFinish: $1 folder, $2 name, $3 id, $4 size, $5 sha256, $6 overwrite (1/0), $7 and $8
// stem and extension of the copy, $9 number of parts ("-": the temporary file is in place).
const wbShFinish = `# pk95-writeback finish
p=$1/.pk95-$3
t=$p.tmp
if [ "$9" != - ]; then
  : > "$t" || { rm -f "$p".[0-9]*; echo PK95-ERR; exit 5; }
  i=1
  while [ "$i" -le "$9" ]; do
    cat "$p.$(printf %05d "$i")" >> "$t" || { rm -f "$p".[0-9]* "$t"; echo PK95-ERR; exit 5; }
    i=$((i+1))
  done
  rm -f "$p".[0-9]*
fi
command -v sha256sum >/dev/null 2>&1 || { rm -f "$t"; echo PK95-NOSHA; exit 8; }
s=$(wc -c < "$t" | tr -d ' ')
h=$(sha256sum "$t" | cut -d' ' -f1)
if [ "$s" != "$4" ] || [ "$h" != "$5" ]; then rm -f "$t"; echo "PK95-MISMATCH $s $h"; exit 6; fi
o=$1/$2 f=$1/$2 k=0
if [ "$6" != 1 ] && { [ -e "$f" ] || [ -L "$f" ]; }; then
  k=1 f=$1/$7$8
  while [ -e "$f" ] || [ -L "$f" ]; do k=$((k+1)); f=$1/$7-$k$8; done
fi
if [ -f "$o" ]; then
  m=$(stat -c '%u:%g %a' "$o" 2>/dev/null) && { chown "${m% *}" "$t"; chmod "${m#* }" "$t"; } 2>/dev/null
else chmod 644 "$t"; fi
mv -f "$t" "$f" || { rm -f "$t"; echo PK95-ERR; exit 7; }
echo "PK95-OK $k"
`

// wbShCleanup: $1 folder, $3 id (the arguments of the others, name unused).
const wbShCleanup = `# pk95-writeback cleanup
rm -f "$1/.pk95-$3".[0-9]* "$1/.pk95-$3.tmp"
`

const wbPSPrepare = `# pk95-writeback prepare
if (-not [IO.Directory]::Exists($d)) { 'PK95-NODIR'; exit 3 }
$f = [IO.Path]::Combine($d, $n)
if ([IO.Directory]::Exists($f)) { 'PK95-ISDIR'; exit 4 }
if ([IO.File]::Exists($f)) { 'PK95-EXISTS' } else { 'PK95-NEW' }
`

const wbPSFinish = `# pk95-writeback finish
$ErrorActionPreference = 'Stop'
$p = [IO.Path]::Combine($d, '.pk95-' + $id)
$t = $p + '.tmp'
try {
  $out = [IO.File]::Open($t, [IO.FileMode]::Create, [IO.FileAccess]::Write)
  try {
    for ($i = 1; $i -le $parts; $i++) {
      $in = [IO.File]::OpenRead($p + '.' + $i.ToString('00000'))
      try { $in.CopyTo($out) } finally { $in.Close() }
    }
  } finally { $out.Close() }
  for ($i = 1; $i -le $parts; $i++) { [IO.File]::Delete($p + '.' + $i.ToString('00000')) }
  $len = (New-Object IO.FileInfo $t).Length
  $h = (Get-FileHash -LiteralPath $t -Algorithm SHA256).Hash.ToLower()
  if ($len -ne $size -or $h -ne $sha) { [IO.File]::Delete($t); "PK95-MISMATCH $len $h"; exit 6 }
  $f = [IO.Path]::Combine($d, $n)
  $k = 0
  if (-not $over -and ([IO.File]::Exists($f) -or [IO.Directory]::Exists($f))) {
    $k = 1
    $f = [IO.Path]::Combine($d, $alt + $ext)
    while ([IO.File]::Exists($f) -or [IO.Directory]::Exists($f)) { $k++; $f = [IO.Path]::Combine($d, $alt + '-' + $k + $ext) }
  }
  if ([IO.File]::Exists($f)) { [IO.File]::Replace($t, $f, [NullString]::Value) } else { [IO.File]::Move($t, $f) }
  "PK95-OK $k"
} catch {
  for ($i = 1; $i -le $parts; $i++) { Remove-Item -LiteralPath ($p + '.' + $i.ToString('00000')) -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath $t -Force -ErrorAction SilentlyContinue
  'PK95-ERR ' + $_.Exception.Message
  exit 5
}
`

const wbPSCleanup = `# pk95-writeback cleanup
Get-ChildItem -LiteralPath $d -Force -Filter ('.pk95-' + $id + '.*') -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
`

// psQuote writes a PowerShell string literal (it also takes the typographic single quotes
// as quotes, so they are doubled as well).
func psQuote(s string) string {
	var b strings.Builder
	b.WriteByte('\'')
	for _, r := range s {
		if r == '\'' || r == '\u2018' || r == '\u2019' || r == '\u201a' || r == '\u201b' {
			b.WriteRune(r)
		}
		b.WriteRune(r)
	}
	b.WriteByte('\'')
	return b.String()
}

// psScript puts the values in front of a PowerShell script, one "$name = value" per line.
func psScript(script string, vals [][2]string) string {
	head, body, _ := strings.Cut(script, "\n")
	var b strings.Builder
	b.WriteString(head + "\n")
	for _, v := range vals {
		b.WriteString("$" + v[0] + " = " + v[1] + "\n")
	}
	return b.String() + body
}

// psEncoded is the argument of powershell -EncodedCommand: UTF-16LE, base64.
func psEncoded(script string) string {
	u := utf16.Encode([]rune(script))
	b := make([]byte, 0, 2*len(u))
	for _, x := range u {
		b = append(b, byte(x), byte(x>>8))
	}
	return base64.StdEncoding.EncodeToString(b)
}

// wbMarker is the first PK95- line of a guest command's output ("" if none).
func wbMarker(out string) string {
	for _, l := range strings.Split(out, "\n") {
		if l = strings.TrimSpace(l); strings.HasPrefix(l, "PK95-") {
			return l
		}
	}
	return ""
}

// prepared reads the outcome of the prepare command: whether the target exists and, in a
// container, its owner and rights ("uid gid mode").
func (w *wbWrite) prepared(out string, err error) (bool, string, error) {
	m := wbMarker(out)
	switch {
	case m == "PK95-NODIR":
		return false, "", fmt.Errorf("Den Ordner %s gibt es im Gast nicht.", w.dir)
	case m == "PK95-ISDIR":
		return false, "", fmt.Errorf("%s ist im Gast ein Ordner.", guestJoin(w.dir, w.name, w.gst.windows))
	case m == "PK95-NEW":
		return false, "", nil
	case strings.HasPrefix(m, "PK95-EXISTS"):
		return true, strings.TrimSpace(strings.TrimPrefix(m, "PK95-EXISTS")), nil
	case err != nil:
		return false, "", fmt.Errorf("Befehl im Gast fehlgeschlagen: %w", err)
	}
	return false, "", fmt.Errorf("Unerwartete Antwort aus dem Gast: %.200s", strings.TrimSpace(out))
}

// finished reads the outcome of the finish command: the final name (see finalName).
func (w *wbWrite) finished(out string, err error) (int, error) {
	m := wbMarker(out)
	switch {
	case strings.HasPrefix(m, "PK95-OK "):
		k, cerr := strconv.Atoi(strings.TrimSpace(strings.TrimPrefix(m, "PK95-OK ")))
		if cerr == nil {
			return k, nil
		}
	case strings.HasPrefix(m, "PK95-MISMATCH"):
		return 0, fmt.Errorf("Prüfung im Gast fehlgeschlagen: die Datei kam nicht vollständig an (%s). Nichts wurde ersetzt.", strings.TrimSpace(strings.TrimPrefix(m, "PK95-MISMATCH")))
	case m == "PK95-NOSHA":
		return 0, errors.New("Im Gast fehlt sha256sum, die Datei lässt sich nicht prüfen. Nichts wurde ersetzt.")
	case strings.HasPrefix(m, "PK95-ERR"):
		return 0, fmt.Errorf("Zusammensetzen oder Verschieben im Gast fehlgeschlagen. %s", strings.TrimSpace(strings.TrimPrefix(m, "PK95-ERR")))
	case err != nil:
		return 0, fmt.Errorf("Befehl im Gast fehlgeschlagen: %w", err)
	}
	return 0, fmt.Errorf("Unerwartete Antwort aus dem Gast: %.200s", strings.TrimSpace(out))
}

// finishArgs are the arguments of the finish command (parts "-": the temporary file is there).
func (w *wbWrite) finishArgs(parts string) []string {
	over := "0"
	if w.over {
		over = "1"
	}
	stem, ext := altName(w.name, w.stamp)
	return []string{w.dir, w.name, w.id, strconv.Itoa(len(w.data)), w.sha, over, stem, ext, parts}
}

// wbCommand is the command line of a guest command: sh with the values as arguments, or
// PowerShell with them as literals in front of the script.
func wbCommand(windows bool, sh, ps string, args []string) []string {
	if !windows {
		return append([]string{"sh", "-c", sh, "pk95-writeback"}, args...)
	}
	names := []string{"d", "n", "id", "size", "sha", "over", "alt", "ext", "parts"}
	var vals [][2]string
	for i, a := range args {
		v := psQuote(a)
		switch names[i] {
		case "size", "parts":
			if _, err := strconv.Atoi(a); err == nil {
				v = a
			}
		case "over":
			v = map[bool]string{true: "$true", false: "$false"}[a == "1"]
		}
		vals = append(vals, [2]string{names[i], v})
	}
	return []string{"powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", psEncoded(psScript(ps, vals))}
}

// agent runs a guest command in a VM.
func (w *wbWrite) agent(ctx context.Context, sh, ps string, args []string) (string, error) {
	g := w.gst.g
	ctx, cancel := context.WithTimeout(ctx, 10*time.Minute)
	defer cancel()
	out, code, err := w.gst.pve.AgentExec(ctx, g.Node, g.VMID, wbCommand(w.gst.windows, sh, ps, args))
	if err == nil && code != 0 {
		err = fmt.Errorf("Rückgabewert %d", code)
	}
	return out, err
}

// vm writes the file through the guest agent: parts, then one command that joins, checks and
// moves it. It returns the final name (see finalName) and whether the target existed.
func (w *wbWrite) vm(ctx context.Context) (int, bool, error) {
	g := w.gst.g
	existed, _, err := w.prepared(w.agent(ctx, wbShPrepare, wbPSPrepare, []string{w.dir, w.name}))
	if err != nil {
		return 0, false, err
	}
	cleanup := func() {
		cctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		_, _ = w.agent(cctx, wbShCleanup, wbPSCleanup, []string{w.dir, "", w.id})
	}
	pfx := guestJoin(w.dir, ".pk95-"+w.id, w.gst.windows)
	parts := 0
	for off := 0; off < len(w.data); off += writebackChunk {
		end := min(off+writebackChunk, len(w.data))
		parts++
		file := fmt.Sprintf("%s.%05d", pfx, parts)
		if err := w.gst.pve.AgentFileWrite(ctx, g.Node, g.VMID, file, base64.StdEncoding.EncodeToString(w.data[off:end])); err != nil {
			cleanup()
			return 0, false, fmt.Errorf("Schreiben in die VM fehlgeschlagen (Teil %d): %w", parts, err)
		}
		w.c.setWriteback(w.j, func(j *WritebackJob) {
			j.Written = int64(end)
			j.Percent = float64(end) * 100 / float64(len(w.data))
		})
	}
	w.c.setWriteback(w.j, func(j *WritebackJob) { j.Phase = "verify" })
	k, err := w.finished(w.agent(ctx, wbShFinish, wbPSFinish, w.finishArgs(strconv.Itoa(parts))))
	if err != nil {
		cleanup()
		return 0, false, err
	}
	return k, existed, nil
}

var ownerRe = regexp.MustCompile(`^(\d+) (\d+) ([0-7]{3,4})$`)

// container writes the file over the node: a temporary file there, pct push into the
// container (owner and rights of the file it replaces, else root and 0644), then the same check
// and move as in a VM.
func (w *wbWrite) container(ctx context.Context) (int, bool, error) {
	run, vmid := w.gst.run, strconv.Itoa(w.gst.g.VMID)
	pexec := func(ctx context.Context, script string, args ...string) (string, error) {
		return run.Run(ctx, "pct", append([]string{"exec", vmid, "--", "sh", "-c", script, "pk95-writeback"}, args...)...)
	}
	existed, owner, err := w.prepared(pexec(ctx, wbShPrepare, w.dir, w.name))
	if err != nil {
		return 0, false, err
	}
	user, group, perms := "0", "0", "0644"
	if m := ownerRe.FindStringSubmatch(owner); m != nil {
		user, group, perms = m[1], m[2], m[3]
		if len(perms) == 3 {
			perms = "0" + perms
		}
	}
	cleanup := func() {
		cctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		_, _ = pexec(cctx, wbShCleanup, w.dir, "", w.id)
	}
	nodeTmp := "/var/tmp/pk95-writeback-" + w.id
	defer func() {
		cctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		_ = run.RemoveFile(cctx, nodeTmp)
	}()
	if err := run.WriteFile(ctx, nodeTmp, w.data, 0o600); err != nil {
		return 0, false, fmt.Errorf("Übertragen auf %s fehlgeschlagen: %w", w.gst.g.Node, err)
	}
	ctTmp := guestJoin(w.dir, ".pk95-"+w.id+".tmp", false)
	if _, err := run.Run(ctx, "pct", "push", vmid, nodeTmp, ctTmp, "--user", user, "--group", group, "--perms", perms); err != nil {
		cleanup()
		return 0, false, fmt.Errorf("pct push in Container %s fehlgeschlagen: %w", vmid, err)
	}
	w.c.setWriteback(w.j, func(j *WritebackJob) { j.Written, j.Percent, j.Phase = int64(len(w.data)), 100, "verify" })
	k, err := w.finished(pexec(ctx, wbShFinish, w.finishArgs("-")...))
	if err != nil {
		cleanup()
		return 0, false, err
	}
	return k, existed, nil
}

// pruneWritebacks forgets finished jobs older than a day.
func (c *Core) pruneWritebacks() {
	c.writeback.mu.Lock()
	defer c.writeback.mu.Unlock()
	ids := make([]string, 0, len(c.writeback.jobs))
	for id, j := range c.writeback.jobs {
		if j.Ended > 0 && time.Since(time.Unix(j.Ended, 0)) > 24*time.Hour {
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)
	for _, id := range ids {
		delete(c.writeback.jobs, id)
	}
}
