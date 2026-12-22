package fake

import (
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"time"

	"pk95proxbackup/internal/outbound"
	"pk95proxbackup/internal/prox"
)

// Simulated SMART values, GitHub releases and configuration backups for the demo and tests.

// SmartATA builds the PBS answer of /disks/smart for an ATA disk.
func SmartATA(status string, reallocated, pending, hours, temp int) map[string]any {
	attr := func(id int, name string, v int) map[string]any {
		return map[string]any{"id": id, "name": name, "value": strconv.Itoa(v), "raw": strconv.Itoa(v), "normalized": 100, "worst": 100, "threshold": 10}
	}
	return map[string]any{"status": status, "attributes": []map[string]any{
		attr(5, "Reallocated_Sector_Ct", reallocated), attr(9, "Power_On_Hours", hours),
		{"id": 194, "name": "Temperature_Celsius", "value": strconv.Itoa(temp) + " (Min/Max 18/45)", "raw": strconv.Itoa(temp) + " (Min/Max 18/45)", "normalized": 64},
		attr(197, "Current_Pending_Sector", pending), attr(198, "Offline_Uncorrectable", 0),
	}}
}

// SetSmart sets the SMART answer for a disk (not set = SMART not available).
func (p *PBS) SetSmart(disk string, v map[string]any) {
	p.mu.Lock()
	p.smart[disk] = v
	p.mu.Unlock()
}

func (p *PBS) serveSmart(w http.ResponseWriter, disk string) {
	v, ok := p.smart[disk]
	if !ok {
		data(w, map[string]any{"status": "unknown", "attributes": []any{}})
		return
	}
	data(w, v)
}

// AddBlob stores a backup that consists of one file (as proxmox-backup-client does with
// "name.conf:path") in the root namespace.
func (p *PBS) AddBlob(st, typ, id string, t int64, file string, b []byte) bool {
	return p.AddBlobNS(st, "", typ, id, t, file, b)
}

// AddBlobNS is AddBlob for a namespace ("" = the root namespace).
func (p *PBS) AddBlobNS(st, ns, typ, id string, t int64, file string, b []byte) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	s := p.stores[st]
	if s == nil || !s.mounted {
		return false
	}
	s.snaps = append(s.snaps, prox.Snapshot{NS: ns, Type: typ, ID: id, Time: t, Size: int64(len(b)), Owner: "root@pam!pk95proxbackup"})
	p.blobs[blobKey(st, ns, typ, id, strconv.FormatInt(t, 10), file)] = b
	return true
}

// UploadBlob stores a backup of one file like proxmox-backup-client does: the namespace must
// exist, and like PBS it refuses a backup time that is not newer than the last one of the group
// and a group that belongs to someone else.
func (p *PBS) UploadBlob(st, ns, owner, typ, id string, t int64, file string, b []byte) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	s := p.stores[st]
	if s == nil || !s.mounted {
		return fmt.Errorf("datastore '%s' is not available", st)
	}
	if !slices.Contains(storeNamespaces(s), ns) {
		return fmt.Errorf("namespace '%s' does not exist", ns)
	}
	for _, sn := range s.snaps {
		if sn.NS != ns || sn.Type != typ || sn.ID != id {
			continue
		}
		if sn.Owner != owner {
			return fmt.Errorf("backup owner check failed (%s != %s)", owner, sn.Owner)
		}
		if sn.Time >= t {
			return fmt.Errorf("backup timestamp is older than last backup")
		}
	}
	s.snaps = append(s.snaps, prox.Snapshot{NS: ns, Type: typ, ID: id, Time: t, Size: int64(len(b)), Owner: owner})
	p.blobs[blobKey(st, ns, typ, id, strconv.FormatInt(t, 10), file)] = b
	return nil
}

// SetOwner hands a group of a namespace to another owner (for tests).
func (p *PBS) SetOwner(st, ns, typ, id, owner string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if s := p.stores[st]; s != nil {
		for i := range s.snaps {
			if sn := s.snaps[i]; sn.NS == ns && sn.Type == typ && sn.ID == id {
				s.snaps[i].Owner = owner
			}
		}
	}
}

func blobKey(st, ns, typ, id, t, file string) string {
	if ns != "" {
		st += "/" + ns + ":"
	}
	return st + "/" + typ + "/" + id + "/" + t + "/" + file
}

func (p *PBS) blob(st, ns, typ, id, t, file string) ([]byte, bool) {
	b, ok := p.blobs[blobKey(st, ns, typ, id, t, file)]
	return b, ok
}

// NodeDisk is a disk of a simulated Proxmox VE node with its SMART answer.
type NodeDisk struct {
	Disk  prox.NodeDisk
	Smart map[string]any
}

// AddNodeDisk adds a physical disk to a node.
func (p *PVE) AddNodeDisk(node string, d prox.NodeDisk, smart map[string]any) {
	p.mu.Lock()
	if p.disks == nil {
		p.disks = map[string][]NodeDisk{}
	}
	p.disks[node] = append(p.disks[node], NodeDisk{Disk: d, Smart: smart})
	p.mu.Unlock()
}

// SetNodeSmart changes the SMART answer of a node disk.
func (p *PVE) SetNodeSmart(node, dev string, smart map[string]any) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for i, d := range p.disks[node] {
		if d.Disk.DevPath == dev {
			p.disks[node][i].Smart = smart
		}
	}
}

func (p *PVE) serveDisks(w http.ResponseWriter, node string) {
	out := []prox.NodeDisk{}
	for _, d := range p.disks[node] {
		out = append(out, d.Disk)
	}
	data(w, out)
}

func (p *PVE) serveSmart(w http.ResponseWriter, node, dev string) {
	for _, d := range p.disks[node] {
		if d.Disk.DevPath == dev {
			data(w, d.Smart)
			return
		}
	}
	apiErr(w, 400, "no such disk")
}

// PVESmartATA builds the PVE answer of /disks/smart for an ATA disk.
func PVESmartATA(reallocated, pending, hours, temp int) map[string]any {
	attr := func(id int, name string, v int) map[string]any {
		return map[string]any{"id": strconv.Itoa(id), "name": name, "value": 100, "worst": 100, "threshold": 10, "raw": strconv.Itoa(v), "flags": "PO--CK"}
	}
	return map[string]any{"health": "PASSED", "type": "ata", "attributes": []map[string]any{
		attr(5, "Reallocated_Sector_Ct", reallocated), attr(9, "Power_On_Hours", hours), attr(194, "Temperature_Celsius", temp),
		attr(197, "Current_Pending_Sector", pending), attr(198, "Offline_Uncorrectable", 0),
	}}
}

// PVESmartNVMe builds the PVE answer of /disks/smart for an NVMe disk (smartctl text).
func PVESmartNVMe(used, mediaErrors, hours, temp int) map[string]any {
	return map[string]any{"health": "PASSED", "type": "text", "text": "SMART/Health Information (NVMe Log 0x02)\n" +
		"Critical Warning:                   0x00\n" +
		"Temperature:                        " + strconv.Itoa(temp) + " Celsius\n" +
		"Available Spare:                    100%\n" +
		"Percentage Used:                    " + strconv.Itoa(used) + "%\n" +
		"Power On Hours:                     " + strconv.Itoa(hours) + "\n" +
		"Media and Data Integrity Errors:    " + strconv.Itoa(mediaErrors) + "\n"}
}

// GitHub simulates the releases of the project: the newest one is Version.
type GitHub struct {
	*httptest.Server
	Version string
	Page    string // address of the project shown to people ("": this server)
	Binary  []byte
	BadSum  bool // SHA256SUMS does not match the binary
}

// NewGitHub starts the simulated release server.
func NewGitHub(version string) *GitHub {
	g := &GitHub{Version: version, Binary: []byte("#!/bin/sh\necho " + version + "\n")}
	g.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tag := "v" + g.Version
		switch {
		case strings.HasSuffix(r.URL.Path, "/releases/latest"):
			w.Header().Set("Content-Type", "application/json")
			page := g.URL
			if g.Page != "" {
				page = g.Page
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"tag_name": tag, "html_url": page + "/releases/tag/" + tag,
				"published_at": time.Now().Add(-26 * time.Hour).UTC().Format(time.RFC3339),
				"body":         "## Neu\n- Festplatten werden per SMART überwacht\n- Update per Klick\n- Die Konfiguration der Appliance wird täglich gesichert"})
		case strings.HasSuffix(r.URL.Path, "/releases/download/"+tag+"/SHA256SUMS"):
			sum := sha256.Sum256(g.Binary)
			if g.BadSum {
				sum = sha256.Sum256([]byte("something else"))
			}
			h := hex.EncodeToString(sum[:])
			_, _ = w.Write([]byte(h + "  pk95proxbackup-linux-amd64\n" + h + "  pk95proxbackup-linux-arm64\n"))
		case strings.Contains(r.URL.Path, "/releases/download/"+tag+"/pk95proxbackup-linux-"):
			_, _ = w.Write(g.Binary)
		default:
			http.NotFound(w, r)
		}
	}))
	return g
}

// NextMinor returns the version after v ("1.4.0" → "1.5.0").
func NextMinor(v string) string {
	parts := strings.Split(strings.TrimPrefix(v, "v"), ".")
	if len(parts) < 2 {
		return "9.9.0"
	}
	maj, _ := strconv.Atoi(parts[0])
	min, _ := strconv.Atoi(parts[1])
	return strconv.Itoa(maj) + "." + strconv.Itoa(min+1) + ".0"
}

// scanRemote connects to another simulated server the way PBS does for /config/remote/…/scan.
func scanRemote(rm prox.Remote, password string) ([]map[string]string, error) {
	port := rm.Port
	if port == 0 {
		port = 8007
	}
	req, _ := http.NewRequest(http.MethodGet, "https://"+net.JoinHostPort(rm.Host, strconv.Itoa(port))+"/api2/json/config/datastore", nil)
	req.Header.Set("Authorization", "PBSAPIToken="+rm.AuthID+":"+password)
	cl := &http.Client{Timeout: 3 * time.Second, Transport: &http.Transport{DialContext: outbound.DialContext(3 * time.Second), TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}}
	resp, err := cl.Do(req)
	if err != nil {
		return nil, fmt.Errorf("error trying to connect: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized {
		return nil, errors.New("authentication failed (401)")
	}
	var out struct {
		Data []prox.DatastoreConfig `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	stores := []map[string]string{}
	for _, d := range out.Data {
		stores = append(stores, map[string]string{"store": d.Name})
	}
	return stores, nil
}
