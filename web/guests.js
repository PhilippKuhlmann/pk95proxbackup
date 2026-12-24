// PK95 ProxBackup web UI: VMs & containers, restore, restore tests and disaster recovery.
"use strict";

// ---------- VMs & Container ----------
// chainCell shows one link of the backup chain: traffic light, age, where.
const CHAIN_TONE = { ok: "green", warn: "amber", bad: "rose", none: "" };
// speedCell shows how fast the backups of a guest read (MB/s) with a small line of the last
// ones; amber when the last two were much slower than usual.
const mbs = (mib) => Math.round(mib * 1.048576);
function speedCell(sp) {
  if (!sp || !sp.points.length) return noneCell("Noch keine Sicherung, die genug Daten gelesen hat (ab 1 GiB)");
  const w = 64, h = 18, pts = sp.points, top = Math.max(...pts.map((p) => p[1])) || 1;
  const xy = pts.map((p, i) => [pts.length === 1 ? w - 2 : 2 + (i * (w - 4)) / (pts.length - 1), h - 2 - (p[1] / top) * (h - 4)]);
  const tip = pts.slice().reverse().map((p) => `${fmtTime(p[0])}: ${mbs(p[1])} MB/s`).join("\n");
  const last = xy[xy.length - 1];
  return `<div class="speed-cell${sp.slow ? " slow" : ""}" title="${esc(tip)}"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <polyline points="${xy.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.5" fill="currentColor"/></svg>
    <span><b>${mbs(sp.last)}</b> MB/s</span></div>
    ${sp.slow ? `<div class="t-sub warnc" title="Deutlich langsamer als sonst">sonst ${mbs(sp.usual)} MB/s</div>` : sp.usual ? `<div class="t-sub">üblich ${mbs(sp.usual)} MB/s</div>` : ""}`;
}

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
  if (r.basis === "measured") return `Gemessen beim Restore-Test am ${fmtTime(r.tested, true).slice(0, 10)}${r.scaled ? ", hochgerechnet auf die inzwischen größeren Platten" : ""}`;
  const data = `${fmtBytes(r.data)} Daten${r.rough ? " (Größe der Platten – noch kein Sicherungsprotokoll)" : ""}`;
  return r.basis === "derived" ? `Geschätzt: ${data} mit ${r.rate} MB/s, so schnell waren die Restore-Tests` : `Angenommen: ${data} mit 100 MB/s – noch kein Restore-Test, der misst`;
}
function rtoCell(g) {
  const r = g.rto;
  if (!r) return noneCell("Noch keine Schätzung");
  const tip = [rtoBasisText(r), r.boot ? `Wiederherstellen ${rtoText(r.secs)}, Start bis er antwortete ${rtoText(r.boot)}` : r.basis !== "measured" ? "Ohne den Start des Gastes" : "",
    r.target ? `Ziel-Zeit ${minText(r.target)}${r.own_target ? " (eigene für diesen Gast)" : ""}` : "Keine Ziel-Zeit"].filter(Boolean).join("\n");
  const sub = r.over ? `<span class="warnc">über Ziel ${minText(r.target)}</span>` : RTO_BASIS[r.basis] + (r.target ? ` · Ziel ${minText(r.target)}` : "");
  const time = rtoText(rtoTotal(r));
  const inner = `<div class="chain-cell">${r.over ? '<span class="chain-dot amber" aria-hidden="true"></span>' : ""}<span class="${r.over ? "warnc" : ""}">${time.startsWith("unter") ? "" : "ca. "}${time}</span></div><div class="t-sub">${sub}</div>`;
  return can("admin") ? `<button class="cell-btn" type="button" data-rto="${esc(g.cluster)}|${g.vmid}" title="${esc(tip + "\n\nKlicken: Ziel-Zeit für diesen Gast")}">${inner}</button>` : `<div title="${esc(tip)}">${inner}</div>`;
}

// noneCell: nothing to show here; why is in the tooltip (and for screen readers).
const noneCell = (why) => `<span class="muted" title="${esc(why)}"><span aria-hidden="true">–</span><span class="sr-only">${esc(why)}</span></span>`;

function chainCell(l, label) {
  if (!l || l.state === "none") return noneCell(l && l.note && l.note !== "—" ? l.note : "nicht vorgesehen");
  const tone = CHAIN_TONE[l.state] || "";
  const when = l.last ? fmtAgo(l.last) : "";
  const main = `<span class="chain-dot ${tone}" aria-hidden="true"></span><span class="${l.state === "bad" ? "bad" : l.state === "warn" ? "warnc" : ""}">${esc(when || l.note || "")}</span>`;
  const sub = [l.where, when && l.note ? l.note : ""].filter(Boolean).map(esc).join(" · ");
  const tip = `${label}: ${{ ok: "in Ordnung", warn: "bald fällig", bad: "fehlt oder zu alt" }[l.state] || ""}${l.last ? " – " + fmtTime(l.last, true) : ""}`;
  return `<div class="chain-cell" title="${esc(tip)}">${main}</div>${sub ? `<div class="t-sub" title="${sub}">${sub.replace(/Diese Appliance \([^)]*\)/, "Appliance")}</div>` : ""}`;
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
  const ok = await confirmDialog({ title: "Als geprüft markieren?", tone: "", ic: "check", button: "Geprüft",
    text: `${guestKind(a.type)} ${esc(a.guest_id)} ${esc(a.name || "")}: ${esc(a.text)}.
      Ab dieser Sicherung gilt ${a.kind === "shrink" ? "die neue Größe" : "die neue Menge"} als normal: Folgen weitere wie diese, sind sie nicht mehr auffällig${later ? ` – auch die ${later === 1 ? "spätere Meldung" : later + " späteren Meldungen"} dazu nicht` : ""}. Ein neuer Sprung fällt weiter auf.${!a.kept_own ? "" : others ? ` Die Sicherung vom ${fmtTime(a.kept, true)} bleibt geschützt, bis auch die anderen Meldungen dazu geprüft sind.` : ` Der Schutz der Sicherung vom ${fmtTime(a.kept, true)} wird aufgehoben – danach räumt der Backup-Server sie nach den normalen Regeln auf.`}` });
  if (!ok) return;
  run(btn, async () => {
    const r = await POST(`/api/anomalies/${enc(a.id)}/ack`);
    toast(r && r.closed ? `Als geprüft markiert – ${r.closed === 1 ? "eine spätere Meldung ist" : r.closed + " spätere Meldungen sind"} damit auch erledigt.` : "Als geprüft markiert.");
    await done();
  });
}

// fitGuests shows the text of the buttons and the speed lines only where the table has room for them,
// and moves the columns closer together before it lets the table scroll.
function fitGuests(box) {
  const table = qs(".guest-table", box);
  if (!table) return;
  for (const cls of [["labels", "sparks"], ["labels"], ["labels", "tight"], [], ["tight"]]) {
    table.classList.remove("labels", "sparks", "tight");
    table.classList.add(...cls);
    if (table.parentElement.scrollWidth <= table.parentElement.clientWidth) return;
  }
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
    return `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">Auffällige Sicherungen</div>
        <div class="muted small">Ungewöhnlich viele neue Daten – etwa ein Verschlüsselungstrojaner oder ein Dienst, der viel schreibt – oder eine viel kleinere Sicherung als sonst. Die letzte unauffällige Sicherung bleibt geschützt, bis die Meldung als geprüft markiert ist. <a href="/loeschschutz#auffaellig" data-go>Was als auffällig gilt</a></div></div></div>
      <div class="table-wrap"><table class="resp"><thead><tr><th>Gast</th><th>Sicherung</th><th>Befund</th><th>Geschützt</th><th></th></tr></thead><tbody>
      ${list.map((a) => `<tr class="${a.ack_at ? "dim" : ""}">
        <td data-l="Gast"><div class="t-main"><span class="tag mono">${guestKind(a.type)}</span> ${esc(a.guest_id)} ${esc(a.name || "")}</div><div class="t-sub">${esc(a.server_name)} / ${esc(a.store)}${a.ns ? " / " + esc(a.ns) : ""}</div></td>
        <td data-l="Sicherung">${fmtTime(a.time, true)}<div class="t-sub">${fmtAgo(a.time)}</div></td>
        <td data-l="Befund">${pill(a.kind === "shrink" ? "viel kleiner" : "viele neue Daten", "amber")}<div class="t-sub">${esc(a.text)}</div></td>
        <td data-l="Geschützt" class="small">${!a.kept ? '<span class="muted">—</span>' : a.ack_at && a.kept_own ? `<span class="muted">Schutz aufgehoben</span>` : `Stand vom ${fmtTime(a.kept, true)}`}${a.ack_at ? `<div class="t-sub">${ackedText(a)}</div>` : ""}</td>
        <td class="act"><div class="row-actions"><a class="btn gray sm" href="${restoreHref(a)}" data-go>${icon("restore")} Stände ansehen</a>
          ${!a.ack_at && can("operator") ? `<button class="btn sm" type="button" data-ack="${esc(a.id)}">${icon("check")} Geprüft</button>` : ""}</div></td></tr>`).join("")}
      </tbody></table></div></div>`;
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
    title: "Ziel-Zeit für die Wiederherstellung", ic: "clock",
    text: "Wie lange darf es dauern, bis ein Server nach einem Ausfall wieder läuft? Die Appliance schätzt die Zeit je Gast aus den Restore-Tests und meldet, wenn sie darüber liegt. Einzelne Gäste bekommen mit einem Klick auf ihre „Restore-Dauer“ eine eigene.",
    fields: [{ name: "default", label: "Ziel-Zeit für alle Gäste", type: "select", value: String(rtoSet.default || 0), options: [["0", "Keine"], ...targetOptions(rtoSet.default)], wide: true }],
    submit: async (v) => { applyRto(await PUT("/api/rto", { default: Number(v.default) })); toast("Ziel-Zeit gespeichert."); },
  });
  const rtoGuestDialog = (g) => {
    const r = g.rto;
    formDialog({
      title: `Ziel-Zeit für ${g.vmid} ${g.name}`, ic: "clock",
      text: `Geschätzt ca. ${esc(rtoText(rtoTotal(r)))}. ${esc(rtoBasisText(r))}.${r.over ? " Schneller geht es von einem lokalen Datastore statt von USB oder aus der Cloud, oder mit „Live-Restore“: Die VM startet, während die Daten noch kommen." : ""}`,
      fields: [{ name: "minutes", label: "Ziel-Zeit", type: "select", wide: true, value: r.own_target ? String(r.target || -1) : "",
        options: [["", `Wie alle Gäste (${rtoSet.default ? minText(rtoSet.default) : "keine"})`], ["-1", "Keine Ziel-Zeit"], ...targetOptions(r.own_target ? r.target : 0)] }],
      submit: async (v) => { applyRto(await PUT(`/api/rto/guests/${enc(g.cluster)}/${g.vmid}`, { minutes: v.minutes === "" ? null : Number(v.minutes) })); toast("Ziel-Zeit gespeichert."); },
    });
  };
  // A guest in no backup job can be marked as not backed up on purpose: it is then not reported.
  // Short where the guest still has old backups and the chain is shown next to it.
  const noBackupText = (g, short) => {
    const nb = g.no_backup, why = `${nb.note ? `„${esc(nb.note)}“ · ` : ""}${nb.by ? esc(nb.by) + ", " : ""}${fmtAgo(nb.at)}`;
    return `${short ? `<span title="${why}">Bewusst nicht mehr gesichert</span>` : `<b>Bewusst nicht gesichert</b> · ${why}`}${can("admin") ? ` · <button class="link-btn" type="button" data-nobackup-off="${esc(g.cluster)}|${esc(g.vmid)}">aufheben</button>` : ""}`;
  };
  const noBackupDialog = (g) => formDialog({
    title: `${g.vmid} ${g.name} nicht sichern?`, ic: "archive", button: "Nicht sichern",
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
  const draw = () => {
    if (token !== pageToken || !data) return;
    const all = data.guests, backed = all.filter((g) => !g.no_backup);
    const count = (k) => all.filter(VIEWS.find((v) => v[0] === k)[2]).length;
    // a filter shows just its guests: the unusual backups stay out of the way then
    qs("[data-top]", el).innerHTML = (view === "all" ? anomalyPanel() : "") + (data.errors || []).map((e) => {
      const c = state.clusters.find((x) => e.startsWith(x.name + ": "));
      return c && e.includes("fehlen Rechte") ? `<div style="margin:12px">${permCallout(c, (e.match(/\(([^)]*)\)/) || ["", ""])[1].split(", ").filter(Boolean))}</div>` : callout("red", "Nicht alles erreichbar", esc(e));
    }).join("");
    qs("[data-views]", el).innerHTML = VIEWS.filter(([k]) => ["all", "ok", "issues"].includes(k) || k === view || count(k)).map(([k, l]) => {
      const n = count(k), tone = k === "ok" ? "green" : k === "issues" && n ? (backed.some((g) => g.chain.state === "bad") ? "rose" : "amber") : "";
      return `<button type="button" data-view="${k}" aria-pressed="${k === view}">${tone ? `<span class="chain-dot ${tone}" aria-hidden="true"></span>` : ""}${l} <b>${n}</b></button>`;
    }).join("");
    qsa("[data-view]", el).forEach((b) => b.onclick = () => { view = b.dataset.view; draw(); qs(`[data-view="${view}"]`, el).focus(); });

    const cols = LINKS.filter(([k]) => backed.some((g) => g.chain[k].state !== "none")), unused = LINKS.filter((x) => !cols.includes(x));
    const withRto = backed.filter((g) => g.rto), over = withRto.filter((g) => g.rto.over).length, assumed = withRto.filter((g) => g.rto.basis === "assumed").length;
    const speed = backed.some((g) => g.speed && g.speed.points.length);
    qs("[data-info]", el).innerHTML = [
      withRto.length ? `Alles nacheinander wiederherstellen: <b>ca. ${rtoText(withRto.reduce((a, g) => a + rtoTotal(g.rto), 0))}</b>${over ? ` · <span class="warnc">${over} über der Ziel-Zeit</span>` : withRto.some((g) => g.rto.target) ? " · alle in der Ziel-Zeit" : ""}${assumed ? ` · ${assumed} ohne Messwert, angenommen 100 MB/s` : ""}` : "",
      backed.length && unused.length ? `Noch nicht eingerichtet: ${unused.map(([, , l, href]) => `<a href="${href}" data-go>${l}</a>`).join(", ")}` : "",
    ].filter(Boolean).map((x) => `<span>${x}</span>`).join("");

    const list = all.filter(VIEWS.find((v) => v[0] === view)[2]).filter((g) => !filter || `${g.vmid} ${g.name} ${g.node} ${g.cluster_name}`.toLowerCase().includes(filter))
      .sort((a, b) => rank(a) - rank(b) || a.vmid - b.vmid);
    const span = 1 + cols.length + (withRto.length ? 1 : 0) + (speed ? 1 : 0);
    const row = (g) => {
      const where = [...g.backups, ...g.seen].map((b) => `${b.server_name} / ${b.store}: ${b.count} ${b.count === 1 ? "Stand" : "Stände"}${b.seen ? " (Platte zuletzt gelesen " + fmtAgo(b.seen) + ")" : ""}`).join("\n");
      const key = `${g.cluster}|${g.vmid}`, on = g.status === "running", place = [g.node, state.clusters.length > 1 && g.cluster_name !== g.node ? g.cluster_name : ""].filter(Boolean).map(esc).join(" · ");
      return `<tr><td class="g-name"><div class="t-main" title="${esc(g.name)}"><span class="dot ${on ? "green" : ""}" title="${on ? "läuft" : "ausgeschaltet"}"></span> ${esc(g.name || String(g.vmid))}</div><div class="t-sub">${guestKind(g.type)} ${g.vmid} · ${place}${on ? "" : g.status === "stopped" ? " · aus" : " · " + esc(g.status)}</div></td>
        ${g.no_backup && g.chain.backup.state === "none" ? `<td class="g-skip" colspan="${span}">${noBackupText(g)}</td>`
          : `<td data-l="Sicherung"${where ? ` title="${esc(where)}"` : ""}>${chainCell(g.chain.backup, "Sicherung")}${!g.no_backup && !g.in_job && can("admin") ? `<div class="t-sub"><button class="link-btn" type="button" data-nobackup="${key}">Nicht sichern …</button></div>` : ""}${g.no_backup ? `<div class="t-sub g-note">${noBackupText(g, true)}</div>` : ""}</td>
        ${cols.map(([k, l, tip]) => `<td data-l="${l}">${chainCell(g.chain[k], tip)}</td>`).join("")}
        ${withRto.length ? `<td data-l="Restore-Dauer">${rtoCell(g)}</td>` : ""}${speed ? `<td data-l="Tempo">${speedCell(g.speed)}</td>` : ""}`}
        <td class="act"><div class="g-act"><button class="btn gray sm" type="button" data-backup="${key}" title="Jetzt sichern" aria-label="${esc(g.name)} jetzt sichern">${icon("download")}<span>Sichern</span></button><button class="btn gray sm" type="button" data-restore="${key}" ${g.backups.length ? `title="Wiederherstellen"` : `disabled title="Noch keine Sicherung"`} aria-label="${esc(g.name)} wiederherstellen">${icon("restore")}<span>Wiederherstellen</span></button></div></td></tr>`;
    };
    qs("[data-rows]", el).innerHTML = list.length ? `<div class="table-wrap"><table class="resp guest-table"><thead><tr><th>Gast</th><th>Sicherung</th>${cols.map(([, l, tip]) => `<th title="${esc(tip)}">${l}</th>`).join("")}${withRto.length ? `<th title="So lange dauert es, den Gast zurückzuspielen">Restore-Dauer</th>` : ""}${speed ? `<th title="Lesetempo der letzten Sicherung">Tempo</th>` : ""}<th></th></tr></thead><tbody>${list.map(row).join("")}</tbody></table></div>`
      : `<div class="flush-pad">${empty(!all.length ? "Keine VMs oder Container" : view === "issues" && !filter ? "Alles in Ordnung" : "Nichts gefunden", !all.length ? "Zuerst unter „Proxmox VE“ eine Verbindung eintragen." : view === "issues" && !filter ? "Kein Gast hat eine Lücke oder ist bald fällig." : "", "", "archive")}</div>`;
    fitGuests(el);
    bindCopy(el);
    const find = (v) => { const [c, id] = v.split("|"); return data.guests.find((g) => g.cluster === c && String(g.vmid) === id); };
    qsa("[data-backup]", el).forEach((b) => b.onclick = () => backupNow(find(b.dataset.backup)));
    qsa("[data-restore]", el).forEach((b) => b.onclick = () => { const g = find(b.dataset.restore); go(`/wiederherstellen?cluster=${enc(g.cluster)}&vmid=${g.vmid}`); });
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
  el.innerHTML = pageHead("VMs & Container", "Für jeden Gast: letzte Sicherung, Kopien, Restore-Test und wie lange das Zurückspielen dauert.",
    `${can("admin") ? `<button class="btn gray" type="button" data-rto-default hidden>${icon("clock")} <span>Ziel-Zeit</span></button>` : ""}<button class="btn gray" type="button" data-proof>${icon("shield")} Nachweis</button>`) +
    `<div data-top></div><div class="panel flush guest-panel"><div class="guest-head"><div class="views" role="group" aria-label="Ansicht" data-views></div><input type="search" data-q placeholder="Suchen: Name, ID, Knoten …" aria-label="Gäste suchen"></div>
      <div class="guest-info" data-info></div><div data-rows><div class="flush-pad flex"><span class="spinner"></span> Lade …</div></div></div>`;
  let width = 0;
  new ResizeObserver(([x]) => { if (x.contentRect.width !== width) { width = x.contentRect.width; fitGuests(el); } }).observe(qs(".guest-panel", el));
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
    title: `${g.vmid} ${g.name} jetzt sichern`, ic: "download", button: "Sicherung starten",
    fields: [
      { name: "storage", label: "Ziel", type: "select", options: pbsFirst.length ? pbsFirst.map((s) => [s.storage, `${s.storage} (${s.type === "pbs" ? "Backup-Server" : s.type})`]) : [["", "Kein Backup-Speicher – unter Datastores mit Proxmox VE verbinden"]] },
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
  el.innerHTML = pageHead("Wiederherstellen", "Lade …");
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
  if (x.mounted) return pill("Bereit", "green", true);
  if (x.kind === "usb" && x.present) return pill("Angesteckt, nicht eingehängt", "amber");
  if (x.kind === "usb") return pill("Nicht angesteckt");
  return pill("Nicht verfügbar", "rose");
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
function restoreStart(el, token, srcs, sel, lost = "") {
  const sources = srcs.sources || [];
  const card = (i, off, ic, name, sub, rest) => `<div class="src-card ${off ? "off" : ""}" data-src="${i}">
          <div class="flex" style="flex-wrap:nowrap">${icon(ic)}<div class="grow"><button class="src-pick" type="button" aria-pressed="false">${esc(name)}</button><div class="t-sub">${sub}</div></div><span class="src-on">${icon("check")}</span></div>${rest}</div>`;
  el.innerHTML = pageHead("Wiederherstellen", can("operator") ? "Einzelne Dateien und Ordner aus einer Sicherung holen oder eine ganze VM bzw. einen Container zurückspielen." : "Einzelne Dateien und Ordner aus einer Sicherung herunterladen: Quelle, Server und Stand wählen, dann die Dateien.",
    `<button class="btn gray" type="button" data-proof>${icon("shield")} Sicherungsnachweis</button>`) +
    (lost ? callout("red", "Quelle nicht gefunden", esc(lost)) : "") +
    (srcs.errors || []).map((e) => callout("red", "Nicht alles erreichbar", esc(e))).join("") + `<div data-errs></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">1. Quelle wählen</div></div>
      <div class="src-cards">
        ${card(-1, false, "archive", "Alle Sicherungen", "alle eingehängten Datastores", "")}
        ${sources.map((x, i) => card(i, x.kind === "usb" && !x.present, SRC_ICON[x.kind], x.label, `${SRC_KIND[x.kind]} · ${esc(x.server_name)}${x.label !== x.store ? " · " + esc(x.store) : ""}`,
          `<div class="flex">${srcState(x)}</div>
          ${x.total ? usageBar(x.used, x.total) : ""}
          ${!x.mounted && x.kind === "usb" && x.present ? `<div class="flex"><button class="btn sm" type="button" data-mount="${i}">${icon("download")} Einhängen</button></div>` : ""}`)).join("")}
      </div></div>
    <div class="panel flush src-list" data-list><div class="panel-head"><div><div class="panel-title">2. Server wählen</div><div class="muted small" data-from></div></div>
      <div class="flex"><span data-act></span><input type="search" data-q placeholder="Suchen: Name, ID …" aria-label="Server suchen" style="width:240px"></div></div><div data-rows></div></div>`;
  const list = qs("[data-list]", el), rowsBox = qs("[data-rows]", list), search = qs("[data-q]", list), act = qs("[data-act]", list);
  const mount = (b, x) => mountSource(b, x, () => go(srcHref(x)));
  qsa("[data-mount]", el).forEach((b) => b.onclick = () => mount(b, sources[+b.dataset.mount]));
  qs("[data-proof]", el).onclick = () => proofDialog();

  let guests = [];
  const serverCell = (x, sub) => `<td data-l="Server"><div class="t-main"><span class="tag mono">${guestKind(x.type)}</span> ${x.vmid} ${esc(x.name || "")}</div><div class="t-sub">${sub}</div></td>`;
  const state = (x) => x.status === "running" ? '<span class="dot green"></span> läuft' : esc(x.status || "");
  const draw = () => {
    const f = search.value.trim().toLowerCase(), x = sel;
    const rows = guests.filter((g) => !f || `${g.vmid} ${g.name} ${g.node} ${g.cluster_name} ${g.ns || ""}`.toLowerCase().includes(f));
    rowsBox.innerHTML = rows.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Server</th><th>System</th><th>Letzte Sicherung${x ? " hier" : ""}</th><th>${x ? "Stände" : "Gesichert auf"}</th><th></th></tr></thead><tbody>
      ${rows.map((g) => `<tr>${serverCell(g, (x && !g.exists ? "" : state(g)) + (g.ns ? `${x && !g.exists ? "" : " · "}Namespace ${esc(g.ns)}` : ""))}
        <td data-l="System" class="small">${x && !g.exists ? '<span class="muted">in keinem verbundenen Proxmox VE</span>' : `${esc(g.cluster_name)}<div class="t-sub">${esc(g.node)}</div>`}</td>
        <td data-l="Letzte Sicherung">${fmtTime(g.last_backup, true)}<div class="t-sub">${fmtAgo(g.last_backup)}</div></td>
        ${x ? `<td data-l="Stände" class="small">${g.count}</td>` : `<td data-l="Gesichert auf" class="small">${g.backups.map((b) => esc(b.store)).join(", ")}</td>`}
        <td class="act"><a class="btn sm" href="${x ? `${srcHref(x)}&vmid=${enc(g.vmid)}&type=${enc(g.type)}${g.ns ? "&ns=" + enc(g.ns) : ""}` : `/wiederherstellen?cluster=${enc(g.cluster)}&vmid=${g.vmid}`}" data-go>${icon("restore")} Auswählen</a></td></tr>`).join("")}
      </tbody></table></div>` : `<div class="flush-pad">${empty(guests.length ? "Nichts gefunden" : x ? "Auf dieser Quelle liegen keine Sicherungen" : "Keine Sicherungen gefunden", guests.length ? "Nichts passt zur Suche." : x ? "" : "Sobald eine VM oder ein Container gesichert wurde, erscheint er hier.", "", "archive")}</div>`;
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
    qsa("[data-src]", el).forEach((c) => { const on = +c.dataset.src === i; c.classList.toggle("on", on); qs(".src-pick", c).setAttribute("aria-pressed", on); });
    qs("[data-from]", list).textContent = x ? `Sicherungen auf „${x.label}“` : "Alle Sicherungen";
    history.replaceState({}, "", x ? srcHref(x) : "/wiederherstellen");
    act.innerHTML = x && x.kind === "usb" && x.mounted && can("operator") ? `<button class="btn gray" type="button" data-eject>${icon("eject")} Platte aushängen</button>` : "";
    const ej = qs("[data-eject]", act);
    if (ej) ej.onclick = () => run(ej, async () => { await POST(`/api/pbs/${x.server}/datastores/${enc(x.store)}/unmount`); await new Promise((r) => setTimeout(r, 2500)); go("/wiederherstellen"); }, `„${x.label}“ wird ausgehängt und kann danach abgezogen werden.`);
    const usable = !x || x.mounted;
    search.hidden = !usable;
    if (!usable) {
      const plugged = x.kind === "usb" && x.present;
      rowsBox.innerHTML = `<div class="src-note">${plugged
        ? callout("yellow", "Die Platte steckt, ist aber nicht eingehängt", "Zum Wiederherstellen muss sie eingehängt sein.", `<button class="btn sm" type="button" data-mount2>${icon("download")} Einhängen</button>`)
        : callout("yellow", x.kind === "usb" ? "Die Platte ist nicht angesteckt" : "Die Quelle ist nicht verfügbar", x.kind === "usb" ? "Bitte die USB-Platte anstecken und die Seite neu laden." : esc(x.error || ""), `<button class="btn gray sm" type="button" data-reload>${icon("refresh")} Neu laden</button>`)}</div>`;
      const m = qs("[data-mount2]", rowsBox), rl = qs("[data-reload]", rowsBox);
      if (m) m.onclick = () => mount(m, x);
      if (rl) rl.onclick = render;
      return;
    }
    if (!read.has(i)) {
      rowsBox.innerHTML = `<div class="flush-pad flex"><span class="spinner"></span> Lade …</div>`;
      try {
        if (x) read.set(i, (await GET(`/api/restore/source?pbs=${enc(x.server)}&store=${enc(x.store)}`)).guests);
        else {
          const data = await GET("/api/guests");
          if (token !== pageToken) return;
          read.set(i, data.guests.filter((g) => g.backups.length));
          qs("[data-errs]", el).innerHTML = (data.errors || []).map((e) => callout("red", "Nicht alles erreichbar", esc(e))).join("");
        }
      } catch (e) {
        if (token === pageToken && n === turn) rowsBox.innerHTML = `<div class="src-note">${callout("red", "Inhalt nicht lesbar", esc(e.message))}</div>`;
        return;
      }
    }
    if (token !== pageToken || n !== turn) return; // another source was clicked meanwhile
    guests = read.get(i);
    draw();
  };
  qsa("[data-src]", el).forEach((c) => qs(".src-pick", c).onclick = () => {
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
  box.innerHTML = `<div class="panel flex"><span class="spinner"></span> Lade Host- und Appliance-Sicherungen …</div>`;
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
  const rows = hosts.map(({ v, n }) => `<tr><td data-l="Sicherung"><div class="t-main"><span class="tag mono">Host</span> ${esc(n.node)}</div><div class="t-sub">${esc(v.cluster_name)} · /etc, /root, Systeminfo</div></td>
      <td data-l="Letzte Sicherung">${fmtTime(n.snapshots[0].time, true)}<div class="t-sub">${fmtAgo(n.snapshots[0].time)}</div></td>
      <td data-l="Stände" class="small">${n.snapshots.length}</td>
      <td data-l="Gesichert auf" class="small">${esc(v.target?.datastore || "")}</td>
      <td class="act"><a class="btn sm" href="/hosts?cluster=${enc(v.cluster)}&node=${enc(n.node)}" data-go>${icon("restore")} Auswählen</a></td></tr>`);
  for (const v of (lx?.servers || []).filter((x) => x.snapshots.length)) {
    rows.push(`<tr><td data-l="Sicherung"><div class="t-main"><span class="tag mono">${v.pbs ? "PBS" : "Linux"}</span> ${esc(v.name)}</div><div class="t-sub">${v.pbs ? "Konfiguration des Backup-Servers" : esc(v.paths.join(", "))} · Systeminfo</div></td>
      <td data-l="Letzte Sicherung">${fmtTime(v.snapshots[0].time, true)}<div class="t-sub">${fmtAgo(v.snapshots[0].time)}</div></td>
      <td data-l="Stände" class="small">${v.snapshots.length}</td>
      <td data-l="Gesichert auf" class="small">${esc(v.store)}${v.ns ? " / " + esc(v.ns) : ""}</td>
      <td class="act"><a class="btn sm" href="/linux-server?id=${enc(v.id)}" data-go>${icon("restore")} Auswählen</a></td></tr>`);
  }
  rows.push(`<tr><td data-l="Sicherung"><div class="t-main"><span class="tag mono">PK95</span> Diese Appliance</div><div class="t-sub">Einstellungen, Verbindungen, Pläne, Konten</div></td>
      <td data-l="Letzte Sicherung">${cfg.length ? `${fmtTime(cfg[0].time, true)}<div class="t-sub">${fmtAgo(cfg[0].time)}</div>` : '<span class="muted">keine im Datastore – aus Datei möglich</span>'}</td>
      <td data-l="Stände" class="small">${cfg.length || "—"}</td>
      <td data-l="Gesichert auf" class="small">${where(cfg)}</td>
      <td class="act"><button class="btn sm" type="button" data-cfgrestore>${icon("restore")} Wiederherstellen</button></td></tr>`);
  box.innerHTML = `<div class="panel flush"><div class="panel-head"><div class="panel-title">Hosts, Linux-Server und diese Appliance</div></div>
    <div class="table-wrap"><table class="resp"><thead><tr><th>Sicherung</th><th>Letzte Sicherung</th><th>Stände</th><th>Gesichert auf</th><th></th></tr></thead><tbody>${rows.join("")}</tbody></table></div>
    ${hosts.length ? "" : `<p class="hint" style="padding:0 16px 12px">Noch keine Host-Sicherung – einrichten unter <a href="/hosts" data-go>Hosts</a>.</p>`}</div>`;
  qs("[data-cfgrestore]", box).onclick = () => restoreConfigDialog();
}

// deleteGuestDialog deletes all backups of a guest: it shows where they lie (all Backup Servers
// and datastores), warns while a backup job still saves the guest, and wants the ID typed.
// Protected backups stay; disks that are not plugged in are listed but cannot be cleaned now.
// cluster is the guest's Proxmox VE (optional): only places that belong to it are ticked at first.
async function deleteGuestDialog(typ, id, name, done, cluster) {
  const kind = typ === "ct" ? "Container" : "VM";
  const d = openDialog(`${dlgHead({ ic: "trash", tone: "red", title: `Alle Sicherungen von ${kind} ${esc(id)}${name ? " " + esc(name) : ""} löschen`, text: "Gelöschte Sicherungen lassen sich nicht zurückholen. Der Platz wird beim nächsten „Speicher freigeben“ frei." })}
    <form class="dlg-body" data-form novalidate><div data-body><div class="flex"><span class="spinner"></span> Suche auf allen Backup-Servern …</div></div></form>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Abbrechen</button><button class="btn red" type="button" data-go-del disabled>Löschen</button></div>`, "wide");
  qs("[data-form]", d).addEventListener("submit", (e) => e.preventDefault());
  let r;
  try { r = await GET(`/api/guests/backups?type=${typ}&bid=${enc(id)}${cluster ? "&cluster=" + enc(cluster) : ""}`); }
  catch (e) { qs("[data-body]", d).innerHTML = `<div class="form-error">${esc(e.message)}</div>`; return; }
  const kindName = { fixed: "", cloud: "Cloud", usb: "Wechselplatte", archive: "Archiv-Platte" };
  const body = qs("[data-body]", d);
  body.innerHTML = (r.in_job.length ? callout("yellow", `Noch im Sicherungsjob (${esc(r.in_job.join(", "))})`,
      `Der nächste Lauf legt wieder eine Sicherung an. Erst unter <a href="/jobs" data-go>Sicherungsjobs</a> herausnehmen oder in Proxmox VE ausschließen.`) : "") +
    (r.errors.length ? callout("yellow", "Nicht alles erreichbar", esc(r.errors.join(" · "))) : "") +
    (r.places.some((p) => p.mounted && !p.match) ? callout("yellow", "Nicht alles angehakt", "Manche Orte können Sicherungen eines anderen Gastes mit derselben ID enthalten (anderer Cluster). Bitte Cluster und Namen prüfen.") : "") +
    (r.places.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th></th><th>Wo</th><th class="num">Stände</th><th>Neueste</th></tr></thead><tbody>
      ${r.places.map((p, i) => `<tr><td><input type="checkbox" data-place="${i}" ${p.mounted ? (p.match ? "checked" : "") : "disabled"} aria-label="${esc(p.server_name)} / ${esc(p.store)}${p.ns ? " / " + esc(p.ns) : ""}"></td>
        <td data-l="Wo"><b>${esc(p.server_name)} / ${esc(p.store)}${p.ns ? " / " + esc(p.ns) : ""}</b>${kindName[p.kind] ? ` ${pill(kindName[p.kind], "blue")}` : ""}${p.label ? `<div class="t-sub">${esc(p.label)}</div>` : ""}
          ${p.cluster || p.guest ? `<div class="t-sub">${[p.cluster ? "Cluster " + esc(p.cluster) : "", p.guest ? "Name " + esc(p.guest) : ""].filter(Boolean).join(" · ")}</div>` : ""}
          ${p.mounted ? "" : `<div class="t-sub">nicht angesteckt – beim nächsten Anstecken hier löschen</div>`}</td>
        <td data-l="Stände" class="num">${p.count}${p.protected ? `<div class="t-sub">${p.protected} geschützt, bleib${p.protected === 1 ? "t" : "en"}</div>` : ""}</td>
        <td data-l="Neueste">${fmtTime(p.last, true)}</td></tr>`).join("")}</tbody></table></div>
      <div class="field"><label class="fl" for="del-confirm">Zur Bestätigung die ID <b class="mono">${esc(id)}</b> eintippen</label><input type="text" id="del-confirm" class="mono" data-confirm autocomplete="off" inputmode="numeric"></div>
      <div class="field"><label class="fl" for="del-pw">Und dein Passwort</label><input type="password" id="del-pw" data-pw autocomplete="current-password"><span class="err" data-err hidden></span></div>`
    : empty("Keine Sicherungen gefunden", "Auf keinem verbundenen Backup-Server liegt eine Sicherung davon.", "", "archive"));
  qsa("a[data-go]", body).forEach((a) => a.addEventListener("click", () => d.close()));
  const btn = qs("[data-go-del]", d);
  const chosen = () => qsa("[data-place]", d).filter((c) => c.checked).map((c) => r.places[+c.dataset.place]);
  const update = () => {
    const list = chosen();
    const n = list.reduce((a, p) => a + p.count - p.protected, 0);
    btn.textContent = n === 1 ? "1 Sicherung löschen" : `${n} Sicherungen löschen`;
    btn.disabled = !n || (qs("[data-confirm]", d) || {}).value !== id || !(qs("[data-pw]", d) || {}).value;
  };
  body.addEventListener("input", update);
  body.addEventListener("change", update);
  update();
  btn.onclick = async () => {
    btn.disabled = true;
    d.dataset.busy = "1";
    btn.innerHTML = `<span class="spinner"></span> Löscht …`;
    const errBox = qs("[data-err]", d);
    errBox.hidden = true;
    let token;
    try { token = (await POST("/api/account/confirm", { password: qs("[data-pw]", d).value })).token; }
    catch (e) {
      delete d.dataset.busy;
      errBox.hidden = false;
      errBox.textContent = e.message;
      qs("[data-pw]", d).select();
      update();
      return;
    }
    try {
      const places = chosen().map((p) => `${p.server}/${p.store}${p.ns ? "/" + p.ns : ""}`).join(",");
      const res = await DEL(`/api/guests/backups?type=${typ}&bid=${enc(id)}&confirm=${enc(qs("[data-confirm]", d).value)}&places=${enc(places)}`, confirmHeader(token));
      delete d.dataset.busy;
      d.close();
      const extra = [res.kept.length ? `Geschützt geblieben: ${res.kept.join(", ")}` : "", res.failed.length ? `Nicht gelöscht: ${res.failed.join("; ")}` : ""].filter(Boolean).join(" · ");
      toast(`${res.deleted} ${res.deleted === 1 ? "Sicherung" : "Sicherungen"} von ${kind} ${id} gelöscht.${extra ? " " + extra : ""}`, res.failed.length ? "error" : "ok");
      done();
    } catch (e) { delete d.dataset.busy; toastErr(e); update(); }
  };
}

// Step 2 and 3: which backup, then files or the whole guest.
async function restoreGuest(el, token, g, source) {
  const typ = g.type === "lxc" ? "ct" : "vm";
  const kind = typ === "ct" ? "Container" : "VM";
  // browse is the open folder path of the file browser; it survives switching to another backup.
  let src = 0, snaps = [], sel = null, browse = null, odd = new Map(); // odd: time → finding of an unusual backup
  const where = g.node ? `${kind} auf ${esc(g.node)} (${esc(g.cluster_name)})` : `${kind}, in keinem verbundenen Proxmox VE – wird in ${esc(g.cluster_name)} wiederhergestellt`;
  if (token === pageToken) drawTitle(`${g.vmid} ${g.name || ""} wiederherstellen`);
  el.innerHTML = pageHead(`${g.vmid} ${esc(g.name || "")} wiederherstellen`, where + (source ? ` · Quelle: ${esc(source.label)}` : ""), "",
    source ? [srcHref(source), "Zurück zu „" + source.label + "“"] : ["/wiederherstellen", "Anderen Server wählen"]) +
    `<div class="grid grid-restore">
      <div class="panel flush"><div class="panel-head"><div class="panel-title">1. Stand wählen</div>${can("admin") ? `<button class="link-btn small" type="button" data-delall>Alle Sicherungen löschen …</button>` : ""}</div>
        ${g.backups.length > 1 ? `<div style="padding:0 16px 12px">${field({ name: "src", label: "Sicherungen auf", type: "select", options: g.backups.map((b, i) => [i, `${b.server_name} / ${b.store}${b.ns ? " / " + b.ns : ""} (${b.count})`]) })}</div>` : `<p class="panel-intro">${esc(g.backups[0].server_name)} / ${esc(g.backups[0].store)}${g.backups[0].ns ? " / " + esc(g.backups[0].ns) : ""}</p>`}
        <div data-snaps><div class="row flex"><span class="spinner"></span> Lade …</div></div></div>
      <div data-right></div></div>`;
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
      r.closest("label").scrollIntoView({ block: "nearest" });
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
    if (before && before.comment && g.name && sn.comment === g.name && before.comment !== g.name) parts.push(`Der Stand vom ${fmtTime(before["backup-time"], true)} heißt noch „${esc(before.comment)}“. Wurde die ID ${g.vmid} neu vergeben, vergleicht die Appliance zwei verschiedene Server – das würde die Meldung erklären.`);
    if (can("files")) parts.push("Unter „Dateien und Ordner“ steht bei jeder Datei, wann sie zuletzt geändert wurde.");
    if (a.ack_at) { const t = ackedText(a); parts.push(t[0].toUpperCase() + t.slice(1) + "."); }
    else if (kept && kept.protected) parts.push(`Bis die Meldung geprüft ist, bleibt der Stand vom ${fmtTime(a.kept, true)} geschützt.`);
    return callout(a.ack_at ? "" : "yellow", `Auffällig: ${a.text}`, parts.join(" "), !a.ack_at && can("operator") ? `<button class="btn gray sm" type="button" data-ack>${icon("check")} Geprüft</button>` : "");
  };

  const drawRight = () => {
    const right = qs("[data-right]", el);
    if (!sel) { right.innerHTML = `<div class="panel">${empty("Links einen Stand wählen", "", "", "calendar")}</div>`; return; }
    right.innerHTML = oddNote() + `<div class="panel"><div class="panel-head"><div><div class="panel-title">2. Was wiederherstellen?</div><div class="muted small">Stand vom ${fmtTime(sel, true)}</div></div></div>
        ${can("files") ? `<div class="radio-cards">
          <button type="button" class="radio-card" data-files>${icon("folder")}<span><b>Dateien und Ordner</b><small>Einzelne Dateien aus der Sicherung herunterladen${can("operator") && g.exists ? " oder direkt zurück in den Gast schreiben" : ""}. ${typ === "ct" ? "Der Container" : "Die VM"} läuft dabei normal weiter.</small></span></button>
          ${can("operator") ? `<button type="button" class="radio-card" data-whole>${icon("restore")}<span><b>Ganze${typ === "ct" ? "n Container" : " VM"}</b><small>Als neue${typ === "ct" ? "n Container" : " VM"} neben dem Original oder das Original ersetzen.</small></span></button>` : ""}
          ${can("operator") && typ === "vm" ? `<button type="button" class="radio-card" data-disk>${icon("disk")}<span><b>Einzelne Disk</b><small>Eine Platte aus der Sicherung zusätzlich an eine VM hängen – die VM bleibt, wie sie ist.</small></span></button>` : ""}
        </div>` : `<p class="muted small" style="margin:0">Mit der Rolle „${esc(ROLE_NAMES[state.role] || "")}“ lassen sich Sicherungen nur ansehen.</p>`}</div><div data-browser></div>`;
    const ack = qs("[data-ack]", right);
    if (ack) ack.onclick = () => ackAnomaly(ack, [...odd.values()], odd.get(sel).id, () => loadSnaps(sel));
    const fb = qs("[data-files]", right), wb = qs("[data-whole]", right);
    if (fb) fb.onclick = () => { browse = fileBrowser(qs("[data-browser]", right), query(), g, typ, null, sel, ver); };
    if (fb && browse) fileBrowser(qs("[data-browser]", right), query(), g, typ, browse, sel, ver);
    if (wb) wb.onclick = () => restoreWhole(g, typ, g.backups[src], sel);
    const db = qs("[data-disk]", right);
    if (db) db.onclick = () => restoreDisk(g, g.backups[src], sel, (snaps.find((sn) => sn["backup-time"] === sel) || {}).files || []);
  };

  const loadSnaps = async (keep) => {
    const b = g.backups[src];
    const box = qs("[data-snaps]", el);
    box.innerHTML = `<div class="row flex"><span class="spinner"></span> Lade …</div>`;
    try {
      snaps = (await GET(`/api/guests/snapshots?pbs=${enc(b.server)}&store=${enc(b.store)}${b.ns ? "&ns=" + enc(b.ns) : ""}&type=${typ}&bid=${g.vmid}`)).snapshots;
      // Unusual backups of this guest on this datastore (see VMs & Container).
      const an = (await GET("/api/anomalies").catch(() => ({ anomalies: [] }))).anomalies || [];
      odd = new Map(an.filter((a) => a.server_id === b.server && a.store === b.store && (a.ns || "") === (b.ns || "") && a.type === typ && a.guest_id === String(g.vmid)).map((a) => [a.time, a]));
    } catch (e) { box.innerHTML = `<div class="row"><div class="form-error grow">${esc(e.message)}</div></div>`; return; }
    if (token !== pageToken) return;
    sel = snaps.some((sn) => sn["backup-time"] === keep) ? keep : snaps[0]?.["backup-time"] || null;
    const oddPill = (a) => a ? `<span class="flex" title="${esc(a.text + (a.ack_at ? " – als geprüft markiert" : ""))}">${pill("auffällig", a.ack_at ? "" : "amber")}</span>` : "";
    box.innerHTML = `<div class="rows" style="max-height:62vh;overflow:auto">${snaps.map((sn, i) => `
      <label class="row snap-row"><input type="radio" name="snap" value="${sn["backup-time"]}" ${sn["backup-time"] === sel ? "checked" : ""} style="accent-color:var(--c600)">
        <div class="grow"><div class="title"><b>${fmtTime(sn["backup-time"], true)}</b>${i === 0 ? pill("neueste", "blue") : ""}
          ${oddPill(odd.get(sn["backup-time"]))}${sn.protected ? pill("geschützt", "blue") : ""}
          ${keyPill(sn.fingerprint)}${sn.verification ? (sn.verification.state === "ok" ? pill("geprüft", "green") : pill("defekt", "rose")) : ""}</div>
        <div class="t-sub">${fmtAgo(sn["backup-time"])} · ${fmtBytes(sn.size)}${sn.comment ? " · " + esc(sn.comment) : ""}</div></div>
        ${can("admin") ? `<button class="ib red" type="button" data-delsnap="${sn["backup-time"]}" ${sn.protected ? "disabled" : ""}
          title="${sn.protected ? "Geschützt – erst unter Datastores → Sicherungen den Schutz aufheben" : "Diesen Stand löschen"}" aria-label="Stand vom ${fmtTime(sn["backup-time"], true)} löschen">${icon("trash")}</button>` : ""}</label>`).join("") || `<div class="row muted">Keine Stände.</div>`}</div>`;
    qsa('[name="snap"]', box).forEach((r) => r.onchange = () => { sel = +r.value; drawRight(); });
    qsa("[data-delsnap]", box).forEach((btn) => btn.onclick = async (e) => {
      e.preventDefault(); // the button sits in the label of the radio
      e.stopPropagation();
      const t = +btn.dataset.delsnap;
      const token = await askPassword({ title: `Stand vom ${fmtTime(t, true)} löschen?`, button: "Löschen",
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
    el.insertAdjacentHTML("beforebegin", `<div class="row row-label">Laufwerke</div>` + all.map((d, i) => `<div class="row${d.p.sys ? " hit" : ""}" style="align-items:center">${icon("disk")}
        <div class="grow"><a href="#" data-drive="${i}"><b>${esc(d.p.name)}</b></a><div class="t-sub">${esc([diskOf(d.e), where(d.e), d.e.size ? fmtBytes(d.e.size) : ""].filter(Boolean).join(" · "))}</div></div>
        ${d.p.sys ? `<button class="btn sm" type="button" data-drive="${i}">${icon("folder")} ${d.p.win ? "Laufwerk C: öffnen" : "System öffnen"}</button>` : ""}</div>`).join("") +
      `<div class="row row-label">Alle Platten</div>`);
    const rows = el.parentElement;
    el.remove();
    qsa("[data-drive]", rows).forEach((a) => a.onclick = (ev) => { ev.preventDefault(); openChain(all[+a.dataset.drive].chain); go(); });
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
    const note = missing.length ? `<div style="padding:0 16px 12px" data-missing>${callout("yellow", `„${esc(missing.join("/"))}“ gibt es in diesem Stand nicht`, "Angezeigt wird der Ordner darüber. Ein anderer Stand links zeigt den Ordner wieder, wenn es ihn dort gibt.")}</div>` : "";
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">${esc(title)}</div>${time ? `<div class="muted small">Stand vom ${fmtTime(time, true)}</div>` : ""}</div></div>
      ${note}<div class="path-bar"><div class="flex small crumbs">${stack.map((s2, i) => i < stack.length - 1 ? `<a href="#" data-crumb="${i}">${esc(s2.name)}</a> /` : `<b>${esc(s2.name)}</b>`).join(" ")}</div>
        <form class="path-go" data-goto><input type="text" data-gopath value="${esc(here())}" placeholder="Pfad, z. B. /var/www oder C:\\Users" aria-label="Pfad öffnen" autocomplete="off" spellcheck="false"><button class="btn gray sm" type="submit">Öffnen</button></form></div>
      <div data-goerr></div>
      <div class="rows" data-entries><div class="row flex"><span class="spinner"></span> Sicherung wird geöffnet …${typ === "vm" && fresh ? " Bei VMs startet Proxmox dafür kurz eine Hilfs-VM, das dauert bis zu einer Minute." : ""}</div></div></div>`;
    qsa("[data-crumb]", box).forEach((a) => a.onclick = (e) => { e.preventDefault(); stack.length = +a.dataset.crumb + 1; go(); });
    qs("[data-goto]", box).onsubmit = async (e) => {
      e.preventDefault();
      const input = qs("[data-gopath]", box), err = qs("[data-goerr]", box), btn = qs("[data-goto] button", box);
      if (!input.value.trim()) return input.focus();
      btn.disabled = true;
      const progress = (msg) => { err.innerHTML = `<div style="padding:0 16px 12px" class="flex small muted"><span class="spinner"></span> ${esc(msg)}${typ === "vm" ? " Proxmox liest dafür die Platten über eine Hilfs-VM, das kann bis zu einer Minute dauern." : ""}</div>`; };
      try { await gotoPath(input.value, progress); }
      catch (e2) { btn.disabled = false; if (err.isConnected) err.innerHTML = `<div style="padding:0 16px 12px"><div class="form-error">${esc(e2.message)}</div></div>`; }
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
      qs("[data-entries]", box).innerHTML = `<div class="row"><div class="form-error grow">${esc(e.message)}</div></div>`; return;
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
      qs("[data-entries]", box).innerHTML = `<div class="row flex"><span class="spinner"></span> Partitionen werden erkannt …</div>`;
      const infos = await Promise.all(roots.map(probe));
      if (!box.isConnected || view !== views) return;
      roots.forEach((e, i) => info.set(e.filepath, infos[i]));
    }
    const rk = (e) => info.has(e.filepath) ? rank(info.get(e.filepath)) : 0;
    const list = r.entries.slice().sort((a, b) => (a.type === "f") - (b.type === "f") || rk(a) - rk(b) || a.text.localeCompare(b.text, "de", { numeric: true }));
    const dl = (e) => `/api/restore/download?${query}&path=${enc(e.filepath)}&name=${enc(e.text)}${e.type === "f" ? "" : "&dir=1"}`;
    const drivesSlot = typ === "vm" && stack.length === 1 ? `<div class="row flex muted" data-drives><span class="spinner"></span> Laufwerke werden erkannt …</div>` : "";
    qs("[data-entries]", box).innerHTML = (stack.length > 1 ? `<div class="row" style="cursor:pointer" data-up>${icon("back")} <span class="grow">Eine Ebene zurück</span></div>` : "") + drivesSlot +
      (list.map((e, i) => {
        const p = info.get(e.filepath);
        const folder = e.type !== "f" && e.type !== "l" && e.type !== "h" && (!p || p.ok);
        const label = p ? (p.ok ? p.name : "Nicht lesbar") : e.type === "v" ? (e.text.startsWith("drive-") ? "Platte " + e.text.replace(/^drive-|\.img\.fidx$/g, "") : arch(e.text)) : e.text;
        const sub = p ? [where(e), e.size ? fmtBytes(e.size) : "", p.ok ? "" : "kein Dateisystem, das Proxmox öffnen kann (z. B. reservierter Bereich)"].filter(Boolean).join(" · ")
          : `${e.type === "f" ? fmtBytes(e.size) + " · " : ""}${e.mtime ? fmtTime(e.mtime, true) : ""}`;
        return `<div class="row${p?.sys ? " hit" : ""}" style="align-items:center" data-row="${i}">${icon(p ? "disk" : typeIcon[e.type] || "copy")}
          <div class="grow"${e.type === "f" && canWriteBack ? ' style="min-width:10em"' : ""}>${folder ? `<a href="#" data-open="${i}"><b>${esc(label)}</b></a>` : `<span${p ? ' class="muted"' : ""}>${esc(label)}</span>`}
            <div class="t-sub">${esc(sub)}</div></div>
          ${e.type === "f" && ver ? `<button class="btn gray sm" type="button" data-ver="${i}" title="In welchen Ständen es diese Datei gibt und wann sie sich geändert hat">${icon("clock")} Versionen</button>` : ""}
          ${e.type === "f" && canWriteBack ? `<button class="btn gray sm" type="button" data-wb="${i}" ${e.size > WRITEBACK_MAX ? `disabled title="Größer als ${fmtBytes(WRITEBACK_MAX)} – bitte herunterladen"` : `title="In den Gast zurückschreiben: diese Datei direkt in den laufenden Gast legen"`} aria-label="${esc(e.text)} in den Gast zurückschreiben">${icon("upload")} In den Gast</button>` : ""}
          ${e.type === "v" || (p && !p.ok) ? "" : `<a class="btn gray sm" href="${dl(e)}" download>${icon("download")} ${folder ? "Ordner (ZIP)" : "Herunterladen"}</a>`}</div>`;
      }).join("") || `<div class="row muted">Dieser Ordner ist leer.</div>`);
    if (drivesSlot) drives(view);
    const up = qs("[data-up]", box);
    if (up) up.onclick = () => { stack.pop(); go(); };
    qsa("[data-ver]", box).forEach((b) => b.onclick = () => versionsDialog(list[+b.dataset.ver], cur.path, typ, ver, time));
    qsa("[data-wb]", box).forEach((b) => b.onclick = () => writebackDialog(b, list[+b.dataset.wb], query, g, typ, time));
    qsa("[data-open]", box).forEach((a) => a.onclick = (e2) => { e2.preventDefault(); const e = list[+a.dataset.open]; stack.push({ name: crumbName(e), path: e.filepath }); go(); });
    // A path that ends in a file: it is not a missing folder, mark the file instead.
    const missingNow = want.stack.slice(stack.length);
    const hit = missingNow.length === 1 ? list.findIndex((e) => e.text === missingNow[0].name && e.type !== "d" && e.type !== "v") : -1;
    if (hit >= 0) {
      qs("[data-missing]", box)?.remove();
      const row = qs(`[data-row="${hit}"]`, box);
      row.classList.add("hit");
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
// lets the user confirm or change the target.
async function writebackDialog(btn, file, query, g, typ, time) {
  const q = `${query}&path=${enc(file.filepath)}`;
  const info = await run(btn, () => GET(`/api/restore/writeback?${q}`));
  if (!info) return;
  const kind = typ === "ct" ? "Container" : "VM";
  const how = typ === "ct"
    ? "Die Appliance überträgt die Datei per SSH auf den Knoten " + esc(info.node) + " und legt sie mit <span class=\"mono\">pct push</span> in den Container."
    : "Die Appliance schreibt die Datei über den Gast-Agent in die VM.";
  formDialog({
    title: `„${file.text}“ in den Gast zurückschreiben`, ic: "upload", button: "Zurückschreiben",
    text: `Aus dem Stand vom <b>${fmtTime(time, true)}</b> direkt in ${kind} ${info.vmid} ${esc(info.name || "")} (${esc(info.node)}), ${fmtBytes(info.size)}. ${how} Erst wenn sie vollständig angekommen und geprüft ist (Größe und SHA-256), kommt sie an ihren Platz.`,
    fields: [
      { name: "target", label: "Ziel im Gast", value: info.target, mono: true, wide: true, required: true,
        hint: info.os === "windows" ? "Vollständiger Windows-Pfad. Die Sicherung kennt den Laufwerksbuchstaben nicht – bitte prüfen. Der Ordner muss im Gast vorhanden sein." : "Vollständiger Pfad, wie die Datei in der Sicherung lag. Der Ordner muss im Gast vorhanden sein." },
      { name: "overwrite", type: "checkbox", label: "Vorhandene Datei ersetzen", value: false, wide: true,
        hint: "Aus: Gibt es die Datei schon, bleibt sie unangetastet und die zurückgeholte kommt als „Name.wiederhergestellt-JJJJMMTT-HHMM.Endung“ daneben." },
    ],
    submit: async (v) => {
      const job = await POST(`/api/restore/writeback?${q}`, { target: v.target.trim(), overwrite: v.overwrite });
      writebackJobDialog(job);
    },
  });
}

function writebackJobDialog(job) {
  const kind = job.type === "ct" ? "Container" : "VM";
  const dlg = openDialog(`${dlgHead({ ic: "upload", title: `Datei wird in ${kind} ${job.vmid} zurückgeschrieben`, text: `${esc(job.source)} aus dem Stand vom ${fmtTime(job.time, true)} nach <span class="mono">${esc(job.target)}</span>.` })}
    <div class="dlg-body" data-body></div>
    <div class="dlg-foot"><span class="muted small" style="flex:1" data-bg>Läuft im Hintergrund weiter, wenn du das Fenster schließt.</span><button class="btn" type="button" data-close>Schließen</button></div>`, "wide");
  const order = ["read", "write", "verify", "done"];
  const draw = (j) => {
    const at = j.phase === "error" ? -1 : order.indexOf(j.phase);
    const step = (i, text, sub) => {
      const st = j.phase === "error" ? "" : at > i ? "done" : at === i ? "run" : "";
      return `<div class="row" style="align-items:center">${st === "done" ? `<span class="good">${icon("check")}</span>` : st === "run" ? '<span class="spinner"></span>' : `<span class="muted">${icon("clock")}</span>`}
        <div class="grow"><div class="title">${text}</div>${sub ? `<div class="t-sub">${sub}</div>` : ""}</div></div>`;
    };
    qs("[data-bg]", dlg).hidden = j.phase === "done" || j.phase === "error";
    const pct = j.phase === "write" && j.percent > 0 ? `${Math.round(j.percent)} % · ${fmtBytes(j.written)} von ${fmtBytes(j.size)}` : "";
    qs("[data-body]", dlg).innerHTML = `<div class="rows">
        ${step(0, "Aus der Sicherung lesen", j.size ? fmtBytes(j.size) : "")}
        ${step(1, job.type === "ct" ? "Auf den Knoten übertragen und in den Container legen" : "Über den Gast-Agent in die VM schreiben", pct)}
        ${step(2, "Prüfen und an ihren Platz legen", "Größe und SHA-256, dann umbenennen")}</div>
      ${j.phase === "done" ? `<div class="mt">${callout("green", j.replaced ? "Datei ersetzt" : "Datei zurückgeschrieben", `Jetzt unter <span class="mono">${esc(j.final)}</span>.${j.final !== j.target ? " Die vorhandene Datei am Ziel ist unverändert geblieben." : ""}`)}</div>` : ""}
      ${j.phase === "error" ? `<div class="mt">${callout("red", "Nicht geklappt", esc(j.error))}</div>` : ""}`;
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
  const dlg = openDialog(`${dlgHead({ ic: "clock", title: `Versionen von „${esc(file.text)}“`, text: `Sucht die Datei im selben Ordner aller ${res.length} Stände dieser Quelle.${typ === "vm" ? " Bei VMs startet Proxmox für jeden Stand eine Hilfs-VM – das dauert je Stand bis zu einer Minute." : ""}` })}
    <div class="dlg-body"><div class="flex" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px"><span class="small muted flex" data-sum></span>
      <label class="check"><input type="checkbox" data-only checked> Nur Stände mit Änderung</label></div>
      <div class="table-wrap"><table class="resp"><thead><tr><th>Stand</th><th>Datei geändert am</th><th class="num">Größe</th><th>Status</th><th></th></tr></thead><tbody data-rows></tbody></table></div></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-close>Schließen</button></div>`, "xwide");
  dlg.addEventListener("close", () => { stopped = true; });
  qs("[data-only]", dlg).onchange = (e) => { only = e.target.checked; draw(); };
  const same = (a, b) => a.size === b.size && a.mtime === b.mtime;
  // status compares a backup with the next older one (res is newest first).
  const status = (r, older) => {
    if (r.state === "wait") return ["wait"];
    if (r.state === "error") return ["error"];
    if (!older) return r.state === "ok" ? ["first", "älteste", "blue"] : ["gone"];
    if (older.state === "wait") return [r.state === "ok" ? "pending" : "gone"];
    if (r.state === "missing") return older.state === "ok" ? ["deleted", "fehlt ab hier", "amber"] : ["gone"];
    if (older.state !== "ok") return older.state === "missing" ? ["new", "neu", "blue"] : ["new", "vorhanden", ""];
    return same(r, older) ? ["same", "unverändert", ""] : ["changed", "geändert", "blue"];
  };
  const draw = () => {
    const done = res.filter((r) => r.state !== "wait").length;
    const oks = res.filter((r) => r.state === "ok");
    const kinds = oks.reduce((n, r, i) => n + (i === oks.length - 1 || !same(r, oks[i + 1]) ? 1 : 0), 0);
    qs("[data-sum]", dlg).innerHTML = (done < res.length ? `<span class="spinner"></span> Stand ${done} von ${res.length} geprüft · ` : "") +
      `In ${oks.length} von ${res.length} Ständen vorhanden${oks.length ? ` · ${kinds} ${kinds === 1 ? "Fassung" : "verschiedene Fassungen"}` : ""}`;
    const all = res.map((r, i) => [r, status(r, res[i + 1])]);
    // until names the newest backup that still holds the same version as row i.
    const until = (i) => { let j = i; while (j > 0 && all[j - 1][1][0] === "same") j--; return j < i ? res[j].t : 0; };
    const rows = all.map(([r, st], i) => [r, st, until(i)]).filter(([, st]) => !only || !["same", "gone"].includes(st[0]));
    qs("[data-rows]", dlg).innerHTML = rows.map(([r, st, upto]) => `<tr>
        <td data-l="Stand" style="white-space:nowrap"><b>${fmtTime(r.t, true)}</b>${r.t === current ? ` ${pill("geöffnet", "blue")}` : ""}<div class="t-sub">${fmtAgo(r.t)}</div></td>
        <td data-l="Geändert am">${r.state === "ok" && r.mtime ? fmtTime(r.mtime, true) : "–"}</td>
        <td data-l="Größe" class="num">${r.state === "ok" ? fmtBytes(r.size) : "–"}</td>
        <td data-l="Status" style="white-space:nowrap">${st[0] === "wait" || st[0] === "pending" ? `<span class="muted small">${st[0] === "wait" ? "wird gelesen …" : "vorhanden"}</span>` : st[0] === "error" ? `<span title="${esc(r.err)}">${pill("nicht lesbar", "rose")}</span>` : st[0] === "gone" ? `<span class="muted small">nicht vorhanden</span>` : pill(st[1], st[2])}${upto ? `<div class="t-sub">gleich bis ${new Date(upto * 1000).toLocaleDateString("de-DE")}${upto === current ? " (geöffnet)" : ""}</div>` : ""}</td>
        <td class="act" style="white-space:nowrap">${r.t !== current && r.state !== "error" ? `<button class="ib" type="button" data-pick="${r.t}" title="Diesen Stand links öffnen – der Ordner bleibt">${icon("folder")}</button>` : ""}
          ${r.state === "ok" ? `<a class="ib" href="/api/restore/download?${ver.queryAt(r.t)}&path=${enc(r.filepath)}&name=${enc(file.text)}" download title="Diese Fassung herunterladen">${icon("download")}</a>` : ""}</td></tr>`).join("") ||
      `<tr><td colspan="5" class="muted">${done < res.length ? "Noch keine Änderung gefunden …" : "Die Datei ist in allen Ständen gleich."}</td></tr>`;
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
    title: `Disk aus ${g.vmid} ${g.name} zurückholen`, ic: "disk", button: "Disk zurückholen", grid: "cols-2",
    text: `Stand vom <b>${fmtTime(time, true)}</b> aus ${esc(b.server_name)} / ${esc(b.store)}.`,
    fields: [
      { name: "drive", label: "Disk aus der Sicherung", type: "select", value: disks.length > 1 ? disks[1].drive : disks[0].drive, options: disks.map((d) => [d.drive, `${d.drive} – ${fmtBytes(d.size)}`]) },
      { name: "target", label: "An VM hängen", type: "select", value: vms.some((v) => v.vmid === g.vmid) ? g.vmid : vms[0].vmid,
        options: vms.map((v) => [v.vmid, `${v.vmid} ${v.name} (${v.node}${v.status === "running" ? ", läuft" : ""})`]) },
      { name: "storage", label: "Speicher für die Disk", type: "select", wide: true, options: [["", "Lade …"]] },
      { type: "html", name: "how", wide: true, html: `<div class="hint">Proxmox VE holt aus einer Sicherung nur ganze VMs. Die Appliance spielt die Sicherung darum kurz unter einer freien ID auf dem Knoten der Ziel-VM zurück (alle ${disks.length} ${disks.length === 1 ? "Disk" : "Disks"}, ${fmtBytes(all)}), hängt die gewählte Disk an die Ziel-VM und löscht den Rest wieder. Die Disk kommt <b>zusätzlich</b> an den nächsten freien Anschluss – an der VM wird nichts überschrieben, eine laufende VM sieht sie sofort.</div>` },
    ],
    onMount: async (d) => {
      const loadSt = async () => {
        const node = nodeOf(qs('[name="target"]', d).value);
        try {
          const r = await GET(`/api/pve/${g.cluster}/nodes/${enc(node)}/storages?content=images`);
          qs('[name="storage"]', d).innerHTML = r.storages.map((s2) => `<option value="${esc(s2.storage)}" ${s2.avail && s2.avail < all ? "disabled" : ""}>${esc(s2.storage)} auf ${esc(node)} (${fmtBytes(s2.avail)} frei${s2.avail && s2.avail < all ? " – zu wenig" : ""})</option>`).join("");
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
  const dlg = openDialog(`${dlgHead({ ic: "disk", title: `Disk ${esc(job.drive)} wird zurückgeholt`, text: `Aus der Sicherung von ${job.source} vom ${fmtTime(job.time, true)} an VM ${job.target} ${esc(job.target_name)} (${esc(job.node)}).` })}
    <div class="dlg-body" data-body></div>
    <div class="dlg-foot"><span class="muted small" style="flex:1" data-bg>Läuft im Hintergrund weiter, wenn du das Fenster schließt.</span><button class="btn" type="button" data-close>Schließen</button></div>`, "wide");
  dlg.addEventListener("close", () => clearTimeout(timer));
  const order = ["restore", "attach", "cleanup", "done"];
  const draw = (j) => {
    const at = j.phase === "error" ? -1 : order.indexOf(j.phase);
    const step = (i, text, sub) => {
      const st = j.phase === "error" ? "" : at > i ? "done" : at === i ? "run" : "";
      return `<div class="row" style="align-items:center">${st === "done" ? `<span class="good">${icon("check")}</span>` : st === "run" ? '<span class="spinner"></span>' : `<span class="muted">${icon("clock")}</span>`}
        <div class="grow"><div class="title">${text}</div>${sub ? `<div class="t-sub">${sub}</div>` : ""}</div></div>`;
    };
    qs("[data-bg]", dlg).hidden = j.phase === "done" || j.phase === "error";
    const pct = j.phase === "restore" && j.percent >= 0 ? `${Math.round(j.percent)} %${j.detail ? " · " + esc(j.detail) : ""}` : "";
    qs("[data-body]", dlg).innerHTML = `<div class="rows">
        ${step(0, `Sicherung als Hilfs-VM ${j.temp_id} zurückspielen`, pct || `auf ${esc(j.storage)}`)}
        ${step(1, `Disk an VM ${j.target} hängen`, j.new_disk ? `als ${esc(j.new_disk)}` : "am nächsten freien Anschluss")}
        ${step(2, `Hilfs-VM ${j.temp_id} löschen`, "mit den übrigen Disks")}</div>
      ${j.phase === "done" ? `<div class="mt">${callout("green", `${j.drive} hängt jetzt als ${j.new_disk} an VM ${j.target} ${j.target_name}`, "In der VM einbinden: unter Linux mit <span class=\"mono\">lsblk</span> suchen und einhängen, unter Windows in der Datenträgerverwaltung „Online“ schalten. Nicht mehr gebraucht? In Proxmox die Disk trennen und löschen.")}</div>` : ""}
      ${j.note ? `<div class="mt">${callout("yellow", "Hinweis", esc(j.note))}</div>` : ""}
      ${j.phase === "error" ? `<div class="mt">${callout("red", "Nicht geklappt", esc(j.error))}</div>` : ""}`;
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
  const list = `<div class="field wide" data-field="pick"><span class="fl">Server</span>
    <div class="section guest-list" style="max-height:220px;overflow:auto;gap:6px">${guests.map((g) => `<label class="check"><input type="checkbox" class="plain" data-g="${g.type === "lxc" ? "ct" : "vm"}/${g.vmid}"><span>${g.vmid} ${esc(g.name)} <span class="muted small">${guestKind(g.type)} · ${esc(g.cluster_name || "")}</span></span></label>`).join("") || '<span class="muted small">Keine Gäste gefunden.</span>'}</div><span class="err" hidden></span></div>`;
  formDialog({
    title: "Sicherungsnachweis", ic: "shield", button: "Nachweis öffnen", grid: "cols-2",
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
        qs('[data-field="pick"]', d).hidden = v.which !== "pick";
      };
      qs('[name="range"]', d).onchange = sync;
      qsa('[name="which"]', d).forEach((x) => x.onchange = sync);
      sync();
    },
    submit: async (v, d) => {
      const from = qs('[name="from"]', d).value, to = qs('[name="to"]', d).value;
      if (!from || !to || from > to) throw new Error("Zeitraum prüfen: „Von“ muss vor „Bis“ liegen.");
      const picked = v.which === "pick" ? qsa("[data-g]", d).filter((x) => x.checked).map((x) => x.dataset.g) : [];
      if (v.which === "pick" && !picked.length) throw new Error("Mindestens einen Server anhaken.");
      const q = new URLSearchParams({ from, to, for: v.for || "", guests: picked.join(",") });
      window.open("/api/proof?" + q.toString(), "_blank", "noopener");
    },
  });
}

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
    title: `${g.vmid} ${g.name} wiederherstellen`, ic: "restore", button: "Wiederherstellen",
    text: `Stand vom <b>${fmtTime(time, true)}</b> aus ${esc(b.server_name)} / ${esc(b.store)}.`,
    fields: [
      { name: "mode", type: "radio", label: "Wie?", value: "new", options: [
        ["new", `Als neue${typ === "ct" ? "r Container" : " VM"}`, "Das Original bleibt unberührt – zum Prüfen oder Vergleichen."],
        ["replace", "Original ersetzen", `${g.vmid} ${g.name} wird mit dem Stand der Sicherung überschrieben.`]] },
      { name: "vmid", label: "Neue ID", type: "number", value: next },
      { name: "node", label: "Ziel-Knoten", type: "select", value: homeNode, options: nodes.map((n) => [n, n]) },
      { name: "storage", label: "Speicher für die Disks", type: "select", options: [["", "Lade …"]] },
      { name: "confirm", label: `Zur Bestätigung ${g.vmid} eintippen`, mono: true, hint: `Alles, was seit dem ${fmtTime(time, true)} in ${g.vmid} ${g.name} geändert wurde, geht verloren. ${kind} vorher in Proxmox herunterfahren.` },
      ...(typ === "vm" ? [{ name: "live", label: "Live-Restore: VM sofort starten, Daten im Hintergrund nachladen", type: "checkbox", wide: true, hint: "Die VM ist nach Sekunden da, ist aber langsam, bis alles zurückgeladen ist." }] : []),
      { name: "start", label: "Danach starten", type: "checkbox", value: false, wide: true, hint: "Bei einer Kopie neben dem Original: Vorsicht wegen gleicher IP und gleichem Namen." },
    ],
    onMount: async (d) => {
      const form = qs("form", d);
      const show = () => {
        const v = formValues(form);
        qs('[data-field="vmid"]', d).hidden = v.mode !== "new";
        qs('[data-field="confirm"]', d).hidden = v.mode !== "replace";
        if (v.mode === "replace") qs('[name="node"]', d).value = homeNode;
        qs('[name="node"]', d).disabled = v.mode === "replace";
      };
      qsa('[name="mode"]', d).forEach((r) => r.onchange = show);
      show();
      const loadSt = async () => {
        try {
          const r = await GET(`/api/pve/${g.cluster}/nodes/${enc(qs('[name="node"]', d).value)}/storages?content=${typ === "ct" ? "rootdir" : "images"}`);
          qs('[name="storage"]', d).innerHTML = r.storages.map((s2) => `<option value="${esc(s2.storage)}">${esc(s2.storage)} (${fmtBytes(s2.avail)} frei)</option>`).join("");
        } catch (e) { showErrors(d, e); }
      };
      qs('[name="node"]', d).onchange = loadSt;
      await loadSt();
    },
    submit: async (v) => {
      const replace = v.mode === "replace";
      if (replace && !(await confirmDialog({ title: `${g.vmid} ${g.name} wirklich ersetzen?`, text: `Der aktuelle Stand wird durch die Sicherung vom ${fmtTime(time, true)} ersetzt. Das lässt sich nicht rückgängig machen.`, button: "Ersetzen" }))) return false;
      const r = await POST("/api/restore", { cluster: g.cluster, node: replace ? homeNode : v.node, pbs: b.server, store: b.store, ns: b.ns || "", type: typ, bid: String(g.vmid), time,
        vmid: Number(v.vmid), storage: v.storage, start: v.start, live: !!v.live, replace, confirm: v.confirm });
      showTask(r.source, r.upid, replace ? `${g.vmid} wird ersetzt` : `Wiederherstellung als ${v.vmid}`);
    },
  });
}

// ---------- Restore-Tests ----------
const RT_STATUS = { ok: ["Erfolgreich", "green"], warning: ["Hinweis", "amber"], error: ["Fehler", "rose"], skipped: ["Übersprungen", "amber"],
  running: ["Läuft", "blue"], pending: ["Wartet", ""], cancelled: ["Abgebrochen", "amber"] };
const rtPill = (st) => { const [l, t] = RT_STATUS[st] || [st, ""]; return pill(l, t, st === "running", st === "running"); };

// rtHistory lists the finished runs, one line each; what went wrong is named with its server and
// cut off at the end of the line (the click on the row shows everything).
function rtHistory(runs) {
  if (!runs.length) return `<div class="flush-pad">${empty("Noch kein Testlauf", "", "", "list")}</div>`;
  return `<div class="table-wrap"><table class="lines rt-history"><thead><tr><th>Zeit</th><th>Plan</th><th>Ergebnis</th><th class="num">Erfolgreich</th><th>Auffällig</th><th class="num">Dauer</th><th>Gestartet von</th><th class="num">Bericht</th></tr></thead><tbody>
    ${runs.map((x) => {
      const res = x.results || [], ok = res.filter((y) => y.status === "ok").length;
      const odd = [["error", "Fehler"], ["warning", "Hinweis"], ["skipped", "Übersprungen"]].map(([st, l]) => [st, l, res.filter((y) => y.status === st).map((y) => `${y.vmid} ${y.name}`)]).filter((y) => y[2].length);
      const text = [x.error, ...odd.map(([st, l, g]) => (st === x.status ? "" : l + ": ") + g.join(", "))].filter(Boolean).join(" · ");
      return `<tr data-show="${esc(x.id)}"><td class="l-time"><button class="link-btn" type="button" title="Einzelheiten zeigen">${fmtTime(x.start, true)}</button></td>
        <td class="l-main" title="${esc(x.plan_name)}">${esc(x.plan_name)}</td><td class="l-state">${rtPill(x.status)}</td>
        <td class="num rt-ok">${res.length ? `${ok} von ${res.length}` : "—"}</td>
        <td class="rt-odd${x.error || odd.some((y) => y[0] === "error") ? " bad" : ""}" title="${esc(text)}">${esc(text) || '<span class="muted">—</span>'}</td>
        <td class="num rt-dur">${fmtDur(x.start, x.end) || "—"}</td><td class="rt-by" title="${esc(x.by)}">${esc(x.by)}</td>
        <td class="act"><a class="ib" href="/api/restoretests/report?run=${enc(x.id)}" target="_blank" rel="noopener" title="Bericht öffnen" aria-label="Bericht vom ${fmtTime(x.start, true)} öffnen" data-noshow>${icon("list")}</a></td></tr>`;
    }).join("")}</tbody></table></div>`;
}

PAGES["/restoretests"] = async (el, token) => {
  await loadConn();
  const draw = async () => {
    const r = await GET("/api/restoretests");
    if (token !== pageToken) return;
    const plans = r.plans || [], runs = r.runs || [], act = r.active, kept = r.kept || {};
    const cl = (id) => (state.clusters.find((c) => c.id === id) || {}).name || id;
    el.innerHTML = pageHead("Restore-Tests", "Spielt regelmäßig die neueste Sicherung jedes Servers testweise zurück, startet sie abgeschottet vom Netzwerk, prüft ob das System hochkommt und löscht sie wieder – oder lässt sie als Testsystem stehen. So weißt du, dass die Sicherungen im Ernstfall funktionieren.",
      `<button class="btn" type="button" data-add>${icon("plus")} Plan anlegen</button>`) +
      (act ? `<div class="panel"><div class="panel-head"><div><div class="panel-title">Läuft gerade: ${esc(act.plan_name)}</div><div class="muted small">gestartet ${fmtTime(act.start)} von ${esc(act.by)}</div></div>
        <button class="btn red sm" type="button" data-cancel>${icon("stop")} Abbrechen</button></div>${rtTable(act, true)}</div>` : "") +
      `<div class="panel flush"><div class="panel-head"><div class="panel-title">Pläne</div></div>
        ${plans.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Plan</th><th>Quelle</th><th>Getestet auf</th><th>Zeitplan</th><th>Auswahl</th><th></th></tr></thead><tbody>
        ${plans.map((p) => `<tr class="${p.enabled ? "" : "off"}"><td data-l="Plan"><div class="t-main">${esc(p.name)}</div>${p.enabled ? "" : '<div class="t-sub">Zeitplan aus</div>'}</td>
          <td data-l="Quelle" class="small">${esc(serverName(p.pbs))} / <b>${esc(p.store)}</b></td>
          <td data-l="Getestet auf" class="small">${esc(cl(p.cluster))} · ${esc(p.node)}<div class="t-sub">Disks auf ${esc(p.storage)} · ${p.network === "bridge" ? "Netzwerk " + esc(rtNetText(p)) : "Netzwerk getrennt"}${p.keep ? " · bleiben stehen" : ""}</div></td>
          <td data-l="Zeitplan" class="small">${esc(p.schedule_text || "—")}${!p.enabled ? `<div class="t-sub">Zeitplan aus – nur „Jetzt testen“</div>` : (p.next || []).length ? `<div class="next-runs"><span class="t-sub">Nächste Tests:</span>${p.next.slice(0, 3).map((t) => `<span class="next-run">${esc(new Date(t * 1000).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }))} ${esc(new Date(t * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }))}</span>`).join("")}</div>` : ""}</td>
          <td data-l="Auswahl" class="small">${p.select === "all" ? "alle Server" : (p.select === "include" ? "nur " : "alle außer ") + esc(p.vmids)}</td>
          <td class="act"><div class="row-actions"><button class="btn sm" type="button" data-run="${p.id}" ${act ? "disabled" : ""}>${icon("play")} Jetzt testen</button>
            <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${p.id}">${icon("pencil")}</button>
            <button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${p.id}">${icon("trash")}</button></div></td></tr>`).join("")}
        </tbody></table></div>` : `<div class="flush-pad">${empty("Noch kein Plan", "Zum Beispiel: jeden Samstag um 02:00 alle Server aus dem Hauptspeicher auf pve1 testen.", `<button class="btn sm" type="button" data-add2>${icon("plus")} Plan anlegen</button>`, "shield")}</div>`}</div>
      ${keptPanels(plans, kept, cl)}
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Verlauf</div></div>
        ${rtHistory(runs.filter((x) => x.status !== "running"))}</div>
      <div class="callout"><div class="ct"><div class="ch">So bleibt der Test vom Betrieb getrennt</div><div class="cb">Jeder Server wird unter einer freien Test-ID (ab 990000) mit neuen MAC-Adressen wiederhergestellt. Vor dem Start werden die Netzwerkkarten getrennt, durchgereichte PCI- und USB-Geräte, Bind-Mounts und eingelegte ISOs entfernt, CPU und RAM begrenzt und der Autostart abgeschaltet. Vorher prüft die Appliance, ob Platz und Arbeitsspeicher reichen – sonst wird der Server übersprungen. Nach dem Test wird alles gelöscht, auch ein Speicher, den die Appliance nur für den Test in Proxmox VE eingetragen hat; Reste eines abgebrochenen Laufs räumt der nächste Lauf weg. Ein Plan kann die Gäste stattdessen als Testsystem stehen lassen – wahlweise an einer eigenen Bridge oder einem eigenen VLAN; dann ersetzt jeder Lauf sie durch frische Kopien.</div></div></div>`;
    qsa("[data-add], [data-add2]", el).forEach((b) => b.onclick = () => rtPlanForm(null, draw));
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
    qsa("[data-run]", el).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: "Restore-Test jetzt starten?", text: "Die Server werden nacheinander auf dem gewählten Knoten wiederhergestellt und gestartet. Das belastet Speicher und Netzwerk – am besten außerhalb der Arbeitszeit.", button: "Starten", tone: "blue", ic: "play" }))
        run(b, async () => { await POST(`/api/restoretests/${b.dataset.run}/run`); await draw(); }, "Restore-Test gestartet.");
    });
    const cb = qs("[data-cancel]", el);
    if (cb) cb.onclick = async () => { if (await confirmDialog({ title: "Test abbrechen?", text: "Der gerade getestete Server wird noch aufgeräumt.", button: "Abbrechen" })) run(cb, () => POST("/api/restoretests/cancel"), "Wird abgebrochen …"); };
    qsa("[data-noshow]", el).forEach((a) => a.onclick = (e) => e.stopPropagation());
    qsa("[data-show]", el).forEach((row) => row.onclick = () => {
      const x = runs.find((y) => y.id === row.dataset.show);
      const dlg = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("shield")}</span><div class="grow"><div class="dlg-title">${esc(x.plan_name)} · ${fmtTime(x.start, true)}</div><p class="dlg-text">${x.end ? "Dauer " + fmtDur(x.start, x.end) + " · " : ""}gestartet von ${esc(x.by)}</p></div>${rtPill(x.status)}</div>
        <div class="dlg-body">${x.error ? `<div class="form-error">${esc(x.error)}</div>` : ""}${rtTable(x, false)}</div>
        <div class="dlg-foot"><a class="btn gray" href="/api/restoretests/report?run=${enc(x.id)}&download=1">${icon("download")} Herunterladen</a><a class="btn" href="/api/restoretests/report?run=${enc(x.id)}" target="_blank" rel="noopener">${icon("list")} Bericht öffnen</a><span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
    });
    if (act) kickRunning();
    return !!act;
  };
  el.innerHTML = pageHead("Restore-Tests", "Lade …");
  let active = await draw();
  const loop = async () => { active = await draw(); };
  every(5000, token, async () => { if (active || Math.random() < 0.2) await loop(); });
};

// rtNetText: "vmbr1" or "vmbr1, VLAN 20".
const rtNetText = (p) => p.bridge + (p.vlan ? ", VLAN " + p.vlan : "");

// keptPanels lists the test guests plans left standing (a test system), one panel per plan.
function keptPanels(plans, kept, cl) {
  return plans.filter((p) => (kept[p.id] || []).length).map((p) => `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">Testsystem: ${esc(p.name)}</div>
      <div class="muted small">Diese Test-Gäste bleiben auf ${esc(cl(p.cluster))} · ${esc(p.node)} stehen, bis der nächste Lauf sie durch frische Kopien ersetzt. Sie haben dieselben IP-Adressen wie die Originale. Sicherungsjobs mit „Alle“ sichern sie nicht mit – die Appliance trägt sie dort als Ausnahme ein.</div></div>
      ${can("admin") ? `<button class="btn gray sm" type="button" data-delkept="${esc(p.id)}">${icon("trash")} Alle löschen</button>` : ""}</div>
    <div class="table-wrap"><table class="resp"><thead><tr><th>Test-Gast</th><th>Kopie von</th><th>Sicherung vom</th><th>Netzwerk</th><th>Test</th></tr></thead><tbody>
    ${kept[p.id].map((k) => `<tr><td data-l="Test-Gast"><div class="t-main"><span class="tag mono">${k.type === "lxc" ? "CT" : "VM"}</span> ${k.vmid} ${esc(k.name)}</div><div class="t-sub">${k.running ? '<span class="dot green"></span> lief nach dem Test weiter' : '<span class="dot"></span> nach dem Test ausgeschaltet'}</div></td>
      <td data-l="Kopie von">${esc(k.orig.split("/")[1])} ${esc(k.orig_name || "")}</td>
      <td data-l="Sicherung vom" class="small nowrap">${fmtTime(k.backup, true)}<div class="t-sub">zurückgespielt ${fmtAgo(k.restored)}</div></td>
      <td data-l="Netzwerk" class="small">${esc(k.network)}</td>
      <td data-l="Test">${rtPill(k.status)}</td></tr>`).join("")}
    </tbody></table></div></div>`).join("");
}

function rtTable(x, live) {
  return `<div class="table-wrap"><table class="resp"><thead><tr><th>Server</th><th>Status</th><th>Sicherung vom</th><th>Dauer</th><th>Ergebnis</th>${live ? "" : "<th>Bild</th>"}</tr></thead><tbody>
    ${(x.results || []).map((r) => `<tr><td data-l="Server"><div class="t-main"><span class="tag mono">${guestKind(r.type)}</span> ${esc(r.vmid)} ${esc(r.name || "")}</div>${r.test_id ? `<div class="t-sub">Test-ID ${r.test_id}${r.disk_bytes ? " · " + fmtBytes(r.disk_bytes) : ""}</div>` : ""}</td>
      <td data-l="Status">${rtPill(r.status)}${r.phase ? `<div class="t-sub">${esc(r.phase)} …</div>` : ""}</td>
      <td data-l="Sicherung vom" class="small nowrap">${fmtTime(r.backup_time, true)}</td>
      <td data-l="Dauer" class="small nowrap">${r.restore_secs ? "Restore " + fmtSecs(r.restore_secs) : ""}${r.boot_secs ? "<br>Start " + fmtSecs(r.boot_secs) : ""}</td>
      <td data-l="Ergebnis" class="small"><div class="${r.status === "error" ? "bad" : ""}">${esc(r.info || "")}${can("admin") && /braucht die Prüfung den SSH-Zugang/.test(r.info || "") ? ` <a href="/hosts?ssh=${enc(x.cluster || "")}" data-go data-close>SSH-Zugang einrichten</a>` : ""}</div>${r.hostname ? `<div class="t-sub">Hostname ${esc(r.hostname)}</div>` : ""}
        ${(r.services || []).length ? `<div class="t-sub svc-pills">Dienste: ${r.services.map((s) => `<span title="Port ${s.port} ${s.ok ? "lauscht" : "lauscht nicht"}">${pill(String(s.port), s.ok ? "green" : "rose")}</span>`).join(" ")}</div>` : ""}${(r.open_ports || []).length ? `<div class="t-sub">Offen waren: ${r.open_ports.join(", ")}</div>` : ""}${r.notes ? `<div class="t-sub">Isoliert: ${esc(r.notes)}</div>` : ""}</td>
      ${live ? "" : `<td data-l="Bild">${r.screenshot ? `<a href="/api/restoretests/screenshot?run=${enc(x.id)}&file=${enc(r.screenshot)}" target="_blank" rel="noopener"><img src="/api/restoretests/screenshot?run=${enc(x.id)}&file=${enc(r.screenshot)}" alt="Screenshot ${esc(r.vmid)}" style="width:160px;border:1px solid var(--line);border-radius:var(--r)"></a>` : '<span class="muted small">—</span>'}</td>`}</tr>`).join("") || `<tr><td colspan="6" class="muted">Noch keine Server.</td></tr>`}
  </tbody></table></div>`;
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
  formDialog({
    title: edit ? `Plan „${p.name}“ bearbeiten` : "Restore-Test-Plan anlegen", ic: "shield",
    fields: [
      { name: "name", label: "Name", value: p.name, required: true, placeholder: "Wöchentlicher Test", wide: true },
      { type: "html", wide: true, html: `<div class="section-title">Was wird getestet?</div>` },
      { name: "pbs", label: "Backup-Server", type: "select", value: p.pbs, options: state.servers.map((x) => [x.id, x.name]) },
      { name: "store", label: "Datastore", type: "select", options: [["", "Lade …"]], hint: "Auch USB-Platten: Sie werden für den Test eingehängt und danach wieder ausgehängt." },
      { name: "select", type: "radio", label: "Server", value: p.select, options: [["all", "Alle", "Jeweils die neueste Sicherung"], ["include", "Nur …", "Nur die Auswahl"], ["exclude", "Alle außer …", "Auswahl auslassen"]] },
      { type: "html", wide: true, html: guestPickHTML("Name oder ID"), name: "vmids" },
      { type: "html", wide: true, html: `<div class="section-title">Wo wird getestet?</div><div class="hint">Am besten ein Knoten und Speicher mit genug freiem Platz, nicht der Speicher der Produktiv-VMs, wenn er knapp ist.</div>` },
      { name: "cluster", label: "Proxmox VE", type: "select", value: p.cluster, options: state.clusters.map((x) => [x.id, x.name]) },
      { name: "node", label: "Knoten", type: "select", options: [["", "Lade …"]] },
      { name: "storage", label: "Speicher für die Test-Disks", type: "select", options: [["", "Lade …"]] },
      { type: "html", wide: true, html: `<div class="section-title">Wann?</div>` },
      { name: "repeat", type: "radio", label: "Rhythmus", value: p.repeat || "weekly", options: [["weekly", "Wöchentlich", "An bestimmten Wochentagen, auch alle 2–4 Wochen"], ["monthly", "Monatlich", "Z. B. erster oder letzter Sonntag, auch alle 2, 3 oder 6 Monate"]] },
      { type: "html", wide: true, name: "weekdays", html: `<span class="fl">Wochentage</span>${dayPick(p.weekdays, "data-wd")}<span class="err" hidden></span>` },
      { name: "every_weeks", label: "Wie oft", type: "select", value: p.every_weeks || 1, options: [[1, "jede Woche"], [2, "alle 2 Wochen"], [3, "alle 3 Wochen"], [4, "alle 4 Wochen"]] },
      { name: "start_date", label: "Gezählt ab", type: "date", value: p.start_date || new Date().toISOString().slice(0, 10), hint: "Die Woche dieses Datums ist eine Test-Woche." },
      { name: "month_mode", type: "radio", label: "An welchem Tag?", value: p.month_mode || "weekday", options: [["weekday", "Wochentag", "z. B. der erste oder letzte Sonntag"], ["day", "Datum", "z. B. der 15. oder der Monatsletzte"]] },
      { name: "month_week", label: "Der …", type: "select", value: p.month_week || "1", options: [["1", "erste"], ["2", "zweite"], ["3", "dritte"], ["4", "vierte"], ["last", "letzte"]] },
      { name: "month_weekday", label: "Wochentag", type: "select", value: p.month_weekday || 7, options: dayOptions() },
      { name: "month_day", label: "Tag im Monat", type: "select", value: p.month_day || 1, options: [...Array(30).keys()].map((i) => [i + 1, `${i + 1}.`]).concat([[31, "letzter Tag"]]) },
      { name: "every_months", label: "Wie oft", type: "select", value: p.every_months || 1, options: [[1, "jeden Monat"], [2, "alle 2 Monate"], [3, "alle 3 Monate (Quartal)"], [4, "alle 4 Monate"], [6, "alle 6 Monate"], [12, "einmal im Jahr"]] },
      { name: "start_month", label: "Beginnend im", type: "select", value: p.start_month || (new Date().getMonth() + 1), options: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"].map((m, i) => [i + 1, m]) },
      { name: "time", label: "Uhrzeit", type: "time", value: p.time },
      { type: "html", wide: true, name: "sched_preview", html: `<div class="sched-preview" data-sched></div>` },
      { name: "enabled", label: "Zeitplan aktiv", type: "checkbox", value: p.enabled },
      { type: "html", wide: true, html: `<div class="section-title">Dienste prüfen</div>` },
      { name: "ports", label: "Ports prüfen", type: "checkbox", value: !!p.services, wide: true, hint: "Schaut nach dem Start im Test-Gast nach, ob die Dienste laufen, z. B. 443 für einen Webserver. Ohne Haken wird nur der Start geprüft." },
      { type: "html", wide: true, name: "services", html: `<span class="fl">Ports je Server <span class="muted small" data-pcount></span></span>
        <div class="hint">Mehrere Ports mit Komma trennen. Server ohne Ports werden nur gestartet, nicht geprüft. VMs brauchen den Gast-Agenten, Container den SSH-Zugang zu den Knoten (unter Proxmox-VE-Hosts einzurichten, auch ohne Host-Sicherung).</div>
        <div class="section port-list" data-plist></div><span class="err" hidden></span>` },
      { name: "service_wait", label: "Höchstens auf Dienste warten (Min.)", type: "number", min: 1, max: 60, value: p.service_wait || 5, wide: true, hint: "Der Test geht weiter, sobald alle Ports lauschen (TCP). Domain-Controller mit mehreren Partnern brauchen ohne Netzwerk oft 20 Minuten, bis DNS startet." },
      { type: "html", wide: true, html: `<div class="section-title">Grenzen</div>` },
      { name: "max_cores", label: "Höchstens CPU-Kerne", type: "number", min: 0, value: p.max_cores, hint: "0 = wie das Original" },
      { name: "max_memory", label: "Höchstens RAM (MiB)", type: "number", min: 0, value: p.max_memory, hint: "0 = wie das Original" },
      { name: "boot_wait", label: "Wartezeit nach dem Start (s)", type: "number", min: 30, value: p.boot_wait, hint: "Bis zum Screenshot; mit Gast-Agent endet sie früher." },
      { name: "time_limit", label: "Zeitlimit je Restore (Min.)", type: "number", min: 1, value: p.time_limit },
      { name: "id_base", label: "Test-IDs ab", type: "number", min: 100, value: p.id_base, mono: true },
      { type: "html", wide: true, html: `<div class="section-title">Netzwerk der Test-Gäste</div>` },
      { name: "network", type: "radio", label: "Netzwerkkarten", value: p.network || "", wide: true, options: [["", "Getrennt", "Ohne Verbindung – der sichere Standard"], ["bridge", "Mit einem Netz verbinden", "Eine Bridge, z. B. ein eigenes Testnetz"]] },
      { name: "bridge", label: "Bridge", type: "select", options: [["", "Lade …"]] },
      { name: "vlan", label: "VLAN (optional)", type: "number", min: 1, max: 4094, value: p.vlan || "", placeholder: "ohne" },
      { type: "html", wide: true, name: "net_warn", html: callout("yellow", "Nur ein vom Betrieb getrenntes Netz", "Die Test-Gäste bekommen neue MAC-Adressen, haben aber dieselben IP-Adressen und Rechnernamen wie die Originale. Wähle eine eigene Bridge ohne Verbindung zum Produktivnetz oder ein eigenes VLAN. Dieselbe Bridge mit demselben VLAN wie beim Original lässt die Appliance getrennt.") },
      { type: "html", wide: true, html: `<div class="section-title">Nach dem Test</div>` },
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
        box.innerHTML = list.map((g) => `<div class="port-row" data-field="port-${esc(g.vmid)}"><label for="port-${esc(g.vmid)}">${esc(g.vmid)} ${esc(g.name)} <span class="muted small">${g.type ? guestKind(g.type) : esc(g.sub)}</span></label>
          <input type="text" class="mono" id="port-${esc(g.vmid)}" data-ports="${esc(g.vmid)}" value="${esc(ports.get(String(g.vmid)) || "")}" placeholder="keine Prüfung" autocomplete="off"><span class="err" hidden></span></div>`).join("") ||
          `<div class="muted small">${esc(!guests ? guestNote : v.select === "include" && !pick.value() ? "Oben unter „Server“ erst die VMs und Container wählen." : "Keine Server zum Testen.")}</div>`;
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
          rows = uniq(g).map((x) => ({ vmid: x.vmid, name: x.name || "", type: x.type, sub: `zuletzt ${fmtTime(x.last_backup, true)}${x.exists ? "" : " · gibt es nicht mehr"}` }));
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
          qs("[data-sched]", d).innerHTML = `<b>${esc(r.text)}</b>${next.length ? `<div class="t-sub">Nächste Termine: ${next.map(esc).join(" · ")}</div>` : `<div class="t-sub">Noch kein Termin – Wochentage und Uhrzeit wählen.</div>`}`;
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
          sel.innerHTML = r.storages.map((x) => `<option value="${esc(x.storage)}" ${x.storage === val ? "selected" : ""}>${esc(x.storage)} (${fmtBytes(x.avail)} frei)</option>`).join("");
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
  warning: ["Hinweis", "amber"], error: ["Fehler", "rose"], skipped: ["Übersprungen", "amber"] };
const drPill = (st) => { const [l, t] = DR_GUEST[st] || [st, ""]; const busy = st === "restoring" || st === "starting"; return pill(l, t, busy, busy); };
const DR_STAGES = [[1, "1 – zuerst"], [2, "2"], [3, "3"], [4, "4"], [5, "5 – zuletzt"]];
const drBasis = { measured: "gemessen", derived: "geschätzt", assumed: "angenommen" };

// drRunTable shows the guests of a recovery with their progress.
function drRunTable(x, live) {
  const now = Date.now() / 1000;
  return `<div class="table-wrap"><table class="resp"><thead><tr><th>Stufe</th><th>Server</th><th>Status</th><th>Dauer</th><th>Ergebnis</th><th></th></tr></thead><tbody>
    ${x.guests.map((g) => {
      const took = g.started ? (g.finished || now) - g.started : 0;
      return `<tr><td data-l="Stufe" class="small">${g.stage}</td>
      <td data-l="Server"><div class="t-main"><span class="tag mono">${guestKind(g.type)}</span> ${esc(g.id)} ${esc(g.name || "")}</div>${g.backup ? `<div class="t-sub">Sicherung vom ${fmtTime(g.backup, true)}</div>` : ""}</td>
      <td data-l="Status">${drPill(g.status)}${g.phase && g.phase.toLowerCase() !== (DR_GUEST[g.status] || [""])[0].toLowerCase() ? `<div class="t-sub">${esc(g.phase)} …</div>` : ""}</td>
      <td data-l="Dauer" class="small nowrap">${took ? rtoText(took) : "—"}${g.est ? `<div class="t-sub">geschätzt ca. ${rtoText(g.est)}</div>` : ""}</td>
      <td data-l="Ergebnis" class="small"><span class="${g.status === "error" ? "bad" : ""}">${esc(g.info || "")}</span></td>
      <td class="act">${g.upid ? `<button class="btn gray sm" type="button" data-log="${esc(g.upid)}" data-title="${esc(g.id + " " + (g.name || ""))}">${icon("list")} Protokoll</button>` : ""}</td></tr>`;
    }).join("")}
  </tbody></table></div>`;
}

PAGES["/notfall"] = async (el, token) => {
  await loadConn();
  const admin = can("admin");
  let sources = [], guests = [], picked = new Map(), loadErr = "", state0 = null;
  let opts = { src: "", cluster: state.clusters[0]?.id || "", node: "", storage: "", bridge: "", live: false, replace: false };
  el.innerHTML = pageHead("Notfall-Wiederherstellung", "Nach einem Totalausfall mehrere oder alle Server in einem Rutsch zurückholen – in der richtigen Reihenfolge: zuerst Domänencontroller, DNS und Firewall, dann Datenbanken, dann der Rest. Jeder Server kommt unter seiner ID mit seinen MAC-Adressen zurück, startet und muss laufen, bevor der nächste folgt.") + `<div data-body><div class="panel flex"><span class="spinner"></span> Lade …</div></div>`;
  const body = qs("[data-body]", el);
  const srcOf = (k) => sources.find((s) => s.server + "|" + s.store === k);
  const chosen = () => guests.filter((g) => picked.get(g.id)?.on);

  const history = (runs) => runs.filter((x) => x.status !== "running").length ? `<div class="panel flush"><div class="panel-head"><div class="panel-title">Verlauf</div></div><div class="rows">
    ${runs.filter((x) => x.status !== "running").map((x) => { const n = (st) => x.guests.filter((g) => g.status === st).length;
      return `<div class="row" style="cursor:pointer;align-items:center" data-show="${esc(x.id)}"><span class="when">${fmtTime(x.begin, true)}</span>${rtPill(x.status)}
        <div class="grow"><div class="title"><b>${x.guests.length} Server</b> <span class="muted small">aus ${esc(x.server_name)} / ${esc(x.store)} nach ${esc(x.cluster_name)} / ${esc(x.node)} · ${x.end ? "Dauer " + fmtDur(x.begin, x.end) : ""} · ${esc(x.by)}</span></div>
        <div class="flex" style="margin-top:4px">${n("ok") ? pill(n("ok") + " zurück", "green") : ""}${n("warning") ? pill(n("warning") + " Hinweis", "amber") : ""}${n("error") ? pill(n("error") + " Fehler", "rose") : ""}${n("skipped") ? pill(n("skipped") + " übersprungen", "amber") : ""}</div></div>${icon("chevron-down")}</div>`; }).join("")}
    </div></div>` : "";

  const bindLogs = (root, x) => qsa("[data-log]", root).forEach((b) => b.onclick = () => showTask("pve:" + x.cluster, b.dataset.log, "Wiederherstellung " + b.dataset.title));

  // progress of the running recovery
  const drawActive = (a) => {
    const left = a.guests.filter((g) => g.status === "waiting").reduce((s, g) => s + (g.est || 0), 0);
    const cur = a.guests.find((g) => g.status === "restoring" || g.status === "starting");
    const curLeft = cur && cur.est ? Math.max(0, cur.est - (Date.now() / 1000 - cur.started)) : 0;
    const done = a.guests.filter((g) => !["waiting", "restoring", "starting"].includes(g.status)).length;
    body.innerHTML = `<div class="panel"><div class="panel-head"><div><div class="panel-title">Läuft: ${done} von ${a.guests.length} Servern fertig</div>
        <div class="muted small">Aus ${esc(a.server_name)} / ${esc(a.store)} nach ${esc(a.cluster_name)} / ${esc(a.node)} · gestartet ${fmtTime(a.begin)} von ${esc(a.by)}${left + curLeft ? ` · noch ca. ${rtoText(left + curLeft)}` : ""}</div></div>
        ${admin ? (a.stopping ? `<span class="muted small">Hält nach dem aktuellen Server an …</span>` : `<button class="btn red sm" type="button" data-stop>${icon("stop")} Anhalten</button>`) : ""}</div>
      ${drRunTable(a, true)}</div>`;
    bindLogs(body, a);
    const st = qs("[data-stop]", body);
    if (st) st.onclick = async () => {
      if (await confirmDialog({ title: "Notfall-Wiederherstellung anhalten?", text: "Der Server, der gerade zurückkommt, wird noch fertig. Die übrigen werden übersprungen.", button: "Anhalten" }))
        run(st, async () => { await POST("/api/disaster/cancel"); await load(); }, "Hält nach dem aktuellen Server an.");
    };
  };

  const guestRows = () => guests.length ? guests.map((g) => { const p = picked.get(g.id); return `<tr class="${p.on ? "" : "dim"}">
      <td><input type="checkbox" data-on="${g.id}" ${p.on ? "checked" : ""} aria-label="${esc(g.id + " " + g.name)} wiederherstellen"></td>
      <td data-l="Server"><div class="t-main"><span class="tag mono">${guestKind(g.type)}</span> ${g.id} ${esc(g.name || "")}</div>${g.encrypted ? `<div class="t-sub">verschlüsselt</div>` : ""}</td>
      <td data-l="Sicherung vom" class="small nowrap">${fmtTime(g.backup, true)}<div class="t-sub">${fmtAgo(g.backup)} · ${fmtBytes(g.size)}</div></td>
      <td data-l="Dauer" class="small nowrap">${g.est ? "ca. " + rtoText(g.est) : "—"}${g.basis ? `<div class="t-sub">${drBasis[g.basis] || ""}</div>` : ""}</td>
      <td data-l="Im Ziel" class="small">${g.present ? `<span class="${g.present === "running" ? "warnc" : ""}">vorhanden, ${g.present === "running" ? "läuft" : "aus"}</span>${g.node ? `<div class="t-sub">${esc(g.node)}</div>` : ""}` : '<span class="muted">fehlt</span>'}</td>
      <td data-l="Stufe"><select data-stage="${g.id}" aria-label="Stufe ${g.id}" style="min-width:120px">${DR_STAGES.map(([v, l]) => `<option value="${v}" ${p.stage === v ? "selected" : ""}>${l}</option>`).join("")}</select></td>
      <td data-l="Starten"><label class="check"><input type="checkbox" data-start="${g.id}" ${p.start ? "checked" : ""}><span>starten</span></label></td></tr>`; }).join("")
    : `<tr><td colspan="7" class="muted">${esc(loadErr || "In dieser Quelle liegen keine Sicherungen von VMs oder Containern.")}</td></tr>`;

  const summary = () => {
    const list = chosen();
    if (!list.length) return `<span class="muted">Noch kein Server gewählt.</span>`;
    const total = list.reduce((s, g) => s + (g.est || 0), 0);
    const stages = DR_STAGES.map(([v]) => [v, list.filter((g) => picked.get(g.id).stage === v)]).filter(([, l]) => l.length);
    return `<b>${list.length} ${list.length === 1 ? "Server" : "Server"}</b>${total ? `, nacheinander ca. <b>${rtoText(total)}</b>` : ""}<div class="t-sub">${stages.map(([v, l]) => `Stufe ${v}: ${l.map((g) => esc(g.id + " " + (g.name || ""))).join(", ")}`).join(" → ")}</div>`;
  };

  const drawForm = (runs) => {
    const srcOptions = sources.map((s) => `<option value="${esc(s.server + "|" + s.store)}" ${s.server + "|" + s.store === opts.src ? "selected" : ""} ${s.present ? "" : "disabled"}>${esc(s.server_name)} / ${esc(s.label)}${s.kind === "usb" ? (s.present ? " (USB)" : " (USB, nicht angesteckt)") : s.kind === "share" ? " (NAS)" : ""}</option>`).join("");
    body.innerHTML = `<div class="panel"><div class="form-grid cols-3">
        <div class="field"><label class="fl" for="dr-src">Woher – Sicherungen aus</label><select id="dr-src" data-o="src">${srcOptions}</select><span class="hint">Am schnellsten ein Datastore am Backup-Server; auch USB-Platten und Cloud-Speicher.</span></div>
        <div class="field"><label class="fl" for="dr-cl">Wohin – Proxmox VE</label><select id="dr-cl" data-o="cluster">${state.clusters.map((c) => `<option value="${esc(c.id)}" ${c.id === opts.cluster ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="field"><label class="fl" for="dr-node">Knoten</label><select id="dr-node" data-o="node"><option>Lade …</option></select></div>
        <div class="field"><label class="fl" for="dr-st">Speicher für die Disks</label><select id="dr-st" data-o="storage"><option>Lade …</option></select></div>
        <div class="field"><label class="fl" for="dr-br">Fehlende Netzwerk-Bridges</label><select id="dr-br" data-o="bridge"><option>Lade …</option></select><span class="hint">Ein neuer Host heißt seine Bridges oft anders – Karten ohne passende Bridge kommen hierhin.</span></div>
        <div class="field"><span class="fl">Optionen</span>
          <label class="check"><input type="checkbox" data-o="live" ${opts.live ? "checked" : ""}><span class="ct"><span>Live-Restore für VMs</span><small>Die VM startet sofort, die Daten kommen im Hintergrund nach – schneller wieder da, anfangs langsamer.</small></span></label>
          <label class="check"><input type="checkbox" data-o="replace" ${opts.replace ? "checked" : ""}><span class="ct"><span>Vorhandene ersetzen</span><small>Ausgeschaltete Gäste mit derselben ID werden überschrieben (mit Passwort).</small></span></label></div>
      </div></div>
      <div class="panel flush"><div class="panel-head"><div><div class="panel-title">Server und Reihenfolge</div><div class="muted small">Stufe 1 kommt zuerst; die nächste Stufe beginnt erst, wenn die Server davor laufen. Den Vorschlag macht der Name (DC, DNS, Firewall → 1, Datenbanken → 2).</div></div>
        <div class="flex"><button class="btn gray sm" type="button" data-all>Alle fehlenden</button><button class="btn gray sm" type="button" data-none>Keine</button></div></div>
        <div class="table-wrap"><table class="resp"><thead><tr><th></th><th>Server</th><th>Sicherung vom</th><th>Dauer</th><th>Im Ziel</th><th>Stufe</th><th>Starten</th></tr></thead><tbody data-rows>${guestRows()}</tbody></table></div>
        <div class="panel-foot flex" style="padding:16px 24px;border-top:1px solid var(--line)"><div class="grow small" data-sum>${summary()}</div>
          ${admin ? `<button class="btn red" type="button" data-start-dr ${chosen().length ? "" : "disabled"}>${icon("restore")} Notfall-Wiederherstellung starten</button>` : `<span class="muted small">Starten dürfen nur Administratoren.</span>`}</div></div>
      ${history(runs)}`;
    wireForm(runs);
  };

  const refreshRows = () => {
    qs("[data-rows]", body).innerHTML = guestRows();
    qs("[data-sum]", body).innerHTML = summary();
    const b = qs("[data-start-dr]", body);
    if (b) b.disabled = !chosen().length;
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
    const nodeSel = qs('[data-o="node"]', body), stSel = qs('[data-o="storage"]', body), brSel = qs('[data-o="bridge"]', body);
    try {
      const r = await GET(`/api/pve/${enc(opts.cluster)}/storages`);
      const nodes = (r.nodes || []).map((n) => n.node);
      if (!nodes.includes(opts.node)) opts.node = nodes[0] || "";
      nodeSel.innerHTML = nodes.map((n) => `<option ${n === opts.node ? "selected" : ""}>${esc(n)}</option>`).join("") || `<option value="">Kein Knoten erreichbar</option>`;
    } catch (e) { nodeSel.innerHTML = `<option value="">${esc(e.message)}</option>`; return; }
    try {
      const st = (await GET(`/api/pve/${enc(opts.cluster)}/nodes/${enc(opts.node)}/storages?content=images`)).storages;
      if (!st.some((x) => x.storage === opts.storage)) opts.storage = st[0]?.storage || "";
      stSel.innerHTML = st.map((x) => `<option value="${esc(x.storage)}" ${x.storage === opts.storage ? "selected" : ""}>${esc(x.storage)} (${fmtBytes(x.avail)} frei)</option>`).join("") || `<option value="">Kein Speicher für Disks</option>`;
    } catch (e) { stSel.innerHTML = `<option value="">${esc(e.message)}</option>`; }
    try {
      const br = (await GET(`/api/pve/${enc(opts.cluster)}/nodes/${enc(opts.node)}/bridges`)).bridges;
      if (opts.bridge && !br.includes(opts.bridge)) opts.bridge = "";
      if (opts.bridge === "" && br.length && !opts.bridgeSet) opts.bridge = br[0];
      brSel.innerHTML = `<option value="" ${opts.bridge === "" ? "selected" : ""}>Nicht ändern</option>` + br.map((b) => `<option ${b === opts.bridge ? "selected" : ""}>${esc(b)}</option>`).join("");
    } catch (e) { brSel.innerHTML = `<option value="">Nicht ändern</option>`; }
  };

  const wireForm = (runs) => {
    qsa("[data-o]", body).forEach((f) => f.onchange = async () => {
      const k = f.dataset.o;
      opts[k] = f.type === "checkbox" ? f.checked : f.value;
      if (k === "bridge") opts.bridgeSet = true;
      if (k === "cluster" || k === "node") await fillTarget();
      if (k === "src" || k === "cluster") await loadGuests();
    });
    qs("[data-all]", body).onclick = () => { guests.forEach((g) => { picked.get(g.id).on = !g.present; }); refreshRows(); };
    qs("[data-none]", body).onclick = () => { guests.forEach((g) => { picked.get(g.id).on = false; }); refreshRows(); };
    wireRows();
    qsa("[data-show]", body).forEach((row) => row.onclick = () => {
      const x = runs.find((y) => y.id === row.dataset.show);
      const d = openDialog(`${dlgHead({ ic: "restore", title: `Notfall-Wiederherstellung · ${fmtTime(x.begin, true)}`, text: `Aus ${esc(x.server_name)} / ${esc(x.store)} nach ${esc(x.cluster_name)} / ${esc(x.node)}${x.end ? " · Dauer " + fmtDur(x.begin, x.end) : ""} · von ${esc(x.by)}` })}
        <div class="dlg-body">${drRunTable(x, false)}</div><div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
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
      } else if (!(await confirmDialog({ title: "Notfall-Wiederherstellung starten?", text, button: "Starten", ic: "restore" }))) return;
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
