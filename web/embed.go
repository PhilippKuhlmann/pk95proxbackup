// Package web holds the web UI (vanilla JS single page app), embedded into the binary.
package web

import "embed"

// FS contains index.html, app.js and the pages (overview.js … settings.js), style.css, theme.js, the logo, the fonts and the pictures of
// the sign-in page (plans, copied unchanged from PK95 Core: ui-kit/dist/plans).
//
//go:embed index.html app.js overview.js servers.js storage.js guests.js jobs.js settings.js style.css theme.js logo.svg fonts plans
var FS embed.FS
