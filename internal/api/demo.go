package api

import (
	"errors"
	"net/http"

	"pk95proxbackup/internal/store"
)

// The public demo (PK95_DEMO=1): every visitor signs in with the same account and may look at
// everything. Nobody may change what the next one sees, so all requests pass demoAllows first.

// Sign-in of the public demo, shown on the login page.
const (
	DemoUser     = "demo"
	DemoPassword = "pk95-demo-2026"

	demoClientIP = "192.168.10.121" // what the settings show as the caller's address
)

var errDemo = errors.New("In der Demo nicht möglich.")

// demoOpen are the routes that work in the public demo. Everything else is locked, also a
// route added later: it only opens by a line here, after a look at what it does. Left out on
// purpose are the reads that hand out secrets or files of a backup: GET /api/enckeys/{key},
// GET /api/enckeys/{key}/paper, GET /api/selfbackup/download and GET /api/restore/download; also
// GET /api/microsoft/wait, which only follows a sign-in that is locked here.
var demoOpen = map[string]bool{
	// sign in and out
	"GET /api/session": true, "POST /api/login": true, "POST /api/logout": true,

	// previews: they calculate with the values sent and store nothing
	"POST /api/restoretests/schedule":                     true,
	"POST /api/rotations/space":                           true,
	"POST /api/pbs/{id}/datastores/{store}/prune-preview": true,
	"GET /api/zeitplan/preview":                           true,
	"GET /api/settings/preview":                           true,

	// pages
	"GET /api/status": true, "GET /api/apitokens": true,
	"GET /api/users": true, "GET /api/audit": true, "GET /api/account/totp": true, "GET /api/account/passkeys": true,
	"GET /api/overview": true, "GET /api/overview/jobs": true, "GET /api/overview/next": true,
	"GET /api/zeitplan": true, "GET /api/zeitplan/vorschlag": true,
	"GET /api/proof": true, "GET /api/tasks": true, "GET /api/events": true, "GET /api/running": true, "GET /api/system": true, "GET /api/settings": true,
	"GET /api/health": true, "GET /api/health/replace": true, "GET /api/update": true,
	"GET /api/handbook": true, "GET /api/handbook/document": true, "GET /api/network": true, "GET /api/hostbackup": true,
	"GET /api/selfbackup": true, "GET /api/selfbackup/targets": true, "GET /api/selfbackup/found": true,
	"GET /api/localpbs": true, "GET /api/localpbs/removal": true,
	"GET /api/report/monthly": true, "GET /api/report/monthly.pdf": true, "GET /api/report/monthly/logo": true, "GET /api/report/monthly/settings": true,
	"GET /api/serverhealth": true, "GET /api/sysupdates": true, "GET /api/anomalies": true, "GET /api/anomalies/rules": true, "GET /api/protect": true, "GET /api/tasks/log": true,
	"GET /api/pbs": true, "GET /api/pbs/{id}/upgrade": true, "GET /api/pbs/{id}/disks": true, "GET /api/pbs/{id}/s3": true,
	"GET /api/pbs/{id}/traffic": true, "GET /api/pbs/{id}/sync": true, "GET /api/pbs/{id}/foreign": true, "GET /api/pbs/{id}/foreign/scan": true,
	"GET /api/pbs/{id}/datastores": true, "GET /api/pbs/{id}/datastores/{store}/space": true,
	"GET /api/pbs/{id}/datastores/{store}/grow": true, "GET /api/pbs/{id}/datastores/{store}/snapshots": true,
	"GET /api/pbs/{id}/datastores/{store}/namespaces": true,
	"GET /api/pve": true, "GET /api/pve/{id}/storages": true, "GET /api/pve/{id}/jobs": true, "GET /api/pve/{id}/mail": true,
	"GET /api/pve/{id}/nodes/{node}/storages": true, "GET /api/pve/{id}/nodes/{node}/bridges": true,
	"GET /api/enckeys": true, "GET /api/guests": true, "GET /api/guests/snapshots": true, "GET /api/guests/backups": true, "GET /api/rto": true,
	"GET /api/restore/files": true, "GET /api/restore/disk/{id}": true, "GET /api/restore/sources": true, "GET /api/restore/source": true,
	// writing a file back: the check of the guest and the job state (the write itself stays locked)
	"GET /api/restore/writeback": true, "GET /api/restore/writeback/{id}": true,
	"GET /api/restoretests": true, "GET /api/restoretests/screenshot": true, "GET /api/restoretests/report": true,
	"GET /api/disaster": true, "GET /api/disaster/guests": true, "GET /api/shares": true, "GET /api/passthrough": true,
	"GET /api/maintenance": true, "GET /api/maintenance/plans": true,
	"GET /api/rotations": true, "GET /api/rotations/{id}/space": true, "GET /api/archives": true,
	"GET /api/linuxservers": true, "GET /api/linuxservers/preset/{pbs}": true,
}

// demoAllows is the one lock in front of all routes of the public demo.
func (s *Server) demoAllows(r *http.Request) bool {
	_, pattern := s.mux.Handler(r)
	if pattern == "/" { // the pages themselves
		return r.Method == http.MethodGet || r.Method == http.MethodHead
	}
	return demoOpen[pattern]
}

// addAudit writes to the audit log. Not in the public demo: every visitor reads it there, and
// would find the addresses of the others and whatever they typed as user name.
func (s *Server) addAudit(e store.AuditEntry) {
	if s.Demo {
		return
	}
	_ = s.C.St.AddAudit(e)
}
