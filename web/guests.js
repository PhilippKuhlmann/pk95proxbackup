// PK95 ProxBackup web UI: VMs & containers, restore, restore tests and disaster recovery.
"use strict";

// ---------- blocks of these pages ----------
// gsTip: tooltip (what a button does) and name (what it does to which object) of an icon button.
const gsTip = (what, label = what) => `data-pk-tip="${esc(what)}" aria-label="${esc(label)}"`;
// gsWait: "loading" inside a panel or a dialog.
const gsWait = (text = "Wird geladen") => `<div class="pk-pad pk-actions pk-muted" role="status"><span class="pk-spinner"></span> ${esc(text)}</div>`;
// gsHead: head of a panel with a line below the title (sub and actions are HTML).
const gsHead = (title, sub = "", actions = "") => `<div class="pk-panel__head"><div class="pb-gs-head"><h2 class="pk-panel__title">${esc(title)}</h2>${sub ? `<p class="pk-muted pk-small">${sub}</p>` : ""}</div>${actions}</div>`;
// gsT and gsB: time with date and a size, never broken at the line end ("23.12.2026 21:00", "60 GiB").
const gsT = (t) => fmtTime(t, true).replace(" ", "\u00a0");
const gsB = (n) => fmtBytes(n).replace(" ", "\u00a0");
// gsKind: the kind of a backup or guest as a grey tag (VM, CT, Host).
const gsKind = (t) => `<span class="pk-tag">${guestKind(t)}</span>`;
const gsActs = '<th><span class="pk-sr">Aktionen</span></th>';
// gsNote: a note in a flush panel or a list.
const gsNote = (t, title, text, actions = "") => `<div class="pk-pad">${callout(t, title, text, actions)}</div>`;

// ---------- VMs & Container ----------
// chainCell shows one link of the backup chain: state as a dot and a word or an age, then where.
const CHAIN_TONE = { ok: "green", warn: "yellow", bad: "red" };
const CHAIN_WORD = { ok: "in Ordnung", warn: "bald fällig", bad: "fehlt oder zu alt" };
// speedCell shows how fast the backups of a guest read (MB/s) with a small line of the last
// ones; yellow when the last two were much slower than usual.
// MISSING BLOCK (sparkline): .pb-spark in proxbackup.css.
const mbs = (mib) => Math.round(mib * 1.048576);
function speedCell(sp) {
  if (!sp || !sp.points.length) return noneCell("Noch keine Sicherung, die genug Daten gelesen hat (ab 1 GiB)");
  const w = 64, h = 18, pts = sp.points, top = Math.max(...pts.map((p) => p[1])) || 1;
  const xy = pts.map((p, i) => [pts.length === 1 ? w - 2 : 2 + (i * (w - 4)) / (pts.length - 1), h - 2 - (p[1] / top) * (h - 4)]);
  const tip = pts.slice().reverse().map((p) => `${fmtTime(p[0])}: ${mbs(p[1])} MB/s`).join("\n");
  const last = xy[xy.length - 1];
  return `<span class="pb-speed${sp.slow ? " pb-warn" : ""}" data-pk-tip="${esc(tip)}"><svg class="pb-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <polyline points="${xy.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.5" fill="currentColor"/></svg>
    <span><b>${mbs(sp.last)}</b> MB/s</span></span>
    ${sp.slow ? `<small class="pb-warn">langsamer als sonst (${mbs(sp.usual)} MB/s)</small>` : sp.usual ? `<small>üblich ${mbs(sp.usual)} MB/s</small>` : ""}`;
}
const speedText = (sp) => (sp && sp.points.length ? `${mbs(sp.last)} MB/s${sp.slow ? ` – langsamer als sonst (${mbs(sp.usual)} MB/s)` : ""}` : "");

// Recovery time (see core/rto.go): "25 Min.", "2 Std. 15 Min." like the appliance writes it.
function minText(m) {
  if (m >= 1440 && m % 1440 === 0) return m === 1440 ? "1 Tag" : m / 1440 + " Tage";
  if (m < 60) return m + " Min.";
  return m % 60 ? `${Math.floor(m / 60)} Std. ${m % 60} Min.` : m / 60 + " Std.";
}
const rtoText = (s) => s < 60 ? "unter 1 Min." : s < 3600 ? Math.round(s / 60) + " Min." : minText(Math.round(s / 300) * 5);
const rtoTotal = (r) => r.secs + (r.boot || 0);
const RTO_TARGETS = [15, 30, 60, 120, 240, 480, 1440, 2880];
const RTO_BASIS = { measured: "gemessen", derived: "geschätzt", assumed: "angenommen" };
function rtoBasisText(r) {
  if (r.basis === "measured") return `Gemessen beim Restore-Test am ${gsT(r.tested).slice(0, 10)}${r.scaled ? ", hochgerechnet auf die inzwischen größeren Platten" : ""}`;
  const data = `${gsB(r.data)} Daten${r.rough ? " (Größe der Platten – noch kein Sicherungsprotokoll)" : ""}`;
  return r.basis === "derived" ? `Geschätzt: ${data} mit ${r.rate} MB/s, so schnell waren die Restore-Tests` : `Angenommen: ${data} mit 100 MB/s – noch kein Restore-Test, der misst`;
}
const rtoShort = (r) => { const t = rtoText(rtoTotal(r)); return (t.startsWith("unter") ? "" : "ca. ") + t; };
function rtoCell(g) {
  const r = g.rto;
  if (!r) return noneCell("Noch keine Schätzung");
  const tip = [rtoBasisText(r), r.boot ? `Wiederherstellen ${rtoText(r.secs)}, Start bis er antwortete ${rtoText(r.boot)}` : r.basis !== "measured" ? "Ohne den Start des Gastes" : "",
    r.target ? `Ziel-Zeit ${minText(r.target)}${r.own_target ? " (eigene für diesen Gast)" : ""}` : "Keine Ziel-Zeit"].filter(Boolean).join("\n");
  const sub = r.over ? `über Ziel <span class="pk-nowrap">${minText(r.target)}</span>` : RTO_BASIS[r.basis] + (r.target ? ` · Ziel <span class="pk-nowrap">${minText(r.target)}</span>` : "");
  const inner = `<span class="pk-nowrap${r.over ? " pk-state pk-state--yellow pb-warn" : ""}">${rtoShort(r)}</span><small${r.over ? ' class="pb-warn"' : ""}>${sub}</small>`;
  return can("admin") ? `<button class="pk-link pb-cellbtn" type="button" data-rto="${esc(g.cluster)}|${g.vmid}" data-pk-tip="${esc(tip + "\n\nKlicken: Ziel-Zeit für diesen Gast")}" aria-label="${esc(`Ziel-Zeit für ${g.vmid} ${g.name || ""}, Wiederherstellen ${rtoShort(r)}${r.over ? ", über dem Ziel" : ""}`)}">${inner}</button>`
    : `<span class="pb-cellbtn" data-pk-tip="${esc(tip)}">${inner}</span>`;
}

// noneCell: nothing to show here; why is in the tooltip (and for screen readers).
const noneCell = (why) => `<span class="pk-muted" data-pk-tip="${esc(why)}"><span aria-hidden="true">–</span><span class="pk-sr">${esc(why)}</span></span>`;

function chainCell(l, label) {
  if (!l || l.state === "none") return noneCell(l && l.note && l.note !== "—" ? l.note : "nicht vorgesehen");
  const when = l.last ? fmtAgo(l.last) : "";
  const tip = `${label}: ${CHAIN_WORD[l.state] || ""}${l.last ? " – " + gsT(l.last) : ""}`;
  // a state that is not good always says so in a word as well
  const word = when && !l.note && l.state !== "ok" ? CHAIN_WORD[l.state] : "";
  const main = `<span class="pk-state${CHAIN_TONE[l.state] ? " pk-state--" + CHAIN_TONE[l.state] : ""}${when ? " pk-nowrap" : ""}${l.state === "bad" ? " pb-bad" : l.state === "warn" ? " pb-warn" : ""}" data-pk-tip="${esc(tip)}">${esc(when || l.note || "")}</span>`;
  const full = [l.where, when && l.note ? l.note : "", word].filter(Boolean).join(" · ");
  return `${main}${full ? `<small class="pk-break--any" data-pk-tip="${esc(full)}">${esc(full.replace(/Diese Appliance \([^)]*\)/, "Appliance"))}</small>` : ""}`;
}
// chainAlt: one link of the chain as a small line, where its own column gave way.
function chainAlt(l, label) {
  if (!l || l.state === "none") return "";
  const text = `${label}: ${l.last ? fmtAgo(l.last) : l.note || ""}${l.last && l.state !== "ok" ? " – " + (l.note || CHAIN_WORD[l.state]) : ""}`;
  return `<span class="pk-state${CHAIN_TONE[l.state] ? " pk-state--" + CHAIN_TONE[l.state] : ""}">${esc(text)}</span>`;
}

// ackedText says who marked an unusual backup as checked, or that a check of an earlier one closed it.
const ackedText = (a) => a.ack_auto ? `nicht mehr auffällig, seit ein früherer Stand${a.ack_by ? " von " + esc(a.ack_by) : ""} als geprüft markiert wurde`
  : `geprüft ${fmtAgo(a.ack_at)}${a.ack_by ? " von " + esc(a.ack_by) : ""}`;

// ackAnomaly marks an unusual backup as checked. The protected backup is released with the last open
// report that needs it; list holds all reports.
async function ackAnomaly(btn, list, id, done) {
  const a = list.find((x) => x.id === id);
  const others = list.some((x) => x.id !== id && !x.ack_at && x.kept === a.kept && x.server_id === a.server_id && x.store === a.store && (x.ns || "") === (a.ns || "") && x.type === a.type && x.guest_id === a.guest_id);
  const later = list.filter((x) => x.id !== id && !x.ack_at && x.time > a.time && x.server_id === a.server_id && x.store === a.store && (x.ns || "") === (a.ns || "") && x.type === a.type && x.guest_id === a.guest_id).length;
  const ok = await confirmDialog({ title: "Als geprüft markieren?", tone: "blue", button: "Geprüft",
    text: `${guestKind(a.type)} ${esc(a.guest_id)} ${esc(a.name || "")}: ${esc(a.text)}.
      Ab dieser Sicherung gilt ${a.kind === "shrink" ? "die neue Größe" : "die neue Menge"} als normal: Folgen weitere wie diese, sind sie nicht mehr auffällig${later ? ` – auch die ${later === 1 ? "spätere Meldung" : later + " späteren Meldungen"} dazu nicht` : ""}. Ein neuer Sprung fällt weiter auf.${!a.kept_own ? "" : others ? ` Die Sicherung vom ${gsT(a.kept)} bleibt geschützt, bis auch die anderen Meldungen dazu geprüft sind.` : ` Der Schutz der Sicherung vom ${gsT(a.kept)} wird aufgehoben – danach räumt der Backup-Server sie nach den normalen Regeln auf.`}` });
  if (!ok) return;
  run(btn, async () => {
    const r = await POST(`/api/anomalies/${enc(a.id)}/ack`);
    toast(r && r.closed ? `Als geprüft markiert – ${r.closed === 1 ? "eine spätere Meldung ist" : r.closed + " spätere Meldungen sind"} damit auch erledigt.` : "Als geprüft markiert.");
    await done();
  });
}

PAGES["/sicherungen"] = async (el, token) => {
  await loadConn();
  const q0 = new URLSearchParams(location.search);
  let filter = "", view = q0.get("luecken") === "1" ? "issues" : q0.get("ohnejob") === "1" ? "nojob" : "all";
  const showChecked = q0.get("auffaellig") === "1";
  let data = null, anomalies = [], rtoSet = { default: 0, guests: {} };
  // restoreHref opens the guest on the restore page (or the datastore when no Proxmox VE knows it).
  const restoreHref = (a) => {
    const g = data.guests.find((x) => String(x.vmid) === a.guest_id && (x.type === "lxc") === (a.type === "ct"));
    return g ? `/wiederherstellen?cluster=${enc(g.cluster)}&vmid=${g.vmid}` : `/wiederherstellen?src=${enc(a.server_id + "|" + a.store)}&vmid=${enc(a.guest_id)}`;
  };
  const anomalyPanel = () => {
    const now = Date.now() / 1000;
    const list = anomalies.filter((a) => !a.ack_at || (showChecked && now - a.ack_at < 30 * 86400));
    if (!list.length) return "";
    const kept = (a) => !a.kept ? NONE : a.ack_at && a.kept_own ? "Schutz aufgehoben" : `Stand vom <span class="pk-nowrap">${gsT(a.kept)}</span>`;
    return `<section class="pk-panel pk-panel--flush">${gsHead("Auffällige Sicherungen", `Ungewöhnlich viele neue Daten – etwa ein Verschlüsselungstrojaner oder ein Dienst, der viel schreibt – oder eine viel kleinere Sicherung als sonst. Die letzte unauffällige Sicherung bleibt geschützt, bis die Meldung als geprüft markiert ist. <a href="/loeschschutz#auffaellig" data-go>Was als auffällig gilt</a>`)}
      ${tableWrap(sortTh("Gast") + sortTh("Sicherung") + th("Befund") + th("Geschützt", "pk-col-1280") + gsActs, list.map((a) => `<tr${a.ack_at ? ' class="pk-table__off"' : ""}>
        <td class="pk-break--any">${gsKind(a.type)} <b>${esc(a.guest_id)} ${esc(a.name || "")}</b><small>${esc(a.server_name)} / ${esc(a.store)}${a.ns ? " / " + esc(a.ns) : ""}</small></td>
        <td data-label="Sicherung" data-value="${int(a.time)}"><span class="pk-nowrap">${gsT(a.time)}</span><small>${fmtAgo(a.time)}</small></td>
        <td data-label="Befund" class="pk-break--any">${pill(a.kind === "shrink" ? "Viel kleiner" : "Viele neue Daten", a.ack_at ? "" : "yellow")}<small>${esc(a.text)}</small><small class="pk-alt-1280">Geschützt: ${kept(a)}</small>${a.ack_at ? `<small class="pk-alt-1280">${ackedText(a)}</small>` : ""}</td>
        <td data-label="Geschützt" class="pk-col-1280 pk-break--any">${kept(a)}${a.ack_at ? `<small>${ackedText(a)}</small>` : ""}</td>
        <td class="pk-table__act"><a class="pk-iconbtn" href="${restoreHref(a)}" data-go ${gsTip("Stände ansehen", `Stände von ${a.guest_id} ${a.name || ""} ansehen`)}>${icon("restore")}</a>${!a.ack_at && can("operator") ? `<button class="pk-iconbtn" type="button" data-ack="${esc(a.id)}" ${gsTip("Als geprüft markieren", `Sicherung von ${a.guest_id} ${a.name || ""} als geprüft markieren`)}>${icon("check")}</button>` : ""}</td></tr>`).join(""), "", 'data-table="anomalies"')}
    </section>`;
  };
  // applyRto takes new target times without reading all guests again.
  const applyRto = (set) => {
    rtoSet = set;
    for (const g of data.guests) {
      if (!g.rto) continue;
      const own = set.guests[`${g.cluster}/${g.vmid}`];
      g.rto.own_target = own !== undefined;
      g.rto.target = own !== undefined ? Math.max(own, 0) : set.default;
      g.rto.over = g.rto.target > 0 && rtoTotal(g.rto) > g.rto.target * 60;
    }
    draw();
  };
  // targetOptions lists the usual targets plus one set otherwise (API), so the dialog shows it.
  const targetOptions = (cur) => [...new Set([...RTO_TARGETS, ...(cur > 0 ? [cur] : [])])].sort((a, b) => a - b).map((m) => [String(m), minText(m)]);
  const rtoDefaultDialog = () => formDialog({
    title: "Ziel-Zeit für die Wiederherstellung",
    text: "Wie lange darf es dauern, bis ein Server nach einem Ausfall wieder läuft? Die Appliance schätzt die Zeit je Gast aus den Restore-Tests und meldet, wenn sie darüber liegt. Einzelne Gäste bekommen mit einem Klick auf ihre „Restore-Dauer“ eine eigene.",
    fields: [{ name: "default", label: "Ziel-Zeit für alle Gäste", type: "select", value: String(rtoSet.default || 0), options: [["0", "Keine"], ...targetOptions(rtoSet.default)], wide: true }],
    submit: async (v) => { applyRto(await PUT("/api/rto", { default: Number(v.default) })); toast("Ziel-Zeit gespeichert."); },
  });
  const rtoGuestDialog = (g) => {
    const r = g.rto;
    formDialog({
      title: `Ziel-Zeit für ${g.vmid} ${g.name}`,
      text: `Geschätzt ${esc(rtoShort(r))}. ${esc(rtoBasisText(r))}.${r.over ? " Schneller geht es von einem lokalen Datastore statt von USB oder aus der Cloud, oder mit „Live-Restore“: Die VM startet, während die Daten noch kommen." : ""}`,
      fields: [{ name: "minutes", label: "Ziel-Zeit", type: "select", wide: true, value: r.own_target ? String(r.target || -1) : "",
        options: [["", `Wie alle Gäste (${rtoSet.default ? minText(rtoSet.default) : "keine"})`], ["-1", "Keine Ziel-Zeit"], ...targetOptions(r.own_target ? r.target : 0)] }],
      submit: async (v) => { applyRto(await PUT(`/api/rto/guests/${enc(g.cluster)}/${g.vmid}`, { minutes: v.minutes === "" ? null : Number(v.minutes) })); toast("Ziel-Zeit gespeichert."); },
    });
  };
  // A guest in no backup job can be marked as not backed up on purpose: it is then not reported.
  // Short where the guest still has old backups and the chain is shown next to it.
  const noBackupText = (g, short) => {
    const nb = g.no_backup, why = `${nb.note ? `„${esc(nb.note)}“ · ` : ""}${nb.by ? esc(nb.by) + ", " : ""}${fmtAgo(nb.at)}`;
    return `${short ? `<span data-pk-tip="${why}">Bewusst nicht mehr gesichert</span>` : `<b>Bewusst nicht gesichert</b> · ${why}`}${can("admin") ? ` · <button class="pk-link" type="button" data-nobackup-off="${esc(g.cluster)}|${esc(g.vmid)}" aria-label="${esc(`${g.vmid} ${g.name || ""} wieder melden`)}">aufheben</button>` : ""}`;
  };
  const noBackupDialog = (g) => formDialog({
    title: `${g.vmid} ${g.name} nicht sichern?`, button: "Nicht sichern",
    text: `Für Gäste, die keine Sicherung brauchen – etwa ein Testsystem. ${guestKind(g.type) === "CT" ? "Der Container" : "Die VM"} zählt dann nicht mehr als „in keinem Sicherungsjob“, und die Übersicht meldet ${guestKind(g.type) === "CT" ? "ihn" : "sie"} nicht. Kommt ${guestKind(g.type) === "CT" ? "er" : "sie"} in einen Sicherungsjob, wird gelöscht oder umbenannt, fällt die Markierung weg.`,
    fields: [{ name: "note", label: "Grund", placeholder: "z. B. Testsystem, wird bei Bedarf neu aufgesetzt", value: "", wide: true, hint: "Freiwillig. Steht in der Liste und im Notfallhandbuch." }],
    submit: async (v) => { await PUT(`/api/guests/nobackup/${enc(g.cluster)}/${g.vmid}`, { on: true, note: v.note }); toast(`${g.vmid} ${g.name} wird nicht mehr gemeldet.`); await load(); },
  });
  // The views count and filter at once: "issues" is every gap or overdue link, "nojob" as the
  // overview counts it, "skipped" the guests not backed up on purpose.
  const VIEWS = [["all", "Alle", () => true], ["ok", "Vollständig", (g) => !g.no_backup && g.chain.state === "ok"], ["issues", "Zu prüfen", (g) => !g.no_backup && g.chain.state !== "ok"],
    ["nojob", "Ohne Job", (g) => !g.in_job && !g.no_backup], ["skipped", "Bewusst ohne", (g) => !!g.no_backup]];
  // Columns of the chain; one that no guest uses is left out and named once above the table.
  const LINKS = [["copy", "Außer Haus", "Kopie außer Haus (zweiter Server oder Cloud)", "/kopierjobs"], ["usb", "USB-Platte", "USB-Platte im Wechsel", "/wechselplatten"], ["test", "Restore-Test", "Restore-Test", "/restoretests"]];
  const rank = (g) => g.no_backup ? 3 : { bad: 0, warn: 1 }[g.chain.state] ?? 2;
  const find = (v) => { const [c, id] = v.split("|"); return data.guests.find((g) => g.cluster === c && String(g.vmid) === id); };
  const paint = () => {
    const all = data.guests, backed = all.filter((g) => !g.no_backup);
    const count = (k) => all.filter(VIEWS.find((v) => v[0] === k)[2]).length;
    // a filter shows just its guests: the unusual backups stay out of the way then
    qs("[data-top]", el).innerHTML = (view === "all" ? anomalyPanel() : "") + (data.errors || []).map((e) => {
      const c = state.clusters.find((x) => e.startsWith(x.name + ": "));
      return c && e.includes("fehlen Rechte") ? permCallout(c, (e.match(/\(([^)]*)\)/) || ["", ""])[1].split(", ").filter(Boolean)) : callout("red", "Nicht alles erreichbar", esc(e));
    }).join("");
    qs("[data-views]", el).innerHTML = VIEWS.filter(([k]) => ["all", "ok", "issues"].includes(k) || k === view || count(k)).map(([k, l]) => {
      const n = count(k), t = k === "ok" ? "green" : k === "issues" && n ? (backed.some((g) => g.chain.state === "bad") ? "red" : "yellow") : "";
      return `<button type="button" data-view="${k}" aria-pressed="${k === view}">${t ? `<span class="pk-state pk-state--${t}">${l}</span>` : l} <b>${n}</b></button>`;
    }).join("");

    const cols = LINKS.filter(([k]) => backed.some((g) => g.chain[k].state !== "none")), unused = LINKS.filter((x) => !cols.includes(x));
    const withRto = backed.filter((g) => g.rto), over = withRto.filter((g) => g.rto.over).length, assumed = withRto.filter((g) => g.rto.basis === "assumed").length;
    const speed = backed.some((g) => g.speed && g.speed.points.length);
    qs("[data-info]", el).innerHTML = [
      withRto.length ? `Alles nacheinander wiederherstellen: <b>ca. ${rtoText(withRto.reduce((a, g) => a + rtoTotal(g.rto), 0))}</b>${over ? ` · <span class="pk-state pk-state--yellow pb-warn">${over} über der Ziel-Zeit</span>` : withRto.some((g) => g.rto.target) ? " · alle in der Ziel-Zeit" : ""}${assumed ? ` · ${assumed} ohne Messwert, angenommen 100 MB/s` : ""}` : "",
      backed.length && unused.length ? `Noch nicht eingerichtet: ${unused.map(([, , l, href]) => `<a href="${href}" data-go>${l}</a>`).join(", ")}` : "",
    ].filter(Boolean).map((x) => `<span>${x}</span>`).join("");

    const list = all.filter(VIEWS.find((v) => v[0] === view)[2]).filter((g) => !filter || `${g.vmid} ${g.name} ${g.node} ${g.cluster_name}`.toLowerCase().includes(filter))
      .sort((a, b) => rank(a) - rank(b) || a.vmid - b.vmid);
    const row = (g) => {
      const where = [...g.backups, ...g.seen].map((b) => `${b.server_name} / ${b.store}: ${b.count} ${b.count === 1 ? "Stand" : "Stände"}${b.seen ? " (Platte zuletzt gelesen " + fmtAgo(b.seen) + ")" : ""}`).join("\n");
      const key = `${g.cluster}|${g.vmid}`, on = g.status === "running", label = `${g.vmid} ${g.name || ""}`;
      const place = [g.node, state.clusters.length > 1 && g.cluster_name !== g.node ? g.cluster_name : ""].filter(Boolean).map(esc).join(" · ");
      const runWord = on ? "läuft" : g.status === "stopped" ? "aus" : esc(g.status);
      const alts = cols.map(([k, l]) => { const a = chainAlt(g.chain[k], l); return a ? `<small class="pk-alt-1280">${a}</small>` : ""; }).join("") +
        (withRto.length && g.rto ? `<small class="pk-alt-800">Restore-Dauer ${rtoShort(g.rto)}${g.rto.over ? `, <span class="pb-warn">über Ziel ${minText(g.rto.target)}</span>` : ""}</small>` : "") +
        (speed && speedText(g.speed) ? `<small class="pk-alt-1440${g.speed.slow ? " pb-warn" : ""}">Tempo ${speedText(g.speed)}</small>` : "");
      return `<tr><td class="pk-break--any pb-name"><b>${esc(g.name || String(g.vmid))}</b><small><span class="pk-state${on ? " pk-state--green" : ""}">${guestKind(g.type)} ${g.vmid} · ${place}${place ? " · " : ""}${runWord}</span></small></td>
        <td data-label="Sicherung" class="pk-break--any" data-value="${int(g.chain.backup.last)}"${where ? ` data-pk-tip="${esc(where)}"` : ""}>${g.no_backup && g.chain.backup.state === "none" ? noBackupText(g) : chainCell(g.chain.backup, "Sicherung")}${!g.no_backup && !g.in_job && can("admin") ? `<small><button class="pk-link" type="button" data-nobackup="${esc(key)}" aria-label="${esc(label)} nicht sichern">Nicht sichern …</button></small>` : ""}${g.no_backup && g.chain.backup.state !== "none" ? `<small>${noBackupText(g, true)}</small>` : ""}${alts}</td>
        ${cols.map(([k, l, tip]) => `<td data-label="${l}" class="pk-col-1280" data-value="${int(g.chain[k].last)}">${chainCell(g.chain[k], tip)}</td>`).join("")}
        ${withRto.length ? `<td data-label="Restore-Dauer" class="pk-col-800" data-value="${g.rto ? rtoTotal(g.rto) : -1}">${rtoCell(g)}</td>` : ""}${speed ? `<td data-label="Tempo" class="pk-table__num pk-col-1440" data-value="${g.speed && g.speed.points.length ? Math.round(g.speed.last) : -1}">${speedCell(g.speed)}</td>` : ""}
        <td class="pk-table__act">${can("operator") ? `<button class="pk-iconbtn" type="button" data-backup="${esc(key)}" ${gsTip("Jetzt sichern", `${label} jetzt sichern`)}>${icon("play")}</button>` : ""}<button class="pk-iconbtn" type="button" data-restore="${esc(key)}" ${g.backups.length ? gsTip("Wiederherstellen", `${label} wiederherstellen`) : `aria-disabled="true" ${gsTip("Noch keine Sicherung", `${label}: noch keine Sicherung`)}`}>${icon("restore")}</button></td></tr>`;
    };
    const tipTh = (l, tip, cls) => `<th class="${cls}"><button type="button" data-pk-tip="${esc(tip)}">${esc(l)}</button></th>`;
    qs("[data-rows]", el).innerHTML = list.length ? tableWrap(sortTh("Gast") + sortTh("Sicherung") + cols.map(([, l, tip]) => tipTh(l, tip, "pk-col-1280")).join("") +
        (withRto.length ? tipTh("Restore-Dauer", "So lange dauert es, den Gast zurückzuspielen", "pk-col-800") : "") + (speed ? tipTh("Tempo", "Lesetempo der letzten Sicherung", "pk-table__num pk-col-1440") : "") + gsActs,
      list.map(row).join(""), "", 'data-table="guests"')
      : `<div class="pk-pad">${!all.length ? empty("Keine VMs oder Container", "Hier stehen die VMs und Container aller verbundenen Proxmox VE mit ihren Sicherungen. Zuerst unter „Proxmox VE“ eine Verbindung eintragen.", can("admin") ? `<a class="pk-btn" href="/proxmox-ve" data-go>${icon("plus")} Proxmox VE verbinden</a>` : "", "desktop")
        : view === "issues" && !filter ? empty("Alles in Ordnung", "Kein Gast hat eine Lücke oder ist bald fällig.", "", "check") : empty("Nichts gefunden", filter ? "Kein Gast passt zur Suche." : "In dieser Ansicht ist kein Gast.", "", "search")}</div>`;
    qsa("[data-view]", el).forEach((b) => b.onclick = () => {
      view = b.dataset.view;
      setQuery("/sicherungen", { luecken: view === "issues" ? "1" : "", ohnejob: view === "nojob" ? "1" : "", auffaellig: showChecked ? "1" : "" });
      draw();
    });
    qsa("[data-backup]", el).forEach((b) => b.onclick = () => backupNow(find(b.dataset.backup)));
    qsa("[data-restore]", el).forEach((b) => b.onclick = () => { if (b.getAttribute("aria-disabled") === "true") return; const g = find(b.dataset.restore); go(`/wiederherstellen?cluster=${enc(g.cluster)}&vmid=${g.vmid}`); });
    qsa("[data-rto]", el).forEach((b) => b.onclick = () => rtoGuestDialog(find(b.dataset.rto)));
    qsa("[data-nobackup]", el).forEach((b) => b.onclick = () => noBackupDialog(find(b.dataset.nobackup)));
    qsa("[data-nobackup-off]", el).forEach((b) => b.onclick = () => {
      const g = find(b.dataset.nobackupOff);
      run(b, async () => { await PUT(`/api/guests/nobackup/${enc(g.cluster)}/${g.vmid}`, { on: false }); toast(`${g.vmid} ${g.name} wird wieder gemeldet.`); await load(); });
    });
    const def = qs("[data-rto-default]", el);
    if (def) { def.hidden = !withRto.length; qs("span", def).textContent = `Ziel-Zeit${rtoSet.default ? ": " + minText(rtoSet.default) : ""}`; def.onclick = rtoDefaultDialog; }
    qsa("[data-ack]", el).forEach((b) => b.onclick = () => ackAnomaly(b, anomalies, b.dataset.ack, load));
  };
  // draw keeps focus, cursor and the order of the tables (a live refresh or a click on a view).
  const draw = () => { if (token === pageToken && data) keepView(el, paint); };
  el.innerHTML = pageHead("VMs & Container", "Für jeden Gast: letzte Sicherung, Kopien, Restore-Test und wie lange das Zurückspielen dauert.",
    `${can("admin") ? `<button class="pk-btn pk-btn--plain" type="button" data-rto-default hidden>${icon("clock")} <span>Ziel-Zeit</span></button>` : ""}<button class="pk-btn pk-btn--plain" type="button" data-proof>${icon("shield")} Nachweis</button>`) +
    `<div class="pb-page" data-top></div><section class="pk-panel pk-panel--flush"><div class="pk-panel__head"><div class="pk-segments pb-views" role="group" aria-label="Ansicht" data-views></div><div class="pk-filters">${searchBox("data-q", "", "Suchen: Name, ID, Knoten …")}</div></div>
      <p class="pb-info pk-small pk-muted" data-info></p><div data-rows>${gsWait()}</div></section>`;
  qs("[data-proof]", el).onclick = () => proofDialog();
  qs("[data-q]", el).oninput = (e) => { filter = e.target.value.trim().toLowerCase(); draw(); };
  const load = async () => {
    const [g, an, rt] = await Promise.all([GET("/api/guests"), GET("/api/anomalies").catch(() => ({ anomalies: [] })), GET("/api/rto").catch(() => rtoSet)]);
    data = g;
    rtoSet = rt;
    anomalies = an.anomalies || [];
    draw();
  };
  await load();
  every(60000, token, load);
};

async function backupNow(g) {
  let storages = [];
  try { storages = (await GET(`/api/pve/${g.cluster}/nodes/${enc(g.node)}/storages?content=backup`)).storages; } catch (e) { return toastErr(e); }
  const pbsFirst = [...storages].sort((a, b) => (b.type === "pbs") - (a.type === "pbs"));
  formDialog({
    title: `${g.vmid} ${g.name} jetzt sichern`, button: "Sicherung starten",
    fields: [
      { name: "storage", label: "Ziel", type: "select", required: true, options: pbsFirst.length ? pbsFirst.map((s) => [s.storage, `${s.storage} (${s.type === "pbs" ? "Backup-Server" : s.type})`]) : [["", "Kein Backup-Speicher – unter Datastores mit Proxmox VE verbinden"]] },
      { name: "mode", label: "Modus", type: "select", value: "snapshot", options: [["snapshot", "Snapshot (läuft weiter)"], ["suspend", "Anhalten"], ["stop", "Herunterfahren"]] },
      { name: "notes", label: "Notiz", placeholder: "z. B. vor dem Update", wide: true },
    ],
    submit: async (v) => {
      const r = await POST("/api/guests/backup", { cluster: g.cluster, node: g.node, vmid: g.vmid, storage: v.storage, mode: v.mode, notes: v.notes });
      showTask(r.source, r.upid, `Sicherung ${g.vmid} ${g.name}`);
    },
  });
}

// ---------- Wiederherstellen ----------
const b64 = (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str)));
const unb64 = (str) => { try { return new TextDecoder().decode(Uint8Array.from(atob(str), (c) => c.charCodeAt(0))); } catch (e) { return str; } };

PAGES["/wiederherstellen"] = async (el, token) => {
  await loadConn();
  const q = new URLSearchParams(location.search);
  const srcKey = q.get("src");
  el.innerHTML = pageHead("Wiederherstellen") + loadingPanel();
  if (srcKey) {
    const [server, store] = srcKey.split("|");
    const srcs = await GET("/api/restore/sources");
    const src = (srcs.sources || []).find((x) => x.server === server && x.store === store);
    if (token !== pageToken) return;
    if (src && q.get("vmid") && src.mounted) {
      const list = (await GET(`/api/restore/source?pbs=${enc(server)}&store=${enc(store)}`)).guests;
      if (token !== pageToken) return;
      const sg = list.find((x) => String(x.vmid) === q.get("vmid") && (!q.get("type") || x.type === q.get("type")) && (x.ns || "") === (q.get("ns") || ""));
      if (sg) return restoreGuest(el, token, { ...sg, backups: [{ server, server_name: src.server_name, store, ns: sg.ns || "", count: sg.count, last: sg.last_backup }] }, src);
    }
    return restoreStart(el, token, srcs, src, src ? "" : store);
  }
  if (q.get("vmid")) {
    const g = (await GET("/api/guests")).guests.find((x) => x.backups.length && x.cluster === q.get("cluster") && String(x.vmid) === q.get("vmid"));
    if (token !== pageToken) return;
    if (g) return restoreGuest(el, token, g);
  }
  const srcs = await GET("/api/restore/sources");
  if (token === pageToken) restoreStart(el, token, srcs, null);
};

const SRC_ICON = { datastore: "database", share: "folder", usb: "disk" };
const SRC_KIND = { datastore: "Datastore", share: "NAS-Freigabe", usb: "USB-Platte" };
const srcHref = (x) => `/wiederherstellen?src=${enc(x.server + "|" + x.store)}`;
function srcState(x) {
  if (x.mounted) return pill("Bereit", "green");
  if (x.kind === "usb" && x.present) return pill("Angesteckt, nicht eingehängt", "yellow");
  if (x.kind === "usb") return pill("Nicht angesteckt");
  return pill("Nicht verfügbar", "red");
}

async function mountSource(btn, x, done) {
  const ok = await run(btn, async () => {
    const r = await POST(`/api/pbs/${x.server}/datastores/${enc(x.store)}/mount`);
    if (r.upid) {
      let stopped = false;
      for (let i = 0; i < 60 && !stopped; i++) {
        await new Promise((res) => setTimeout(res, 1000));
        const st = await GET(`/api/tasks/log?source=${enc("pbs:" + x.server)}&upid=${enc(r.upid)}`).catch(() => null);
        if (st && st.status && st.status.status === "stopped") {
          // "WARNINGS: n" is a finished mount with remarks, not a failure
          const es = st.status.exitstatus || "";
          if (es !== "OK" && !es.startsWith("WARNINGS")) throw new Error("Einhängen fehlgeschlagen: " + es);
          stopped = true;
        }
      }
      if (!stopped) throw new Error("Das Einhängen läuft noch – unter Aufgaben nachsehen.");
    }
    return true;
  }, `„${x.label}“ ist eingehängt.`);
  if (ok) done();
}

// Steps 1 and 2 on one page: a click on a source (all backups, one datastore / NAS share / USB
// disk) shows its servers below. sel is the source chosen at first, null for all backups.
// MISSING BLOCK (card to pick with more inside than a tile): .pb-src in proxbackup.css.
function restoreStart(el, token, srcs, sel, lost = "") {
  const sources = srcs.sources || [];
  const card = (i, off, ic, name, sub, rest) => `<div class="pb-src${off ? " pb-src--off" : ""}" data-src="${i}">
      <div class="pb-src__top"><span class="pk-tile__icon pk-tile__icon--blue">${icon(ic)}</span><div><button class="pb-src__pick" type="button" aria-pressed="false">${esc(name)}</button><small>${sub}</small></div><span class="pb-src__on">${icon("check")}</span></div>${rest}</div>`;
  el.innerHTML = pageHead("Wiederherstellen", can("operator") ? "Einzelne Dateien und Ordner aus einer Sicherung holen oder eine ganze VM bzw. einen Container zurückspielen." : "Einzelne Dateien und Ordner aus einer Sicherung herunterladen: Quelle, Server und Stand wählen, dann die Dateien.",
    `<button class="pk-btn pk-btn--plain" type="button" data-proof>${icon("shield")} Sicherungsnachweis</button>`) +
    (lost ? callout("red", "Quelle nicht gefunden", esc(lost)) : "") +
    (srcs.errors || []).map((e) => callout("red", "Nicht alles erreichbar", esc(e))).join("") + `<div class="pb-page" data-errs></div>
    ${panel("1. Quelle wählen", `<div class="pb-srcs">
        ${card(-1, false, "archive", "Alle Sicherungen", "alle eingehängten Datastores", "")}
        ${sources.map((x, i) => card(i, x.kind === "usb" && !x.present, SRC_ICON[x.kind], x.label, `${SRC_KIND[x.kind]} · ${esc(x.server_name)}${x.label !== x.store ? " · " + esc(x.store) : ""}`,
          `<div class="pk-actions">${srcState(x)}</div>
          ${x.total ? usageBar(x.used, x.total) : ""}
          ${!x.mounted && x.kind === "usb" && x.present && can("operator") ? `<button class="pk-btn pk-btn--small" type="button" data-mount="${i}">${icon("download")} Einhängen</button>` : ""}`)).join("")}
      </div>`)}
    <section class="pk-panel pk-panel--flush pb-srclist" data-list>${gsHead("2. Server wählen", `<span data-from></span>`, `<div class="pk-filters"><span data-act></span>${searchBox("data-q", "", "Suchen: Name, ID …")}</div>`)}<div data-rows></div></section>`;
  const list = qs("[data-list]", el), rowsBox = qs("[data-rows]", list), search = qs("[data-q]", list), act = qs("[data-act]", list);
  const mount = (b, x) => mountSource(b, x, () => go(srcHref(x)));
  qsa("[data-mount]", el).forEach((b) => b.onclick = () => mount(b, sources[+b.dataset.mount]));
  qs("[data-proof]", el).onclick = () => proofDialog();

  let guests = [];
  const draw = () => {
    const f = search.value.trim().toLowerCase(), x = sel;
    const rows = guests.filter((g) => !f || `${g.vmid} ${g.name} ${g.node} ${g.cluster_name} ${g.ns || ""}`.toLowerCase().includes(f));
    const href = (g) => x ? `${srcHref(x)}&vmid=${enc(g.vmid)}&type=${enc(g.type)}${g.ns ? "&ns=" + enc(g.ns) : ""}` : `/wiederherstellen?cluster=${enc(g.cluster)}&vmid=${g.vmid}`;
    const system = (g) => x && !g.exists ? '<span class="pk-muted">in keinem verbundenen Proxmox VE</span>' : `${esc(g.cluster_name)}<small>${esc(g.node)}</small>`;
    const runState = (g) => x && !g.exists ? "" : g.status === "running" ? '<span class="pk-state pk-state--green">läuft</span>' : esc(g.status || "");
    const where = (g) => x ? `${g.count} ${g.count === 1 ? "Stand" : "Stände"}` : g.backups.map((b) => esc(b.store)).join(", ");
    redraw(rowsBox, rows.length ? tableWrap(sortTh("Server") + sortTh("System", "pk-col-800") + sortTh("Letzte Sicherung") + sortTh(x ? "Stände" : "Gesichert auf", `pk-col-1280${x ? " pk-table__num" : ""}`) + gsActs,
      rows.map((g) => {
        const st = [runState(g), g.ns ? `Namespace ${esc(g.ns)}` : ""].filter(Boolean).join(" · ");
        return `<tr data-href="${esc(href(g))}"><td class="pk-break--any">${gsKind(g.type)} <a href="${esc(href(g))}" data-go><b>${g.vmid} ${esc(g.name || "")}</b></a>${st ? `<small>${st}</small>` : ""}<small class="pk-alt-800">${x && !g.exists ? "in keinem verbundenen Proxmox VE" : `${esc(g.cluster_name)} · ${esc(g.node)}`}</small><small class="pk-alt-1280">${x ? "" : "Auf "}${where(g)}</small></td>
        <td data-label="System" class="pk-col-800 pk-break--any">${system(g)}</td>
        <td data-label="Letzte Sicherung" data-value="${int(g.last_backup)}"><span class="pk-nowrap">${gsT(g.last_backup)}</span><small>${fmtAgo(g.last_backup)}</small></td>
        <td data-label="${x ? "Stände" : "Gesichert auf"}" class="pk-col-1280${x ? " pk-table__num" : " pk-break--any"}">${x ? int(g.count) : where(g)}</td>
        <td class="pk-table__act"><a class="pk-iconbtn" href="${esc(href(g))}" data-go ${gsTip("Auswählen", `${g.vmid} ${g.name || ""} auswählen`)}>${icon("chevron-right")}</a></td></tr>`;
      }).join(""), "", 'data-table="restore-guests"')
      : `<div class="pk-pad">${empty(guests.length ? "Nichts gefunden" : x ? "Auf dieser Quelle liegen keine Sicherungen" : "Keine Sicherungen gefunden", guests.length ? "Nichts passt zur Suche." : x ? "Hier stehen die gesicherten VMs und Container dieser Quelle." : "Sobald eine VM oder ein Container gesichert wurde, erscheint er hier.",
        !guests.length && !x && can("admin") ? `<a class="pk-btn" href="/jobs" data-go>Sicherungsjobs ansehen</a>` : "", guests.length ? "search" : "archive")}</div>`);
  };
  search.oninput = draw;

  // select shows the servers of a source. Lists already read are kept until the page is left.
  const read = new Map();
  let turn = 0;
  const select = async (x) => {
    const n = ++turn;
    sel = x;
    guests = [];
    const i = x ? sources.indexOf(x) : -1;
    qsa("[data-src]", el).forEach((c) => { const on = +c.dataset.src === i; c.classList.toggle("pb-src--on", on); qs(".pb-src__pick", c).setAttribute("aria-pressed", on); });
    qs("[data-from]", list).textContent = x ? `Sicherungen auf „${x.label}“` : "Alle Sicherungen";
    history.replaceState({}, "", x ? srcHref(x) : "/wiederherstellen");
    act.innerHTML = x && x.kind === "usb" && x.mounted && can("operator") ? `<button class="pk-btn pk-btn--plain" type="button" data-eject>${icon("eject")} Platte aushängen</button>` : "";
    const ej = qs("[data-eject]", act);
    if (ej) ej.onclick = () => run(ej, async () => { await POST(`/api/pbs/${x.server}/datastores/${enc(x.store)}/unmount`); await new Promise((r) => setTimeout(r, 2500)); go("/wiederherstellen"); }, `„${x.label}“ wird ausgehängt und kann danach abgezogen werden.`);
    const usable = !x || x.mounted;
    qs(".pk-search", list).hidden = !usable;
    if (!usable) {
      const plugged = x.kind === "usb" && x.present;
      rowsBox.innerHTML = plugged
        ? gsNote("yellow", "Die Platte steckt, ist aber nicht eingehängt", `Zum Wiederherstellen muss sie eingehängt sein.${can("operator") ? "" : " Das Einhängen darf ein Bediener oder Administrator."}`, can("operator") ? `<button class="pk-btn pk-btn--small" type="button" data-mount2>${icon("download")} Einhängen</button>` : "")
        : gsNote("yellow", x.kind === "usb" ? "Die Platte ist nicht angesteckt" : "Die Quelle ist nicht verfügbar", x.kind === "usb" ? "Bitte die USB-Platte anstecken und die Seite neu laden." : esc(x.error || ""), `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-reload>${icon("refresh")} Neu laden</button>`);
      const m = qs("[data-mount2]", rowsBox), rl = qs("[data-reload]", rowsBox);
      if (m) m.onclick = () => mount(m, x);
      if (rl) rl.onclick = () => render();
      return;
    }
    if (!read.has(i)) {
      rowsBox.innerHTML = gsWait();
      try {
        if (x) read.set(i, (await GET(`/api/restore/source?pbs=${enc(x.server)}&store=${enc(x.store)}`)).guests);
        else {
          const data = await GET("/api/guests");
          if (token !== pageToken) return;
          read.set(i, data.guests.filter((g) => g.backups.length));
          qs("[data-errs]", el).innerHTML = (data.errors || []).map((e) => callout("red", "Nicht alles erreichbar", esc(e))).join("");
        }
      } catch (e) {
        if (token === pageToken && n === turn) rowsBox.innerHTML = gsNote("red", "Inhalt nicht lesbar", esc(e.message));
        return;
      }
    }
    if (token !== pageToken || n !== turn) return; // another source was clicked meanwhile
    guests = read.get(i);
    draw();
  };
  qsa("[data-src]", el).forEach((c) => qs(".pb-src__pick", c).onclick = () => {
    select(sources[+c.dataset.src] || null);
    // Cards stacked on a phone: bring the list into view, the click would seem to do nothing.
    if (list.getBoundingClientRect().top > innerHeight * 0.75) list.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  select(sel);
  if (can("admin")) restoreOthers(el.appendChild(document.createElement("div")));
}

// restoreOthers lists the backups that are no guest: the Proxmox VE hosts (files and the
// commands for rebuilding a node), the Linux servers and the configuration of this appliance. Administrators
// only – host backups hold the passwords of Proxmox VE, the configuration replaces everything.
async function restoreOthers(box) {
  const token = pageToken;
  box.innerHTML = loadingPanel("Host- und Appliance-Sicherungen werden geladen");
  const [hb, sb, lx] = await Promise.all([GET("/api/hostbackup").catch(() => null), GET("/api/selfbackup/found").catch(() => null), GET("/api/linuxservers").catch(() => null)]);
  if (token !== pageToken) return;
  const hosts = [];
  for (const v of hb?.clusters || []) {
    for (const n of v.nodes || []) {
      if (n.snapshots?.length) hosts.push({ v, n });
    }
  }
  const cfg = sb?.backups || [];
  const where = (list) => [...new Set(list.map((b) => b.store))].map(esc).join(", ");
  // row: tag, name, what is in it, newest time (or HTML), count, where, action
  const row = (tag, name, what, time, count, at, action) => `<tr><td class="pk-break--any"><span class="pk-tag">${tag}</span> <b>${name}</b><small>${what}</small><small class="pk-alt-800">${count === "—" ? "" : `${count} ${count === 1 ? "Stand" : "Stände"}`}</small><small class="pk-alt-1280">${at}</small></td>
      <td data-label="Letzte Sicherung" data-value="${typeof time === "number" ? time : 0}">${typeof time === "number" ? `<span class="pk-nowrap">${gsT(time)}</span><small>${fmtAgo(time)}</small>` : time}</td>
      <td data-label="Stände" class="pk-table__num pk-col-800">${count}</td>
      <td data-label="Gesichert auf" class="pk-col-1280 pk-break--any">${at || NONE}</td>
      <td class="pk-table__act">${action}</td></tr>`;
  const pick = (href, label) => `<a class="pk-iconbtn" href="${esc(href)}" data-go ${gsTip("Auswählen", label + " auswählen")}>${icon("chevron-right")}</a>`;
  const rows = hosts.map(({ v, n }) => row("Host", esc(n.node), `${esc(v.cluster_name)} · /etc, /root, Systeminfo`, n.snapshots[0].time, n.snapshots.length, esc(v.target?.datastore || ""),
    pick(`/hosts?cluster=${enc(v.cluster)}&node=${enc(n.node)}`, `Host ${n.node}`)));
  for (const v of (lx?.servers || []).filter((x) => x.snapshots.length)) {
    rows.push(row(v.pbs ? "PBS" : "Linux", esc(v.name), `${v.pbs ? "Konfiguration des Backup-Servers" : esc(v.paths.join(", "))} · Systeminfo`, v.snapshots[0].time, v.snapshots.length,
      `${esc(v.store)}${v.ns ? " / " + esc(v.ns) : ""}`, pick(`/linux-server?id=${enc(v.id)}`, v.name)));
  }
  rows.push(row("PK95", "Diese Appliance", "Einstellungen, Verbindungen, Pläne, Konten", cfg.length ? cfg[0].time : '<span class="pk-muted">keine im Datastore – aus Datei möglich</span>', cfg.length || "—", where(cfg),
    `<button class="pk-iconbtn" type="button" data-cfgrestore ${gsTip("Wiederherstellen", "Konfiguration dieser Appliance wiederherstellen")}>${icon("restore")}</button>`));
  box.outerHTML = `<section class="pk-panel pk-panel--flush" data-others>${gsHead("Hosts, Linux-Server und diese Appliance")}
    ${tableWrap(sortTh("Sicherung") + sortTh("Letzte Sicherung") + sortTh("Stände", "pk-table__num pk-col-800") + sortTh("Gesichert auf", "pk-col-1280") + gsActs, rows.join(""), "", 'data-table="others"')}
    ${hosts.length ? "" : `<div class="pk-panel__foot"><span>Noch keine Host-Sicherung – einrichten unter <a href="/hosts" data-go>Hosts</a>.</span></div>`}</section>`;
  qs("[data-others] [data-cfgrestore]").onclick = () => restoreConfigDialog();
}

// deleteGuestDialog deletes all backups of a guest: it shows where they lie (all Backup Servers
// and datastores), warns while a backup job still saves the guest, and wants the ID typed.
// Protected backups stay; disks that are not plugged in are listed but cannot be cleaned now.
// cluster is the guest's Proxmox VE (optional): only places that belong to it are ticked at first.
async function deleteGuestDialog(typ, id, name, done, cluster) {
  const kind = typ === "ct" ? "Container" : "VM";
  const d = openDialog(`<form method="dialog" novalidate>${dialogHTML({
    title: `Alle Sicherungen von ${kind} ${id}${name ? " " + name : ""} löschen`,
    body: `<p class="pk-muted">Gelöschte Sicherungen lassen sich nicht zurückholen. Der Platz wird beim nächsten „Speicher freigeben“ frei.</p>${formError()}<div class="pk-stack" data-body><div class="pk-actions pk-muted" role="status"><span class="pk-spinner"></span> Suche auf allen Backup-Servern …</div></div>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Abbrechen</button><button class="pk-btn pk-btn--red" type="submit" data-delete disabled>Löschen</button>`,
  })}</form>`, "pk-dialog--wide");
  const form = qs("form", d), body = qs("[data-body]", d), btn = qs("[data-delete]", d);
  form.onsubmit = (e) => e.preventDefault();
  let r;
  try { r = await GET(`/api/guests/backups?type=${typ}&bid=${enc(id)}${cluster ? "&cluster=" + enc(cluster) : ""}`); }
  catch (e) { body.innerHTML = ""; showErrors(d, e); return; }
  const kindName = { fixed: "", cloud: "Cloud", usb: "Wechselplatte", archive: "Archiv-Platte" };
  const placeName = (p) => `${p.server_name} / ${p.store}${p.ns ? " / " + p.ns : ""}`;
  body.innerHTML = (r.in_job.length ? callout("yellow", `Noch im Sicherungsjob (${r.in_job.join(", ")})`,
      `Der nächste Lauf legt wieder eine Sicherung an. Erst unter <a href="/jobs" data-go>Sicherungsjobs</a> herausnehmen oder in Proxmox VE ausschließen.`) : "") +
    (r.errors.length ? callout("yellow", "Nicht alles erreichbar", esc(r.errors.join(" · "))) : "") +
    (r.places.some((p) => p.mounted && !p.match) ? callout("yellow", "Nicht alles angehakt", "Manche Orte können Sicherungen eines anderen Gastes mit derselben ID enthalten (anderer Cluster). Bitte Cluster und Namen prüfen.") : "") +
    (r.places.length ? `<div class="pb-boxed">${tableWrap(th('<span class="pk-sr">Löschen</span>') + th("Wo") + th("Stände", "pk-table__num") + th("Neueste"),
      r.places.map((p, i) => `<tr><td><input type="checkbox" data-place="${i}" ${p.mounted ? (p.match ? "checked" : "") : "disabled"} aria-label="${esc(placeName(p))}"></td>
        <td data-label="Wo" class="pk-break--any"><b>${esc(placeName(p))}</b>${kindName[p.kind] ? ` <span class="pk-tag">${kindName[p.kind]}</span>` : ""}${p.label ? `<small>${esc(p.label)}</small>` : ""}
          ${p.cluster || p.guest ? `<small>${[p.cluster ? "Cluster " + esc(p.cluster) : "", p.guest ? "Name " + esc(p.guest) : ""].filter(Boolean).join(" · ")}</small>` : ""}
          ${p.mounted ? "" : `<small>nicht angesteckt – beim nächsten Anstecken hier löschen</small>`}</td>
        <td data-label="Stände" class="pk-table__num">${int(p.count)}${p.protected ? `<small>${int(p.protected)} geschützt, bleib${p.protected === 1 ? "t" : "en"}</small>` : ""}</td>
        <td data-label="Neueste" class="pk-nowrap">${gsT(p.last)}</td></tr>`).join(""))}</div>
      <div class="pk-form">${field({ name: "confirm", label: `Zur Bestätigung die ID ${id} eintippen`, mono: true, required: true })}${field({ name: "password", label: "Und dein Passwort", type: "password", autocomplete: "current-password", required: true })}</div>`
    : empty("Keine Sicherungen gefunden", "Auf keinem verbundenen Backup-Server liegt eine Sicherung davon.", "", "archive"));
  const confirmIn = qs('[name="confirm"]', d), pw = qs('[name="password"]', d);
  if (confirmIn) confirmIn.inputMode = "numeric";
  const chosen = () => qsa("[data-place]", d).filter((c) => c.checked).map((c) => r.places[+c.dataset.place]);
  const update = () => {
    const n = chosen().reduce((a, p) => a + p.count - p.protected, 0);
    btn.textContent = n === 1 ? "1 Sicherung löschen" : `${n} Sicherungen löschen`;
    btn.disabled = !n || (confirmIn || {}).value !== id || !(pw || {}).value;
  };
  body.addEventListener("input", update);
  body.addEventListener("change", update);
  update();
  focusFirst(d);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    showErrors(d, null);
    await busy(btn, async () => {
      let token;
      try { token = (await POST("/api/account/confirm", { password: pw.value })).token; }
      catch (err) { showErrors(d, Object.assign(err, { fields: err.fields || { password: err.message } })); pw.select(); return; }
      try {
        const places = chosen().map((p) => `${p.server}/${p.store}${p.ns ? "/" + p.ns : ""}`).join(",");
        const res = await DEL(`/api/guests/backups?type=${typ}&bid=${enc(id)}&confirm=${enc(confirmIn.value)}&places=${enc(places)}`, confirmHeader(token));
        d.close();
        const extra = [res.kept.length ? `Geschützt geblieben: ${res.kept.join(", ")}` : "", res.failed.length ? `Nicht gelöscht: ${res.failed.join("; ")}` : ""].filter(Boolean).join(" · ");
        toast(`${res.deleted} ${res.deleted === 1 ? "Sicherung" : "Sicherungen"} von ${kind} ${id} gelöscht.${extra ? " " + extra : ""}`, res.failed.length ? "error" : "ok");
        done();
      } catch (err) { showErrors(d, err); }
    });
    if (d.open) update();
  };
}

// Step 2 and 3: which backup, then files or the whole guest.
// MISSING BLOCK (list to pick one entry with actions per row): .pb-snaps in proxbackup.css.
async function restoreGuest(el, token, g, source) {
  const typ = g.type === "lxc" ? "ct" : "vm";
  const kind = typ === "ct" ? "Container" : "VM";
  // browse is the open folder path of the file browser; it survives switching to another backup.
  let src = 0, snaps = [], sel = null, browse = null, odd = new Map(); // odd: time → finding of an unusual backup
  const where = g.node ? `${kind} auf ${esc(g.node)} (${esc(g.cluster_name)})` : `${kind}, in keinem verbundenen Proxmox VE – wird in ${esc(g.cluster_name)} wiederhergestellt`;
  if (token === pageToken) drawTitle("Wiederherstellen", `${g.vmid} ${g.name || ""}`);
  const placeText = (b) => `${esc(b.server_name)} / ${esc(b.store)}${b.ns ? " / " + esc(b.ns) : ""}`;
  el.innerHTML = pageHead(`${g.vmid} ${esc(g.name || "")} wiederherstellen`, where + (source ? ` · Quelle: ${esc(source.label)}` : ""), "",
    source ? [srcHref(source), "Zurück zu „" + source.label + "“"] : ["/wiederherstellen", "Anderen Server wählen"]) +
    `<div class="pb-restore">
      <section class="pk-panel pk-panel--flush">${gsHead("1. Stand wählen", "", can("admin") ? `<button class="pk-link pk-link--red pk-small" type="button" data-delall>Alle Sicherungen löschen …</button>` : "")}
        ${g.backups.length > 1 ? `<div class="pk-pad">${field({ name: "src", label: "Sicherungen auf", type: "select", options: g.backups.map((b, i) => [i, `${b.server_name} / ${b.store}${b.ns ? " / " + b.ns : ""} (${b.count})`]) })}</div>` : `<p class="pk-pad pk-muted pk-break--any">${placeText(g.backups[0])}</p>`}
        <div data-snaps>${gsWait()}</div></section>
      <div class="pk-stack" data-right></div></div>`;
  const srcSel = qs('[name="src"]', el);
  if (srcSel) srcSel.onchange = () => { src = +srcSel.value; loadSnaps(); };
  const delAll = qs("[data-delall]", el);
  if (delAll) delAll.onclick = () => deleteGuestDialog(typ, String(g.vmid), g.name, () => go("/wiederherstellen"), g.node ? g.cluster : "");
  const queryAt = (t) => { const b = g.backups[src]; return `cluster=${enc(g.cluster)}&pbs=${enc(b.server)}&store=${enc(b.store)}${b.ns ? "&ns=" + enc(b.ns) : ""}&type=${typ}&bid=${g.vmid}&time=${t}`; };
  const query = () => queryAt(sel);
  // ver lets the file browser look at the other backups: versions of a file, open one of them.
  const ver = {
    times: () => snaps.map((sn) => sn["backup-time"]), queryAt,
    pick: (t) => {
      const r = qs(`[name="snap"][value="${t}"]`, el);
      if (!r) return;
      r.checked = true;
      r.closest("li").scrollIntoView({ block: "nearest" });
      sel = t;
      drawRight();
    },
  };

  // oddNote says what was unusual about the chosen backup.
  const oddNote = () => {
    const a = odd.get(sel);
    if (!a) return "";
    const sn = snaps.find((x) => x["backup-time"] === sel) || {};
    const before = snaps.find((x) => x["backup-time"] < sel && !odd.has(x["backup-time"])); // newest first
    const kept = snaps.find((x) => x["backup-time"] === a.kept);
    const parts = [a.kind === "shrink" ? "Vielleicht wurden Daten gelöscht oder eine Platte fehlt in der Sicherung." : "Das kann ein Update, eine Datenbank oder ein Umzug von Daten sein – oder ein Trojaner, der Dateien verschlüsselt."];
    // The note of a backup is the name of the guest: another one before means the ID was probably reused.
    if (before && before.comment && g.name && sn.comment === g.name && before.comment !== g.name) parts.push(`Der Stand vom ${gsT(before["backup-time"])} heißt noch „${esc(before.comment)}“. Wurde die ID ${g.vmid} neu vergeben, vergleicht die Appliance zwei verschiedene Server – das würde die Meldung erklären.`);
    if (can("files")) parts.push("Unter „Dateien und Ordner“ steht bei jeder Datei, wann sie zuletzt geändert wurde.");
    if (a.ack_at) { const t = ackedText(a); parts.push(t[0].toUpperCase() + t.slice(1) + "."); }
    else if (kept && kept.protected) parts.push(`Bis die Meldung geprüft ist, bleibt der Stand vom ${gsT(a.kept)} geschützt.`);
    return callout(a.ack_at ? "" : "yellow", `Auffällig: ${a.text}`, parts.join(" "), !a.ack_at && can("operator") ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-ack>${icon("check")} Geprüft</button>` : "");
  };

  // choice: one way to restore, as a tile to click.
  const choice = (attr, ic, title, text) => `<button type="button" class="pk-tile pb-choice" ${attr} aria-pressed="false"><span class="pk-tile__icon pk-tile__icon--blue">${icon(ic)}</span><span><b>${title}</b><small>${text}</small></span></button>`;
  const drawRight = () => {
    const right = qs("[data-right]", el);
    if (!sel) { right.innerHTML = `<div class="pk-panel">${empty("Noch kein Stand gewählt", "Links (am Handy oben) einen Stand der Sicherung wählen. Danach lassen sich Dateien oder der ganze Gast zurückholen.", "", "calendar")}</div>`; return; }
    right.innerHTML = oddNote() + `<section class="pk-panel">${gsHead("2. Was wiederherstellen?", `Stand vom ${gsT(sel)}`)}
        ${can("files") ? `<div class="pk-grid pk-grid--s">
          ${choice("data-files", "folder", "Dateien und Ordner", `Einzelne Dateien aus der Sicherung herunterladen${can("operator") && (g.exists ?? !!g.node) ? " oder direkt zurück in den Gast schreiben" : ""}. ${typ === "ct" ? "Der Container" : "Die VM"} läuft dabei normal weiter.`)}
          ${can("operator") ? choice("data-whole", "restore", `Ganze${typ === "ct" ? "n Container" : " VM"}`, `Als neue${typ === "ct" ? "n Container" : " VM"} neben dem Original oder das Original ersetzen.`) : ""}
          ${can("operator") && typ === "vm" ? choice("data-disk", "disk", "Einzelne Disk", "Eine Platte aus der Sicherung zusätzlich an eine VM hängen – die VM bleibt, wie sie ist.") : ""}
        </div>` : `<p class="pk-muted">Mit der Rolle „${esc(ROLE_NAMES[state.role] || "")}“ lassen sich Sicherungen nur ansehen.</p>`}</section><div data-browser></div>`;
    const ack = qs("[data-ack]", right);
    if (ack) ack.onclick = () => ackAnomaly(ack, [...odd.values()], odd.get(sel).id, () => loadSnaps(sel));
    const fb = qs("[data-files]", right), wb = qs("[data-whole]", right);
    const openFiles = (w) => { fb.setAttribute("aria-pressed", "true"); browse = fileBrowser(qs("[data-browser]", right), query(), g, typ, w, sel, ver); };
    if (fb) fb.onclick = () => openFiles(null);
    if (fb && browse) openFiles(browse);
    if (wb) wb.onclick = () => restoreWhole(g, typ, g.backups[src], sel);
    const db = qs("[data-disk]", right);
    if (db) db.onclick = () => restoreDisk(g, g.backups[src], sel, (snaps.find((sn) => sn["backup-time"] === sel) || {}).files || []);
  };

  const loadSnaps = async (keep) => {
    const b = g.backups[src];
    const box = qs("[data-snaps]", el);
    box.innerHTML = gsWait();
    try {
      snaps = (await GET(`/api/guests/snapshots?pbs=${enc(b.server)}&store=${enc(b.store)}${b.ns ? "&ns=" + enc(b.ns) : ""}&type=${typ}&bid=${g.vmid}`)).snapshots;
      // Unusual backups of this guest on this datastore (see VMs & Container).
      const an = (await GET("/api/anomalies").catch(() => ({ anomalies: [] }))).anomalies || [];
      odd = new Map(an.filter((a) => a.server_id === b.server && a.store === b.store && (a.ns || "") === (b.ns || "") && a.type === typ && a.guest_id === String(g.vmid)).map((a) => [a.time, a]));
    } catch (e) { box.innerHTML = gsNote("red", "Stände nicht lesbar", esc(e.message)); return; }
    if (token !== pageToken) return;
    sel = snaps.some((sn) => sn["backup-time"] === keep) ? keep : snaps[0]?.["backup-time"] || null;
    const oddPill = (a) => a ? `<span data-pk-tip="${esc(a.text + (a.ack_at ? " – als geprüft markiert" : ""))}">${pill("Auffällig", a.ack_at ? "" : "yellow")}</span>` : "";
    box.innerHTML = snaps.length ? `<ul class="pb-snaps" aria-label="Stände">${snaps.map((sn, i) => {
      const t = sn["backup-time"], when = gsT(t);
      return `<li><label class="pk-check"><input type="radio" name="snap" value="${t}" ${t === sel ? "checked" : ""}>
        <span><span class="pb-snap__title"><b class="pk-nowrap">${when}</b>${i === 0 ? '<span class="pk-tag">neueste</span>' : ""}
          ${oddPill(odd.get(t))}${sn.protected ? `<span class="pk-tag">${icon("lock")} geschützt</span>` : ""}
          ${keyPill(sn.fingerprint)}${sn.verification ? (sn.verification.state === "ok" ? pill("Geprüft", "green") : pill("Defekt", "red")) : ""}</span>
        <small class="pk-break--any">${fmtAgo(t)} · ${gsB(sn.size)}${sn.comment ? " · " + esc(sn.comment) : ""}</small></span></label>
        ${can("admin") ? `<button class="pk-iconbtn pk-iconbtn--red" type="button" data-delsnap="${t}" ${sn.protected ? `aria-disabled="true" ${gsTip("Geschützt – erst unter Datastores → Sicherungen den Schutz aufheben", `Stand vom ${when} ist geschützt`)}` : gsTip("Diesen Stand löschen", `Stand vom ${when} löschen`)}>${icon("trash")}</button>` : ""}</li>`;
    }).join("")}</ul>` : `<div class="pk-pad">${empty("Keine Stände", "Auf dieser Quelle liegt keine Sicherung mehr davon.", "", "archive")}</div>`;
    qsa('[name="snap"]', box).forEach((r) => r.onchange = () => { sel = +r.value; drawRight(); });
    qsa("[data-delsnap]", box).forEach((btn) => btn.onclick = async () => {
      if (btn.getAttribute("aria-disabled") === "true") return;
      const t = +btn.dataset.delsnap;
      const token = await askPassword({ title: `Stand vom ${gsT(t)} löschen?`, button: "Löschen",
        text: `Nur dieser Stand von ${kind} ${g.vmid} auf ${esc(b.server_name)} / ${esc(b.store)} – die anderen bleiben. Das lässt sich nicht rückgängig machen; der Platz wird beim nächsten „Speicher freigeben“ frei.` });
      if (!token) return;
      await run(btn, async () => {
        await DEL(`/api/pbs/${enc(b.server)}/datastores/${enc(b.store)}/snapshots?type=${typ}&bid=${g.vmid}&time=${t}${b.ns ? "&ns=" + enc(b.ns) : ""}`, confirmHeader(token));
        await loadSnaps();
      }, "Stand gelöscht.");
    });
    drawRight();
  };
  await loadSnaps();
}

// File browser inside a backup: folders open on click, files download, folders download as zip.
// want holds the folder the user opened ({stack}); passing it back for another backup opens the
// same folder there. A folder that backup lacks shows its nearest existing parent, while want keeps
// the folder, so the next backup that has it shows it again. Returns want.
// Also used by jobs.js (hosts, Linux servers): keep the signature.
// MISSING BLOCK (file list with a path bar): .pb-path, .pb-files in proxbackup.css.
function fileBrowser(box, query, g, typ, want, time, ver, title = "3. Dateien auswählen") {
  const carried = !!want;
  if (!want) want = { stack: [{ name: typ === "ct" ? "Container" : typ === "host" ? "Host" : "VM", path: "" }] };
  // Archives of a host backup get readable names.
  const arch = (text) => { const a = text.replace(/\.pxar\.didx$/, ""); return typ === "host" ? ({ etc: "/etc", root: "/root", info: "Systeminfo" }[a] || a) : a; };
  const stack = want.stack.slice();
  const typeIcon = { d: "folder", v: "disk", f: "copy", l: "link", h: "link" };
  // Files go back only into the guest the backup is of, while it exists (operators and up). Guests
  // from a source list say so in exists; those from /api/guests exist when they have a node.
  const canWriteBack = (typ === "vm" || typ === "ct") && !!(g?.exists ?? g?.node) && can("operator");
  const crumbName = (e) => typ === "vm" && isRoot(e) ? named.get(e.filepath) || where(e) : e.type === "v" && e.text.startsWith("drive-") ? "Platte " + e.text.replace(/^drive-|\.img\.fidx$/g, "") : e.type === "v" ? arch(e.text) : e.text;
  let fresh = true, seek = false, typed = false;
  // go navigates on the user's behalf: the new folder becomes the wanted one.
  const go = () => { want.stack = stack.slice(); show(); };
  // A typed path starts at the root of a file system: the archive of a container or host
  // backup, or a partition (or LVM/ZFS volume) of a VM disk.
  const fsRootRe = /^\/?[^/]+\.m?pxar\.didx$|^\/?[^/]+\.img\.fidx\/(?:part\/[^/]+|lvm\/[^/]+\/[^/]+|zpool\/[^/]+)$/;
  const fsRoot = () => stack.findIndex((s2, i) => i > 0 && fsRootRe.test(unb64(s2.path)));
  // here is the open folder as a path in that file system ("" above it). Host archives hold
  // /etc and /root, so their path starts with that folder.
  const here = () => {
    const ri = fsRoot();
    if (ri < 0) return "";
    const base = unb64(stack[ri].path), rel = unb64(stack[stack.length - 1].path).slice(base.length);
    if (typ === "vm" && (named.get(stack[ri].path) || stack[ri].name) === "Windows (C:)") return "C:" + (rel || "/").replace(/\//g, "\\");
    if (typ !== "host") return rel || "/";
    const top = arch(base.slice(1));
    return top.startsWith("/") ? top + rel : "";
  };
  const ls = async (path) => (await GET(`/api/restore/files?${query}${path ? "&path=" + enc(path) : ""}`)).entries;
  const isDir = (e) => e.type === "d" || e.type === "v";
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const child = (path, name) => b64(unb64(path).replace(/\/$/, "") + "/" + name);
  // A file system of a VM disk (partition, LVM or ZFS volume). Proxmox only numbers partitions,
  // so each one is looked into once and named after what is on it.
  const isRoot = (e) => fsRootRe.test(unb64(e.filepath));
  const isBucket = (e) => /^\/?[^/]+\.img\.fidx\/part$/.test(unb64(e.filepath)); // the "part" level, skipped
  const where = (e) => {
    const p = unb64(e.filepath);
    let m;
    if ((m = /\/part\/([^/]+)$/.exec(p))) return "Partition " + m[1];
    if ((m = /\/lvm\/([^/]+)\/([^/]+)$/.exec(p))) return `LVM ${m[1]}/${m[2]}`;
    if ((m = /\/zpool\/([^/]+)$/.exec(p))) return "ZFS " + m[1];
    return e.text;
  };
  const diskOf = (e) => "Platte " + unb64(e.filepath).replace(/^\//, "").split("/")[0].replace(/^drive-|\.img\.fidx$/g, "");
  // classify names a file system by its top folders; sys marks the one with the system on it,
  // minor the small helpers next to it (start, recovery) nobody looks for files in.
  const classify = (kids) => {
    const has = (n) => kids.some((k) => same(k.text, n));
    if (has("Windows") && (has("Users") || has("Program Files"))) return { name: "Windows (C:)", sys: true, win: true };
    if (has("etc") && (has("usr") || has("bin") || has("var"))) return { name: "Linux-System (/)", sys: true };
    if (has("EFI") && kids.length <= 3) return { name: "EFI-Startpartition", minor: true };
    if (has("Recovery") && !has("Users")) return { name: "Windows-Wiederherstellung", minor: true };
    if (has("grub") || has("grub2") || kids.some((k) => /^vmlinuz/.test(k.text))) return { name: "Linux-Start (/boot)", minor: true };
    if (has("System Volume Information") || has("$RECYCLE.BIN")) return { name: "Windows-Laufwerk" };
    return { name: kids.length ? "Daten" : "Leer" };
  };
  const probes = new Map(), named = new Map(); // filepath → Promise of {ok, name, sys, minor, win, kids}; filepath → name
  const probe = (e) => {
    if (!probes.has(e.filepath)) {
      probes.set(e.filepath, ls(e.filepath).then((kids) => ({ ok: true, kids, ...classify(kids) }),
        () => ({ ok: false, name: "Nicht lesbar", kids: [] })) // no file system Proxmox can open (reserved, swap …)
        .then((p) => { named.set(e.filepath, p.ok ? p.name : where(e)); return p; }));
    }
    return probes.get(e.filepath);
  };
  const rank = (p) => !p.ok ? 3 : p.sys ? 0 : p.minor ? 2 : 1;
  // discover walks the disks of a VM down to their file systems and returns the chains of
  // entries leading to each (once per backup).
  let found = null;
  const discover = () => found || (found = (async () => {
    const roots = [];
    let level = (await ls("")).filter(isDir).map((e) => [e]);
    for (let depth = 0; depth < 4 && level.length; depth++) {
      const next = [];
      for (const chain of level) {
        const e = chain[chain.length - 1];
        if (isRoot(e)) { roots.push(chain); continue; }
        try { next.push(...(await ls(e.filepath)).filter(isDir).map((k) => [...chain, k])); } catch (err) { /* not readable */ }
      }
      level = next;
    }
    return roots;
  })().catch((err) => { found = null; throw err; }));
  // findPartition returns the crumbs to the first file system that holds the folder first – so
  // "/var/www" or "C:\Users" open without picking disk and partition by hand. Without a folder
  // (just "C:\") it looks for Windows, else takes the first file system that opens.
  const findPartition = async (first, windows) => {
    const roots = await discover();
    const infos = await Promise.all(roots.map((chain) => probe(chain[chain.length - 1])));
    const want1 = first || (windows ? "Windows" : "");
    const i = infos.findIndex((p) => p.ok && (!want1 || p.kids.some((k) => isDir(k) && same(k.text, want1))));
    return i < 0 ? null : roots[i];
  };
  // openChain shows a file system found by discover; the "part" level is left out.
  const openChain = (chain) => {
    stack.length = 1;
    chain.filter((e) => !isBucket(e)).forEach((e) => stack.push({ name: crumbName(e), path: e.filepath }));
  };
  const waitLi = (text, attr = "") => `<li class="pk-muted" role="status"${attr}><span class="pk-spinner"></span><div>${esc(text)}</div></li>`;
  const errLi = (text) => `<li><div>${callout("red", "", esc(text))}</div></li>`;
  let views = 0; // counts the views shown: an answer for an older one is dropped
  // drives lists the file systems of all disks on top of the first level of a VM, the system
  // first with a button to open it. A VM with just one file system worth looking into (next
  // to start and recovery partitions) opens it directly on the first view.
  const drives = async (view) => {
    const el = qs("[data-drives]", box);
    let roots, infos;
    try {
      roots = await discover();
      infos = await Promise.all(roots.map((chain) => probe(chain[chain.length - 1])));
    } catch (err) { el?.remove(); return; }
    if (!el.isConnected || view !== views) return;
    const all = roots.map((chain, i) => ({ chain, p: infos[i], e: chain[chain.length - 1] })).filter((d) => d.p.ok).sort((a, b) => rank(a.p) - rank(b.p));
    const major = all.filter((d) => !d.p.minor);
    if (!carried && view === 1 && major.length === 1) { openChain(major[0].chain); return go(); }
    if (!all.length) return el.remove();
    el.insertAdjacentHTML("beforebegin", `<li class="pb-files__label">Laufwerke</li>` + all.map((d, i) => `<li${d.p.sys ? ' class="pb-files__hit"' : ""}>${icon("disk")}
        <div><button class="pk-link" type="button" data-drive="${i}"><b>${esc(d.p.name)}</b></button><small>${esc([diskOf(d.e), where(d.e), d.e.size ? gsB(d.e.size) : ""].filter(Boolean).join(" · "))}</small></div>
        ${d.p.sys ? `<button class="pk-btn pk-btn--small" type="button" data-drive="${i}">${icon("folder")} ${d.p.win ? "Laufwerk C: öffnen" : "System öffnen"}</button>` : ""}</li>`).join("") +
      `<li class="pb-files__label">Alle Platten</li>`);
    const rows = el.parentElement;
    el.remove();
    qsa("[data-drive]", rows).forEach((a) => a.onclick = () => { openChain(all[+a.dataset.drive].chain); go(); });
  };
  // gotoPath opens a typed folder: "/…" or "C:\…" from the root of the file system, anything else
  // from the open folder. Windows paths and any letter case work: show corrects the case, and
  // folders that do not exist fall back to the nearest parent.
  const gotoPath = async (raw, progress) => {
    let text = raw.trim().replace(/\\/g, "/");
    const drive = /^[A-Za-z]:(?=\/|$)/.exec(text);
    if (drive) text = "/" + text.slice(2);
    const segs = text.split("/").filter((x) => x && x !== ".");
    if (text.startsWith("/")) {
      let ri = fsRoot();
      if (typ === "host" || ri < 0) {
        let chain;
        if (typ === "vm") {
          progress(segs[0] ? `Partition mit „${segs[0]}“ wird gesucht …` : "Partition wird gesucht …");
          chain = await findPartition(segs[0], !!drive);
          if (!chain) throw new Error(segs[0] ? `Keine Partition dieser Sicherung enthält „${segs[0]}“.` : "Keine Partition dieser Sicherung lässt sich öffnen.");
        } else {
          const top = await ls("");
          if (typ === "host") {
            const a = top.find((e) => same(arch(e.text), "/" + (segs[0] || "")));
            if (!a) throw new Error("Eine Host-Sicherung enthält nur /etc und /root.");
            segs.shift();
            chain = [a];
          } else {
            const archives = top.filter((e) => fsRootRe.test(unb64(e.filepath)));
            if (archives.length !== 1) throw new Error("Bitte zuerst das Archiv öffnen.");
            chain = archives;
          }
        }
        openChain(chain);
        ri = stack.length - 1;
      }
      stack.length = ri + 1;
    }
    for (const s2 of segs) {
      if (s2 === "..") { if (stack.length > 1) stack.pop(); continue; }
      stack.push({ name: s2, path: child(stack[stack.length - 1].path, s2) });
    }
    seek = typed = true;
    go();
  };
  const show = async () => {
    const cur = stack[stack.length - 1];
    const missing = want.stack.slice(stack.length).map((s2) => s2.name);
    const note = missing.length ? `<div class="pk-pad pb-files__note" data-missing>${callout("yellow", `„${missing.join("/")}“ gibt es in diesem Stand nicht`, "Angezeigt wird der Ordner darüber. Ein anderer Stand zeigt den Ordner wieder, wenn es ihn dort gibt.")}</div>` : "";
    box.innerHTML = `<section class="pk-panel pk-panel--flush">${gsHead(title, time ? `Stand vom ${gsT(time)}` : "")}
      ${note}<div class="pb-path"><nav class="pb-crumbs" aria-label="Ordner">${stack.map((s2, i) => i < stack.length - 1 ? `<button class="pk-link" type="button" data-crumb="${i}">${esc(s2.name)}</button><span aria-hidden="true">/</span>` : `<b aria-current="location">${esc(s2.name)}</b>`).join("")}</nav>
        <form class="pk-inputrow pb-path__go" data-goto data-no-dirty><input class="pk-input pk-mono" type="text" data-gopath value="${esc(here())}" placeholder="Pfad, z. B. /var/www oder C:\\Users" aria-label="Pfad öffnen" autocomplete="off" spellcheck="false"><button class="pk-btn pk-btn--plain" type="submit">Öffnen</button></form></div>
      <div data-goerr></div>
      <ul class="pb-files" data-entries>${waitLi(`Sicherung wird geöffnet …${typ === "vm" && fresh ? " Bei VMs startet Proxmox dafür kurz eine Hilfs-VM, das dauert bis zu einer Minute." : ""}`)}</ul></section>`;
    qsa("[data-crumb]", box).forEach((a) => a.onclick = () => { stack.length = +a.dataset.crumb + 1; go(); });
    qs("[data-goto]", box).onsubmit = async (e) => {
      e.preventDefault();
      const input = qs("[data-gopath]", box), err = qs("[data-goerr]", box), btn = qs("[data-goto] button", box);
      if (!input.value.trim()) return input.focus();
      btn.disabled = true;
      const progress = (msg) => { err.innerHTML = `<div class="pk-pad pk-actions pk-small pk-muted" role="status"><span class="pk-spinner"></span> ${esc(msg)}${typ === "vm" ? " Proxmox liest dafür die Platten über eine Hilfs-VM, das kann bis zu einer Minute dauern." : ""}</div>`; };
      try { await gotoPath(input.value, progress); }
      catch (e2) { btn.disabled = false; if (err.isConnected) err.innerHTML = gsNote("red", "", esc(e2.message)); }
    };
    const view = ++views;
    let r;
    try {
      r = await GET(`/api/restore/files?${query}${cur.path ? "&path=" + enc(cur.path) : ""}`);
      // A disk that only holds partitions shows them right away, without the level "part".
      if (typ === "vm" && r.entries.length === 1 && isBucket(r.entries[0])) r = { entries: await ls(r.entries[0].filepath) };
    } catch (e) {
      if (!box.isConnected) return; // another backup was picked meanwhile
      // The carried-over or typed folder is not in this backup: try its parent.
      if (((carried && fresh) || seek) && stack.length > 1) { stack.pop(); return show(); }
      seek = false;
      qs("[data-entries]", box).innerHTML = errLi(e.message); return;
    }
    if (!box.isConnected) return;
    fresh = false; seek = false;
    // A typed name with other letter case (Windows does not care: "c:\users"): take the real one.
    const typedRest = want.stack.slice(stack.length);
    const real = typed && typedRest.length ? r.entries.find((e) => e.text !== typedRest[0].name && same(e.text, typedRest[0].name)) : null;
    if (real && isDir(real)) {
      stack.push({ name: crumbName(real), path: real.filepath });
      typedRest.slice(1).forEach((s2) => stack.push({ name: s2.name, path: child(stack[stack.length - 1].path, s2.name) }));
      want.stack = stack.slice();
      seek = true;
      return show();
    }
    if (real && typedRest.length === 1) want.stack[want.stack.length - 1] = { ...typedRest[0], name: real.text };
    typed = false;
    // Partitions: look into each first, to name them and put the system on top.
    const roots = typ === "vm" ? r.entries.filter(isRoot) : [];
    const info = new Map();
    if (roots.length) {
      qs("[data-entries]", box).innerHTML = waitLi("Partitionen werden erkannt …");
      const infos = await Promise.all(roots.map(probe));
      if (!box.isConnected || view !== views) return;
      roots.forEach((e, i) => info.set(e.filepath, infos[i]));
    }
    const rk = (e) => info.has(e.filepath) ? rank(info.get(e.filepath)) : 0;
    const list = r.entries.slice().sort((a, b) => (a.type === "f") - (b.type === "f") || rk(a) - rk(b) || a.text.localeCompare(b.text, "de", { numeric: true }));
    const dl = (e) => `/api/restore/download?${query}&path=${enc(e.filepath)}&name=${enc(e.text)}${e.type === "f" ? "" : "&dir=1"}`;
    const drivesSlot = typ === "vm" && stack.length === 1 ? waitLi("Laufwerke werden erkannt …", " data-drives") : "";
    qs("[data-entries]", box).innerHTML = (stack.length > 1 ? `<li><button class="pk-link pb-files__up" type="button" data-up>${icon("back")} Eine Ebene zurück</button></li>` : "") + drivesSlot +
      (list.map((e, i) => {
        const p = info.get(e.filepath);
        const folder = e.type !== "f" && e.type !== "l" && e.type !== "h" && (!p || p.ok);
        const label = p ? (p.ok ? p.name : "Nicht lesbar") : e.type === "v" ? (e.text.startsWith("drive-") ? "Platte " + e.text.replace(/^drive-|\.img\.fidx$/g, "") : arch(e.text)) : e.text;
        const sub = p ? [where(e), e.size ? gsB(e.size) : "", p.ok ? "" : "kein Dateisystem, das Proxmox öffnen kann (z. B. reservierter Bereich)"].filter(Boolean).join(" · ")
          : `${e.type === "f" ? gsB(e.size) + " · " : ""}${e.mtime ? gsT(e.mtime) : ""}`;
        const big = e.size > WRITEBACK_MAX;
        return `<li${p?.sys ? ' class="pb-files__hit"' : ""} data-row="${i}">${icon(p ? "disk" : typeIcon[e.type] || "copy")}
          <div>${folder ? `<button class="pk-link" type="button" data-open="${i}"><b>${esc(label)}</b></button>` : `<span${p ? ' class="pk-muted"' : ""}>${esc(label)}</span>`}${sub ? `<small>${esc(sub)}</small>` : ""}</div>
          <span class="pb-files__act">${e.type === "f" && ver ? `<button class="pk-iconbtn" type="button" data-ver="${i}" ${gsTip("Versionen: in welchen Ständen es diese Datei gibt und wann sie sich geändert hat", `Versionen von ${e.text}`)}>${icon("clock")}</button>` : ""}${e.type === "f" && canWriteBack ? `<button class="pk-iconbtn" type="button" data-wb="${i}" ${big ? `aria-disabled="true" ${gsTip(`Größer als ${gsB(WRITEBACK_MAX)} – bitte herunterladen`, `${e.text} ist zu groß zum Zurückschreiben`)}` : gsTip("In den Gast zurückschreiben: diese Datei direkt in den laufenden Gast legen", `${e.text} in den Gast zurückschreiben`)}>${icon("upload")}</button>` : ""}${e.type === "v" || (p && !p.ok) ? "" : `<a class="pk-iconbtn" href="${dl(e)}" download ${gsTip(folder ? "Ordner als ZIP herunterladen" : "Herunterladen", `${e.text} ${folder ? "als ZIP " : ""}herunterladen`)}>${icon("download")}</a>`}</span></li>`;
      }).join("") || `<li class="pk-muted"><div>Dieser Ordner ist leer.</div></li>`);
    if (drivesSlot) drives(view);
    const up = qs("[data-up]", box);
    if (up) up.onclick = () => { stack.pop(); go(); };
    qsa("[data-ver]", box).forEach((b) => b.onclick = () => versionsDialog(list[+b.dataset.ver], cur.path, typ, ver, time));
    qsa("[data-wb]", box).forEach((b) => b.onclick = () => { if (b.getAttribute("aria-disabled") !== "true") writebackDialog(b, list[+b.dataset.wb], query, g, typ, time); });
    qsa("[data-open]", box).forEach((a) => a.onclick = () => { const e = list[+a.dataset.open]; stack.push({ name: crumbName(e), path: e.filepath }); go(); });
    // A path that ends in a file: it is not a missing folder, mark the file instead.
    const missingNow = want.stack.slice(stack.length);
    const hit = missingNow.length === 1 ? list.findIndex((e) => e.text === missingNow[0].name && e.type !== "d" && e.type !== "v") : -1;
    if (hit >= 0) {
      qs("[data-missing]", box)?.remove();
      const row = qs(`[data-row="${hit}"]`, box);
      row.classList.add("pb-files__hit");
      row.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };
  show();
  if (!carried) box.scrollIntoView({ behavior: "smooth", block: "start" });
  return want;
}

// Writing a file of a backup back into its guest (VM: guest agent, container: SSH to the node).
const WRITEBACK_MAX = 100 * 1024 * 1024;

// writebackDialog asks the server where the file was (and whether the guest can take it), then
// lets the user confirm or change the target. Replacing a file there makes the button red.
async function writebackDialog(btn, file, query, g, typ, time) {
  const q = `${query}&path=${enc(file.filepath)}`;
  const info = await run(btn, () => GET(`/api/restore/writeback?${q}`));
  if (!info) return;
  const kind = typ === "ct" ? "Container" : "VM";
  const how = typ === "ct"
    ? "Die Appliance überträgt die Datei per SSH auf den Knoten " + esc(info.node) + " und legt sie mit <span class=\"pk-mono\">pct push</span> in den Container."
    : "Die Appliance schreibt die Datei über den Gast-Agent in die VM.";
  formDialog({
    title: `„${file.text}“ in den Gast zurückschreiben`, button: "Zurückschreiben",
    text: `Aus dem Stand vom <b>${gsT(time)}</b> direkt in ${kind} ${int(info.vmid)} ${esc(info.name || "")} (${esc(info.node)}), ${gsB(info.size)}. ${how} Erst wenn sie vollständig angekommen und geprüft ist (Größe und SHA-256), kommt sie an ihren Platz.`,
    fields: [
      { name: "target", label: "Ziel im Gast", value: info.target, mono: true, wide: true, required: true,
        hint: info.os === "windows" ? "Vollständiger Windows-Pfad. Die Sicherung kennt den Laufwerksbuchstaben nicht – bitte prüfen. Der Ordner muss im Gast vorhanden sein." : "Vollständiger Pfad, wie die Datei in der Sicherung lag. Der Ordner muss im Gast vorhanden sein." },
      { name: "overwrite", type: "checkbox", label: "Vorhandene Datei ersetzen", value: false, wide: true,
        hint: "Aus: Gibt es die Datei schon, bleibt sie unangetastet und die zurückgeholte kommt als „Name.wiederhergestellt-JJJJMMTT-HHMM.Endung“ daneben." },
    ],
    onMount: (d) => {
      const cb = qs('[name="overwrite"]', d), sb = qs('button[type="submit"]', d);
      cb.addEventListener("change", () => sb.classList.toggle("pk-btn--red", cb.checked));
    },
    submit: async (v) => {
      const job = await POST(`/api/restore/writeback?${q}`, { target: v.target.trim(), overwrite: v.overwrite });
      writebackJobDialog(job);
    },
  });
}

// gsStep: one step of a job that runs in the background (done, running or still to come).
const gsStep = (st, text, sub) => `<li>${st === "done" ? `<span class="pb-ok">${icon("check")}<span class="pk-sr">Erledigt:</span></span>` : st === "run" ? '<span class="pk-spinner" role="img" aria-label="Wird ausgeführt:"></span>' : `<span class="pk-muted">${icon("clock")}<span class="pk-sr">Kommt noch:</span></span>`}<div>${text}${sub ? `<small>${sub}</small>` : ""}</div></li>`;
const gsJobFoot = `<span class="pk-muted pk-small pb-foot-left" data-bg>Läuft im Hintergrund weiter, wenn du das Fenster schließt.</span><button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>`;

function writebackJobDialog(job) {
  const kind = job.type === "ct" ? "Container" : "VM";
  const dlg = openDialog(dialogHTML({
    title: `Datei wird in ${kind} ${job.vmid} zurückgeschrieben`,
    body: `<p class="pk-muted pk-break--any">${esc(job.source)} aus dem Stand vom ${gsT(job.time)} nach <span class="pk-mono">${esc(job.target)}</span>.</p><div class="pk-stack" data-body></div>`,
    foot: gsJobFoot,
  }), "pk-dialog--wide");
  const order = ["read", "write", "verify", "done"];
  const draw = (j) => {
    const at = j.phase === "error" ? -1 : order.indexOf(j.phase);
    const st = (i) => j.phase === "error" ? "" : at > i ? "done" : at === i ? "run" : "";
    qs("[data-bg]", dlg).hidden = j.phase === "done" || j.phase === "error";
    const pct = j.phase === "write" && j.percent > 0 ? `${Math.round(j.percent)} % · ${gsB(j.written)} von ${gsB(j.size)}` : "";
    qs("[data-body]", dlg).innerHTML = `<ul class="pk-list pb-gs-steps">
        ${gsStep(st(0), "Aus der Sicherung lesen", j.size ? gsB(j.size) : "")}
        ${gsStep(st(1), job.type === "ct" ? "Auf den Knoten übertragen und in den Container legen" : "Über den Gast-Agent in die VM schreiben", pct)}
        ${gsStep(st(2), "Prüfen und an ihren Platz legen", "Größe und SHA-256, dann umbenennen")}</ul>
      ${j.phase === "done" ? callout("green", j.replaced ? "Datei ersetzt" : "Datei zurückgeschrieben", `Jetzt unter <span class="pk-mono pk-break--any">${esc(j.final)}</span>.${j.final !== j.target ? " Die vorhandene Datei am Ziel ist unverändert geblieben." : ""}`) : ""}
      ${j.phase === "error" ? callout("red", "Nicht geklappt", esc(j.error)) : ""}`;
  };
  // Polls on after the dialog is closed, for the message with the final path.
  let fails = 0;
  const poll = async () => {
    try {
      const j = await GET(`/api/restore/writeback/${enc(job.id)}`);
      fails = 0;
      if (dlg.open) draw(j);
      if (j.phase === "done") toast(`Zurückgeschrieben nach ${j.final}`);
      if (j.phase === "error" && !dlg.open) toast(`Nicht zurückgeschrieben: ${j.error}`, "error");
      if (j.phase === "done" || j.phase === "error") return;
    } catch (e) { if (++fails > 30) return; }
    setTimeout(poll, 1000);
  };
  draw(job);
  setTimeout(poll, 700);
}

// versionsDialog looks for a file in every backup of the guest (same folder, same name) and
// shows where it changed (size or modification time), appeared or went missing. Containers are
// read a few backups at a time, VMs one after another (each needs a helper VM); closing the
// dialog stops the search.
function versionsDialog(file, dir, typ, ver, current) {
  const res = ver.times().map((t) => ({ t, state: "wait" })); // wait | ok | missing | error
  const cur = res.find((r) => r.t === current);
  if (cur) Object.assign(cur, { state: "ok", size: file.size, mtime: file.mtime, filepath: file.filepath });
  let only = true, stopped = false;
  const dlg = openDialog(dialogHTML({
    title: `Versionen von „${file.text}“`,
    body: `<p class="pk-muted">Sucht die Datei im selben Ordner aller ${res.length} Stände dieser Quelle.${typ === "vm" ? " Bei VMs startet Proxmox für jeden Stand eine Hilfs-VM – das dauert je Stand bis zu einer Minute." : ""}</p>
      <div class="pb-bar"><span class="pk-actions pk-small pk-muted" data-sum></span><label class="pk-check"><input type="checkbox" data-only checked><span>Nur Stände mit Änderung</span></label></div>
      <div class="pb-boxed">${tableWrap(th("Stand") + th("Datei geändert am") + th("Größe", "pk-table__num") + th("Status") + gsActs, "", "", "data-rows")}</div>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>`,
  }), "pk-dialog--wide pb-dialog--xl");
  dlg.addEventListener("close", () => { stopped = true; });
  const onlyBox = qs("[data-only]", dlg);
  onlyBox.addEventListener("input", (e) => e.stopPropagation()); // a filter, not input to keep
  onlyBox.onchange = (e) => { only = e.target.checked; draw(); };
  const same = (a, b) => a.size === b.size && a.mtime === b.mtime;
  // status compares a backup with the next older one (res is newest first).
  const status = (r, older) => {
    if (r.state === "wait") return ["wait"];
    if (r.state === "error") return ["error"];
    if (!older) return r.state === "ok" ? ["first", "älteste"] : ["gone"];
    if (older.state === "wait") return [r.state === "ok" ? "pending" : "gone"];
    if (r.state === "missing") return older.state === "ok" ? ["deleted", "fehlt ab hier", "yellow"] : ["gone"];
    if (older.state !== "ok") return older.state === "missing" ? ["new", "neu"] : ["new", "vorhanden"];
    return same(r, older) ? ["same", "unverändert"] : ["changed", "geändert"];
  };
  const draw = () => {
    const done = res.filter((r) => r.state !== "wait").length;
    const oks = res.filter((r) => r.state === "ok");
    const kinds = oks.reduce((n, r, i) => n + (i === oks.length - 1 || !same(r, oks[i + 1]) ? 1 : 0), 0);
    qs("[data-sum]", dlg).innerHTML = (done < res.length ? `<span class="pk-spinner"></span> Stand ${done} von ${res.length} geprüft · ` : "") +
      `In ${oks.length} von ${res.length} Ständen vorhanden${oks.length ? ` · ${kinds} ${kinds === 1 ? "Fassung" : "verschiedene Fassungen"}` : ""}`;
    const all = res.map((r, i) => [r, status(r, res[i + 1])]);
    // until names the newest backup that still holds the same version as row i.
    const until = (i) => { let j = i; while (j > 0 && all[j - 1][1][0] === "same") j--; return j < i ? res[j].t : 0; };
    const rows = all.map(([r, st], i) => [r, st, until(i)]).filter(([, st]) => !only || !["same", "gone"].includes(st[0]));
    const word = (st, r) => st[0] === "wait" ? '<span class="pk-muted">wird gelesen …</span>' : st[0] === "pending" ? '<span class="pk-muted">vorhanden</span>' : st[0] === "error" ? `<span data-pk-tip="${esc(r.err)}">${pill("Nicht lesbar", "red")}</span>`
      : st[0] === "gone" ? '<span class="pk-muted">nicht vorhanden</span>' : st[2] ? pill(st[1], st[2]) : `<span class="pk-tag">${st[1]}</span>`;
    qs("[data-rows] tbody", dlg).innerHTML = rows.map(([r, st, upto]) => `<tr>
        <td><b class="pk-nowrap">${gsT(r.t)}</b>${r.t === current ? ' <span class="pk-tag">geöffnet</span>' : ""}<small>${fmtAgo(r.t)}</small></td>
        <td data-label="Geändert am" class="pk-nowrap">${r.state === "ok" && r.mtime ? gsT(r.mtime) : "–"}</td>
        <td data-label="Größe" class="pk-table__num">${r.state === "ok" ? gsB(r.size) : "–"}</td>
        <td data-label="Status">${word(st, r)}${upto ? `<small>gleich bis ${new Date(upto * 1000).toLocaleDateString("de-DE")}${upto === current ? " (geöffnet)" : ""}</small>` : ""}</td>
        <td class="pk-table__act">${r.t !== current && r.state !== "error" ? `<button class="pk-iconbtn" type="button" data-pick="${r.t}" ${gsTip("Diesen Stand öffnen – der Ordner bleibt", `Stand vom ${gsT(r.t)} öffnen`)}>${icon("folder")}</button>` : ""}${r.state === "ok" ? `<a class="pk-iconbtn" href="/api/restore/download?${ver.queryAt(r.t)}&path=${enc(r.filepath)}&name=${enc(file.text)}" download ${gsTip("Diese Fassung herunterladen", `Fassung vom ${gsT(r.t)} herunterladen`)}>${icon("download")}</a>` : ""}</td></tr>`).join("") ||
      `<tr><td colspan="5" class="pk-muted">${done < res.length ? "Noch keine Änderung gefunden …" : "Die Datei ist in allen Ständen gleich."}</td></tr>`;
    qsa("[data-pick]", dlg).forEach((b) => b.onclick = () => { dlg.close(); ver.pick(+b.dataset.pick); });
  };
  const load = async (r) => {
    try {
      const out = await GET(`/api/restore/files?${ver.queryAt(r.t)}${dir ? "&path=" + enc(dir) : ""}`);
      const e = out.entries.find((x) => x.text === file.text && x.type === "f");
      if (e) Object.assign(r, { state: "ok", size: e.size, mtime: e.mtime, filepath: e.filepath });
      else r.state = "missing";
    } catch (err) {
      // The folder itself is missing in that backup: so is the file.
      if (/no such file|not found|nicht gefunden/i.test(err.message)) r.state = "missing";
      else Object.assign(r, { state: "error", err: err.message });
    }
  };
  let next = 0;
  const worker = async () => {
    while (!stopped && next < res.length) {
      const r = res[next++];
      if (r.state !== "wait") continue;
      await load(r);
      if (!stopped) draw();
    }
  };
  draw();
  for (let i = 0; i < (typ === "vm" ? 1 : 3); i++) worker();
}

// restoreDisk brings one disk of a VM backup back and attaches it to a VM (see core/diskrestore.go).
async function restoreDisk(g, b, time, files) {
  const disks = files.map((f) => ({ drive: f.filename.replace(/^drive-|\.img\.fidx$/g, ""), size: f.size, file: f.filename }))
    .filter((d) => d.file.endsWith(".img.fidx") && /^(scsi|virtio|sata|ide)\d+$/.test(d.drive));
  if (!disks.length) { toast("In dieser Sicherung ist keine Disk zu finden.", "error"); return; }
  const all = disks.reduce((a, d) => a + d.size, 0);
  let vms = [];
  try {
    const gs = await GET("/api/guests");
    vms = gs.guests.filter((x) => x.cluster === g.cluster && x.type === "qemu" && !x.template && x.node).sort((a, b2) => a.vmid - b2.vmid);
  } catch (e) { toastErr(e); return; }
  if (!vms.length) { toast("In diesem Proxmox VE gibt es keine VM, an die die Disk kommen kann.", "error"); return; }
  const nodeOf = (id) => (vms.find((v) => String(v.vmid) === String(id)) || {}).node;
  formDialog({
    title: `Disk aus ${g.vmid} ${g.name} zurückholen`, button: "Disk zurückholen",
    text: `Stand vom <b>${gsT(time)}</b> aus ${esc(b.server_name)} / ${esc(b.store)}.`,
    fields: [
      { name: "drive", label: "Disk aus der Sicherung", type: "select", value: disks.length > 1 ? disks[1].drive : disks[0].drive, options: disks.map((d) => [d.drive, `${d.drive} – ${gsB(d.size)}`]) },
      { name: "target", label: "An VM hängen", type: "select", value: vms.some((v) => v.vmid === g.vmid) ? g.vmid : vms[0].vmid,
        options: vms.map((v) => [v.vmid, `${v.vmid} ${v.name} (${v.node}${v.status === "running" ? ", läuft" : ""})`]) },
      { name: "storage", label: "Speicher für die Disk", type: "select", wide: true, required: true, options: [["", "Lade …"]] },
      { type: "html", name: "how", wide: true, html: `<p class="pk-help">Proxmox VE holt aus einer Sicherung nur ganze VMs. Die Appliance spielt die Sicherung darum kurz unter einer freien ID auf dem Knoten der Ziel-VM zurück (alle ${disks.length} ${disks.length === 1 ? "Disk" : "Disks"}, ${gsB(all)}), hängt die gewählte Disk an die Ziel-VM und löscht den Rest wieder. Die Disk kommt <b>zusätzlich</b> an den nächsten freien Anschluss – an der VM wird nichts überschrieben, eine laufende VM sieht sie sofort.</p>` },
    ],
    onMount: async (d) => {
      const loadSt = async () => {
        const node = nodeOf(qs('[name="target"]', d).value);
        try {
          const r = await GET(`/api/pve/${g.cluster}/nodes/${enc(node)}/storages?content=images`);
          qs('[name="storage"]', d).innerHTML = r.storages.map((s2) => `<option value="${esc(s2.storage)}" ${s2.avail && s2.avail < all ? "disabled" : ""}>${esc(s2.storage)} auf ${esc(node)} (${gsB(s2.avail)} frei${s2.avail && s2.avail < all ? " – zu wenig" : ""})</option>`).join("");
        } catch (e) { showErrors(d, e); }
      };
      qs('[name="target"]', d).onchange = loadSt;
      await loadSt();
    },
    submit: async (v) => {
      const job = await POST("/api/restore/disk", { cluster: g.cluster, pbs: b.server, store: b.store, ns: b.ns || "", bid: g.vmid, time, drive: v.drive, target: Number(v.target), storage: v.storage });
      diskJobDialog(job);
    },
  });
}

function diskJobDialog(job) {
  let timer = null;
  const dlg = openDialog(dialogHTML({
    title: `Disk ${job.drive} wird zurückgeholt`,
    body: `<p class="pk-muted pk-break--any">Aus der Sicherung von ${esc(job.source)} vom ${gsT(job.time)} an VM ${int(job.target)} ${esc(job.target_name)} (${esc(job.node)}).</p><div class="pk-stack" data-body></div>`,
    foot: gsJobFoot,
  }), "pk-dialog--wide");
  dlg.addEventListener("close", () => clearTimeout(timer));
  const order = ["restore", "attach", "cleanup", "done"];
  const draw = (j) => {
    const at = j.phase === "error" ? -1 : order.indexOf(j.phase);
    const st = (i) => j.phase === "error" ? "" : at > i ? "done" : at === i ? "run" : "";
    qs("[data-bg]", dlg).hidden = j.phase === "done" || j.phase === "error";
    const pct = j.phase === "restore" && j.percent >= 0 ? `${Math.round(j.percent)} %${j.detail ? " · " + esc(j.detail) : ""}` : "";
    qs("[data-body]", dlg).innerHTML = `<ul class="pk-list pb-gs-steps">
        ${gsStep(st(0), `Sicherung als Hilfs-VM ${int(j.temp_id)} zurückspielen`, pct || `auf ${esc(j.storage)}`)}
        ${gsStep(st(1), `Disk an VM ${int(j.target)} hängen`, j.new_disk ? `als ${esc(j.new_disk)}` : "am nächsten freien Anschluss")}
        ${gsStep(st(2), `Hilfs-VM ${int(j.temp_id)} löschen`, "mit den übrigen Disks")}</ul>
      ${j.phase === "done" ? callout("green", `${j.drive} hängt jetzt als ${j.new_disk} an VM ${j.target} ${j.target_name}`, "In der VM einbinden: unter Linux mit <span class=\"pk-mono\">lsblk</span> suchen und einhängen, unter Windows in der Datenträgerverwaltung „Online“ schalten. Nicht mehr gebraucht? In Proxmox die Disk trennen und löschen.") : ""}
      ${j.note ? callout("yellow", "Hinweis", esc(j.note)) : ""}
      ${j.phase === "error" ? callout("red", "Nicht geklappt", esc(j.error)) : ""}`;
  };
  const poll = async () => {
    try {
      const j = await GET(`/api/restore/disk/${enc(job.id)}`);
      if (!dlg.open) return;
      draw(j);
      if (j.phase === "done" || j.phase === "error") return;
    } catch (e) { /* try again */ }
    timer = setTimeout(poll, 2000);
  };
  draw(job);
  timer = setTimeout(poll, 1000);
}

// proofDialog creates the proof of backup for a period and a choice of guests (opens the
// printable document in a new tab).
async function proofDialog() {
  let guests = [];
  try { guests = ((await GET("/api/guests")).guests || []).filter((g) => !g.template).sort((a, b) => a.vmid - b.vmid); } catch (e) { /* all */ }
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const now = new Date();
  const ranges = {
    month: [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 0)],
    quarter: [new Date(now.getFullYear(), now.getMonth() - 3, 1), new Date(now.getFullYear(), now.getMonth(), 0)],
    half: [new Date(now.getFullYear(), now.getMonth() - 6, 1), new Date(now.getFullYear(), now.getMonth(), 0)],
    year: [new Date(now.getFullYear(), 0, 1), now],
    days30: [new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30), now],
  };
  const list = `<fieldset class="pk-group"><legend class="pk-label">Server</legend>
    <div class="pb-gs-picklist">${guests.map((g) => `<label class="pk-check"><input type="checkbox" data-g="${g.type === "lxc" ? "ct" : "vm"}/${g.vmid}"><span class="pk-break--any">${g.vmid} ${esc(g.name)} <small>${guestKind(g.type)} · ${esc(g.cluster_name || "")}</small></span></label>`).join("") || '<span class="pk-muted pk-small">Keine Gäste gefunden.</span>'}</div></fieldset>`;
  formDialog({
    title: "Sicherungsnachweis", button: "Nachweis öffnen",
    text: "Für Versicherung, Prüfer oder Kunden: wann jeder Server gesichert wurde, wo die Sicherungen liegen und wann ein Restore-Test lief. Öffnet sich als druckbares Dokument (auch als PDF).",
    fields: [
      { name: "range", label: "Zeitraum", type: "select", value: "month", wide: true, options: [["month", "Letzter Monat"], ["quarter", "Letzte 3 Monate"], ["half", "Letzte 6 Monate"], ["days30", "Letzte 30 Tage"], ["year", "Dieses Jahr bis heute"], ["custom", "Eigener Zeitraum"]] },
      { name: "from", label: "Von", type: "date", value: iso(ranges.month[0]) },
      { name: "to", label: "Bis", type: "date", value: iso(ranges.month[1]) },
      { name: "for", label: "Für (optional)", value: "", wide: true, placeholder: "z. B. Muster GmbH" },
      { name: "which", type: "radio", label: "Welche Server?", value: "all", wide: true, options: [["all", "Alle", "Alle VMs und Container"], ["pick", "Auswahl", "Nur die angehakten"]] },
      { type: "html", name: "pick_box", wide: true, html: list },
    ],
    onMount: (d) => {
      const f = qs("form", d);
      const sync = () => {
        const v = formValues(f);
        if (v.range !== "custom") { qs('[name="from"]', d).value = iso(ranges[v.range][0]); qs('[name="to"]', d).value = iso(ranges[v.range][1]); }
        qs('[name="from"]', d).disabled = qs('[name="to"]', d).disabled = v.range !== "custom";
        qs('[data-field="pick_box"]', d).hidden = v.which !== "pick";
      };
      qs('[name="range"]', d).onchange = sync;
      qsa('[name="which"]', d).forEach((x) => x.onchange = sync);
      sync();
    },
    submit: async (v, d) => {
      const from = qs('[name="from"]', d).value, to = qs('[name="to"]', d).value;
      const bad = (k, msg) => Object.assign(new Error(msg), { fields: { [k]: msg } });
      if (!from || !to || from > to) throw bad("from", "Zeitraum prüfen: „Von“ muss vor „Bis“ liegen.");
      const picked = v.which === "pick" ? qsa("[data-g]", d).filter((x) => x.checked).map((x) => x.dataset.g) : [];
      if (v.which === "pick" && !picked.length) throw bad("pick_box", "Mindestens einen Server anhaken.");
      const q = new URLSearchParams({ from, to, for: v.for || "", guests: picked.join(",") });
      window.open("/api/proof?" + q.toString(), "_blank", "noopener");
    },
  });
}

// restoreWhole restores a whole guest, as a new one or over the original. Over the original
// the button turns red, the ID is typed and asked once more.
async function restoreWhole(g, typ, b, time) {
  const kind = typ === "ct" ? "Container" : "VM";
  const ids = new Set();
  let nodes = [g.node];
  try {
    const [gs, st] = await Promise.all([GET("/api/guests"), GET(`/api/pve/${g.cluster}/storages`)]);
    gs.guests.filter((x) => x.cluster === g.cluster).forEach((x) => ids.add(x.vmid));
    nodes = (st.nodes || []).map((n) => n.node);
  } catch (e) { /* keep defaults */ }
  let next = 900 + (g.vmid % 100);
  while (ids.has(next)) next++;
  const homeNode = g.node || nodes[0];
  formDialog({
    title: `${g.vmid} ${g.name} wiederherstellen`, button: "Wiederherstellen",
    text: `Stand vom <b>${gsT(time)}</b> aus ${esc(b.server_name)} / ${esc(b.store)}.`,
    fields: [
      { name: "mode", type: "radio", label: "Wie?", value: "new", options: [
        ["new", `Als neue${typ === "ct" ? "r Container" : " VM"}`, "Das Original bleibt unberührt – zum Prüfen oder Vergleichen."],
        ["replace", "Original ersetzen", `${g.vmid} ${g.name} wird mit dem Stand der Sicherung überschrieben.`]] },
      { name: "vmid", label: "Neue ID", type: "number", value: next, required: true },
      { name: "node", label: "Ziel-Knoten", type: "select", value: homeNode, options: nodes.map((n) => [n, n]) },
      { name: "storage", label: "Speicher für die Disks", type: "select", required: true, options: [["", "Lade …"]] },
      { name: "confirm", label: `Zur Bestätigung ${g.vmid} eintippen`, mono: true, required: true, hint: `Alles, was seit dem ${gsT(time)} in ${g.vmid} ${g.name} geändert wurde, geht verloren. ${kind} vorher in Proxmox herunterfahren.` },
      ...(typ === "vm" ? [{ name: "live", label: "Live-Restore: VM sofort starten, Daten im Hintergrund nachladen", type: "checkbox", wide: true, hint: "Die VM ist nach Sekunden da, ist aber langsam, bis alles zurückgeladen ist." }] : []),
      { name: "start", label: "Danach starten", type: "checkbox", value: false, wide: true, hint: "Bei einer Kopie neben dem Original: Vorsicht wegen gleicher IP und gleichem Namen." },
    ],
    onMount: async (d) => {
      const form = qs("form", d), sb = qs('button[type="submit"]', d);
      const show = () => {
        const v = formValues(form);
        qs('[data-field="vmid"]', d).hidden = v.mode !== "new";
        qs('[data-field="confirm"]', d).hidden = v.mode !== "replace";
        if (v.mode === "replace") qs('[name="node"]', d).value = homeNode;
        qs('[name="node"]', d).disabled = v.mode === "replace";
        sb.classList.toggle("pk-btn--red", v.mode === "replace"); // overwrites the original
        sb.textContent = v.mode === "replace" ? "Original ersetzen" : "Wiederherstellen";
      };
      qsa('[name="mode"]', d).forEach((r) => r.onchange = show);
      show();
      const loadSt = async () => {
        try {
          const r = await GET(`/api/pve/${g.cluster}/nodes/${enc(qs('[name="node"]', d).value)}/storages?content=${typ === "ct" ? "rootdir" : "images"}`);
          qs('[name="storage"]', d).innerHTML = r.storages.map((s2) => `<option value="${esc(s2.storage)}">${esc(s2.storage)} (${gsB(s2.avail)} frei)</option>`).join("");
        } catch (e) { showErrors(d, e); }
      };
      qs('[name="node"]', d).onchange = loadSt;
      await loadSt();
    },
    submit: async (v) => {
      const replace = v.mode === "replace";
      if (replace && !(await confirmDialog({ title: `${g.vmid} ${g.name} wirklich ersetzen?`, text: `Der aktuelle Stand wird durch die Sicherung vom ${gsT(time)} ersetzt. Das lässt sich nicht rückgängig machen.`, button: "Ersetzen" }))) return false;
      const r = await POST("/api/restore", { cluster: g.cluster, node: replace ? homeNode : v.node, pbs: b.server, store: b.store, ns: b.ns || "", type: typ, bid: String(g.vmid), time,
        vmid: Number(v.vmid), storage: v.storage, start: v.start, live: !!v.live, replace, confirm: v.confirm });
      showTask(r.source, r.upid, replace ? `${g.vmid} wird ersetzt` : `Wiederherstellung als ${v.vmid}`);
    },
  });
}

// ---------- Restore-Tests ----------
const RT_STATUS = { ok: ["Erfolgreich", "green"], warning: ["Hinweis", "yellow"], error: ["Fehler", "red"], skipped: ["Übersprungen", "yellow"],
  running: ["Wird ausgeführt", "blue"], pending: ["Wartet", ""], cancelled: ["Abgebrochen", "yellow"] };
const rtPill = (st) => { const [l, t] = RT_STATUS[st] || [st, ""]; return pill(l, t, false, st === "running"); };
const rtNext = (t) => `${new Date(t * 1000).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })} ${new Date(t * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`;

// rtHistory lists the finished runs, one line each; what went wrong is named with its server and
// cut off after two lines (the click on the row shows everything).
function rtHistory(runs) {
  if (!runs.length) return `<div class="pk-pad">${empty("Noch kein Testlauf", "Hier steht jeder Lauf eines Plans mit seinem Ergebnis und dem Bericht.", "", "list")}</div>`;
  return tableWrap(sortTh("Zeit") + sortTh("Plan") + sortTh("Ergebnis") + sortTh("Erfolgreich", "pk-table__num pk-col-800") + th("Auffällig") + sortTh("Dauer", "pk-table__num pk-col-1280") + sortTh("Gestartet von", "pk-col-1440") + gsActs,
    runs.map((x) => {
      const res = x.results || [], ok = res.filter((y) => y.status === "ok").length;
      const odd = [["error", "Fehler"], ["warning", "Hinweis"], ["skipped", "Übersprungen"]].map(([st, l]) => [st, l, res.filter((y) => y.status === st).map((y) => `${y.vmid} ${y.name}`)]).filter((y) => y[2].length);
      const text = [x.error, ...odd.map(([st, l, g]) => (st === x.status ? "" : l + ": ") + g.join(", "))].filter(Boolean).join(" · ");
      const okText = res.length ? `${ok} von ${res.length}` : "—", dur = fmtDur(x.start, x.end) || "—";
      return `<tr class="pb-rowlink" data-show="${esc(x.id)}"><td data-value="${int(x.start)}"><button class="pk-link pk-nowrap" type="button" aria-label="${esc(`Lauf vom ${gsT(x.start)}: Einzelheiten zeigen`)}">${gsT(x.start)}</button></td>
        <td data-label="Plan" class="pk-break--any">${esc(x.plan_name)}<small class="pk-alt-1280">Dauer ${dur}</small><small class="pk-alt-1440">von ${esc(x.by)}</small></td>
        <td data-label="Ergebnis">${rtPill(x.status)}<small class="pk-alt-800">${okText} erfolgreich</small></td>
        <td data-label="Erfolgreich" class="pk-table__num pk-col-800">${okText}</td>
        <td data-label="Auffällig" class="pk-break--any${x.error || odd.some((y) => y[0] === "error") ? " pb-bad" : ""}">${text ? `<span class="pb-clamp" data-pk-tip="${esc(text)}">${esc(text)}</span>` : NONE}</td>
        <td data-label="Dauer" class="pk-table__num pk-col-1280">${dur}</td><td data-label="Gestartet von" class="pk-col-1440 pk-break--any">${esc(x.by)}</td>
        <td class="pk-table__act"><a class="pk-iconbtn" href="/api/restoretests/report?run=${enc(x.id)}" target="_blank" rel="noopener" ${gsTip("Bericht öffnen", `Bericht vom ${gsT(x.start)} öffnen`)} data-noshow>${icon("list")}</a></td></tr>`;
    }).join(""), "", 'data-table="rt-history"');
}

PAGES["/restoretests"] = async (el, token) => {
  await loadConn();
  const paint = (r) => {
    const plans = r.plans || [], runs = r.runs || [], act = r.active, kept = r.kept || {};
    const cl = (id) => (state.clusters.find((c) => c.id === id) || {}).name || id;
    const testedOn = (p) => `${esc(cl(p.cluster))} · ${esc(p.node)}`, testedSub = (p) => `Disks auf ${esc(p.storage)} · ${p.network === "bridge" ? "Netzwerk " + esc(rtNetText(p)) : "Netzwerk getrennt"}${p.keep ? " · bleiben stehen" : ""}`;
    const choice = (p) => p.select === "all" ? "alle Server" : (p.select === "include" ? "nur " : "alle außer ") + esc(p.vmids);
    el.innerHTML = pageHead("Restore-Tests", "Spielt regelmäßig die neueste Sicherung jedes Servers testweise zurück, startet sie abgeschottet vom Netzwerk, prüft ob das System hochkommt und löscht sie wieder – oder lässt sie als Testsystem stehen. So weißt du, dass die Sicherungen im Ernstfall funktionieren.",
      can("admin") ? `<button class="pk-btn" type="button" data-add>${icon("plus")} Plan anlegen</button>` : "") +
      (act ? `<section class="pk-panel pk-panel--flush">${gsHead(`Wird ausgeführt: ${act.plan_name}`, `gestartet ${fmtTime(act.start)} von ${esc(act.by)}`,
        can("operator") ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-cancel>${icon("stop")} Test abbrechen</button>` : "")}${rtTable(act, true)}</section>` : "") +
      `<section class="pk-panel pk-panel--flush">${gsHead("Pläne")}
        ${plans.length ? tableWrap(sortTh("Plan") + sortTh("Quelle", "pk-col-800") + sortTh("Getestet auf", "pk-col-1280") + th("Zeitplan") + th("Auswahl", "pk-col-1440") + gsActs,
          plans.map((p) => `<tr${p.enabled ? "" : ' class="pk-table__off"'}><td class="pk-break--any"><b>${esc(p.name)}</b>${p.enabled ? "" : "<small>Zeitplan aus</small>"}<small class="pk-alt-800">${esc(serverName(p.pbs))} / ${esc(p.store)}</small><small class="pk-alt-1280">auf ${testedOn(p)}</small><small class="pk-alt-1440">${choice(p)}</small></td>
          <td data-label="Quelle" class="pk-col-800 pk-break--any">${esc(serverName(p.pbs))} / <b>${esc(p.store)}</b></td>
          <td data-label="Getestet auf" class="pk-col-1280 pk-break--any">${testedOn(p)}<small>${testedSub(p)}</small></td>
          <td data-label="Zeitplan">${esc(p.schedule_text || "—")}${!p.enabled ? `<small>Zeitplan aus – nur „Jetzt testen“</small>` : (p.next || []).length ? `<small>Nächste Tests:</small><span class="pb-gs-tags">${p.next.slice(0, 3).map((t) => `<span class="pk-tag">${esc(rtNext(t))}</span>`).join("")}</span>` : ""}</td>
          <td data-label="Auswahl" class="pk-col-1440 pk-break--any">${choice(p)}</td>
          <td class="pk-table__act">${can("operator") ? `<button class="pk-iconbtn" type="button" data-runplan="${esc(p.id)}" ${act ? `aria-disabled="true" ${gsTip("Es läuft gerade ein Test", `${p.name}: es läuft gerade ein Test`)}` : gsTip("Jetzt testen", `${p.name} jetzt testen`)}>${icon("play")}</button>` : ""}${can("admin") ? `<button class="pk-iconbtn" type="button" data-edit="${esc(p.id)}" ${gsTip("Bearbeiten", `${p.name} bearbeiten`)}>${icon("pencil")}</button>
            <button class="pk-iconbtn pk-iconbtn--red" type="button" data-del="${esc(p.id)}" ${gsTip("Löschen", `${p.name} löschen`)}>${icon("trash")}</button>` : ""}</td></tr>`).join(""), "", 'data-table="rt-plans"')
        : `<div class="pk-pad">${empty("Noch kein Plan", "Zum Beispiel: jeden Samstag um 02:00 alle Server aus dem Hauptspeicher auf pve1 testen.", can("admin") ? `<button class="pk-btn" type="button" data-add>${icon("plus")} Plan anlegen</button>` : "", "shield")}</div>`}</section>
      ${keptPanels(plans, kept, cl)}
      <section class="pk-panel pk-panel--flush">${gsHead("Verlauf")}${rtHistory(runs.filter((x) => x.status !== "running"))}</section>
      ${callout("", "So bleibt der Test vom Betrieb getrennt", "Jeder Server wird unter einer freien Test-ID (ab 990000) mit neuen MAC-Adressen wiederhergestellt. Vor dem Start werden die Netzwerkkarten getrennt, durchgereichte PCI- und USB-Geräte, Bind-Mounts und eingelegte ISOs entfernt, CPU und RAM begrenzt und der Autostart abgeschaltet. Vorher prüft die Appliance, ob Platz und Arbeitsspeicher reichen – sonst wird der Server übersprungen. Nach dem Test wird alles gelöscht, auch ein Speicher, den die Appliance nur für den Test in Proxmox VE eingetragen hat; Reste eines abgebrochenen Laufs räumt der nächste Lauf weg. Ein Plan kann die Gäste stattdessen als Testsystem stehen lassen – wahlweise an einer eigenen Bridge oder einem eigenen VLAN; dann ersetzt jeder Lauf sie durch frische Kopien.")}`;
    qsa("[data-add]", el).forEach((b) => b.onclick = () => rtPlanForm(null, draw));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => rtPlanForm(plans.find((p) => p.id === b.dataset.edit), draw));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const p = plans.find((x) => x.id === b.dataset.del);
      const n = (kept[p.id] || []).length;
      if (await confirmDialog({ title: `Plan „${p.name}“ löschen?`, text: `Der Verlauf bleibt erhalten.${n ? ` Die ${n === 1 ? "behaltene Test-VM wird" : n + " behaltenen Test-Gäste werden"} in Proxmox VE ebenfalls gelöscht.` : ""}`, button: "Löschen" }))
        run(b, async () => { await DEL(`/api/restoretests/${p.id}`); await draw(); }, "Gelöscht.");
    });
    qsa("[data-delkept]", el).forEach((b) => b.onclick = async () => {
      const p = plans.find((x) => x.id === b.dataset.delkept), list = kept[p.id] || [];
      if (await confirmDialog({ title: "Behaltene Test-Gäste löschen?", text: `${list.map((k) => `${k.vmid} ${esc(k.name)}`).join(", ")} ${list.length === 1 ? "wird" : "werden"} in Proxmox VE gestoppt und mit ihren Disks gelöscht. Der nächste Lauf von „${esc(p.name)}“ legt neue an.`, button: "Löschen" }))
        run(b, async () => {
          await POST(`/api/restoretests/${p.id}/kept/delete`);
          // deleting runs in the background: wait until the guests are gone (at most a minute)
          for (let i = 0; i < 20 && token === pageToken; i++) {
            await sleep(3000);
            if (!((await GET("/api/restoretests")).kept || {})[p.id]?.length) break;
          }
          await draw();
        }, "Test-Gäste gelöscht.");
    });
    qsa("[data-runplan]", el).forEach((b) => b.onclick = async () => {
      if (b.getAttribute("aria-disabled") === "true") return;
      if (await confirmDialog({ title: "Restore-Test jetzt starten?", text: "Die Server werden nacheinander auf dem gewählten Knoten wiederhergestellt und gestartet. Das belastet Speicher und Netzwerk – am besten außerhalb der Arbeitszeit.", button: "Starten", tone: "blue" }))
        run(b, async () => { await POST(`/api/restoretests/${b.dataset.runplan}/run`); await draw(); }, "Restore-Test gestartet.");
    });
    // stopping is no delete: blue, and the button does not repeat "Abbrechen" of the question
    const cb = qs("[data-cancel]", el);
    if (cb) cb.onclick = async () => { if (await confirmDialog({ title: "Test abbrechen?", text: "Der gerade getestete Server wird noch aufgeräumt.", button: "Test beenden", tone: "blue" })) run(cb, () => POST("/api/restoretests/cancel"), "Wird abgebrochen …"); };
    qsa("[data-noshow]", el).forEach((a) => a.onclick = (e) => e.stopPropagation());
    qsa("[data-show]", el).forEach((row) => row.onclick = (e) => {
      if (e.target.closest("a") || String(getSelection())) return;
      const x = runs.find((y) => y.id === row.dataset.show);
      openDialog(dialogHTML({
        title: `${x.plan_name} · ${gsT(x.start)}`,
        body: `<div class="pk-actions">${rtPill(x.status)}<span class="pk-muted">${x.end ? "Dauer " + fmtDur(x.start, x.end) + " · " : ""}gestartet von ${esc(x.by)}</span></div>${x.error ? callout("red", "Fehler", esc(x.error)) : ""}<div class="pb-boxed">${rtTable(x, false)}</div>`,
        foot: `<div class="pk-actions pb-foot-left"><a class="pk-btn pk-btn--plain" href="/api/restoretests/report?run=${enc(x.id)}&download=1">${icon("download")} Herunterladen</a><a class="pk-btn pk-btn--plain" href="/api/restoretests/report?run=${enc(x.id)}" target="_blank" rel="noopener">${icon("list")} Bericht öffnen</a></div><button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>`,
      }), "pk-dialog--wide pb-dialog--xl");
    });
    if (act) kickRunning();
  };
  const draw = async () => {
    const r = await GET("/api/restoretests");
    if (token !== pageToken) return false;
    keepView(el, () => paint(r));
    return !!r.active;
  };
  el.innerHTML = pageHead("Restore-Tests") + loadingPanel();
  let active = await draw();
  const loop = async () => { active = await draw(); };
  every(5000, token, async () => { if (active || Math.random() < 0.2) await loop(); });
};

// rtNetText: "vmbr1" or "vmbr1, VLAN 20".
const rtNetText = (p) => p.bridge + (p.vlan ? ", VLAN " + p.vlan : "");

// keptPanels lists the test guests plans left standing (a test system), one panel per plan.
function keptPanels(plans, kept, cl) {
  return plans.filter((p) => (kept[p.id] || []).length).map((p) => `<section class="pk-panel pk-panel--flush">${gsHead(`Testsystem: ${p.name}`,
      `Diese Test-Gäste bleiben auf ${esc(cl(p.cluster))} · ${esc(p.node)} stehen, bis der nächste Lauf sie durch frische Kopien ersetzt. Sie haben dieselben IP-Adressen wie die Originale. Sicherungsjobs mit „Alle“ sichern sie nicht mit – die Appliance trägt sie dort als Ausnahme ein.`,
      can("admin") ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-delkept="${esc(p.id)}">${icon("trash")} Alle löschen</button>` : "")}
    ${tableWrap(sortTh("Test-Gast") + sortTh("Kopie von", "pk-col-800") + sortTh("Sicherung vom", "pk-col-1280") + th("Netzwerk", "pk-col-1440") + th("Test"),
      kept[p.id].map((k) => {
        const orig = `${esc(k.orig.split("/")[1])} ${esc(k.orig_name || "")}`;
        return `<tr><td class="pk-break--any">${gsKind(k.type)} <b>${int(k.vmid)} ${esc(k.name)}</b><small>${k.running ? '<span class="pk-state pk-state--green">lief nach dem Test weiter</span>' : '<span class="pk-state">nach dem Test ausgeschaltet</span>'}</small><small class="pk-alt-800">Kopie von ${orig}</small><small class="pk-alt-1280">Sicherung vom ${gsT(k.backup)}</small><small class="pk-alt-1440">${esc(k.network)}</small></td>
      <td data-label="Kopie von" class="pk-col-800 pk-break--any">${orig}</td>
      <td data-label="Sicherung vom" class="pk-col-1280" data-value="${int(k.backup)}"><span class="pk-nowrap">${gsT(k.backup)}</span><small>zurückgespielt ${fmtAgo(k.restored)}</small></td>
      <td data-label="Netzwerk" class="pk-col-1440 pk-break--any">${esc(k.network)}</td>
      <td data-label="Test">${rtPill(k.status)}</td></tr>`;
      }).join(""), "", `data-table="kept-${esc(p.id)}"`)}</section>`).join("");
}

// rtTable lists the servers of a test run; live: the run on the page (no pictures yet).
function rtTable(x, live) {
  const shot = (r) => `/api/restoretests/screenshot?run=${enc(x.id)}&file=${enc(r.screenshot)}`;
  return tableWrap(th("Server") + th("Status") + th("Sicherung vom", "pk-col-800") + th("Dauer", "pk-col-1280") + th("Ergebnis") + (live ? "" : th("Bild", "pk-col-1280")),
    (x.results || []).map((r) => {
      const dur = [r.restore_secs ? "Restore " + fmtSecs(r.restore_secs) : "", r.boot_secs ? "Start " + fmtSecs(r.boot_secs) : ""].filter(Boolean);
      return `<tr><td class="pk-break--any">${gsKind(r.type)} <b>${esc(r.vmid)} ${esc(r.name || "")}</b>${r.test_id ? `<small>Test-ID ${int(r.test_id)}${r.disk_bytes ? " · " + gsB(r.disk_bytes) : ""}</small>` : ""}<small class="pk-alt-800">Sicherung vom ${gsT(r.backup_time)}</small>${dur.length ? `<small class="pk-alt-1280">${dur.join(" · ")}</small>` : ""}</td>
      <td data-label="Status">${rtPill(r.status)}${r.phase ? `<small>${esc(r.phase)} …</small>` : ""}</td>
      <td data-label="Sicherung vom" class="pk-col-800 pk-nowrap">${gsT(r.backup_time)}</td>
      <td data-label="Dauer" class="pk-col-1280">${dur.map((t) => `<span class="pk-nowrap">${t}</span>`).join("<br>") || NONE}</td>
      <td data-label="Ergebnis" class="pk-break--any"><span${r.status === "error" ? ' class="pb-bad"' : ""}>${esc(r.info || "")}</span>${can("admin") && /braucht die Prüfung den SSH-Zugang/.test(r.info || "") ? ` <a href="/hosts?ssh=${enc(x.cluster || "")}" data-go>SSH-Zugang einrichten</a>` : ""}${r.hostname ? `<small>Hostname ${esc(r.hostname)}</small>` : ""}
        ${(r.services || []).length ? `<small class="pb-gs-tags">Dienste: ${r.services.map((s) => pill(`${s.port} ${s.ok ? "lauscht" : "lauscht nicht"}`, s.ok ? "green" : "red")).join("")}</small>` : ""}${(r.open_ports || []).length ? `<small>Offen waren: ${r.open_ports.map(int).join(", ")}</small>` : ""}${r.notes ? `<small>Isoliert: ${esc(r.notes)}</small>` : ""}
        ${!live && r.screenshot ? `<small class="pk-alt-1280"><a href="${shot(r)}" target="_blank" rel="noopener">Bildschirmfoto öffnen</a></small>` : ""}</td>
      ${live ? "" : `<td data-label="Bild" class="pk-col-1280">${r.screenshot ? `<a href="${shot(r)}" target="_blank" rel="noopener"><img class="pb-shot" src="${shot(r)}" alt="Bildschirmfoto ${esc(r.vmid)}"></a>` : NONE}</td>`}</tr>`;
    }).join("") || `<tr><td colspan="6" class="pk-muted">Noch keine Server.</td></tr>`);
}

function rtPlanForm(p, done, preset = {}) {
  const edit = !!p;
  p = p || { ...{ enabled: true, select: "all", weekdays: [6], time: "02:00", max_cores: 4, max_memory: 8192, boot_wait: 180, time_limit: 240, id_base: 990000, cluster: state.clusters[0]?.id, pbs: state.servers[0]?.id }, ...preset };
  let pick;
  // The ports to check, by guest ID, as typed ("100: 443, 3306" per line in the plan). Entries of
  // guests the plan does not test stay until the dialog closes, but are not saved.
  const ports = new Map();
  (p.services || "").split("\n").forEach((l) => {
    const m = l.match(/^\s*(\d+)\s*:\s*(.+?)\s*$/);
    if (m) ports.set(m[1], [ports.get(m[1]), m[2]].filter(Boolean).join(", "));
  });
  const tested = (sel, id) => sel === "all" || pick.has(id) === (sel === "include");
  // MISSING BLOCK (heading of a part of a long form): .pb-gs-formhead in proxbackup.css.
  const head = (text, hint = "") => ({ type: "html", wide: true, html: `<h3 class="pb-gs-formhead">${esc(text)}</h3>${hint ? `<p class="pk-help">${esc(hint)}</p>` : ""}` });
  formDialog({
    title: edit ? `Plan „${p.name}“ bearbeiten` : "Restore-Test-Plan anlegen",
    fields: [
      { name: "name", label: "Name", value: p.name, required: true, placeholder: "Wöchentlicher Test", wide: true },
      head("Was wird getestet?"),
      { name: "pbs", label: "Backup-Server", type: "select", value: p.pbs, options: state.servers.map((x) => [x.id, x.name]) },
      { name: "store", label: "Datastore", type: "select", required: true, options: [["", "Lade …"]], hint: "Auch USB-Platten: Sie werden für den Test eingehängt und danach wieder ausgehängt." },
      { name: "select", type: "radio", label: "Server", value: p.select, options: [["all", "Alle", "Jeweils die neueste Sicherung"], ["include", "Nur …", "Nur die Auswahl"], ["exclude", "Alle außer …", "Auswahl auslassen"]] },
      { type: "html", wide: true, html: guestPickHTML("Name oder ID"), name: "vmids" },
      head("Wo wird getestet?", "Am besten ein Knoten und Speicher mit genug freiem Platz, nicht der Speicher der Produktiv-VMs, wenn er knapp ist."),
      { name: "cluster", label: "Proxmox VE", type: "select", value: p.cluster, options: state.clusters.map((x) => [x.id, x.name]) },
      { name: "node", label: "Knoten", type: "select", required: true, options: [["", "Lade …"]] },
      { name: "storage", label: "Speicher für die Test-Disks", type: "select", required: true, options: [["", "Lade …"]] },
      head("Wann?"),
      { name: "repeat", type: "radio", label: "Rhythmus", value: p.repeat || "weekly", options: [["weekly", "Wöchentlich", "An bestimmten Wochentagen, auch alle 2–4 Wochen"], ["monthly", "Monatlich", "Z. B. erster oder letzter Sonntag, auch alle 2, 3 oder 6 Monate"]] },
      { type: "html", wide: true, name: "weekdays", html: `<span class="pk-label">Wochentage</span>${dayPick(p.weekdays, "data-wd")}` },
      { name: "every_weeks", label: "Wie oft", type: "select", value: p.every_weeks || 1, options: [[1, "jede Woche"], [2, "alle 2 Wochen"], [3, "alle 3 Wochen"], [4, "alle 4 Wochen"]] },
      { name: "start_date", label: "Gezählt ab", type: "date", value: p.start_date || new Date().toISOString().slice(0, 10), hint: "Die Woche dieses Datums ist eine Test-Woche." },
      { name: "month_mode", type: "radio", label: "An welchem Tag?", value: p.month_mode || "weekday", options: [["weekday", "Wochentag", "z. B. der erste oder letzte Sonntag"], ["day", "Datum", "z. B. der 15. oder der Monatsletzte"]] },
      { name: "month_week", label: "Der …", type: "select", value: p.month_week || "1", options: [["1", "erste"], ["2", "zweite"], ["3", "dritte"], ["4", "vierte"], ["last", "letzte"]] },
      { name: "month_weekday", label: "Wochentag", type: "select", value: p.month_weekday || 7, options: dayOptions() },
      { name: "month_day", label: "Tag im Monat", type: "select", value: p.month_day || 1, options: [...Array(30).keys()].map((i) => [i + 1, `${i + 1}.`]).concat([[31, "letzter Tag"]]) },
      { name: "every_months", label: "Wie oft", type: "select", value: p.every_months || 1, options: [[1, "jeden Monat"], [2, "alle 2 Monate"], [3, "alle 3 Monate (Quartal)"], [4, "alle 4 Monate"], [6, "alle 6 Monate"], [12, "einmal im Jahr"]] },
      { name: "start_month", label: "Beginnend im", type: "select", value: p.start_month || (new Date().getMonth() + 1), options: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"].map((m, i) => [i + 1, m]) },
      { name: "time", label: "Uhrzeit", type: "time", value: p.time },
      { type: "html", wide: true, name: "sched_preview", html: `<div class="pb-sched" data-sched role="status"></div>` },
      { name: "enabled", label: "Zeitplan aktiv", type: "checkbox", value: p.enabled },
      head("Dienste prüfen"),
      { name: "ports", label: "Ports prüfen", type: "checkbox", value: !!p.services, wide: true, hint: "Schaut nach dem Start im Test-Gast nach, ob die Dienste laufen, z. B. 443 für einen Webserver. Ohne Haken wird nur der Start geprüft." },
      { type: "html", wide: true, name: "services", html: `<span class="pk-label">Ports je Server <span class="pk-muted pk-small" data-pcount></span></span>
        <p class="pk-help">Mehrere Ports mit Komma trennen. Server ohne Ports werden nur gestartet, nicht geprüft. VMs brauchen den Gast-Agenten, Container den SSH-Zugang zu den Knoten (unter Proxmox-VE-Hosts einzurichten, auch ohne Host-Sicherung).</p>
        <div class="pb-ports" data-plist></div>` },
      { name: "service_wait", label: "Höchstens auf Dienste warten (Min.)", type: "number", min: 1, max: 60, value: p.service_wait || 5, wide: true, hint: "Der Test geht weiter, sobald alle Ports lauschen (TCP). Domain-Controller mit mehreren Partnern brauchen ohne Netzwerk oft 20 Minuten, bis DNS startet." },
      head("Grenzen"),
      { name: "max_cores", label: "Höchstens CPU-Kerne", type: "number", min: 0, value: p.max_cores, hint: "0 = wie das Original" },
      { name: "max_memory", label: "Höchstens RAM (MiB)", type: "number", min: 0, value: p.max_memory, hint: "0 = wie das Original" },
      { name: "boot_wait", label: "Wartezeit nach dem Start (s)", type: "number", min: 30, value: p.boot_wait, hint: "Bis zum Screenshot; mit Gast-Agent endet sie früher." },
      { name: "time_limit", label: "Zeitlimit je Restore (Min.)", type: "number", min: 1, value: p.time_limit },
      { name: "id_base", label: "Test-IDs ab", type: "number", min: 100, value: p.id_base, mono: true },
      head("Netzwerk der Test-Gäste"),
      { name: "network", type: "radio", label: "Netzwerkkarten", value: p.network || "", wide: true, options: [["", "Getrennt", "Ohne Verbindung – der sichere Standard"], ["bridge", "Mit einem Netz verbinden", "Eine Bridge, z. B. ein eigenes Testnetz"]] },
      { name: "bridge", label: "Bridge", type: "select", options: [["", "Lade …"]] },
      { name: "vlan", label: "VLAN (optional)", type: "number", min: 1, max: 4094, value: p.vlan || "", placeholder: "ohne" },
      { type: "html", wide: true, name: "net_warn", html: callout("yellow", "Nur ein vom Betrieb getrenntes Netz", "Die Test-Gäste bekommen neue MAC-Adressen, haben aber dieselben IP-Adressen und Rechnernamen wie die Originale. Wähle eine eigene Bridge ohne Verbindung zum Produktivnetz oder ein eigenes VLAN. Dieselbe Bridge mit demselben VLAN wie beim Original lässt die Appliance getrennt.") },
      head("Nach dem Test"),
      { name: "keep", label: "Test-Gäste stehen lassen (Testsystem)", type: "checkbox", value: p.keep, wide: true,
        hint: "Die zurückgespielten Gäste bleiben auf dem Knoten und lassen sich dort ausprobieren. Der nächste Lauf ersetzt sie durch frische Kopien der neuesten Sicherung; Gäste, die der Plan nicht mehr testet, werden gelöscht. Aus Sicherungsjobs mit „Alle“ nimmt die Appliance sie aus." },
      { name: "keep_running", label: "Eingeschaltet lassen", type: "checkbox", value: p.keep_running, wide: true, hint: "Sonst werden sie nach dem Test heruntergefahren." },
      { name: "keep_failed", label: "Fehlgeschlagene Test-VMs zur Untersuchung behalten (bis zum nächsten Lauf)", type: "checkbox", value: p.keep_failed, wide: true },
    ],
    onMount: async (d) => {
      const form = qs("form", d);
      const schedValues = () => {
        const v = formValues(form);
        const out = { repeat: v.repeat, time: v.time, weekdays: pickedDays(d),
          every_weeks: Number(v.every_weeks), start_date: v.start_date, month_mode: v.month_mode, month_week: v.month_week,
          month_weekday: Number(v.month_weekday), month_day: Number(v.month_day), every_months: Number(v.every_months), start_month: Number(v.start_month) };
        return out;
      };
      // The guests to choose from: those with backups on the datastore. A USB disk that is not
      // plugged in or not mounted cannot be read – then all guests of Proxmox VE.
      let listed = "", guests = null, guestNote = "Lade …", missing = "", drawn = "";
      // One line per tested guest with a field for its ports. Drawn again only when the guests
      // change: the fields must not be replaced while someone types.
      const portCount = () => {
        const n = qsa("[data-ports]", d).filter((i) => i.value.trim()).length, all = qsa("[data-ports]", d).length;
        qs("[data-pcount]", d).textContent = all ? `· ${n} von ${all} mit Ports` : "";
      };
      const drawPorts = () => {
        const v = formValues(form), box = qs("[data-plist]", d);
        if (!v.ports) return;
        let list = [];
        if (guests) {
          const seen = new Set(guests.map((g) => String(g.vmid)));
          const more = v.select === "include" ? pick.value().split(",").filter(Boolean) : [...ports.keys()];
          list = guests.concat(more.filter((id) => !seen.has(id)).map((id) => ({ vmid: id, name: "", sub: missing }))).filter((g) => tested(v.select, g.vmid));
        }
        const key = guests ? JSON.stringify(list) : guestNote;
        if (key === drawn) return;
        drawn = key;
        box.innerHTML = list.map((g) => `<div class="pb-port" data-field="port-${esc(g.vmid)}"><label class="pk-break--any" for="port-${esc(g.vmid)}">${esc(g.vmid)} ${esc(g.name)} <small>${g.type ? guestKind(g.type) : esc(g.sub)}</small></label>
          <input type="text" class="pk-input pk-mono" id="port-${esc(g.vmid)}" data-ports="${esc(g.vmid)}" value="${esc(ports.get(String(g.vmid)) || "")}" placeholder="keine Prüfung" autocomplete="off"><span class="pk-error" data-error="port-${esc(g.vmid)}" hidden></span></div>`).join("") ||
          `<p class="pk-muted pk-small">${esc(!guests ? guestNote : v.select === "include" && !pick.value() ? "Oben unter „Server“ erst die VMs und Container wählen." : "Keine Server zum Testen.")}</p>`;
        qsa("[data-ports]", box).forEach((i) => i.addEventListener("input", () => { ports.set(i.dataset.ports, i.value); portCount(); }));
        portCount();
      };
      // The guests to choose from: those with backups on the datastore. A USB disk that is not
      // plugged in or not mounted cannot be read – then all guests of Proxmox VE.
      pick = guestPick(d, p.vmids, drawPorts);
      const noGuests = (text) => { guests = null; guestNote = text; pick.note(text); drawPorts(); };
      const loadGuests = async () => {
        const v = formValues(form), key = v.pbs + "/" + v.store;
        if ((v.select === "all" && !v.ports) || key === listed) return;
        if (!v.store) { listed = ""; noGuests("Zuerst den Datastore wählen."); return; }
        listed = key;
        noGuests("Lade …");
        const uniq = (list) => [...new Map(list.map((g) => [g.vmid, g])).values()].sort((a, b) => a.vmid - b.vmid);
        let rows, hint = "", miss = "keine Sicherung in diesem Datastore";
        try {
          const g = (await GET(`/api/restore/source?pbs=${enc(v.pbs)}&store=${enc(v.store)}`)).guests.sort((a, b) => a.last_backup - b.last_backup);
          rows = uniq(g).map((x) => ({ vmid: x.vmid, name: x.name || "", type: x.type, sub: `zuletzt ${gsT(x.last_backup)}${x.exists ? "" : " · gibt es nicht mehr"}` }));
          if (!rows.length) hint = "In diesem Datastore liegt noch keine Sicherung.";
        } catch (e) {
          try {
            rows = uniq((await GET("/api/guests")).guests).map((x) => ({ vmid: x.vmid, name: x.name || "", type: x.type, sub: x.node || "" }));
            miss = "in Proxmox VE nicht gefunden";
            hint = "Der Datastore ist gerade nicht lesbar. Zur Wahl stehen deshalb alle Gäste aus Proxmox VE; getestet wird nur, wovon dort eine Sicherung liegt.";
          } catch (e2) { if (listed === key) { listed = ""; noGuests(e2.message); } return; }
        }
        if (listed !== key) return;
        guests = rows; missing = miss;
        pick.set(rows, miss, hint);
        drawPorts();
      };
      let pv = 0;
      const preview = async () => {
        const n = ++pv;
        try {
          const r = await POST("/api/restoretests/schedule", schedValues());
          if (n !== pv) return;
          const next = (r.next || []).map((t) => new Date(t * 1000).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }));
          qs("[data-sched]", d).innerHTML = `<b>${esc(r.text)}</b>${next.length ? `<small>Nächste Termine: ${next.map(esc).join(" · ")}</small>` : `<small>Noch kein Termin – Wochentage und Uhrzeit wählen.</small>`}`;
        } catch (e) { /* keep */ }
      };
      const show = () => {
        const v = formValues(form);
        qs('[data-field="vmids"]', d).hidden = v.select === "all";
        const weekly = v.repeat !== "monthly", byDay = v.month_mode === "day";
        ["weekdays", "every_weeks"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = !weekly; });
        qs('[data-field="start_date"]', d).hidden = !weekly || Number(v.every_weeks) <= 1;
        ["month_mode", "every_months"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = weekly; });
        qs('[data-field="start_month"]', d).hidden = weekly || Number(v.every_months) <= 1;
        ["month_week", "month_weekday"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = weekly || byDay; });
        qs('[data-field="month_day"]', d).hidden = weekly || !byDay;
        ["bridge", "vlan", "net_warn"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = v.network !== "bridge"; });
        qs('[data-field="keep_running"]', d).hidden = !v.keep;
        qs('[data-field="keep_failed"]', d).hidden = !!v.keep;
        ["services", "service_wait"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = !v.ports; });
        loadGuests();
        drawPorts();
        preview();
      };
      form.addEventListener("change", show);
      show();
      const fillStore = async (val) => { await fillStores(qs('[name="store"]', d), qs('[name="pbs"]', d).value, { value: val }); await loadGuests(); };
      const fillStorage = async (val) => {
        const sel = qs('[name="storage"]', d);
        try {
          const r = await GET(`/api/pve/${qs('[name="cluster"]', d).value}/nodes/${enc(qs('[name="node"]', d).value)}/storages?content=images`);
          sel.innerHTML = r.storages.map((x) => `<option value="${esc(x.storage)}" ${x.storage === val ? "selected" : ""}>${esc(x.storage)} (${gsB(x.avail)} frei)</option>`).join("");
        } catch (e) { sel.innerHTML = ""; }
      };
      const fillBridges = async (val) => {
        const sel = qs('[name="bridge"]', d);
        try {
          const r = await GET(`/api/pve/${qs('[name="cluster"]', d).value}/nodes/${enc(qs('[name="node"]', d).value)}/bridges`);
          sel.innerHTML = r.bridges.map((b) => `<option ${b === val ? "selected" : ""}>${esc(b)}</option>`).join("") || `<option value="">Keine Bridge auf diesem Knoten</option>`;
        } catch (e) { sel.innerHTML = `<option value="">${esc(e.message)}</option>`; }
      };
      const fillNodes = async (val, sval) => {
        const sel = qs('[name="node"]', d);
        try {
          const r = await GET(`/api/pve/${qs('[name="cluster"]', d).value}/storages`);
          sel.innerHTML = (r.nodes || []).map((n) => `<option ${n.node === val ? "selected" : ""}>${esc(n.node)}</option>`).join("");
        } catch (e) { sel.innerHTML = ""; }
        await Promise.all([fillStorage(sval), fillBridges(p.bridge)]);
      };
      qs('[name="pbs"]', d).onchange = () => fillStore("");
      qs('[name="cluster"]', d).onchange = () => fillNodes("", "");
      qs('[name="node"]', d).onchange = () => { fillStorage(""); fillBridges(""); };
      await Promise.all([fillStore(p.store), fillNodes(p.node, p.storage)]);
    },
    submit: async (v, d) => {
      v.weekdays = pickedDays(d);
      v.vmids = pick.value();
      const lines = [], bad = {};
      if (v.ports) {
        [...ports].sort((a, b) => a[0] - b[0]).forEach(([id, text]) => {
          const list = text.split(/[\s,;]+/).filter(Boolean);
          if (!list.length || !tested(v.select, id)) return;
          const wrong = list.find((x) => !/^\d{1,5}$/.test(x) || +x < 1 || +x > 65535);
          if (wrong) bad["port-" + id] = `„${wrong}“ ist kein Port (1 bis 65535).`;
          lines.push(`${id}: ${list.join(", ")}`);
        });
      }
      if (Object.keys(bad).length) throw Object.assign(new Error("Bitte die Ports prüfen."), { fields: bad });
      v.services = lines.join("\n");
      delete v.ports;
      ["max_cores", "max_memory", "boot_wait", "service_wait", "time_limit", "id_base", "every_weeks", "month_weekday", "month_day", "every_months", "start_month", "vlan"].forEach((k) => { v[k] = Number(v[k]) || 0; });
      if (edit) await PUT(`/api/restoretests/${p.id}`, v); else await POST("/api/restoretests", v);
      toast("Gespeichert."); done();
    },
  });
}

// ---------- Notfall-Wiederherstellung ----------
// After a total loss: many guests back at once, stage by stage (see core/disaster.go).
const DR_GUEST = { waiting: ["Wartet", ""], restoring: ["Stellt wieder her", "blue"], starting: ["Startet", "blue"], ok: ["Zurück", "green"],
  warning: ["Hinweis", "yellow"], error: ["Fehler", "red"], skipped: ["Übersprungen", "yellow"] };
const drPill = (st) => { const [l, t] = DR_GUEST[st] || [st, ""]; return pill(l, t, false, st === "restoring" || st === "starting"); };
const DR_STAGES = [[1, "1 – zuerst"], [2, "2"], [3, "3"], [4, "4"], [5, "5 – zuletzt"]];
const drBasis = { measured: "gemessen", derived: "geschätzt", assumed: "angenommen" };

// drRunTable shows the guests of a recovery with their progress.
function drRunTable(x) {
  const now = Date.now() / 1000;
  return tableWrap(th("Stufe", "pk-table__num") + th("Server") + th("Status") + th("Dauer", "pk-col-1280") + th("Ergebnis") + gsActs,
    x.guests.map((g) => {
      const took = g.started ? (g.finished || now) - g.started : 0;
      const dur = `${took ? rtoText(took) : "—"}${g.est ? ` (geschätzt ca. ${rtoText(g.est)})` : ""}`;
      return `<tr><td data-label="Stufe" class="pk-table__num">${int(g.stage)}</td>
      <td class="pk-break--any">${gsKind(g.type)} <b>${esc(g.id)} ${esc(g.name || "")}</b>${g.backup ? `<small>Sicherung vom ${gsT(g.backup)}</small>` : ""}<small class="pk-alt-1280">Dauer ${dur}</small></td>
      <td data-label="Status">${drPill(g.status)}${g.phase && g.phase.toLowerCase() !== (DR_GUEST[g.status] || [""])[0].toLowerCase() ? `<small>${esc(g.phase)} …</small>` : ""}</td>
      <td data-label="Dauer" class="pk-col-1280"><span class="pk-nowrap">${took ? rtoText(took) : "—"}</span>${g.est ? `<small>geschätzt ca. ${rtoText(g.est)}</small>` : ""}</td>
      <td data-label="Ergebnis" class="pk-break--any"><span${g.status === "error" ? ' class="pb-bad"' : ""}>${esc(g.info || "")}</span></td>
      <td class="pk-table__act">${g.upid ? `<button class="pk-iconbtn" type="button" data-log="${esc(g.upid)}" data-title="${esc(g.id + " " + (g.name || ""))}" ${gsTip("Protokoll", `Protokoll von ${g.id} ${g.name || ""}`)}>${icon("list")}</button>` : ""}</td></tr>`;
    }).join(""));
}

PAGES["/notfall"] = async (el, token) => {
  await loadConn();
  const admin = can("admin");
  let sources = [], guests = [], picked = new Map(), loadErr = "", state0 = null;
  let opts = { src: "", cluster: state.clusters[0]?.id || "", node: "", storage: "", bridge: "", live: false, replace: false };
  el.innerHTML = pageHead("Notfall-Wiederherstellung", "Nach einem Totalausfall mehrere oder alle Server in einem Rutsch zurückholen – in der richtigen Reihenfolge: zuerst Domänencontroller, DNS und Firewall, dann Datenbanken, dann der Rest. Jeder Server kommt unter seiner ID mit seinen MAC-Adressen zurück, startet und muss laufen, bevor der nächste folgt.") + `<div class="pb-page" data-body>${loadingPanel()}</div>`;
  const body = qs("[data-body]", el);
  const srcOf = (k) => sources.find((s) => s.server + "|" + s.store === k);
  const chosen = () => guests.filter((g) => picked.get(g.id)?.on);

  const history = (runs) => {
    const done = runs.filter((x) => x.status !== "running");
    if (!done.length) return "";
    return `<section class="pk-panel pk-panel--flush">${gsHead("Verlauf")}${tableWrap(sortTh("Zeit") + sortTh("Ergebnis") + th("Server") + th("Befund", "pk-col-800") + sortTh("Dauer", "pk-table__num pk-col-1280"),
      done.map((x) => {
        const n = (st) => x.guests.filter((g) => g.status === st).length;
        const counts = [n("ok") ? pill(n("ok") + " zurück", "green") : "", n("warning") ? pill(n("warning") + " Hinweis", "yellow") : "", n("error") ? pill(n("error") + " Fehler", "red") : "", n("skipped") ? pill(n("skipped") + " übersprungen", "yellow") : ""].join("");
        return `<tr class="pb-rowlink" data-show="${esc(x.id)}"><td data-value="${int(x.begin)}"><button class="pk-link pk-nowrap" type="button" aria-label="${esc(`Notfall-Wiederherstellung vom ${gsT(x.begin)}: Einzelheiten zeigen`)}">${gsT(x.begin)}</button></td>
          <td data-label="Ergebnis">${rtPill(x.status)}</td>
          <td data-label="Server" class="pk-break--any"><b>${x.guests.length} Server</b><small>aus ${esc(x.server_name)} / ${esc(x.store)} nach ${esc(x.cluster_name)} / ${esc(x.node)} · ${esc(x.by)}</small>${counts ? `<small class="pb-gs-tags pk-alt-800">${counts}</small>` : ""}<small class="pk-alt-1280">${x.end ? "Dauer " + fmtDur(x.begin, x.end) : ""}</small></td>
          <td data-label="Befund" class="pk-col-800"><span class="pb-gs-tags">${counts || NONE}</span></td>
          <td data-label="Dauer" class="pk-table__num pk-col-1280">${x.end ? fmtDur(x.begin, x.end) : "—"}</td></tr>`;
      }).join(""), "", 'data-table="dr-history"')}</section>`;
  };

  const bindLogs = (root, x) => qsa("[data-log]", root).forEach((b) => b.onclick = () => showTask("pve:" + x.cluster, b.dataset.log, "Wiederherstellung " + b.dataset.title));

  // progress of the running recovery
  const drawActive = (a) => {
    const left = a.guests.filter((g) => g.status === "waiting").reduce((s, g) => s + (g.est || 0), 0);
    const cur = a.guests.find((g) => g.status === "restoring" || g.status === "starting");
    const curLeft = cur && cur.est ? Math.max(0, cur.est - (Date.now() / 1000 - cur.started)) : 0;
    const done = a.guests.filter((g) => !["waiting", "restoring", "starting"].includes(g.status)).length;
    redraw(body, `<section class="pk-panel pk-panel--flush">${gsHead(`Wird ausgeführt: ${done} von ${a.guests.length} Servern fertig`,
        `Aus ${esc(a.server_name)} / ${esc(a.store)} nach ${esc(a.cluster_name)} / ${esc(a.node)} · gestartet ${fmtTime(a.begin)} von ${esc(a.by)}${left + curLeft ? ` · noch ca. ${rtoText(left + curLeft)}` : ""}`,
        admin ? (a.stopping ? `<span class="pk-muted pk-small" role="status">Hält nach dem aktuellen Server an …</span>` : `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-stop>${icon("stop")} Anhalten</button>`) : "")}
      <div class="pk-pad">${progressBar({ percent: a.guests.length ? (done * 100) / a.guests.length : -1 }, `${done} von ${a.guests.length} Servern fertig`)}</div>
      ${drRunTable(a)}</section>`);
    bindLogs(body, a);
    const st = qs("[data-stop]", body);
    if (st) st.onclick = async () => {
      if (await confirmDialog({ title: "Notfall-Wiederherstellung anhalten?", text: "Der Server, der gerade zurückkommt, wird noch fertig. Die übrigen werden übersprungen.", button: "Anhalten", tone: "blue" }))
        run(st, async () => { await POST("/api/disaster/cancel"); await load(); }, "Hält nach dem aktuellen Server an.");
    };
  };

  const guestRows = () => guests.length ? guests.map((g) => {
    const p = picked.get(g.id), label = `${g.id} ${g.name || ""}`;
    const there = g.present ? `<span class="pk-state${g.present === "running" ? " pk-state--yellow pb-warn" : ""}">vorhanden, ${g.present === "running" ? "läuft" : "aus"}</span>${g.node ? `<small>${esc(g.node)}</small>` : ""}` : '<span class="pk-muted">fehlt</span>';
    return `<tr${p.on ? "" : ' class="pk-table__off"'}>
      <td><input type="checkbox" data-on="${int(g.id)}" ${p.on ? "checked" : ""} aria-label="${esc(label)} wiederherstellen"></td>
      <td class="pk-break--any" data-label="Server">${gsKind(g.type)} <b>${esc(label)}</b>${g.encrypted ? `<small>verschlüsselt</small>` : ""}<small class="pk-alt-1280">Sicherung vom ${gsT(g.backup)} · ${gsB(g.size)}</small><small class="pk-alt-1440">Dauer ${g.est ? "ca. " + rtoText(g.est) : "—"}</small><small class="pk-alt-800">Im Ziel: ${g.present ? `${g.present === "running" ? '<span class="pb-warn">vorhanden, läuft</span>' : "vorhanden, aus"}` : "fehlt"}</small></td>
      <td data-label="Sicherung vom" class="pk-col-1280" data-value="${int(g.backup)}"><span class="pk-nowrap">${gsT(g.backup)}</span><small>${fmtAgo(g.backup)} · ${gsB(g.size)}</small></td>
      <td data-label="Dauer" class="pk-col-1440"><span class="pk-nowrap">${g.est ? "ca. " + rtoText(g.est) : "—"}</span>${g.basis ? `<small>${drBasis[g.basis] || ""}</small>` : ""}</td>
      <td data-label="Im Ziel" class="pk-col-800 pk-break--any">${there}</td>
      <td data-label="Stufe"><select class="pk-input pb-stage" data-stage="${int(g.id)}" aria-label="Stufe für ${esc(label)}">${DR_STAGES.map(([v, l]) => `<option value="${v}" ${p.stage === v ? "selected" : ""}>${l}</option>`).join("")}</select></td>
      <td data-label="Starten"><label class="pk-check"><input type="checkbox" data-start="${int(g.id)}" ${p.start ? "checked" : ""}><span>starten</span></label></td></tr>`;
  }).join("")
    : `<tr><td colspan="7" class="pk-muted">${esc(loadErr || "In dieser Quelle liegen keine Sicherungen von VMs oder Containern.")}</td></tr>`;

  const summary = () => {
    const list = chosen();
    if (!list.length) return `<span>Noch kein Server gewählt.</span>`;
    const total = list.reduce((s, g) => s + (g.est || 0), 0);
    const stages = DR_STAGES.map(([v]) => [v, list.filter((g) => picked.get(g.id).stage === v)]).filter(([, l]) => l.length);
    return `<b>${list.length} Server</b>${total ? `, nacheinander ca. <b>${rtoText(total)}</b>` : ""}<small class="pk-break--any">${stages.map(([v, l]) => `Stufe ${v}: ${l.map((g) => esc(g.id + " " + (g.name || ""))).join(", ")}`).join(" → ")}</small>`;
  };
  // The start is red only when it overwrites guests that are there.
  const syncStart = () => {
    const b = qs("[data-start-dr]", body);
    if (!b) return;
    b.disabled = !chosen().length;
    b.classList.toggle("pk-btn--red", opts.replace && chosen().some((g) => g.present));
  };

  const drawForm = (runs) => {
    const srcOptions = sources.map((s) => [s.server + "|" + s.store, `${s.server_name} / ${s.label}${s.kind === "usb" ? (s.present ? " (USB)" : " (USB, nicht angesteckt)") : s.kind === "share" ? " (NAS)" : ""}`, !s.present]);
    body.innerHTML = `<section class="pk-panel"><div class="pk-form pb-form3" data-opts>
        ${field({ name: "src", label: "Woher – Sicherungen aus", type: "select", value: opts.src, options: srcOptions.length ? srcOptions : [["", "Keine Quelle gefunden"]], hint: "Am schnellsten ein Datastore am Backup-Server; auch USB-Platten und Cloud-Speicher." })}
        ${field({ name: "cluster", label: "Wohin – Proxmox VE", type: "select", value: opts.cluster, options: state.clusters.map((c) => [c.id, c.name]) })}
        ${field({ name: "node", label: "Knoten", type: "select", options: [["", "Lade …"]] })}
        ${field({ name: "storage", label: "Speicher für die Disks", type: "select", options: [["", "Lade …"]] })}
        ${field({ name: "bridge", label: "Fehlende Netzwerk-Bridges", type: "select", options: [["", "Lade …"]], hint: "Ein neuer Host heißt seine Bridges oft anders – Karten ohne passende Bridge kommen hierhin." })}
        <fieldset class="pk-group pk-field"><legend class="pk-label">Optionen</legend><div class="pk-stack">
          <label class="pk-check"><input type="checkbox" name="live" ${opts.live ? "checked" : ""}><span>Live-Restore für VMs<small>Die VM startet sofort, die Daten kommen im Hintergrund nach – schneller wieder da, anfangs langsamer.</small></span></label>
          <label class="pk-check"><input type="checkbox" name="replace" ${opts.replace ? "checked" : ""}><span>Vorhandene ersetzen<small>Ausgeschaltete Gäste mit derselben ID werden überschrieben (mit Passwort).</small></span></label></div></fieldset>
      </div></section>
      <section class="pk-panel pk-panel--flush">${gsHead("Server und Reihenfolge", "Stufe 1 kommt zuerst; die nächste Stufe beginnt erst, wenn die Server davor laufen. Den Vorschlag macht der Name (DC, DNS, Firewall → 1, Datenbanken → 2).",
        `<div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-all>Alle fehlenden</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-none>Keine</button></div>`)}
        ${tableWrap(th('<span class="pk-sr">Wiederherstellen</span>') + th("Server") + th("Sicherung vom", "pk-col-1280") + th("Dauer", "pk-col-1440") + th("Im Ziel", "pk-col-800") + th("Stufe") + th("Starten"), guestRows(), "", "data-rows")}
        <div class="pk-panel__foot"><div class="pb-gs-grow" data-sum>${summary()}</div>
          ${admin ? `<button class="pk-btn" type="button" data-start-dr disabled>${icon("restore")} Notfall-Wiederherstellung starten</button>` : `<span class="pk-small">Starten dürfen nur Administratoren.</span>`}</div></section>
      ${history(runs)}`;
    wireForm(runs);
    syncStart();
  };

  const refreshRows = () => {
    keepView(body, () => {
      qs("[data-rows] tbody", body).innerHTML = guestRows();
      qs("[data-sum]", body).innerHTML = summary();
    });
    syncStart();
    wireRows();
  };
  const wireRows = () => {
    qsa("[data-on]", body).forEach((c) => c.onchange = () => { picked.get(+c.dataset.on).on = c.checked; refreshRows(); });
    qsa("[data-stage]", body).forEach((s) => s.onchange = () => { picked.get(+s.dataset.stage).stage = +s.value; refreshRows(); });
    qsa("[data-start]", body).forEach((c) => c.onchange = () => { picked.get(+c.dataset.start).start = c.checked; });
  };

  const loadGuests = async () => {
    const s = srcOf(opts.src);
    guests = []; loadErr = "";
    if (s && opts.cluster) {
      try { guests = (await GET(`/api/disaster/guests?pbs=${enc(s.server)}&store=${enc(s.store)}&cluster=${enc(opts.cluster)}`)).guests; }
      catch (e) { loadErr = e.message; }
    }
    picked = new Map(guests.map((g) => [g.id, { on: !g.present, stage: g.stage, start: true }]));
    if (token === pageToken && qs("[data-rows]", body)) refreshRows();
  };

  const fillTarget = async () => {
    const nodeSel = qs('[name="node"]', body), stSel = qs('[name="storage"]', body), brSel = qs('[name="bridge"]', body);
    try {
      const r = await GET(`/api/pve/${enc(opts.cluster)}/storages`);
      const nodes = (r.nodes || []).map((n) => n.node);
      if (!nodes.includes(opts.node)) opts.node = nodes[0] || "";
      nodeSel.innerHTML = nodes.map((n) => `<option ${n === opts.node ? "selected" : ""}>${esc(n)}</option>`).join("") || `<option value="">Kein Knoten erreichbar</option>`;
    } catch (e) { nodeSel.innerHTML = `<option value="">${esc(e.message)}</option>`; return; }
    try {
      const st = (await GET(`/api/pve/${enc(opts.cluster)}/nodes/${enc(opts.node)}/storages?content=images`)).storages;
      if (!st.some((x) => x.storage === opts.storage)) opts.storage = st[0]?.storage || "";
      stSel.innerHTML = st.map((x) => `<option value="${esc(x.storage)}" ${x.storage === opts.storage ? "selected" : ""}>${esc(x.storage)} (${gsB(x.avail)} frei)</option>`).join("") || `<option value="">Kein Speicher für Disks</option>`;
    } catch (e) { stSel.innerHTML = `<option value="">${esc(e.message)}</option>`; }
    try {
      const br = (await GET(`/api/pve/${enc(opts.cluster)}/nodes/${enc(opts.node)}/bridges`)).bridges;
      if (opts.bridge && !br.includes(opts.bridge)) opts.bridge = "";
      if (opts.bridge === "" && br.length && !opts.bridgeSet) opts.bridge = br[0];
      brSel.innerHTML = `<option value="" ${opts.bridge === "" ? "selected" : ""}>Nicht ändern</option>` + br.map((b) => `<option ${b === opts.bridge ? "selected" : ""}>${esc(b)}</option>`).join("");
    } catch (e) { brSel.innerHTML = `<option value="">Nicht ändern</option>`; }
  };

  const wireForm = (runs) => {
    qsa("[data-opts] [name]", body).forEach((f) => f.onchange = async () => {
      const k = f.name;
      opts[k] = f.type === "checkbox" ? f.checked : f.value;
      if (k === "bridge") opts.bridgeSet = true;
      if (k === "replace") syncStart();
      if (k === "cluster" || k === "node") await fillTarget();
      if (k === "src" || k === "cluster") await loadGuests();
    });
    qs("[data-all]", body).onclick = () => { guests.forEach((g) => { picked.get(g.id).on = !g.present; }); refreshRows(); };
    qs("[data-none]", body).onclick = () => { guests.forEach((g) => { picked.get(g.id).on = false; }); refreshRows(); };
    wireRows();
    qsa("[data-show]", body).forEach((row) => row.onclick = () => {
      if (String(getSelection())) return;
      const x = runs.find((y) => y.id === row.dataset.show);
      const d = openDialog(dialogHTML({
        title: `Notfall-Wiederherstellung · ${gsT(x.begin)}`,
        body: `<div class="pk-actions">${rtPill(x.status)}<span class="pk-muted pk-break--any">Aus ${esc(x.server_name)} / ${esc(x.store)} nach ${esc(x.cluster_name)} / ${esc(x.node)}${x.end ? " · Dauer " + fmtDur(x.begin, x.end) : ""} · von ${esc(x.by)}</span></div><div class="pb-boxed">${drRunTable(x)}</div>`,
        foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>`,
      }), "pk-dialog--wide pb-dialog--xl");
      bindLogs(d, x);
    });
    const go1 = qs("[data-start-dr]", body);
    if (go1) go1.onclick = async () => {
      const list = chosen(), s = srcOf(opts.src);
      if (!list.length || !s) return;
      const taken = list.filter((g) => g.present);
      const total = list.reduce((a, g) => a + (g.est || 0), 0);
      const text = `${list.length} Server aus ${esc(s.server_name)} / ${esc(s.label)} nach ${esc(opts.node)} / ${esc(opts.storage)}.${total ? ` Dauer nacheinander ca. ${rtoText(total)}` : ""}${taken.length ? ` ${taken.map((g) => esc(g.id + " " + (g.name || ""))).join(", ")} ${taken.length === 1 ? "wird" : "werden"} dabei überschrieben.` : ""}`;
      let headers;
      if (opts.replace && taken.length) {
        const tok = await askPassword({ title: "Notfall-Wiederherstellung starten?", text, button: "Starten" });
        if (!tok) return;
        headers = confirmHeader(tok);
      } else if (!(await confirmDialog({ title: "Notfall-Wiederherstellung starten?", text, button: "Starten", tone: taken.length ? "red" : "blue" }))) return;
      run(go1, async () => {
        const guestsReq = list.map((g) => ({ type: g.type, id: String(g.id), name: g.name, stage: picked.get(g.id).stage, start: picked.get(g.id).start, est: g.est }));
        try {
          await POST("/api/disaster", { cluster: opts.cluster, node: opts.node, storage: opts.storage, server: s.server, store: s.store, bridge: opts.bridge, live: opts.live, replace: opts.replace, guests: guestsReq }, headers);
        } catch (e) {
          if (e.fields) throw new Error(Object.values(e.fields).join(" "));
          throw e;
        }
        await load();
      }, "Notfall-Wiederherstellung gestartet.");
    };
  };

  const load = async () => {
    const r = await GET("/api/disaster");
    if (token !== pageToken) return;
    state0 = r;
    if (r.active) return drawActive(r.active);
    if (!sources.length) {
      sources = (await GET("/api/restore/sources")).sources || [];
      const first = sources.find((x) => x.present && x.kind === "datastore") || sources.find((x) => x.present);
      opts.src = first ? first.server + "|" + first.store : "";
    }
    if (qs("[data-rows]", body) && !r.active) return; // the form is open: leave the choices alone
    drawForm(r.runs || []);
    await Promise.all([fillTarget(), loadGuests()]);
  };
  await load();
  every(3000, token, async () => {
    if (state0?.active || !qs("[data-rows]", body)) await load();
  });
};
