// Package web holds the web UI (vanilla JS single page app), embedded into the binary.
package web

import "embed"

// FS contains the web UI: ui is an unchanged copy of the PK95 Design package (only the logo and
// the drawings of this app kept), everything else is ours. helpers.js comes from PK95 Zentrale.
//
//go:embed index.html helpers.js app.js overview.js servers.js storage.js guests.js jobs.js settings.js proxbackup.css ui
var FS embed.FS
