// PK95 ProxBackup web UI: single page app (vanilla JS) on top of PK95 Design (ui/) and helpers.js.
// This file: labels, API, sign-in and its end, frame with maintenance mode and running tasks,
// navigation and routing. The pages are in overview.js, servers.js, storage.js, guests.js,
// jobs.js and settings.js.
"use strict";

// The appliance kept the theme under its own key before PK95 Design ("pk95pb-theme").
try {
  const old = localStorage.getItem("pk95pb-theme");
  if (old && !localStorage.getItem("color-theme")) { localStorage.setItem("color-theme", old); window.pk95ApplyTheme(); }
  localStorage.removeItem("pk95pb-theme");
} catch (e) { /* storage locked */ }

// ---------- small helpers of this app ----------
// shq quotes a value for a POSIX shell (copy-paste commands).
const shq = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// hmOf: "08:30"; dayShortOf: "Sa., 05.12." – both take unix seconds or a Date.
const asDate = (t) => (t instanceof Date ? t : new Date(t * 1000));
const hmOf = (t) => { const d = asDate(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const dayShortOf = (t) => asDate(t).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
const fmtSecs = (n) => fmtDur(1, 1 + n) || "0 s";
const NONE = '<span class="pk-muted">—</span>';

// taskPill: the state of a task of Proxmox VE, a Backup Server or the appliance.
function taskPill(t) {
  if (!t.endtime) return pill("Wird ausgeführt", "blue", false, true);
  if (t.status === "OK") return pill("Erfolgreich", "green");
  if (t.harmless) return pill("Ohne Befund", "green");
  if ((t.status || "").startsWith("WARNINGS")) return pill("Warnung", "yellow");
  return pill("Fehlgeschlagen", "red");
}
const TASK_LABELS = {
  vzdump: "Sicherung", backup: "Sicherung", syncjob: "Kopierjob", verify: "Prüfung", verificationjob: "Prüfjob",
  verify_snapshot: "Prüfung", verify_group: "Prüfung", garbage_collection: "Speicher freigeben", prune: "Aufräumen",
  prunejob: "Aufräumjob", qmrestore: "Wiederherstellung VM", vzrestore: "Wiederherstellung CT", reader: "Lesezugriff",
  "mount-device": "Platte einhängen", "unmount-device": "Platte aushängen", "create-datastore": "Datastore anlegen",
  "delete-datastore": "Datastore löschen", dircreate: "Platte vorbereiten", wipedisk: "Platte löschen",
  aptupdate: "Paketlisten laden", srvreload: "Dienste neu laden",
};
const taskLabel = (t) => TASK_LABELS[t] || t;

// ---------- weekdays (1 = Monday … 7 = Sunday) ----------
const DAY_SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const DAY_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
// dayOptions: select options [[1, "Montag"], …, [7, "Sonntag"]].
const dayOptions = () => DAY_LONG.map((n, i) => [i + 1, n]);
// dayPick renders the weekday checkboxes in a row with the given days ticked; pickedDays reads them back.
// MISSING BLOCK (checkboxes in a row): .pb-days in proxbackup.css.
const dayPick = (selected, attrs = "") => `<div class="pb-days" role="group" aria-label="Wochentage"${attrs ? " " + attrs : ""}>${DAY_SHORT.map((l, i) => `<label class="pk-check"><input type="checkbox" value="${i + 1}" ${(selected || []).includes(i + 1) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`;
const pickedDays = (root) => qsa(".pb-days input:checked", root).map((c) => Number(c.value));

// guestKind: "CT", "VM" or "Host" for the type of a backup ("ct", "vm", "host") or a PVE guest ("lxc", "qemu").
const guestKind = (t) => (t === "ct" || t === "lxc" ? "CT" : t === "vm" || t === "qemu" ? "VM" : "Host");

// ---------- retention ----------
const KEEP_RULES = [["last", "letzte", "letzte"], ["daily", "tägl.", "tägliche"], ["weekly", "wöch.", "wöchentliche"], ["monthly", "monatl.", "monatliche"], ["yearly", "jährl.", "jährliche"]];
// keepParts lists the rules that keep something, e.g. ["7 tägl.", "4 wöch."]. pbs: the keys of a
// PBS job ("keep-daily") with short words; otherwise the keys of a rotation set ("keep_daily").
const keepParts = (x, pbs) => KEEP_RULES.map(([k, short, long]) => [x[(pbs ? "keep-" : "keep_") + k], pbs ? short : long])
  .filter(([n]) => n > 0).map(([n, l]) => `${n} ${l}`);
// keepText: the retention of a PBS prune job ("7 tägl. · 4 wöch.").
const keepText = (j) => (j ? keepParts(j, true).join(" · ") : "");
// diskKeepText: what the retention leaves on each disk ("7 tägliche, 4 wöchentliche").
const diskKeepText = (x) => keepParts(x, false).join(", ") || "alle Stände";
// onlyNewest: a set (or its form values) copies only the newest backup and keeps just that one.
const onlyNewest = (x) => Number(x.transfer_last) === 1 && Number(x.keep_last) === 1 && !Number(x.keep_daily) && !Number(x.keep_weekly) && !Number(x.keep_monthly);

// ---------- state ----------
const state = { user: null, role: "admin", totpRequired: false, setup: false, version: "", expired: false, lost: false, maxWarned: false, ov: null, servers: [], clusters: [] };
let pageTimer = null, pageTick = null;
let pageToken = 0;

// ---------- roles ----------
// The server decides what an account may do (routeRole in internal/api/users.go). Here the UI only
// leaves out what would be refused.
const ROLE_NAMES = { admin: "Administrator", operator: "Bediener", files: "Dateien wiederherstellen", viewer: "Nur lesen" };
const ROLE_RANK = { viewer: 1, files: 2, operator: 3, admin: 4 };
const can = (role) => (ROLE_RANK[state.role] || 1) >= ROLE_RANK[role];
// The role for customers sees only what it needs.
const FILES_NAV = ["/", "/wiederherstellen", "/einstellungen"];

// ---------- API ----------
const AWAY = "Die Appliance ist gerade nicht erreichbar.";
async function api(method, path, body, headers = {}) {
  const opt = { method, headers: { "X-PK95": "1", ...(personActive() ? { "X-PK95-Active": "1" } : {}), ...headers }, credentials: "same-origin" };
  if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, opt); } catch (e) {
    pk95ui.checkConnection();
    throw Object.assign(new Error(method === "GET" ? AWAY : `${AWAY} Deine Eingaben bleiben stehen, versuch es gleich noch einmal.`), { network: true });
  }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (res.status === 401 && !path.startsWith("/api/login") && !path.startsWith("/api/setup") && !path.startsWith("/api/account/confirm")) {
    if (state.user) sessionEnded();
    throw Object.assign(new Error(state.lost ? "Du bist abgemeldet. Melde dich neu an, dann speichere noch einmal." : data.error || "Bitte anmelden."), { status: 401 });
  }
  if (res.status === 403 && data.totp_required && !state.totpRequired) { state.totpRequired = true; go("/einstellungen/konto"); }
  if (!res.ok) throw apiError(res, data);
  return data;
}
// apiError is the error for a failed answer. In the public demo a locked request answers 403:
// that is said once, here, as a toast, so showErrors and toastErr leave it out (demo).
function apiError(res, data, text) {
  const err = Object.assign(new Error(data.error || text || `Fehler ${res.status}`), { fields: data.fields || null, status: res.status, data });
  if (state.demo && res.status === 403) { demoToast(); err.demo = true; }
  return err;
}
let demoToastAt = 0;
function demoToast() {
  if (Date.now() - demoToastAt < 4000) return; // one is enough, however often somebody clicks
  demoToastAt = Date.now();
  toast("In der Demo nicht möglich.", "error");
}
const GET = (p) => api("GET", p);
const POST = (p, b, h) => api("POST", p, b ?? {}, h);
const PUT = (p, b) => api("PUT", p, b ?? {});
const DEL = (p, h) => api("DELETE", p, undefined, h);
// confirmHeader is the header a delete route wants after askPassword.
const confirmHeader = (token) => ({ "X-PK95-Confirm": token });

// upload posts a form with files (multipart) and returns the JSON answer like api().
async function upload(path, fd) {
  let res;
  try { res = await fetch(path, { method: "POST", headers: { "X-PK95": "1" }, credentials: "same-origin", body: fd }); }
  catch (e) { pk95ui.checkConnection(); throw Object.assign(new Error(`${AWAY} Deine Eingaben bleiben stehen, versuch es gleich noch einmal.`), { network: true }); }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (!res.ok) throw apiError(res, data);
  return data;
}

// waitForRestart shows a note that cannot be closed while the appliance restarts and reloads the
// page once it answers again (with wantVersion, or after it was down; mustGoDown gives a slow
// shutdown up to a minute to begin).
async function waitForRestart(title, wantVersion, mustGoDown) {
  const d = document.createElement("dialog");
  d.className = "pk-dialog";
  d.setAttribute("aria-label", title);
  d.innerHTML = `<div class="pk-dialog__head"><h2 class="pk-dialog__title">${esc(title)}</h2></div>
    <div class="pk-dialog__body"><div class="pk-actions" role="status"><span class="pk-spinner"></span> Die Seite lädt neu, sobald die Appliance wieder antwortet. Das dauert meist unter einer Minute.</div></div>`;
  document.body.append(d);
  d.showModal();
  const t0 = Date.now();
  let down = false;
  while (Date.now() - t0 < 240000) {
    await sleep(2000);
    try {
      const r = await fetch("/api/session", { credentials: "same-origin", cache: "no-store" });
      const s = await r.json();
      if (wantVersion ? s.version === wantVersion : down || Date.now() - t0 > (mustGoDown ? 60000 : 10000)) break;
    } catch (e) { down = true; }
  }
  location.reload();
}

// ---------- end of a sign-in ----------
// A sign-in ends after a time without use (and at the latest after a maximum duration). The
// pages refresh themselves; only requests shortly after a click, key or scroll of the person
// carry X-PK95-Active and count as use.
let lastInput = Date.now();
for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
function personActive() { return Date.now() - lastInput < 60000; }
const SESSION_WARN = 120; // s before the end
let sessionDlg = null;

// sessionEnded shows the sign-in. With unsaved input the page stays and says so instead: after a
// sign-in in another tab it goes on here, see checkSession.
function sessionEnded() {
  if (sessionDlg) sessionDlg.close();
  if (unsaved()) {
    state.lost = true;
    const box = qsa("dialog[open] .pk-dialog__body").pop() || qs("#page");
    if (box && !qs("[data-lost]", box)) {
      box.insertAdjacentHTML("afterbegin", `<div data-lost>${callout("red", "Du bist abgemeldet", "Deine Eingaben bleiben stehen. Melde dich in einem neuen Tab an und speichere dann hier.", `<a class="pk-btn pk-btn--plain" href="/" target="_blank">Neu anmelden</a>`)}</div>`);
      box.firstElementChild.scrollIntoView({ block: "nearest" });
    }
    return;
  }
  state.user = null; state.expired = true; state.lost = false;
  qsa("dialog[open]").forEach((d) => d.close());
  render();
}
async function checkSession() {
  if (!state.user) return;
  let s;
  try { s = await GET("/api/session"); } catch (e) { return; } // appliance away: the next round asks again
  if (!state.user) return;
  if (!s.user) return sessionEnded();
  if (state.lost) {
    state.lost = false;
    qsa("[data-lost]").forEach((x) => x.remove());
    if (s.user !== state.user || s.role !== state.role) { // somebody else signed in meanwhile
      state.user = s.user; state.role = s.role || "admin";
      if (!unsaved()) return render(true);
    }
  }
  const ss = s.session;
  if (!ss) return;
  if (ss.left > SESSION_WARN) { if (sessionDlg) sessionDlg.close(); }
  else if (!ss.max || !state.maxWarned) sessionWarning(ss);
}
setInterval(checkSession, 30000);
addEventListener("focus", () => { if (state.lost) checkSession(); }); // back from the tab with the sign-in
document.addEventListener("visibilitychange", () => { // e.g. the computer wakes up
  if (document.hidden) return;
  checkSession();
  if (pageTick) pageTick();
});
function sessionWarning(ss) {
  const end = Date.now() + ss.left * 1000;
  if (sessionDlg) { sessionDlg.dataset.end = end; return; }
  if (ss.max) state.maxWarned = true;
  const idle = ss.idle_minutes;
  const why = ss.max ? "Eine Anmeldung gilt nur begrenzt lange." : `Nach ${idle === 60 ? "einer Stunde" : idle > 60 ? fmtNum(idle / 60, 1) + " Stunden" : idle + " Minuten"} ohne Benutzung endet die Anmeldung.`;
  const d = sessionDlg = openDialog(dialogHTML({
    title: ss.max ? "Anmeldung endet bald" : "Abmeldung wegen Inaktivität",
    body: `<p>${why} Abmeldung in <b class="pk-mono" data-left></b>.</p>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-out>Jetzt abmelden</button><button class="pk-btn" type="button" data-stay>${ss.max ? "Verstanden" : "Angemeldet bleiben"}</button>`,
  }));
  d.dataset.end = end;
  const out = qs("[data-left]", d);
  const tick = () => {
    const left = Math.max(0, Math.ceil((Number(d.dataset.end) - Date.now()) / 1000));
    out.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left === 0) { clearInterval(timer); setTimeout(checkSession, 1000); }
  };
  const timer = setInterval(tick, 1000);
  tick();
  // closing it in any way is a click or key of the person: the check renews the sign-in
  d.addEventListener("close", () => { clearInterval(timer); sessionDlg = null; lastInput = Date.now(); checkSession(); });
  qs("[data-stay]", d).onclick = () => d.close();
  qs("[data-out]", d).onclick = () => { d.close(); signOut(); };
  qs("[data-stay]", d).focus();
}
async function signOut() {
  if (!(await mayLeave())) return;
  state.user = null; // first: a check running meanwhile must not call it expired
  await POST("/api/logout").catch(() => {});
  render();
}

// ---------- dialogs of this app ----------
// askPassword asks for the own password once more before deleting backups and returns a token
// for one delete request (null when cancelled). A wrong password keeps the dialog open.
function askPassword({ title, text = "", button = "Löschen" }) {
  return new Promise((resolve) => {
    let token = null;
    const d = formDialog({
      title, text, tone: "red", button, cls: "",
      fields: [{ name: "password", label: "Zur Bestätigung dein Passwort", type: "password", autocomplete: "current-password", required: true }],
      submit: async (v) => {
        if (!v.password) throw Object.assign(new Error("Bitte dein Passwort eingeben."), { fields: { password: "Bitte dein Passwort eingeben." } });
        try { token = (await POST("/api/account/confirm", { password: v.password })).token; }
        catch (e) { throw Object.assign(e, { fields: e.fields || { password: e.message } }); }
      },
    });
    d.addEventListener("close", () => resolve(token));
  });
}

// dlgHead: TRANSITIONAL head of the old dialogs (title and text are HTML); goes once every page
// uses dialogHTML.
const dlgHead = ({ title, text = "" }) => `<div class="pk-dialog__head"><h2 class="pk-dialog__title">${title}</h2><button type="button" class="pk-iconbtn" data-pk-close aria-label="Schließen">${icon("x")}</button></div>${text ? `<div class="pk-dialog__body"><p class="pk-muted">${text}</p></div>` : ""}`;

// bindCopy: TRANSITIONAL for old copy buttons with data-copy; codeBlock and copyValue (helpers.js)
// copy by data-pk-copy without it. Goes once no page uses data-copy.
function bindCopy(root) {
  qsa("[data-copy]", root).forEach((b) => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast("Kopiert."); }
    catch (e) { toast("Kopieren nicht möglich – bitte markieren und kopieren.", "error"); }
  });
}

// showTask shows the log of a task and follows it until the task has stopped.
// MISSING BLOCK (log box): .pb-log in proxbackup.css.
function showTask(source, upid, title) {
  kickRunning();
  const d = openDialog(dialogHTML({
    title: title || "Aufgabe",
    body: `<div class="pk-actions"><span class="pk-mono pk-muted pk-break--any">${esc(upid)}</span><span data-st></span></div><pre class="pb-log" data-log tabindex="0">Wird geladen …</pre>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>`,
  }), "pk-dialog--wide");
  let open = true, fails = 0;
  d.addEventListener("close", () => { open = false; });
  const poll = async () => {
    if (!open) return;
    try {
      const r = await GET(`/api/tasks/log?source=${enc(source)}&upid=${enc(upid)}`);
      const pre = qs("[data-log]", d);
      const atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 20;
      pre.innerHTML = (r.lines || []).map((l) => {
        const t = esc(l.t);
        return /error|fail|TASK ERROR/i.test(l.t) ? `<span class="pb-log__bad">${t}</span>` : /TASK OK/.test(l.t) ? `<span class="pb-log__ok">${t}</span>` : t;
      }).join("\n") || "(noch keine Ausgabe)";
      if (atBottom) pre.scrollTop = pre.scrollHeight;
      const st = r.status || {};
      qs("[data-st]", d).innerHTML = st.status === "stopped" ? taskPill({ endtime: 1, status: st.exitstatus }) : taskPill({});
      fails = 0;
      if (st.status !== "stopped") setTimeout(poll, 1500);
    } catch (e) {
      // a single failed read (network, restart) does not end the view: try again a few times
      if (++fails < 6) { setTimeout(poll, 1500 * fails); return; }
      qs("[data-log]", d).textContent = e.message;
    }
  };
  poll();
}

// fillStores fills a datastore <select> with the stores of a server and selects value.
// fixedOnly leaves out removable datastores; emptyText is shown when there is none; loading
// shows "Wird geladen" first. Returns false when loading failed (shown as a toast).
async function fillStores(sel, serverId, { value, fixedOnly = false, emptyText = "", loading = true } = {}) {
  if (loading) sel.innerHTML = `<option value="">Wird geladen …</option>`;
  try {
    const list = (await storesOf(serverId)).filter((s) => !fixedOnly || !s.removable);
    sel.innerHTML = list.map((s) => `<option ${s.name === value ? "selected" : ""}>${esc(s.name)}</option>`).join("") || (emptyText ? `<option value="">${esc(emptyText)}</option>` : "");
    return true;
  } catch (e) { sel.innerHTML = ""; toastErr(e); return false; }
}

// ---------- animations ----------
// Pages and the running tasks redraw parts of the page every few seconds. A redrawn spinner or
// moving bar would start over each time – it jumps and flickers. So all endless animations run
// on the clock of the document: a redrawn one carries on exactly where the one before it was.
let animSyncQueued = false;
function syncAnimations() {
  animSyncQueued = false;
  for (const a of document.getAnimations()) {
    const t = a.effect && a.effect.getTiming && a.effect.getTiming();
    if (t && t.iterations === Infinity && a.startTime !== 0) a.startTime = 0;
  }
}
if (document.getAnimations) {
  new MutationObserver(() => {
    if (!animSyncQueued) { animSyncQueued = true; requestAnimationFrame(syncAnimations); }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
}

// ---------- navigation ----------
const NAV = [
  { path: "/", label: "Übersicht", icon: "home" },
  { head: "Sichern und Wiederherstellen", icon: "archive" },
  { path: "/jobs", label: "Sicherungsjobs", icon: "calendar" },
  { path: "/restoretests", label: "Restore-Tests", icon: "shield" },
  { path: "/wiederherstellen", label: "Wiederherstellen", icon: "restore" },
  { path: "/notfall", label: "Notfall-Wiederherstellung", icon: "power" },
  { path: "/sicherungen", label: "VMs & Container", icon: "archive" },
  { path: "/zeitplan", label: "Zeitplan", icon: "chart" },
  { path: "/hosts", label: "Proxmox-VE-Hosts", icon: "server" },
  { path: "/linux-server", label: "Linux-Server", icon: "terminal" },
  { head: "Speicher", icon: "database" },
  { path: "/datastores", label: "Datastores", icon: "database" },
  { path: "/wechselplatten", label: "Wechselplatten", icon: "disk" },
  { path: "/freigaben", label: "NFS & SMB", icon: "folder" },
  { path: "/kopierjobs", label: "Kopierjobs", icon: "sync" },
  { head: "Schutz", icon: "lock", admin: true },
  { path: "/verschluesselung", label: "Verschlüsselung", icon: "key", admin: true },
  { path: "/loeschschutz", label: "Löschschutz", icon: "lock", admin: true },
  { head: "Verbindungen", icon: "link" },
  { path: "/proxmox-ve", label: "Proxmox VE", icon: "cpu" },
  { path: "/backup-server", label: "Backup-Server", icon: "box" },
  { path: "/netzwerk", label: "Netzwerk & Ports", icon: "globe", admin: true },
  { head: "Überwachung", icon: "signal" },
  { path: "/festplatten", label: "Festplatten", icon: "heart" },
  { path: "/aufgaben", label: "Aufgaben", icon: "list" },
  { head: "Verwaltung", icon: "cog" },
  { path: "/benachrichtigungen", label: "Benachrichtigungen", icon: "bell", admin: true },
  { path: "/ereignisse", label: "Ereignisse", icon: "clock" },
  { path: "/notfallhandbuch", label: "Notfallhandbuch", icon: "info", admin: true },
  { path: "/einstellungen", label: "Einstellungen", icon: "cog" },
];
// isHere: the page of a menu item, or one below it ("/notfall" is not "/notfallhandbuch").
const isHere = (p) => (p === "/" ? location.pathname === "/" : location.pathname === p || location.pathname.startsWith(p + "/"));
const navItems = () => NAV.filter((n) => (state.role === "files" ? n.path && FILES_NAV.includes(n.path) : !n.admin || state.role === "admin"));

// mayLeave asks before a page with unsaved changes is left.
async function mayLeave() {
  if (!qs("#page form[data-dirty]")) return true;
  return confirmDialog({ title: "Seite verlassen?", text: "Deine Änderungen auf dieser Seite sind noch nicht gespeichert.", button: "Verlassen" });
}
addEventListener("beforeunload", (e) => { if (unsaved()) e.preventDefault(); });
async function go(path) {
  if (!(await mayLeave())) return;
  // Compare with the query too: /wiederherstellen?src=… → /wiederherstellen is a different page.
  if (location.pathname + location.search + location.hash !== path) history.pushState({}, "", path);
  if (document.body.classList.contains("pk-menu-open")) qs(".pk-scrim")?.click();
  render();
  window.scrollTo(0, 0);
}
window.addEventListener("popstate", () => { qsa("dialog[open]").forEach((d) => d.close()); render(); });
document.addEventListener("click", (e) => {
  if (e.button !== 0) return;
  const plain = !e.metaKey && !e.ctrlKey && !e.shiftKey;
  const a = e.target.closest("a[data-go]");
  if (a) {
    if (!plain) return;
    e.preventDefault();
    const dlg = a.closest("dialog"); // a link inside a dialog leaves it
    if (dlg) dlg.close();
    go(a.getAttribute("href"));
    return;
  }
  // table rows with data-href open their page (links and buttons inside keep their own action)
  const tr = e.target.closest("tr[data-href]");
  if (!tr || e.target.closest("a, button, input, select, label") || String(getSelection())) return;
  if (plain) go(tr.dataset.href); else window.open(tr.dataset.href, "_blank");
});

// Downloads are plain links: in the demo the browser would show or save the refusal instead.
const DEMO_LOCKED_LINKS = /^\/api\/(restore\/download|selfbackup\/download|enckeys\/)/;
document.addEventListener("click", (e) => {
  const a = state.demo && e.target.closest && e.target.closest("a[href]");
  if (!a || !DEMO_LOCKED_LINKS.test(a.getAttribute("href"))) return;
  e.preventDefault();
  demoToast();
}, true);

// ---------- frame ----------
// mount replaces the whole page; dialogs, messages and the strip "Keine Verbindung" stay.
function mount(html) {
  [...app.children].forEach((x) => { if (!x.matches("script, dialog, [popover]")) x.remove(); });
  app.insertAdjacentHTML("afterbegin", html);
}
const themeBtn = (cls = "") => `<button class="pk-iconbtn pk-iconbtn--bar${cls}" type="button" data-pk-theme ${tip("Hell oder dunkel")}>${icon("moon")}${icon("sun")}</button>`;
// demoBanner stands on every page of the public demo.
const demoBanner = () => (state.demo ? `<div class="pk-note pk-note--slim" role="note" data-demo-banner>${icon("info")}<div><b>Demo:</b> Alle Daten sind Beispieldaten, nichts davon ist echt. Du kannst alles ansehen, Speichern und Ändern ist gesperrt.</div></div>` : "");

// navHTML: the menu. The groups fold; the browser remembers the folded ones (data-pk-remember),
// the group of the page shown is always open.
function navHTML() {
  const link = (n) => `<li><a href="${n.path}" data-go${isHere(n.path) ? ' aria-current="page"' : ""}>${icon(n.icon)}<span>${esc(n.label)}</span></a></li>`;
  let html = "", group = null;
  const flush = () => {
    if (!group || !group.links.length) return;
    html += `<li><details data-pk-remember="pb-nav-${esc(group.head)}" open data-nav-group><summary>${icon(group.icon)}<span>${esc(group.head)}</span>${icon("chevron-down")}</summary>
      <ul>${group.links.map(link).join("")}</ul></details></li>`;
  };
  for (const n of navItems()) {
    if (n.head) { flush(); group = { head: n.head, icon: n.icon, links: [] }; }
    else if (group) group.links.push(n);
    else html += link(n);
  }
  flush();
  return html;
}
// markNav marks the menu item of the page and opens its group.
function markNav() {
  qsa(".pk-nav a[data-go]").forEach((a) => {
    const on = isHere(a.getAttribute("href"));
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    const g = on && a.closest("details");
    if (g) g.open = true;
  });
}

function shell() {
  document.body.dataset.role = state.role;
  const open = !document.documentElement.classList.contains("pk-menu-collapsed") && matchMedia("(min-width: 1024px)").matches;
  mount(`<header class="pk-topbar">
      <div>
        <button class="pk-iconbtn pk-iconbtn--bar" type="button" data-pk-menu aria-label="Menü" aria-expanded="${open}">${icon("menu")}</button>
        <a class="pk-brand" href="/" data-go><img src="/ui/logos/proxbackup.svg" alt=""><span>PK95 ProxBackup</span></a>
        ${state.demo ? `<span class="pk-tag pk-only-large" data-pk-tip="Beispieldaten">Demo</span>` : ""}
      </div>
      <div>
        <button class="pk-iconbtn pk-iconbtn--bar pb-maint" type="button" data-maint hidden>${icon("wrench")}<span data-maint-text></span></button>
        <details class="pk-menu pb-run" data-run>
          <summary class="pk-iconbtn pk-iconbtn--bar" data-run-toggle aria-label="Laufende Aufgaben" data-pk-tip="Laufende Aufgaben">${icon("refresh")}<span class="pk-count" hidden></span></summary>
          <div class="pk-menu__box pb-run__box" data-run-panel></div>
        </details>
        ${themeBtn()}
        <details class="pk-menu"><summary class="pk-user"><span class="pk-avatar" aria-hidden="true">${esc((state.user || "?").slice(0, 2).toUpperCase())}</span><span class="pk-only-large">${esc(state.user)}</span></summary>
          <div class="pk-menu__box"><p><b>${esc(state.user)}</b><br><small class="pk-muted">${esc(ROLE_NAMES[state.role] || state.role)}</small></p>
            <a href="/einstellungen/konto" data-go>${icon("user")} Mein Konto</a><hr>
            <button type="button" data-logout>${icon("logout")} Abmelden</button></div></details>
      </div>
    </header>
    <div class="pk-frame">
      <nav class="pk-sidebar" aria-label="Hauptmenü">
        <ul class="pk-nav">${navHTML()}</ul>
        <div class="pk-sidebar__foot"><a href="/einstellungen" data-go>PK95 ProxBackup v${esc(state.version)}</a></div>
      </nav>
      <div class="pk-scrim"></div>
      <main class="pk-main">${demoBanner()}<div class="pb-page" id="page"></div></main>
    </div>`);
  qs("[data-logout]").onclick = signOut;
  qs("[data-maint]").onclick = maintDialog;
  drawMaint();
  bindRunning();
}

// drawTitle names the browser tab: the app first, because a tab cuts off the end, then the page
// and, on the page of one entry, its name. Rule of PK95 Design: every app writes its title this way.
function drawTitle(...parts) {
  document.title = ["PK95 ProxBackup", ...parts].filter(Boolean).join(" - ");
}

// ---------- maintenance mode (top bar) ----------
// "bis 14:30", "bis morgen 08:00", "bis Mo., 01.12. 08:00"
function untilText(ts) {
  const d = new Date(ts * 1000), now = new Date();
  const hm = hmOf(d);
  if (d.toDateString() === now.toDateString()) return hm;
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  if (d.toDateString() === tom.toDateString()) return "morgen " + hm;
  return dayShortOf(d) + " " + hm;
}

// drawMaint: while maintenance runs the top bar says so (yellow, with a word); otherwise an
// administrator finds the button to start it there.
function drawMaint() {
  const b = qs("[data-maint]");
  if (!b) return;
  const m = state.maint, on = !!m?.active;
  b.hidden = !on && state.role !== "admin";
  b.className = on ? "pk-btn pk-btn--small pb-maint pb-maint--on" : "pk-iconbtn pk-iconbtn--bar pb-maint";
  qs("[data-maint-text]", b).textContent = on ? "Wartung bis " + untilText(m.until) : "";
  const t = on ? `Wartungsmodus bis ${untilText(m.until)}${m.reason ? " – " + m.reason : ""}` : "Wartungsmodus starten";
  b.dataset.pkTip = t; b.setAttribute("aria-label", t);
}

// maintOptions: ends to choose from (unix seconds).
function maintOptions() {
  const now = new Date(), at = (d, h) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x; };
  const opts = [[1, "1 Stunde"], [2, "2 Stunden"], [4, "4 Stunden"]].map(([h, l]) => [Math.round(Date.now() / 1000) + h * 3600, l]);
  if (now.getHours() < 17) opts.push([at(now, 18) / 1000, "bis heute 18:00"]);
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  opts.push([at(tom, 8) / 1000, "bis morgen 08:00"]);
  const mon = new Date(now); mon.setDate(now.getDate() + ((8 - now.getDay()) % 7 || 7));
  opts.push([at(mon, 8) / 1000, `bis Montag, ${mon.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })} 08:00`]);
  opts.push(["custom", "Eigenes Ende …"]);
  return opts;
}

function maintDialog() {
  const m = state.maint;
  if (m?.active) return maintActiveDialog(m);
  if (!can("admin")) return;
  formDialog({
    title: "Wartungsmodus starten", button: "Wartung starten",
    extraButtons: `<button class="pk-btn pk-btn--plain" type="button" data-plans>${icon("calendar")} Geplante Wartungen</button>`,
    text: "Für einen Umbau am Host, einen Betriebsurlaub oder Arbeiten an den Backup-Servern: Die Appliance hält still und meldet sich danach mit einer Zusammenfassung. Laufende Sicherungen laufen zu Ende.",
    fields: [
      { name: "until", label: "Dauer", type: "select", value: maintOptions()[1][0], options: maintOptions() },
      { name: "custom", label: "Ende", type: "datetime-local" },
      { name: "reason", label: "Grund", placeholder: "z. B. Umbau pve1, neue Platten", wide: true },
      { name: "pause_jobs", label: "Sicherungen und Jobs aussetzen", type: "checkbox", value: true, wide: true,
        hint: "Schaltet die Sicherungsjobs in Proxmox VE und die Kopier-, Prüf- und Aufräumjobs der Backup-Server ab – nur die, die gerade an sind. USB-Kopien, Restore-Tests und Updates starten nicht. Am Ende wird genau das wieder eingeschaltet." },
      { name: "mute", label: "Keine Benachrichtigungen", type: "checkbox", value: true, wide: true,
        hint: "Mails, Telegram und Push bleiben aus, die Ereignisse werden trotzdem notiert. Am Ende kommt eine Zusammenfassung mit allen Warnungen und Fehlern aus der Zeit." },
    ],
    onMount: (d) => {
      qs("[data-plans]", d).onclick = () => { d.close(); maintPlansDialog(); };
      const sel = qs('[name="until"]', d), custom = qs('[data-field="custom"]', d);
      const show = () => { custom.hidden = sel.value !== "custom"; };
      sel.addEventListener("change", show); show();
    },
    submit: async (v) => {
      let until = Number(v.until);
      if (v.until === "custom") {
        until = Math.round(new Date(v.custom).getTime() / 1000);
        if (!v.custom || !until) throw Object.assign(new Error("Ende angeben."), { fields: { custom: "Ende angeben." } });
      }
      state.maint = await POST("/api/maintenance", { until, reason: v.reason, pause_jobs: v.pause_jobs, mute: v.mute });
      drawMaint();
      toast("Wartung läuft bis " + untilText(state.maint.until) + ".");
      if (location.pathname === "/") render();
    },
  });
}

function maintActiveDialog(m) {
  const admin = can("admin");
  const paused = m.paused || [];
  const d = openDialog(dialogHTML({
    title: `Wartung bis ${untilText(m.until)}`,
    body: `<p class="pk-muted">${m.reason ? esc(m.reason) + " · " : ""}seit ${esc(fmtTime(m.start))} · von ${esc(m.by)}</p>
      <ul class="pb-list">
        <li>${m.pause_jobs ? `${paused.length} Jobs ausgesetzt; USB-Kopien, Restore-Tests und Updates starten nicht.` : "Jobs laufen normal weiter."}</li>
        <li>${m.mute ? `Benachrichtigungen sind aus${m.muted ? ` – ${m.muted} zurückgehalten` : ""}.` : "Benachrichtigungen gehen normal raus."}</li>
      </ul>
      ${paused.length ? `<details class="pk-more"><summary>${icon("chevron-down")} Ausgesetzte Jobs</summary><ul class="pb-list pk-muted">${paused.map((p) => `<li>${esc(p.name)}</li>`).join("")}</ul></details>` : ""}
      ${(m.problems || []).length ? callout("yellow", "Nicht ausgesetzt", m.problems.map(esc).join("<br>")) : ""}
      ${admin ? `<div class="pk-field"><label class="pk-label" for="maint-ext">Ende ändern</label><div class="pk-inputrow"><select class="pk-input" id="maint-ext" data-no-dirty>${maintOptions().filter(([v]) => v !== "custom").map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select><button class="pk-btn pk-btn--plain" type="button" data-extend>Übernehmen</button></div></div>` : ""}`,
    foot: `${admin ? `<div class="pk-actions pb-foot-left"><button class="pk-btn pk-btn--plain" type="button" data-plans>${icon("calendar")} Geplante Wartungen</button></div>` : ""}<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>${admin ? `<button class="pk-btn" type="button" data-end>${icon("play")} Wartung beenden</button>` : ""}`,
  }), "pk-dialog--wide");
  if (!admin) return;
  qs("[data-plans]", d).onclick = () => { d.close(); maintPlansDialog(); };
  qs("[data-extend]", d).onclick = (e) => run(e.currentTarget, async () => {
    state.maint = await POST("/api/maintenance", { until: Number(qs("#maint-ext", d).value), reason: "", pause_jobs: m.pause_jobs, mute: m.mute });
    drawMaint(); delete d.dataset.dirty; d.close();
  }, "Ende geändert.");
  qs("[data-end]", d).onclick = (e) => run(e.currentTarget, async () => {
    state.maint = await DEL("/api/maintenance");
    drawMaint(); delete d.dataset.dirty; d.close();
    if (location.pathname === "/") render();
  }, "Wartung beendet – die Jobs sind wieder eingeschaltet.");
}

// fmtWindow: "Sa, 05.12. 08:00–12:00" (end with its day when it is another day)
function fmtWindow(w) {
  const a = new Date(w[0] * 1000), b = new Date(w[1] * 1000);
  return `${dayShortOf(a)} ${hmOf(a)}–${a.toDateString() === b.toDateString() ? hmOf(b) : dayShortOf(b) + " " + hmOf(b)}`;
}

async function maintPlansDialog() {
  const d = openDialog(dialogHTML({
    title: "Geplante Wartungen",
    body: `<p class="pk-muted">Zum Beginn schaltet die Appliance den Wartungsmodus selbst ein und zum Ende wieder aus – auf Wunsch mit Ankündigung vorher.</p><div data-list>${loadingPanel()}</div>`,
    foot: `<div class="pk-actions pb-foot-left"><button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button></div><button class="pk-btn" type="button" data-new>${icon("plus")} Wartung planen</button>`,
  }), "pk-dialog--wide");
  const load = async () => {
    const { plans } = await GET("/api/maintenance/plans");
    const box = qs("[data-list]", d);
    box.innerHTML = plans.length ? tableWrap(th("Grund") + th("Wann") + th("Nächstes Mal") + th('<span class="pk-sr">Aktionen</span>'), plans.map((p) => `<tr>
        <td><span class="pk-break">${esc(p.reason)}</span><small>${p.pause_jobs ? "Jobs ausgesetzt" : "Jobs laufen weiter"}${p.mute ? " · Meldungen stumm" : ""}${p.announce_hours ? ` · Ankündigung ${p.announce_hours} Std. vorher` : ""}</small></td>
        <td data-label="Wann">${esc(p.text)}</td>
        <td data-label="Nächstes Mal" class="pk-nowrap">${!p.enabled ? pill("Deaktiviert") : p.next.length ? esc(fmtWindow(p.next[0])) : '<span class="pk-muted">vorbei</span>'}</td>
        <td class="pk-table__act"><button class="pk-iconbtn" type="button" ${tip(`„${p.reason}“ bearbeiten`)} data-edit="${esc(p.id)}">${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" ${tip(`„${p.reason}“ löschen`)} data-del="${esc(p.id)}">${icon("trash")}</button></td></tr>`).join(""))
      : empty("Keine Wartung geplant", "Zum Beispiel jeden ersten Samstag im Monat 08:00–12:00 für Updates, oder einmalig für einen Umbau.", "", "calendar");
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => maintPlanForm(plans.find((p) => p.id === b.dataset.edit), load));
    qsa("[data-del]", box).forEach((b) => b.onclick = async () => {
      const p = plans.find((x) => x.id === b.dataset.del);
      if (await confirmDialog({ title: `„${p.reason}“ löschen?`, text: "Eine gerade laufende Wartung aus diesem Plan läuft bis zu ihrem Ende weiter.", button: "Löschen" })) run(b, async () => { await DEL(`/api/maintenance/plans/${enc(p.id)}`); await load(); }, "Gelöscht.");
    });
  };
  qs("[data-new]", d).onclick = () => maintPlanForm(null, load);
  await load().catch((e) => { qs("[data-list]", d).innerHTML = callout("red", "Nicht geladen", esc(e.message)); });
}

function maintPlanForm(p, done) {
  const edit = !!p;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  p = p || { enabled: true, repeat: "monthly", date: tomorrow, time: "08:00", minutes: 240, weekdays: [6], month_week: "1", month_weekday: 6, every_months: 1, pause_jobs: true, mute: true, announce_hours: 24 };
  const dur = [[30, "30 Minuten"], [60, "1 Stunde"], [120, "2 Stunden"], [180, "3 Stunden"], [240, "4 Stunden"], [360, "6 Stunden"], [480, "8 Stunden"], [720, "12 Stunden"], [1440, "1 Tag"], [2880, "2 Tage"], [4320, "3 Tage"]];
  if (!dur.some(([m]) => m === p.minutes)) dur.push([p.minutes, `${p.minutes} Minuten`]);
  formDialog({
    title: edit ? "Geplante Wartung bearbeiten" : "Wartung planen",
    fields: [
      { name: "reason", label: "Grund", value: p.reason, required: true, placeholder: "z. B. Updates, Umbau pve1", wide: true },
      { name: "repeat", type: "radio", label: "Wie oft", value: p.repeat, options: [["once", "Einmalig", "An einem bestimmten Tag"], ["weekly", "Wöchentlich", "An bestimmten Wochentagen"], ["monthly", "Monatlich", "Z. B. jeden ersten Samstag"]] },
      { name: "date", label: "Datum", type: "date", value: p.date || tomorrow },
      { type: "html", name: "weekdays", wide: true, html: `<span class="pk-label">Wochentage</span>${dayPick(p.weekdays)}` },
      { name: "month_week", label: "Welcher", type: "select", value: p.month_week || "1", options: [["1", "Erster"], ["2", "Zweiter"], ["3", "Dritter"], ["4", "Vierter"], ["last", "Letzter"]] },
      { name: "month_weekday", label: "Wochentag", type: "select", value: p.month_weekday || 6, options: dayOptions() },
      { name: "time", label: "Beginn", type: "time", value: p.time },
      { name: "minutes", label: "Dauer", type: "select", value: p.minutes, options: dur },
      { name: "pause_jobs", label: "Sicherungen und Jobs aussetzen", type: "checkbox", value: p.pause_jobs, wide: true },
      { name: "mute", label: "Keine Benachrichtigungen (am Ende eine Zusammenfassung)", type: "checkbox", value: p.mute, wide: true },
      { name: "announce_hours", label: "Ankündigen", type: "select", value: p.announce_hours, options: [[0, "Nicht ankündigen"], [1, "1 Stunde vorher"], [4, "4 Stunden vorher"], [24, "1 Tag vorher"], [48, "2 Tage vorher"], [168, "1 Woche vorher"]],
        hint: "Per Mail, Telegram oder Push wie andere Meldungen." },
      { name: "enabled", label: "Aktiv", type: "checkbox", value: p.enabled, wide: true },
    ],
    onMount: (d) => {
      const show = () => {
        const r = formValues(qs("form", d)).repeat;
        qs('[data-field="date"]', d).hidden = r !== "once";
        qs('[data-field="weekdays"]', d).hidden = r !== "weekly";
        ["month_week", "month_weekday"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = r !== "monthly"; });
      };
      qsa('[name="repeat"]', d).forEach((x) => x.addEventListener("change", show));
      show();
    },
    submit: async (v, d) => {
      const body = { id: edit ? p.id : "", reason: v.reason, enabled: v.enabled, repeat: v.repeat, date: v.date, time: v.time, minutes: Number(v.minutes),
        weekdays: pickedDays(d), month_mode: "weekday", month_week: v.month_week,
        month_weekday: Number(v.month_weekday), every_weeks: 1, every_months: 1, pause_jobs: v.pause_jobs, mute: v.mute, announce_hours: Number(v.announce_hours) };
      await POST("/api/maintenance/plans", body);
      toast("Gespeichert."); done();
    },
  });
}

// ---------- running tasks (top bar) ----------
// The button in the top bar counts what runs right now; its menu shows each task with its
// progress and opens its log.
const running = { tasks: [], timer: null, known: new Map(), first: true };

function fmtElapsed(start) {
  if (!start) return "";
  const s = Math.max(0, Math.round(Date.now() / 1000 - start));
  if (s < 60) return s + " s";
  if (s < 3600) return Math.floor(s / 60) + " Min. " + String(s % 60).padStart(2, "0") + " s";
  return Math.floor(s / 3600) + " Std. " + Math.floor((s % 3600) / 60) + " Min.";
}
const pctText = (p) => (p.percent >= 0 ? Math.floor(p.percent) + NNBSP + "%" : "");
// progressBar: how far a task is; without a number it moves to and fro.
// MISSING BLOCK (progress bar without thresholds): .pb-progress in proxbackup.css.
const progressBar = (p, label, attrs = "") => `<div class="pk-bar pb-progress${p.percent >= 0 ? "" : " pb-progress--busy"}" role="progressbar" aria-label="${esc(label)}"${attrs ? " " + attrs : ""}${p.percent >= 0 ? ` aria-valuenow="${Math.floor(p.percent)}" aria-valuemin="0" aria-valuemax="100" style="--pk-value:${Math.max(0, Math.min(100, p.percent)).toFixed(1)}%"` : ""}><span></span></div>`;

function drawRunning() {
  const box = qs("[data-run]");
  if (!box) return;
  const t = running.tasks;
  const cnt = qs(".pk-count", box);
  cnt.hidden = !t.length; cnt.textContent = t.length;
  const sum = !t.length ? "Keine laufenden Aufgaben" : t.length === 1 ? `1 Aufgabe wird ausgeführt: ${t[0].label}` : `${t.length} Aufgaben werden ausgeführt`;
  const tg = qs("[data-run-toggle]", box);
  tg.dataset.pkTip = sum; tg.setAttribute("aria-label", sum);
  tg.classList.toggle("pb-run--on", t.length > 0);
  // Live progress inside the disk cards of the rotation page.
  qsa("[data-live]").forEach((el) => {
    const a = t.find((x) => x.label === "Wechselplatte " + el.dataset.live || x.label === "Kopie auf Wechselplatte " + el.dataset.live);
    el.hidden = !a;
    if (!a) return;
    const p = a.progress;
    qs("[data-live-text]", el).textContent = a.source === "app" ? (p.step || "") : ["kopiert", p.step, p.detail].filter(Boolean).join(" · ");
    qs("[data-live-pct]", el).textContent = pctText(p);
    const bar = qs("[data-live-bar]", el);
    if (bar) bar.outerHTML = progressBar(p, a.label, "data-live-bar");
  });
  if (!box.open) { running.panelHTML = ""; return; }
  const html = `<p><b>Laufende Aufgaben</b></p>` + (t.length ? t.map((a, i) => {
    const p = a.progress;
    const sub = [a.server + (a.node ? " · " + a.node : ""), p.step, p.detail].filter(Boolean).map(esc).join(" · ");
    return `<button type="button" class="pb-run__item" data-ri="${i}" ${a.upid ? "" : "disabled"}><span class="pb-run__top"><span class="pk-break">${esc(a.label)}${a.id && a.source !== "app" && !a.label.includes("Wechselplatte") ? ` <small class="pk-mono">${esc(a.id)}</small>` : ""}</span><span class="pk-nowrap">${pctText(p) || fmtElapsed(a.starttime)}</span></span>
      <small class="pk-break--any">${sub}${p.percent >= 0 && a.starttime ? " · seit " + fmtElapsed(a.starttime) : ""}</small>${progressBar(p, a.label)}</button>`;
  }).join("") : `<p class="pk-muted">Gerade läuft nichts.</p>`) + `<hr><a href="/aufgaben" data-go>${icon("list")} Alle Aufgaben</a>`;
  if (html === running.panelHTML) return; // nothing changed: leave it (and the mouse hover) alone
  running.panelHTML = html;
  const panel = qs("[data-run-panel]", box);
  panel.innerHTML = html;
  qsa("[data-ri]", panel).forEach((b) => b.onclick = () => { const a = running.tasks[+b.dataset.ri]; if (a?.upid) { box.open = false; showTask(a.source, a.upid, a.label); } });
}

async function pollRunning() {
  clearTimeout(running.timer);
  if (!state.user || !qs("[data-run]")) return;
  try {
    const r = await GET("/api/running");
    const now = new Map(r.tasks.map((t) => [t.upid || t.label, t]));
    if (!running.first) {
      for (const [k, t] of running.known) if (!now.has(k)) toast(`Fertig: ${t.label}`);
    }
    running.first = false;
    running.known = now;
    running.tasks = r.tasks;
    if (JSON.stringify(r.maintenance || null) !== JSON.stringify(state.maint || null)) { state.maint = r.maintenance; drawMaint(); }
    drawRunning();
  } catch (e) { /* keep last state */ }
  running.timer = setTimeout(pollRunning, running.tasks.length || qs("[data-run]")?.open ? 3000 : 12000);
}
// Pages call this after starting something, so the top bar shows it right away.
function kickRunning() { setTimeout(pollRunning, 800); }

function bindRunning() {
  const box = qs("[data-run]");
  box.addEventListener("toggle", () => { drawRunning(); if (box.open) pollRunning(); });
  running.first = true;
  pollRunning();
}

// ---------- pages ----------
const PAGES = {};

// ERRORS: what happened and the one way on, as on the pages the server answers itself
// (errorTexts in internal/api/pages.go).
const ERRORS = {
  403: ["Kein Zugriff", "Diese Seite ist für dein Konto gesperrt."],
  404: ["Diese Seite gibt es nicht", "Vielleicht wurde der Eintrag gelöscht oder die Adresse ist falsch geschrieben."],
  419: ["Die Seite ist abgelaufen", "Lade sie neu und versuch es noch einmal."],
  429: ["Zu viele Anfragen", "Bitte warte einen Moment und versuch es dann noch einmal."],
  500: ["Da ist etwas schiefgelaufen", "Der Fehler liegt an der Appliance, nicht an dir. Kommt er wieder, steht der Grund im Protokoll."],
};
function errorView(el, code, text = "") {
  const [title, std] = ERRORS[code] || ERRORS[500];
  const back = code === 403 || code === 404;
  drawTitle(title);
  el.innerHTML = `<div class="pk-panel" data-error-page="${int(code)}">${empty(title, esc(text || std), back ? `<a class="pk-btn" href="/" data-go>Zur Übersicht</a>` : `<button class="pk-btn" type="button" data-again>Erneut versuchen</button>`, back ? (code === 403 ? "lock" : "search") : "warn")}</div>`;
  const b = qs("[data-again]", el);
  if (b) b.onclick = () => render();
}

async function render(fresh = false) {
  clearTimeout(pageTimer);
  pageTick = null;
  pageToken++;
  if (!state.user) {
    try {
      const s = await GET("/api/session");
      state.setup = s.setup; state.version = s.version; state.passkeys = !!s.passkeys; state.demo = s.demo || null; state.user = s.user || null; state.role = s.role || "admin"; state.totpRequired = !!s.totp_required;
    } catch (e) {
      mount(sheet("Anmeldung", callout("red", "Keine Verbindung", esc(e.message), `<button class="pk-btn pk-btn--plain" type="button" data-again>Erneut versuchen</button>`)));
      qs("[data-again]").onclick = () => render();
      return;
    }
  }
  // The link of an invitation also opens while somebody else is signed in here.
  if (location.pathname === "/einladung" && !state.setup) return invitePage();
  if (!state.user) { clearTimeout(running.timer); return state.setup ? setupPage() : loginPage(); }
  // An account that must set up two-factor sign-in first only sees its account page.
  if (state.totpRequired && location.pathname !== "/einstellungen/konto") history.replaceState({}, "", "/einstellungen/konto");
  if (fresh || !qs(".pk-topbar")) shell(); else markNav();
  // Encryption and delete protection used to be tabs of the settings (links in older mails).
  const moved = { "/einstellungen/verschluesselung": "/verschluesselung", "/einstellungen/loeschschutz": "/loeschschutz" }[location.pathname];
  if (moved) history.replaceState({}, "", moved + location.search);
  const here = NAV.find((n) => n.path && isHere(n.path));
  drawTitle(here ? here.label : "Übersicht");
  // A fresh container per page: a page that is still loading when the next one is opened
  // then writes into the old, detached one and cannot overwrite the new page.
  const old = qs("#page");
  const el = old.cloneNode(false);
  old.replaceWith(el);
  const token = pageToken;
  if (here && here.admin && !can("admin")) return errorView(el, 403, "Nötig ist die Rolle „Administrator“.");
  const sub = Object.keys(PAGES).find((k) => k !== "/" && location.pathname.startsWith(k + "/"));
  const page = PAGES[location.pathname] || PAGES[sub];
  if (!page) return errorView(el, 404);
  try { await page(el, token); }
  catch (e) {
    if (token !== pageToken || !state.user) return;
    errorView(el, e.network ? 500 : e.status || 500, e.network ? e.message : e.status === 404 || e.status === 429 ? "" : e.status ? e.message : "");
    if (!e.status && !e.network) console.error(e);
  }
}

// pageBusy: somebody is working on the page, a live refresh would get in the way.
const pageBusy = () => state.lost || !!qs("dialog[open], .pk-popup:popover-open") || unsaved();
// every re-runs fn every ms while the page is shown and nobody works on it; also at once when the
// connection is back or the tab is looked at again. It stops on navigation (pageToken).
function every(ms, token, fn) {
  if (token !== pageToken) return;
  let busyNow = false;
  const tick = async () => {
    clearTimeout(pageTimer);
    if (token !== pageToken || busyNow) return;
    busyNow = true;
    if (!document.hidden && !pageBusy()) { try { await fn(); } catch (e) { /* keep last view */ } }
    busyNow = false;
    if (token === pageToken) pageTimer = setTimeout(tick, ms);
  };
  pageTick = tick;
  pageTimer = setTimeout(tick, ms);
}
document.addEventListener("pk-online", () => {
  if (!state.user) { if (qs("[data-again]")) render(); return; }
  checkSession();
  pollRunning();
  if (qs("#page [data-error-page]")) render(); else if (pageTick) pageTick();
});

// A run started by hand shows up as running a moment later: the pages keep asking for a
// while after the start, not only while something is seen running.
const runStarted = {};
const startedLately = (key) => Date.now() < (runStarted[key] || 0);
const noteStarted = (key) => { runStarted[key] = Date.now() + 30000; };

async function loadConn() {
  const [p, c] = await Promise.all([GET("/api/pbs"), GET("/api/pve")]);
  state.servers = p.servers; state.sshKey = p.ssh_key; state.localPBS = p.local_pbs;
  state.hasLocal = p.local_pbs || p.servers.some((s) => s.local);
  state.clusters = c.clusters;
}
const serverName = (id) => (state.servers.find((s) => s.id === id) || {}).name || id;

// ---------- blocks of the pages ----------
// sortTh: a heading that sorts its table (pk95-ui.js); th is a plain one.
const sortTh = (label, cls = "") => `<th${cls ? ` class="${cls}"` : ""}><button type="button">${esc(label)}</button></th>`;
const th = (label, cls = "") => `<th${cls ? ` class="${cls}"` : ""}>${label}</th>`;
// redraw replaces the content of box and keeps focus, opened parts and the order of the tables.
function redraw(box, html) { keepView(box, () => { box.innerHTML = html; }); }
const tableWrap = (head, rows, cls = "", attrs = "") => `<div class="pk-tablewrap"><table class="pk-table pk-table--stack${cls ? " " + cls : ""}"${attrs ? " " + attrs : ""}><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
// panel with a title; "flush" for tables and lists.
const panel = (title, body, { actions = "", flush = false, foot = "", count = "", attrs = "" } = {}) => `<section class="pk-panel${flush ? " pk-panel--flush" : ""}"${attrs ? " " + attrs : ""}>${title || actions ? `<div class="pk-panel__head"><h2 class="pk-panel__title">${esc(title)}${count !== "" ? ` <span class="pk-muted">${esc(count)}</span>` : ""}</h2>${actions}</div>` : ""}${body}${foot ? `<div class="pk-panel__foot">${foot}</div>` : ""}</section>`;
const kv = (rows) => `<dl class="pk-kv">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
const searchBox = (attr, value, placeholder = "Suchen …") => `<label class="pk-search">${icon("search")}<input class="pk-input" type="search" ${attr} value="${esc(value)}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder.replace(/ …$/, ""))}"></label>`;
// tabBar: tabs over one pane each; bindTabs calls fn(key) also for the arrow keys.
const tabBar = (label, list, cur, extra = () => "") => `<div class="pk-tabs" role="tablist" aria-label="${esc(label)}">${list.map(([k, l]) => `<button type="button" role="tab" data-tab="${esc(k)}" aria-selected="${k === cur}" tabindex="${k === cur ? 0 : -1}">${esc(l)}${extra(k)}</button>`).join("")}</div>`;
function bindTabs(root, fn) {
  const bar = qs(".pk-tabs", root);
  let cur = (qs('[aria-selected="true"]', bar) || { dataset: {} }).dataset.tab;
  const pick = () => { const b = qs('[role="tab"][aria-selected="true"]', bar); if (b && b.dataset.tab !== cur) { cur = b.dataset.tab; fn(cur); } };
  bar.addEventListener("click", () => setTimeout(pick));
  bar.addEventListener("keydown", () => setTimeout(pick));
}
// setQuery keeps the filters of a list in the address, for links and "back".
function setQuery(path, q) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  history.replaceState({}, "", path + (String(p) ? "?" + p : ""));
}
// formSubmit saves a form of a page.
function formSubmit(form, fn) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      showErrors(form, null);
      await busy(qs('button[type="submit"]', form), () => fn(formValues(form)));
      saved(form);
    } catch (err) { showErrors(form, err); }
  };
}
const saveRow = (label = "Speichern", extra = "") => `<div class="pk-form__wide pk-actions pk-actions--end">${extra}<button class="pk-btn" type="submit">${esc(label)}</button></div>`;

// ---------- passkeys (WebAuthn) ----------
// Browsers offer passkeys only on a host name with a valid certificate (or localhost).
const byIP = () => /^[\d.]+$|^\[/.test(location.hostname);
const passkeysWork = () => !!(window.isSecureContext && window.PublicKeyCredential && navigator.credentials) && !byIP();
const fromB64url = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const toB64 = (buf) => btoa(Array.from(new Uint8Array(buf || []), (c) => String.fromCharCode(c)).join(""));
// passkeyError words what the browser reports; errors of the appliance pass unchanged.
function passkeyError(err) {
  if (!(err instanceof DOMException)) return err;
  if (/certificate/i.test(err.message)) return new Error("Der Browser lässt Passkeys hier nicht zu, weil er dem Zertifikat der Appliance nicht vertraut.");
  return new Error({
    NotAllowedError: "Abgebrochen oder Zeit abgelaufen.",
    AbortError: "Abgebrochen oder Zeit abgelaufen.",
    InvalidStateError: "Auf diesem Gerät oder in diesem Passwort-Manager gibt es schon einen Passkey für dieses Konto.",
    SecurityError: "Unter dieser Adresse lässt der Browser keine Passkeys zu.",
    NotSupportedError: "Dieses Gerät unterstützt keinen passenden Passkey.",
    ConstraintError: "Dieses Gerät kann den Passkey nicht mit Fingerabdruck, Gesicht oder PIN schützen.",
  }[err.name] || `Passkey nicht möglich: ${err.message}`);
}
async function passkeyLogin() {
  const o = await POST("/api/login/passkey/start");
  let c;
  try { c = await navigator.credentials.get({ publicKey: { challenge: fromB64url(o.challenge), rpId: o.rp_id, userVerification: "required", timeout: 120000 } }); }
  catch (err) { throw passkeyError(err); }
  return POST("/api/login/passkey", { id: c.id, client_data: toB64(c.response.clientDataJSON), auth_data: toB64(c.response.authenticatorData),
    signature: toB64(c.response.signature), user_handle: toB64(c.response.userHandle) });
}
async function passkeyCreate(v) {
  const o = await POST("/api/account/passkeys/start", v);
  let c;
  try {
    c = await navigator.credentials.create({ publicKey: {
      challenge: fromB64url(o.challenge), rp: { id: o.rp_id, name: o.rp_name },
      user: { id: fromB64url(o.user_id), name: o.username, displayName: o.username },
      pubKeyCredParams: o.algs.map((alg) => ({ type: "public-key", alg })),
      excludeCredentials: o.exclude.map((id) => ({ type: "public-key", id: fromB64url(id) })),
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      attestation: "none", timeout: 120000 } });
  } catch (err) { throw passkeyError(err); }
  const key = c.response.getPublicKey && c.response.getPublicKey();
  if (!key) throw new Error("Dieser Browser ist für Passkeys zu alt. Bitte aktualisieren.");
  await POST("/api/account/passkeys", { name: v.name, client_data: toB64(c.response.clientDataJSON), auth_data: toB64(c.response.getAuthenticatorData()), public_key: toB64(key) });
}

// ---------- sign-in & set-up ----------
// The drawing next to the sheet from 1024 px on; the theme shows one of the two.
const PLAN = ["", "-dark"].map((x) => `<img class="pk-sheetpage__plan${x && " pk-sheetpage__plan--dark"}" src="/ui/plans/proxbackup${x}.svg" alt="" width="760" height="596">`).join("");
function sheet(title, body, foot = "") {
  drawTitle(title);
  return `<div class="pk-sheetpage pk-sheetpage--plan">${themeBtn(" pk-sheetpage__corner")}
    <main class="pk-sheet"><div class="pk-sheet__strip"><span>${esc(title)}</span><span>v${esc(state.version)}</span></div>
      <div class="pk-sheet__body"><h1 class="pk-sheet__brand"><img src="/ui/logos/proxbackup.svg" alt=""><span>PK95 ProxBackup</span></h1>${body}</div>
      ${foot ? `<div class="pk-sheet__foot">${foot}</div>` : ""}</main>${PLAN}</div>`;
}
// sheetForm binds the form of a sheet and puts the cursor into its first field.
function sheetForm(fn) {
  const form = qs(".pk-sheet form");
  formSubmit(form, fn);
  const first = qs("input:not([readonly])", form);
  if (first) first.focus();
  return form;
}
const pwHint = "Mindestens 10 Zeichen.";
const APP_LINE = "Backup-Appliance für Proxmox VE und Proxmox Backup Server.";

function loginPage() {
  mount(sheet("Anmeldung", `<form class="pk-stack" novalidate>
      ${state.expired ? callout("yellow", "Deine Anmeldung ist abgelaufen", "Nach dem Anmelden geht es auf dieser Seite weiter.") : ""}
      ${state.demo ? `<div data-demo-banner>${callout("", "Demo", `Benutzer <b class="pk-mono">${esc(state.demo.username)}</b>, Passwort <b class="pk-mono">${esc(state.demo.password)}</b>. Alle Daten sind Beispieldaten.`)}</div>` : ""}
      ${formError()}
      ${field({ name: "username", label: "Benutzername", autocomplete: "username" })}
      ${field({ name: "password", label: "Passwort", type: "password", autocomplete: "current-password" })}
      <button class="pk-btn pk-btn--wide" type="submit">Anmelden</button>
      ${state.passkeys && passkeysWork() ? `<div class="pk-or">oder</div><button class="pk-btn pk-btn--plain pk-btn--wide" type="button" data-passkey>${icon("key")} Mit Passkey anmelden</button>` : ""}</form>`, APP_LINE));
  const form = sheetForm(async (v) => {
    const r = await POST("/api/login", v);
    if (r.totp) return totpStep(r.ticket);
    loggedIn(r);
  });
  const pk = qs("[data-passkey]", form);
  if (pk) pk.onclick = async () => {
    showErrors(form, null);
    try { await busy(pk, async () => loggedIn(await passkeyLogin())); }
    catch (err) { showErrors(form, err); }
  };
}
function loggedIn(r) {
  state.expired = false; state.maxWarned = false;
  state.user = r.user; state.role = r.role || "admin"; state.totpRequired = !!r.totp_required;
  render(true);
  if (r.recovery_left !== undefined) toast(`Mit Wiederherstellungscode angemeldet. Noch ${r.recovery_left} Codes übrig${r.recovery_left < 4 ? " – bitte unter Einstellungen → Konto neue erzeugen" : ""}.`, r.recovery_left < 4 ? "error" : "ok");
}
// totpStep asks for the code of the authenticator app after the password was accepted.
function totpStep(ticket) {
  mount(sheet("Anmeldung", `<form class="pk-stack" novalidate>
      <p class="pk-muted">Bitte den <b>6-stelligen Code</b> aus deiner Authenticator-App eingeben.</p>
      ${formError()}
      ${field({ name: "code", label: "Code", mono: true, autocomplete: "one-time-code", placeholder: "123456", hint: "Telefon verloren? Stattdessen einen Wiederherstellungscode eingeben (z. B. ABCD-EFGH-JKLM)." })}
      <button class="pk-btn pk-btn--wide" type="submit">Bestätigen</button>
      <button class="pk-btn pk-btn--plain pk-btn--wide" type="button" data-back>Zurück zur Anmeldung</button></form>`, "Zwei-Faktor-Anmeldung ist für dieses Konto eingeschaltet."));
  const form = qs(".pk-sheet form"), inp = qs('[name="code"]', form);
  inp.setAttribute("inputmode", "numeric"); inp.setAttribute("maxlength", "20");
  qs("[data-back]", form).onclick = loginPage;
  inp.focus();
  let sending = false;
  const send = async () => {
    if (sending) return;
    sending = true;
    try { showErrors(form, null); await busy(qs('button[type="submit"]', form), async () => loggedIn(await POST("/api/login/totp", { ticket, code: inp.value }))); }
    catch (err) {
      if (err.status === 401 || err.status === 429) { loginPage(); showErrors(qs(".pk-sheet form"), err); return; }
      showErrors(form, err); inp.select();
    } finally { sending = false; }
  };
  form.onsubmit = (e) => { e.preventDefault(); send(); };
  inp.addEventListener("input", () => { if (/^\d{6}$/.test(inp.value.replace(/\s/g, ""))) send(); });
}
// invitePage: the new user chooses the password. The token stands behind the # of the link.
async function invitePage() {
  const token = location.hash.slice(1);
  const toLogin = () => { history.replaceState({}, "", "/"); render(true); };
  let inv;
  try { inv = await POST("/api/invite/check", { token }); }
  catch (err) {
    mount(sheet("Einladung", `<div class="pk-stack">${callout("red", "Einladung nicht gültig", esc(err.message))}<button class="pk-btn pk-btn--wide" type="button" data-login>${state.user ? "Zur Übersicht" : "Zur Anmeldung"}</button></div>`));
    qs("[data-login]").onclick = toLogin;
    return;
  }
  mount(sheet("Einladung", `<form class="pk-stack" novalidate>
      <p class="pk-muted">Willkommen! Für dich ist ein Konto mit der Rolle <b>${esc(inv.role)}</b> angelegt. Bitte vergib dein Passwort.</p>
      ${state.user ? `<p class="pk-muted">In diesem Browser ist gerade <b>${esc(state.user)}</b> angemeldet und wird dabei abgemeldet.</p>` : ""}
      ${formError()}
      <div class="pk-field"><label class="pk-label" for="inv-username">Benutzername</label><input class="pk-input" type="text" id="inv-username" value="${esc(inv.user)}" autocomplete="username" readonly></div>
      ${field({ name: "password", label: "Passwort", type: "password", hint: pwHint, autocomplete: "new-password", required: true })}
      ${field({ name: "repeat", label: "Passwort wiederholen", type: "password", autocomplete: "new-password", required: true })}
      <button class="pk-btn pk-btn--wide" type="submit">Passwort speichern und anmelden</button></form>`,
    inv.totp_required ? "Danach richtest du die Zwei-Faktor-Anmeldung ein. Halte dafür eine Authenticator-App auf dem Telefon bereit." : APP_LINE));
  sheetForm(async (v) => {
    if (v.password !== v.repeat) throw Object.assign(new Error("Die Passwörter sind verschieden."), { fields: { repeat: "Stimmt nicht mit dem Passwort überein." } });
    const r = await POST("/api/invite/accept", { token, password: v.password });
    history.replaceState({}, "", "/");
    loggedIn(r);
  });
}
function setupPage() {
  mount(sheet("Ersteinrichtung", `<form class="pk-stack" novalidate>
      <p class="pk-muted">Willkommen! Den <b>Einrichtungscode</b> zeigt die Konsole der VM (Proxmox → VM → Konsole) und das Installationsskript an.</p>
      ${formError()}
      ${field({ name: "code", label: "Einrichtungscode", placeholder: "ABCD-EFGH", mono: true, required: true })}
      ${field({ name: "username", label: "Benutzername für dich", value: "admin", autocomplete: "username", required: true })}
      ${field({ name: "password", label: "Passwort", type: "password", hint: pwHint, autocomplete: "new-password", required: true })}
      <button class="pk-btn pk-btn--wide" type="submit">Konto anlegen und starten</button>
      <div class="pk-or">oder</div><button class="pk-btn pk-btn--plain pk-btn--wide" type="button" data-restore>${icon("refresh")} Aus einer Sicherung wiederherstellen</button></form>`, "Danach verbindest du Proxmox VE und den Backup-Server. Ersatz für eine ausgefallene Appliance? Dann aus ihrer Sicherung wiederherstellen."));
  const form = sheetForm(async (v) => {
    const r = await POST("/api/setup", v);
    state.user = r.user; state.role = "admin"; state.setup = false;
    history.replaceState({}, "", "/proxmox-ve");
    render(true);
  });
  qs("[data-restore]", form).onclick = setupRestorePage;
}

function setupRestorePage() {
  mount(sheet("Wiederherstellen", `<form class="pk-stack" novalidate>
      <p class="pk-muted">Die Sicherungsdatei (<b>.pk95cfg</b>) stammt aus Einstellungen → Sicherung der Appliance → „Als Datei laden“. Liegt sie nur auf einer Wechselplatte: zuerst ein Konto anlegen, die Platte unter Wechselplatten einlesen und dann unter Einstellungen wiederherstellen.</p>
      ${formError()}
      ${field({ name: "code", label: "Einrichtungscode", placeholder: "ABCD-EFGH", mono: true, hint: "Steht auf der Konsole der VM.", required: true })}
      ${field({ name: "file", label: "Sicherungsdatei", type: "file", required: true })}
      ${field({ name: "password", label: "Wiederherstellungs-Passwort", type: "password", autocomplete: "off", required: true })}
      <button class="pk-btn pk-btn--wide" type="submit">Wiederherstellen</button>
      <button class="pk-btn pk-btn--plain pk-btn--wide" type="button" data-back>Doch neu einrichten</button></form>`, "Verbindungen, Pläne, Konten und die Konfiguration des Backup-Servers kommen zurück."));
  const form = qs(".pk-sheet form");
  qs('[name="file"]', form).setAttribute("accept", ".pk95cfg,application/octet-stream");
  qs("[data-back]", form).onclick = setupPage;
  sheetForm(async (v) => {
    const f = qs('[name="file"]', form).files[0];
    if (!f) throw Object.assign(new Error("Bitte die Sicherungsdatei wählen."), { fields: { file: "Bitte die Sicherungsdatei (.pk95cfg) wählen." } });
    const fd = new FormData();
    fd.append("code", v.code); fd.append("password", v.password); fd.append("file", f);
    const r = await upload("/api/setup/restore", fd);
    waitForRestart(`Konfiguration von ${r.host} (${fmtTime(r.created)}) wird eingespielt …`);
  });
}

document.addEventListener("DOMContentLoaded", () => render()); // when all files have added their pages
