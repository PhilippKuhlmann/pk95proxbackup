// PK95 ProxBackup web UI: the overview page.
"use strict";

// ---------- Übersicht ----------
// jobRows shows every backup job, copy job and rotation set with its last runs: the name
// leads to where it is set up, the squares tell how each run went.
function jobRows(cards) {
  if (!cards.length) return "";
  const kindIc = { pve: "calendar", sync: "sync", usb: "disk" };
  const word = { ok: "erfolgreich", warning: "teilweise", error: "fehlgeschlagen" };
  const runText = (x) => {
    const parts = [fmtTime(x.start, true), word[x.status] || x.status];
    if (x.label) parts.push(x.label);
    const ok = x.ok || 0, failed = x.failed || 0;
    if (ok + failed) parts.push(failed ? `${ok} von ${ok + failed} gesichert` : `${ok} gesichert`);
    if (x.end > x.start) parts.push(fmtDur(x.start, x.end));
    if (x.bytes) parts.push(fmtBytes(x.bytes));
    return parts.join(" · ");
  };
  const strip = (runs) => {
    const last = runs.slice(-14);
    return Array(14 - last.length).fill('<span class="run-sq"></span>').join("") +
      last.map((x) => `<span class="run-sq ${esc(x.status)}" title="${esc(runText(x))}"></span>`).join("");
  };
  return `<div class="panel flush job-panel"><div class="panel-head"><div class="panel-title">Sicherungen</div><span class="muted small">letzte Läufe</span></div>
    <div class="rows">${cards.map((c) => `<div class="row job-row${c.status === "off" ? " off" : ""}">
      <span class="job-ic" title="${esc(c.sub)}">${icon(kindIc[c.kind] || "archive")}</span>
      <a class="grow job-name" href="${esc(c.link)}" data-go title="${esc(c.sub)}">${esc(c.title)}</a>
      ${c.status === "running" ? pill("läuft", "blue", true, true) : c.status === "off" ? pill("aus") : ""}
      <span class="run-strip" aria-label="Letzte Läufe von ${esc(c.title)}">${strip(c.runs)}</span></div>`).join("")}</div></div>`;
}

// nextWhen: "22:00" with "heute", "morgen" or "Mo., 07.12." beneath, and "in 3 Std." for the title.
function nextWhen(ts) {
  const d = new Date(ts * 1000), now = new Date();
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  const day = d.toDateString() === now.toDateString() ? "heute" : d.toDateString() === tom.toDateString() ? "morgen" : dayShortOf(d);
  const s = Math.max(0, ts - Date.now() / 1000);
  const rel = s < 60 ? "gleich" : s < 3600 ? `in ${Math.round(s / 60)} Min.` : s < 86400 ? `in ${Math.round(s / 3600)} Std.` : `in ${Math.round(s / 86400)} ${Math.round(s / 86400) === 1 ? "Tag" : "Tagen"}`;
  return { hm: hmOf(d), day, rel };
}

// nextPanel lists the next scheduled backups, copies and tests ("Als Nächstes").
const NEXT_KIND = { backup: ["Sicherung", "save"], copy: ["Kopie", "copy"], usb: ["USB-Kopie", "copy"], restoretest: ["Restore-Test", "verify"], host: ["Host-Sicherung", "save"], update: ["Updates", "update"] };
function nextPanel(list) {
  const head = `<div class="panel-head"><div class="panel-title">Als Nächstes</div><a class="btn gray sm" href="/zeitplan" data-go>${icon("calendar")} Zeitplan</a></div>`;
  if (!list.length) return `<div class="panel flush">${head}<div class="flush-pad small muted">In den nächsten Tagen ist nichts geplant.</div></div>`;
  return `<div class="panel flush">${head}<div class="next-list">${list.map((n) => {
    const [kind, tone] = NEXT_KIND[n.group] || ["", "save"];
    const w = nextWhen(n.start);
    return `<a class="next-row" href="${esc(n.link || "/zeitplan")}" data-go title="${esc(n.sub)}">
      <span class="next-when"><b>${w.hm}</b><span>${esc(w.day)}</span></span>
      <span class="tl-dot ${tone}" aria-hidden="true"></span>
      <span class="next-what"><span class="next-title">${esc(n.title)}</span><span class="next-sub">${esc(kind)} · ${esc(w.rel)}${n.duration ? ` · ca. ${esc(fmtSecs(n.duration))}` : ""}</span></span></a>`;
  }).join("")}</div></div>`;
}

PAGES["/"] = async (el, token) => {
  // The overview is rebuilt once a minute; the USB disks are read directly every few seconds
  // (as on the Wechselplatten page), so plugging one in or out shows at once.
  let last = null, live = null, shown = "";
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
    const ov = r.overview;
    state.ov = r;
    const servers = ov.servers || [], clusters = ov.clusters || [], shares = ov.shares || [], rots = ov.rotations || [], tasks = ov.tasks || [];
    const stores = servers.flatMap((s) => (s.datastores || []).map((d) => ({ ...d, server: s.name, serverId: s.id })));
    const guests = clusters.reduce((a, c) => a + (c.guests || 0), 0);
    const notBacked = clusters.reduce((a, c) => a + (c.not_backed_up || 0), 0);
    const skipped = clusters.reduce((a, c) => a + (c.no_backup || 0), 0); // not backed up on purpose
    const day = Date.now() / 1000 - 86400;
    const failed = tasks.filter((t) => t.endtime && t.endtime > day && t.status && t.status !== "OK" && !t.status.startsWith("WARNINGS") && !t.harmless);
    const backups24 = tasks.filter((t) => t.type === "vzdump" && t.endtime > day);
    const disksIn = rots.flatMap((x) => x.disks).filter((d) => d.present).length;

    let callouts = "";
    if (!mt?.active && mt?.next && mt.next.start - Date.now() / 1000 < 7 * 86400) {
      callouts += callout("", `Wartung geplant: ${fmtWindow([mt.next.start, mt.next.end])}`, `${esc(mt.next.reason)} – die Appliance schaltet den Wartungsmodus zu Beginn selbst ein und zum Ende wieder aus.`,
        can("admin") ? `<button class="btn gray sm" type="button" data-plans-open>${icon("calendar")} Ansehen</button>` : "");
    }
    if (mt?.active) {
      callouts += callout("yellow", `Wartungsmodus bis ${untilText(mt.until)}`, `${mt.reason ? esc(mt.reason) + " – " : ""}${mt.pause_jobs ? `${(mt.paused || []).length} Jobs ausgesetzt, die Appliance startet nichts von sich aus` : "Jobs laufen weiter"}${mt.mute ? `; Benachrichtigungen aus${mt.muted ? ` (${mt.muted} zurückgehalten)` : ""}` : ""}. Am Ende kommt eine Zusammenfassung.`,
        `<button class="btn sm" type="button" data-maint-open>${icon("wrench")} Ansehen</button>`);
    }
    if (!servers.length || !clusters.length) {
      if (state.hasLocal === undefined) await loadConn().catch(() => {});
      callouts += `<div class="panel"><div class="panel-head"><div class="panel-title">Erste Schritte</div></div><ol class="steps">
        <li><span><b>Proxmox VE verbinden</b> – API-Token anlegen und unter <a href="/proxmox-ve" data-go>Proxmox VE</a> eintragen. ${clusters.length ? pill("erledigt", "green") : ""}</span></li>
        <li><span><b>Backup-Server</b> – ${state.hasLocal ? "der PBS dieser Appliance wird automatisch eingetragen; einen vorhandenen PBS fügst du" : "diese Appliance hat keinen eigenen PBS: vorhandene Backup-Server trägst du"} unter <a href="/backup-server" data-go>Backup-Server</a> ${state.hasLocal ? "hinzu" : "ein"}. ${servers.length ? pill("erledigt", "green") : ""}</span></li>
        <li><span><b>Datastore anlegen</b> – ${state.hasLocal ? "auf einer zweiten virtuellen Platte, einer NFS/SMB-Freigabe oder einer USB-Platte" : "auf dem Backup-Server, falls er noch keinen hat (NFS/SMB, freie Platte oder USB)"}.</span></li>
        <li><span><b>In Proxmox VE eintragen</b> und einen <a href="/jobs" data-go>Sicherungsjob</a> anlegen.</span></li>
        <li><span><b>Wechselplatten</b> einrichten, damit eine Kopie außer Haus liegt.</span></li></ol></div>`;
    }
    // Only good news that asks for an action stays a callout; problems go into the status line.
    for (const x of rots) {
      const ready = x.disks.filter((d) => d.state === "ready");
      if (ready.length) callouts += callout("green", `${x.name}: Platte kann gewechselt werden`, esc(x.hint), `<a class="btn gray sm" href="/wechselplatten" data-go>Ansehen</a>`);
    }
    if (r.update && r.update.available) callouts += callout("", `Version ${r.update.latest} ist verfügbar`, `Installiert ist ${esc(r.update.current)}. Das Update dauert etwa eine Minute; laufende Sicherungen in Proxmox laufen weiter.`, `<a class="btn sm" href="/einstellungen/aktualisierung" data-go>Ansehen</a>`);
    const rt = r.restore_test;
    // The hints come from the server (internal/api/overview.go), so /api/status reports the same.
    const issues = r.issues || [];
    const errors = issues.filter((i) => i.tone === "error").length;
    const tone = errors ? "error" : issues.length ? "warning" : "ok";
    const headline = tone === "ok" ? "Alles in Ordnung" : errors ? `${errors} ${errors === 1 ? "Problem" : "Probleme"}${issues.length > errors ? ` und ${issues.length - errors} ${issues.length - errors === 1 ? "Hinweis" : "Hinweise"}` : ""}` : `${issues.length} ${issues.length === 1 ? "Hinweis" : "Hinweise"}`;
    const okTasks = tasks.filter((t) => (t.type === "vzdump" || t.type === "backup") && t.endtime && t.status === "OK");
    const lastBackup = okTasks.reduce((a, t) => Math.max(a, t.endtime), 0);
    const lastCopy = rots.reduce((a, x) => Math.max(a, x.last_copy || 0), 0);
    const fact = (label, value, sub) => `<div class="hero-fact"><dt>${esc(label)}</dt><dd>${value}</dd>${sub ? `<div class="hero-fact-sub">${sub}</div>` : ""}</div>`;
    const hero = `<section class="hero ${tone}" aria-live="polite">
        <div class="hero-main">
          <span class="hero-ic">${icon(tone === "ok" ? "check" : tone === "error" ? "x" : "warn")}</span>
          <div class="hero-text"><h2>${esc(headline)}</h2>
            ${tone === "ok" ? `<p>Server erreichbar, Sicherungen ohne Fehler, Kopien aktuell. Sie müssen nichts tun.</p>` :
              `<ul class="hero-list">${issues.map((i) => `<li><a href="${i.href}" data-go><span class="sdot ${i.tone}"></span><span>${esc(i.text)}</span>${icon("arrow-right")}</a></li>`).join("")}</ul>`}</div>
        </div>
        <dl class="hero-facts">
          ${fact("Letzte Sicherung", lastBackup ? esc(fmtAgo(lastBackup)) : "—", lastBackup ? esc(fmtTime(lastBackup, true)) : "")}
          ${fact("Letzte USB-Kopie", rots.length ? esc(fmtAgo(lastCopy)) : "—", rots.length ? (lastCopy ? esc(fmtTime(lastCopy, true)) : "noch keine") : "kein Satz eingerichtet")}
          ${fact("Letzter Restore-Test", rt ? esc(fmtAgo(rt.end)) : "—", rt ? `${rt.ok} von ${rt.total} in Ordnung` : `<a href="/restoretests" data-go>einrichten</a>`)}
        </dl>
      </section>`;
    // Every tile has three lines (value, label, note), so the values line up; its colour is its state.
    const tile = (cls, href, ic, value, label, sub) => `<a class="tile ${cls}" href="${href}" data-go><span class="ti">${icon(ic)}</span><span class="tx"><span class="tv">${value}</span><span class="tl">${esc(label)}</span><span class="ts">${sub ? esc(sub) : "&nbsp;"}</span></span></a>`;
    // Datastores: the fullest fixed one (USB disks that are not plugged in do not count), and the forecast.
    const fill = stores.filter((d) => d.total && d["mount-status"] !== "notmounted").reduce((a, d) => Math.max(a, d.used / d.total), 0);
    const spaceWorst = (r.space || []).reduce((a, x) => x.state === "critical" ? "red" : a === "red" ? a : "amber", "");
    const storeTone = fill >= 0.9 || spaceWorst === "red" ? "red" : fill >= 0.8 || spaceWorst ? "amber" : stores.length ? "green" : "amber";
    // USB: each set should have one of its disks plugged in.
    const rotTone = !rots.length ? "" : rots.some((x) => x.disks.some((d) => d.state === "error" || d.damaged)) ? "red"
      : rots.some((x) => !x.disks.some((d) => d.present) || x.disks.some((d) => d.partial)) ? "amber" : "green";
    const diskState = { ready: ["kann abgezogen werden", "green"], running: ["kopiert …", "blue"], error: ["Fehler", "error"], idle: ["angesteckt", "green"] };
    // rotLine: only the disk that is plugged in (a set may have many), or that none is.
    const rotLine = (x) => {
      const inNow = x.disks.filter((d) => d.present);
      if (!x.disks.length) return `<div class="small muted">${esc(x.hint)}</div>`;
      if (!inNow.length) return `<div class="rot-now"><span class="sdot warning"></span><span>Keine Platte angesteckt <span class="muted">– nächste Platte anstecken</span></span></div>`;
      return inNow.map((d) => { const [l, t] = diskState[d.state] || diskState.idle; return `<div class="rot-now"><span class="sdot ${t}${d.state === "running" ? " pulse" : ""}"></span><span><b>${esc(d.label)}</b> <span class="muted">${esc(l)}</span></span></div>`; }).join("");
    };

    el.innerHTML = `<div class="dash">` + pageHead("Übersicht", `Stand ${fmtTime(ov.built)} · aktualisiert sich von selbst`, `<button class="btn gray" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) +
      callouts + hero +
      `<div class="tiles six">
        ${tile(!servers.length ? "amber" : servers.some((s) => !s.online) ? "red" : "green", "/backup-server", "server", `${servers.filter((s) => s.online).length}<small>/${servers.length}</small>`, "Backup-Server online", servers.some((s) => !s.online) ? "nicht alle erreichbar" : "alle erreichbar")}
        ${tile(storeTone, "/datastores", "database", stores.length, "Datastores", fill ? `höchstens ${Math.round(fill * 100)} % belegt` : "")}
        ${tile(notBacked ? "amber" : "green", notBacked ? "/sicherungen?ohnejob=1" : "/sicherungen", "archive", `${guests - notBacked - skipped}<small>/${guests - skipped}</small>`, "VMs & CTs im Job", notBacked ? `${notBacked} ohne Job` : skipped ? `${skipped} ausgenommen` : "alle erfasst")}
        ${tile(backups24.length ? "green" : "amber", "/aufgaben?art=sicherungen&tage=1", "check", backups24.length, "Sicherungsläufe", "letzte 24 Std.")}
        ${tile(failed.length ? "red" : "green", failed.length ? "/aufgaben?stand=fehler&tage=1" : "/aufgaben", "warn", failed.length, "Fehler", "letzte 24 Std.")}
        ${tile(rotTone, "/wechselplatten", "disk", disksIn, "USB-Platten", rots.length ? "angesteckt" : "kein Satz eingerichtet")}
      </div>
      <div class="dash-cols">
        <div class="dash-col">
          ${jobRows(jr.jobs || [])}
        </div>
        <div class="dash-col">
          <div class="panel flush"><div class="panel-head"><div class="panel-title">Wechselplatten</div><a class="btn gray sm" href="/wechselplatten" data-go>Verwalten</a></div>
            ${rots.length ? rots.map((x) => `<div class="rot-sum"><div class="rot-sum-head"><div><b>${esc(x.name)}</b> <span class="muted small">${x.rhythm === "weekly" ? "wöchentlich" : "täglich"}</span></div><div class="small muted">Letzte Kopie <b class="ink-2">${esc(fmtAgo(x.last_copy))}</b></div></div>
              ${rotLine(x)}</div>`).join("") :
              `<div class="flush-pad">${empty("Kein Wechselplatten-Satz", "Zwei oder mehr USB-Platten, die täglich oder wöchentlich getauscht werden: eine liegt immer außer Haus.", `<a class="btn sm" href="/wechselplatten" data-go>Einrichten</a>`, "disk")}</div>`}
          </div>
          ${nx ? nextPanel(nx.next || []) : ""}
        </div>
      </div></div>`;
    qsa("[data-maint-open]", el).forEach((b) => b.onclick = maintDialog);
    qsa("[data-plans-open]", el).forEach((b) => b.onclick = maintPlansDialog);
    qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => draw(true));
  };
  el.innerHTML = pageHead("Übersicht", "Lade …");
  await draw(false);
  every(30000, token, () => draw(false));
  every(4000, token, async () => {
    if (document.hidden || !(last?.[0].overview.rotations || []).length) return;
    live = (await GET("/api/rotations")).rotations || [];
    if (token === pageToken && rotSig(live) !== shown) await draw(false, "ov");
  });
};

const SEV = { info: ["Info", "blue"], warning: ["Warnung", "amber"], critical: ["Kritisch", "rose"] };

const STATUS = { ok: ["Erfolgreich", "green"], warning: ["Warnung", "amber"], error: ["Fehler", "rose"] };

const eventPill = (ev) => pill(...((ev.details && STATUS[ev.details.status]) || SEV[ev.severity] || SEV.info));

// eventTable lists events, one line each; the click on a row shows everything.
function eventTable(list) {
  return `<div class="table-wrap"><table class="lines ev-list"><thead><tr><th>Zeit</th><th>Stufe</th><th>Quelle</th><th>Ereignis</th><th>Einzelheiten</th></tr></thead><tbody>
    ${list.map((ev) => {
      const rows = ev.details?.rows || [], n = (k) => rows.filter((r) => (STATUS[r.status] ? r.status : "ok") === k).length;
      const counts = rows.length > 1 ? [["error", "fehlgeschlagen"], ["warning", "mit Warnung"], ["ok", "erfolgreich"]].filter(([k]) => n(k)).map(([k, l]) => `${n(k)} ${l}`).join(", ") : "";
      const text = [counts, ev.body].filter(Boolean).join(" · ");
      return `<tr data-ev="${ev.id}"><td class="l-time"><button class="link-btn" type="button" title="Einzelheiten zeigen">${fmtTime(ev.ts, true)}</button></td><td class="l-state">${eventPill(ev)}</td>
        <td class="ev-src" title="${esc(ev.source)}">${esc(ev.source)}</td><td class="l-main" title="${esc(ev.title)}">${esc(ev.title)}</td>
        <td class="ev-text" title="${esc(text)}">${esc(text) || '<span class="muted">—</span>'}</td></tr>`;
    }).join("")}</tbody></table></div>`;
}

// eventDialog shows one event with its details (guests, facts, log).
function eventDialog(ev) {
  const d = ev.details || {}, rows = d.rows || [];
  const body = [
    ev.body ? `<div class="ev-full">${esc(ev.body)}</div>` : "",
    (d.facts || []).length ? `<table class="kv">${d.facts.map((f) => `<tr><td>${esc(f.label)}</td><td>${esc(f.value)}</td></tr>`).join("")}</table>` : "",
    rows.length ? `<div class="ev-sub">${esc(d.rows_title || "Einträge")}</div><div class="table-wrap"><table class="resp ev-table"><thead><tr><th>Status</th><th>Gast</th><th>Dauer</th><th>Daten</th><th>Hinweis</th></tr></thead><tbody>
        ${rows.map((r) => { const [rl, rt] = STATUS[r.status] || STATUS.ok; return `<tr><td data-l="Status">${pill(rl, rt)}</td><td data-l="Gast"><span class="tag mono">${esc(r.kind || "")}</span> <b>${esc(r.id)}</b> ${esc(r.name || "")}</td>
          <td data-l="Dauer" class="nowrap">${esc(r.duration || (r.time ? fmtTime(r.time) : ""))}</td><td data-l="Daten" class="nowrap">${esc(r.size || "")}</td><td data-l="Hinweis" class="${r.status === "ok" ? "muted" : "bad"} small">${esc(r.info || "")}</td></tr>`; }).join("")}
        </tbody></table></div>` : "",
    (d.log || []).length ? `<div class="ev-sub">Auszug aus dem Protokoll</div><pre class="log">${d.log.map(esc).join("\n")}</pre>` : "",
  ].join("");
  const dlg = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("clock")}</span><div class="grow"><div class="dlg-title">${esc(ev.title)}</div><p class="dlg-text">${esc(ev.source)} · ${fmtTime(ev.ts, true)}</p></div>${eventPill(ev)}</div>
    <div class="dlg-body ev-body">${body || '<span class="muted">Keine weiteren Einzelheiten.</span>'}</div>
    <div class="dlg-foot">${d.link ? `<a class="btn" href="${esc(d.link)}" data-go data-evlink>Ansehen</a>` : ""}<span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button></div>`, rows.length || (d.log || []).length ? "xwide" : "wide");
  const link = qs("[data-evlink]", dlg);
  if (link) link.addEventListener("click", () => dlg.close());
}

// softwareCell shows the PBS version, a pending restart or reboot and the updates.
function softwareCell(h, id) {
  if (!h) return `<span class="small muted">noch nicht geprüft</span> <button class="link-btn small" type="button" data-swcheck="${id}">prüfen</button>`;
  if (h.error) return `<span class="small bad">${esc(h.error)}</span> <button class="link-btn small" type="button" data-swcheck="${id}">erneut</button>`;
  const state = h.restart_needed ? pill("Dienste neu laden", "amber", true) : h.reboot_needed ? pill("Neustart nötig", "amber", true) : pill("Aktuell gestartet", "green");
  const upd = h.updates ? `${h.updates} ${h.updates === 1 ? "Update" : "Updates"} verfügbar${h.available ? ` (PBS ${esc(h.available.replace(/-\d+$/, ""))})` : ""}` : "keine Updates";
  const why = h.restart_needed ? `installiert ${esc(h.installed)}, läuft ${esc(h.running)}` : h.reboot_needed ? `Kernel ${esc(h.newest_kernel)} installiert, läuft ${esc(h.kernel)}` : "";
  return `${state}<div class="t-sub">PBS ${esc(h.running || "?")} · ${upd}</div>${why ? `<div class="t-sub warnc">${why}</div>` : ""}
    <div class="flex" style="margin-top:4px;gap:6px">${h.restart_needed ? `<button class="btn sm" type="button" data-reload="${id}">${icon("refresh")} Dienste neu laden</button>` : ""}<button class="link-btn small" type="button" data-swcheck="${id}" title="Geprüft ${esc(fmtAgo(h.checked))}">prüfen</button>${h.updates || h.reboot_needed ? `<a class="link-btn small" href="/einstellungen/aktualisierung" data-go>${h.updates ? "einspielen" : "neu starten"}</a>` : ""}</div>`;
}
