package api

import (
	"crypto/sha256"
	"encoding/base64"
)

// The documents (handbook, reports, proof, paper key) have a print button. Its script is the
// only one they run: it is allowed by its hash, so text from a backup server or a guest that
// ends up in a document can never run as a script.

// printJS binds the buttons marked data-print.
const printJS = `document.addEventListener("DOMContentLoaded",function(){document.querySelectorAll("[data-print]").forEach(function(b){b.addEventListener("click",function(){window.print()})})})`

// printScript is the script element for the templates (template text, not escaped).
const printScript = `<script>` + printJS + `</script>`

// docCSP is the Content-Security-Policy of the documents.
var docCSP = func() string {
	h := sha256.Sum256([]byte(printJS))
	return "default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'sha256-" + base64.StdEncoding.EncodeToString(h[:]) + "'; base-uri 'none'; form-action 'none'"
}()
