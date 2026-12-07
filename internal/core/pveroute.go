package core

import (
	"context"
	"errors"
	"net"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/prox"
)

// A Proxmox VE cluster is entered with one node. The appliance learns the other nodes from the
// cluster status, with the fingerprints of their certificates (asked over the pinned connection
// to the entered node, so nothing is trusted blindly). When the entered node does not answer,
// it carries on over the next node that does – the API token holds in the whole cluster – and
// goes back as soon as the entered node answers again.

// PVEPeer is another node of a cluster.
type PVEPeer struct {
	Node        string `json:"node"`
	Host        string `json:"host"`
	Port        int    `json:"port,omitempty"` // 0: the port of the connection
	Fingerprint string `json:"fingerprint"`
}

func (p PVEPeer) port(s PVECluster) int {
	switch {
	case p.Port != 0:
		return p.Port
	case s.Port != 0:
		return s.Port
	}
	return 8006
}

const (
	pvePeersEvery = time.Hour       // how often the nodes are learned again
	pveProbe      = 8 * time.Second // how long a node may take to answer before the next is tried
)

type pveRouteRuntime struct {
	mu  sync.Mutex
	via map[string]pveRoute // cluster id → node used instead of the entered one
}

type pveRoute struct {
	node  string
	why   string // why the entered node is not used
	since int64
}

// pveVia returns the node used instead of the entered one, if any.
func (c *Core) pveVia(s PVECluster) (PVEPeer, bool) {
	c.pveRoute.mu.Lock()
	r, ok := c.pveRoute.via[s.ID]
	c.pveRoute.mu.Unlock()
	if !ok {
		return PVEPeer{}, false
	}
	for _, p := range s.Peers {
		if p.Node == r.node {
			return p, true
		}
	}
	return PVEPeer{}, false
}

// PVERoute tells over which node a cluster is reached when it is not the entered one.
func (c *Core) PVERoute(id string) (node, why string, since int64) {
	c.pveRoute.mu.Lock()
	defer c.pveRoute.mu.Unlock()
	r := c.pveRoute.via[id]
	return r.node, r.why, r.since
}

// ResetPVERoute forgets the fallback (the connection was changed).
func (c *Core) ResetPVERoute(id string) {
	c.pveRoute.mu.Lock()
	delete(c.pveRoute.via, id)
	c.pveRoute.mu.Unlock()
}

func (c *Core) setPVERoute(s PVECluster, node, why string) {
	c.pveRoute.mu.Lock()
	if c.pveRoute.via == nil {
		c.pveRoute.via = map[string]pveRoute{}
	}
	old := c.pveRoute.via[s.ID]
	if node == "" {
		delete(c.pveRoute.via, s.ID)
	} else if old.node != node {
		c.pveRoute.via[s.ID] = pveRoute{node: node, why: why, since: time.Now().Unix()}
	} else {
		old.why = why
		c.pveRoute.via[s.ID] = old
	}
	c.pveRoute.mu.Unlock()
	switch {
	case node != "" && old.node != node:
		c.Event("warning", s.Name, "Proxmox VE über Knoten "+node,
			"Der eingetragene Knoten "+s.Host+" antwortet nicht ("+why+"). Die Appliance arbeitet über "+node+" weiter; die Sicherungsjobs laufen in Proxmox VE ohnehin auf jedem Knoten selbst.")
	case node == "" && old.node != "":
		c.Event("info", s.Name, "Proxmox VE wieder über "+s.Host, "Der eingetragene Knoten antwortet wieder.")
	}
}

// reachPVE asks the entered node and, if it does not answer, the other nodes in turn. An answer
// with an error (a wrong token, missing rights) is final: another node would say the same.
func (c *Core) reachPVE(ctx context.Context, s PVECluster) (*prox.PVE, prox.PVEVersion, error) {
	primary := c.PrimaryPVEClient(s)
	if len(s.Peers) == 0 {
		v, err := primary.Version(ctx)
		if err == nil {
			c.setPVERoute(s, "", "")
		}
		return primary, v, err
	}
	pctx, cancel := context.WithTimeout(ctx, pveProbe)
	v, err := primary.Version(pctx)
	cancel()
	var apiErr *prox.APIError
	if err == nil || errors.As(err, &apiErr) {
		if err == nil {
			c.setPVERoute(s, "", "")
		}
		return primary, v, err
	}
	// the node used last first, then the others
	peers := slices.Clone(s.Peers)
	if cur, ok := c.pveVia(s); ok {
		slices.SortStableFunc(peers, func(a, b PVEPeer) int {
			return boolRank(a.Node != cur.Node) - boolRank(b.Node != cur.Node)
		})
	}
	for _, p := range peers {
		cli := prox.NewPVE(p.Host, p.port(s), p.Fingerprint, s.TokenID, s.Secret)
		pctx, cancel := context.WithTimeout(ctx, pveProbe)
		pv, perr := cli.Version(pctx)
		cancel()
		if perr == nil {
			c.setPVERoute(s, p.Node, shortNetErr(err))
			return cli, pv, nil
		}
	}
	return primary, v, err
}

func boolRank(b bool) int {
	if b {
		return 1
	}
	return 0
}

// shortNetErr drops the host from "10.0.0.1 nicht erreichbar: dial tcp …: connection refused".
func shortNetErr(err error) string {
	s := err.Error()
	if i := strings.LastIndex(s, ": "); i >= 0 {
		s = s[i+2:]
	}
	return s
}

// learnPVEPeers reads the nodes of the cluster and the fingerprints of their certificates – only
// over the entered node, whose certificate is pinned. Nodes that cannot be asked right now
// (offline) keep what was learned before.
func (c *Core) learnPVEPeers(ctx context.Context, pve *prox.PVE, s PVECluster) {
	members, err := pve.ClusterStatus(ctx)
	if err != nil {
		return
	}
	peers := []PVEPeer{}
	names := map[string]bool{}
	for _, m := range members {
		if m.Type != "node" || m.Local == 1 {
			continue
		}
		names[m.Name] = true
		host, port := splitPeerAddr(m.IP)
		if c.PVEPeerAddr != nil {
			host, port = c.PVEPeerAddr(m.Name, m.IP)
		}
		if host == "" || (host == s.Host && (port == 0 || port == s.Port)) {
			continue
		}
		certs, err := pve.NodeCertificates(ctx, m.Name)
		if err != nil {
			continue
		}
		if fp := prox.ServedFingerprint(certs); fp != "" {
			peers = append(peers, PVEPeer{Node: m.Name, Host: host, Port: port, Fingerprint: fp})
		}
	}
	for _, old := range s.Peers {
		if names[old.Node] && !slices.ContainsFunc(peers, func(p PVEPeer) bool { return p.Node == old.Node }) {
			peers = append(peers, old)
		}
	}
	slices.SortFunc(peers, func(a, b PVEPeer) int { return strings.Compare(a.Node, b.Node) })
	cur, err := c.Cluster(s.ID)
	if err != nil || cur.Host != s.Host || cur.Port != s.Port {
		return // changed or deleted meanwhile
	}
	cur.Peers, cur.PeersAt = peers, time.Now().Unix()
	_ = c.St.Put(KindPVE, cur.ID, cur)
}

// splitPeerAddr reads the address of /cluster/status (an IP; the simulation adds a port).
func splitPeerAddr(a string) (string, int) {
	if h, p, err := net.SplitHostPort(a); err == nil {
		if n, err := strconv.Atoi(p); err == nil {
			return h, n
		}
	}
	return a, 0
}
