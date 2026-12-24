package web

import (
	"io/fs"
	"path"
	"regexp"
	"strings"
	"testing"
)

// ours returns the files of the web UI that are not part of the PK95 Design copy.
func ours(t *testing.T) map[string]string {
	t.Helper()
	files := map[string]string{}
	entries, err := fs.ReadDir(FS, ".")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if e.IsDir() {
			if e.Name() != "ui" {
				t.Errorf("folder %q: fonts, logos and drawings come from ui/", e.Name())
			}
			continue
		}
		b, err := fs.ReadFile(FS, e.Name())
		if err != nil {
			t.Fatal(err)
		}
		files[e.Name()] = string(b)
	}
	return files
}

func read(t *testing.T, name string) string {
	t.Helper()
	b, err := fs.ReadFile(FS, name)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

var (
	reHex     = regexp.MustCompile(`#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b`)
	reEntity  = regexp.MustCompile(`&#x?[0-9a-fA-F]+;`)
	reColour  = regexp.MustCompile(`\b(?:rgba?|hsla?|oklch)\(`)
	reVar     = regexp.MustCompile(`var\((--[\w-]+)`)
	reVarDef  = regexp.MustCompile(`(--[\w-]+)["']?\s*[:,]`)
	reClass   = regexp.MustCompile(`class="([^"$]*)`)
	rePkClass = regexp.MustCompile(`\bpk-[a-z][\w-]*`)
)

// The look comes from PK95 Design: colours only as its variables, no classes and no files of
// the kit used before.
func TestOnlyPK95Design(t *testing.T) {
	files := ours(t)
	ui := read(t, "ui/tokens.css") + read(t, "ui/components.css")
	defined := map[string]bool{}
	for _, m := range reVarDef.FindAllStringSubmatch(ui+files["proxbackup.css"], -1) {
		defined[m[1]] = true
	}
	for name, text := range files {
		if x := reHex.FindString(reEntity.ReplaceAllString(text, "")); x != "" {
			t.Errorf("%s: colour %s, use var(--pk-…)", name, x)
		}
		if x := reColour.FindString(text); x != "" {
			t.Errorf("%s: colour %s…), use var(--pk-…)", name, x)
		}
		if path.Ext(name) == ".css" {
			for _, m := range reVar.FindAllStringSubmatch(text, -1) {
				if strings.HasPrefix(m[1], "--pk-") && !defined[m[1]] {
					t.Errorf("%s: %s does not exist", name, m[1])
				}
			}
			continue
		}
		for _, m := range reClass.FindAllStringSubmatch(text, -1) {
			for _, c := range strings.Fields(m[1]) {
				if c != "pk" && !strings.HasPrefix(c, "pk-") && !strings.HasPrefix(c, "pb-") {
					t.Errorf("%s: class %q is neither from PK95 Design (pk-) nor ours (pb-)", name, c)
				}
			}
		}
	}
	for _, old := range []string{"style.css", "theme.js", "logo.svg", "pk95.css", "pk95.js", "icons.json"} {
		if _, ok := files[old]; ok {
			t.Errorf("%s belongs to the old kit", old)
		}
	}
	// classes of the old kit written outside class="…" (classList, querySelector, built names)
	reOld := regexp.MustCompile(`["'.](?:dlg-(?:head|body|foot|x|ic|title|text)|form-grid|form-error|callout|page-head|t-main|t-sub|table-wrap|radio-card|sheet-page|bar-btn|nav-link|run-panel)["' ]`)
	for name, text := range files {
		if path.Ext(name) == ".js" {
			if x := reOld.FindString(text); x != "" {
				t.Errorf("%s: %s is a class of the old kit", name, x)
			}
		}
	}
}

// What only bridged the change to PK95 Design is gone: the old dialog head, copy buttons and
// close buttons of the old dialogs.
func TestNoBridges(t *testing.T) {
	for name, text := range ours(t) {
		for _, x := range []string{"dlgHead", "bindCopy", "data-copy=", "data-close", "TRANSITIONAL"} {
			if strings.Contains(text, x) {
				t.Errorf("%s: %s is left over from the old kit", name, x)
			}
		}
	}
}

// Style attributes set only the values of bars and charts; everything else is a class (a strict
// Content-Security-Policy could forbid inline styles).
func TestNoStyleAttributes(t *testing.T) {
	re := regexp.MustCompile(`style="([^"]*)"`)
	for name, text := range ours(t) {
		for _, m := range re.FindAllStringSubmatch(text, -1) {
			for _, decl := range strings.Split(m[1], ";") {
				decl = strings.TrimSpace(decl)
				if decl != "" && !strings.HasPrefix(decl, "--pk-value:") && !strings.HasPrefix(decl, "--pk-series:") && !strings.HasPrefix(decl, "${") {
					t.Errorf("%s: style %q, use a class", name, decl)
				}
			}
		}
	}
}

// The copy of PK95 Design is complete and holds only the logo and the drawings of this app.
func TestDesignCopy(t *testing.T) {
	for _, f := range []string{"ui/pk95-ui.css", "ui/pk95-ui.js", "ui/tokens.css", "ui/components.css", "ui/fonts.css", "ui/theme.js", "ui/icons.svg",
		"ui/logos/proxbackup.svg", "ui/plans/proxbackup.svg", "ui/plans/proxbackup-dark.svg"} {
		if _, err := fs.Stat(FS, f); err != nil {
			t.Errorf("%s missing", f)
		}
	}
	for _, dir := range []string{"ui/logos", "ui/plans"} {
		entries, _ := fs.ReadDir(FS, dir)
		for _, e := range entries {
			if !strings.HasPrefix(e.Name(), "proxbackup") {
				t.Errorf("%s/%s belongs to another app", dir, e.Name())
			}
		}
	}
}

// Every class of the package that we write exists there: a typo or a class dropped by an update
// would go unnoticed.
func TestClassesExist(t *testing.T) {
	known := map[string]bool{}
	for _, c := range rePkClass.FindAllString(read(t, "ui/components.css")+read(t, "ui/pk95-ui.js"), -1) {
		known[c] = true
	}
	for name, text := range ours(t) {
		if path.Ext(name) == ".css" {
			continue
		}
		for _, m := range reClass.FindAllStringSubmatchIndex(text, -1) {
			words := strings.Fields(text[m[2]:m[3]])
			cut := m[3] < len(text) && text[m[3]] == '$' && !strings.HasSuffix(text[m[2]:m[3]], " ")
			for i, c := range words {
				if strings.HasPrefix(c, "pk-") && !known[c] && !(cut && i == len(words)-1) {
					t.Errorf("%s: %q is not in PK95 Design", name, c)
				}
			}
		}
	}
}

// index.html loads every script and style sheet, each with ?v= (replaced by the hash of all files).
func TestIndexLoadsEverything(t *testing.T) {
	index := read(t, "index.html")
	for name := range ours(t) {
		if name != "index.html" && !strings.Contains(index, `"/`+name+`?v=0"`) {
			t.Errorf("index.html does not load %s?v=0", name)
		}
	}
	for _, m := range regexp.MustCompile(`(?:src|href)="(/[^"]+\.(?:js|css)[^"]*)"`).FindAllStringSubmatch(index, -1) {
		file, ok := strings.CutSuffix(m[1], "?v=0")
		if _, err := fs.Stat(FS, strings.TrimPrefix(file, "/")); err != nil || !ok {
			t.Errorf("%s: missing, or without ?v=0", m[1])
		}
	}
}
