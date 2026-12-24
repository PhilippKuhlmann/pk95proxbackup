// PK95 ProxBackup web UI: settings, encryption, delete protection, accounts and audit log.
"use strict";

// ---------- Verschlüsselung, Löschschutz ----------
PAGES["/verschluesselung"] = async (el) => {
  el.innerHTML = pageHead("Verschlüsselung") + `<div class="settings-body" data-tab></div>`;
  await SET_PAGES.verschluesselung(qs("[data-tab]", el));
};
PAGES["/loeschschutz"] = async (el) => {
  el.innerHTML = pageHead("Löschschutz") + `<div class="settings-body" data-tab></div>`;
  await SET_PAGES.loeschschutz(qs("[data-tab]", el));
};

// ---------- Einstellungen ----------
const SET_TABS = [
  ["sicherung", "Sicherung der Appliance", "archive"], ["aktualisierung", "Aktualisierung", "download"],
  ["zugriff", "Zugriff", "globe"], ["api", "API-Zugriff", "link"], ["system", "System", "server"], ["konten", "Konten", "user"], ["protokoll", "Protokoll", "list"], ["konto", "Mein Konto", "key"],
];

PAGES["/einstellungen"] = async (el) => {
  const tab = location.pathname.replace(/^\/einstellungen\/?/, "").split("/")[0];
  const tabs = state.role === "admin" ? SET_TABS : SET_TABS.filter((t) => t[0] === "konto");
  const cur = tabs.find((t) => t[0] === tab) || tabs[0];
  const head = pageHead("Einstellungen") + `<nav class="tabbar" aria-label="Bereiche der Einstellungen">${tabs.map(([k, l, ic]) =>
    `<a href="/einstellungen${k ? "/" + k : ""}" data-go ${k === cur[0] ? 'aria-current="page"' : ""}>${icon(ic)}<span>${esc(l)}</span>${k === "aktualisierung" ? '<span class="tab-dot" data-update-dot hidden></span>' : ""}</a>`).join("")}</nav>`;
  el.innerHTML = head + `<div class="settings-body" data-tab></div>`;
  GET("/api/update").then((u) => { const d = qs("[data-update-dot]", el); if (d && u.available) d.hidden = false; }).catch(() => {});
  const on = qs('.tabbar [aria-current="page"]', el);
  if (on) on.scrollIntoView({ block: "nearest", inline: "center" });
  const box = qs("[data-tab]", el);
  await SET_PAGES[cur[0]](box);
};

const SET_PAGES = {};
const NOTIFY_PAGES = {};

// notifyFailures warns about channels whose last message did not go out.
const notifyFailures = (list) => (list || []).map((f) => callout("red", `${f.label}: Benachrichtigungen kommen nicht an`,
  `${esc(f.error)}<br>${f.count === 1 ? `1 Fehlversuch ${fmtAgo(f.last)}` : `${f.count} Fehlversuche, der erste ${fmtAgo(f.since)}, der letzte ${fmtAgo(f.last)}`}<br>Nach dem Beheben eine Testnachricht schicken – klappt sie, verschwindet dieser Hinweis von selbst. Oder als behoben markieren: Schlägt der Versand weiter fehl, kommt der Hinweis mit der nächsten Nachricht zurück.`,
  can("admin") ? `<button type="button" class="btn gray sm" data-nfail-clear="${esc(f.channel)}">${icon("check")} Als behoben markieren</button>` : "", "mb16")).join("");

NOTIFY_PAGES[""] = async (box) => {
  const set = await GET("/api/settings");
  const n = set.notify;
  box.innerHTML = `<form class="settings-cols" data-notify novalidate>
    <div class="settings-main">
      <div data-nfail>${notifyFailures(set.notify_failures)}</div>
      <div class="form-error" hidden></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">E-Mail</div></div><div class="form-grid">
        ${field({ name: "mail_enabled", label: "Per E-Mail benachrichtigen", type: "checkbox", value: n.mail_enabled, wide: true })}
        ${field({ name: "smtp_host", label: "SMTP-Server", value: n.smtp_host, mono: true, placeholder: "smtp.example.org" })}
        ${field({ name: "smtp_port", label: "Port", type: "number", value: n.smtp_port })}
        ${field({ name: "smtp_security", label: "Verschlüsselung", type: "select", value: n.smtp_security, options: [["starttls", "STARTTLS (587)"], ["tls", "TLS (465)"], ["none", "keine"]], hint: "„keine“ nur für interne Mailserver ohne Verschlüsselung: Benutzer und Passwort gehen dann lesbar durchs Netz." })}
        ${field({ name: "smtp_user", label: "Benutzer", value: n.smtp_user })}
        ${field({ name: "smtp_password", label: "Passwort", type: "password", placeholder: set.has_smtp_password ? "unverändert" : "" })}
        ${field({ name: "mail_from", label: "Absender", value: n.mail_from, placeholder: "backup@example.org" })}
        ${field({ type: "html", name: "mail_to_hint", wide: true, html: `<div class="hint">Die Empfänger – und was jeder bekommt – trägst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein.</div>` })}
        ${field({ name: "mail_links", label: "Knopf „Details ansehen“ in Mails", type: "checkbox", value: n.mail_links, wide: true, hint: "Nur einschalten, wenn die Empfänger sich an der Appliance anmelden können. Kunden ohne Zugang bekommen alles in der Mail: Details, Screenshots und den Bericht als Anhang." })}
      </div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Telegram</div></div><div class="form-grid">
        ${field({ name: "telegram_enabled", label: "Per Telegram benachrichtigen", type: "checkbox", value: n.telegram_enabled, wide: true, hint: "Bot bei @BotFather anlegen (/newbot), dem Bot eine Nachricht schreiben oder ihn in die Gruppe aufnehmen – dann „Chat-ID ermitteln“." })}
        ${field({ name: "telegram_token", label: "Bot-Token", type: "password", mono: true, placeholder: set.has_telegram_token ? "unverändert" : "123456789:AA…", wide: true })}
        ${field({ name: "telegram_chat", label: "Chat-ID", value: n.telegram_chat, mono: true, placeholder: "z. B. 123456789 oder -100…", button: "Chat-ID ermitteln", wide: true, hint: "Person, Gruppe oder Kanal (@kanalname). Gruppen-IDs beginnen mit einem Minus." })}
        ${field({ type: "html", name: "telegram_found", wide: true, html: `<div data-tg-chats></div>` })}
        ${field({ name: "telegram_files", label: "Screenshots und Berichte mitschicken", type: "checkbox", value: n.telegram_files, wide: true, hint: "Bei Restore-Tests: die Bildschirmfotos als Bilder und den Bericht als Datei." })}
      </div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Push (ntfy, Gotify, Webhook)</div></div><div class="form-grid">
        ${field({ name: "hook_enabled", label: "Per Push benachrichtigen", type: "checkbox", value: n.hook_enabled, wide: true })}
        ${field({ name: "hook_kind", label: "Art", type: "select", value: n.hook_kind, options: [["ntfy", "ntfy"], ["gotify", "Gotify"], ["json", "Webhook (JSON)"]] })}
        ${field({ name: "hook_token", label: "Token (optional)", type: "password", placeholder: set.has_hook_token ? "unverändert" : "" })}
        ${field({ name: "hook_url", label: "URL", value: n.hook_url, mono: true, placeholder: "https://ntfy.sh/mein-thema", wide: true })}
      </div></div>
      <div class="flex"><button class="btn" type="submit">Speichern</button><span class="small muted">Wer welche Meldungen bekommt, stellst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein.</span></div>
    </div>
    <div class="settings-side">
      <div class="panel"><div class="panel-head"><div class="panel-title">Testen</div></div>
        <p class="panel-intro">Schickt eine Nachricht über alle eingeschalteten Wege – mit den Angaben im Formular, auch ungespeichert.</p>
        ${field({ name: "test_to", label: "An andere Adresse (optional)", type: "email", placeholder: "du@example.org", hint: "Dann geht nur die Testmail an diese Adresse – ohne Telegram und Push. Wird nicht gespeichert." })}
        <select data-test-status aria-label="Art der Testnachricht"><option value="ok">Erfolg</option><option value="warning">Warnung</option><option value="error">Fehler</option><option value="usb">USB fertig</option><option value="restoretest">Restore-Test (mit Bildern und Bericht)</option></select>
        <div class="flex mt"><button class="btn gray" type="button" data-test>${icon("bell")} Testnachricht senden</button></div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">So sieht die Mail aus</div></div>
        <p class="panel-intro">Grün bei Erfolg, Gelb bei Warnungen, Rot bei Fehlern – jeweils mit der Liste der gesicherten VMs und Container.</p>
        <div class="preview-links">
          <a href="/api/settings/preview?status=ok" target="_blank" rel="noopener"><span class="dot green"></span> Erfolg</a>
          <a href="/api/settings/preview?status=warning" target="_blank" rel="noopener"><span class="dot amber"></span> Warnung</a>
          <a href="/api/settings/preview?status=error" target="_blank" rel="noopener"><span class="dot rose"></span> Fehler</a>
          <a href="/api/settings/preview?status=usb" target="_blank" rel="noopener"><span class="dot green"></span> USB fertig</a>
          <a href="/api/settings/preview?status=restoretest" target="_blank" rel="noopener"><span class="dot green"></span> Restore-Test</a></div></div>
    </div></form>`;
  const nf = qs("[data-notify]", box);
  const nv = () => { const v = formValues(nf); delete v.test_to; v.smtp_port = Number(v.smtp_port) || 587; return { notify: v }; };
  nf.onsubmit = async (e) => { e.preventDefault(); try { showErrors(nf, null); await PUT("/api/settings", nv()); toast("Gespeichert."); } catch (err) { showErrors(nf, err); } };
  const tgBtn = qs('[data-fbtn="telegram_chat"]', box), tgBox = qs("[data-tg-chats]", box);
  tgBtn.onclick = () => run(tgBtn, async () => {
    showErrors(nf, null);
    tgBox.innerHTML = "";
    let r;
    try { r = await POST("/api/settings/telegram/chats", { token: qs('[name="telegram_token"]', nf).value }); }
    catch (err) { showErrors(nf, err); return; }
    const set1 = (c) => { qs('[name="telegram_chat"]', nf).value = String(c.id); qs('[name="telegram_enabled"]', nf).checked = true; tgBox.innerHTML = ""; toast(`Chat „${c.title || c.id}“ übernommen – jetzt speichern.`); };
    if (!r.chats.length) {
      tgBox.innerHTML = callout("yellow", "Noch keine Nachricht an den Bot", "Schreib dem Bot in Telegram etwas (z. B. /start). Für eine Gruppe: Bot hinzufügen und dort eine Nachricht schreiben. Dann noch einmal „Chat-ID ermitteln“.");
      return;
    }
    if (r.chats.length === 1) { set1(r.chats[0]); return; }
    const kind = { private: "Person", group: "Gruppe", supergroup: "Gruppe", channel: "Kanal" };
    tgBox.innerHTML = `<div class="fl">Welcher Chat?</div><div class="radio-cards">${r.chats.map((c, i) => `<label class="radio-card"><input type="radio" name="tg_pick" value="${i}"><span><b>${esc(c.title || String(c.id))}</b><small>${esc(kind[c.type] || c.type)} · <span class="mono">${c.id}</span></small></span></label>`).join("")}</div>`;
    qsa('[name="tg_pick"]', tgBox).forEach((x) => x.onchange = () => set1(r.chats[+x.value]));
  });
  qs("[data-test]", box).onclick = (e) => run(e.currentTarget, async () => { showErrors(nf, null); try { const to = qs("[name=test_to]", nf).value.trim(); const res = await POST("/api/settings/test?status=" + qs("[data-test-status]", box).value + (to ? "&to=" + encodeURIComponent(to) : ""), nv()); qs("[data-nfail]", nf).innerHTML = notifyFailures(res.notify_failures); toast(to ? "Testmail an " + to + " verschickt." : "Testnachricht verschickt."); } catch (err) { showErrors(nf, err); } });
  qs("[data-nfail]", nf).onclick = (e) => {
    const btn = e.target.closest("[data-nfail-clear]");
    if (btn) run(btn, async () => { const res = await DEL("/api/settings/notify-failures/" + enc(btn.dataset.nfailClear)); qs("[data-nfail]", nf).innerHTML = notifyFailures(res.notify_failures); }, "Als behoben markiert.");
  };
  qs("[name=test_to]", nf).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); qs("[data-test]", box).click(); } };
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
    ...addrs.map((a) => ({ key: mailKey(a), kind: "E-Mail", name: a, addr: a, ic: "bell", on: n.mail_enabled })),
    ...(n.telegram_enabled || n.telegram_chat ? [{ key: "telegram", kind: "Telegram", name: "Telegram", ic: "signal", on: n.telegram_enabled }] : []),
    ...(n.hook_enabled || n.hook_url ? [{ key: "hook", kind: "Push", name: "Push", ic: "globe", on: n.hook_enabled }] : []),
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

  const draw = () => {
    recips = recipList();
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">Was wohin</div>
        <div class="muted small">Wer welche Meldungen bekommt – je Bereich <b>Alles</b>, <b>Ab Warnung</b> (Warnungen und Fehler), <b>Nur Fehler</b> oder <b>Aus</b>. Wie verschickt wird (Mailserver, Telegram-Bot, Push), steht unter <a href="/benachrichtigungen" data-go>Kanäle</a>. Testnachrichten gehen immer an alle.</div></div>
        <div class="actions"><button class="btn" type="button" data-add-mail>${icon("plus")} E-Mail-Empfänger hinzufügen</button></div></div>
      ${addrs.length && !n.mail_enabled ? `<div class="flush-pad">${callout("yellow", "E-Mail ist ausgeschaltet", `Die Empfänger bekommen erst etwas, wenn E-Mail unter <a href="/benachrichtigungen" data-go>Kanäle</a> eingerichtet und eingeschaltet ist.`)}</div>` : ""}
      <div class="flush-pad std-sev"><label class="fl" for="std-sev">Standard für neue Empfänger</label>
        <select id="std-sev" data-std>${STD.map(([v, t]) => `<option value="${v}" ${std === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
        <div class="hint">Gilt für jeden Empfänger, bei dem unter „Bearbeiten“ noch nichts eingestellt wurde.</div></div>
      <div class="rows">${addrs.length ? "" : `<div class="row muted">Noch kein E-Mail-Empfänger – oben „E-Mail-Empfänger hinzufügen“.</div>`}${recips.map((r) => {
        const areas = cats.filter((c) => c.key !== "report"); // the report is a switch of its own: on or off
        const line = ([lv, label]) => {
          const list = areas.filter((c) => level(r.key, c.key) === lv).map((c) => c.label);
          if (!list.length) return "";
          const tone = { all: "green", problems: "warning", errors: "error", off: "" }[lv];
          return `<div class="recip-line"><span class="sdot ${tone}"></span><span>${list.length === areas.length ? `<b>${label}</b> in allen Bereichen` : `<b>${label}:</b> ${list.map(esc).join(", ")}`}</span></div>`;
        };
        const report = cats.some((c) => c.key === "report")
          ? `<div class="recip-line"><span class="sdot ${level(r.key, "report") === "all" ? "green" : ""}"></span><span><b>Monatsbericht:</b> ${level(r.key, "report") === "all" ? "ein" : "aus"}</span></div>` : "";
        const meta = [r.key.startsWith("mail:") ? "E-Mail" : "", !r.on ? "unter Kanäle ausgeschaltet" : followsStd(r.key) ? "wie Standard" : ""].filter(Boolean).join(" · ");
        return `<div class="row recip ${r.on ? "" : "dim"}"><span class="recip-ic">${icon(r.ic)}</span>
          <div class="grow"><div class="title"><b class="${r.key.startsWith("mail:") ? "mono" : ""}">${esc(r.name)}</b> <span class="muted small">${esc(meta)}</span></div>
            ${LEVELS.map(line).join("")}${report}</div>
          <div class="row-actions"><button class="btn gray sm" type="button" data-edit="${esc(r.key)}">${icon("pencil")} Bearbeiten</button>${r.addr ? `<button class="ib red" type="button" title="Empfänger entfernen" aria-label="${esc(r.addr)} entfernen" data-del-mail="${esc(r.addr)}">${icon("trash")}</button>` : ""}</div></div>`;
      }).join("")}</div></div>`;
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => edit(recips.find((r) => r.key === b.dataset.edit)));
    qs("[data-std]", box).onchange = (e) => run(null, async () => { std = e.target.value; await save(); draw(); }, "Gespeichert.");
    qs("[data-add-mail]", box).onclick = () => formDialog({
      title: "E-Mail-Empfänger hinzufügen", ic: "plus", button: "Hinzufügen", cls: "",
      text: "Danach legst du fest, welche Meldungen diese Adresse bekommt.",
      fields: [{ name: "addr", label: "E-Mail-Adresse", placeholder: "technik@firma.de", wide: true }],
      submit: async (v) => {
        const a = v.addr.trim();
        if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(a)) throw Object.assign(new Error("Bitte eine E-Mail-Adresse angeben."), { fields: { addr: "Bitte eine E-Mail-Adresse angeben." } });
        if (addrs.some((x) => x.toLowerCase() === a.toLowerCase())) throw Object.assign(new Error("Diese Adresse ist schon eingetragen."), { fields: { addr: "Schon eingetragen." } });
        addrs = [...addrs, a];
        prefs[mailKey(a)] = { min_severity: "", levels: {} };
        try { await save(); } catch (e) { addrs = addrs.filter((x) => x !== a); delete prefs[mailKey(a)]; throw e; }
        draw();
        setTimeout(() => edit(recips.find((r) => r.addr === a)), 0);
      },
    });
    qsa("[data-del-mail]", box).forEach((b) => b.onclick = async () => {
      const a = b.dataset.delMail;
      if (!(await confirmDialog({ title: `${a} entfernen?`, text: "Diese Adresse bekommt danach keine Meldungen mehr.", button: "Entfernen" }))) return;
      run(b, async () => { addrs = addrs.filter((x) => x !== a); delete prefs[mailKey(a)]; await save(); draw(); }, "Entfernt.");
    });
  };

  const edit = (r) => {
    const rows = cats.map((c) => `<div class="recip-cat"><div class="grow"><b>${esc(c.label)}</b><div class="t-sub">${esc(c.hint)}</div></div>
      <div class="seg" role="group" aria-label="${esc(c.label)}">${LEVELS.filter(([v]) => c.key !== "report" || v === "all" || v === "off").map(([v, t]) =>
        `<button type="button" data-cat="${esc(c.key)}" data-lv="${v}" aria-pressed="${level(r.key, c.key) === v}">${c.key === "report" && v === "all" ? "Ein" : t}</button>`).join("")}</div></div>`).join("");
    const d = openDialog(`${dlgHead({ ic: r.ic, title: `Was ${esc(r.name)} bekommt`, text: (r.on ? "" : "Dieser Kanal ist unter Kanäle ausgeschaltet – die Auswahl gilt, sobald er eingeschaltet ist. ") + "„Ab Warnung“ heißt Warnungen und Fehler, aber keine Erfolgsmeldungen." })}
      <div class="dlg-body">
        <div class="flex" style="gap:6px"><span class="small muted">Alle auf:</span>${LEVELS.map(([v, t]) => `<button class="btn gray sm" type="button" data-allto="${v}">${t}</button>`).join("")}</div>
        <div class="recip-cats">${rows}</div></div>
      <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Abbrechen</button><button class="btn" type="button" data-ok>Speichern</button></div>`, "wide");
    const pick = (b) => qsa(`[data-cat="${CSS.escape(b.dataset.cat)}"]`, d).forEach((x) => x.setAttribute("aria-pressed", x === b));
    qsa("[data-lv]", d).forEach((b) => b.onclick = () => pick(b));
    qsa("[data-allto]", d).forEach((b) => b.onclick = () => cats.forEach((c) => {
      const want = c.key === "report" && b.dataset.allto !== "off" ? "all" : b.dataset.allto; // the report has no severity
      const x = qs(`[data-cat="${CSS.escape(c.key)}"][data-lv="${want}"]`, d);
      if (x) pick(x);
    }));
    qs("[data-ok]", d).onclick = (e) => run(e.currentTarget, async () => {
      const levels = Object.fromEntries(qsa('[data-lv][aria-pressed="true"]', d).map((x) => [x.dataset.cat, x.dataset.lv]));
      prefs[r.key] = { min_severity: "info", levels }; // "info": the levels alone decide
      await save();
      d.close();
      draw();
    }, "Gespeichert.");
  };
  draw();
};

NOTIFY_PAGES.monatsbericht = async (box) => {
  box.innerHTML = `<div data-monthly></div>`;
  await monthlyPanel(qs("[data-monthly]", box));
};

NOTIFY_PAGES.sicherungsjobs = async (box) => {
  await loadConn();
  if (!state.clusters.length) {
    box.innerHTML = `<div class="panel">${empty("Kein Proxmox VE verbunden", "Die Mails zu Sicherungsjobs kommen aus Proxmox VE. Zuerst eine Verbindung eintragen.", `<a class="btn" href="/proxmox-ve" data-go>Proxmox VE</a>`, "calendar")}</div>`;
    return;
  }
  const draw = async () => {
    const all = await Promise.all(state.clusters.map(async (c) => ({ c, mail: await GET(`/api/pve/${c.id}/mail`).catch((e) => ({ err: e.message })) })));
    box.innerHTML = `<div class="panel"><div class="panel-head"><div class="panel-title">Mails zu Sicherungsjobs</div></div>
      <p class="panel-intro">Proxmox VE schickt nach jedem Sicherungsjob eine eigene, schlichte Mail. Die Appliance kann das je Cluster übernehmen: ein Lauf, eine Mail im eigenen Design mit allen Servern, Ergebnis, Dauer und Datenmenge – über dieselben Wege wie ihre übrigen Meldungen.</p>
      ${all.map(({ c, mail }) => `<div class="section-title mt">${esc(c.name)}</div>${mail.err ? callout("red", "Nicht erreichbar", esc(mail.err)) : mailStrip(c, mail)}`).join("")}</div>`;
    bindPveMail(box, draw);
  };
  await draw();
};

const NOTIFY_TABS = [["", "Kanäle", "bell"], ["auswahl", "Was wohin", "list"], ["monatsbericht", "Monatsbericht", "calendar"], ["sicherungsjobs", "Mails zu Sicherungsjobs", "archive"]];

PAGES["/benachrichtigungen"] = async (el) => {
  const tab = location.pathname.replace(/^\/benachrichtigungen\/?/, "").split("/")[0];
  const cur = NOTIFY_TABS.find((t) => t[0] === tab) || NOTIFY_TABS[0];
  el.innerHTML = pageHead("Benachrichtigungen", "Wie die Appliance meldet, was passiert: per E-Mail, Telegram oder Push, der Monatsbericht für Kunden und die Mails zu den Sicherungsjobs von Proxmox VE.") +
    `<nav class="tabbar" aria-label="Bereiche der Benachrichtigungen">${NOTIFY_TABS.map(([k, l, ic]) =>
      `<a href="/benachrichtigungen${k ? "/" + k : ""}" data-go ${k === cur[0] ? 'aria-current="page"' : ""}>${icon(ic)}<span>${esc(l)}</span></a>`).join("")}</nav><div class="settings-body" data-tab></div>`;
  await NOTIFY_PAGES[cur[0]](qs("[data-tab]", el));
};

// monthlyPanel: the monthly report for the customer (settings, preview, send now).
async function monthlyPanel(p) {
  const m = await GET("/api/report/monthly/settings");
  const prevName = new Date(m.previous + "-01T12:00:00").toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  // the same layout as the channels tab: settings on the left, looking and sending on the right
  p.innerHTML = `<div class="settings-cols">
    <div class="settings-main" data-mform><div class="form-error" hidden></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Monatsbericht</div></div>
        <p class="panel-intro">Am 1. jedes Monats: oben eine Kurzfassung in einfachen Worten für die Geschäftsführung, darunter alle Sicherungen, USB-Kopien, Restore-Tests, Festplatten und Hinweise des Vormonats – in der Mail kurz, vollständig als PDF im Anhang.</p>
        <div class="form-grid">${field({ name: "m_enabled", label: "Monatsbericht senden", type: "checkbox", value: m.enabled, wide: true })}</div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Absender und Kunde</div></div><div class="form-grid cols-2">
        ${field({ name: "company", label: "Ihre Firma", value: m.company, placeholder: "z. B. IT-Service Muster GmbH", hint: "Steht statt „PK95 ProxBackup“ oben im Bericht, im Betreff und im Kopf der Mail. Die Absender-Adresse bleibt die der Benachrichtigungen." })}
        ${field({ name: "customer", label: "Kunde", value: m.customer, placeholder: "z. B. Musterfirma GmbH", hint: "Für wen der Bericht ist – steht auf dem Bericht und im Betreff." })}
        ${field({ name: "contact", label: "Kontakt bei Fragen", type: "textarea", rows: 3, value: m.contact, placeholder: "Telefon 0123 456789\nservice@example.de", hint: "Steht am Ende des Berichts und in der Mail.", wide: true })}
        <div class="field wide" data-field="logo"><span class="fl">Logo</span>
          ${m.logo
            ? `<div class="logo-set" data-logodrop><div class="logo-paper"><img src="/api/report/monthly/logo?t=${Date.now()}" alt="Ihr Logo"></div>
                <div class="logo-meta"><span class="small muted">So steht es oben im Bericht und in der Mail.</span>
                  <div class="flex"><label class="btn gray sm" tabindex="0" role="button" data-logopick>${icon("upload")} Anderes Logo<input type="file" accept="image/png,image/jpeg" data-logofile hidden></label>
                    <button class="btn gray sm" type="button" data-logodel>${icon("trash")} Entfernen</button></div></div></div>`
            : `<label class="logo-drop" tabindex="0" role="button" data-logodrop data-logopick>${icon("photo")}
                <span><b>Logo hierher ziehen</b> oder <span class="logo-pick">auswählen</span></span>
                <span class="small muted">PNG oder JPEG, höchstens 512 KB – am besten quer und mit durchsichtigem Hintergrund</span>
                <input type="file" accept="image/png,image/jpeg" data-logofile hidden></label>`}
          <span class="err" hidden></span></div>
      </div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Empfänger</div></div><div class="form-grid"><div class="field wide">${(m.recipients || []).length
        ? `<div>Geht an: <b>${m.recipients.map(esc).join(", ")}</b></div>`
        : callout("yellow", "Niemand bekommt den Bericht", "Unter „Was wohin“ steht „Monatsbericht“ bei keinem Empfänger auf „Alles“.")}
        <span class="hint">Wer den Bericht bekommt, stellst du unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> ein. Für die Geschäftsführung des Kunden dort eine eigene Adresse anlegen und nur „Monatsbericht“ einschalten. Jede Adresse bekommt eine eigene Mail, ohne Link zur Appliance.</span></div></div></div>
      <div class="flex"><button class="btn" type="button" data-msave>Speichern</button></div></div>
    <div class="settings-side">
      <div class="panel"><div class="panel-head"><div class="panel-title">Ansehen</div></div>
        <p class="panel-intro">So sieht der Bericht aus – mit den gespeicherten Angaben.</p>
        <div class="preview-links">
          <a href="/api/report/monthly.pdf?month=${esc(m.previous)}" target="_blank" rel="noopener">${icon("external")} PDF ${esc(prevName)}</a>
          <a href="/api/report/monthly?month=${esc(m.previous)}" target="_blank" rel="noopener">${icon("external")} ${esc(prevName)} als Webseite</a>
          <a href="/api/report/monthly.pdf?month=${esc(new Date().toISOString().slice(0, 7))}" target="_blank" rel="noopener">${icon("external")} Laufender Monat bis heute</a></div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Senden</div></div>
        <p class="panel-intro">${m.last_sent ? `Zuletzt automatisch versandt: ${esc(m.last_sent)}.` : "Noch nicht automatisch versandt."}</p>
        <div class="preview-links">
          <a href="#" data-mtest>${icon("eye")} Test an mich senden</a>
          <a href="#" data-msend>${icon("bell")} Bericht ${esc(prevName)} jetzt senden</a></div></div>
    </div></div>`;
  const f = qs("[data-mform]", p);
  const values = () => ({ enabled: qs('[name="m_enabled"]', f).checked, company: qs('[name="company"]', f).value,
    customer: qs('[name="customer"]', f).value, contact: qs('[name="contact"]', f).value });
  qs("[data-msave]", p).onclick = (e) => run(e.currentTarget, async () => {
    showErrors(f, null);
    try { await PUT("/api/report/monthly/settings", values()); toast("Gespeichert."); }
    catch (err) { showErrors(f, err); }
  });
  const upload = (file) => run(null, async () => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error("Bitte ein PNG oder JPEG.");
    if (file.size > 512 * 1024) throw new Error("Das Logo darf höchstens 512 KB groß sein.");
    const r = await fetch("/api/report/monthly/logo", { method: "PUT", headers: { "X-PK95": "1", "Content-Type": file.type }, body: file });
    if (!r.ok) throw apiError(r, await r.json().catch(() => ({})), "Logo nicht gespeichert.");
    await monthlyPanel(p);
  }, "Logo gespeichert.");
  const fileIn = qs("[data-logofile]", p);
  fileIn.onchange = () => upload(fileIn.files[0]);
  qsa("[data-logopick]", p).forEach((l) => l.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileIn.click(); } });
  const drop = qs("[data-logodrop]", p);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = (e) => { if (!drop.contains(e.relatedTarget)) drop.classList.remove("over"); };
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); upload(e.dataTransfer.files[0]); };
  qsa("[data-logodel]", p).forEach((b) => b.onclick = () => run(b, async () => { await DEL("/api/report/monthly/logo"); await monthlyPanel(p); }, "Logo entfernt."));
  qs("[data-msend]", p).onclick = (e) => { e.preventDefault(); run(null, async () => { await POST("/api/report/monthly/send?month=" + m.previous); }, "Monatsbericht verschickt."); };
  qs("[data-mtest]", p).onclick = (e) => {
    e.preventDefault();
    formDialog({
      title: "Test an mich senden", ic: "eye", button: "Test senden",
      text: `Der Bericht ${esc(prevName)} geht so, wie ihn der Kunde bekommt – mit Logo, Kurzfassung und PDF –, aber nur an die Adresse unten und mit „[Test]“ im Betreff. Gespeicherte Änderungen oben gelten schon; der Kunde bekommt nichts.`,
      fields: [{ name: "to", label: "An", placeholder: "Empfänger der Benachrichtigungen", wide: true, hint: "Leer = an die Empfänger der übrigen Benachrichtigungen." }],
      submit: async (v) => { const r = await POST("/api/report/monthly/test?month=" + m.previous, { to: v.to }); toast("Test an " + r.to + " verschickt."); },
    });
  };
}

SET_PAGES.sicherung = async (box) => {
  box.innerHTML = `<div class="settings-wide"><div class="panel"><div class="panel-head"><div class="panel-title">Sicherung der Appliance</div></div><div data-selfbackup></div></div></div>`;
  await selfBackupPanel(qs("[data-selfbackup]", box));
};

SET_PAGES.aktualisierung = async (box) => {
  box.innerHTML = `<div class="settings-pair">
    <div class="panel"><div class="panel-head"><div class="panel-title">PK95 ProxBackup</div></div><div data-update></div></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">System und Proxmox Backup Server</div></div><div data-sys></div></div></div>`;
  await Promise.all([updatePanel(qs("[data-update]", box)), sysUpdatesPanel(qs("[data-sys]", box))]);
};

// sysUpdatesPanel: Debian and Proxmox packages of the Backup Servers – look for updates,
// install them (in the background, the log follows), restart services or the machine.
async function sysUpdatesPanel(box) {
  const following = new Set();
  let list = [];
  const load = async () => { list = (await GET("/api/sysupdates")).servers; draw(); };
  const state = (s) => {
    const h = s.health;
    if (s.upgrade.state === "running") return pill("Updates laufen", "blue", true, true);
    if (!h) return pill("Noch nicht geprüft");
    if (h.error) return pill("Nicht erreichbar", "rose");
    if (h.reboot_needed) return pill("Neustart nötig", "amber", true);
    if (h.restart_needed) return pill("Dienste neu laden", "amber", true);
    if (h.updates) return pill(`${h.updates} ${h.updates === 1 ? "Update" : "Updates"}`, "blue", true);
    return pill("Aktuell", "green", true);
  };
  const last = (u) => {
    if (u.state === "ok") return `<p class="small muted mt">Zuletzt eingespielt ${esc(fmtTime(u.finished, true))} von ${esc(u.by)}: ${u.upgraded ? `${u.upgraded} ${u.upgraded === 1 ? "Paket" : "Pakete"}` : "nichts zu tun"}.</p>`;
    if (u.state === "failed") return `<div class="mt">${callout("red", "Updates nicht vollständig eingespielt", esc(u.error || "") + ` <span class="muted">(${esc(fmtTime(u.finished, true))}, ${esc(u.by)})</span>`)}</div>
      ${u.log.length ? `<details class="sys-pkgs mt"><summary>Protokoll</summary><pre class="log">${u.log.map(esc).join("\n")}</pre></details>` : ""}`;
    return "";
  };
  const block = (s) => {
    const h = s.health || {}, u = s.upgrade, running = u.state === "running";
    const facts = [h.running && "PBS " + h.running, h.kernel && "Kernel " + h.kernel.replace(/-pve$/, ""), h.checked && "geprüft " + fmtAgo(h.checked)].filter(Boolean);
    const more = (h.updates || 0) - (h.update_list || []).length;
    return `<div class="sys-srv" data-srv="${esc(s.server_id)}">
      <div class="sys-head"><div><div class="t-main">${esc(s.name)} ${s.local ? pill("Appliance", "blue") : ""}</div>${facts.length ? `<div class="t-sub">${esc(facts.join(" · "))}</div>` : ""}</div>${state(s)}</div>
      ${h.error ? `<p class="small bad mt">${esc(h.error)}</p>` : ""}
      ${autoLine(s)}
      ${!running && h.reboot_needed ? `<p class="small warnc mt">Kernel ${esc(h.newest_kernel)} ist installiert, es läuft noch ${esc(h.kernel)}. Ein Neustart bringt ihn in Betrieb.</p>` : ""}
      ${!running && h.restart_needed ? `<p class="small warnc mt">Installiert ist PBS ${esc(h.installed)}, die Dienste laufen noch mit ${esc(h.running)}.</p>` : ""}
      ${!running && h.updates ? `<details class="sys-pkgs mt"><summary>${h.updates} ${h.updates === 1 ? "Paket kann" : "Pakete können"} aktualisiert werden</summary>
        <ul>${(h.update_list || []).map((l) => `<li>${esc(l)}</li>`).join("")}${more > 0 ? `<li class="muted">… und ${more} weitere</li>` : ""}</ul></details>` : ""}
      ${running ? `<div class="phase-line mt"><span class="spinner"></span><span>Updates werden eingespielt – gestartet ${esc(fmtAgo(u.started))} von ${esc(u.by)}</span></div>
        <pre class="log mt" data-log>${u.log.length ? u.log.map(esc).join("\n") : "Startet …"}</pre>` : last(u)}
      ${!s.shell && h.updates ? `<div class="mt">${callout("yellow", "Einspielen nur mit SSH-Zugang", "Die Updates spielt die Appliance über die Kommandozeile des Servers ein. Einmal SSH einrichten – dann geht es per Klick oder automatisch.",
        `<button class="btn sm" type="button" data-sshsetup>${icon("terminal")} SSH einrichten</button>`)}</div>` : ""}
      ${running ? "" : `<div class="flex mt">
        ${h.updates && s.shell ? `<button class="btn" type="button" data-upgrade>${icon("download")} Updates einspielen</button>` : ""}
        ${h.restart_needed ? `<button class="btn" type="button" data-reload>${icon("refresh")} Dienste neu laden</button>` : ""}
        ${h.reboot_needed ? `<button class="btn" type="button" data-reboot>${icon("power")} Neu starten</button>` : ""}
        <button class="btn gray" type="button" data-refresh>${icon("refresh")} Nach Updates suchen</button>
        ${!h.reboot_needed && !h.error ? `<button class="btn gray" type="button" data-reboot>${icon("power")} Neu starten</button>` : ""}
      </div>`}</div>`;
  };
  const autoLine = (s) => {
    const a = s.auto;
    if (!a.enabled) return `<div class="sys-auto mt">${icon("clock", "sm")}<span class="muted">Automatisch: aus</span>${s.shell ? `<button class="link-btn small" type="button" data-auto>einrichten</button>` : `<span class="muted">– braucht den SSH-Zugang</span><button class="link-btn small" type="button" data-sshsetup>SSH einrichten</button>`}</div>`;
    const days = a.weekdays.slice().sort().map((d) => DAY_SHORT[d - 1]).join(", ");
    return `<div class="sys-auto mt">${icon("clock", "sm")}<span>Automatisch ${esc(days)} um ${esc(a.time)}${a.reboot ? ", danach bei Bedarf neu starten" : ", ohne Neustart"}${s.next ? ` <span class="muted">· nächster Termin ${esc(fmtTime(s.next, true))}</span>` : ""}</span><button class="link-btn small" type="button" data-auto>ändern</button></div>
      ${s.postponed ? `<p class="small warnc">Neustart verschoben: ${esc(s.postponed)}</p>` : ""}`;
  };
  const autoForm = (s) => {
    const a = s.auto;
    formDialog({ title: s.local ? "Automatische Updates dieser Appliance" : `Automatische Updates – ${s.name}`, ic: "clock",
      text: "Zum Termin lädt die Appliance die Paketlisten und spielt vorhandene Updates ein – am besten zu einer Zeit ohne Sicherungen. Läuft beim Neustart gerade eine Sicherung, Kopie oder Prüfung, wartet sie bis zu drei Stunden; sonst bleibt der Neustart bis zum nächsten Termin liegen.",
      fields: [
        { name: "enabled", label: "Updates automatisch einspielen", type: "checkbox", value: a.enabled, wide: true },
        { type: "html", name: "weekdays", html: `<span class="fl">Wochentage</span>${dayPick(a.weekdays, "data-wd")}<span class="err" hidden></span>` },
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
    formDialog({ title: `SSH-Zugang zu ${s.name}`, ic: "terminal", button: "Verbinden und prüfen", grid: "cols-3",
      text: "Damit spielt die Appliance Updates auf diesem Backup-Server ein und kann dort auch NFS- und SMB-Freigaben einhängen. Eingeschaltet wird erst, wenn die Verbindung klappt.",
      fields: [
        { type: "html", wide: true, html: `<div class="section-title">1. Schlüssel der Appliance eintragen</div><p class="hint">In der Shell des Backup-Servers als root – in der PBS-Oberfläche unter Administration → Shell:</p>${codeBlock(cmd)}` },
        { type: "html", wide: true, html: `<div class="section-title">2. Verbindung</div>` },
        { name: "host", label: "SSH-Adresse", value: srv.ssh_host || srv.host || "", mono: true, required: true },
        { name: "port", label: "Port", type: "number", min: 1, value: srv.ssh_port || 22 },
        { name: "user", label: "Benutzer", value: srv.ssh_user || "root", mono: true, hint: "root – Updates brauchen volle Rechte." },
      ],
      onMount: (d) => bindCopy(d),
      submit: async (v) => {
        const r = await POST(`/api/pbs/${enc(s.server_id)}/ssh`, { host: v.host, port: Number(v.port) || 22, user: v.user });
        toast(`SSH funktioniert – ${r.output}`);
        await load();
      } });
  };
  const draw = () => {
    if (!box.isConnected) return;
    box.innerHTML = `<p class="panel-intro">Debian- und Proxmox-Pakete der Backup-Server. Eingespielt wird auf Klick oder automatisch nach Plan; laufende Sicherungen arbeiten dabei weiter.</p>` +
      (list.length ? list.map(block).join("") : empty("Kein Backup-Server verbunden", "", "", "server"));
    for (const s of list) {
      const el = qs(`[data-srv="${CSS.escape(s.server_id)}"]`, box);
      const b = (k) => qs(`[data-${k}]`, el);
      if (b("refresh")) b("refresh").onclick = (e) => run(e.currentTarget, async () => { await POST(`/api/pbs/${enc(s.server_id)}/packages`); await load(); }, "Paketlisten neu geladen.");
      if (b("upgrade")) b("upgrade").onclick = async () => {
        const ok = await confirmDialog({ title: s.local ? "Updates auf dieser Appliance einspielen?" : `Updates auf ${s.name} einspielen?`, tone: "", ic: "download", button: "Einspielen",
          text: `${s.health.updates} ${s.health.updates === 1 ? "Paket wird" : "Pakete werden"} mit <code>apt dist-upgrade</code> aktualisiert; geänderte Konfigurationsdateien bleiben, wie sie sind. Laufende Sicherungen und Kopien arbeiten weiter. Das dauert meist ein paar Minuten.` +
            ((s.health.update_list || []).some((l) => l.startsWith("proxmox-kernel")) ? " Ein neuer Kernel läuft erst nach einem Neustart." : "") });
        if (ok) run(b("upgrade"), async () => { await POST(`/api/pbs/${enc(s.server_id)}/upgrade`); await load(); }, "Updates werden eingespielt.");
      };
      if (b("reload")) b("reload").onclick = async () => {
        if (await confirmDialog({ title: "Dienste neu laden?", tone: "", ic: "refresh", button: "Neu laden",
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
    const what = s.local ? "Die Appliance" : s.name;
    if (!await confirmDialog({ title: s.local ? "Appliance neu starten?" : `${s.name} neu starten?`, tone: "", ic: "power", button: "Neu starten",
      text: `${esc(what)} ist ein bis zwei Minuten nicht erreichbar.${s.local ? " Diese Oberfläche lädt danach von selbst neu." : ""}` })) return;
    const go = async (force) => { await POST(`/api/pbs/${enc(s.server_id)}/reboot`, { force }); };
    try { await go(false); }
    catch (e) {
      if (e.status !== 409 || !e.data?.busy) { toastErr(e); return; }
      if (!await confirmDialog({ title: "Es läuft gerade noch etwas", button: "Trotzdem neu starten", ic: "power",
        text: `<b>${e.data.busy.map(esc).join(", ")}</b> würde abgebrochen. Besser warten, bis es fertig ist.` })) return;
      try { await go(true); } catch (e2) { toastErr(e2); return; }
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
  try { await load(); } catch (e) { box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
}

SET_PAGES.zugriff = async (box) => {
  const [sys, set] = await Promise.all([GET("/api/system"), GET("/api/settings")]);
  box.innerHTML = `<div class="settings-pair"><div class="panel"><div class="panel-head"><div class="panel-title">Adresse und Reverse Proxy</div></div>
    <form class="form" data-access novalidate><div class="form-error" hidden></div>
      ${set.seen_proxy && set.seen_proxy.url ? callout("", "Reverse Proxy erkannt", `${esc(set.seen_proxy.url)} über ${esc(set.seen_proxy.proxy_ip)}`,
        `<button class="btn gray sm" type="button" data-adopt>Übernehmen</button>`, "flat") : ""}
      <div class="form-grid">
        ${field({ name: "public_url", label: "Adresse der Oberfläche", value: set.access.public_url, placeholder: set.public_url, mono: true, wide: true, hint: "Für die Links in Mails und Push-Nachrichten. Leer = automatisch (jetzt: " + set.public_url + ")." })}
        ${field({ name: "trusted_proxies", label: "IP des Reverse Proxys", value: (set.access.trusted_proxies || []).join(", "), mono: true, wide: true, placeholder: "z. B. 192.168.1.2", hint: "Dann gilt die Login-Sperre für die echte Adresse des Aufrufers statt für den Proxy. Du kommst gerade von " + set.client_ip + (set.client_ip !== set.remote_ip ? " (über " + set.remote_ip + ")" : "") + "." })}
      </div>
      <div class="hint">Proxy-Ziel: <code>https://${esc((sys.ips || [])[0] || "IP")}:443</code> (Zertifikatsprüfung aus, selbst signiert) oder <code>http://${esc((sys.ips || [])[0] || "IP")}:80</code>; der Proxy muss dann <code>X-Forwarded-Proto: https</code> mitschicken. Websockets sind nicht nötig.</div>
      <div><button class="btn" type="submit">Speichern</button></div></form></div></div>`;
  const sp = set.sessions, ch = set.session_choices;
  const minutes = (m) => m < 60 ? `${m} Minuten` : m === 60 ? "1 Stunde" : `${m / 60} Stunden`;
  const hours = (h) => h % 24 ? `${h} Stunden` : h === 24 ? "1 Tag" : `${h / 24} Tage`;
  box.querySelector(".settings-pair").insertAdjacentHTML("beforeend", `<div class="panel"><div class="panel-head"><div class="panel-title">Abmeldung</div></div>
    <form class="form" data-sessions novalidate><div class="form-error" hidden></div>
      <div class="form-grid">
        ${field({ name: "idle_minutes", label: "Ohne Benutzung abmelden nach", type: "select", value: sp.idle_minutes, options: ch.idle_minutes.slice().sort((a, b) => a - b).map((m) => [m, minutes(m)]), hint: "Seiten, die sich selbst aktualisieren, zählen nicht als Benutzung. Zwei Minuten vorher fragt die Oberfläche nach." })}
        ${field({ name: "max_hours", label: "Höchstens angemeldet", type: "select", value: sp.max_hours, options: ch.max_hours.slice().sort((a, b) => a - b).map((h) => [h, hours(h)]), hint: "Danach ist eine neue Anmeldung nötig, auch bei Benutzung." })}
      </div>
      <div><button class="btn" type="submit">Speichern</button></div></form></div>`);
  const sf = qs("[data-sessions]", box);
  sf.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(sf);
    try { showErrors(sf, null); await PUT("/api/settings/sessions", { idle_minutes: Number(v.idle_minutes), max_hours: Number(v.max_hours) }); toast("Gespeichert. Gilt sofort für alle Anmeldungen."); }
    catch (err) { showErrors(sf, err); }
  };
  const af = qs("[data-access]", box);
  const av = () => { const v = formValues(af); return { public_url: v.public_url.trim(), trusted_proxies: v.trusted_proxies.split(/[\s,]+/).filter(Boolean) }; };
  af.onsubmit = async (e) => { e.preventDefault(); try { showErrors(af, null); await PUT("/api/settings/access", av()); toast("Gespeichert."); render(); } catch (err) { showErrors(af, err); } };
  const adopt = qs("[data-adopt]", box);
  if (adopt) adopt.onclick = () => { qs('[name="public_url"]', af).value = set.seen_proxy.url; qs('[name="trusted_proxies"]', af).value = set.seen_proxy.proxy_ip; af.requestSubmit(); };
};

SET_PAGES.system = async (box) => {
  const sys = await GET("/api/system");
  box.innerHTML = `<div class="settings-wide"><div class="settings-pair"><div class="panel"><div class="panel-head"><div class="panel-title">Appliance</div></div>
      <table class="kv"><tr><td>Version</td><td>PK95 ProxBackup ${esc(sys.version)} <a class="small" href="/einstellungen/aktualisierung" data-go>Aktualisierung</a></td></tr>
        <tr><td>Hostname</td><td class="mono">${esc(sys.hostname)}</td></tr>
        <tr><td>Adressen</td><td class="mono">${(sys.ips || []).map(esc).join("<br>") || "—"}</td></tr></table></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Eigener Backup-Server</div></div><div data-localpbs><div class="flex"><span class="spinner"></span> Lade …</div></div></div></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">SSH-Schlüssel der Appliance</div></div>
      <p class="panel-intro">Für NFS/SMB-Freigaben auf einem externen PBS. Auf dem PBS eintragen:</p>${codeBlock(`mkdir -p /root/.ssh && echo '${sys.ssh_key}' >> /root/.ssh/authorized_keys`)}</div></div>`;
  bindCopy(box);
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
    if (op.state === "failed") return `<div class="mt">${callout("red", op.action === "remove" ? "Backup-Server nicht entfernt" : "Backup-Server nicht installiert", esc(op.error || "") + ` <span class="muted">(${esc(fmtTime(op.finished, true))}, ${esc(op.by)})</span>`)}</div>
      ${op.log.length ? `<details class="sys-pkgs mt"><summary>Protokoll</summary><pre class="log">${op.log.map(esc).join("\n")}</pre></details>` : ""}`;
    if (op.state === "ok" && op.error) return `<div class="mt">${callout("yellow", "Installiert, aber noch nicht eingetragen", esc(op.error))}</div>`;
    if (op.state === "ok") return `<p class="small muted mt">${op.action === "remove" ? "Entfernt" : "Installiert"} ${esc(fmtTime(op.finished, true))} von ${esc(op.by)}.</p>`;
    return "";
  };
  const draw = () => {
    if (!box.isConnected) return;
    const op = v.op, running = op.state === "running";
    const ip = (sys.ips || [])[0];
    let html;
    if (running) {
      html = `<div class="phase-line"><span class="spinner"></span><span>Proxmox Backup Server wird ${verb(op)} – gestartet ${esc(fmtAgo(op.started))} von ${esc(op.by)}</span></div>
        <pre class="log mt" data-log>${op.log.length ? op.log.map(esc).join("\n") : "Startet …"}</pre>
        <p class="small muted mt">Das dauert einige Minuten. Die Seite darf geschlossen werden – es läuft im Hintergrund weiter.</p>`;
    } else if (v.installed) {
      html = `<p class="panel-intro">Proxmox Backup Server läuft in dieser VM${v.server ? ` und ist als <a href="/backup-server" data-go>${esc(v.server)}</a> eingetragen` : ""}. Weboberfläche auf Port 8007, Anmeldung als root.</p>
        ${last(op)}
        <div class="flex mt">${ip ? `<a class="btn gray" href="https://${esc(ip)}:8007" target="_blank" rel="noopener">${icon("external")} PBS-Oberfläche öffnen</a>` : ""}
          ${admin ? `<button class="btn gray" type="button" data-remove>${icon("trash")} Entfernen …</button>` : ""}</div>`;
    } else {
      html = `<p class="panel-intro">Diese Appliance hat keinen eigenen Backup-Server und sichert auf die verbundenen. Bei Bedarf lässt sich Proxmox Backup Server nachträglich in dieser VM installieren.</p>
        ${last(op)}
        ${v.can_install ? `<p class="small muted mt">${esc(v.can_install)}</p>` : admin ? `<div class="flex mt"><button class="btn" type="button" data-install>${icon("download")} Backup-Server installieren</button></div>` : ""}`;
    }
    box.innerHTML = html;
    const ins = qs("[data-install]", box), rem = qs("[data-remove]", box);
    if (ins) ins.onclick = async () => {
      if (!await confirmDialog({ title: "Eigenen Backup-Server installieren?", tone: "", ic: "download", button: "Installieren",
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
  try { await load(); } catch (e) { box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
}

// localPBSRemoveDialog shows what still uses the Backup Server of the appliance; only when
// nothing does, it can be taken away – with the host name typed and the password.
async function localPBSRemoveDialog(done) {
  const d = openDialog(`${dlgHead({ ic: "trash", tone: "red", title: "Eigenen Backup-Server entfernen", text: "Proxmox Backup Server wird aus dieser VM deinstalliert. Die Appliance arbeitet danach nur noch mit den verbundenen Backup-Servern." })}
    <form class="dlg-body" data-form novalidate><div data-body><div class="flex"><span class="spinner"></span> Prüfe, was ihn noch nutzt …</div></div></form>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Abbrechen</button><button class="btn red" type="button" data-go-del disabled>Backup-Server entfernen</button></div>`, "wide");
  qs("[data-form]", d).addEventListener("submit", (e) => e.preventDefault());
  const body = qs("[data-body]", d), btn = qs("[data-go-del]", d);
  let r;
  try { r = await GET("/api/localpbs/removal"); }
  catch (e) { body.innerHTML = `<div class="form-error">${esc(e.message)}</div>`; return; }
  const notes = r.notes.length ? `<ul class="small muted mt">${r.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : "";
  if (r.blockers.length) {
    btn.hidden = true;
    body.innerHTML = callout("yellow", "Wird noch gebraucht", "Erst diese Dinge entfernen oder auf einen anderen Backup-Server umstellen, dann lässt er sich entfernen:") +
      `<ul class="block-list mt">${r.blockers.map((b) => `<li>${b.link ? `<a href="${esc(b.link)}" data-go>${esc(b.what)}</a>` : esc(b.what)}</li>`).join("")}</ul>` + notes;
    qsa("a[data-go]", body).forEach((a) => a.addEventListener("click", () => d.close()));
    return;
  }
  const stores = r.stores.length ? r.stores.map((s) => `<b>${esc(s)}</b>`).join(", ") : "";
  body.innerHTML = (r.stores.length ? callout("red", "Die Sicherungen darauf sind danach nicht mehr erreichbar",
      `${r.stores.length === 1 ? "Datastore" : "Datastores"} ${stores} mit ${r.snapshots} ${r.snapshots === 1 ? "Sicherung" : "Sicherungen"} von ${r.groups} ${r.groups === 1 ? "Server" : "Servern"}. Die Dateien bleiben auf der Platte, nutzen lassen sie sich aber nur mit einem Backup-Server.`)
      : callout("blue", "Keine Datastores", "Auf diesem Backup-Server liegen keine Sicherungen.")) + notes +
    `<div class="field mt"><label class="fl" for="pbs-confirm">Zur Bestätigung den Hostnamen <b class="mono">${esc(r.confirm)}</b> eintippen</label><input type="text" id="pbs-confirm" class="mono" data-confirm autocomplete="off"></div>
     <div class="field"><label class="fl" for="pbs-pw">Und dein Passwort</label><input type="password" id="pbs-pw" data-pw autocomplete="current-password"><span class="err" data-err hidden></span></div>`;
  const update = () => { btn.disabled = qs("[data-confirm]", d).value.trim() !== r.confirm || !qs("[data-pw]", d).value; };
  body.addEventListener("input", update);
  update();
  btn.onclick = async () => {
    const errBox = qs("[data-err]", d);
    errBox.hidden = true;
    btn.disabled = true;
    d.dataset.busy = "1";
    try {
      const tok = (await POST("/api/account/confirm", { password: qs("[data-pw]", d).value })).token;
      await POST("/api/localpbs/remove", { confirm: qs("[data-confirm]", d).value.trim() }, confirmHeader(tok));
    } catch (e) {
      delete d.dataset.busy;
      errBox.hidden = false;
      errBox.textContent = e.fields?.confirm || e.message;
      qs("[data-pw]", d).select();
      update();
      return;
    }
    delete d.dataset.busy;
    d.close();
    toast("Backup-Server wird entfernt.");
    done();
  };
}

SET_PAGES.konto = async (box) => {
  const [sys, tf] = await Promise.all([GET("/api/system"), GET("/api/account/totp")]);
  if (tf.enabled && state.totpRequired) { state.totpRequired = false; app.innerHTML = ""; return render(); }
  const pk = state.totpRequired ? null : await GET("/api/account/passkeys");
  box.innerHTML = `<div class="settings-wide">${state.totpRequired ? callout("yellow", "Zwei-Faktor-Anmeldung einrichten", "Für dein Konto ist die Anmeldung mit Code aus einer Authenticator-App vorgeschrieben. Bitte jetzt einrichten – danach stehen dir alle Seiten offen.") : ""}${pk ? `<div class="settings-pair"><div class="panel" data-passkeys></div><div class="panel" data-totp></div></div>` : `<div class="panel" data-totp></div>`}<div class="panel"><div class="panel-head"><div class="panel-title">Passwort ändern</div><span class="muted small">Angemeldet als <b>${esc(sys.user)}</b></span></div>
    <form class="form" data-pw novalidate><div class="form-error" hidden></div><div class="form-grid">
      ${field({ name: "current", label: "Aktuelles Passwort", type: "password", autocomplete: "current-password" })}
      ${field({ name: "new", label: "Neues Passwort", type: "password", hint: "Mindestens 10 Zeichen. Andere Sitzungen werden danach abgemeldet.", autocomplete: "new-password" })}
    </div><div><button class="btn" type="submit">Passwort ändern</button></div></form></div></div>`;
  const pf = qs("[data-pw]", box);
  pf.onsubmit = async (e) => { e.preventDefault(); try { showErrors(pf, null); await POST("/api/account/password", formValues(pf)); pf.reset(); toast("Passwort geändert. Andere Sitzungen wurden abgemeldet."); } catch (err) { showErrors(pf, err); } };
  totpPanel(qs("[data-totp]", box), tf, () => SET_PAGES.konto(box));
  if (pk) passkeyPanel(qs("[data-passkeys]", box), pk, () => SET_PAGES.konto(box));
};

// ---------- Verschlüsselung der Sicherungen ----------
const keyPill = (fp) => fp ? `<span class="pill blue" title="Verschlüsselt, Schlüssel ${esc(fp.slice(0, 23))}">${icon("lock", "sm")}verschlüsselt</span>` : "";

function storageKeyCell(fp, name) {
  if (!fp) return pill("unverschlüsselt");
  if (!name) return `${pill("Schlüssel fehlt in der Appliance", "amber")}<div class="t-sub mono">${esc(fp.slice(0, 23))}</div>`;
  return `${pill("verschlüsselt", "green", true)}<div class="t-sub">${esc(name)}</div>`;
}

SET_PAGES.verschluesselung = async (box) => {
  const r = await GET("/api/enckeys");
  const reload = () => SET_PAGES.verschluesselung(box);
  const missing = r.storages.filter((s) => s.state === "missing");
  const unsaved = r.keys.filter((k) => !k.saved);
  const plain = r.storages.filter((s) => s.state === "plain");
  const stRows = r.storages.map((s, i) => `<tr><td data-l="Speicher"><div class="t-main">${esc(s.storage)} ${s.disabled ? pill("aus") : ""}</div><div class="t-sub">${esc(s.cluster_name)}</div></td>
      <td data-l="Ziel">${esc(s.target)}</td><td data-l="Verschlüsselung">${storageKeyCell(s.key_fp, s.key_name)}</td>
      <td class="act"><button class="btn gray sm" type="button" data-st="${i}">${s.state === "plain" ? "Einschalten" : s.state === "missing" ? "Schlüssel importieren" : "Ändern"}</button></td></tr>`).join("");
  const keyRows = r.keys.map((k) => `<tr><td data-l="Name"><div class="t-main">${esc(k.name)}</div><div class="t-sub"><span class="mono" title="Fingerabdruck">${esc(k.short)}</span> · erstellt ${esc(fmtTime(k.created, true))}</div></td>
      <td data-l="Verwendet">${k.used.length ? k.used.map((u) => `<div>${esc(u.cluster_name)} / <b>${esc(u.storage)}</b></div>`).join("") : k.unconfirmed ? `${pill("nicht bestätigt", "amber")}<div class="t-sub">Proxmox VE hat das Eintragen nicht bestätigt. Verwendet ihn kein Speicher, kann er gelöscht werden.</div>` : '<span class="muted small">nicht in Proxmox VE</span>'}</td>
      <td data-l="Kopie außer Haus">${k.saved ? pill("gesichert", "green") : pill("noch nicht", "amber")}</td>
      <td class="act"><button class="ib" type="button" title="Anzeigen und sichern" aria-label="${esc(k.name)} anzeigen und sichern" data-show="${k.id}">${icon("key")}</button><button class="ib" type="button" title="Umbenennen" aria-label="${esc(k.name)} umbenennen" data-ren="${k.id}">${icon("pencil")}</button><button class="ib red" type="button" title="Löschen" aria-label="${esc(k.name)} löschen" data-delkey="${k.id}">${icon("trash")}</button></td></tr>`).join("");
  box.innerHTML = `<div class="settings-wide">
    <div class="panel"><div class="panel-head"><div class="panel-title">Verschlüsselte Sicherungen</div></div>
      <p class="panel-intro">Proxmox VE verschlüsselt jede Sicherung, bevor sie den Knoten verlässt (AES-256-GCM). Auf dem Backup-Server, den Wechsel- und Archiv-Platten und in Kopien liegen dann nur verschlüsselte Daten – wer eine Platte findet, kann damit nichts anfangen. Prüfen, Aufräumen und Kopieren funktionieren wie bisher; für Wiederherstellungen und Restore-Tests trägt die Appliance den passenden Schlüssel selbst ein.</p>
      ${(r.errors || []).map((e) => callout("red", "Proxmox VE nicht erreichbar", esc(e), "", "mb12")).join("")}
      ${missing.length ? callout("yellow", `${missing.length === 1 ? "Ein Speicher verschlüsselt" : missing.length + " Speicher verschlüsseln"} mit einem Schlüssel, den die Appliance nicht hat`,
        "Fällt Proxmox VE aus, sind diese Sicherungen ohne den Schlüssel verloren. Bitte importieren – Proxmox VE hat ihn auf jedem Knoten unter <code>/etc/pve/priv/storage/&lt;speicher&gt;.enc</code>.", "", "mb12") : ""}
      ${unsaved.length ? callout("yellow", `${unsaved.length === 1 ? "Ein Schlüssel ist" : unsaved.length + " Schlüssel sind"} noch nicht außer Haus gesichert`,
        "Die Appliance verwahrt die Schlüssel und nimmt sie in ihre eigene Sicherung auf. Für den Fall, dass alles weg ist, gehört zusätzlich eine Kopie in den Tresor: ausdrucken oder im Passwort-Manager ablegen.", "", "mb12") : ""}
      ${r.storages.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Speicher in Proxmox VE</th><th>Ziel</th><th>Verschlüsselung</th><th></th></tr></thead><tbody>${stRows}</tbody></table></div>`
        : `<div class="empty">${icon("database")}<b>Kein PBS-Speicher in Proxmox VE</b><p>Unter Datastores „Mit Proxmox VE verbinden“ wählen.</p></div>`}
      ${plain.length && !missing.length ? `<p class="hint mt">Beim Einschalten überträgt die nächste Sicherung jedes Gasts noch einmal alles (verschlüsselte Daten lassen sich nicht mit den bisherigen zusammenlegen) und braucht entsprechend Platz. Die alten, unverschlüsselten Stände verschwinden nach und nach über die Aufbewahrung.</p>` : ""}
    </div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Schlüssel</div><div class="btn-row"><button class="btn gray sm" type="button" data-import>${icon("download")} Importieren</button><button class="btn sm" type="button" data-new>${icon("plus")} Neuer Schlüssel</button></div></div>
      ${r.keys.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Verwendet von</th><th>Kopie außer Haus</th><th></th></tr></thead><tbody>${keyRows}</tbody></table></div>`
        : `<div class="empty">${icon("key")}<b>Noch kein Schlüssel</b><p>Beim Einschalten der Verschlüsselung erzeugt die Appliance einen.</p></div>`}
    </div></div>`;
  qsa("[data-st]", box).forEach((b) => b.onclick = () => {
    const st = r.storages[+b.dataset.st];
    if (st.state === "missing") importKeyDialog(reload, st);
    else storageKeyDialog(st, r.keys, reload);
  });
  qs("[data-import]", box).onclick = () => importKeyDialog(reload);
  qs("[data-new]", box).onclick = () => formDialog({
    title: "Neuer Schlüssel", ic: "key", button: "Erzeugen", cls: "",
    text: "Ein Schlüssel kann für mehrere Speicher und Cluster gelten. Eingesetzt wird er beim Einschalten der Verschlüsselung eines Speichers.",
    fields: [{ name: "name", label: "Name", placeholder: "z. B. Kunde Müller", wide: true }],
    submit: async (v) => { const res = await POST("/api/enckeys", v); setTimeout(() => keyDialog(res.id, reload, true), 0); },
  });
  qsa("[data-show]", box).forEach((b) => b.onclick = () => keyDialog(b.dataset.show, reload));
  qsa("[data-ren]", box).forEach((b) => b.onclick = () => {
    const k = r.keys.find((x) => x.id === b.dataset.ren);
    formDialog({ title: "Schlüssel umbenennen", ic: "pencil", cls: "", fields: [{ name: "name", label: "Name", value: k.name, wide: true }],
      submit: async (v) => { await PUT(`/api/enckeys/${k.id}`, { name: v.name }); toast("Gespeichert."); reload(); } });
  });
  qsa("[data-delkey]", box).forEach((b) => b.onclick = () => {
    const k = r.keys.find((x) => x.id === b.dataset.delkey);
    formDialog({
      title: `Schlüssel „${k.name}“ löschen?`, ic: "trash", tone: "red", button: "Löschen", cls: "",
      text: "Sicherungen, die mit diesem Schlüssel verschlüsselt sind, lassen sich danach nur noch mit einer Kopie (Papier oder Datei) wiederherstellen. Solange ein Speicher in Proxmox VE ihn verwendet, geht das Löschen nicht.",
      fields: [{ name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
      submit: async (v) => { await POST(`/api/enckeys/${k.id}/delete`, v); toast("Schlüssel gelöscht."); reload(); },
    });
  });
};

// ---------- Löschschutz ----------
SET_PAGES.loeschschutz = async (box) => {
  const r = await GET("/api/protect");
  const reload = () => SET_PAGES.loeschschutz(box);
  const set = r.settings;
  const stateCell = (g) => g.state === "protected" ? pill("darf nicht löschen", "green", true)
    : g.state === "open" ? pill("darf löschen", "amber", true) : pill("nicht änderbar");
  const rows = r.storages.map((g, i) => `<tr><td data-l="Speicher"><div class="t-main">${esc(g.storage)}</div><div class="t-sub">${esc(g.cluster_name)}</div></td>
      <td data-l="Ziel">${esc(g.server_name || "?")} / <b>${esc(g.datastore)}</b><div class="t-sub mono">${esc(g.auth_id)}</div></td>
      <td data-l="Proxmox VE">${stateCell(g)}${g.problem ? `<div class="t-sub">${esc(g.problem)}</div>` : ""}
        ${g.retention.length ? `<div class="t-sub" style="color:var(--amber-ink)">${icon("warn", "sm")} Räumt selbst auf: ${g.retention.map(esc).join("; ")}</div>` : ""}</td>
      <td class="act">${g.state === "open" && !g.problem ? `<button class="btn sm" type="button" data-guard="${i}|1">${icon("shield")} Schützen</button>` : g.state === "protected" ? `<button class="btn gray sm" type="button" data-guard="${i}|0">Freigeben</button>` : ""}</td></tr>`).join("");
  const open = r.storages.filter((g) => g.state === "open" && !g.problem).length;
  const auto = r.auto || {};
  box.innerHTML = `<div class="settings-wide">
    <div class="panel"><div class="panel-head"><div class="panel-title">Proxmox VE darf nicht löschen</div>${open > 1 ? `<button class="btn sm" type="button" data-all>${icon("shield")} Alle schützen</button>` : ""}</div>
      <p class="panel-intro">Übernimmt jemand Proxmox VE – etwa Erpressersoftware mit Root-Zugang –, kann er über dessen Zugang zum Backup-Server auch die Sicherungen löschen. Mit Löschschutz darf Proxmox VE nur noch sichern und lesen (Rolle <code>DatastoreBackup</code> statt <code>DatastorePowerUser</code>). Wiederherstellen geht weiter; das Aufräumen alter Stände übernimmt der Backup-Server nach der Aufbewahrung des Datastores.</p>
      ${(r.errors || []).map((e) => callout("red", "Nicht erreichbar", esc(e), "", "mb12")).join("")}
      ${r.storages.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Speicher in Proxmox VE</th><th>Ziel und Zugang</th><th>Löschrecht</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty">${icon("database")}<b>Kein PBS-Speicher in Proxmox VE</b></div>`}
      <form class="form mt" data-newst novalidate>${field({ name: "new_storages", type: "checkbox", value: set.new_storages, wide: true, label: "Neue Speicher gleich ohne Löschrecht eintragen", hint: "Gilt für Speicher, die die Appliance in Proxmox VE einträgt – auch die für Wiederherstellungen." })}</form>
    </div>
    <div class="settings-pair"><div class="panel"><div class="panel-head"><div class="panel-title">Monats- und Jahresstände schützen</div></div>
      <p class="panel-intro">Die letzte Sicherung jedes Monats bzw. Jahres bekommt auf dem Backup-Server den Schutz-Vermerk: Weder die Aufbewahrung noch ein Löschbefehl entfernt sie. Fällt ein Stand aus dem Zeitraum, hebt die Appliance den Schutz wieder auf. Gilt für feste Datastores, nicht für Wechsel- und Archiv-Platten.</p>
      <form class="form" data-auto novalidate><div class="form-error" hidden></div><div class="form-grid">
        ${field({ name: "months", label: "Monatsstände (Anzahl Monate)", type: "number", min: 0, value: set.months, hint: "0 = aus. Zum Beispiel 12: ein Stand je Monat für ein Jahr." })}
        ${field({ name: "years", label: "Jahresstände (Anzahl Jahre)", type: "number", min: 0, value: set.years, hint: "0 = aus. Zum Beispiel 3." })}
      </div>
      <div class="hint">${auto.last ? `${auto.protected} ${auto.protected === 1 ? "Sicherung" : "Sicherungen"} von der Appliance geschützt · zuletzt angewandt ${esc(fmtAgo(auto.last))}` : "Noch nicht angewandt."}${auto.error ? ` · <span style="color:var(--rose-ink)">${esc(auto.error)}</span>` : ""}</div>
      <div class="btn-row"><button class="btn" type="submit">Speichern</button><button class="btn gray" type="button" data-run>Jetzt anwenden</button></div></form>
    </div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Alarm bei auffälligem Löschen</div>${pill("immer an", "green", true)}</div>
      <p class="panel-intro">Alle zehn Minuten vergleicht die Appliance die Sicherungen der festen Datastores mit dem letzten Stand. Verschwinden alle Sicherungen eines Servers oder mehr als ein Fünftel auf einmal, kommt eine kritische Meldung per Mail, Telegram oder Push. Was du in der Appliance selbst löschst, zählt nicht. Das normale Aufräumen nach der Aufbewahrung bleibt darunter.</p></div></div>
    <div class="panel flush" id="auffaellig" data-arules><div class="flex" style="padding:16px"><span class="spinner"></span> Lade …</div></div>
  </div>`;
  anomalyRulesPanel(qs("[data-arules]", box));
  const nf = qs("[data-newst]", box);
  qs('[name="new_storages"]', nf).onchange = (e) => run(null, async () => { await PUT("/api/protect", { ...set, new_storages: e.target.checked }); set.new_storages = e.target.checked; }, "Gespeichert.");
  const af = qs("[data-auto]", box);
  af.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(af);
    try { showErrors(af, null); await PUT("/api/protect", { ...set, months: v.months, years: v.years }); toast("Gespeichert – wird jetzt angewandt."); setTimeout(reload, 1500); }
    catch (err) { showErrors(af, err); }
  };
  const rb = qs("[data-run]", box);
  rb.onclick = () => run(rb, async () => { await POST("/api/protect/run"); reload(); }, "Angewandt.");
  const guard = async (g, on) => {
    if (on && g.retention.length && !(await confirmDialog({ title: `${g.storage}: Proxmox VE räumt selbst auf`, tone: "", ic: "warn", button: "Trotzdem schützen",
      text: `Eingestellt ist: ${g.retention.map(esc).join("; ")}. Mit Löschschutz schlägt dieses Aufräumen fehl (die Sicherung selbst gelingt). Besser: die Aufbewahrung im Datastore einstellen und im Job auf „vom Speicher“ stellen.` }))) return false;
    if (!on && !(await confirmDialog({ title: `Löschschutz für ${g.storage} aufheben?`, tone: "red", ic: "shield", button: "Freigeben",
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
  try { r = await GET("/api/anomalies/rules"); } catch (e) { p.innerHTML = `<p class="bad small" style="padding:16px">${esc(e.message)}</p>`; return; }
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
    if (g.rule.off) return '<span class="muted">wird nicht geprüft</span>';
    if (g.count < g.need) return `<span class="muted">lernt noch (${g.count} von ${g.need} Sicherungen)</span>`;
    return `über ${esc(fmtBytes(g.burst_at))} neue Daten${g.shrink_at ? `<div class="t-sub">oder kleiner als ${esc(fmtBytes(g.shrink_at))}</div>` : ""}`;
  };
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
  p.innerHTML = `<div class="panel-head"><div><div class="panel-title">Auffällige Sicherungen erkennen</div>
      <p class="panel-intro" style="margin:4px 0 0">Die Appliance lernt je Gast, wie viele neue Daten eine Sicherung üblich schickt und wie groß sie ist – aus den letzten 14 Sicherungen, frühestens ab der fünften. Was deutlich darüber oder darunter liegt, meldet sie und schützt den letzten unauffälligen Stand. Wer eine Meldung als geprüft markiert, macht den neuen Wert zum üblichen.</p></div>
      ${can("admin") ? `<button class="btn gray sm" type="button" data-arall>${icon("pencil")} Grenzen ändern</button>` : ""}</div>
    <div class="ar-common small" style="padding:0 16px 12px"><b>Für alle Gäste:</b> ${esc(ruleText(d))}</div>
    ${rows.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Gast</th><th>Üblich</th><th>Auffällig bei</th><th>Letzte Sicherung</th><th>Grenzen</th><th></th></tr></thead><tbody>
      ${rows.map((g, i) => `<tr>
        <td data-l="Gast"><div class="t-main"><span class="tag mono">${guestKind(g.type)}</span> ${esc(g.guest_id)} ${esc(g.name || "")}</div><div class="t-sub">${esc(g.server_name || g.server_id)} / ${esc(g.store)}${g.more.length ? ` · auch ${esc(g.more.join(", "))}` : ""}</div></td>
        <td data-l="Üblich">${g.count ? `${esc(fmtBytes(g.normal_up))} neue Daten${g.normal_size ? `<div class="t-sub">${esc(fmtBytes(g.normal_size))} groß</div>` : ""}` : '<span class="muted">—</span>'}${g.since ? `<div class="t-sub">gezählt ab ${esc(fmtTime(g.since, true))}</div>` : ""}</td>
        <td data-l="Auffällig bei">${limitCell(g)}</td>
        <td data-l="Letzte Sicherung">${(g.burst_at && g.last_up >= g.burst_at) || (g.shrink_at && g.last_size && g.last_size < g.shrink_at) ? `<span class="warnc" title="Über der Grenze">${icon("warn", "sm")} ${esc(fmtBytes(g.last_up))} neue Daten</span>` : `${esc(fmtBytes(g.last_up))} neue Daten`}<div class="t-sub">${esc(fmtAgo(g.last))}${g.last_size ? " · " + esc(fmtBytes(g.last_size)) + " groß" : ""}</div></td>
        <td data-l="Grenzen">${g.own ? pill(g.rule.off ? "aus" : "eigene", g.rule.off ? "" : "blue") : '<span class="muted small">wie alle</span>'}</td>
        <td class="act">${can("admin") ? `<button class="ib" type="button" data-arg="${i}" title="Grenzen für diesen Gast" aria-label="Grenzen für ${esc(guestKind(g.type) + " " + g.guest_id)}">${icon("pencil")}</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>`
      : `<div class="empty">${icon("chart")}<b>Noch keine Sicherungen gelernt</b><p>Die Appliance liest die Sicherungen der Backup-Server alle zehn Minuten.</p></div>`}`;
  if (location.hash === "#auffaellig") p.scrollIntoView({ block: "start" });
  const again = () => anomalyRulesPanel(p);
  const all = qs("[data-arall]", p);
  if (all) all.onclick = () => formDialog({
    title: "Grenzen für alle Gäste", ic: "warn", cls: "",
    text: "Gilt für neue Sicherungen. Gäste mit eigenen Grenzen behalten ihre.",
    fields: ruleFields(d),
    extraButtons: `<button class="btn gray" type="button" data-shipped>Standard</button>`,
    onMount: (dlg) => { qs("[data-shipped]", dlg).onclick = () => { const s = r.shipped; qs('[name="factor"]', dlg).value = s.factor; qs('[name="min_up_gib"]', dlg).value = s.min_up_gib; qs('[name="shrink_pct"]', dlg).value = String(s.shrink_pct); }; },
    submit: async (v) => { await PUT("/api/anomalies/rules", ruleOf(v)); toast("Gespeichert."); again(); },
  });
  qsa("[data-arg]", p).forEach((b) => b.onclick = () => {
    const g = rows[+b.dataset.arg];
    const mode = !g.own ? "common" : g.rule.off ? "off" : "own";
    formDialog({
      title: `Grenzen für ${guestKind(g.type)} ${g.guest_id}${g.name ? " " + g.name : ""}`, ic: "warn", cls: "",
      text: "Für Gäste, deren Daten von Natur aus stark schwanken – etwa ein Datenbank- oder Dateiserver mit großen Umzügen.",
      fields: [
        { name: "mode", type: "radio", label: "Prüfen", value: mode, options: [["common", "Wie bei allen Gästen", ruleText(d)], ["own", "Eigene Grenzen"], ["off", "Nicht prüfen", "Keine Meldungen für diesen Gast."]] },
        ...ruleFields(g.rule),
      ],
      onMount: (dlg) => {
        const show = () => { const own = formValues(qs("form", dlg)).mode === "own"; ["factor", "min_up_gib", "shrink_pct"].forEach((n) => { qs(`[data-field="${n}"]`, dlg).hidden = !own; }); };
        qsa('[name="mode"]', dlg).forEach((x) => x.addEventListener("change", show));
        show();
      },
      submit: async (v) => {
        await PUT(`/api/anomalies/rules/${g.type}/${g.guest_id}`, v.mode === "off" ? { off: true } : v.mode === "own" ? ruleOf(v) : {});
        toast("Gespeichert."); again();
      },
    });
  });
}

// storageKeyDialog switches encryption of a PVE storage on, to another key or off.
function storageKeyDialog(st, keys, reload) {
  const on = st.state !== "plain";
  const opts = [["new", "Neuer Schlüssel", "Die Appliance erzeugt einen Schlüssel und verwahrt ihn."],
    ...keys.map((k) => [k.id, k.name, k.short + (!k.used ? "" : k.used.length ? " · schon für " + k.used.map((u) => u.storage).join(", ") : " · noch nicht verwendet")])];
  if (on) opts.push(["", "Nicht mehr verschlüsseln", "Neue Sicherungen wieder unverschlüsselt. Bisherige brauchen weiter den Schlüssel."]);
  formDialog({
    title: `Verschlüsselung für ${st.storage}`, ic: "lock", button: on ? "Übernehmen" : "Einschalten",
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
    title: "Schlüssel importieren", ic: "key", button: "Importieren",
    text: st ? `Der Speicher <b>${esc(st.storage)}</b> in ${esc(st.cluster_name)} verschlüsselt mit dem Schlüssel <span class="mono">${esc(st.key_fp.slice(0, 23))}</span>. Auf einem Knoten in der Shell ausgeben und hier einfügen:${codeBlock(`cat ${shq(`/etc/pve/priv/storage/${st.storage}.enc`)}`)}`
      : "Schlüsseldatei (JSON) oder Papierschlüssel einfügen, z.&nbsp;B. von einer alten Appliance, aus Proxmox VE oder von einer fremden Platte. Die Appliance prüft den Fingerabdruck und meldet Tippfehler.",
    fields: [{ name: "name", label: "Name", value: st ? `${st.cluster_name} / ${st.storage}` : "", wide: true },
      { name: "key", label: "Schlüssel", type: "textarea", rows: 8, mono: true, wide: true, placeholder: '{"kdf":null,"created":"…","data":"…","fingerprint":"…"}' }],
    onMount: (d) => bindCopy(d),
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
  try { k = await GET(`/api/enckeys/${id}`); } catch (err) { return toastErr(err); }
  const d = openDialog(`
    ${dlgHead({ ic: "key", title: fresh ? "Neuen Schlüssel sichern" : `Schlüssel „${esc(k.name)}“`, text: "Ohne diesen Schlüssel lassen sich die verschlüsselten Sicherungen nicht wiederherstellen – auch nicht von den USB-Platten. Die Appliance verwahrt ihn und nimmt ihn in ihre eigene Sicherung auf. <b>Zusätzlich gehört eine Kopie in den Tresor:</b> ausdrucken oder als Datei im Passwort-Manager ablegen, getrennt von den Platten." })}
    <div class="dlg-body"><div class="totp-setup"><div class="qr-box" title="Papierschlüssel als QR-Code">${k.qr}</div>
      <div><table class="kv"><tr><td>Name</td><td>${esc(k.name)}</td></tr><tr><td>Fingerabdruck</td><td class="mono small" style="word-break:break-all">${esc(k.fingerprint)}</td></tr>
        <tr><td>Erstellt</td><td>${esc(fmtTime(k.created, true))}</td></tr><tr><td>Kopie außer Haus</td><td>${k.saved ? pill("gesichert am " + fmtTime(k.saved, true), "green") : pill("noch nicht", "amber")}</td></tr></table>
      <div class="mt">${codeBlock(k.paper)}</div></div></div></div>
    <div class="dlg-foot"><a class="btn gray" href="/api/enckeys/${esc(id)}/paper" target="_blank" rel="noopener">${icon("external")} Papierschlüssel drucken</a><button class="btn gray" type="button" data-file>${icon("download")} Als Datei laden</button><span class="spacer"></span>
      ${k.saved ? `<button class="btn" type="button" data-close>Schließen</button>` : `<button class="btn gray" type="button" data-close>Später</button><button class="btn" type="button" data-saved>Schlüssel ist gesichert</button>`}</div>`, "wide");
  if (fresh) d.dataset.busy = "1";
  bindCopy(d);
  qs("[data-file]", d).onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([k.key + "\n"], { type: "application/json" }));
    a.download = `pk95-schluessel-${k.fingerprint.replaceAll(":", "").slice(0, 8)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const sv = qs("[data-saved]", d);
  if (sv) sv.onclick = () => run(sv, async () => { await PUT(`/api/enckeys/${id}`, { saved: true }); d.close(); }, "Vermerkt.");
  d.addEventListener("close", () => { if (reload) reload(); });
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
  box.innerHTML = `<div class="settings-wide"><div class="panel"><div class="panel-head"><div class="panel-title">Konten</div><button class="btn sm" type="button" data-uadd>${icon("plus")} Konto anlegen</button></div>
    <p class="panel-intro">Wer sich an der Appliance anmeldet und was er darf. Jede Änderung und jeder Zugriff auf Schlüssel und Dateien aus Sicherungen steht im Protokoll.</p>
    <div class="table-wrap"><table class="resp"><thead><tr><th>Konto</th><th>Rolle</th><th>Zwei-Faktor</th><th>Zuletzt angemeldet</th><th></th></tr></thead><tbody>
    ${r.users.map((u) => `<tr><td data-l="Konto"><div class="t-main">${esc(u.username)} ${u.me ? pill("du", "blue") : u.invite ? (u.invite.expired ? pill("Einladung abgelaufen", "amber") : pill("eingeladen", "blue")) : ""}</div>
        <div class="t-sub">${u.invite ? `${esc(u.invite.email)}, Link ${u.invite.expired ? "galt" : "gilt"} bis ${esc(fmtTime(u.invite.expires, true))}` : `angelegt ${esc(fmtTime(u.created, true))}`}</div></td>
      <td data-l="Rolle">${esc(ROLE_NAMES[u.role] || u.role)}</td>
      <td data-l="Zwei-Faktor">${u.totp ? pill("an", "green", true) : u.must_set_up ? (u.invite ? pill("vorgeschrieben") : pill("vorgeschrieben, nicht eingerichtet", "amber")) : pill("aus")}${u.totp_required && u.totp ? `<div class="t-sub">vorgeschrieben</div>` : ""}${u.passkeys ? `<div class="t-sub">${u.passkeys === 1 ? "1 Passkey" : u.passkeys + " Passkeys"}</div>` : ""}</td>
      <td data-l="Zuletzt angemeldet" class="small">${u.last_login ? esc(fmtAgo(u.last_login)) : '<span class="muted">nie</span>'}</td>
      <td class="act"><div class="row-actions"><button class="ib" type="button" title="Rolle und Zwei-Faktor" aria-label="${esc(u.username)} bearbeiten" data-uedit="${u.id}">${icon("pencil")}</button>
        ${u.invite ? `<button class="ib" type="button" title="Einladung erneut senden" aria-label="${esc(u.username)} erneut einladen" data-uinvite="${u.id}">${icon("envelope")}</button>` : ""}
        ${u.me ? "" : `<button class="ib" type="button" title="${u.invite ? "Passwort selbst festlegen" : "Neues Passwort setzen"}" aria-label="Passwort von ${esc(u.username)} setzen" data-upw="${u.id}">${icon("key")}</button>
        ${u.totp ? `<button class="ib" type="button" title="Zwei-Faktor zurücksetzen (Telefon verloren)" aria-label="Zwei-Faktor von ${esc(u.username)} zurücksetzen" data-utotp="${u.id}">${icon("shield")}</button>` : ""}
        ${u.passkeys ? `<button class="ib" type="button" title="Passkeys entfernen (Gerät verloren)" aria-label="Passkeys von ${esc(u.username)} entfernen" data-upk="${u.id}">${icon("lock")}</button>` : ""}
        <button class="ib red" type="button" title="Konto löschen" aria-label="${esc(u.username)} löschen" data-udel="${u.id}">${icon("trash")}</button>`}</div></td></tr>`).join("")}
    </tbody></table></div></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Was die Rollen dürfen</div></div>
      <table class="kv">${Object.keys(ROLE_HELP).map((k) => `<tr><td>${esc(ROLE_NAMES[k])}</td><td>${esc(ROLE_HELP[k])}</td></tr>`).join("")}</table></div></div>`;
  const byId = (id) => r.users.find((u) => String(u.id) === String(id));
  // the address field of an invitation says where the link leads, or what is missing
  const inviteMail = (value) => ({ name: "email", label: "E-Mail", type: "email", value, autocomplete: "off", hintHTML: true,
    hint: r.can_invite ? `Der Link gilt 7 Tage und führt zu ${esc(r.address)} (<a href="/einstellungen/zugriff" data-go>ändern</a>).`
      : `Zum Einladen zuerst unter <a href="/benachrichtigungen" data-go>Benachrichtigungen</a> den Mailserver eintragen.` });
  qs("[data-uadd]", box).onclick = () => formDialog({
    title: "Konto anlegen", ic: "user", button: "Anlegen", grid: "cols-2",
    fields: [{ name: "access", label: "Passwort", type: "radio", value: r.can_invite ? "invite" : "password", options: [
        ["invite", "Per E-Mail einladen", "Der Benutzer bekommt einen Link und vergibt sein Passwort selbst."],
        ["password", "Selbst festlegen", "Du vergibst ein erstes Passwort und gibst es weiter."]] },
      { name: "username", label: "Benutzername", autocomplete: "off" }, inviteMail(""),
      { name: "password", label: "Erstes Passwort", type: "password", autocomplete: "new-password", hint: "Mindestens 10 Zeichen; der Benutzer ändert es unter „Mein Konto“." },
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
      toast(v.invite ? `Einladung an ${v.email.trim()} verschickt.` : `Konto ${v.username} angelegt.`); reload();
    },
  });
  qsa("[data-uinvite]", box).forEach((b) => b.onclick = () => {
    const u = byId(b.dataset.uinvite);
    formDialog({ title: `${u.username} erneut einladen`, ic: "envelope", cls: "", button: "Senden", text: "Der bisherige Link gilt danach nicht mehr.",
      fields: [{ ...inviteMail(u.invite.email), wide: true }],
      submit: async (v) => { await POST(`/api/users/${u.id}/invite`, v); toast(`Einladung an ${v.email.trim()} verschickt.`); reload(); } });
  });
  qsa("[data-uedit]", box).forEach((b) => b.onclick = () => {
    const u = byId(b.dataset.uedit);
    formDialog({ title: `${u.username} bearbeiten`, ic: "user",
      fields: [{ name: "role", label: "Rolle", type: "radio", value: u.role, options: roleOptions() },
        { name: "totp_required", label: "Zwei-Faktor-Anmeldung vorschreiben", type: "checkbox", value: u.totp_required, wide: true }],
      submit: async (v) => { await PUT(`/api/users/${u.id}`, v); toast("Gespeichert."); reload(); } });
  });
  qsa("[data-upw]", box).forEach((b) => b.onclick = () => {
    const u = byId(b.dataset.upw);
    formDialog({ title: `Neues Passwort für ${u.username}`, ic: "key", cls: "", button: "Setzen", text: (u.invite ? "Die Einladung gilt danach nicht mehr." : "Alle Sitzungen des Kontos werden beendet.") + (u.passkeys ? " Passkeys des Kontos gelten weiter." : ""),
      fields: [{ name: "password", label: "Neues Passwort", type: "password", autocomplete: "new-password", wide: true, hint: "Mindestens 10 Zeichen." }],
      submit: async (v) => { await POST(`/api/users/${u.id}/password`, v); toast("Passwort gesetzt."); reload(); } });
  });
  qsa("[data-utotp]", box).forEach((b) => b.onclick = async () => {
    const u = byId(b.dataset.utotp);
    if (await confirmDialog({ title: `Zwei-Faktor von ${u.username} zurücksetzen?`, tone: "red", ic: "shield", button: "Zurücksetzen",
      text: u.totp_required ? "Bei der nächsten Anmeldung richtet der Benutzer sie neu ein." : "Danach reicht für dieses Konto wieder das Passwort." }))
      run(b, async () => { await POST(`/api/users/${u.id}/totp-reset`); reload(); }, "Zurückgesetzt.");
  });
  qsa("[data-upk]", box).forEach((b) => b.onclick = async () => {
    const u = byId(b.dataset.upk);
    if (await confirmDialog({ title: `Passkeys von ${u.username} entfernen?`, text: "Alle Passkeys des Kontos werden ungültig und seine Sitzungen beendet. Die Anmeldung mit Passwort bleibt.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/users/${u.id}/passkeys`); reload(); }, "Entfernt.");
  });
  qsa("[data-udel]", box).forEach((b) => b.onclick = async () => {
    const u = byId(b.dataset.udel);
    if (await confirmDialog({ title: `Konto ${u.username} löschen?`, text: "Der Benutzer wird sofort abgemeldet. Das Protokoll behält seine Einträge.", button: "Löschen" }))
      run(b, async () => { await DEL(`/api/users/${u.id}`); reload(); }, "Gelöscht.");
  });
};

SET_PAGES.protokoll = async (box) => {
  const users = (await GET("/api/users")).users;
  const draw = async (user) => {
    const r = await GET("/api/audit" + (user ? "?user=" + enc(user) : ""));
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div class="panel-title">Protokoll</div>
      <select data-auser aria-label="Konto" style="width:auto;min-width:180px"><option value="">Alle Konten</option>${users.map((u) => `<option ${u.username === user ? "selected" : ""}>${esc(u.username)}</option>`).join("")}</select></div>
      <p class="panel-intro" style="padding:0 16px">Wer wann was geändert hat – dazu An- und Abmeldungen, abgelehnte Versuche und jeder Zugriff auf Schlüssel und Dateien aus Sicherungen. Die letzten 500 Einträge, aufbewahrt 400 Tage.</p>
      ${r.entries.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Zeit</th><th>Konto</th><th>Was</th><th>Ergebnis</th><th>Von</th></tr></thead><tbody>
      ${r.entries.map((e) => `<tr><td data-l="Zeit" class="nowrap small">${esc(fmtTime(e.ts, true))}</td><td data-l="Konto">${esc(e.user)}</td>
        <td data-l="Was"><div>${esc(e.action)}</div>${e.target ? `<div class="t-sub mono">${esc(e.target)}</div>` : ""}</td>
        <td data-l="Ergebnis">${e.status < 300 ? pill("ok", "green") : e.status === 403 ? pill("keine Rechte", "amber") : e.status === 401 ? pill("abgelehnt", "rose") : pill("Fehler " + e.status, "rose")}</td>
        <td data-l="Von" class="mono small">${esc(e.ip)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="flush-pad">${empty("Noch keine Einträge")}</div>`}</div>`;
    qs("[data-auser]", box).onchange = (ev) => draw(ev.target.value);
  };
  await draw("");
};

// API tokens for monitoring: each reads GET /api/status and nothing else.
SET_PAGES.api = async (box) => {
  const draw = async () => {
    const r = await GET("/api/apitokens");
    const url = `${location.origin}/api/status`;
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div class="panel-title">API-Tokens für das Monitoring</div><button class="btn sm" type="button" data-tadd>${icon("plus")} Token anlegen</button></div>
      <p class="panel-intro" style="padding:0 16px">Checkmk, Zabbix, Uptime Kuma, Prometheus oder PK95 Monitoring fragen damit den Zustand der Appliance ab – dieselben Hinweise wie auf der Übersicht. Ein Token liest nur <code>/api/status</code>, sonst nichts; ändern kann er nichts.</p>
      ${r.tokens.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Token</th><th>Gültig</th><th>Zuletzt benutzt</th><th></th></tr></thead><tbody>
      ${r.tokens.map((t) => `<tr><td data-l="Token"><div class="t-main">${esc(t.name)}</div><div class="t-sub">angelegt ${esc(fmtTime(t.created, true))} von ${esc(t.created_by)} · <span class="mono">pk95pb_${esc(t.id)}_…</span></div></td>
        <td data-l="Gültig">${t.expired ? pill("abgelaufen", "rose") : t.expires ? `bis ${esc(fmtTime(t.expires))}` : '<span class="muted">unbegrenzt</span>'}</td>
        <td data-l="Zuletzt benutzt" class="small">${t.last_used ? `${esc(fmtAgo(t.last_used))} <span class="mono muted">${esc(t.last_ip || "")}</span>` : '<span class="muted">nie</span>'}</td>
        <td class="act"><div class="row-actions"><button class="ib red" type="button" title="Widerrufen" aria-label="Token ${esc(t.name)} widerrufen" data-tdel="${esc(t.id)}">${icon("trash")}</button></div></td></tr>`).join("")}
      </tbody></table></div>` : `<div class="flush-pad">${empty("Noch kein Token")}</div>`}</div>
      <div class="panel"><div class="panel-head"><div class="panel-title">So fragt das Monitoring ab</div></div>
        <p class="panel-intro">Die Antwort ist immer 200; der Zustand steht in <code>status</code>: <code>ok</code>, <code>warning</code> oder <code>critical</code>, dazu die Hinweise mit Text und Link.</p>
        ${codeBlock(`curl -s -H "Authorization: Bearer pk95pb_…" ${url}`)}
        <p class="panel-intro mt">Für Prometheus dieselbe Adresse mit <code>?format=prometheus</code> (Metriken <code>pk95pb_status</code>, <code>pk95pb_issues</code>, <code>pk95pb_last_backup_timestamp_seconds</code> …).</p>
        ${codeBlock(`curl -s -H "Authorization: Bearer pk95pb_…" "${url}?format=prometheus"`)}</div>`;
    bindCopy(box);
    qs("[data-tadd]", box).onclick = () => formDialog({
      title: "API-Token anlegen", ic: "link", button: "Anlegen", cls: "",
      text: "Der Token wird nur einmal angezeigt. Er liest den Zustand der Appliance und kann nichts ändern.",
      fields: [{ name: "name", label: "Name", placeholder: "z. B. Checkmk", wide: true, hint: "Wofür er gebraucht wird – damit er sich später zuordnen lässt." },
        { name: "days", label: "Gültig", type: "select", value: "365", wide: true, options: [["30", "30 Tage"], ["90", "90 Tage"], ["365", "1 Jahr"], ["0", "unbegrenzt"]] }],
      submit: async (v) => { const res = await POST("/api/apitokens", { name: v.name, days: Number(v.days) }); setTimeout(() => apiTokenDialog(res, url), 0); draw(); },
    });
    qsa("[data-tdel]", box).forEach((b) => b.onclick = async () => {
      const t = r.tokens.find((x) => x.id === b.dataset.tdel);
      if (await confirmDialog({ title: `Token ${t.name} widerrufen?`, text: "Das Monitoring, das ihn benutzt, bekommt danach keine Antwort mehr.", button: "Widerrufen" }))
        run(b, async () => { await DEL(`/api/apitokens/${enc(t.id)}`); draw(); }, "Widerrufen.");
    });
  };
  await draw();
};

// apiTokenDialog shows a new API token once; the appliance keeps only its hash.
function apiTokenDialog(res, url) {
  const d = openDialog(`
    ${dlgHead({ ic: "link", title: `Token „${esc(res.name)}“ angelegt`, text: "<b>Er wird nur jetzt angezeigt</b> – bitte gleich im Monitoring eintragen oder im Passwort-Manager ablegen." })}
    <div class="dlg-body">${codeBlock(res.token)}<p class="small muted mt">Abfrage:</p>${codeBlock(`curl -s -H "Authorization: Bearer ${res.token}" ${url}`)}</div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-done>Token ist gesichert</button></div>`);
  d.dataset.busy = "1"; // no close by clicking beside it
  bindCopy(d);
  qs("[data-done]", d).onclick = () => d.close();
}

// passkeyPanel lists the passkeys of the account; new ones need the password.
function passkeyPanel(el, r, reload) {
  const list = r.passkeys, works = passkeysWork();
  const why = byIP()
    ? `Passkeys gehören zu einem Hostnamen, über die IP-Adresse bietet der Browser sie nicht an. ${r.address ? `Bitte die Appliance über <a href="${esc(r.address)}/einstellungen/konto">${esc(r.address)}</a> öffnen.` : "Bitte die Appliance über einen Namen mit gültigem Zertifikat öffnen, z.&nbsp;B. hinter einem Reverse Proxy."}`
    : !window.isSecureContext ? "Passkeys brauchen HTTPS." : "Dieser Browser unterstützt keine Passkeys.";
  el.innerHTML = `<div class="panel-head"><div class="panel-title">Passkeys</div>${works ? `<button class="btn sm" type="button" data-pkadd>${icon("plus")} Passkey hinzufügen</button>` : ""}</div>
    <p class="panel-intro">Anmelden mit Fingerabdruck, Gesicht, Geräte-PIN oder Sicherheitsschlüssel – ohne Passwort und ohne Code. Das Passwort bleibt als zweiter Weg.</p>
    ${works ? "" : callout("blue", "Hier nicht möglich", why)}
    ${list.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Passkey</th><th>Für die Adresse</th><th>Zuletzt benutzt</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr><td data-l="Passkey"><div class="t-main">${esc(p.name)}</div><div class="t-sub">angelegt ${esc(fmtTime(p.created, true))}</div></td>
      <td data-l="Für die Adresse"><span class="mono small">${esc(p.origin.replace(/^https:\/\//, ""))}</span></td>
      <td data-l="Zuletzt benutzt" class="small">${p.last_used ? esc(fmtAgo(p.last_used)) : '<span class="muted">nie</span>'}</td>
      <td class="act"><div class="row-actions"><button class="ib red" type="button" title="Entfernen" aria-label="Passkey ${esc(p.name)} entfernen" data-pkdel="${p.id}">${icon("trash")}</button></div></td></tr>`).join("")}
    </tbody></table></div>` : works ? `<p class="muted small">Noch kein Passkey eingerichtet.</p>` : ""}`;
  const add = qs("[data-pkadd]", el);
  if (add) add.onclick = () => formDialog({
    title: "Passkey hinzufügen", ic: "key", button: "Weiter", cls: "",
    text: `Danach fragt der Browser, wo der Passkey gespeichert wird. Er gilt nur für ${esc(location.host)}.`,
    fields: [{ name: "name", label: "Name", placeholder: "z. B. MacBook", wide: true, hint: "Damit du ihn später wiedererkennst." },
      { name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
    submit: async (v) => { await passkeyCreate(v); toast("Passkey hinzugefügt."); reload(); },
  });
  qsa("[data-pkdel]", el).forEach((b) => b.onclick = async () => {
    const p = list.find((x) => String(x.id) === b.dataset.pkdel);
    if (await confirmDialog({ title: `Passkey ${p.name} entfernen?`, text: "Damit ist keine Anmeldung mehr möglich. Den Eintrag auf dem Gerät oder im Passwort-Manager bitte dort löschen.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/account/passkeys/${p.id}`); reload(); }, "Entfernt.");
  });
}

// totpPanel shows the state of the two-factor sign-in and its actions.
function totpPanel(el, tf, reload) {
  const head = `<div class="panel-head"><div class="panel-title">Zwei-Faktor-Anmeldung</div>${tf.enabled ? pill("An", "green", true) : pill("Aus")}</div>`;
  if (!tf.enabled) {
    el.innerHTML = `${head}<p class="panel-intro">Schützt die Anmeldung zusätzlich mit einem 6-stelligen Code aus einer Authenticator-App (TOTP), z.&nbsp;B. Microsoft oder Google Authenticator, Bitwarden, 1Password. Wer nur das Passwort kennt, kommt dann nicht mehr hinein.</p>
      <div><button class="btn" type="button" data-setup>${icon("shield")} Einrichten</button></div>`;
    qs("[data-setup]", el).onclick = () => totpSetup(reload);
    return;
  }
  const low = tf.recovery_left < 4;
  el.innerHTML = `${head}<p class="panel-intro">Eingeschaltet seit ${esc(fmtTime(tf.since, true))}. Bei der Anmeldung fragt die Appliance nach dem Passwort und dem Code aus der Authenticator-App.</p>
    <table class="kv"><tr><td>Wiederherstellungscodes</td><td>${tf.recovery_left} übrig ${low ? pill("Bald neue erzeugen", "amber") : ""}<div class="t-sub">Für die Anmeldung, wenn das Telefon fehlt. Jeder Code gilt einmal.</div></td></tr></table>
    <div class="btn-row mt"><button class="btn gray" type="button" data-rec>${icon("key")} Neue Wiederherstellungscodes</button><button class="btn gray" type="button" data-off>Ausschalten</button></div>`;
  qs("[data-rec]", el).onclick = () => formDialog({
    title: "Neue Wiederherstellungscodes", ic: "key", button: "Erzeugen", cls: "",
    text: "Die bisherigen Codes werden damit ungültig.",
    fields: [{ name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
    submit: async (v) => { const r = await POST("/api/account/totp/recovery", v); setTimeout(() => recoveryDialog(r.recovery, reload), 0); },
  });
  qs("[data-off]", el).onclick = () => formDialog({
    title: "Zwei-Faktor-Anmeldung ausschalten", ic: "warn", tone: "red", button: "Ausschalten", cls: "",
    text: "Danach reicht wieder das Passwort für die Anmeldung. Der Eintrag in der Authenticator-App kann gelöscht werden.",
    fields: [{ name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
    submit: async (v) => { await POST("/api/account/totp/disable", v); toast("Zwei-Faktor-Anmeldung ausgeschaltet."); reload(); },
  });
}

async function totpSetup(reload) {
  let r;
  try { r = await POST("/api/account/totp/setup"); } catch (err) { return toastErr(err); }
  const steps = `<div class="totp-setup">
      <div class="qr-box" title="${esc(r.issuer)} – ${esc(r.account)}">${r.qr}</div>
      <div class="totp-steps"><ol>
        <li>In der Authenticator-App einen neuen Eintrag hinzufügen und den <b>QR-Code scannen</b>.</li>
        <li>Kein Scanner zur Hand? Diesen Schlüssel von Hand eingeben (zeitbasiert, 6 Stellen):${codeBlock(r.secret)}</li>
        <li>Den Code eingeben, den die App jetzt anzeigt.</li></ol></div></div>`;
  formDialog({
    title: "Zwei-Faktor-Anmeldung einrichten", ic: "shield", button: "Einschalten", cls: "",
    fields: [{ type: "html", wide: true, html: steps },
      { name: "code", label: "Code aus der App", mono: true, placeholder: "123456", autocomplete: "one-time-code", wide: true },
      { name: "password", label: "Passwort", type: "password", autocomplete: "current-password", wide: true }],
    onMount: (d) => { bindCopy(d); const c = qs('[name="code"]', d); c.setAttribute("inputmode", "numeric"); c.classList.add("otp-input"); c.focus(); },
    submit: async (v) => { const res = await POST("/api/account/totp/enable", v); setTimeout(() => recoveryDialog(res.recovery, reload, true), 0); },
  });
}

// recoveryDialog shows new recovery codes once; they cannot be shown again.
function recoveryDialog(codes, reload, fresh) {
  const text = codes.join("\n");
  const d = openDialog(`
    ${dlgHead({ ic: "key", title: fresh ? "Eingeschaltet – Wiederherstellungscodes sichern" : "Neue Wiederherstellungscodes", text: "Mit diesen Codes kommst du hinein, wenn das Telefon verloren oder kaputt ist. Jeder Code gilt einmal. <b>Sie werden nur jetzt angezeigt</b> – bitte ausdrucken oder im Passwort-Manager ablegen." })}
    <div class="dlg-body"><div class="recovery-codes">${codes.map((c) => `<span>${esc(c)}</span>`).join("")}</div></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-copy="${esc(text)}">${icon("copy")} Kopieren</button><button class="btn gray" type="button" data-file>${icon("download")} Als Datei laden</button><span class="spacer"></span><button class="btn" type="button" data-done>Codes sind gesichert</button></div>`);
  d.dataset.busy = "1"; // no close by clicking beside it
  bindCopy(d);
  qs("[data-file]", d).onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`PK95 ProxBackup – Wiederherstellungscodes (${state.user})\n\n${text}\n`], { type: "text/plain" }));
    a.download = "pk95proxbackup-wiederherstellungscodes.txt";
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  qs("[data-done]", d).onclick = () => d.close();
  d.addEventListener("close", reload);
}

// notesHTML renders release notes (Markdown headings and lists only).
function notesHTML(md) {
  let html = "", list = false;
  for (const raw of String(md || "").split("\n")) {
    const line = raw.trim();
    const item = /^[-*] (.*)/.exec(line);
    if (item) { if (!list) { html += "<ul>"; list = true; } html += `<li>${esc(item[1])}</li>`; continue; }
    if (list) { html += "</ul>"; list = false; }
    if (!line) continue;
    const h = /^#+ (.*)/.exec(line);
    html += h ? `<b>${esc(h[1])}</b>` : `<div>${esc(line)}</div>`;
  }
  return html + (list ? "</ul>" : "");
}

const UPDATE_STEPS = [["downloading", "Laden"], ["verifying", "Prüfsumme"], ["installing", "Probelauf und Einsetzen"], ["restarting", "Neustart"]];

// selfAutoLine shows the plan for installing new versions of the appliance automatically.
function selfAutoLine(u) {
  const a = u.auto || {};
  const edit = can("admin") ? `<button class="link-btn small" type="button" data-selfauto>${a.enabled ? "ändern" : "einrichten"}</button>` : "";
  if (!a.enabled) return `<div class="sys-auto mt">${icon("clock", "sm")}<span class="muted">Neue Versionen automatisch installieren: aus</span>${edit}</div>`;
  const days = a.weekdays.length === 7 ? "täglich" : a.weekdays.slice().sort().map((d) => DAY_SHORT[d - 1]).join(", ");
  return `<div class="sys-auto mt">${icon("clock", "sm")}<span>Neue Versionen automatisch installieren: ${esc(days)} um ${esc(a.time)}${a.next ? ` <span class="muted">· nächster Termin ${esc(fmtTime(a.next, true))}</span>` : ""}</span>${edit}</div>
    ${a.waiting?.length ? `<p class="small muted">Das geplante Update wartet, bis fertig ist: ${a.waiting.map(esc).join(", ")}.</p>` : ""}
    ${a.postponed ? `<p class="small warnc">Zuletzt verschoben: ${esc(a.postponed)}</p>` : ""}`;
}

function selfAutoForm(u, done) {
  const a = u.auto || {};
  formDialog({ title: "Neue Versionen automatisch installieren", ic: "clock",
    text: "Zum Termin sieht die Appliance bei GitHub nach und installiert eine neue Version selbst. Sie startet dabei neu und ist etwa eine Minute nicht erreichbar; Sicherungen in Proxmox VE laufen weiter. Kopiert sie gerade auf eine USB- oder Archiv-Platte, läuft ein Restore-Test oder ein Systemupdate, wartet sie bis zu drei Stunden – sonst folgt das Update zum nächsten Termin. Startet die neue Version nicht, kehrt sie von selbst zur bisherigen zurück.",
    fields: [
      { name: "enabled", label: "Neue Versionen automatisch installieren", type: "checkbox", value: a.enabled, wide: true },
      { type: "html", name: "weekdays", html: `<span class="fl">Wochentage</span>${dayPick(a.weekdays, "data-wd")}<span class="err" hidden></span>` },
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
    const busy = UPDATE_STEPS.some(([k]) => k === u.phase);
    const step = UPDATE_STEPS.findIndex(([k]) => k === u.phase);
    box.innerHTML = `<table class="kv">
        <tr><td>Installiert</td><td>PK95 ProxBackup ${esc(u.current)}</td></tr>
        <tr><td>Neueste Version</td><td>${u.latest ? esc(u.latest) + " " + (u.available ? pill("neu", "blue") : pill("aktuell", "green")) + (u.published ? `<div class="t-sub">veröffentlicht ${esc(fmtTime(u.published))}</div>` : "") : '<span class="muted">noch nicht nachgesehen</span>'}</td></tr>
        <tr><td>Nachgesehen</td><td>${u.checked ? esc(fmtAgo(u.checked)) : "nie"}${u.error ? `<div class="t-sub bad">${esc(u.error)}</div>` : ""}</td></tr></table>
      ${u.available && u.notes ? `<div class="mt"><div class="fl">Was ist neu in ${esc(u.latest)}</div><div class="notes">${notesHTML(u.notes)}</div></div>` : ""}
      ${busy ? `<div class="mt phase-line"><span class="spinner"></span><span>Update auf ${esc(u.latest)} läuft …</span></div>
        <div class="steps-mini mt">${UPDATE_STEPS.map(([k, l], i) => `<span class="${i < step ? "done" : i === step ? "on" : ""}">${i < step ? "✓ " : ""}${esc(l)}</span>`).join("<span>›</span>")}</div>` : ""}
      ${u.phase === "failed" ? `<div class="mt">${callout("red", "Update nicht installiert", esc(u.phase_error || ""))}</div>` : ""}
      ${u.available && !u.can_install ? `<div class="mt">${callout("yellow", "Von hier aus nicht möglich", esc(u.reason || ""))}</div>` : ""}
      <div class="flex mt">
        ${u.available ? `<button class="btn" type="button" data-install ${busy || !u.can_install ? "disabled" : ""}>${icon("download")} Auf ${esc(u.latest)} aktualisieren</button>` : ""}
        <button class="btn gray" type="button" data-check ${busy ? "disabled" : ""}>${icon("refresh")} Nach Updates suchen</button>
        ${/^https:\/\/github\.com\//.test(u.url || "") ? `<a class="btn gray" href="${esc(u.url)}" target="_blank" rel="noopener">${icon("external")} Release</a>` : ""}</div>
      <label class="check mt"><input type="checkbox" data-auto ${u.auto_check ? "checked" : ""}><span class="ct"><span>Zweimal täglich nach Updates suchen</span>
        <small>Fragt nur bei GitHub nach der neuesten Version; übertragen wird dabei allein die installierte Versionsnummer.</small></span></label>
      ${selfAutoLine(u)}`;
    const ib = qs("[data-install]", box);
    if (ib) ib.onclick = async () => {
      const cur = await GET("/api/update");
      const busy = cur.busy || [];
      const ok = await confirmDialog({ title: `Auf Version ${u.latest} aktualisieren?`,
        text: (busy.length ? `<b>Gerade läuft:</b> ${busy.map(esc).join(", ")}. Ein Neustart unterbricht das; die Appliance nimmt es danach wieder auf, soweit möglich. Besser warten, bis es fertig ist.<br><br>` : "") +
          "Die Appliance lädt das Programm, prüft die Prüfsumme, testet es und startet neu. Die Oberfläche ist dabei etwa eine Minute nicht erreichbar; Sicherungen, die Proxmox gerade schreibt, laufen weiter. Startet die neue Version nicht, kehrt die Appliance von selbst zur jetzigen zurück.",
        button: busy.length ? "Trotzdem aktualisieren" : "Jetzt aktualisieren", tone: busy.length ? "red" : "", ic: "download" });
      if (!ok) return;
      await run(ib, async () => { draw(await POST("/api/update/install")); poll(u.latest); });
    };
    qs("[data-check]", box).onclick = (e) => run(e.currentTarget, async () => { const r = await POST("/api/update/check"); draw(r); toast(r.available ? `Version ${r.latest} ist verfügbar.` : "Die Appliance ist auf dem neuesten Stand."); });
    const sa = qs("[data-selfauto]", box);
    if (sa) sa.onclick = () => selfAutoForm(u, async () => draw(await GET("/api/update")));
    qs("[data-auto]", box).onchange = async (e) => { try { draw(await PUT("/api/update", { auto_check: e.target.checked })); } catch (err) { toastErr(err); } };
    if (busy) poll(u.latest);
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
  try { draw(await GET("/api/update")); } catch (e) { box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
}

async function selfBackupPanel(box) {
  const draw = (sb) => {
    if (!box.isConnected) return;
    if (!sb.has_key) {
      box.innerHTML = `<p class="panel-intro">Verbindungen, Pläne, Konten und die Konfiguration des Backup-Servers werden einmal täglich verschlüsselt in den Datastore geschrieben – und wandern so auch auf die Wechselplatten. Fällt die VM aus, ist eine neue Appliance in wenigen Minuten wieder eingerichtet.</p>
        <form class="form" data-sbset novalidate><div class="form-error" hidden></div><div class="form-grid">
          ${field({ name: "password", label: "Wiederherstellungs-Passwort", type: "password", autocomplete: "new-password", hint: "Mindestens 12 Zeichen. Ohne dieses Passwort lässt sich die Sicherung nicht öffnen – im Passwort-Manager oder ausgedruckt beim Notfallordner aufbewahren, nicht nur auf dieser Appliance." })}
          ${field({ name: "repeat", label: "Passwort wiederholen", type: "password", autocomplete: "new-password" })}
        </div><div class="flex"><button class="btn" type="submit">${icon("lock")} Festlegen und Sicherung einschalten</button>
          <button class="btn gray" type="button" data-sbrestore>${icon("restore")} Aus Sicherung wiederherstellen</button></div></form>`;
      const f = qs("[data-sbset]", box);
      f.onsubmit = async (e) => {
        e.preventDefault();
        try { showErrors(f, null); const v = formValues(f); draw(await PUT("/api/selfbackup", { enabled: true, password: v.password, repeat: v.repeat })); toast("Eingeschaltet – die erste Sicherung läuft."); setTimeout(reload, 2500); }
        catch (err) { showErrors(f, err); }
      };
    } else {
      const ok = sb.last_ok && !sb.last_error;
      box.innerHTML = `<table class="kv">
          <tr><td>Status</td><td>${sb.enabled ? pill("Täglich", "green", true) : pill("Ausgeschaltet", "amber", true)}${sb.running ? " " + pill("Läuft", "blue", true, true) : ""}</td></tr>
          <tr><td>Letzte Sicherung</td><td>${sb.last_ok ? `${esc(fmtTime(sb.last_ok, true))} <span class="muted">(${esc(fmtAgo(sb.last_ok))})</span>` : '<span class="muted">noch keine</span>'}${sb.last_error ? `<div class="t-sub bad">${esc(sb.last_error)}</div>` : ""}</td></tr>
          <tr><td>Ziel</td><td>${(sb.dest_names || []).length ? sb.dest_names.map(esc).join("<br>") : '<span class="muted">Automatisch</span>'}${can("admin") ? ` <button class="link-btn" type="button" data-sbdest>Ändern</button>` : ""}</td></tr>
          ${(sb.targets || []).length ? `<tr><td>Abgelegt in</td><td>${sb.targets.map(esc).join("<br>")}<div class="t-sub">Namespace pk95-appliance, Gruppe host/pk95proxbackup, die letzten 14 Stände${sb.last_size ? " · " + esc(fmtBytes(sb.last_size)) : ""}</div></td></tr>` : ""}</table>
        <label class="check mt"><input type="checkbox" data-sbon ${sb.enabled ? "checked" : ""}><span class="ct"><span>Täglich sichern</span><small>Die Wechselplatten-Sätze kopieren die Sicherung automatisch mit.</small></span></label>
        <div class="flex mt">
          <button class="btn gray" type="button" data-sbrun ${sb.running ? "disabled" : ""}>${icon("play")} Jetzt sichern</button>
          <a class="btn gray" href="/api/selfbackup/download" download>${icon("download")} Als Datei laden</a>
          <button class="btn gray" type="button" data-sbpw>${icon("key")} Passwort ändern</button>
          <button class="btn gray" type="button" data-sbrestore>${icon("restore")} Wiederherstellen …</button></div>
        ${!ok && sb.enabled && !sb.running && !sb.last_ok ? `<p class="muted small mt">Die erste Sicherung läuft gleich nach dem Einschalten; Voraussetzung ist ein Datastore auf einem Backup-Server.</p>` : ""}`;
      const dst = qs("[data-sbdest]", box);
      if (dst) dst.onclick = () => selfBackupDestDialog((x) => { draw(x); follow(); });
      qs("[data-sbon]", box).onchange = async (e) => { try { draw(await PUT("/api/selfbackup", { enabled: e.target.checked })); } catch (err) { toastErr(err); draw(sb); } };
      qs("[data-sbrun]", box).onclick = (e) => run(e.currentTarget, async () => draw(await POST("/api/selfbackup/run")), "Konfiguration gesichert.");
      qs("[data-sbpw]", box).onclick = () => formDialog({ title: "Wiederherstellungs-Passwort ändern", ic: "key",
        text: "Neue Sicherungen werden mit dem neuen Passwort verschlüsselt. Ältere Stände in den Datastores und auf den Wechselplatten lassen sich weiterhin nur mit dem bisherigen öffnen.",
        fields: [{ name: "password", label: "Neues Passwort", type: "password", autocomplete: "new-password", hint: "Mindestens 12 Zeichen.", wide: true }, { name: "repeat", label: "Wiederholen", type: "password", autocomplete: "new-password", wide: true }],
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
  try { draw(await GET("/api/selfbackup")); } catch (e) { box.innerHTML = `<p class="bad small">${esc(e.message)}</p>`; }
}

// selfBackupDestDialog chooses the datastores the backup of the appliance goes to.
async function selfBackupDestDialog(draw) {
  let r;
  try { r = await GET("/api/selfbackup/targets"); } catch (e) { return toastErr(e); }
  const auto = r.choices.filter((c) => c.auto).map((c) => `${c.server}: ${c.store}`);
  const list = r.choices.length ? r.choices.map((c) => `<label class="check"><input type="checkbox" value="${esc(c.id)}" ${r.dest.includes(c.id) ? "checked" : ""}><span class="ct"><span>${esc(c.store)}</span><small>${esc(c.server)}</small></span></label>`).join("")
    : '<p class="muted small">Kein Datastore gefunden. Wechsel- und Archiv-Platten kommen nicht in Frage, sie kopieren die Sicherung ohnehin mit.</p>';
  formDialog({
    title: "Ziel der Sicherung", ic: "archive", button: "Speichern",
    text: "Wohin die verschlüsselte Konfiguration der Appliance täglich geschrieben wird. Mehrere Ziele sind möglich.",
    fields: [
      { name: "mode", type: "radio", label: "Ziel", value: r.dest.length ? "pick" : "auto", options: [["auto", "Automatisch"], ["pick", "Selbst wählen"]],
        hint: auto.length ? `Automatisch: ${auto.join(", ")}` : "Automatisch: alle festen Datastores." },
      { type: "html", name: "dest", wide: true, html: `<div class="check-list">${list}</div><span class="err" hidden></span>` },
    ],
    onMount: (d) => {
      const show = () => { qs('[data-field="dest"]', d).hidden = formValues(qs("form", d)).mode !== "pick"; };
      qsa('[name="mode"]', d).forEach((i) => i.addEventListener("change", show));
      show();
    },
    submit: async (v, d) => {
      const dest = v.mode === "pick" ? qsa('[data-field="dest"] input:checked', d).map((i) => i.value) : [];
      if (v.mode === "pick" && !dest.length) throw new Error("Mindestens einen Datastore wählen.");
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
    title: "Konfiguration wiederherstellen", ic: "restore", tone: "red", button: "Wiederherstellen und neu starten",
    text: "Ersetzt alle Einstellungen dieser Appliance – Verbindungen, Pläne, Konten – und die Konfiguration des lokalen Backup-Servers durch den Stand der Sicherung. Danach startet die Appliance neu; angemeldet wird mit den Zugangsdaten aus der Sicherung. Die bisherige Datenbank bleibt als before-restore.db erhalten.",
    fields: [
      ...(opts.length ? [{ name: "pick", label: "Sicherung", type: "radio", value: "0", options: [...opts, ["file", "Aus einer Datei", ".pk95cfg von „Als Datei laden“"]] }] :
        [{ type: "html", name: "nofound", wide: true, html: `<p class="small muted">In den erreichbaren Datastores liegt keine Sicherung. Eine Wechselplatte mit Sicherung lässt sich unter Wechselplatten → „Fremde Platte einlesen“ einbinden – oder die Datei hochladen.</p>` }]),
      { type: "html", name: "file", wide: true, html: `<div data-filebox ${opts.length ? "hidden" : ""}><label class="fl" for="f-cfgfile">Sicherungsdatei</label><input type="file" id="f-cfgfile" accept=".pk95cfg,application/octet-stream"><span class="err" hidden></span></div>` },
      { name: "password", label: "Wiederherstellungs-Passwort", type: "password", autocomplete: "off", wide: true },
    ],
    onMount: (d) => qsa('[name="pick"]', d).forEach((x) => x.onchange = () => { qs("[data-filebox]", d).hidden = x.value !== "file"; }),
    submit: async (v, d) => {
      const useFile = !opts.length || v.pick === "file";
      let r;
      if (useFile) {
        const f = qs("#f-cfgfile", d).files[0];
        if (!f) throw Object.assign(new Error("Bitte die Sicherungsdatei wählen."), { fields: { file: "Bitte die Sicherungsdatei (.pk95cfg) wählen." } });
        const fd = new FormData();
        fd.append("file", f); fd.append("password", v.password);
        r = await upload("/api/selfbackup/restore", fd);
      } else {
        const b = found[+v.pick];
        r = await POST("/api/selfbackup/restore", { server_id: b.server_id, store: b.store, time: b.time, password: v.password });
      }
      d.close();
      waitForRestart(`Konfiguration von ${r.host} (${fmtTime(r.created)}) wird eingespielt …`);
      return false;
    },
  });
}
