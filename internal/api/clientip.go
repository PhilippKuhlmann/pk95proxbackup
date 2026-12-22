package api

import (
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// ParseProxies reads PK95_TRUSTED_PROXIES: addresses or networks separated by commas.
func ParseProxies(list string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, e := range strings.Split(list, ",") {
		if e = strings.TrimSpace(e); e == "" {
			continue
		}
		if a, err := netip.ParseAddr(e); err == nil {
			a = a.Unmap().WithZone("")
			out = append(out, netip.PrefixFrom(a, a.BitLen()))
			continue
		}
		p, err := netip.ParsePrefix(e)
		if err != nil {
			return nil, fmt.Errorf("„%s“ ist keine IP-Adresse und kein Netz (z. B. 192.0.2.10 oder 192.0.2.0/24)", e)
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

// trusted reports whether a is a reverse proxy whose X-Forwarded-For counts. In the public demo
// the settings are sample data, there only PK95_TRUSTED_PROXIES counts.
func (s *Server) trusted(a netip.Addr) bool {
	for _, p := range s.Proxies {
		if p.Contains(a) {
			return true
		}
	}
	return !s.Demo && s.C.TrustsProxy(a.String())
}

// FromTrustedProxy reports a request whose peer is a trusted reverse proxy.
func (s *Server) FromTrustedProxy(r *http.Request) bool {
	peer, err := netip.ParseAddr(remoteIP(r))
	return err == nil && s.trusted(peer.Unmap())
}

func remoteIP(r *http.Request) string {
	h, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return h
}

// clientIP is the address of the caller: the peer, unless the peer is a trusted reverse proxy.
// Then it is the rightmost address in X-Forwarded-For that is not a trusted proxy itself;
// everything left of it can be forged. Without one (no header, an invalid entry) it is the peer.
func (s *Server) clientIP(r *http.Request) string {
	host := remoteIP(r)
	peer, err := netip.ParseAddr(host)
	if err != nil || !s.trusted(peer.Unmap()) {
		return host // anyone can set the header
	}
	// All header lines: a proxy may add its own line after one the caller sent.
	hops := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(hops) - 1; i >= 0; i-- {
		hop, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
		if err != nil {
			break
		}
		if hop = hop.Unmap(); !s.trusted(hop) {
			return hop.String()
		}
	}
	return host
}

// limitKey is what the sign-in limit counts for an address. An IPv6 caller counts by /64:
// they can usually pick any address in it, on the LAN (SLAAC) as well as on the internet.
func (s *Server) limitKey(ip string) string {
	if a, err := netip.ParseAddr(ip); err == nil && a.Is6() && !a.Is4In6() {
		if p, err := a.WithZone("").Prefix(64); err == nil {
			return p.String()
		}
	}
	return ip
}

// overHTTPS reports whether the browser came by HTTPS: to this server or to a trusted proxy.
func (s *Server) overHTTPS(r *http.Request) bool {
	if s.Secure {
		return true
	}
	peer, err := netip.ParseAddr(remoteIP(r))
	return err == nil && strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") && s.trusted(peer.Unmap())
}
