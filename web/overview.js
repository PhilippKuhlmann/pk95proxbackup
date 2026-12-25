// PK95 ProxBackup web UI: the overview page, and the event list and software state other pages use.
"use strict";

// ---------- Übersicht ----------
// OV_RUN_TONE: the colour of a past run in the dots of a job.
const OV_RUN_TONE = { ok: "green", warning: "yellow", error: "red", running: "blue" };
const OV_RUN_WORD = { ok: "erfolgreich", warning: "teilweise", error: "fehlgeschlagen", running: "wird ausgeführt" };

// jobRows shows every backup job, copy job and rotation set with its last runs: the name
// leads to where it is set up, the dots tell how each run went (the words in their hints).
const OV_JOB_ICON = { pve: "calendar", sync: "sync", usb: "disk" };
function jobRows(cards) {
  const runText = (x) => {
    const parts = [fmtTime(x.start, true), OV_RUN_WORD[x.status] || x.status];
    if (x.label) parts.push(x.label);
    const ok = x.ok || 0, failed = x.failed || 0;
    if (ok + failed) parts.push(failed ? `${ok} von ${ok + failed} gesichert` : `${ok} gesichert`);
    if (x.end > x.start) parts.push(fmtDur(x.start, x.end));
    if (x.bytes) parts.push(fmtBytes(x.bytes));
    return parts.join(" · ");
  };
  const strip = (c) => {
    const last = (c.runs || []).slice(-14);
    const n = (k) => last.filter((x) => x.status === k).length;
    const sum = [[n("ok"), "erfolgreich"], [n("warning"), "teilweise"], [n("error"), "fehlgeschlagen"]].filter(([k]) => k).map(([k, l]) => `${k} ${l}`).join(", ");
    return `<span class="pk-history pk-history--dots" role="img" aria-label="${esc(`Letzte Läufe von ${c.title}: ${sum || "noch keine"}`)}">${Array(14 - last.length).fill("<span></span>").join("")}${last.map((x) => `<span class="${OV_RUN_TONE[x.status] || ""}" data-pk-tip="${esc(runText(x))}"></span>`).join("")}</span>`;
  };
  const body = cards.length ? `<ul class="pk-list pk-list--icons">${cards.map((c) => `<li>
      <span class="pk-list__icon">${icon(OV_JOB_ICON[c.kind] || "archive")}</span>
      <a class="pk-list__name" href="${esc(c.link)}" data-go data-pk-tip="${esc(c.sub)}">${esc(c.title)}</a>
      ${c.status === "running" ? pill("Wird ausgeführt", "blue", false, true) : c.status === "off" ? pill("Deaktiviert") : ""}
      ${strip(c)}</li>`).join("")}</ul>`
    : `<div class="pk-pad">${empty("Noch nichts eingerichtet", "Hier stehen die Sicherungsjobs, Kopierjobs und Wechselplatten-Sätze mit ihren letzten Läufen.", `<a class="pk-btn" href="/jobs" data-go>${icon("plus")} Sicherungsjob anlegen</a>`, "calendar")}</div>`;
  return panel("Sicherungen", body, { flush: true, actions: `<span class="pk-muted pk-small">letzte Läufe</span>` });
}

// nextWhen: "22:00" with "heute", "morgen" or "Mo., 07.12." and "in 3 Std.".
function nextWhen(ts) {
  const d = new Date(ts * 1000), now = new Date();
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  const day = d.toDateString() === now.toDateString() ? "heute" : d.toDateString() === tom.toDateString() ? "morgen" : dayShortOf(d);
  const s = Math.max(0, ts - Date.now() / 1000);
  const rel = s < 60 ? "gleich" : s < 3600 ? `in ${Math.round(s / 60)} Min.` : s < 86400 ? `in ${Math.round(s / 3600)} Std.` : `in ${Math.round(s / 86400)} ${Math.round(s / 86400) === 1 ? "Tag" : "Tagen"}`;
  return { hm: hmOf(d), day, rel };
}

// nextPanel lists the next scheduled backups, copies and tests ("Als Nächstes").
const NEXT_KIND = { backup: "Sicherung", copy: "Kopie", usb: "USB-Kopie", restoretest: "Restore-Test", host: "Host-Sicherung", update: "Updates" };
function nextPanel(list) {
  const actions = `<a class="pk-btn pk-btn--plain pk-btn--small" href="/zeitplan" data-go>${icon("calendar")} Zeitplan</a>`;
  if (!list.length) return panel("Als Nächstes", `<p class="pk-pad pk-muted">In den nächsten Tagen ist nichts geplant.</p>`, { flush: true, actions });
  return panel("Als Nächstes", `<ul class="pk-list">${list.map((n) => {
    const w = nextWhen(n.start);
    return `<li><time><b>${w.hm}</b> ${esc(w.day)}</time>
      <span class="pb-ov-grow pk-break--any"><a href="${esc(n.link || "/zeitplan")}" data-go>${esc(n.title)}</a>${NEXT_KIND[n.group] ? ` <span class="pk-tag">${esc(NEXT_KIND[n.group])}</span>` : ""}<small>${esc(n.sub)}</small><small>${esc(w.rel)}${n.duration ? ` · dauert ca. ${esc(fmtSecs(n.duration))}` : ""}</small></span></li>`;
  }).join("")}</ul>`, { flush: true, actions });
}

// ovRotPanel: each rotation set with its last copy and the disk that is plugged in (a set may have
// many), or that none is.
const OV_DISK_STATE = { ready: ["Kann abgezogen werden", "green"], running: ["Wird kopiert", "blue"], error: ["Fehler", "red"], idle: ["Angesteckt", "green"] };
function ovRotPanel(rots) {
  const actions = `<a class="pk-btn pk-btn--plain pk-btn--small" href="/wechselplatten" data-go>Verwalten</a>`;
  if (!rots.length) return panel("Wechselplatten", `<div class="pk-pad">${empty("Kein Wechselplatten-Satz", "Zwei oder mehr USB-Platten, die täglich oder wöchentlich getauscht werden: eine liegt immer außer Haus.", `<a class="pk-btn" href="/wechselplatten" data-go>${icon("plus")} Einrichten</a>`, "disk")}</div>`, { flush: true, actions });
  const disks = (x) => {
    if (!x.disks.length) return `<small>${esc(x.hint)}</small>`;
    const inNow = x.disks.filter((d) => d.present);
    if (!inNow.length) return `<span class="pk-actions pb-disk">${pill("Keine Platte angesteckt", "yellow")}<span class="pk-muted pk-small">nächste Platte anstecken</span></span>`;
    return inNow.map((d) => { const [l, t] = OV_DISK_STATE[d.state] || OV_DISK_STATE.idle; return `<span class="pk-actions pb-disk"><span class="pk-break--any">${esc(d.label)}</span>${pill(l, t, false, d.state === "running")}</span>`; }).join("");
  };
  return panel("Wechselplatten", `<ul class="pk-list">${rots.map((x) => `<li>
      <span class="pb-ov-grow pk-break--any"><b>${esc(x.name)}</b> <span class="pk-tag">${x.rhythm === "weekly" ? "wöchentlich" : "täglich"}</span><small>Letzte Kopie ${esc(fmtAgo(x.last_copy))}${x.last_copy ? ` (${esc(fmtTime(x.last_copy, true))})` : ""}</small>${disks(x)}</span></li>`).join("")}</ul>`, { flush: true, actions });
}

// ovFirstSteps: what to set up while Proxmox VE or a Backup Server is missing.
function ovFirstSteps(servers, clusters) {
  const done = (x) => (x ? " " + pill("Erledigt", "green") : "");
  return panel("Erste Schritte", `<ol class="pb-ov-steps">
      <li><b>Proxmox VE verbinden${done(clusters.length)}</b> API-Token anlegen und unter <a href="/proxmox-ve" data-go>Proxmox VE</a> eintragen.</li>
      <li><b>Backup-Server${done(servers.length)}</b> ${state.hasLocal ? "Der PBS dieser Appliance wird automatisch eingetragen; einen vorhandenen PBS fügst du" : "Diese Appliance hat keinen eigenen PBS: vorhandene Backup-Server trägst du"} unter <a href="/backup-server" data-go>Backup-Server</a> ${state.hasLocal ? "hinzu" : "ein"}.</li>
      <li><b>Datastore anlegen</b> ${state.hasLocal ? "Auf einer zweiten virtuellen Platte, einer NFS/SMB-Freigabe oder einer USB-Platte" : "Auf dem Backup-Server, falls er noch keinen hat (NFS/SMB, freie Platte oder USB)"}: <a href="/datastores" data-go>Datastores</a>.</li>
      <li><b>In Proxmox VE eintragen</b> und einen <a href="/jobs" data-go>Sicherungsjob</a> anlegen.</li>
      <li><b>Wechselplatten</b> <a href="/wechselplatten" data-go>einrichten</a>, damit eine Kopie außer Haus liegt.</li></ol>`);
}

// ovStat is a status card, ovCard a card of what comes next: both lead to their page, the colour is
// the state and the words say it.
const ovStat = (tone, href, ic, n, word, sub) => `<a class="pk-stat${tone ? " pk-stat--" + tone : ""}" href="${esc(href)}" data-go>${icon(ic)}<b>${n}</b><span>${esc(word)}<small>${esc(sub)}</small></span></a>`;
const ovCard = (tone, href, ic, label, value, sub) => `<a class="pk-outlook__card${tone ? " pk-outlook__card--" + tone : ""}" href="${esc(href)}" data-go data-pk-tip="${esc(sub)}">${icon(ic)}<span><small>${esc(label)}</small><b>${esc(value)}</b><small>${esc(sub)}</small></span></a>`;

// issuePanel lists the hints of the server, problems first: what it is, below it the details. The
// first six show, a button opens the rest.
const OV_ISSUES = 6;
function issuePanel(issues, all) {
  if (!issues.length) return panel("Offene Punkte", `<p class="pb-ov-ok">${icon("check")}<span><b>Alles in Ordnung.</b> Server erreichbar, Sicherungen ohne Fehler, Kopien aktuell.</span></p>`, { flush: true });
  const isErr = (x) => x.tone === "error", errs = issues.filter(isErr), list = [...errs, ...issues.filter((x) => !isErr(x))], rest = list.length - OV_ISSUES;
  const row = (x) => {
    const at = x.text.search(/: | – /), title = at > 0 ? x.text.slice(0, at) : x.text, more = at > 0 ? x.text.slice(at).replace(/^(: | – )/, "") : "";
    return `<li><span class="pk-state pk-state--${isErr(x) ? "red" : "yellow"} pb-ov-dot"><span class="pk-sr">${isErr(x) ? "Problem" : "Hinweis"}</span></span><div class="pk-break--any"><a href="${esc(x.href)}" data-go>${esc(title)}</a>${more ? `<small class="pk-clamp" data-pk-tip="${esc(more)}">${esc(more)}</small>` : ""}</div></li>`;
  };
  const count = [errs.length ? plural(errs.length, "Problem", "Probleme") : "", list.length > errs.length ? plural(list.length - errs.length, "Hinweis", "Hinweise") : ""].filter(Boolean).join(", ");
  return panel("Offene Punkte", `<ul class="pk-list pb-ov-issues">${(all ? list : list.slice(0, OV_ISSUES)).map(row).join("")}</ul>${rest > 0 ? `<div class="pb-ov-more"><button class="pk-link" type="button" data-ov-issues aria-expanded="${all}">${all ? "Weniger anzeigen" : `${rest} weitere anzeigen`}</button></div>` : ""}`, { flush: true, actions: `<span class="pk-muted pk-small">${count}</span>` });
}

PAGES["/"] = async (el, token) => {
  // The overview is rebuilt every 30 seconds; the USB disks are read directly every few seconds
  // (as on the Wechselplatten page), so plugging one in or out shows at once.
  let last = null, live = null, shown = "", allIssues = false;
  const rotSig = (rots) => JSON.stringify((rots || []).map((x) => [x.id, x.overdue, x.plan_state, x.plan_late,
    x.disks.map((d) => [d.key, d.present, d.mounted, d.state, d.phase, d.damaged, d.orphan])]));
  const draw = async (fresh, cached) => {
    // cached: draw the last answers again; "ov": fetch only the overview again (its hints follow
    // the USB disks, which the server reads directly).
    const [r, jr, mt, nx] = cached === true && last ? last : cached === "ov" && last ? [await GET("/api/overview"), ...last.slice(1)] : await Promise.all([GET("/api/overview" + (fresh ? "?fresh=1" : "")), GET("/api/overview/jobs").catch(() => ({ jobs: [] })), GET("/api/maintenance").catch(() => null), GET("/api/overview/next").catch(() => null)]);
    if (token !== pageToken) return;
    last = [r, jr, mt, nx];
    if (live) r.overview.rotations = live;
    shown = rotSig(r.overview.rotations);
    if (mt) { state.maint = mt; drawMaint(); }
    state.ov = r;
    const ov = r.overview;
    if ((!(ov.servers || []).length || !(ov.clusters || []).length) && state.hasLocal === undefined) await loadConn().catch(() => {});
    if (token !== pageToken) return;
    keepView(el, () => { el.innerHTML = view(r, jr, mt, nx); });
    qsa("[data-maint-open]", el).forEach((b) => b.onclick = maintDialog);
    qsa("[data-plans-open]", el).forEach((b) => b.onclick = maintPlansDialog);
    qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => draw(true));
    const more = qs("[data-ov-issues]", el);
    if (more) more.onclick = async () => { allIssues = !allIssues; await draw(false, true); qs("[data-ov-issues]", el)?.focus({ preventScroll: true }); };
  };
  const view = (r, jr, mt, nx) => {
    const ov = r.overview;
    const servers = ov.servers || [], clusters = ov.clusters || [], rots = ov.rotations || [], tasks = ov.tasks || [];
    const stores = servers.flatMap((s) => (s.datastores || []).map((d) => ({ ...d, server: s.name, serverId: s.id })));
    const day = Date.now() / 1000 - 86400;
    const okDone = (t) => t.status === "OK" || (t.status || "").startsWith("WARNINGS");
    const failed = tasks.filter((t) => t.endtime && t.endtime > day && t.status && t.status !== "OK" && !t.status.startsWith("WARNINGS") && !t.harmless);
    const saved = tasks.filter((t) => t.type === "vzdump" && t.endtime > day && okDone(t)).length;

    // 1. What is going on: maintenance, a new version, a disk to change. The open points come from
    // the server (internal/api/overview.go), so /api/status reports the same.
    let notes = "";
    if (mt?.active) {
      notes += callout("yellow", `Wartungsmodus bis ${untilText(mt.until)}`, `${mt.reason ? esc(mt.reason) + " – " : ""}${mt.pause_jobs ? `${(mt.paused || []).length} Jobs ausgesetzt, die Appliance startet nichts von sich aus` : "Jobs laufen weiter"}${mt.mute ? `; Benachrichtigungen aus${mt.muted ? ` (${mt.muted} zurückgehalten)` : ""}` : ""}. Am Ende kommt eine Zusammenfassung.`,
        `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-maint-open>${icon("wrench")} Ansehen</button>`);
    }
    // Good news that asks for an action.
    for (const x of rots) {
      if (x.disks.some((d) => d.state === "ready")) notes += callout("green", `${x.name}: Platte kann gewechselt werden`, esc(x.hint), `<a class="pk-btn pk-btn--plain pk-btn--small" href="/wechselplatten" data-go>Ansehen</a>`);
    }
    if (r.update && r.update.available) notes += callout("", `Version ${r.update.latest} ist verfügbar`, `Installiert ist ${esc(r.update.current)}. Das Update dauert etwa eine Minute; laufende Sicherungen in Proxmox laufen weiter.`, `<a class="pk-btn pk-btn--plain pk-btn--small" href="/einstellungen/aktualisierung" data-go>Ansehen</a>`);
    if (!mt?.active && mt?.next && mt.next.start - Date.now() / 1000 < 7 * 86400) {
      notes += callout("", `Wartung geplant: ${fmtWindow([mt.next.start, mt.next.end])}`, `${esc(mt.next.reason)} – die Appliance schaltet den Wartungsmodus zu Beginn selbst ein und zum Ende wieder aus.`,
        can("admin") ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-plans-open>${icon("calendar")} Ansehen</button>` : "");
    }
    const setup = !servers.length || !clusters.length ? ovFirstSteps(servers, clusters) : "";

    // 2. The state as coloured cards, each a link to its page.
    const rt = r.restore_test;
    const okTasks = tasks.filter((t) => (t.type === "vzdump" || t.type === "backup") && t.endtime && t.status === "OK");
    const lastBackup = okTasks.reduce((a, t) => Math.max(a, t.endtime), 0);
    const lastCopy = rots.reduce((a, x) => Math.max(a, x.last_copy || 0), 0);
    // Datastores: the fullest fixed one (USB disks that are not plugged in do not count), and the forecast.
    const fill = stores.filter((d) => d.total && d["mount-status"] !== "notmounted").reduce((a, d) => Math.max(a, d.used / d.total), 0);
    // the datastore that is full first, if one will be within 30 days
    const space = [...(r.space || [])].sort((a, b) => (b.state === "critical") - (a.state === "critical") || a.days_left - b.days_left)[0];
    const storeTone = fill >= 0.9 || space?.state === "critical" ? "red" : fill >= 0.8 || space ? "yellow" : "";
    const storeCount = plural(stores.length, "Datastore", "Datastores");
    // disks: broken pools first, then disks with a problem
    const pools = r.zpools || [], bad = r.disk_health?.issues || [], isErr = (x) => x.status === "error";
    const worstDisk = [...pools.filter(isErr), ...bad.filter(isErr), ...pools, ...bad][0], nBad = pools.length + bad.length;
    const diskSub = worstDisk ? [worstDisk.host, worstDisk.name || worstDisk.label].filter(Boolean).join(", ") : "keine Auffälligkeiten";
    // USB: each set should have one of its disks plugged in.
    const inNow = rots.flatMap((x) => x.disks).filter((d) => d.present);
    const rotTone = !rots.length ? "" : rots.some((x) => x.disks.some((d) => d.state === "error" || d.damaged)) ? "red"
      : rots.some((x) => !x.disks.some((d) => d.present) || x.disks.some((d) => d.partial)) ? "yellow" : "";
    const usbSub = !rots.length ? "kein Satz eingerichtet" : rotTone === "red" ? "eine Platte meldet einen Fehler" : !inNow.length ? "keine Platte angesteckt" : inNow.length === 1 ? `${inNow[0].label} ist angesteckt` : `${inNow.length} Platten sind angesteckt`;
    const offline = servers.filter((s) => !s.online).length, odd = (r.anomalies || []).length;
    const oddName = odd === 1 ? r.anomalies[0].name || `Gast ${r.anomalies[0].guest_id}` : odd ? "ansehen" : "nichts";
    const cards = `<div class="pk-stats">
        <section><h2>${servers.length} Backup-Server</h2><div>
          ${ovStat(servers.length > offline ? "green" : "", "/backup-server", "check", servers.length - offline, "Online", "erreichbar")}
          ${ovStat(offline ? "red" : "", "/backup-server", "power", offline, "Offline", offline ? "nicht erreichbar" : "keiner")}</div></section>
        <section><h2>Letzte 24 Stunden</h2><div>
          ${ovStat(saved ? "green" : "yellow", "/aufgaben?art=sicherungen&tage=1", "check", saved, "Gesichert", lastBackup ? fmtAgo(lastBackup) : "noch nichts")}
          ${ovStat(odd ? "yellow" : "", "/sicherungen?auffaellig=1", "warn", odd, "Auffällig", oddName)}
          ${ovStat(failed.length ? "red" : "", failed.length ? "/aufgaben?stand=fehler&tage=1" : "/aufgaben", "x", failed.length, "Fehler", failed.length ? "ansehen" : "keine")}</div></section></div>
      <nav class="pk-outlook" aria-label="Speicher, Festplatten, USB-Kopie und Restore-Test">
        ${ovCard(storeTone, "/datastores", "database", "Speicher", space ? (space.days_left > 0 ? `voll in ${plural(space.days_left, "Tag", "Tagen")}` : "voll") : stores.length ? `${Math.round(fill * 100)} % belegt` : "noch keiner", space ? `${space.store}, ${storeCount}` : stores.length ? storeCount : "Datastore anlegen")}
        ${ovCard(!nBad ? "" : [...pools, ...bad].some(isErr) ? "red" : "yellow", "/festplatten", "disk", "Festplatten", nBad ? `${nBad} auffällig` : "in Ordnung", diskSub)}
        ${ovCard(rotTone, "/wechselplatten", "archive", "USB-Kopie", !rots.length ? "keine" : lastCopy ? fmtAgo(lastCopy) : "noch keine", usbSub)}
        ${ovCard(rt && rt.ok < rt.total ? "red" : "", "/restoretests", "shield", "Restore-Test", rt ? fmtAgo(rt.end) : "noch keiner", rt ? `${rt.ok} von ${rt.total} in Ordnung` : "nicht eingerichtet")}
      </nav>`;

    // 3. The jobs with their last runs beside the open points, below them the USB disks and what comes next.
    return pageHead("Übersicht", `Stand ${esc(fmtTime(ov.built))} · aktualisiert sich von selbst`, `<button class="pk-btn pk-btn--plain" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) +
      notes + setup + cards +
      `<div class="pb-ov-cols">
        <div class="pk-stack">${jobRows(jr.jobs || [])}${ovRotPanel(rots)}</div>
        <div class="pk-stack">${issuePanel(r.issues || [], allIssues)}${nx ? nextPanel(nx.next || []) : ""}</div>
      </div>`;
  };
  el.innerHTML = pageHead("Übersicht") + loadingPanel();
  await draw(false);
  every(30000, token, () => draw(false));
  every(4000, token, async () => {
    if (document.hidden || !(last?.[0].overview.rotations || []).length) return;
    live = (await GET("/api/rotations")).rotations || [];
    if (token === pageToken && rotSig(live) !== shown) await draw(false, "ov");
  });
};

// ---------- events (Ereignisse, jobs.js) ----------
const SEV = { info: ["Info", "blue"], warning: ["Warnung", "yellow"], critical: ["Kritisch", "red"] };
const STATUS = { ok: ["Erfolgreich", "green"], warning: ["Warnung", "yellow"], error: ["Fehler", "red"] };
const eventPill = (ev) => pill(...((ev.details && STATUS[ev.details.status]) || SEV[ev.severity] || SEV.info));

// eventTable lists events, one row each; the page opens eventDialog on a click on a row (data-ev).
function eventTable(list) {
  return tableWrap(th("Zeit") + th("Stufe") + th("Quelle", "pk-col-1280") + th("Ereignis") + th("Einzelheiten", "pk-col-1440"), list.map((ev) => {
    const rows = ev.details?.rows || [], n = (k) => rows.filter((r) => (STATUS[r.status] ? r.status : "ok") === k).length;
    const counts = rows.length > 1 ? [["error", "fehlgeschlagen"], ["warning", "mit Warnung"], ["ok", "erfolgreich"]].filter(([k]) => n(k)).map(([k, l]) => `${n(k)} ${l}`).join(", ") : "";
    const text = [counts, ev.body].filter(Boolean).join(" · ");
    return `<tr data-ev="${int(ev.id)}"><td class="pk-nowrap"><button class="pk-link" type="button" ${tip(`Einzelheiten zu „${ev.title}“ zeigen`)}>${esc(fmtTime(ev.ts, true))}</button></td>
      <td data-label="Stufe">${eventPill(ev)}</td>
      <td data-label="Quelle" class="pk-col-1280 pk-break--any pb-min-8"><span class="pk-clamp pb-full" data-pk-tip="${esc(ev.source)}">${esc(ev.source)}</span></td>
      <td data-label="Ereignis" class="pk-break--any${text ? " pb-ev-text" : ""}"><span class="pk-clamp pb-full pb-ev-title" data-pk-tip="${esc(ev.title)}">${esc(ev.title)}</span><div class="${text ? "pk-alt-1440" : "pk-alt-1280"}"><small class="pk-clamp pk-clamp--1 pb-full" data-pk-tip="${esc([ev.source, text].filter(Boolean).join(" · "))}"><span class="pb-ev-src">${esc(ev.source)}${text ? " · " : ""}</span>${esc(text)}</small></div></td>
      <td data-label="Einzelheiten" class="pk-col-1440 pk-break--any">${text ? `<span class="pk-clamp pb-full" data-pk-tip="${esc(text)}">${esc(text)}</span>` : NONE}</td></tr>`;
  }).join(""), "pk-table--even pb-events");
}

// eventDialog shows one event with its details (guests, facts, log).
function eventDialog(ev) {
  const d = ev.details || {}, rows = d.rows || [];
  const more = ev.body || (d.facts || []).length || rows.length || (d.log || []).length;
  const body = [
    `<div class="pk-actions">${eventPill(ev)}<span class="pk-muted pk-break--any">${esc(ev.source)} · ${esc(fmtTime(ev.ts, true))}</span></div>`,
    ev.body ? `<p class="pb-pre pk-break--any">${esc(ev.body)}</p>` : "",
    (d.facts || []).length ? kv(d.facts.map((f) => [f.label, esc(f.value)])) : "",
    rows.length ? `<h3 class="pk-panel__title">${esc(d.rows_title || "Einträge")}</h3>${tableWrap(th("Status") + th("Gast") + th("Dauer", "pk-table__num") + th("Daten", "pk-table__num") + th("Hinweis"),
      rows.map((r) => { const [rl, rt] = STATUS[r.status] || STATUS.ok; return `<tr><td>${pill(rl, rt)}</td><td data-label="Gast" class="pk-break--any">${r.kind ? `<span class="pk-tag">${esc(r.kind)}</span> ` : ""}<b>${esc(r.id)}</b> ${esc(r.name || "")}</td>
        <td data-label="Dauer" class="pk-table__num">${esc(r.duration || (r.time ? fmtTime(r.time) : "")) || NONE}</td><td data-label="Daten" class="pk-table__num">${esc(r.size || "") || NONE}</td>
        <td data-label="Hinweis" class="pk-break--any${r.status === "ok" ? " pk-muted" : ""}">${esc(r.info || "") || NONE}</td></tr>`; }).join(""))}` : "",
    (d.log || []).length ? `<h3 class="pk-panel__title">Auszug aus dem Protokoll</h3><pre class="pb-log" tabindex="0">${d.log.map(esc).join("\n")}</pre>` : "",
    more ? "" : `<p class="pk-muted">Keine weiteren Einzelheiten.</p>`,
  ].join("");
  const dlg = openDialog(dialogHTML({
    title: ev.title, body,
    foot: `${d.link ? `<a class="pk-btn pk-btn--plain pb-foot-left" href="${esc(d.link)}" data-go>${icon("arrow-right")} Ansehen</a>` : ""}<button class="pk-btn" type="button" data-pk-close>Schließen</button>`,
  }), rows.length || (d.log || []).length || (d.facts || []).length ? "pk-dialog--wide" : "");
  qs(".pk-dialog__foot [data-pk-close]", dlg).focus();
}

// ---------- software of a Backup Server (Backup-Server, servers.js) ----------
// softwareCell shows the PBS version, a pending restart or reboot and the updates.
function softwareCell(h, id) {
  const check = (label, t = "") => `<button class="pk-link pk-small" type="button" data-swcheck="${esc(id)}"${t ? ` data-pk-tip="${esc(t)}"` : ""}>${label}</button>`;
  if (!h) return `<span class="pk-muted">noch nicht geprüft</span> ${check("prüfen")}`;
  if (h.error) return `<span class="pb-bad pk-break--any">${esc(h.error)}</span> ${check("erneut prüfen")}`;
  const st = h.restart_needed ? pill("Dienste neu laden", "yellow") : h.reboot_needed ? pill("Neustart nötig", "yellow") : pill("Aktuell", "green");
  const upd = h.updates ? `${h.updates} ${h.updates === 1 ? "Update" : "Updates"} verfügbar${h.available ? ` (PBS ${esc(h.available.replace(/-\d+$/, ""))})` : ""}` : "keine Updates";
  const why = h.restart_needed ? `installiert ${esc(h.installed)}, läuft ${esc(h.running)}` : h.reboot_needed ? `Kernel ${esc(h.newest_kernel)} installiert, läuft ${esc(h.kernel)}` : "";
  return `${st}<small>PBS ${esc(h.running || "?")} · ${upd}</small>${why ? `<small class="pb-warn">${why}</small>` : ""}
    <span class="pk-actions pb-swacts">${h.restart_needed ? `<button class="pk-btn pk-btn--small" type="button" data-reload="${esc(id)}">${icon("refresh")} Dienste neu laden</button>` : ""}${check("prüfen", `Geprüft ${fmtAgo(h.checked)}`)}${h.updates || h.reboot_needed ? `<a class="pk-link pk-small" href="/einstellungen/aktualisierung" data-go>${h.updates ? "einspielen" : "neu starten"}</a>` : ""}</span>`;
}
