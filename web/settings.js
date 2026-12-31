// PK95 ProxBackup web UI: settings, encryption, delete protection, notifications, accounts and audit log.
"use strict";

// ---------- small blocks of these pages (prefix st: the files share one scope) ----------
// stBtn: an icon button of a table row; label names the action and the object.
const stBtn = (attr, ic, label, red = false) => `<button class="pk-iconbtn${red ? " pk-iconbtn--red" : ""}" type="button" ${attr} ${tip(label)}>${icon(ic)}</button>`;
const stActs = th('<span class="pk-sr">Aktionen</span>', "pk-table__act");
const stFailed = (e, what = "Konnte nicht geladen werden") => callout("red", what, esc(e.message));
// stSlim: a short note in a line (hint, warning) inside a card.
const stSlim = (t, html, ic = "info") => `<div class="pk-note pk-note--slim${t ? " pk-note--" + t : ""}">${icon(ic)}<div>${html}</div></div>`;
// stIP: an IPv4 address never breaks, an IPv6 address may.
const stIP = (ip) => `<span class="pk-mono ${String(ip || "").includes(":") ? "pk-break--any" : "pk-nowrap"}">${esc(ip)}</span>`;
// stSwitch: a setting that acts at once (no "Speichern"); hint is HTML.
function stSwitch(attr, on, title, hint = "") {
  const id = "sw-" + rid();
  return `<div class="pk-setting"><span id="${id}">${esc(title)}${hint ? `<small>${hint}</small>` : ""}</span><button type="button" class="pk-switch" role="switch" aria-checked="${!!on}" aria-labelledby="${id}" ${attr}></button></div>`;
}
// stOnSwitch calls fn(on) when the switch is flipped; when it fails the switch goes back.
function stOnSwitch(sw, fn) {
  if (!sw) return;
  sw.addEventListener("pk-change", async (e) => {
    const on = e.detail.value;
    sw.disabled = true;
    try { await fn(on); } catch (err) { sw.setAttribute("aria-checked", String(!on)); toastErr(err); } finally { sw.disabled = false; }
  });
}
// stLinks: a list of links that open in a new tab; each is [href, html].
const stLinks = (list) => `<ul class="pk-stack">${list.map(([href, html]) => `<li><a href="${esc(href)}" target="_blank" rel="noopener">${html}</a></li>`).join("")}</ul>`;
// stLog: the output of a running or failed job.
const stLog = (lines, attr = "") => `<pre class="pb-log"${attr ? " " + attr : ""} tabindex="0">${(lines || []).length ? lines.map(esc).join("\n") : "Startet …"}</pre>`;
const stRunning = (text) => `<div class="pk-actions" role="status"><span class="pk-spinner"></span><span>${text}</span></div>`;
const stPw = (name = "password", label = "Passwort") => ({ name, label, type: "password", autocomplete: "current-password", required: true, wide: true });
// stDownload saves text as a file of the browser.
function stDownload(text, type, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- tabs that are pages of their own (/einstellungen/konto …) ----------
// stTabs draws the sections of a page; each opens its own address.
function stTabs(el, label, base, list, cur, extra = () => "") {
  el.insertAdjacentHTML("beforeend", `<nav class="pk-tabbar" aria-label="${esc(label)}">${list.map(([k, l, ic]) => `<a href="${base}${k ? "/" + k : ""}" data-go${k === cur ? ' aria-current="page"' : ""}>${icon(ic)}${esc(l)}${extra(k)}</a>`).join("")}</nav>`);
}

// ---------- Verschlüsselung, Löschschutz ----------
PAGES["/verschluesselung"] = async (el) => {
  el.innerHTML = pageHead("Verschlüsselung", "Schlüssel der verschlüsselten Sicherungen und welcher Speicher in Proxmox VE sie verwendet.") + `<div class="pk-stack" data-pane>${loadingPanel()}</div>`;
  await SET_PAGES.verschluesselung(qs("[data-pane]", el));
};
PAGES["/loeschschutz"] = async (el) => {
  el.innerHTML = pageHead("Löschschutz", "Was Proxmox VE auf den Backup-Servern löschen darf, geschützte Monats- und Jahresstände und der Alarm bei auffälligem Löschen.") + `<div class="pk-stack" data-pane>${loadingPanel()}</div>`;
  await SET_PAGES.loeschschutz(qs("[data-pane]", el));
};

// ---------- Einstellungen ----------
const SET_TABS = [
  ["system", "System", "cog"], ["aktualisierung", "Aktualisierung", "download"], ["sicherung", "Sicherung", "archive"], ["zugriff", "Zugriff", "globe"],
  ["api", "API-Zugriff", "key"], ["protokoll", "Protokoll", "list"], ["konten", "Benutzer", "users"], ["konto", "Mein Konto", "user"],
];

PAGES["/einstellungen"] = async (el) => {
  const tab = location.pathname.replace(/^\/einstellungen\/?/, "").split("/")[0];
  // Everybody but an administrator (and an account that must set up two-factor sign-in first) has only the own account.
  const tabs = state.role === "admin" && !state.totpRequired ? SET_TABS : SET_TABS.filter((t) => t[0] === "konto");
  const cur = tabs.find((t) => t[0] === tab) || tabs[0];
  drawTitle("Einstellungen", cur[1]);
  if (tabs.length === 1) {
    el.innerHTML = pageHead("Mein Konto", `Angemeldet als <b>${esc(state.user)}</b> · ${esc(ROLE_NAMES[state.role] || state.role)}`);
  } else {
    el.innerHTML = pageHead("Einstellungen", "Für die ganze Appliance und alle Konten.");
    stTabs(el, "Bereiche der Einstellungen", "/einstellungen", tabs, cur[0], (k) => (k === "aktualisierung" ? ' <span class="pk-badge pk-badge--yellow" data-update-dot hidden>Neu</span>' : ""));
    GET("/api/update").then((u) => { const d = qs("[data-update-dot]", el); if (d && u.available) d.hidden = false; }).catch(() => {});
  }
  el.insertAdjacentHTML("beforeend", `<div class="pk-stack" data-pane>${loadingPanel()}</div>`);
  await SET_PAGES[cur[0]](qs("[data-pane]", el));
};

const SET_PAGES = {};
const NOTIFY_PAGES = {};

// ---------- Benachrichtigungen ----------
// notifyFailures warns about channels whose last message did not go out.
const notifyFailures = (list) => (list || []).map((f) => callout("red", `${f.label}: Benachrichtigungen kommen nicht an`,
  `${esc(f.error)}<br>${f.count === 1 ? `1 Fehlversuch ${esc(fmtAgo(f.last))}` : `${int(f.count)} Fehlversuche, der erste ${esc(fmtAgo(f.since))}, der letzte ${esc(fmtAgo(f.last))}`}<br>Nach dem Beheben eine Testnachricht schicken – klappt sie, verschwindet dieser Hinweis von selbst. Oder als behoben markieren: Schlägt der Versand weiter fehl, kommt der Hinweis mit der nächsten Nachricht zurück.`,
  can("admin") ? `<button type="button" class="pk-btn pk-btn--plain pk-btn--small" data-nfail-clear="${esc(f.channel)}">${icon("check")} Als behoben markieren</button>` : "")).join("");

NOTIFY_PAGES[""] = async (box) => {
  const set = await GET("/api/settings");
  const n = set.notify, ms = set.microsoft;
  const kept = (has) => (has ? { placeholder: "unverändert", hint: "Gespeichert. Leer lassen, um es zu behalten." } : {});
  box.innerHTML = `<div class="pb-set-cols">
    <div class="pk-stack">
      <div class="pk-stack pb-hide-empty" data-nfail>${notifyFailures(set.notify_failures)}</div>
      <form class="pk-stack" data-notify novalidate>${formError()}
        ${panel("E-Mail", `<div class="pk-form">
          ${field({ name: "mail_enabled", label: "Per E-Mail benachrichtigen", type: "checkbox", value: n.mail_enabled, wide: true })}
          ${field({ name: "mail_via", label: "Versand über", type: "select", value: n.mail_via || "smtp", options: [["smtp", "Mailserver (SMTP)"], ["graph", "Microsoft 365"]], wide: true })}
          ${field({ type: "html", name: "ms_note", wide: true, html: msNote(ms) })}
          ${field({ name: "smtp_host", label: "SMTP-Server", value: n.smtp_host, mono: true, placeholder: "smtp.example.org" })}
          ${field({ name: "smtp_port", label: "Port", type: "number", min: 1, max: 65535, value: n.smtp_port })}
          ${field({ name: "smtp_security", label: "Verschlüsselung", type: "select", value: n.smtp_security, options: [["starttls", "STARTTLS (587)"], ["tls", "TLS (465)"], ["none", "keine"]], hint: "„keine“ nur für interne Mailserver ohne Verschlüsselung: Benutzer und Passwort gehen dann lesbar durchs Netz." })}
          ${field({ name: "smtp_user", label: "Benutzer", value: n.smtp_user })}
          ${field({ name: "smtp_password", label: "Passwort", type: "password", autocomplete: "new-password", ...kept(set.has_smtp_password) })}
          ${field({ name: "mail_from", label: "Absender", value: n.mail_from, placeholder: "backup@example.org", hint: "Bei Microsoft 365: ein Postfach, das es dort gibt, auch ein gemeinsames." })}
          ${field({ type: "html", name: "mail_to_hint", wide: true, html: `<p class="pk-help">Die Empfänger – und was jeder bekommt – trägst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein.</p>` })}
          ${field({ name: "mail_links", label: "Knopf „Details ansehen“ in Mails", type: "checkbox", value: n.mail_links, wide: true, hint: "Nur einschalten, wenn die Empfänger sich an der Appliance anmelden können. Kunden ohne Zugang bekommen alles in der Mail: Details, Screenshots und den Bericht als Anhang." })}
        </div>`)}
        ${panel("Telegram", `<div class="pk-form">
          ${field({ name: "telegram_enabled", label: "Per Telegram benachrichtigen", type: "checkbox", value: n.telegram_enabled, wide: true, hint: "Bot bei @BotFather anlegen (/newbot), dem Bot eine Nachricht schreiben oder ihn in die Gruppe aufnehmen – dann „Chat-ID ermitteln“." })}
          ${field({ name: "telegram_token", label: "Bot-Token", type: "password", autocomplete: "new-password", mono: true, placeholder: "123456789:AA…", wide: true, ...kept(set.has_telegram_token) })}
          ${field({ name: "telegram_chat", label: "Chat-ID", value: n.telegram_chat, mono: true, placeholder: "z. B. 123456789 oder -100…", button: "Chat-ID ermitteln", wide: true, hint: "Person, Gruppe oder Kanal (@kanalname). Gruppen-IDs beginnen mit einem Minus." })}
          ${field({ type: "html", name: "telegram_found", wide: true, html: `<div data-tg-chats></div>` })}
          ${field({ name: "telegram_files", label: "Screenshots und Berichte mitschicken", type: "checkbox", value: n.telegram_files, wide: true, hint: "Bei Restore-Tests: die Bildschirmfotos als Bilder und den Bericht als Datei." })}
        </div>`)}
        ${panel("Push (ntfy, Gotify, Webhook)", `<div class="pk-form">
          ${field({ name: "hook_enabled", label: "Per Push benachrichtigen", type: "checkbox", value: n.hook_enabled, wide: true })}
          ${field({ name: "hook_kind", label: "Art", type: "select", value: n.hook_kind, options: [["ntfy", "ntfy"], ["gotify", "Gotify"], ["json", "Webhook (JSON)"]] })}
          ${field({ name: "hook_token", label: "Token (optional)", type: "password", autocomplete: "new-password", ...kept(set.has_hook_token) })}
          ${field({ name: "hook_url", label: "URL", value: n.hook_url, mono: true, placeholder: "https://ntfy.sh/mein-thema", wide: true })}
        </div>`)}
        <div class="pk-panel pk-savebar"><span class="pk-muted">Wer welche Meldungen bekommt, stellst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein.</span><button class="pk-btn" type="submit">Speichern</button></div>
      </form>
    </div>
    <div class="pk-stack">
      ${panel("Testen", `<div class="pk-stack"><p class="pk-muted">Schickt eine Nachricht über alle eingeschalteten Wege – mit den Angaben im Formular, auch ungespeichert.</p>
        ${field({ name: "test_to", label: "An andere Adresse (optional)", type: "email", placeholder: "du@example.org", hint: "Dann geht nur die Testmail an diese Adresse – ohne Telegram und Push. Wird nicht gespeichert." })}
        ${field({ name: "test_status", label: "Art der Testnachricht", type: "select", value: "ok", options: [["ok", "Erfolg"], ["warning", "Warnung"], ["error", "Fehler"], ["usb", "USB fertig"], ["restoretest", "Restore-Test (mit Bildern und Bericht)"]] })}
        <div class="pk-actions pk-actions--end"><button class="pk-btn pk-btn--plain" type="button" data-test>${icon("bell")} Testnachricht senden</button></div></div>`)}
      ${panel("So sieht die Mail aus", `<div class="pk-stack"><p class="pk-muted">Grün bei Erfolg, Gelb bei Warnungen, Rot bei Fehlern – jeweils mit der Liste der gesicherten VMs und Container.</p>
        ${stLinks([["/api/settings/preview?status=ok", '<span class="pk-state pk-state--green">Erfolg</span>'], ["/api/settings/preview?status=warning", '<span class="pk-state pk-state--yellow">Warnung</span>'],
    ["/api/settings/preview?status=error", '<span class="pk-state pk-state--red">Fehler</span>'], ["/api/settings/preview?status=usb", '<span class="pk-state pk-state--green">USB fertig</span>'],
    ["/api/settings/preview?status=restoretest", '<span class="pk-state pk-state--green">Restore-Test</span>']])}</div>`)}
    </div></div>`;
  const nf = qs("[data-notify]", box);
  const via = qs('[name="mail_via"]', nf);
  const showVia = () => {
    const graph = via.value === "graph", show = (name, on) => { qs(`[data-field="${name}"]`, nf).hidden = !on; };
    ["smtp_host", "smtp_port", "smtp_security", "smtp_user", "smtp_password"].forEach((k) => show(k, !graph));
    show("ms_note", graph);
    show("mail_from", !graph || ms.sign_in !== "person");
  };
  via.onchange = showVia;
  showVia();
  const nv = () => { const v = formValues(nf); delete v.tg_pick; v.smtp_port = Number(v.smtp_port) || 587; return { notify: v }; };
  formSubmit(nf, async () => { await PUT("/api/settings", nv()); toast("Gespeichert."); });
  const tgBtn = qs('[data-fbtn="telegram_chat"]', box), tgBox = qs("[data-tg-chats]", box);
  tgBtn.onclick = () => run(tgBtn, async () => {
    showErrors(nf, null);
    tgBox.innerHTML = "";
    let r;
    try { r = await POST("/api/settings/telegram/chats", { token: qs('[name="telegram_token"]', nf).value }); }
    catch (err) { showErrors(nf, err); return; }
    const take = (c) => { qs('[name="telegram_chat"]', nf).value = String(c.id); qs('[name="telegram_enabled"]', nf).checked = true; nf.dataset.dirty = "1"; tgBox.innerHTML = ""; toast(`Chat „${c.title || c.id}“ übernommen – jetzt speichern.`); };
    if (!r.chats.length) {
      tgBox.innerHTML = callout("yellow", "Noch keine Nachricht an den Bot", "Schreib dem Bot in Telegram etwas (z. B. /start). Für eine Gruppe: Bot hinzufügen und dort eine Nachricht schreiben. Dann noch einmal „Chat-ID ermitteln“.");
      return;
    }
    if (r.chats.length === 1) { take(r.chats[0]); return; }
    const kind = { private: "Person", group: "Gruppe", supergroup: "Gruppe", channel: "Kanal" };
    tgBox.innerHTML = `<fieldset class="pk-group"><legend>Welcher Chat?</legend><div class="pk-stack">${r.chats.map((c, i) => `<label class="pk-check"><input type="radio" name="tg_pick" value="${i}"><span class="pk-break--any">${esc(c.title || String(c.id))}<small>${esc(kind[c.type] || c.type)} · <span class="pk-mono">${esc(c.id)}</span></small></span></label>`).join("")}</div></fieldset>`;
    qsa('[name="tg_pick"]', tgBox).forEach((x) => x.onchange = () => take(r.chats[+x.value]));
  });
  const testTo = qs('[name="test_to"]', box);
  qs("[data-test]", box).onclick = (e) => busy(e.currentTarget, async () => {
    showErrors(box, null);
    try {
      const to = testTo.value.trim();
      const res = await POST("/api/settings/test?status=" + enc(qs('[name="test_status"]', box).value) + (to ? "&to=" + enc(to) : ""), nv());
      qs("[data-nfail]", box).innerHTML = notifyFailures(res.notify_failures);
      toast(to ? "Testmail an " + to + " verschickt." : "Testnachricht verschickt.");
    } catch (err) { showErrors(box, err); }
  });
  qs("[data-nfail]", box).onclick = (e) => {
    const btn = e.target.closest("[data-nfail-clear]");
    if (btn) run(btn, async () => { const res = await DEL("/api/settings/notify-failures/" + enc(btn.dataset.nfailClear)); qs("[data-nfail]", box).innerHTML = notifyFailures(res.notify_failures); }, "Als behoben markiert.");
  };
  testTo.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); qs("[data-test]", box).click(); } };
};

// Which kind of message goes to whom: one row per recipient (each mail address, Telegram, Push)
// with what it gets; a dialog sets it for one recipient. Each address is stored as
// "mail:<address>"; until it has its own choice it shows that of the e-mail channel.
NOTIFY_PAGES.auswahl = async (box) => {
  const set = await GET("/api/settings");
  const n = set.notify, cats = set.categories || [];
  const prefs = { ...(n.channels || {}) };
  let addrs = (n.mail_to || "").split(",").map((a) => a.trim()).filter(Boolean);
  const mailKey = (a) => "mail:" + a.toLowerCase();
  const recipList = () => [
    ...addrs.map((a) => ({ key: mailKey(a), kind: "E-Mail", name: a, addr: a, on: n.mail_enabled })),
    ...(n.telegram_enabled || n.telegram_chat ? [{ key: "telegram", kind: "Telegram", name: "Telegram", on: n.telegram_enabled }] : []),
    ...(n.hook_enabled || n.hook_url ? [{ key: "hook", kind: "Push", name: "Push", on: n.hook_enabled }] : []),
  ];
  let recips = recipList();
  const prefsOf = (k) => prefs[k] || (k.startsWith("mail:") ? prefs.mail : null) || {};
  const LEVELS = [["all", "Alles"], ["problems", "Ab Warnung"], ["errors", "Nur Fehler"], ["off", "Aus"]];
  const LV_RANK = { all: 0, problems: 1, errors: 2, off: 3 };
  const SEV_LV = { info: "all", warning: "problems", critical: "errors" };
  let std = n.min_severity || "warning";
  // level is what a recipient really gets of a category. The server applies the level of the
  // category and the lowest severity (own, else the default) together, the stricter wins; the
  // dialog saves severity "info" with a level for every category, so there the levels alone decide.
  // The monthly report ignores the severity.
  const level = (k, cat) => {
    const p = prefsOf(k);
    const own = (p.levels || {})[cat] || ((p.off || []).includes(cat) ? "off" : "all");
    if (cat === "report") return own === "all" ? "all" : "off";
    const min = SEV_LV[p.min_severity || std] || "all";
    return LV_RANK[min] > LV_RANK[own] ? min : own;
  };
  const followsStd = (k) => { const p = prefsOf(k); return !p.min_severity && !Object.keys(p.levels || {}).length && !(p.off || []).length; };
  const save = async () => { await PUT("/api/settings/channels", { channels: prefs, min_severity: std, mail_to: addrs.join(", ") }); };
  const STD = [["info", "Alles – auch Erfolge und „Platte kann gewechselt werden“"], ["warning", "Ab Warnung – Warnungen und Fehler, keine Erfolge"], ["critical", "Nur Fehler"]];
  const hasReport = cats.some((c) => c.key === "report");

  const row = (r) => {
    const areas = cats.filter((c) => c.key !== "report"); // the report is a switch of its own: on or off
    const line = ([lv, label]) => {
      const list = areas.filter((c) => level(r.key, c.key) === lv).map((c) => c.label);
      if (!list.length) return "";
      return `<div>${list.length === areas.length ? `<b>${label}</b> in allen Bereichen` : `<b>${label}:</b> ${list.map(esc).join(", ")}`}</div>`;
    };
    const meta = [r.kind, !r.on ? "unter Kanäle ausgeschaltet" : followsStd(r.key) ? "wie Standard" : ""].filter(Boolean).join(" · ");
    const report = level(r.key, "report") === "all" ? "Ein" : "Aus";
    return `<tr${r.on ? "" : ' class="pk-table__off"'}><td class="pk-break--any"><b${r.addr ? ' class="pk-mono"' : ""}>${esc(r.name)}</b><small>${esc(meta)}</small>${hasReport ? `<small class="pk-alt-800">Monatsbericht: ${report}</small>` : ""}</td>
      <td data-label="Bekommt">${LEVELS.map(line).join("")}</td>
      ${hasReport ? `<td data-label="Monatsbericht" class="pk-col-800">${report}</td>` : ""}
      <td class="pk-table__act">${stBtn(`data-edit="${esc(r.key)}"`, "pencil", `Was ${r.name} bekommt, ändern`)}${r.addr ? stBtn(`data-del-mail="${esc(r.addr)}"`, "trash", `${r.addr} entfernen`, true) : ""}</td></tr>`;
  };
  const draw = () => {
    recips = recipList();
    redraw(box, `${addrs.length && !n.mail_enabled ? callout("yellow", "E-Mail ist ausgeschaltet", `Die Empfänger bekommen erst etwas, wenn E-Mail unter <a href="/benachrichtigungen" data-go>Kanäle</a> eingerichtet und eingeschaltet ist.`) : ""}
      ${panel("Was wohin", `<div class="pk-pad pk-stack"><p class="pk-muted">Wer welche Meldungen bekommt – je Bereich <b>Alles</b>, <b>Ab Warnung</b> (Warnungen und Fehler), <b>Nur Fehler</b> oder <b>Aus</b>. Wie verschickt wird (Mailserver oder Microsoft 365, Telegram-Bot, Push), steht unter <a href="/benachrichtigungen" data-go>Kanäle</a>. Testnachrichten gehen immer an alle.</p>
          <div class="pk-narrow">${field({ name: "std", label: "Standard für neue Empfänger", type: "select", value: std, options: STD, hint: "Gilt für jeden Empfänger, bei dem unter „Bearbeiten“ noch nichts eingestellt wurde." })}</div>
          ${addrs.length || !recips.length ? "" : `<p class="pk-muted">Noch kein E-Mail-Empfänger – oben „E-Mail-Empfänger hinzufügen“.</p>`}</div>
        ${recips.length ? tableWrap(sortTh("Empfänger") + th("Bekommt") + (hasReport ? th("Monatsbericht", "pk-col-800") : "") + stActs, recips.map(row).join(""), "", 'data-table="recips"')
    : `<div class="pk-pad">${empty("Noch kein Empfänger", "Hier steht, wer welche Meldungen bekommt: jede E-Mail-Adresse, Telegram und Push.", `<button class="pk-btn" type="button" data-add-mail>${icon("plus")} E-Mail-Empfänger hinzufügen</button>`, "bell")}</div>`}`,
    { flush: true, actions: `<button class="pk-btn" type="button" data-add-mail>${icon("plus")} E-Mail-Empfänger hinzufügen</button>` })}`);
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => edit(recips.find((r) => r.key === b.dataset.edit)));
    qs('[name="std"]', box).onchange = (e) => run(null, async () => { const old = std; std = e.target.value; try { await save(); } catch (err) { std = old; draw(); throw err; } draw(); }, "Gespeichert.");
    qsa("[data-add-mail]", box).forEach((b) => b.onclick = () => formDialog({
      title: "E-Mail-Empfänger hinzufügen", button: "Hinzufügen", cls: "",
      text: "Danach legst du fest, welche Meldungen diese Adresse bekommt.",
      fields: [{ name: "addr", label: "E-Mail-Adresse", type: "email", required: true, placeholder: "technik@example.org", wide: true }],
      submit: async (v) => {
        const a = v.addr.trim();
        if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(a)) throw Object.assign(new Error("Bitte eine E-Mail-Adresse angeben."), { fields: { addr: "Bitte eine E-Mail-Adresse angeben." } });
        if (addrs.some((x) => x.toLowerCase() === a.toLowerCase())) throw Object.assign(new Error("Diese Adresse ist schon eingetragen."), { fields: { addr: "Schon eingetragen." } });
        addrs = [...addrs, a];
        prefs[mailKey(a)] = { min_severity: "", levels: {} };
        try { await save(); } catch (e) {
          addrs = addrs.filter((x) => x !== a); delete prefs[mailKey(a)];
          if (e.fields && e.fields.mail_to) e.fields = { addr: e.fields.mail_to };
          throw e;
        }
        draw();
        setTimeout(() => edit(recips.find((r) => r.addr === a)), 0);
      },
    }));
    qsa("[data-del-mail]", box).forEach((b) => b.onclick = async () => {
      const a = b.dataset.delMail;
      if (!(await confirmDialog({ title: `${a} entfernen?`, text: "Diese Adresse bekommt danach keine Meldungen mehr.", button: "Entfernen" }))) return;
      run(b, async () => {
        const before = [addrs, { ...prefs }];
        addrs = addrs.filter((x) => x !== a); delete prefs[mailKey(a)];
        try { await save(); } catch (e) { addrs = before[0]; Object.assign(prefs, before[1]); throw e; }
        draw();
      }, "Entfernt.");
    });
  };

  const edit = (r) => {
    const rows = cats.map((c) => `<div class="pk-setting pb-setting--wrap"><span>${esc(c.label)}<small>${esc(c.hint)}</small></span>
      <div class="pk-segments" role="group" aria-label="${esc(c.label)}">${LEVELS.filter(([v]) => c.key !== "report" || v === "all" || v === "off").map(([v, t]) =>
      `<button type="button" data-cat="${esc(c.key)}" data-lv="${v}" aria-pressed="${level(r.key, c.key) === v}">${c.key === "report" && v === "all" ? "Ein" : t}</button>`).join("")}</div></div>`).join("");
    const d = openDialog(dialogHTML({
      title: `Was ${r.name} bekommt`,
      body: `<p class="pk-muted">${r.on ? "" : "Dieser Kanal ist unter Kanäle ausgeschaltet – die Auswahl gilt, sobald er eingeschaltet ist. "}„Ab Warnung“ heißt Warnungen und Fehler, aber keine Erfolgsmeldungen.</p>
        <div class="pk-actions"><span class="pk-muted">Alle auf:</span>${LEVELS.map(([v, t]) => `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-allto="${v}">${t}</button>`).join("")}</div>
        <div>${rows}</div>`,
      foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Abbrechen</button><button class="pk-btn" type="button" data-ok>Speichern</button>`,
    }), "wide");
    d.addEventListener("pk-change", () => { d.dataset.dirty = "1"; });
    const pick = (b) => qsa(`[data-cat="${CSS.escape(b.dataset.cat)}"]`, d).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    qsa("[data-allto]", d).forEach((b) => b.onclick = () => {
      cats.forEach((c) => {
        const want = c.key === "report" && b.dataset.allto !== "off" ? "all" : b.dataset.allto; // the report has no severity
        const x = qs(`[data-cat="${CSS.escape(c.key)}"][data-lv="${want}"]`, d);
        if (x) pick(x);
      });
      d.dataset.dirty = "1";
    });
    qs("[data-ok]", d).onclick = (e) => run(e.currentTarget, async () => {
      const levels = Object.fromEntries(qsa('[data-lv][aria-pressed="true"]', d).map((x) => [x.dataset.cat, x.dataset.lv]));
      const old = prefs[r.key];
      prefs[r.key] = { min_severity: "info", levels }; // "info": the levels alone decide
      try { await save(); } catch (err) { if (old) prefs[r.key] = old; else delete prefs[r.key]; throw err; }
      d.close();
      draw();
    }, "Gespeichert.");
    const first = qs('[aria-pressed="true"]', d);
    if (first) first.focus();
  };
  draw();
};

// ---------- Microsoft 365 ----------
// msNote says on the page of the channels how mails go out over Microsoft 365.
const msNote = (ms) => {
  const link = `<a href="/benachrichtigungen/microsoft" data-go>Microsoft 365</a>`;
  if (!ms.connected) return callout("yellow", "Noch nicht verbunden", `Richte zuerst unter ${link} den Zugang ein.`);
  return `<p class="pk-help">${ms.sign_in === "person" ? `Verschickt wird mit dem Konto <b class="pk-break--any">${esc(ms.account)}</b>.` : "Verschickt wird über den App-Zugang der Firma."} Ändern kannst du das unter ${link}.</p>`;
};

// msWithCode shows the code to type in at Microsoft and waits until that has happened. It
// returns the last answer, or nothing when the page was left.
async function msWithCode(place, path, body) {
  const v = await POST(path, body);
  place.innerHTML = `<div class="pk-note" role="status"><div><b>Gib diesen Code bei Microsoft ein</b><p class="pb-ms-code">${copyValue(v.code)}</p>
    <div class="pk-actions"><a class="pk-btn pk-btn--small" href="${esc(v.url)}" target="_blank" rel="noopener">${icon("external")} Microsoft öffnen</a></div>
    <span class="pk-help">Er gilt ${int(v.minutes)} Minuten. Lass diese Seite so lange offen, sie merkt von selbst, wenn du fertig bist.</span></div></div>`;
  let making = false;
  while (place.isConnected) {
    await new Promise((done) => setTimeout(done, 2000));
    if (!place.isConnected) return null;
    const r = await GET("/api/microsoft/wait");
    if (r.state === "done") return r;
    if (r.state === "error") throw new Error(r.error);
    if (r.state === "making" && !making) {
      making = true;
      place.innerHTML = `<div class="pk-note" role="status"><div><b>Der Zugang wird eingerichtet</b>Das dauert bis zu einer Minute.</div></div>`;
    }
  }
  return null;
}

// msExchange is what an administrator of Exchange runs so that the app may send for one mailbox only.
const msExchange = (ms, from) => `Connect-ExchangeOnline
New-ServicePrincipal -AppId ${ms.app} -ObjectId ${ms.object} -DisplayName "PK95 ProxBackup"
New-ManagementScope -Name "PK95 ProxBackup" -RecipientRestrictionFilter "PrimarySmtpAddress -eq '${(from || "backup@example.org").replaceAll("'", "''")}'"
New-ManagementRoleAssignment -App ${ms.object} -Role "Application Mail.Send" -CustomResourceScope "PK95 ProxBackup"`;

NOTIFY_PAGES.microsoft = async (box) => {
  const set = await GET("/api/settings");
  const ms = set.microsoft, n = set.notify;
  const steps = (list) => `<ol class="pb-steps">${list.map((x) => `<li>${x}</li>`).join("")}</ol>`;
  const entra = `Öffne <a href="https://entra.microsoft.com" target="_blank" rel="noopener">entra.microsoft.com</a> und leg unter <b>App-Registrierungen</b> eine neue an, zum Beispiel „PK95 ProxBackup“.`;
  const inUse = n.mail_enabled && n.mail_via === "graph";
  const day = (iso) => iso.split("-").reverse().join(".");
  const reload = () => NOTIFY_PAGES.microsoft(box);

  const status = !ms.connected ? "" : inUse
    ? callout("green", "Mails gehen über Microsoft 365 hinaus", ms.sign_in === "person" ? `Mit dem Konto <b class="pk-break--any">${esc(ms.account)}</b>.` : `Absender ist <b class="pk-break--any">${esc(n.mail_from)}</b>.`)
    : callout("blue", "Verbunden, aber noch nicht in Gebrauch", `Wähle unter <a href="/benachrichtigungen" data-go>Kanäle</a> bei „Versand über“ Microsoft 365 und schick eine Testnachricht.`);

  const idFields = (person) => `${field({ name: "tenant", label: "Mandant (Verzeichnis-ID)", value: ms.tenant, mono: true, hint: person ? "Für ein privates Konto: consumers" : "" })}
    ${field({ name: "app", label: "Anwendungs-ID (Client)", value: ms.app, mono: true })}`;

  const appWay = () => `${panel(ms.object ? "Von der Appliance eingerichtet" : "Automatisch einrichten", `<form class="pk-stack" data-setup novalidate>${formError()}
      ${ms.object ? callout("green", "Die App „PK95 ProxBackup“ ist bei Microsoft angelegt", `${ms.expires ? `Ihr Schlüssel gilt bis zum ${esc(day(ms.expires))}. 30 Tage vorher erinnert dich die Übersicht, dann richtest du sie hier noch einmal ein. ` : ""}Bis Microsoft sie überall kennt, können ein paar Minuten vergehen.`)
    : `<p class="pk-muted">Melde dich einmal als <b>globaler Administrator</b> der Firma an. Die Appliance legt dann bei Microsoft die App, ihre Berechtigung zum Senden und den geheimen Schlüssel selbst an. Deine Anmeldung wird danach vergessen.</p>`}
      ${ms.object && ms.limited ? `<div class="pk-stack"><p><b>Jetzt noch in Exchange freigeben</b></p><p class="pk-help">Die App darf bisher für kein Postfach senden. Führ das in der PowerShell als Exchange-Administrator aus und prüf vorher die Adresse in der dritten Zeile. Bis es wirkt, können Stunden vergehen.</p>${codeBlock(msExchange(ms, n.mail_from))}</div>` : ""}
      ${field({ name: "limited", label: "Für welche Postfächer darf die App senden?", type: "radio", value: ms.limited ? "1" : "", options: [
    ["", "Für alle der Firma", "Läuft sofort. Technisch darf die App damit im Namen jedes Postfachs senden. Die Appliance nimmt nur den Absender, den du einträgst."],
    ["1", "Nur für eines, das ich danach in Exchange freigebe", "Sicherer. Das kann die Appliance nicht allein: Du bekommst danach vier fertige Befehle für die PowerShell."]] })}
      <p class="pk-help">Bei der Anmeldung zeigt Microsoft den Namen „Microsoft Graph Command Line Tools“. Das ist Microsofts eigenes Werkzeug für Administratoren, darüber wird die App angelegt.</p>
      <div data-code></div>
      <div class="pk-actions pk-actions--end"><button class="pk-btn${ms.object ? " pk-btn--plain" : ""}" type="submit">${icon("user")} ${ms.object ? "Noch einmal anmelden" : "Als Administrator anmelden"}</button></div></form>`)}
    ${stMore("ms-hand", "Von Hand einrichten", `<form class="pk-form" data-hand novalidate>${formError()}
      <div class="pk-form__wide">${steps([entra, "Kopier von der Übersicht die <b>Verzeichnis-ID</b> und die <b>Anwendungs-ID</b> hierher.",
    "Füg unter <b>API-Berechtigungen</b> bei Microsoft Graph die <b>Anwendungsberechtigung</b> <span class=\"pk-mono\">Mail.Send</span> hinzu und klick auf <b>Administratorzustimmung erteilen</b>.",
    "Leg unter <b>Zertifikate & Geheimnisse</b> einen geheimen Clientschlüssel an und trag seinen <b>Wert</b> hier ein. Er läuft ab, merk dir das Datum."])}</div>
      ${idFields(false)}
      ${field({ name: "secret", label: "Geheimer Clientschlüssel (Wert)", type: "password", autocomplete: "new-password", wide: true, ...(ms.has_secret ? { placeholder: "unverändert", hint: "Gespeichert. Leer lassen, um ihn zu behalten." } : {}) })}
      ${saveRow("Speichern", `<button class="pk-btn pk-btn--plain" type="button" data-check>Verbindung testen</button>`)}</form>`)}`;

  const personWay = () => panel("Mit einem Konto anmelden", `<form class="pk-form" data-person novalidate>${formError()}
      ${ms.sign_in === "person" && ms.account ? `<div class="pk-form__wide">${callout("green", "Angemeldet", `<b class="pk-break--any">${esc(ms.account)}</b><br>Die Appliance darf im Namen dieses Kontos Mails senden, lesen darf sie keine. Ganz entziehen kannst du das auch in deinem Microsoft-Konto.`)}</div>` : ""}
      <div class="pk-form__wide">${steps([`${entra} Für ein privates Konto wähl bei den Kontotypen auch persönliche Microsoft-Konten.`,
    "Kopier von der Übersicht die <b>Anwendungs-ID</b> hierher. Als Mandant trag für ein Firmenkonto die <b>Verzeichnis-ID</b> ein, für ein privates <span class=\"pk-mono\">consumers</span>.",
    "Schalte unter <b>Authentifizierung</b> die Option <b>Öffentliche Clientflows zulassen</b> ein. Ein geheimer Schlüssel ist nicht nötig."])}</div>
      ${idFields(true)}
      <div class="pk-form__wide" data-code></div>
      ${saveRow(ms.sign_in === "person" && ms.account ? "Neu anmelden" : "Bei Microsoft anmelden", ms.sign_in === "person" && ms.account ? `<button class="pk-btn pk-btn--plain" type="button" data-leave>Abmelden</button>` : "")}</form>`);

  box.innerHTML = `<div class="pk-stack">${status}
    ${panel("Microsoft 365", `<div class="pk-stack"><p class="pk-muted">Microsoft lässt Programme kaum noch mit Benutzername und Passwort senden. Die Appliance verschickt ihre Mails deshalb auf Wunsch über Microsoft Graph.</p>
      ${field({ name: "sign_in", label: "Zugang", type: "radio", value: ms.sign_in, options: [
    ["app", "App-Zugang der Firma", "Für Firmen, auch mit gemeinsamen Postfächern wie backup@firma.de. Ein Administrator muss einmal zustimmen."],
    ["person", "Mit einem Konto anmelden", "Für ein einzelnes Postfach, auch ein privates bei Outlook.com. Du meldest dich einmal bei Microsoft an."]] })}</div>`)}
    <div class="pk-stack" data-way></div></div>`;
  const way = qs("[data-way]", box), signIn = () => qs('[name="sign_in"]:checked', box).value;

  // coded runs a sign-in with a code from the submit of a form.
  const coded = (form, before, path, body, said) => formSubmit(form, async (v) => {
    const place = qs("[data-code]", form);
    try {
      await before(v);
      const r = await msWithCode(place, path, body(v));
      if (!r) return;
      toast(said(r));
      await reload();
    } catch (err) { place.innerHTML = ""; throw err; }
  });
  const draw = () => {
    way.innerHTML = signIn() === "person" ? personWay() : appWay();
    const make = qs("[data-setup]", way), hand = qs("[data-hand]", way), person = qs("[data-person]", way);
    if (make) coded(make, async () => {}, "/api/microsoft/setup", (v) => ({ limited: v.limited === "1" }), () => "Eingerichtet.");
    if (hand) {
      const values = () => ({ ...formValues(hand), sign_in: "app" });
      formSubmit(hand, async () => { await PUT("/api/microsoft", values()); toast("Gespeichert."); await reload(); });
      const check = qs("[data-check]", hand);
      check.onclick = () => busy(check, async () => {
        showErrors(hand, null);
        try { await POST("/api/microsoft/check", values()); toast("Die Anmeldung klappt. Ob die App senden darf, zeigt eine Testnachricht unter Kanäle."); } catch (err) { showErrors(hand, err); }
      });
    }
    if (person) {
      coded(person, (v) => PUT("/api/microsoft", { tenant: v.tenant, app: v.app, sign_in: "person" }), "/api/microsoft/signin", () => undefined, (r) => `Angemeldet als ${r.account}.`);
      const leave = qs("[data-leave]", person);
      if (leave) leave.onclick = async () => {
        if (!(await confirmDialog({ title: "Von Microsoft abmelden?", text: inUse ? "Benachrichtigungen per E-Mail gehen dann nicht mehr hinaus, bis du dich neu anmeldest oder einen Mailserver einträgst." : "Die Appliance vergisst die Anmeldung.", button: "Abmelden" }))) return;
        run(leave, async () => { await DEL("/api/microsoft/signin"); await reload(); }, "Abgemeldet.");
      };
    }
  };
  qsa('[name="sign_in"]', box).forEach((x) => { x.onchange = draw; });
  draw();
};

NOTIFY_PAGES.monatsbericht = async (box) => { await monthlyPanel(box); };

NOTIFY_PAGES.sicherungsjobs = async (box) => {
  await loadConn();
  if (!state.clusters.length) {
    box.innerHTML = `<div class="pk-panel">${empty("Kein Proxmox VE verbunden", "Die Mails zu Sicherungsjobs kommen aus Proxmox VE. Zuerst eine Verbindung eintragen.", `<a class="pk-btn" href="/proxmox-ve" data-go>Proxmox VE verbinden</a>`, "calendar")}</div>`;
    return;
  }
  const draw = async () => {
    const all = await Promise.all(state.clusters.map(async (c) => ({ c, mail: await GET(`/api/pve/${enc(c.id)}/mail`).catch((e) => ({ err: e.message })) })));
    box.innerHTML = panel("Mails zu Sicherungsjobs", `<div class="pk-stack"><p class="pk-muted">Proxmox VE schickt nach jedem Sicherungsjob eine eigene, schlichte Mail. Die Appliance kann das je Cluster übernehmen: ein Lauf, eine Mail im eigenen Design mit allen Servern, Ergebnis, Dauer und Datenmenge – über dieselben Wege wie ihre übrigen Meldungen.</p>
      ${all.map(({ c, mail }) => `<section class="pk-stack pb-sect"><h3 class="pk-label pk-break--any">${esc(c.name)}</h3>${mail.err ? callout("red", "Nicht erreichbar", esc(mail.err)) : mailStrip(c, mail)}</section>`).join("")}</div>`);
    bindPveMail(box, draw);
  };
  await draw();
};

const NOTIFY_TABS = [["", "Kanäle", "bell"], ["auswahl", "Was wohin", "list"], ["microsoft", "Microsoft 365", "cloud"], ["monatsbericht", "Monatsbericht", "calendar"], ["sicherungsjobs", "Mails zu Sicherungsjobs", "envelope"]];

PAGES["/benachrichtigungen"] = async (el) => {
  const tab = location.pathname.replace(/^\/benachrichtigungen\/?/, "").split("/")[0];
  const cur = NOTIFY_TABS.find((t) => t[0] === tab) || NOTIFY_TABS[0];
  drawTitle("Benachrichtigungen", cur[1]);
  el.innerHTML = pageHead("Benachrichtigungen", "Wie die Appliance meldet, was passiert: per E-Mail, Telegram oder Push, der Monatsbericht für Kunden und die Mails zu den Sicherungsjobs von Proxmox VE.");
  stTabs(el, "Bereiche der Benachrichtigungen", "/benachrichtigungen", NOTIFY_TABS, cur[0]);
  el.insertAdjacentHTML("beforeend", `<div class="pk-stack" data-pane>${loadingPanel()}</div>`);
  await NOTIFY_PAGES[cur[0]](qs("[data-pane]", el));
};

// monthlyPanel: the monthly report for the customer (settings, preview, send now).
async function monthlyPanel(p) {
  const m = await GET("/api/report/monthly/settings");
  const prevName = new Date(m.previous + "-01T12:00:00").toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  // the same layout as the channels tab: settings on the left, looking and sending on the right
  p.innerHTML = `<div class="pb-set-cols">
    <form class="pk-stack" data-mform novalidate>${formError()}
      ${panel("Monatsbericht", `<div class="pk-stack"><p class="pk-muted">Am 1. jedes Monats: oben eine Kurzfassung in einfachen Worten für die Geschäftsführung, darunter alle Sicherungen, USB-Kopien, Restore-Tests, Festplatten und Hinweise des Vormonats – in der Mail kurz, vollständig als PDF im Anhang.</p>
        ${field({ name: "m_enabled", label: "Monatsbericht senden", type: "checkbox", value: m.enabled, wide: true })}</div>`)}
      ${panel("Absender und Kunde", `<div class="pk-form">
        ${field({ name: "company", label: "Ihre Firma", value: m.company, placeholder: "z. B. IT-Service Muster GmbH", hint: "Steht statt „PK95 ProxBackup“ oben im Bericht, im Betreff und im Kopf der Mail. Die Absender-Adresse bleibt die der Benachrichtigungen." })}
        ${field({ name: "customer", label: "Kunde", value: m.customer, placeholder: "z. B. Musterfirma GmbH", hint: "Für wen der Bericht ist – steht auf dem Bericht und im Betreff." })}
        ${field({ name: "contact", label: "Kontakt bei Fragen", type: "textarea", rows: 3, value: m.contact, placeholder: "Telefon 0123 456789\nservice@example.org", hint: "Steht am Ende des Berichts und in der Mail.", wide: true })}
        <div class="pk-field pk-form__wide" data-logo></div>
      </div>`)}
      ${panel("Empfänger", `<div class="pk-stack">${(m.recipients || []).length
    ? `<p class="pk-break--any">Geht an: <b>${m.recipients.map(esc).join(", ")}</b></p>`
    : callout("yellow", "Niemand bekommt den Bericht", "Unter „Was wohin“ steht „Monatsbericht“ bei keinem Empfänger auf „Alles“.")}
        <p class="pk-help">Wer den Bericht bekommt, stellst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein. Für die Geschäftsführung des Kunden dort eine eigene Adresse anlegen und nur „Monatsbericht“ einschalten. Jede Adresse bekommt eine eigene Mail, ohne Link zur Appliance.</p></div>`)}
      <div class="pk-panel pk-savebar"><span class="pk-muted">Gilt ab dem nächsten Bericht.</span><button class="pk-btn" type="submit">Speichern</button></div>
    </form>
    <div class="pk-stack">
      ${panel("Ansehen", `<div class="pk-stack"><p class="pk-muted">So sieht der Bericht aus – mit den gespeicherten Angaben.</p>
        ${stLinks([[`/api/report/monthly.pdf?month=${m.previous}`, `${icon("external")} PDF ${esc(prevName)}`], [`/api/report/monthly?month=${m.previous}`, `${icon("external")} ${esc(prevName)} als Webseite`],
    [`/api/report/monthly.pdf?month=${new Date().toISOString().slice(0, 7)}`, `${icon("external")} Laufender Monat bis heute`]])}</div>`)}
      ${panel("Senden", `<div class="pk-stack"><p class="pk-muted">${m.last_sent ? `Zuletzt automatisch versandt: ${esc(m.last_sent)}.` : "Noch nicht automatisch versandt."}</p>
        <div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-mtest>${icon("eye")} Test an mich senden</button>
          <button class="pk-btn pk-btn--plain" type="button" data-msend>${icon("bell")} Bericht ${esc(prevName)} jetzt senden</button></div></div>`)}
    </div></div>`;
  const f = qs("[data-mform]", p);
  formSubmit(f, async (v) => { await PUT("/api/report/monthly/settings", { enabled: v.m_enabled, company: v.company, customer: v.customer, contact: v.contact }); toast("Gespeichert."); });
  // The logo is saved at once; only its block is drawn again, typed text in the form stays.
  const logoBox = qs("[data-logo]", p);
  let hasLogo = m.logo;
  const drawLogo = () => {
    logoBox.innerHTML = `<span class="pk-label">Logo</span>
      ${hasLogo ? `<div class="pk-actions"><div class="pb-logo"><img src="/api/report/monthly/logo?t=${Date.now()}" alt="Ihr Logo"></div>
          <span class="pk-help">So steht es oben im Bericht und in der Mail.</span>
          <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-logodel>${icon("trash")} Entfernen</button></div>` : ""}
      <input class="pk-input" type="file" accept="image/png,image/jpeg" aria-label="${hasLogo ? "Anderes Logo" : "Logo"}" data-logofile>
      <span class="pk-help">PNG oder JPEG, höchstens 512 KB – am besten quer und mit durchsichtigem Hintergrund.</span>`;
    const fileIn = qs("[data-logofile]", logoBox);
    // the logo is no part of "Speichern": choosing it leaves the form as it was
    fileIn.onchange = () => { const clean = !f.dataset.dirty; upload(fileIn.files[0]).finally(() => { if (clean) setTimeout(() => saved(f)); }); };
    const del = qs("[data-logodel]", logoBox);
    if (del) del.onclick = () => run(del, async () => { await DEL("/api/report/monthly/logo"); hasLogo = false; drawLogo(); }, "Logo entfernt.");
  };
  const upload = (file) => run(null, async () => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error("Bitte ein PNG oder JPEG.");
    if (file.size > 512 * 1024) throw new Error("Das Logo darf höchstens 512 KB groß sein.");
    let r;
    try { r = await fetch("/api/report/monthly/logo", { method: "PUT", headers: { "X-PK95": "1", "Content-Type": file.type }, body: file }); }
    catch (e) { pk95ui.checkConnection(); throw new Error(AWAY); }
    if (!r.ok) throw apiError(r, await r.json().catch(() => ({})), "Logo nicht gespeichert.");
    hasLogo = true;
    drawLogo();
  }, "Logo gespeichert.");
  drawLogo();
  qs("[data-msend]", p).onclick = (e) => run(e.currentTarget, async () => { await POST("/api/report/monthly/send?month=" + enc(m.previous)); }, "Monatsbericht verschickt.");
  qs("[data-mtest]", p).onclick = () => formDialog({
    title: "Test an mich senden", button: "Test senden",
    text: `Der Bericht ${esc(prevName)} geht so, wie ihn der Kunde bekommt – mit Logo, Kurzfassung und PDF –, aber nur an die Adresse unten und mit „[Test]“ im Betreff. Gespeicherte Änderungen oben gelten schon; der Kunde bekommt nichts.`,
    fields: [{ name: "to", label: "An", type: "email", placeholder: "Empfänger der Benachrichtigungen", wide: true, hint: "Leer = an die Empfänger der übrigen Benachrichtigungen." }],
    submit: async (v) => { const r = await POST("/api/report/monthly/test?month=" + enc(m.previous), { to: v.to }); toast("Test an " + r.to + " verschickt."); },
  });
}

// ---------- Sicherung der Appliance ----------
SET_PAGES.sicherung = async (box) => {
  box.innerHTML = `<section class="pk-panel"><div class="pk-panel__head"><h2 class="pk-panel__title">Sicherung der Appliance</h2></div><div data-selfbackup>${loadingPanel()}</div></section>`;
  await selfBackupPanel(qs("[data-selfbackup]", box));
};

async function selfBackupPanel(box) {
  const draw = (sb) => {
    if (!box.isConnected) return;
    if (!sb.has_key) {
      box.innerHTML = `<form class="pk-form" data-sbset novalidate>
          <p class="pk-form__wide pk-muted">Verbindungen, Pläne, Konten und die Konfiguration des Backup-Servers werden einmal täglich verschlüsselt in den Datastore geschrieben – und wandern so auch auf die Wechselplatten. Fällt die VM aus, ist eine neue Appliance in wenigen Minuten wieder eingerichtet.</p>
          ${formError()}
          ${field({ name: "password", label: "Wiederherstellungs-Passwort", type: "password", required: true, autocomplete: "new-password", hint: "Mindestens 12 Zeichen. Ohne dieses Passwort lässt sich die Sicherung nicht öffnen – im Passwort-Manager oder ausgedruckt beim Notfallordner aufbewahren, nicht nur auf dieser Appliance." })}
          ${field({ name: "repeat", label: "Passwort wiederholen", type: "password", required: true, autocomplete: "new-password" })}
          ${saveRow("Festlegen und Sicherung einschalten", `<button class="pk-btn pk-btn--plain" type="button" data-sbrestore>${icon("restore")} Aus Sicherung wiederherstellen</button>`)}</form>`;
      formSubmit(qs("[data-sbset]", box), async (v) => {
        const r = await PUT("/api/selfbackup", { enabled: true, password: v.password, repeat: v.repeat });
        toast("Eingeschaltet – die erste Sicherung läuft.");
        setTimeout(() => { draw(r); setTimeout(reload, 2500); });
      });
    } else {
      const ok = sb.last_ok && !sb.last_error;
      box.innerHTML = `<div class="pk-stack">${kv([
        ["Status", `${sb.enabled ? pill("Aktiv", "green") + " täglich" : pill("Deaktiviert")}${sb.running ? " " + pill("Wird gesichert", "blue", false, true) : ""}`],
        ["Letzte Sicherung", `${sb.last_ok ? `${esc(fmtTime(sb.last_ok, true))} <span class="pk-muted">(${esc(fmtAgo(sb.last_ok))})</span>` : '<span class="pk-muted">noch keine</span>'}${sb.last_error ? `<span class="pk-error">${icon("warn")}<span>${esc(sb.last_error)}</span></span>` : ""}`],
        ["Ziel", `<span class="pk-break--any">${(sb.dest_names || []).length ? sb.dest_names.map(esc).join("<br>") : '<span class="pk-muted">Automatisch</span>'}</span>${can("admin") ? ` <button class="pk-link" type="button" data-sbdest>Ändern</button>` : ""}`],
        (sb.targets || []).length && ["Abgelegt in", `<span class="pk-break--any">${sb.targets.map(esc).join("<br>")}</span><div class="pk-help">Namespace pk95-appliance, Gruppe host/pk95proxbackup, die letzten 14 Stände${sb.last_size ? " · " + esc(fmtBytes(sb.last_size)) : ""}</div>`],
      ])}
        <div>${stSwitch("data-sbon", sb.enabled, "Täglich sichern", "Die Wechselplatten-Sätze kopieren die Sicherung automatisch mit.")}</div>
        ${!ok && sb.enabled && !sb.running && !sb.last_ok ? `<p class="pk-help">Die erste Sicherung läuft gleich nach dem Einschalten; Voraussetzung ist ein Datastore auf einem Backup-Server.</p>` : ""}
        <div class="pk-actions pk-actions--end">
          <button class="pk-btn pk-btn--plain" type="button" data-sbrestore>${icon("restore")} Wiederherstellen …</button>
          <button class="pk-btn pk-btn--plain" type="button" data-sbpw>${icon("key")} Passwort ändern</button>
          <a class="pk-btn pk-btn--plain" href="/api/selfbackup/download" download>${icon("download")} Als Datei laden</a>
          <button class="pk-btn" type="button" data-sbrun ${sb.running ? "disabled" : ""}>${icon("play")} Jetzt sichern</button></div></div>`;
      const dst = qs("[data-sbdest]", box);
      if (dst) dst.onclick = () => selfBackupDestDialog((x) => { draw(x); follow(); });
      stOnSwitch(qs("[data-sbon]", box), async (on) => draw(await PUT("/api/selfbackup", { enabled: on })));
      qs("[data-sbrun]", box).onclick = (e) => run(e.currentTarget, async () => draw(await POST("/api/selfbackup/run")), "Konfiguration gesichert.");
      qs("[data-sbpw]", box).onclick = () => formDialog({ title: "Wiederherstellungs-Passwort ändern",
        text: "Neue Sicherungen werden mit dem neuen Passwort verschlüsselt. Ältere Stände in den Datastores und auf den Wechselplatten lassen sich weiterhin nur mit dem bisherigen öffnen.",
        fields: [{ name: "password", label: "Neues Passwort", type: "password", required: true, autocomplete: "new-password", hint: "Mindestens 12 Zeichen.", wide: true }, { name: "repeat", label: "Wiederholen", type: "password", required: true, autocomplete: "new-password", wide: true }],
        button: "Ändern", submit: async (v) => { draw(await PUT("/api/selfbackup", { enabled: sb.enabled, password: v.password, repeat: v.repeat })); toast("Passwort geändert."); } });
    }
    qs("[data-sbrestore]", box).onclick = () => restoreConfigDialog();
  };
  const reload = async () => { try { draw(await GET("/api/selfbackup")); } catch (e) { /* keep */ } };
  // after a change that starts a run: show where it landed once it is done
  const follow = async () => {
    for (let i = 0; i < 60 && box.isConnected; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try { const x = await GET("/api/selfbackup"); draw(x); if (!x.running) return; } catch (e) { return; }
    }
  };
  try { draw(await GET("/api/selfbackup")); } catch (e) { box.innerHTML = stFailed(e); }
}

// selfBackupDestDialog chooses the datastores the backup of the appliance goes to.
async function selfBackupDestDialog(draw) {
  let r;
  try { r = await GET("/api/selfbackup/targets"); } catch (e) { return toastErr(e); }
  const auto = r.choices.filter((c) => c.auto).map((c) => `${c.server}: ${c.store}`);
  const list = r.choices.length ? `<fieldset class="pk-group"><legend class="pk-sr">Datastores</legend><div class="pk-stack">${r.choices.map((c) => `<label class="pk-check"><input type="checkbox" value="${esc(c.id)}" ${r.dest.includes(c.id) ? "checked" : ""}><span class="pk-break--any">${esc(c.store)}<small>${esc(c.server)}</small></span></label>`).join("")}</div></fieldset>`
    : '<p class="pk-help">Kein Datastore gefunden. Wechsel- und Archiv-Platten kommen nicht in Frage, sie kopieren die Sicherung ohnehin mit.</p>';
  formDialog({
    title: "Ziel der Sicherung", button: "Speichern",
    text: "Wohin die verschlüsselte Konfiguration der Appliance täglich geschrieben wird. Mehrere Ziele sind möglich.",
    fields: [
      { name: "mode", type: "radio", label: "Ziel", value: r.dest.length ? "pick" : "auto", options: [["auto", "Automatisch"], ["pick", "Selbst wählen"]],
        hint: auto.length ? `Automatisch: ${auto.join(", ")}` : "Automatisch: alle festen Datastores." },
      { type: "html", name: "dest", wide: true, html: `<div class="pk-sub">${list}</div>` },
    ],
    onMount: (d) => {
      const show = () => { qs('[data-field="dest"]', d).hidden = formValues(qs("form", d)).mode !== "pick"; };
      qsa('[name="mode"]', d).forEach((i) => i.addEventListener("change", show));
      show();
    },
    submit: async (v, d) => {
      const dest = v.mode === "pick" ? qsa('[data-field="dest"] input:checked', d).map((i) => i.value) : [];
      if (v.mode === "pick" && !dest.length) throw Object.assign(new Error("Mindestens einen Datastore wählen."), { fields: { dest: "Mindestens einen Datastore wählen." } });
      draw(await PUT("/api/selfbackup/targets", { dest }));
      toast(dest.length ? "Ziel gespeichert – die Sicherung läuft." : "Ziel: automatisch.");
    },
  });
}

// restoreConfigDialog replaces the configuration with a backup from a datastore or a file.
async function restoreConfigDialog() {
  let found = [];
  try { found = (await GET("/api/selfbackup/found")).backups || []; } catch (e) { /* only the file then */ }
  const opts = found.slice(0, 12).map((b, i) => [String(i), `${fmtTime(b.time, true)} · ${b.store}`, `${b.server_name} · ${fmtBytes(b.size)}`]);
  formDialog({
    title: "Konfiguration wiederherstellen", tone: "red", button: "Wiederherstellen und neu starten",
    text: "Ersetzt alle Einstellungen dieser Appliance – Verbindungen, Pläne, Konten – und die Konfiguration des lokalen Backup-Servers durch den Stand der Sicherung. Danach startet die Appliance neu; angemeldet wird mit den Zugangsdaten aus der Sicherung. Die bisherige Datenbank bleibt als before-restore.db erhalten.",
    fields: [
      ...(opts.length ? [{ name: "pick", label: "Sicherung", type: "radio", value: "0", options: [...opts, ["file", "Aus einer Datei", ".pk95cfg von „Als Datei laden“"]] }] :
        [{ type: "html", name: "nofound", wide: true, html: `<p class="pk-help">In den erreichbaren Datastores liegt keine Sicherung. Eine Wechselplatte mit Sicherung lässt sich unter Wechselplatten → „Fremde Platte einlesen“ einbinden – oder die Datei hochladen.</p>` }]),
      { name: "file", label: "Sicherungsdatei", type: "file", wide: true, required: true },
      { ...stPw("password", "Wiederherstellungs-Passwort"), autocomplete: "off" },
    ],
    onMount: (d) => {
      const fileIn = qs('[name="file"]', d);
      fileIn.accept = ".pk95cfg,application/octet-stream";
      const show = () => { qs('[data-field="file"]', d).hidden = !!opts.length && formValues(qs("form", d)).pick !== "file"; };
      qsa('[name="pick"]', d).forEach((x) => x.addEventListener("change", show));
      show();
    },
    submit: async (v, d) => {
      const useFile = !opts.length || v.pick === "file";
      let r;
      if (useFile) {
        const f = qs('[name="file"]', d).files[0];
        if (!f) throw Object.assign(new Error("Bitte die Sicherungsdatei wählen."), { fields: { file: "Bitte die Sicherungsdatei (.pk95cfg) wählen." } });
        const fd = new FormData();
        fd.append("file", f); fd.append("password", v.password);
        r = await upload("/api/selfbackup/restore", fd);
      } else {
        const b = found[+v.pick];
        r = await POST("/api/selfbackup/restore", { server_id: b.server_id, store: b.store, time: b.time, password: v.password });
      }
      delete d.dataset.dirty;
      d.close();
      waitForRestart(`Konfiguration von ${r.host} (${fmtTime(r.created)}) wird eingespielt …`);
      return false;
    },
  });
}

// ---------- Aktualisierung ----------
SET_PAGES.aktualisierung = async (box) => {
  box.innerHTML = `<div class="pk-grid pk-grid--l">
    <section class="pk-panel"><div class="pk-panel__head"><h2 class="pk-panel__title">PK95 ProxBackup</h2></div><div data-update>${loadingPanel()}</div></section>
    <section class="pk-panel"><div class="pk-panel__head"><h2 class="pk-panel__title">System und Proxmox Backup Server</h2></div><div data-sys>${loadingPanel()}</div></section></div>`;
  await Promise.all([updatePanel(qs("[data-update]", box)), sysUpdatesPanel(qs("[data-sys]", box))]);
};

// notesHTML renders release notes (Markdown headings and lists only).
function notesHTML(md) {
  let html = "", list = false;
  for (const raw of String(md || "").split("\n")) {
    const line = raw.trim();
    const item = /^[-*] (.*)/.exec(line);
    if (item) { if (!list) { html += '<ul class="pk-bullets">'; list = true; } html += `<li>${esc(item[1])}</li>`; continue; }
    if (list) { html += "</ul>"; list = false; }
    if (!line) continue;
    const h = /^#+ (.*)/.exec(line);
    html += h ? `<b>${esc(h[1])}</b>` : `<p>${esc(line)}</p>`;
  }
  return html + (list ? "</ul>" : "");
}

const UPDATE_STEPS = [["downloading", "Laden"], ["verifying", "Prüfsumme"], ["installing", "Probelauf und Einsetzen"], ["restarting", "Neustart"]];

// selfAutoLine shows the plan for installing new versions of the appliance automatically.
function selfAutoLine(u) {
  const a = u.auto || {};
  const edit = can("admin") ? `<button class="pk-link" type="button" data-selfauto>${a.enabled ? "ändern" : "einrichten"}</button>` : "";
  if (!a.enabled) return `<div class="pk-actions pk-muted">${icon("clock")}<span>Neue Versionen automatisch installieren: aus</span>${edit}</div>`;
  const days = a.weekdays.length === 7 ? "täglich" : a.weekdays.slice().sort().map((d) => DAY_SHORT[d - 1]).join(", ");
  return `<div class="pk-actions">${icon("clock")}<span>Neue Versionen automatisch installieren: ${esc(days)} um ${esc(a.time)}${a.next ? ` <span class="pk-muted">· nächster Termin ${esc(fmtTime(a.next, true))}</span>` : ""}</span>${edit}</div>
    ${a.waiting?.length ? `<p class="pk-help">Das geplante Update wartet, bis fertig ist: ${a.waiting.map(esc).join(", ")}.</p>` : ""}
    ${a.postponed ? stSlim("yellow", `Zuletzt verschoben: ${esc(a.postponed)}`, "warn") : ""}`;
}

function selfAutoForm(u, done) {
  const a = u.auto || {};
  formDialog({ title: "Neue Versionen automatisch installieren",
    text: "Zum Termin sieht die Appliance bei GitHub nach und installiert eine neue Version selbst. Sie startet dabei neu und ist etwa eine Minute nicht erreichbar; Sicherungen in Proxmox VE laufen weiter. Kopiert sie gerade auf eine USB- oder Archiv-Platte, läuft ein Restore-Test oder ein Systemupdate, wartet sie bis zu drei Stunden – sonst folgt das Update zum nächsten Termin. Startet die neue Version nicht, kehrt sie von selbst zur bisherigen zurück.",
    fields: [
      { name: "enabled", label: "Neue Versionen automatisch installieren", type: "checkbox", value: a.enabled, wide: true },
      { type: "html", name: "weekdays", wide: true, html: `<span class="pk-label">Wochentage</span>${dayPick(a.weekdays)}` },
      { name: "time", label: "Uhrzeit", type: "time", value: a.time || "05:00", hint: "Am besten eine Zeit ohne Sicherungen und USB-Kopien." },
    ],
    submit: async (v, d) => {
      v.weekdays = pickedDays(d);
      await PUT("/api/update/auto", v);
      toast(v.enabled ? "Neue Versionen werden automatisch installiert." : "Automatisches Installieren ausgeschaltet.");
      await done();
    } });
}

async function updatePanel(box) {
  const draw = (u) => {
    if (!box.isConnected) return;
    const busyNow = UPDATE_STEPS.some(([k]) => k === u.phase);
    const step = UPDATE_STEPS.findIndex(([k]) => k === u.phase);
    box.innerHTML = `<div class="pk-stack">${kv([
      ["Installiert", `PK95 ProxBackup ${esc(u.current)}`],
      ["Neueste Version", u.latest ? `${esc(u.latest)} ${u.available ? pill("Update verfügbar", "yellow") : pill("Aktuell", "green")}${u.published ? `<div class="pk-help">veröffentlicht ${esc(fmtTime(u.published))}</div>` : ""}` : '<span class="pk-muted">noch nicht nachgesehen</span>'],
      ["Nachgesehen", `${u.checked ? esc(fmtAgo(u.checked)) : "nie"}${u.error ? `<span class="pk-error">${icon("warn")}<span>${esc(u.error)}</span></span>` : ""}`],
    ])}
      ${u.available && u.notes ? `<div class="pk-stack"><span class="pk-label">Was ist neu in ${esc(u.latest)}</span><div class="pk-stack pk-small">${notesHTML(u.notes)}</div></div>` : ""}
      ${busyNow ? `${stRunning(`Update auf ${esc(u.latest)} läuft …`)}
        <ol class="pb-set-steps" aria-label="Schritte">${UPDATE_STEPS.map(([k, l], i) => `<li${i < step ? ' class="pb-set-steps__done"' : i === step ? ' class="pb-set-steps__on" aria-current="step"' : ""}>${i < step ? icon("check") : ""}${esc(l)}</li>`).join("")}</ol>` : ""}
      ${u.phase === "failed" ? callout("red", "Update nicht installiert", esc(u.phase_error || "")) : ""}
      ${u.available && !u.can_install ? callout("yellow", "Von hier aus nicht möglich", esc(u.reason || "")) : ""}
      <div class="pk-actions pk-actions--end">
        ${/^https:\/\/github\.com\//.test(u.url || "") ? `<a class="pk-btn pk-btn--plain" href="${esc(u.url)}" target="_blank" rel="noopener">${icon("external")} Release</a>` : ""}
        <button class="pk-btn pk-btn--plain" type="button" data-check ${busyNow ? "disabled" : ""}>${icon("refresh")} Nach Updates suchen</button>
        ${u.available ? `<button class="pk-btn" type="button" data-install ${busyNow || !u.can_install ? "disabled" : ""}>${icon("download")} Auf ${esc(u.latest)} aktualisieren</button>` : ""}</div>
      <div>${stSwitch("data-auto", u.auto_check, "Zweimal täglich nach Updates suchen", "Fragt nur bei GitHub nach der neuesten Version; übertragen wird dabei allein die installierte Versionsnummer.")}</div>
      ${selfAutoLine(u)}</div>`;
    const ib = qs("[data-install]", box);
    if (ib) ib.onclick = async () => {
      let cur;
      try { cur = await GET("/api/update"); } catch (e) { toastErr(e); return; }
      const running = cur.busy || [];
      const ok = await confirmDialog({ title: `Auf Version ${u.latest} aktualisieren?`,
        text: (running.length ? `Gerade läuft: ${running.map(esc).join(", ")}. Ein Neustart unterbricht das; die Appliance nimmt es danach wieder auf, soweit möglich. Besser warten, bis es fertig ist. ` : "") +
          "Die Appliance lädt das Programm, prüft die Prüfsumme, testet es und startet neu. Die Oberfläche ist dabei etwa eine Minute nicht erreichbar; Sicherungen, die Proxmox gerade schreibt, laufen weiter. Startet die neue Version nicht, kehrt die Appliance von selbst zur jetzigen zurück.",
        button: running.length ? "Trotzdem aktualisieren" : "Jetzt aktualisieren", tone: "" });
      if (!ok) return;
      await run(ib, async () => { draw(await POST("/api/update/install")); poll(u.latest); });
    };
    qs("[data-check]", box).onclick = (e) => run(e.currentTarget, async () => { const r = await POST("/api/update/check"); draw(r); toast(r.available ? `Version ${r.latest} ist verfügbar.` : "Die Appliance ist auf dem neuesten Stand."); });
    const sa = qs("[data-selfauto]", box);
    if (sa) sa.onclick = () => selfAutoForm(u, async () => draw(await GET("/api/update")));
    stOnSwitch(qs("[data-auto]", box), async (on) => draw(await PUT("/api/update", { auto_check: on })));
    if (busyNow) poll(u.latest);
  };
  let polling = false;
  const poll = async (version) => {
    if (polling) return;
    polling = true;
    while (box.isConnected) {
      await sleep(1500);
      let u;
      try { u = await GET("/api/update"); } catch (e) { break; }
      if (u.current === version) { polling = false; state.version = u.current; draw(u); toast(`Version ${version} ist installiert.`); return; }
      if (u.phase === "restarting") break;
      draw(u);
      if (!UPDATE_STEPS.some(([k]) => k === u.phase)) { polling = false; return; }
    }
    if (box.isConnected) waitForRestart(`Update auf ${version} wird installiert …`, version);
  };
  try { draw(await GET("/api/update")); } catch (e) { box.innerHTML = stFailed(e); }
}

// sysUpdatesPanel: Debian and Proxmox packages of the Backup Servers – look for updates,
// install them (in the background, the log follows), restart services or the machine.
async function sysUpdatesPanel(box) {
  const following = new Set();
  let list = [];
  const load = async () => { list = (await GET("/api/sysupdates")).servers; draw(); };
  const stateOf = (s) => {
    const h = s.health;
    if (s.upgrade.state === "running") return pill("Wird installiert", "blue", false, true);
    if (!h) return pill("Noch nicht geprüft");
    if (h.error) return pill("Nicht erreichbar", "red");
    if (h.reboot_needed) return pill("Neustart nötig", "yellow");
    if (h.restart_needed) return pill("Dienste neu laden", "yellow");
    if (h.updates) return pill(`${h.updates} ${h.updates === 1 ? "Update" : "Updates"}`, "yellow");
    return pill("Aktuell", "green");
  };
  const last = (u) => {
    if (u.state === "ok") return `<p class="pk-help">Zuletzt eingespielt ${esc(fmtTime(u.finished, true))} von ${esc(u.by)}: ${u.upgraded ? `${int(u.upgraded)} ${u.upgraded === 1 ? "Paket" : "Pakete"}` : "nichts zu tun"}.</p>`;
    if (u.state === "failed") return `${callout("red", "Updates nicht vollständig eingespielt", esc(u.error || "") + ` <span class="pk-muted">(${esc(fmtTime(u.finished, true))}, ${esc(u.by)})</span>`)}
      ${u.log.length ? `<details class="pk-more"><summary>${icon("chevron-down")} Protokoll</summary><div>${stLog(u.log)}</div></details>` : ""}`;
    return "";
  };
  const autoLine = (s) => {
    const a = s.auto;
    if (!a.enabled) return `<div class="pk-actions pk-muted">${icon("clock")}<span>Automatisch: aus${s.shell ? "" : " – braucht den SSH-Zugang"}</span>${s.shell ? `<button class="pk-link" type="button" data-auto>einrichten</button>` : `<button class="pk-link" type="button" data-sshsetup>SSH einrichten</button>`}</div>`;
    const days = a.weekdays.slice().sort().map((d) => DAY_SHORT[d - 1]).join(", ");
    return `<div class="pk-actions">${icon("clock")}<span>Automatisch ${esc(days)} um ${esc(a.time)}${a.reboot ? ", danach bei Bedarf neu starten" : ", ohne Neustart"}${s.next ? ` <span class="pk-muted">· nächster Termin ${esc(fmtTime(s.next, true))}</span>` : ""}</span><button class="pk-link" type="button" data-auto>ändern</button></div>
      ${s.postponed ? stSlim("yellow", `Neustart verschoben: ${esc(s.postponed)}`, "warn") : ""}`;
  };
  const block = (s) => {
    const h = s.health || {}, u = s.upgrade, running = u.state === "running";
    const facts = [h.running && "PBS " + h.running, h.kernel && "Kernel " + h.kernel.replace(/-pve$/, ""), h.checked && "geprüft " + fmtAgo(h.checked)].filter(Boolean);
    const more = (h.updates || 0) - (h.update_list || []).length;
    return `<section class="pk-stack pb-sect" data-srv="${esc(s.server_id)}">
      <div class="pb-set-head"><div class="pk-break--any"><b>${esc(s.name)}</b>${s.local ? ' <span class="pk-tag">Appliance</span>' : ""}${facts.length ? `<div class="pk-help">${esc(facts.join(" · "))}</div>` : ""}</div>${stateOf(s)}</div>
      ${h.error ? `<span class="pk-error">${icon("warn")}<span>${esc(h.error)}</span></span>` : ""}
      ${autoLine(s)}
      ${!running && h.reboot_needed ? stSlim("yellow", `Kernel ${esc(h.newest_kernel)} ist installiert, es läuft noch ${esc(h.kernel)}. Ein Neustart bringt ihn in Betrieb.`, "warn") : ""}
      ${!running && h.restart_needed ? stSlim("yellow", `Installiert ist PBS ${esc(h.installed)}, die Dienste laufen noch mit ${esc(h.running)}.`, "warn") : ""}
      ${!running && h.updates ? `<details class="pk-more" data-keep="pkgs-${esc(s.server_id)}"><summary>${icon("chevron-down")} ${int(h.updates)} ${h.updates === 1 ? "Paket kann" : "Pakete können"} aktualisiert werden</summary>
        <div><ul class="pk-bullets pk-mono pk-break--any">${(h.update_list || []).map((l) => `<li>${esc(l)}</li>`).join("")}${more > 0 ? `<li class="pk-muted">… und ${int(more)} weitere</li>` : ""}</ul></div></details>` : ""}
      ${running ? `${stRunning(`Updates werden eingespielt – gestartet ${esc(fmtAgo(u.started))} von ${esc(u.by)}`)}${stLog(u.log, "data-log")}` : last(u)}
      ${!s.shell && h.updates ? callout("yellow", "Einspielen nur mit SSH-Zugang", "Die Updates spielt die Appliance über die Kommandozeile des Servers ein. Einmal SSH einrichten – dann geht es per Klick oder automatisch.",
    `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-sshsetup>${icon("terminal")} SSH einrichten</button>`) : ""}
      ${running ? "" : `<div class="pk-actions pk-actions--end">
        <button class="pk-btn pk-btn--plain" type="button" data-refresh>${icon("refresh")} Nach Updates suchen</button>
        ${!h.reboot_needed && !h.error ? `<button class="pk-btn pk-btn--plain" type="button" data-reboot>${icon("power")} Neu starten</button>` : ""}
        ${h.reboot_needed ? `<button class="pk-btn" type="button" data-reboot>${icon("power")} Neu starten</button>` : ""}
        ${h.restart_needed ? `<button class="pk-btn" type="button" data-reload>${icon("refresh")} Dienste neu laden</button>` : ""}
        ${h.updates && s.shell ? `<button class="pk-btn" type="button" data-upgrade>${icon("download")} Updates einspielen</button>` : ""}
      </div>`}</section>`;
  };
  const autoForm = (s) => {
    const a = s.auto;
    formDialog({ title: s.local ? "Automatische Updates dieser Appliance" : `Automatische Updates – ${s.name}`,
      text: "Zum Termin lädt die Appliance die Paketlisten und spielt vorhandene Updates ein – am besten zu einer Zeit ohne Sicherungen. Läuft beim Neustart gerade eine Sicherung, Kopie oder Prüfung, wartet sie bis zu drei Stunden; sonst bleibt der Neustart bis zum nächsten Termin liegen.",
      fields: [
        { name: "enabled", label: "Updates automatisch einspielen", type: "checkbox", value: a.enabled, wide: true },
        { type: "html", name: "weekdays", wide: true, html: `<span class="pk-label">Wochentage</span>${dayPick(a.weekdays)}` },
        { name: "time", label: "Uhrzeit", type: "time", value: a.time },
        { name: "reboot", label: "Danach neu starten, wenn ein neuer Kernel es braucht", type: "checkbox", value: a.reboot, wide: true,
          hint: s.local ? "Die Appliance ist dabei ein bis zwei Minuten nicht erreichbar." : "Der Backup-Server ist dabei ein bis zwei Minuten nicht erreichbar." },
      ],
      submit: async (v, d) => {
        v.weekdays = pickedDays(d);
        await PUT(`/api/pbs/${enc(s.server_id)}/autoupdate`, v);
        toast(v.enabled ? "Automatische Updates eingeschaltet." : "Automatische Updates ausgeschaltet.");
        await load();
      } });
  };
  const sshSetup = async (s) => {
    let conn;
    try { conn = await GET("/api/pbs"); } catch (e) { toastErr(e); return; }
    const srv = conn.servers.find((x) => x.id === s.server_id) || {};
    const cmd = `mkdir -p /root/.ssh && echo '${conn.ssh_key}' >> /root/.ssh/authorized_keys`;
    formDialog({ title: `SSH-Zugang zu ${s.name}`, button: "Verbinden und prüfen",
      text: "Damit spielt die Appliance Updates auf diesem Backup-Server ein und kann dort auch NFS- und SMB-Freigaben einhängen. Eingeschaltet wird erst, wenn die Verbindung klappt.",
      fields: [
        { type: "html", wide: true, html: `<div class="pk-stack"><b>1. Schlüssel der Appliance eintragen</b><p class="pk-help">In der Shell des Backup-Servers als root – in der PBS-Oberfläche unter Administration → Shell:</p>${codeBlock(cmd)}<b>2. Verbindung</b></div>` },
        { name: "host", label: "SSH-Adresse", value: srv.ssh_host || srv.host || "", mono: true, required: true },
        { name: "port", label: "Port", type: "number", min: 1, max: 65535, value: srv.ssh_port || 22 },
        { name: "user", label: "Benutzer", value: srv.ssh_user || "root", mono: true, hint: "root – Updates brauchen volle Rechte." },
      ],
      submit: async (v) => {
        const r = await POST(`/api/pbs/${enc(s.server_id)}/ssh`, { host: v.host, port: Number(v.port) || 22, user: v.user });
        toast(`SSH funktioniert – ${r.output}`);
        await load();
      } });
  };
  const draw = () => {
    if (!box.isConnected) return;
    keepView(box, () => {
      box.innerHTML = `<div class="pk-stack"><p class="pk-muted">Debian- und Proxmox-Pakete der Backup-Server. Eingespielt wird auf Klick oder automatisch nach Plan; laufende Sicherungen arbeiten dabei weiter.</p>` +
        (list.length ? list.map(block).join("") : empty("Kein Backup-Server verbunden", "Hier stehen die Updates der Backup-Server, sobald einer verbunden ist.", `<a class="pk-btn" href="/backup-server" data-go>Backup-Server verbinden</a>`, "server")) + "</div>";
    });
    for (const s of list) {
      const el = qs(`[data-srv="${CSS.escape(s.server_id)}"]`, box);
      const b = (k) => qs(`[data-${k}]`, el);
      if (b("refresh")) b("refresh").onclick = (e) => run(e.currentTarget, async () => { await POST(`/api/pbs/${enc(s.server_id)}/packages`); await load(); }, "Paketlisten neu geladen.");
      if (b("upgrade")) b("upgrade").onclick = async () => {
        const ok = await confirmDialog({ title: s.local ? "Updates auf dieser Appliance einspielen?" : `Updates auf ${s.name} einspielen?`, tone: "", button: "Einspielen",
          text: `${s.health.updates} ${s.health.updates === 1 ? "Paket wird" : "Pakete werden"} mit apt dist-upgrade aktualisiert; geänderte Konfigurationsdateien bleiben, wie sie sind. Laufende Sicherungen und Kopien arbeiten weiter. Das dauert meist ein paar Minuten.` +
            ((s.health.update_list || []).some((l) => l.startsWith("proxmox-kernel")) ? " Ein neuer Kernel läuft erst nach einem Neustart." : "") });
        if (ok) run(b("upgrade"), async () => { await POST(`/api/pbs/${enc(s.server_id)}/upgrade`); await load(); }, "Updates werden eingespielt.");
      };
      if (b("reload")) b("reload").onclick = async () => {
        if (await confirmDialog({ title: "Dienste neu laden?", tone: "", button: "Neu laden",
          text: "proxmox-backup und proxmox-backup-proxy werden sanft neu geladen; laufende Sicherungen und Kopien arbeiten im alten Prozess zu Ende." }))
          run(b("reload"), async () => { await POST(`/api/pbs/${enc(s.server_id)}/reload`); await load(); }, "Dienste neu geladen.");
      };
      if (b("reboot")) b("reboot").onclick = () => reboot(s, b("reboot"));
      if (b("auto")) b("auto").onclick = () => autoForm(s);
      qsa("[data-sshsetup]", el).forEach((x) => x.onclick = () => sshSetup(s));
    }
    list.filter((s) => s.upgrade.state === "running").forEach((s) => follow(s.server_id));
  };
  const reboot = async (s, btn) => {
    const what = s.local ? "Die Appliance" : esc(s.name);
    if (!await confirmDialog({ title: s.local ? "Appliance neu starten?" : `${s.name} neu starten?`, tone: "", button: "Neu starten",
      text: `${what} ist ein bis zwei Minuten nicht erreichbar.${s.local ? " Diese Oberfläche lädt danach von selbst neu." : ""}` })) return;
    const goNow = async (force) => { await POST(`/api/pbs/${enc(s.server_id)}/reboot`, { force }); };
    try { await goNow(false); }
    catch (e) {
      if (e.status !== 409 || !e.data?.busy) { toastErr(e); return; }
      if (!await confirmDialog({ title: "Es läuft gerade noch etwas", button: "Trotzdem neu starten", tone: "",
        text: `${e.data.busy.map(esc).join(", ")} würde abgebrochen. Besser warten, bis es fertig ist.` })) return;
      try { await goNow(true); } catch (e2) { toastErr(e2); return; }
    }
    if (s.local) return waitForRestart("Die Appliance startet neu …", null, true);
    toast(`${s.name} startet neu.`);
    btn.disabled = true;
    setTimeout(() => box.isConnected && POST(`/api/pbs/${enc(s.server_id)}/health`).catch(() => {}).then(load), 90000);
  };
  const follow = async (id) => {
    if (following.has(id)) return;
    following.add(id);
    try {
      while (box.isConnected) {
        await sleep(2000);
        const u = await GET(`/api/pbs/${enc(id)}/upgrade`);
        const log = qs(`[data-srv="${CSS.escape(id)}"] [data-log]`, box);
        if (u.state !== "running") {
          const s = list.find((x) => x.server_id === id);
          toast(u.state === "ok" ? `${s ? s.name : id}: Updates eingespielt.` : `${s ? s.name : id}: ${u.error}`, u.state === "ok" ? "ok" : "error");
          await load();
          break;
        }
        if (log && u.log.length) { const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 8; log.textContent = u.log.join("\n"); if (atEnd) log.scrollTop = log.scrollHeight; }
      }
    } catch (e) { /* page left or server gone: the next visit picks it up */ }
    following.delete(id);
  };
  try { await load(); } catch (e) { box.innerHTML = stFailed(e); }
}

// ---------- Zugriff ----------
SET_PAGES.zugriff = async (box) => {
  const [sys, set] = await Promise.all([GET("/api/system"), GET("/api/settings")]);
  const sp = set.sessions, ch = set.session_choices;
  const minutes = (m) => m < 60 ? `${m} Minuten` : m === 60 ? "1 Stunde" : `${m / 60} Stunden`;
  const hours = (h) => h % 24 ? `${h} Stunden` : h === 24 ? "1 Tag" : `${h / 24} Tage`;
  const ip = esc((sys.ips || [])[0] || "IP");
  box.innerHTML = `<div class="pk-stack">
    ${panel("Adresse und Reverse Proxy", `<form class="pk-form" data-access novalidate>${formError()}
      ${set.seen_proxy && set.seen_proxy.url ? `<div class="pk-form__wide">${callout("", "Reverse Proxy erkannt", `<span class="pk-break--any">${esc(set.seen_proxy.url)}</span> über ${stIP(set.seen_proxy.proxy_ip)}`, `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-adopt>Übernehmen</button>`)}</div>` : ""}
      ${field({ name: "public_url", label: "Adresse der Oberfläche", value: set.access.public_url, placeholder: set.public_url, mono: true, wide: true, hint: "Für die Links in Mails und Push-Nachrichten. Leer = automatisch (jetzt: " + set.public_url + ")." })}
      ${field({ name: "trusted_proxies", label: "IP des Reverse Proxys", value: (set.access.trusted_proxies || []).join(", "), mono: true, wide: true, placeholder: "z. B. 192.168.1.2", hint: "Dann gilt die Login-Sperre für die echte Adresse des Aufrufers statt für den Proxy. Du kommst gerade von " + set.client_ip + (set.client_ip !== set.remote_ip ? " (über " + set.remote_ip + ")" : "") + "." })}
      <p class="pk-form__wide pk-help">Proxy-Ziel: <span class="pk-mono pk-nowrap">https://${ip}:443</span> (Zertifikatsprüfung aus, selbst signiert) oder <span class="pk-mono pk-nowrap">http://${ip}:80</span>; der Proxy muss dann <span class="pk-mono">X-Forwarded-Proto: https</span> mitschicken. Websockets sind nicht nötig.</p>
      ${saveRow()}</form>`)}
    ${panel("Abmeldung", `<form class="pk-form" data-sessions novalidate>${formError()}
      ${field({ name: "idle_minutes", label: "Ohne Benutzung abmelden nach", type: "select", value: sp.idle_minutes, options: ch.idle_minutes.slice().sort((a, b) => a - b).map((m) => [m, minutes(m)]), hint: "Seiten, die sich selbst aktualisieren, zählen nicht als Benutzung. Zwei Minuten vorher fragt die Oberfläche nach." })}
      ${field({ name: "max_hours", label: "Höchstens angemeldet", type: "select", value: sp.max_hours, options: ch.max_hours.slice().sort((a, b) => a - b).map((h) => [h, hours(h)]), hint: "Danach ist eine neue Anmeldung nötig, auch bei Benutzung." })}
      ${saveRow()}</form>`)}</div>`;
  formSubmit(qs("[data-sessions]", box), async (v) => { await PUT("/api/settings/sessions", { idle_minutes: Number(v.idle_minutes), max_hours: Number(v.max_hours) }); toast("Gespeichert. Gilt sofort für alle Anmeldungen."); });
  const af = qs("[data-access]", box);
  formSubmit(af, async (v) => {
    await PUT("/api/settings/access", { public_url: v.public_url.trim(), trusted_proxies: v.trusted_proxies.split(/[\s,]+/).filter(Boolean) });
    saved(af);
    toast("Gespeichert.");
    render();
  });
  const adopt = qs("[data-adopt]", box);
  if (adopt) adopt.onclick = () => { qs('[name="public_url"]', af).value = set.seen_proxy.url; qs('[name="trusted_proxies"]', af).value = set.seen_proxy.proxy_ip; af.requestSubmit(); };
};

// ---------- System ----------
SET_PAGES.system = async (box) => {
  const sys = await GET("/api/system");
  box.innerHTML = `<div class="pk-grid pk-grid--l">
      ${panel("Appliance", kv([["Version", `PK95 ProxBackup ${esc(sys.version)} · <a href="/einstellungen/aktualisierung" data-go>Aktualisierung</a>`],
    ["Hostname", `<span class="pk-mono pk-break--any">${esc(sys.hostname)}</span>`], ["Adressen", (sys.ips || []).map(stIP).join("<br>") || NONE]]))}
      <section class="pk-panel"><div class="pk-panel__head"><h2 class="pk-panel__title">Eigener Backup-Server</h2></div><div data-localpbs>${loadingPanel()}</div></section></div>
    ${panel("SSH-Schlüssel der Appliance", `<div class="pk-stack"><p class="pk-muted">Für NFS/SMB-Freigaben auf einem externen PBS. Auf dem PBS eintragen:</p>${codeBlock(`mkdir -p /root/.ssh && echo '${sys.ssh_key}' >> /root/.ssh/authorized_keys`)}</div>`)}`;
  await localPBSPanel(qs("[data-localpbs]", box), sys);
};

// localPBSPanel: the Proxmox Backup Server inside the appliance – install it later or take it
// away again (only when nothing uses it any more); both run in the background with a log.
async function localPBSPanel(box, sys) {
  const admin = can("admin");
  let v, following = false;
  const load = async () => { v = await GET("/api/localpbs"); draw(); };
  const verb = (op) => op.action === "remove" ? "entfernt" : "installiert";
  const last = (op) => {
    if (op.state === "failed") return `${callout("red", op.action === "remove" ? "Backup-Server nicht entfernt" : "Backup-Server nicht installiert", esc(op.error || "") + ` <span class="pk-muted">(${esc(fmtTime(op.finished, true))}, ${esc(op.by)})</span>`)}
      ${op.log.length ? `<details class="pk-more"><summary>${icon("chevron-down")} Protokoll</summary><div>${stLog(op.log)}</div></details>` : ""}`;
    if (op.state === "ok" && op.error) return callout("yellow", "Installiert, aber noch nicht eingetragen", esc(op.error));
    if (op.state === "ok") return `<p class="pk-help">${op.action === "remove" ? "Entfernt" : "Installiert"} ${esc(fmtTime(op.finished, true))} von ${esc(op.by)}.</p>`;
    return "";
  };
  const draw = () => {
    if (!box.isConnected) return;
    const op = v.op, running = op.state === "running";
    const ip = (sys.ips || [])[0];
    let html;
    if (running) {
      html = `${stRunning(`Proxmox Backup Server wird ${verb(op)} – gestartet ${esc(fmtAgo(op.started))} von ${esc(op.by)}`)}
        ${stLog(op.log, "data-log")}
        <p class="pk-help">Das dauert einige Minuten. Die Seite darf geschlossen werden – es läuft im Hintergrund weiter.</p>`;
    } else if (v.installed) {
      html = `<p class="pk-muted">Proxmox Backup Server läuft in dieser VM${v.server ? ` und ist als <a href="/backup-server" data-go>${esc(v.server)}</a> eingetragen` : ""}. Weboberfläche auf Port 8007, Anmeldung als root.</p>
        ${last(op)}
        <div class="pk-actions pk-actions--end">${admin ? `<button class="pk-btn pk-btn--plain" type="button" data-remove>${icon("trash")} Entfernen …</button>` : ""}
          ${ip ? `<a class="pk-btn pk-btn--plain" href="https://${esc(ip)}:8007" target="_blank" rel="noopener">${icon("external")} PBS-Oberfläche öffnen</a>` : ""}</div>`;
    } else {
      html = `<p class="pk-muted">Diese Appliance hat keinen eigenen Backup-Server und sichert auf die verbundenen. Bei Bedarf lässt sich Proxmox Backup Server nachträglich in dieser VM installieren.</p>
        ${last(op)}
        ${v.can_install ? `<p class="pk-help">${esc(v.can_install)}</p>` : admin ? `<div class="pk-actions pk-actions--end"><button class="pk-btn" type="button" data-install>${icon("download")} Backup-Server installieren</button></div>` : ""}`;
    }
    box.innerHTML = `<div class="pk-stack">${html}</div>`;
    const ins = qs("[data-install]", box), rem = qs("[data-remove]", box);
    if (ins) ins.onclick = async () => {
      if (!await confirmDialog({ title: "Eigenen Backup-Server installieren?", tone: "", button: "Installieren",
        text: "Proxmox Backup Server kommt aus dem Paketarchiv von Proxmox (pbs-no-subscription) in diese VM. Das dauert einige Minuten; danach trägt die Appliance ihn selbst ein. " +
          "Für die Sicherungen braucht er einen Datastore – am besten auf einer eigenen Platte der VM. Debian-Updates spielt danach die Appliance ein (Aktualisierung), nicht mehr Debian selbst." })) return;
      run(ins, async () => { await POST("/api/localpbs/install"); await load(); }, "Installation gestartet.");
    };
    if (rem) rem.onclick = () => localPBSRemoveDialog(load);
    if (running) follow();
  };
  const follow = async () => {
    if (following) return;
    following = true;
    try {
      while (box.isConnected) {
        await sleep(2000);
        const n = await GET("/api/localpbs");
        if (n.op.state !== "running") {
          const op = n.op;
          toast(op.state === "ok" ? `Backup-Server ${verb(op)}.` : op.error, op.state === "ok" ? "ok" : "error");
          state.hasLocal = undefined; // menus and the overview ask again
          v = n; draw();
          break;
        }
        const log = qs("[data-log]", box);
        if (log && n.op.log.length) { const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 8; log.textContent = n.op.log.join("\n"); if (atEnd) log.scrollTop = log.scrollHeight; }
      }
    } catch (e) { /* page left or appliance busy: the next visit picks it up */ }
    following = false;
  };
  try { await load(); } catch (e) { box.innerHTML = stFailed(e); }
}

// localPBSRemoveDialog shows what still uses the Backup Server of the appliance; only when
// nothing does, it can be taken away – with the host name typed and the password.
async function localPBSRemoveDialog(done) {
  const d = openDialog(`<form novalidate>${dialogHTML({
    title: "Eigenen Backup-Server entfernen",
    body: `<p class="pk-muted">Proxmox Backup Server wird aus dieser VM deinstalliert. Die Appliance arbeitet danach nur noch mit den verbundenen Backup-Servern.</p>${formError()}<div class="pk-stack" data-body>${stRunning("Prüfe, was ihn noch nutzt …")}</div>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Abbrechen</button><button class="pk-btn pk-btn--red" type="submit" data-go-del disabled>Backup-Server entfernen</button>`,
  })}</form>`, "wide");
  const form = qs("form", d), body = qs("[data-body]", d), btn = qs("[data-go-del]", d);
  form.addEventListener("submit", (e) => e.preventDefault());
  let r;
  try { r = await GET("/api/localpbs/removal"); }
  catch (e) { body.innerHTML = stFailed(e); return; }
  const notes = r.notes.length ? `<ul class="pk-bullets pk-muted">${r.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : "";
  if (r.blockers.length) {
    btn.hidden = true;
    body.innerHTML = callout("yellow", "Wird noch gebraucht", "Erst diese Dinge entfernen oder auf einen anderen Backup-Server umstellen, dann lässt er sich entfernen:") +
      `<ul class="pk-bullets">${r.blockers.map((b) => `<li class="pk-break--any">${b.link ? `<a href="${esc(b.link)}" data-go>${esc(b.what)}</a>` : esc(b.what)}</li>`).join("")}</ul>` + notes;
    return;
  }
  const stores = r.stores.map((s) => `<b>${esc(s)}</b>`).join(", ");
  body.innerHTML = (r.stores.length ? callout("red", "Die Sicherungen darauf sind danach nicht mehr erreichbar",
    `${r.stores.length === 1 ? "Datastore" : "Datastores"} ${stores} mit ${int(r.snapshots)} ${r.snapshots === 1 ? "Sicherung" : "Sicherungen"} von ${int(r.groups)} ${r.groups === 1 ? "Server" : "Servern"}. Die Dateien bleiben auf der Platte, nutzen lassen sie sich aber nur mit einem Backup-Server.`)
    : callout("", "Keine Datastores", "Auf diesem Backup-Server liegen keine Sicherungen.")) + notes +
    `<div class="pk-form">${field({ name: "confirm", label: `Zur Bestätigung den Hostnamen ${r.confirm} eintippen`, mono: true, required: true, wide: true })}
      ${field({ ...stPw("password", "Und dein Passwort") })}</div>`;
  const cf = qs('[name="confirm"]', d), pw = qs('[name="password"]', d);
  const update = () => { btn.disabled = cf.value.trim() !== r.confirm || !pw.value; };
  body.addEventListener("input", update);
  update();
  cf.focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    showErrors(d, null);
    let tok;
    try {
      tok = await busy(btn, async () => (await POST("/api/account/confirm", { password: pw.value })).token);
    } catch (err) { showErrors(d, Object.assign(err, { fields: err.fields || { password: err.message } })); pw.select(); update(); return; }
    try { await busy(btn, () => POST("/api/localpbs/remove", { confirm: cf.value.trim() }, confirmHeader(tok))); }
    catch (err) { showErrors(d, err); update(); return; }
    delete d.dataset.dirty;
    d.close();
    toast("Backup-Server wird entfernt.");
    done();
  };
}

// ---------- Mein Konto ----------
SET_PAGES.konto = async (box) => {
  const [sys, tf] = await Promise.all([GET("/api/system"), GET("/api/account/totp")]);
  if (tf.enabled && state.totpRequired) { state.totpRequired = false; return render(true); }
  const pk = state.totpRequired ? null : await GET("/api/account/passkeys");
  box.innerHTML = `<div class="pk-stack">${state.totpRequired ? callout("yellow", "Zwei-Faktor-Anmeldung einrichten", "Für dein Konto ist die Anmeldung mit Code aus einer Authenticator-App vorgeschrieben. Bitte jetzt einrichten – danach stehen dir alle Seiten offen.") : ""}
    ${pk ? `<section class="pk-panel pk-panel--flush" data-passkeys></section>` : ""}<section class="pk-panel" data-totp></section>
    ${panel("Passwort ändern", `<form class="pk-form" data-pw novalidate>${formError()}
      ${field({ name: "current", label: "Aktuelles Passwort", type: "password", required: true, autocomplete: "current-password" })}
      ${field({ name: "new", label: "Neues Passwort", type: "password", required: true, hint: "Mindestens 10 Zeichen. Andere Sitzungen werden danach abgemeldet.", autocomplete: "new-password" })}
      ${saveRow("Passwort ändern")}</form>`, { actions: `<span class="pk-muted pk-break--any">Angemeldet als <b>${esc(sys.user)}</b></span>` })}</div>`;
  const pf = qs("[data-pw]", box);
  formSubmit(pf, async (v) => { await POST("/api/account/password", v); pf.reset(); toast("Passwort geändert. Andere Sitzungen wurden abgemeldet."); });
  totpPanel(qs("[data-totp]", box), tf, () => SET_PAGES.konto(box));
  if (pk) passkeyPanel(qs("[data-passkeys]", box), pk, () => SET_PAGES.konto(box));
};

// passkeyPanel lists the passkeys of the account; new ones need the password.
function passkeyPanel(el, r, reload) {
  const list = r.passkeys, works = passkeysWork();
  const why = byIP()
    ? `Passkeys gehören zu einem Hostnamen, über die IP-Adresse bietet der Browser sie nicht an. ${r.address ? `Bitte die Appliance über <a href="${esc(r.address)}/einstellungen/konto">${esc(r.address)}</a> öffnen.` : "Bitte die Appliance über einen Namen mit gültigem Zertifikat öffnen, z.&nbsp;B. hinter einem Reverse Proxy."}`
    : !window.isSecureContext ? "Passkeys brauchen HTTPS." : "Dieser Browser unterstützt keine Passkeys.";
  el.innerHTML = `<div class="pk-panel__head"><h2 class="pk-panel__title">Passkeys</h2>${works ? `<button class="pk-btn pk-btn--plain" type="button" data-pkadd>${icon("plus")} Passkey hinzufügen</button>` : ""}</div>
    <div class="pk-pad pk-stack"><p class="pk-muted">Anmelden mit Fingerabdruck, Gesicht, Geräte-PIN oder Sicherheitsschlüssel – ohne Passwort und ohne Code. Das Passwort bleibt als zweiter Weg.</p>
      ${works ? "" : callout("", "Hier nicht möglich", why)}
      ${!list.length && works ? `<p class="pk-muted">Noch kein Passkey eingerichtet. Mit „Passkey hinzufügen“ legst du den ersten an.</p>` : ""}</div>
    ${list.length ? tableWrap(sortTh("Passkey") + sortTh("Für die Adresse", "pk-col-800") + sortTh("Zuletzt benutzt") + stActs,
    list.map((p) => `<tr><td class="pk-break--any"><b>${esc(p.name)}</b><small>angelegt ${esc(fmtTime(p.created, true))}</small><small class="pk-alt-800 pk-mono">${esc(p.origin.replace(/^https:\/\//, ""))}</small></td>
      <td data-label="Für die Adresse" class="pk-col-800 pk-break--any"><span class="pk-mono">${esc(p.origin.replace(/^https:\/\//, ""))}</span></td>
      <td data-label="Zuletzt benutzt" data-value="${int(p.last_used)}">${p.last_used ? esc(fmtAgo(p.last_used)) : '<span class="pk-muted">nie</span>'}</td>
      <td class="pk-table__act">${stBtn(`data-pkdel="${esc(p.id)}"`, "trash", `Passkey ${p.name} entfernen`, true)}</td></tr>`).join("")) : ""}`;
  const add = qs("[data-pkadd]", el);
  if (add) add.onclick = () => formDialog({
    title: "Passkey hinzufügen", button: "Weiter", cls: "",
    text: `Danach fragt der Browser, wo der Passkey gespeichert wird. Er gilt nur für ${esc(location.host)}.`,
    fields: [{ name: "name", label: "Name", required: true, placeholder: "z. B. MacBook", wide: true, hint: "Damit du ihn später wiedererkennst." }, stPw()],
    submit: async (v) => { await passkeyCreate(v); toast("Passkey hinzugefügt."); reload(); },
  });
  qsa("[data-pkdel]", el).forEach((b) => b.onclick = async () => {
    const p = list.find((x) => String(x.id) === b.dataset.pkdel);
    if (await confirmDialog({ title: `Passkey ${p.name} entfernen?`, text: "Damit ist keine Anmeldung mehr möglich. Den Eintrag auf dem Gerät oder im Passwort-Manager bitte dort löschen.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/account/passkeys/${enc(p.id)}`); reload(); }, "Entfernt.");
  });
}

// totpPanel shows the state of the two-factor sign-in and its actions.
function totpPanel(el, tf, reload) {
  const head = `<div class="pk-panel__head"><h2 class="pk-panel__title">Zwei-Faktor-Anmeldung</h2>${tf.enabled ? pill("Aktiv", "green") : pill("Deaktiviert")}</div>`;
  if (!tf.enabled) {
    el.innerHTML = `${head}<div class="pk-stack"><p class="pk-muted">Schützt die Anmeldung zusätzlich mit einem 6-stelligen Code aus einer Authenticator-App (TOTP), z.&nbsp;B. Microsoft oder Google Authenticator, Bitwarden, 1Password. Wer nur das Passwort kennt, kommt dann nicht mehr hinein.</p>
      <div class="pk-actions pk-actions--end"><button class="pk-btn" type="button" data-setup>${icon("shield")} Einrichten</button></div></div>`;
    qs("[data-setup]", el).onclick = (e) => busy(e.currentTarget, () => totpSetup(reload));
    return;
  }
  const low = tf.recovery_left < 4;
  el.innerHTML = `${head}<div class="pk-stack"><p class="pk-muted">Eingeschaltet seit ${esc(fmtTime(tf.since, true))}. Bei der Anmeldung fragt die Appliance nach dem Passwort und dem Code aus der Authenticator-App.</p>
    ${kv([["Wiederherstellungscodes", `${int(tf.recovery_left)} übrig<div class="pk-help">Für die Anmeldung, wenn das Telefon fehlt. Jeder Code gilt einmal.</div>`]])}
    ${low ? callout("yellow", "Bald neue Wiederherstellungscodes erzeugen", "Es sind nur noch wenige übrig. Erzeuge neue, solange du dein Telefon hast.") : ""}
    <div class="pk-actions pk-actions--end"><button class="pk-btn pk-btn--plain" type="button" data-off>Ausschalten</button><button class="pk-btn pk-btn--plain" type="button" data-rec>${icon("key")} Neue Wiederherstellungscodes</button></div></div>`;
  qs("[data-rec]", el).onclick = () => formDialog({
    title: "Neue Wiederherstellungscodes", button: "Erzeugen", cls: "",
    text: "Die bisherigen Codes werden damit ungültig.",
    fields: [stPw()],
    submit: async (v) => { const r = await POST("/api/account/totp/recovery", v); setTimeout(() => recoveryDialog(r.recovery, reload), 0); },
  });
  qs("[data-off]", el).onclick = () => formDialog({
    title: "Zwei-Faktor-Anmeldung ausschalten", tone: "red", button: "Ausschalten", cls: "",
    text: "Danach reicht wieder das Passwort für die Anmeldung. Der Eintrag in der Authenticator-App kann gelöscht werden.",
    fields: [stPw()],
    submit: async (v) => { await POST("/api/account/totp/disable", v); toast("Zwei-Faktor-Anmeldung ausgeschaltet."); reload(); },
  });
}

async function totpSetup(reload) {
  let r;
  try { r = await POST("/api/account/totp/setup"); } catch (err) { return toastErr(err); }
  const steps = `<div class="pb-qrrow"><div class="pb-qr" role="img" aria-label="QR-Code für ${esc(r.issuer)} – ${esc(r.account)}">${r.qr}</div>
      <ol class="pk-bullets pb-steplist">
        <li>In der Authenticator-App einen neuen Eintrag hinzufügen und den <b>QR-Code scannen</b>.</li>
        <li>Kein Scanner zur Hand? Diesen Schlüssel von Hand eingeben (zeitbasiert, 6 Stellen):${codeBlock(r.secret)}</li>
        <li>Den Code eingeben, den die App jetzt anzeigt.</li></ol></div>`;
  formDialog({
    title: "Zwei-Faktor-Anmeldung einrichten", button: "Einschalten",
    fields: [{ type: "html", name: "qr", wide: true, html: steps },
      { name: "code", label: "Code aus der App", required: true, mono: true, placeholder: "123456", autocomplete: "one-time-code", wide: true }, stPw()],
    onMount: (d) => { const c = qs('[name="code"]', d); c.setAttribute("inputmode", "numeric"); c.focus(); },
    submit: async (v) => { const res = await POST("/api/account/totp/enable", v); setTimeout(() => recoveryDialog(res.recovery, reload, true), 0); },
  });
}

// recoveryDialog shows new recovery codes once; they cannot be shown again.
function recoveryDialog(codes, reload, fresh) {
  const text = codes.join("\n");
  const d = openDialog(dialogHTML({
    title: fresh ? "Eingeschaltet – Wiederherstellungscodes sichern" : "Neue Wiederherstellungscodes",
    body: `<p>Mit diesen Codes kommst du hinein, wenn das Telefon verloren oder kaputt ist. Jeder Code gilt einmal.</p>${codeBlock(text)}
      ${callout("yellow", "Sie werden nur jetzt angezeigt", "Bitte ausdrucken oder im Passwort-Manager ablegen.")}`,
    foot: `<div class="pk-actions pb-foot-left"><button class="pk-btn pk-btn--plain" type="button" data-file>${icon("download")} Als Datei laden</button></div><button class="pk-btn" type="button" data-done>Codes sind gesichert</button>`,
  }));
  qs("[data-file]", d).onclick = () => stDownload(`PK95 ProxBackup – Wiederherstellungscodes (${state.user})\n\n${text}\n`, "text/plain", "pk95proxbackup-wiederherstellungscodes.txt");
  qs("[data-done]", d).onclick = () => d.close();
  d.addEventListener("close", reload);
  qs("[data-pk-copy]", d).focus();
}

// ---------- Verschlüsselung der Sicherungen ----------
// keyPill marks a backup that is encrypted (a property, so grey).
const keyPill = (fp) => fp ? `<span class="pk-tag" ${tip(`Verschlüsselt, Schlüssel ${fp.slice(0, 23)}`)}>${icon("lock")} verschlüsselt</span>` : "";

function storageKeyCell(fp, name) {
  if (!fp) return pill("Unverschlüsselt");
  if (!name) return `${pill("Schlüssel fehlt", "yellow")}<small class="pk-mono pk-break--any">nicht in der Appliance · ${esc(fp.slice(0, 23))}</small>`;
  return `${pill("Verschlüsselt", "green")}<small class="pk-break--any">${esc(name)}</small>`;
}

SET_PAGES.verschluesselung = async (box) => {
  const r = await GET("/api/enckeys");
  const reload = () => SET_PAGES.verschluesselung(box);
  const missing = r.storages.filter((s) => s.state === "missing");
  const unsaved = r.keys.filter((k) => !k.saved);
  const plain = r.storages.filter((s) => s.state === "plain");
  const stAct = (s, i) => s.state === "plain" ? stBtn(`data-st="${i}"`, "lock", `Verschlüsselung für ${s.storage} einschalten`)
    : s.state === "missing" ? stBtn(`data-st="${i}"`, "download", `Schlüssel für ${s.storage} importieren`) : stBtn(`data-st="${i}"`, "pencil", `Verschlüsselung für ${s.storage} ändern`);
  const stRows = r.storages.map((s, i) => `<tr><td class="pk-break--any"><b>${esc(s.storage)}</b>${s.disabled ? ' <span class="pk-badge">Deaktiviert</span>' : ""}<small>${esc(s.cluster_name)}</small><small class="pk-alt-800">${esc(s.target)}</small></td>
      <td data-label="Ziel" class="pk-col-800 pk-break--any">${esc(s.target)}</td><td data-label="Verschlüsselung">${storageKeyCell(s.key_fp, s.key_name)}</td>
      <td class="pk-table__act">${stAct(s, i)}</td></tr>`).join("");
  const keyRows = r.keys.map((k) => `<tr><td class="pk-break--any"><b>${esc(k.name)}</b><small><span class="pk-mono" ${tip("Fingerabdruck")}>${esc(k.short)}</span> · erstellt ${esc(fmtTime(k.created, true))}</small></td>
      <td data-label="Verwendet von" class="pk-break--any">${k.used.length ? k.used.map((u) => `<div>${esc(u.cluster_name)} / <b>${esc(u.storage)}</b></div>`).join("") : k.unconfirmed ? `${pill("Nicht bestätigt", "yellow")}<small>Proxmox VE hat das Eintragen nicht bestätigt. Verwendet ihn kein Speicher, kann er gelöscht werden.</small>` : '<span class="pk-muted">nicht in Proxmox VE</span>'}</td>
      <td data-label="Kopie außer Haus">${k.saved ? pill("Gesichert", "green") : pill("Noch nicht", "yellow")}</td>
      <td class="pk-table__act">${stBtn(`data-show="${esc(k.id)}"`, "key", `${k.name} anzeigen und sichern`)}${stBtn(`data-ren="${esc(k.id)}"`, "pencil", `${k.name} umbenennen`)}${stBtn(`data-delkey="${esc(k.id)}"`, "trash", `${k.name} löschen`, true)}</td></tr>`).join("");
  box.innerHTML = `${(r.errors || []).map((e) => callout("red", "Proxmox VE nicht erreichbar", esc(e))).join("")}
    ${missing.length ? callout("yellow", `${missing.length === 1 ? "Ein Speicher verschlüsselt" : missing.length + " Speicher verschlüsseln"} mit einem Schlüssel, den die Appliance nicht hat`,
    "Fällt Proxmox VE aus, sind diese Sicherungen ohne den Schlüssel verloren. Bitte importieren – Proxmox VE hat ihn auf jedem Knoten unter <span class=\"pk-mono pk-break--any\">/etc/pve/priv/storage/&lt;speicher&gt;.enc</span>.") : ""}
    ${unsaved.length ? callout("yellow", `${unsaved.length === 1 ? "Ein Schlüssel ist" : unsaved.length + " Schlüssel sind"} noch nicht außer Haus gesichert`,
      "Die Appliance verwahrt die Schlüssel und nimmt sie in ihre eigene Sicherung auf. Für den Fall, dass alles weg ist, gehört zusätzlich eine Kopie in den Tresor: ausdrucken oder im Passwort-Manager ablegen.") : ""}
    ${panel("Verschlüsselte Sicherungen", `<div class="pk-pad pk-stack"><p class="pk-muted">Proxmox VE verschlüsselt jede Sicherung, bevor sie den Knoten verlässt (AES-256-GCM). Auf dem Backup-Server, den Wechsel- und Archiv-Platten und in Kopien liegen dann nur verschlüsselte Daten – wer eine Platte findet, kann damit nichts anfangen. Prüfen, Aufräumen und Kopieren funktionieren wie bisher; für Wiederherstellungen und Restore-Tests trägt die Appliance den passenden Schlüssel selbst ein.</p>
      ${plain.length && !missing.length ? `<p class="pk-help">Beim Einschalten überträgt die nächste Sicherung jedes Gasts noch einmal alles (verschlüsselte Daten lassen sich nicht mit den bisherigen zusammenlegen) und braucht entsprechend Platz. Die alten, unverschlüsselten Stände verschwinden nach und nach über die Aufbewahrung.</p>` : ""}</div>
      ${r.storages.length ? tableWrap(sortTh("Speicher in Proxmox VE") + sortTh("Ziel", "pk-col-800") + sortTh("Verschlüsselung") + stActs, stRows)
    : `<div class="pk-pad">${empty("Kein PBS-Speicher in Proxmox VE", "Hier stehen die Speicher, über die Proxmox VE auf die Backup-Server sichert. Unter Datastores „Mit Proxmox VE verbinden“ wählen.", `<a class="pk-btn" href="/datastores" data-go>Zu den Datastores</a>`, "database")}</div>`}`, { flush: true })}
    ${panel("Schlüssel", r.keys.length ? tableWrap(sortTh("Name") + th("Verwendet von") + sortTh("Kopie außer Haus") + stActs, keyRows)
    : `<div class="pk-pad">${empty("Noch kein Schlüssel", "Beim Einschalten der Verschlüsselung erzeugt die Appliance einen. Einen vorhandenen Schlüssel holst du mit „Importieren“ herein.", "", "key")}</div>`,
  { flush: true, actions: `<div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-import>${icon("download")} Importieren</button><button class="pk-btn" type="button" data-new>${icon("plus")} Neuer Schlüssel</button></div>` })}`;
  qsa("[data-st]", box).forEach((b) => b.onclick = () => {
    const st = r.storages[+b.dataset.st];
    if (st.state === "missing") importKeyDialog(reload, st);
    else storageKeyDialog(st, r.keys, reload);
  });
  qs("[data-import]", box).onclick = () => importKeyDialog(reload);
  qs("[data-new]", box).onclick = () => formDialog({
    title: "Neuer Schlüssel", button: "Erzeugen", cls: "",
    text: "Ein Schlüssel kann für mehrere Speicher und Cluster gelten. Eingesetzt wird er beim Einschalten der Verschlüsselung eines Speichers.",
    fields: [{ name: "name", label: "Name", required: true, placeholder: "z. B. Kunde Müller", wide: true }],
    submit: async (v) => { const res = await POST("/api/enckeys", v); setTimeout(() => keyDialog(res.id, reload, true), 0); },
  });
  qsa("[data-show]", box).forEach((b) => b.onclick = () => keyDialog(b.dataset.show, reload));
  qsa("[data-ren]", box).forEach((b) => b.onclick = () => {
    const k = r.keys.find((x) => x.id === b.dataset.ren);
    formDialog({ title: `${k.name} umbenennen`, cls: "", fields: [{ name: "name", label: "Name", required: true, value: k.name, wide: true }],
      submit: async (v) => { await PUT(`/api/enckeys/${enc(k.id)}`, { name: v.name }); toast("Gespeichert."); reload(); } });
  });
  qsa("[data-delkey]", box).forEach((b) => b.onclick = () => {
    const k = r.keys.find((x) => x.id === b.dataset.delkey);
    formDialog({
      title: `Schlüssel „${k.name}“ löschen?`, tone: "red", button: "Löschen", cls: "",
      text: "Sicherungen, die mit diesem Schlüssel verschlüsselt sind, lassen sich danach nur noch mit einer Kopie (Papier oder Datei) wiederherstellen. Solange ein Speicher in Proxmox VE ihn verwendet, geht das Löschen nicht.",
      fields: [stPw()],
      submit: async (v) => { await POST(`/api/enckeys/${enc(k.id)}/delete`, v); toast("Schlüssel gelöscht."); reload(); },
    });
  });
};

// storageKeyDialog switches encryption of a PVE storage on, to another key or off.
function storageKeyDialog(st, keys, reload) {
  const on = st.state !== "plain";
  const opts = [["new", "Neuer Schlüssel", "Die Appliance erzeugt einen Schlüssel und verwahrt ihn."],
    ...keys.map((k) => [k.id, k.name, k.short + (!k.used ? "" : k.used.length ? " · schon für " + k.used.map((u) => u.storage).join(", ") : " · noch nicht verwendet")])];
  if (on) opts.push(["", "Nicht mehr verschlüsseln", "Neue Sicherungen wieder unverschlüsselt. Bisherige brauchen weiter den Schlüssel."]);
  formDialog({
    title: `Verschlüsselung für ${st.storage}`, button: on ? "Übernehmen" : "Einschalten",
    text: `${esc(st.cluster_name)}${st.target ? " · " + esc(st.target) : ""}. Gilt für neue Sicherungen. Die nächste Sicherung jedes Gasts überträgt einmal alles neu und braucht entsprechend Platz; die bisherigen Stände bleiben lesbar.`,
    fields: [{ name: "key", type: "radio", label: "Schlüssel", value: st.key_id || (keys[0]?.id ?? "new"), options: opts }],
    submit: async (v) => {
      if (v.key === (st.key_id || undefined)) return;
      const res = await PUT(`/api/pve/${st.cluster}/storages/${enc(st.storage)}/key`, { key: v.key ?? "" });
      toast(v.key ? "Verschlüsselung eingeschaltet." : "Verschlüsselung ausgeschaltet.");
      await reload();
      if (res.new_key) setTimeout(() => keyDialog(res.new_key, reload, true), 0);
    },
  });
}

function importKeyDialog(reload, st) {
  formDialog({
    title: "Schlüssel importieren", button: "Importieren",
    text: st ? `Der Speicher <b>${esc(st.storage)}</b> in ${esc(st.cluster_name)} verschlüsselt mit dem Schlüssel <span class="pk-mono pk-break--any">${esc(st.key_fp.slice(0, 23))}</span>. Auf einem Knoten in der Shell ausgeben und hier einfügen:`
      : "Schlüsseldatei (JSON) oder Papierschlüssel einfügen, z.&nbsp;B. von einer alten Appliance, aus Proxmox VE oder von einer fremden Platte. Die Appliance prüft den Fingerabdruck und meldet Tippfehler.",
    fields: [...(st ? [{ type: "html", wide: true, html: codeBlock(`cat ${shq(`/etc/pve/priv/storage/${st.storage}.enc`)}`) }] : []),
      { name: "name", label: "Name", value: st ? `${st.cluster_name} / ${st.storage}` : "", wide: true },
      { name: "key", label: "Schlüssel", type: "textarea", rows: 8, mono: true, required: true, wide: true, placeholder: '{"kdf":null,"created":"…","data":"…","fingerprint":"…"}' }],
    submit: async (v) => {
      const res = await POST("/api/enckeys", v);
      toast(res.existed ? `Den Schlüssel gab es schon („${res.name}“).` : "Schlüssel importiert.");
      reload();
    },
  });
}

// keyDialog shows a key for saving it outside: QR code, text, paper key, file.
async function keyDialog(id, reload, fresh) {
  let k;
  try { k = await GET(`/api/enckeys/${enc(id)}`); } catch (err) { return toastErr(err); }
  const d = openDialog(dialogHTML({
    title: fresh ? "Neuen Schlüssel sichern" : `Schlüssel „${k.name}“`,
    body: `<p class="pk-muted">Ohne diesen Schlüssel lassen sich die verschlüsselten Sicherungen nicht wiederherstellen – auch nicht von den USB-Platten. Die Appliance verwahrt ihn und nimmt ihn in ihre eigene Sicherung auf. <b>Zusätzlich gehört eine Kopie in den Tresor:</b> ausdrucken oder als Datei im Passwort-Manager ablegen, getrennt von den Platten.</p>
      <div class="pb-qrrow"><div class="pb-qr" role="img" aria-label="Papierschlüssel als QR-Code">${k.qr}</div>
        <div class="pk-stack">${kv([["Name", `<span class="pk-break--any">${esc(k.name)}</span>`], ["Fingerabdruck", `<span class="pk-mono pk-break--any">${esc(k.fingerprint)}</span>`],
    ["Erstellt", esc(fmtTime(k.created, true))], ["Kopie außer Haus", k.saved ? `${pill("Gesichert", "green")} am ${esc(fmtTime(k.saved, true))}` : pill("Noch nicht", "yellow")]])}
        ${codeBlock(k.paper)}</div></div>`,
    foot: `<div class="pk-actions pb-foot-left"><a class="pk-btn pk-btn--plain" href="/api/enckeys/${esc(enc(id))}/paper" target="_blank" rel="noopener">${icon("printer")} Papierschlüssel drucken</a><button class="pk-btn pk-btn--plain" type="button" data-file>${icon("download")} Als Datei laden</button></div>
      ${k.saved ? `<button class="pk-btn" type="button" data-pk-close>Schließen</button>` : `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Später</button><button class="pk-btn" type="button" data-saved>Schlüssel ist gesichert</button>`}`,
  }), "wide");
  qs("[data-file]", d).onclick = () => stDownload(k.key + "\n", "application/json", `pk95-schluessel-${k.fingerprint.replaceAll(":", "").slice(0, 8)}.json`);
  const sv = qs("[data-saved]", d);
  if (sv) sv.onclick = () => run(sv, async () => { await PUT(`/api/enckeys/${enc(id)}`, { saved: true }); d.close(); }, "Vermerkt.");
  d.addEventListener("close", () => { if (reload) reload(); });
}

// ---------- Löschschutz ----------
SET_PAGES.loeschschutz = async (box) => {
  const r = await GET("/api/protect");
  const reload = () => SET_PAGES.loeschschutz(box);
  const set = r.settings;
  const stateCell = (g) => g.state === "protected" ? pill("Darf nicht löschen", "green")
    : g.state === "open" ? pill("Darf löschen", "yellow") : pill("Nicht änderbar");
  const act = (g, i) => g.state === "open" && !g.problem ? stBtn(`data-guard="${i}|1"`, "shield", `Löschschutz für ${g.storage} einschalten`)
    : g.state === "protected" ? stBtn(`data-guard="${i}|0"`, "x", `Löschschutz für ${g.storage} aufheben`) : "";
  const rows = r.storages.map((g, i) => `<tr><td class="pk-break--any"><b>${esc(g.storage)}</b><small>${esc(g.cluster_name)}</small></td>
      <td data-label="Ziel und Zugang" class="pk-break--any">${esc(g.server_name || "?")} / <b>${esc(g.datastore)}</b><small class="pk-mono">${esc(g.auth_id)}</small></td>
      <td data-label="Löschrecht">${stateCell(g)}${g.problem ? `<small class="pk-break--any">${esc(g.problem)}</small>` : ""}
        ${g.retention.length ? `<small class="pk-break--any">Achtung, räumt selbst auf: ${g.retention.map(esc).join("; ")}</small>` : ""}</td>
      <td class="pk-table__act">${act(g, i)}</td></tr>`).join("");
  const open = r.storages.filter((g) => g.state === "open" && !g.problem).length;
  const auto = r.auto || {};
  box.innerHTML = `${(r.errors || []).map((e) => callout("red", "Nicht erreichbar", esc(e))).join("")}
    ${panel("Proxmox VE darf nicht löschen", `<div class="pk-pad pk-stack"><p class="pk-muted">Übernimmt jemand Proxmox VE – etwa Erpressersoftware mit Root-Zugang –, kann er über dessen Zugang zum Backup-Server auch die Sicherungen löschen. Mit Löschschutz darf Proxmox VE nur noch sichern und lesen (Rolle <span class="pk-mono">DatastoreBackup</span> statt <span class="pk-mono">DatastorePowerUser</span>). Wiederherstellen geht weiter; das Aufräumen alter Stände übernimmt der Backup-Server nach der Aufbewahrung des Datastores.</p></div>
      ${r.storages.length ? tableWrap(sortTh("Speicher in Proxmox VE") + sortTh("Ziel und Zugang") + sortTh("Löschrecht") + stActs, rows)
    : `<div class="pk-pad">${empty("Kein PBS-Speicher in Proxmox VE", "Hier steht, was Proxmox VE auf den Backup-Servern löschen darf. Unter Datastores „Mit Proxmox VE verbinden“ wählen.", `<a class="pk-btn" href="/datastores" data-go>Zu den Datastores</a>`, "database")}</div>`}
      <div class="pk-pad">${stSwitch("data-newst", set.new_storages, "Neue Speicher gleich ohne Löschrecht eintragen", "Gilt für Speicher, die die Appliance in Proxmox VE einträgt – auch die für Wiederherstellungen.")}</div>`,
  { flush: true, actions: open > 1 ? `<button class="pk-btn" type="button" data-all>${icon("shield")} Alle schützen</button>` : "" })}
    <div class="pk-grid pk-grid--l">
      ${panel("Monats- und Jahresstände schützen", `<form class="pk-form" data-auto novalidate>
        <p class="pk-form__wide pk-muted">Die letzte Sicherung jedes Monats bzw. Jahres bekommt auf dem Backup-Server den Schutz-Vermerk: Weder die Aufbewahrung noch ein Löschbefehl entfernt sie. Fällt ein Stand aus dem Zeitraum, hebt die Appliance den Schutz wieder auf. Gilt für feste Datastores, nicht für Wechsel- und Archiv-Platten.</p>
        ${formError()}
        ${field({ name: "months", label: "Monatsstände (Anzahl Monate)", type: "number", min: 0, value: set.months, hint: "0 = aus. Zum Beispiel 12: ein Stand je Monat für ein Jahr." })}
        ${field({ name: "years", label: "Jahresstände (Anzahl Jahre)", type: "number", min: 0, value: set.years, hint: "0 = aus. Zum Beispiel 3." })}
        <p class="pk-form__wide pk-help">${auto.last ? `${int(auto.protected)} ${auto.protected === 1 ? "Sicherung" : "Sicherungen"} von der Appliance geschützt · zuletzt angewandt ${esc(fmtAgo(auto.last))}` : "Noch nicht angewandt."}</p>
        ${auto.error ? `<span class="pk-form__wide pk-error">${icon("warn")}<span>${esc(auto.error)}</span></span>` : ""}
        ${saveRow("Speichern", `<button class="pk-btn pk-btn--plain" type="button" data-run>Jetzt anwenden</button>`)}</form>`)}
      ${panel("Alarm bei auffälligem Löschen", `<p class="pk-muted">Alle zehn Minuten vergleicht die Appliance die Sicherungen der festen Datastores mit dem letzten Stand. Verschwinden alle Sicherungen eines Servers oder mehr als ein Fünftel auf einmal, kommt eine kritische Meldung per Mail, Telegram oder Push. Was du in der Appliance selbst löschst, zählt nicht. Das normale Aufräumen nach der Aufbewahrung bleibt darunter.</p>`, { actions: pill("Immer aktiv", "green") })}
    </div>
    <section class="pk-panel pk-panel--flush" id="auffaellig" data-arules>${loadingPanel()}</section>`;
  anomalyRulesPanel(qs("[data-arules]", box));
  stOnSwitch(qs("[data-newst]", box), async (on) => { await PUT("/api/protect", { ...set, new_storages: on }); set.new_storages = on; toast("Gespeichert."); });
  formSubmit(qs("[data-auto]", box), async (v) => { await PUT("/api/protect", { ...set, months: v.months, years: v.years }); toast("Gespeichert – wird jetzt angewandt."); setTimeout(reload, 1500); });
  const rb = qs("[data-run]", box);
  rb.onclick = () => run(rb, async () => { await POST("/api/protect/run"); reload(); }, "Angewandt.");
  const guard = async (g, on) => {
    if (on && g.retention.length && !(await confirmDialog({ title: `${g.storage}: Proxmox VE räumt selbst auf`, tone: "", button: "Trotzdem schützen",
      text: `Eingestellt ist: ${g.retention.map(esc).join("; ")}. Mit Löschschutz schlägt dieses Aufräumen fehl (die Sicherung selbst gelingt). Besser: die Aufbewahrung im Datastore einstellen und im Job auf „vom Speicher“ stellen.` }))) return false;
    if (!on && !(await confirmDialog({ title: `Löschschutz für ${g.storage} aufheben?`, tone: "", button: "Freigeben",
      text: "Proxmox VE darf danach wieder Sicherungen auf dem Backup-Server löschen – auch jemand, der Proxmox VE übernimmt." }))) return false;
    await PUT(`/api/protect/storages/${enc(g.cluster)}/${enc(g.storage)}`, { protected: on });
    return true;
  };
  qsa("[data-guard]", box).forEach((b) => b.onclick = async () => {
    const [i, on] = b.dataset.guard.split("|");
    await run(b, async () => { if (await guard(r.storages[+i], on === "1")) { toast(on === "1" ? "Löschschutz eingeschaltet." : "Löschschutz aufgehoben."); reload(); } });
  });
  const all = qs("[data-all]", box);
  if (all) all.onclick = () => run(all, async () => {
    for (const g of r.storages.filter((x) => x.state === "open" && !x.problem)) await guard(g, true);
    toast("Löschschutz eingeschaltet."); reload();
  });
};

// anomalyRulesPanel shows what the appliance learned as normal per guest and from where on a
// backup is unusual, with the limits for all guests and for single ones.
async function anomalyRulesPanel(p) {
  let r;
  try { r = await GET("/api/anomalies/rules"); } catch (e) { p.innerHTML = `<div class="pk-pad">${stFailed(e)}</div>`; return; }
  const num = (f) => String(f).replace(".", ",");
  const shrinkText = (pct) => pct > 0 ? `unter ${pct} % der üblichen Größe` : "nie wegen der Größe";
  const ruleText = (x) => x.off ? "nicht geprüft" : `ab dem ${num(x.factor)}-Fachen, mindestens ${num(x.min_up_gib)} GiB · ${shrinkText(x.shrink_pct)}`;
  const d = r.rules.default;
  // one line per guest: the datastore with the newest backup, the others named below it
  const byGuest = new Map();
  for (const g of r.guests) {
    const k = g.type + "/" + g.guest_id;
    if (!byGuest.has(k)) byGuest.set(k, { ...g, more: [] }); else byGuest.get(k).more.push(g.server_name + " / " + g.store);
  }
  const rows = [...byGuest.values()];
  const limitCell = (g) => {
    if (g.rule.off) return '<span class="pk-muted">wird nicht geprüft</span>';
    if (g.count < g.need) return `<span class="pk-muted">lernt noch (${int(g.count)} von ${int(g.need)} Sicherungen)</span>`;
    return `über ${esc(fmtBytes(g.burst_at))} neue Daten${g.shrink_at ? `<small>oder kleiner als ${esc(fmtBytes(g.shrink_at))}</small>` : ""}`;
  };
  const usual = (g) => g.count ? `${esc(fmtBytes(g.normal_up))} neue Daten${g.normal_size ? `<small>${esc(fmtBytes(g.normal_size))} groß</small>` : ""}` : NONE;
  const shrinkOpts = (cur) => {
    const o = [[75, "unter 75 %"], [50, "unter 50 %"], [33, "unter 33 %"], [25, "unter 25 %"], [-1, "nie"]];
    if (!o.some(([v]) => v === cur)) o.unshift([cur, `unter ${cur} %`]);
    return o.map(([v, l]) => [String(v), l]);
  };
  const ruleFields = (x) => [
    { name: "factor", label: "Neue Daten: auffällig ab dem …-Fachen", type: "number", min: 1.5, step: 0.5, value: x.factor, hint: "Des Üblichen. Standard 5." },
    { name: "min_up_gib", label: "… und mindestens (GiB)", type: "number", min: 0.1, step: 0.1, value: x.min_up_gib, hint: "Schützt kleine Gäste vor Meldungen um wenige MiB. Standard 1." },
    { name: "shrink_pct", label: "Größe: auffällig", type: "select", value: String(x.shrink_pct), options: shrinkOpts(x.shrink_pct), hint: "Nur bei Gästen ab 1 GiB. Standard unter 50 %." },
  ];
  const ruleOf = (v) => ({ factor: v.factor, min_up_gib: v.min_up_gib, shrink_pct: Number(v.shrink_pct) });
  const guestName = (g) => `${guestKind(g.type)} ${g.guest_id}${g.name ? " " + g.name : ""}`;
  const over = (g) => (g.burst_at && g.last_up >= g.burst_at) || (g.shrink_at && g.last_size && g.last_size < g.shrink_at);
  const own = (g) => g.own ? `<span class="pk-tag">${g.rule.off ? "Aus" : "Eigene"}</span>` : '<span class="pk-muted">wie alle</span>';
  p.innerHTML = `<div class="pk-panel__head"><h2 class="pk-panel__title">Auffällige Sicherungen erkennen</h2>
      <div class="pk-filters">${rows.length > 8 ? searchBox('data-pk-filter="#ar-table"', "", "Gast suchen …") : ""}${can("admin") ? `<button class="pk-btn pk-btn--plain" type="button" data-arall>${icon("pencil")} Grenzen ändern</button>` : ""}</div></div>
    <div class="pk-pad pk-stack"><p class="pk-muted">Die Appliance lernt je Gast, wie viele neue Daten eine Sicherung üblich schickt und wie groß sie ist – aus den letzten 14 Sicherungen, frühestens ab der fünften. Was deutlich darüber oder darunter liegt, meldet sie und schützt den letzten unauffälligen Stand. Wer eine Meldung als geprüft markiert, macht den neuen Wert zum üblichen.</p>
      <p><b>Für alle Gäste:</b> ${esc(ruleText(d))}</p></div>
    ${rows.length ? tableWrap(sortTh("Gast") + th("Üblich", "pk-col-1280") + th("Auffällig bei") + sortTh("Letzte Sicherung") + th("Grenzen", "pk-col-800") + stActs,
    rows.map((g, i) => `<tr>
        <td class="pk-break--any" data-value="${esc(g.type)}${String(g.guest_id).padStart(9, "0")}"><b><span class="pk-tag">${guestKind(g.type)}</span> ${esc(g.guest_id)} ${esc(g.name || "")}</b><small>${esc(g.server_name || g.server_id)} / ${esc(g.store)}${g.more.length ? ` · auch ${esc(g.more.join(", "))}` : ""}</small>${g.since ? `<small>gezählt ab ${esc(fmtTime(g.since, true))}</small>` : ""}<small class="pk-alt-800">Grenzen: ${g.own ? (g.rule.off ? "aus" : "eigene") : "wie alle"}</small></td>
        <td data-label="Üblich" class="pk-col-1280">${usual(g)}</td>
        <td data-label="Auffällig bei">${limitCell(g)}<small class="pk-alt-1280">üblich: ${g.count ? esc(fmtBytes(g.normal_up)) + " neue Daten" : "—"}</small></td>
        <td data-label="Letzte Sicherung" data-value="${int(g.last)}">${over(g) ? `${pill("Über der Grenze", "yellow")} ` : ""}${esc(fmtBytes(g.last_up))} neue Daten<small>${esc(fmtAgo(g.last))}${g.last_size ? " · " + esc(fmtBytes(g.last_size)) + " groß" : ""}</small></td>
        <td data-label="Grenzen" class="pk-col-800">${own(g)}</td>
        <td class="pk-table__act">${can("admin") ? stBtn(`data-arg="${i}"`, "pencil", `Grenzen für ${guestName(g)}`) : ""}</td></tr>`).join(""), "", 'id="ar-table" data-table="arules"')
    : `<div class="pk-pad">${empty("Noch keine Sicherungen gelernt", "Hier steht je Gast, was üblich ist und ab wann eine Sicherung auffällt. Die Appliance liest die Sicherungen der Backup-Server alle zehn Minuten.", "", "chart")}</div>`}`;
  if (location.hash === "#auffaellig") p.scrollIntoView({ block: "start" });
  const again = () => anomalyRulesPanel(p);
  const all = qs("[data-arall]", p);
  if (all) all.onclick = () => formDialog({
    title: "Grenzen für alle Gäste", cls: "",
    text: "Gilt für neue Sicherungen. Gäste mit eigenen Grenzen behalten ihre.",
    fields: ruleFields(d),
    extraButtons: `<button class="pk-btn pk-btn--plain" type="button" data-shipped>Standard</button>`,
    onMount: (dlg) => { qs("[data-shipped]", dlg).onclick = () => { const s = r.shipped; qs('[name="factor"]', dlg).value = s.factor; qs('[name="min_up_gib"]', dlg).value = s.min_up_gib; qs('[name="shrink_pct"]', dlg).value = String(s.shrink_pct); dlg.dataset.dirty = "1"; }; },
    submit: async (v) => { await PUT("/api/anomalies/rules", ruleOf(v)); toast("Gespeichert."); again(); },
  });
  qsa("[data-arg]", p).forEach((b) => b.onclick = () => {
    const g = rows[+b.dataset.arg];
    const mode = !g.own ? "common" : g.rule.off ? "off" : "own";
    formDialog({
      title: `Grenzen für ${guestName(g)}`, cls: "",
      text: "Für Gäste, deren Daten von Natur aus stark schwanken – etwa ein Datenbank- oder Dateiserver mit großen Umzügen.",
      fields: [
        { name: "mode", type: "radio", label: "Prüfen", value: mode, options: [["common", "Wie bei allen Gästen", ruleText(d)], ["own", "Eigene Grenzen"], ["off", "Nicht prüfen", "Keine Meldungen für diesen Gast."]] },
        ...ruleFields(g.rule),
      ],
      onMount: (dlg) => {
        const show = () => { const ownNow = formValues(qs("form", dlg)).mode === "own"; ["factor", "min_up_gib", "shrink_pct"].forEach((n) => { qs(`[data-field="${n}"]`, dlg).hidden = !ownNow; }); };
        qsa('[name="mode"]', dlg).forEach((x) => x.addEventListener("change", show));
        show();
      },
      submit: async (v) => {
        await PUT(`/api/anomalies/rules/${enc(g.type)}/${enc(g.guest_id)}`, v.mode === "off" ? { off: true } : v.mode === "own" ? ruleOf(v) : {});
        toast("Gespeichert."); again();
      },
    });
  });
}

// ---------- Konten und Protokoll ----------
const ROLE_HELP = {
  admin: "Alles, auch Einstellungen, Verbindungen, Schlüssel und Konten.",
  operator: "Alltag: jetzt sichern, wiederherstellen, Restore-Tests und Kopien starten, USB-Platten ein- und aushängen, prüfen und freigeben. Keine Einstellungen.",
  files: "Für Kunden: einzelne Dateien und Ordner aus Sicherungen herunterladen. Sonst nur ansehen – keine ganzen VMs zurückspielen, nichts starten oder ändern.",
  viewer: "Sieht alles, ändert nichts. Keine Dateien aus Sicherungen, keine Schlüssel.",
};
const roleOptions = () => Object.keys(ROLE_HELP).map((k) => [k, ROLE_NAMES[k], ROLE_HELP[k]]);

SET_PAGES.konten = async (box) => {
  const r = await GET("/api/users");
  const reload = () => SET_PAGES.konten(box);
  const twoFactor = (u) => {
    const subs = [];
    let b;
    if (u.totp) { b = pill("Aktiv", "green"); if (u.totp_required) subs.push("vorgeschrieben"); }
    else if (u.must_set_up && u.invite) b = pill("Vorgeschrieben");
    else if (u.must_set_up) { b = pill("Nicht eingerichtet", "yellow"); subs.push("vorgeschrieben"); }
    else b = pill("Deaktiviert");
    if (u.passkeys) subs.push(u.passkeys === 1 ? "1 Passkey" : `${int(u.passkeys)} Passkeys`);
    return b + subs.map((x) => `<small>${x}</small>`).join("");
  };
  const ib = (u, act, ic, label, red) => stBtn(`data-u${act}="${esc(u.id)}"`, ic, label, red);
  const rows = r.users.map((u) => `<tr><td class="pk-break--any"><b>${esc(u.username)}</b>${u.me ? ' <span class="pk-tag">Du</span>' : u.invite ? (u.invite.expired ? " " + pill("Einladung abgelaufen", "red") : " " + pill("Eingeladen", "blue")) : ""}
        <small>${u.invite ? `${esc(u.invite.email)}, Link ${u.invite.expired ? "galt" : "gilt"} bis ${esc(fmtTime(u.invite.expires, true))}` : `angelegt ${esc(fmtTime(u.created, true))}`}</small>
        <small class="pk-alt-800">zuletzt angemeldet ${u.last_login ? esc(fmtAgo(u.last_login)) : "nie"}</small></td>
      <td data-label="Rolle">${esc(ROLE_NAMES[u.role] || u.role)}</td>
      <td data-label="Zwei-Faktor">${twoFactor(u)}</td>
      <td data-label="Zuletzt angemeldet" class="pk-col-800" data-value="${int(u.last_login)}">${u.last_login ? esc(fmtAgo(u.last_login)) : '<span class="pk-muted">nie</span>'}</td>
      <td class="pk-table__act">${ib(u, "edit", "pencil", `${u.username}: Rolle und Zwei-Faktor`)}${u.invite ? ib(u, "invite", "envelope", `${u.username} erneut einladen`) : ""}${u.me ? "" : `${ib(u, "pw", "key", u.invite ? `Passwort von ${u.username} selbst festlegen` : `Neues Passwort für ${u.username}`)}${u.totp ? ib(u, "totp", "shield", `Zwei-Faktor von ${u.username} zurücksetzen (Telefon verloren)`) : ""}${u.passkeys ? ib(u, "pk", "lock", `Passkeys von ${u.username} entfernen (Gerät verloren)`) : ""}${ib(u, "del", "trash", `${u.username} löschen`, true)}`}</td></tr>`).join("");
  box.innerHTML = `${panel("Benutzer", `<div class="pk-pad"><p class="pk-muted">Wer sich an der Appliance anmeldet und was er darf. Jede Änderung und jeder Zugriff auf Schlüssel und Dateien aus Sicherungen steht im <a href="/einstellungen/protokoll" data-go>Protokoll</a>.</p></div>
      ${tableWrap(sortTh("Benutzer") + sortTh("Rolle") + sortTh("Zwei-Faktor") + sortTh("Zuletzt angemeldet", "pk-col-800") + stActs, rows, "pb-manyacts", 'data-table="users"')}`,
  { flush: true, foot: plural(r.users.length, "Benutzer", "Benutzer"), actions: `<button class="pk-btn" type="button" data-uadd>${icon("plus")} Benutzer anlegen</button>` })}
    ${panel("Was die Rollen dürfen", kv(Object.keys(ROLE_HELP).map((k) => [ROLE_NAMES[k], esc(ROLE_HELP[k])])))}`;
  const byId = (id) => r.users.find((u) => String(u.id) === String(id));
  const on = (act, fn) => qsa(`[data-u${act}]`, box).forEach((b) => b.onclick = () => fn(byId(b.getAttribute(`data-u${act}`)), b));
  // the address field of an invitation says where the link leads, or what is missing
  const inviteMail = (value) => ({ name: "email", label: "E-Mail", type: "email", value, required: true, autocomplete: "off", hintHTML: true,
    hint: r.can_invite ? `Der Link gilt 7 Tage und führt zu <span class="pk-break--any">${esc(r.address)}</span> (<a href="/einstellungen/zugriff" data-go>ändern</a>).`
      : `Zum Einladen zuerst unter <a href="/benachrichtigungen" data-go>Benachrichtigungen</a> den Mailversand einrichten.` });
  qs("[data-uadd]", box).onclick = () => formDialog({
    title: "Benutzer anlegen", button: "Anlegen",
    fields: [{ name: "access", label: "Passwort", type: "radio", value: r.can_invite ? "invite" : "password", options: [
      ["invite", "Per E-Mail einladen", "Der Benutzer bekommt einen Link und vergibt sein Passwort selbst."],
      ["password", "Selbst festlegen", "Du vergibst ein erstes Passwort und gibst es weiter."]] },
    { name: "username", label: "Benutzername", required: true, autocomplete: "off" }, inviteMail(""),
    { name: "password", label: "Erstes Passwort", type: "password", required: true, autocomplete: "new-password", hint: "Mindestens 10 Zeichen; der Benutzer ändert es unter „Mein Konto“." },
    { name: "totp_required", label: "Zwei-Faktor-Anmeldung vorschreiben", type: "checkbox", value: true, wide: true, hint: "Bei der ersten Anmeldung richtet der Benutzer sie ein, vorher kommt er an nichts heran." },
    { name: "role", label: "Rolle", type: "radio", value: "operator", options: roleOptions() }],
    onMount: (d) => {
      const sync = () => {
        const invite = formValues(d).access === "invite";
        qs('[data-field="email"]', d).hidden = !invite;
        qs('[data-field="password"]', d).hidden = invite;
      };
      qsa('[name="access"]', d).forEach((x) => x.addEventListener("change", sync));
      sync();
    },
    submit: async ({ access, ...v }) => {
      v.invite = access === "invite";
      if (v.invite) v.password = "";
      await POST("/api/users", v);
      toast(v.invite ? `Einladung an ${v.email.trim()} verschickt.` : `Benutzer ${v.username} angelegt.`); reload();
    },
  });
  on("invite", (u) => formDialog({ title: `${u.username} erneut einladen`, cls: "", button: "Senden", text: "Der bisherige Link gilt danach nicht mehr.",
    fields: [{ ...inviteMail(u.invite.email), wide: true }],
    submit: async (v) => { await POST(`/api/users/${enc(u.id)}/invite`, v); toast(`Einladung an ${v.email.trim()} verschickt.`); reload(); } }));
  on("edit", (u) => formDialog({ title: `${u.username} bearbeiten`,
    fields: [{ name: "role", label: "Rolle", type: "radio", value: u.role, options: roleOptions() },
      { name: "totp_required", label: "Zwei-Faktor-Anmeldung vorschreiben", type: "checkbox", value: u.totp_required, wide: true }],
    submit: async (v) => { await PUT(`/api/users/${enc(u.id)}`, v); toast("Gespeichert."); reload(); } }));
  on("pw", (u) => formDialog({ title: `Neues Passwort für ${u.username}`, cls: "", button: "Setzen", text: (u.invite ? "Die Einladung gilt danach nicht mehr." : "Alle Sitzungen des Kontos werden beendet.") + (u.passkeys ? " Passkeys des Kontos gelten weiter." : ""),
    fields: [{ name: "password", label: "Neues Passwort", type: "password", required: true, autocomplete: "new-password", wide: true, hint: "Mindestens 10 Zeichen." }],
    submit: async (v) => { await POST(`/api/users/${enc(u.id)}/password`, v); toast("Passwort gesetzt."); reload(); } }));
  on("totp", async (u, b) => {
    if (await confirmDialog({ title: `Zwei-Faktor von ${u.username} zurücksetzen?`, tone: "red", button: "Zurücksetzen",
      text: u.totp_required ? "Bei der nächsten Anmeldung richtet der Benutzer sie neu ein." : "Danach reicht für dieses Konto wieder das Passwort." }))
      run(b, async () => { await POST(`/api/users/${enc(u.id)}/totp-reset`); reload(); }, "Zurückgesetzt.");
  });
  on("pk", async (u, b) => {
    if (await confirmDialog({ title: `Passkeys von ${u.username} entfernen?`, text: "Alle Passkeys des Kontos werden ungültig und seine Sitzungen beendet. Die Anmeldung mit Passwort bleibt.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/users/${enc(u.id)}/passkeys`); reload(); }, "Entfernt.");
  });
  on("del", async (u, b) => {
    if (await confirmDialog({ title: `Benutzer ${u.username} löschen?`, text: "Der Benutzer wird sofort abgemeldet. Das Protokoll behält seine Einträge.", button: "Löschen" }))
      run(b, async () => { await DEL(`/api/users/${enc(u.id)}`); reload(); }, "Gelöscht.");
  });
};

SET_PAGES.protokoll = async (box) => {
  const users = (await GET("/api/users")).users;
  let user = new URLSearchParams(location.search).get("user") || "";
  const result = (e) => e.status < 300 ? pill("Erfolgreich", "green") : e.status === 403 ? pill("Keine Rechte", "yellow") : e.status === 401 ? pill("Abgelehnt", "red") : pill("Fehler " + int(e.status), "red");
  box.innerHTML = panel("Protokoll", `<div class="pk-pad"><p class="pk-muted">Wer wann was geändert hat – dazu An- und Abmeldungen, abgelehnte Versuche und jeder Zugriff auf Schlüssel und Dateien aus Sicherungen. Die letzten 500 Einträge, aufbewahrt 400 Tage.</p></div><div data-list>${loadingPanel()}</div>`, {
    flush: true, foot: '<span data-count></span>',
    actions: `<div class="pk-filters"><select class="pk-input" data-auser aria-label="Konto"><option value="">Alle Konten</option>${users.map((u) => `<option value="${esc(u.username)}"${u.username === user ? " selected" : ""}>${esc(u.username)}</option>`).join("")}</select>${searchBox('data-pk-filter="#audit-table"', "", "Im Protokoll suchen …")}</div>`,
  });
  const list = qs("[data-list]", box), count = qs("[data-count]", box), search = qs("[data-pk-filter]", box);
  const draw = async () => {
    const r = await GET("/api/audit" + (user ? "?user=" + enc(user) : ""));
    redraw(list, r.entries.length ? tableWrap(sortTh("Zeit") + sortTh("Konto") + th("Was") + sortTh("Ergebnis") + sortTh("Von", "pk-col-1280"),
      r.entries.map((e) => `<tr><td class="pk-nowrap" data-value="${int(e.ts)}">${esc(fmtTime(e.ts, true))}</td><td data-label="Konto" class="pk-break--any">${esc(e.user)}</td>
        <td data-label="Was" class="pk-break--any">${esc(e.action)}${e.target ? `<small class="pk-mono">${esc(e.target)}</small>` : ""}<small class="pk-alt-1280">von ${stIP(e.ip)}</small></td>
        <td data-label="Ergebnis">${result(e)}</td>
        <td data-label="Von" class="pk-col-1280">${stIP(e.ip)}</td></tr>`).join(""), "", 'id="audit-table" data-table="audit"')
      : `<div class="pk-pad">${empty("Noch keine Einträge", user ? `Zu ${esc(user)} steht noch nichts im Protokoll. „Alle Konten“ zeigt die Einträge aller.` : "Hier steht, wer wann was geändert hat, sobald sich jemand anmeldet oder etwas ändert.", "", "list")}</div>`);
    count.textContent = plural(r.entries.length, "Eintrag", "Einträge");
    if (search.value) search.dispatchEvent(new Event("input", { bubbles: true }));
  };
  qs("[data-auser]", box).onchange = (ev) => { user = ev.target.value; setQuery("/einstellungen/protokoll", { user }); draw().catch(toastErr); };
  box.addEventListener("pk-filtered", (e) => { count.textContent = e.detail.shown === qsa("#audit-table tbody tr", box).length ? plural(e.detail.shown, "Eintrag", "Einträge") : `${int(e.detail.shown)} von ${plural(qsa("#audit-table tbody tr", box).length, "Eintrag", "Einträgen")}`; });
  await draw();
};

// API tokens for monitoring: each reads GET /api/status and nothing else.
SET_PAGES.api = async (box) => {
  const draw = async () => {
    const r = await GET("/api/apitokens");
    const url = `${location.origin}/api/status`;
    redraw(box, `${panel("API-Tokens für das Monitoring", `<div class="pk-pad"><p class="pk-muted">Checkmk, Zabbix, Uptime Kuma, Prometheus oder PK95 Monitoring fragen damit den Zustand der Appliance ab – dieselben Hinweise wie auf der Übersicht. Ein Token liest nur <span class="pk-mono">/api/status</span>, sonst nichts; ändern kann er nichts.</p></div>
      ${r.tokens.length ? tableWrap(sortTh("Token") + sortTh("Gültig") + sortTh("Zuletzt benutzt") + stActs,
    r.tokens.map((t) => `<tr><td class="pk-break--any"><b>${esc(t.name)}</b><small>angelegt ${esc(fmtTime(t.created, true))} von ${esc(t.created_by)} · <span class="pk-mono">pk95pb_${esc(t.id)}_…</span></small></td>
        <td data-label="Gültig" data-value="${int(t.expires)}">${t.expired ? pill("Abgelaufen", "red") : t.expires ? `bis ${esc(fmtTime(t.expires))}` : '<span class="pk-muted">unbegrenzt</span>'}</td>
        <td data-label="Zuletzt benutzt" data-value="${int(t.last_used)}">${t.last_used ? `${esc(fmtAgo(t.last_used))}${t.last_ip ? `<small>${stIP(t.last_ip)}</small>` : ""}` : '<span class="pk-muted">nie</span>'}</td>
        <td class="pk-table__act">${stBtn(`data-tdel="${esc(t.id)}"`, "trash", `Token ${t.name} widerrufen`, true)}</td></tr>`).join(""), "", 'data-table="tokens"')
    : `<div class="pk-pad">${empty("Noch kein Token", "Hier stehen die Tokens, mit denen ein Monitoring den Zustand der Appliance abfragt.", `<button class="pk-btn" type="button" data-tadd>${icon("plus")} Token anlegen</button>`, "link")}</div>`}`,
    { flush: true, actions: r.tokens.length ? `<button class="pk-btn" type="button" data-tadd>${icon("plus")} Token anlegen</button>` : "" })}
      ${panel("So fragt das Monitoring ab", `<div class="pk-stack"><p class="pk-muted">Die Antwort ist immer 200; der Zustand steht in <span class="pk-mono">status</span>: <span class="pk-mono">ok</span>, <span class="pk-mono">warning</span> oder <span class="pk-mono">critical</span>, dazu die Hinweise mit Text und Link.</p>
        ${codeBlock(`curl -s -H "Authorization: Bearer pk95pb_…" ${url}`)}
        <p class="pk-muted">Für Prometheus dieselbe Adresse mit <span class="pk-mono">?format=prometheus</span> (Metriken <span class="pk-mono">pk95pb_status</span>, <span class="pk-mono">pk95pb_issues</span>, <span class="pk-mono">pk95pb_last_backup_timestamp_seconds</span> …).</p>
        ${codeBlock(`curl -s -H "Authorization: Bearer pk95pb_…" "${url}?format=prometheus"`)}</div>`)}`);
    qs("[data-tadd]", box).onclick = () => formDialog({
      title: "API-Token anlegen", button: "Anlegen", cls: "",
      text: "Der Token wird nur einmal angezeigt. Er liest den Zustand der Appliance und kann nichts ändern.",
      fields: [{ name: "name", label: "Name", required: true, placeholder: "z. B. Checkmk", wide: true, hint: "Wofür er gebraucht wird – damit er sich später zuordnen lässt." },
        { name: "days", label: "Gültig", type: "select", value: "365", wide: true, options: [["30", "30 Tage"], ["90", "90 Tage"], ["365", "1 Jahr"], ["0", "unbegrenzt"]] }],
      submit: async (v) => { const res = await POST("/api/apitokens", { name: v.name, days: Number(v.days) }); setTimeout(() => apiTokenDialog(res, url), 0); draw().catch(toastErr); },
    });
    qsa("[data-tdel]", box).forEach((b) => b.onclick = async () => {
      const t = r.tokens.find((x) => x.id === b.dataset.tdel);
      if (await confirmDialog({ title: `Token ${t.name} widerrufen?`, text: "Das Monitoring, das ihn benutzt, bekommt danach keine Antwort mehr.", button: "Widerrufen" }))
        run(b, async () => { await DEL(`/api/apitokens/${enc(t.id)}`); await draw(); }, "Widerrufen.");
    });
  };
  await draw();
};

// apiTokenDialog shows a new API token once; the appliance keeps only its hash.
function apiTokenDialog(res, url) {
  const d = openDialog(dialogHTML({
    title: `Token „${res.name}“ angelegt`,
    body: `${callout("yellow", "Er wird nur jetzt angezeigt", "Bitte gleich im Monitoring eintragen oder im Passwort-Manager ablegen.")}${codeBlock(res.token)}<p class="pk-muted">Abfrage:</p>${codeBlock(`curl -s -H "Authorization: Bearer ${res.token}" ${url}`)}`,
    foot: `<button class="pk-btn" type="button" data-done>Token ist gesichert</button>`,
  }));
  qs("[data-done]", d).onclick = () => d.close();
  qs("[data-pk-copy]", d).focus();
}
