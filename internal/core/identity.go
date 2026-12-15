package core

import (
	"os"
	"sync/atomic"
)

// Identity is the name and the addresses of the machine the appliance runs on.
type Identity struct {
	Hostname string
	IPs      []string // the first one is the primary address
	DNS      []string // its name servers
}

var identity atomic.Pointer[Identity]

// SetIdentity replaces what the program reads about its own machine: the public demo shows the
// sample appliance, not the server it runs on (nil = read it again).
func SetIdentity(i *Identity) { identity.Store(i) }

// Hostname is the name of this machine ("" when unknown).
func Hostname() string {
	if i := identity.Load(); i != nil {
		return i.Hostname
	}
	h, _ := os.Hostname()
	return h
}
