// PK95 ProxBackup web UI: backup jobs, time plan, hosts, Linux servers, network, emergency manual, tasks and events.
"use strict";

// ---------- blocks of this file (prefix jb: the page files share one scope) ----------
// jbSegs: a pk-segments switch; list = [[value, label]], attr = the data attribute of each button.
const jbSegs = (label, list, cur, attr, cls = "") => `<div class="pk-segments${cls ? " " + cls : ""}" role="group" aria-label="${esc(label)}">${list.map(([k, l, aria]) =>
  `<button type="button" value="${esc(k)}" data-${attr}="${esc(k)}" aria-pressed="${String(k) === String(cur)}"${aria ? ` aria-label="${esc(aria)}"` : ""}>${l}</button>`).join("")}</div>`;
// jbSearch filters the rows of a table on this page (pk95-ui.js, data-pk-filter).
const jbSearch = (table, placeholder) => `<label class="pk-search">${icon("search")}<input class="pk-input" type="search" data-pk-filter="${esc(table)}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></label>`;
// jbNone: what a search that finds nothing says, with the way back.
const jbNone = (what) => `<div class="pk-pad" data-jb-none hidden>${empty(`Kein ${what} passt dazu`, "Ändere den Suchbegriff oder zeige wieder alle.", `<button class="pk-btn pk-btn--plain" type="button" data-jb-clear>Alle zeigen</button>`, "search")}</div>`;
document.addEventListener("pk-filtered", (e) => {
  const box = e.target.closest(".pk-panel"), none = box && qs("[data-jb-none]", box);
  if (!none) return;
  none.hidden = e.detail.shown > 0;
  e.target.hidden = e.detail.shown === 0;
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-jb-clear]");
  const input = b && qs("[data-pk-filter]", b.closest(".pk-panel"));
  if (!input) return;
  input.value = "";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
});
// jbRedraw replaces the content of box and keeps focus, cursor, opened parts, the order of the
// tables and what was typed into their search fields.
function jbRedraw(box, html, after) {
  const typed = new Map(qsa("[data-pk-filter]", box).map((i) => [i.dataset.pkFilter, i.value]));
  keepView(box, () => {
    box.innerHTML = html;
    if (after) after();
    qsa("[data-pk-filter]", box).forEach((i) => {
      const v = typed.get(i.dataset.pkFilter);
      if (v) { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); }
    });
  });
}
// jbBad: a short red line below a value (the words say what is wrong).
const jbBad = (text) => `<small class="pb-bad">${esc(text)}</small>`;
const jbPad = (html) => (html ? `<div class="pk-pad pk-stack">${html}</div>` : "");
// jbSection: a panel with a title; flush for tables and lists.
const jbSection = (title, body, { sub = "", actions = "", flush = false, attrs = "" } = {}) => `<section class="pk-panel${flush ? " pk-panel--flush" : ""}"${attrs ? " " + attrs : ""}>
  <div class="pk-panel__head"><div class="pb-jb-head"><h2 class="pk-panel__title pk-break--any">${esc(title)}</h2>${sub ? `<p class="pk-muted pk-small pk-break--any">${sub}</p>` : ""}</div>${actions}</div>${body}</section>`;

// ---------- Sicherungsjobs ----------
// mailStrip says who mails about the backup jobs of a Proxmox VE and switches it.
function mailStrip(c, m) {
  const who = m.appliance
    ? `<b>von der Appliance</b> – im eigenen Design mit allen Servern, Dauer und Datenmenge${m.appliance_to ? `, an ${esc(m.appliance_to)}` : ""}`
    : `<b>von Proxmox VE</b> – die schlichte Proxmox-Mail`;
  const notes = [];
  if (m.appliance && m.pve_sends) notes.push(`${int(m.pve_sends)} ${m.pve_sends === 1 ? "Job meldet" : "Jobs melden"} sich noch selbst und ${m.pve_sends === 1 ? "wird" : "werden"} in Kürze umgestellt.`);
  if (m.appliance && !m.success_mail) notes.push(`Erfolgreiche Läufe bekommt niemand per Mail – unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> steht „Sicherungen“ bei keinem E-Mail-Empfänger auf „Alles“.`);
  if (!m.appliance && !m.appliance_mail) notes.push(`Damit die Appliance übernehmen kann, zuerst unter <a href="/benachrichtigungen" data-go>Benachrichtigungen</a> E-Mail einrichten.`);
  return `<div class="pk-note pb-mail"><div class="pb-mail__text">${icon("bell")}<div>Mails zu diesen Sicherungsjobs ${who}.${notes.map((n) => `<small>${n}</small>`).join("")}</div></div>
    <div class="pk-actions"><a class="pk-btn pk-btn--plain pk-btn--small" href="/api/settings/preview?status=ok" target="_blank" rel="noopener">${icon("eye")} So sieht unsere Mail aus</a>
    ${m.appliance ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-pvemail="${esc(c.id)}|0">Wieder Proxmox VE</button>`
      : `<button class="pk-btn pk-btn--small" type="button" data-pvemail="${esc(c.id)}|1" ${m.appliance_mail ? "" : "disabled"}>Appliance übernimmt</button>`}</div></div>`;
}

// bindPveMail wires the buttons of mailStrip (mails of the backup jobs from the appliance or PVE).
function bindPveMail(root, redraw) {
  qsa("[data-pvemail]", root).forEach((b) => b.onclick = async () => {
    const [cid, on] = b.dataset.pvemail.split("|");
    if (on === "1") {
      const ok = await confirmDialog({ title: "Mails zu Sicherungsjobs von der Appliance?", tone: "", button: "Umstellen",
        text: "Die Sicherungsjobs in Proxmox VE schicken dann keine eigene Mail mehr; stattdessen meldet die Appliance jeden Lauf in ihrem Design – mit allen Servern, Ergebnis, Dauer und Datenmenge. Alle anderen Meldungen von Proxmox VE bleiben wie sie sind. Zurückstellen geht jederzeit." });
      if (!ok) return;
    }
    run(b, async () => { await PUT(`/api/pve/${cid}/mail`, { appliance: on === "1" }); await redraw(); }, on === "1" ? "Umgestellt – die Mails kommen jetzt von der Appliance." : "Zurückgestellt auf Proxmox VE.");
  });
}

// ---------- time plan ----------
// What runs when: per job a 24-hour track with its runs on the chosen day, each as long as the
// last run took. Runs on the same datastore at the same time are marked; administrators move
// times of Proxmox VE and Backup Server jobs right here.
// MISSING BLOCK (time plan: runs as bars on a 24-hour axis): .pb-tl in proxbackup.css. The exact
// values stand in the table below it.
const TL_GROUPS = [
  ["maint", "Wartung", "maint"], ["backup", "Sicherungen", "save"], ["copy", "Kopien", "copy"], ["usb", "Wechselplatten", "copy"],
  ["verify", "Prüfungen", "verify"], ["prune", "Aufräumen", "clean"], ["gc", "Speicher freigeben", "clean"],
  ["restoretest", "Restore-Tests", "verify"], ["host", "Host-Sicherungen", "save"], ["update", "Updates", "update"],
];
const TL_TONES = [["save", "Sichern"], ["copy", "Kopieren"], ["verify", "Prüfen"], ["clean", "Aufräumen"], ["update", "Updates"], ["maint", "Wartung"]];
// tlAt: where a node of the time plan stands; jbPlace turns it into custom properties (no style attributes).
const tlAt = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => ` data-tl-${k}="${Number(v).toFixed(2)}"`).join("");
function jbPlace(root) {
  const units = { x: "%", w: "%", r: "%", m: "%", y: "px", h: "px" };
  qsa("[data-tl-x], [data-tl-w], [data-tl-r], [data-tl-m], [data-tl-y], [data-tl-h]", root).forEach((n) => {
    for (const [k, u] of Object.entries(units)) {
      const v = n.getAttribute("data-tl-" + k);
      if (v !== null) n.style.setProperty("--pb-" + k, v + u);
    }
  });
}
const tlDay = (t) => { const d = new Date(t * 1000); return `${DAY_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}.`; };

PAGES["/zeitplan"] = async (el, token) => {
  let data = null, day = 0; // 0 = today … 6
  // view: "one" = everything on a single timeline (overlaps stack), "rows" = one track per job
  let view = "one";
  // a proposal shown as preview: changes the user keeps ticked replace the current items
  let suggestion = null, picked = new Set();
  try { view = localStorage.getItem("pk95pb-tl-view") || "one"; } catch (e) { /* ignore */ }
  const dayStart = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime() / 1000; };
  const tone = Object.fromEntries(TL_GROUPS.map(([g, , t]) => [g, t]));
  const groupName = Object.fromEntries(TL_GROUPS.map(([g, l]) => [g, l]));
  // bars of one item on the chosen day: runs that start that day or reach into it
  const barsOf = (it, from, to) => (it.starts || []).map((s) => ({ s, e: s + Math.max(it.duration, 60) })).filter((b) => b.e > from && b.s < to);
  const page = () => {
    const from = dayStart(day), to = dayStart(day + 1);
    const after = suggestion ? Object.fromEntries(suggestion.after.items.map((it) => [it.key, it])) : {};
    const items = data.items.map((it) => picked.has(it.key) && after[it.key] ? after[it.key] : it).filter((it) => !it.problem);
    // runs at the same time on the same datastore
    const bars = items.flatMap((it) => barsOf(it, from, to).map((b) => ({ ...b, it })));
    const clashes = [];
    const clashAt = new Set();
    for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
      const a = bars[i], b = bars[j];
      if (a.it.key === b.it.key || a.s >= b.e || b.s >= a.e || !a.it.enabled || !b.it.enabled) continue;
      const store = (a.it.stores || []).find((x) => (b.it.stores || []).includes(x));
      if (!store) continue;
      clashes.push({ a, b, store });
      clashAt.add(a.it.key + "@" + a.s).add(b.it.key + "@" + b.s);
    }
    const storeName = (key) => { const [srv, ...st] = key.split("/"); return `${serverName(srv)} / ${st.join("/")}`; };
    const pos = (t) => Math.max(0, Math.min(100, ((t - from) / 864)));
    const hours = [0, 3, 6, 9, 12, 15, 18, 21];
    const now = Date.now() / 1000;
    // today: what is over is dimmed, the line marks now (and the axis names the time)
    const isToday = now >= from && now < to;
    const nowLine = isToday ? `<span class="pb-tl__past"${tlAt({ w: pos(now) })}></span><span class="pb-tl__now"${tlAt({ x: pos(now) })}></span>` : "";
    // ticks next to the "jetzt" label are hidden (not removed, the phone layout counts them)
    const nearPct = 80 / Math.max(300, (el.clientWidth || 800) - 64) * 100; // about the width of the label
    const near = (x) => isToday && Math.abs(x - pos(now)) < nearPct;
    const axis = () => hours.map((hr) => `<span class="pb-tl__tick${near(hr / 24 * 100) ? " pb-tl__tick--near" : ""}"${tlAt({ x: hr / 24 * 100 })}>${String(hr).padStart(2, "0")}:00</span>`).join("") +
      `<span class="pb-tl__tick pb-tl__tick--end${near(100) ? " pb-tl__tick--near" : ""}">24:00</span>` +
      (isToday ? `<span class="pb-tl__nowtick"${tlAt({ x: pos(now) })}>jetzt ${hmOf(now)}</span>` : "");
    // when a job does not run on the chosen day: its next start
    const nextText = (it) => {
      const s = (it.starts || []).find((x) => x >= to);
      if (!s) return "in den nächsten Tagen nicht geplant";
      return `an diesem Tag nicht – nächster Lauf ${tlDay(s)} ${hmOf(s)}`;
    };
    // working hours of the chosen day as bands behind the bars; a night shift that started the
    // day before reaches into it
    const work = data.work || {};
    const hm = (x) => { const [h, m] = String(x || "0:0").split(":").map(Number); return h * 60 + m; };
    const shifts = !work.enabled ? [] : [dayStart(day - 1), from].filter((d) => (work.weekdays || []).includes((new Date(d * 1000).getDay() + 6) % 7 + 1))
      .map((d) => ({ s: d + hm(work.from) * 60, e: d + (hm(work.to) + (hm(work.to) < hm(work.from) ? 1440 : 0)) * 60 })).filter((w) => w.e > from && w.s < to);
    const grid = hours.map((h) => `<span class="pb-tl__hour"${tlAt({ x: h / 24 * 100 })}></span>`).join("") +
      shifts.map((w) => `<span class="pb-tl__work"${tlAt({ x: pos(w.s), w: pos(w.e) - pos(w.s) })}></span>`).join("");
    const atWork = bars.filter((b) => b.it.enabled && shifts.some((w) => b.s < w.e && b.e > w.s));
    const barTip = (b, clash) => `${b.it.title}: ${b.s < from ? "seit Vortag " : ""}${hmOf(b.s)}–${hmOf(b.e)} (${b.it.estimated ? "geschätzt" : "dauerte zuletzt"} ${fmtSecs(b.it.duration)})${clash ? " – gleichzeitig mit einem anderen Job auf demselben Datastore" : ""}`;
    const barCls = (it, b, clash) => `pb-tl__bar pb-tl--${tone[it.group]}${it.estimated ? " pb-tl--est" : ""}${clash ? " pb-tl--clash" : ""}${b.e <= now ? " pb-tl--past" : ""}`;
    const row = (it) => {
      const own = barsOf(it, from, to);
      const dur = it.estimated ? `geschätzt ${fmtSecs(it.duration)}` : `zuletzt ${fmtSecs(it.duration)}${it.typical && it.runs.length >= 3 && Math.abs(it.typical - it.duration) > 60 ? ` · üblich ${fmtSecs(it.typical)}` : ""}`;
      return `<div class="pb-tl__row${it.enabled ? "" : " pb-tl__row--off"}" data-key="${esc(it.key)}">
        <button class="pb-tl__label" type="button" data-open="${esc(it.key)}"><span class="pb-tl__key pb-tl--${tone[it.group]}"></span><span><b>${esc(it.title)}</b>
          <small>${esc(it.text || it.schedule)}${it.enabled ? "" : " · ausgeschaltet"} · ${esc(dur)}</small></span></button>
        <div class="pb-tl__track">${grid}${nowLine}${own.map((b) => {
          const clash = clashAt.has(it.key + "@" + b.s), w = pos(b.e) - pos(b.s);
          return `<button type="button" class="${barCls(it, b, clash)}" data-open="${esc(it.key)}"${tlAt({ x: pos(b.s), w })} ${tip(barTip({ ...b, it }, clash))}>${w > 7 ? `<span>${hmOf(Math.max(b.s, from))}</span>` : ""}</button>`;
        }).join("")}${own.length || !it.enabled ? "" : `<span class="pb-tl__none"><span>${esc(nextText(it))}</span></span>`}</div></div>`;
    };
    const groups = TL_GROUPS.map(([g, label]) => {
      const list = items.filter((it) => it.group === g);
      return list.length ? `<div class="pb-tl__group">${esc(label)}</div>${list.map(row).join("")}` : "";
    }).join("");
    // One timeline: every run a bar with its name beside it; runs that overlap (or whose names
    // would) go to the next lane, so what runs at the same time stands on top of each other.
    const together = () => {
      const width = Math.max(300, (el.clientWidth || 800) - 64);
      const lane = 26;
      const placed = bars.filter((b) => b.it.enabled).map((b) => {
        const label = `${hmOf(Math.max(b.s, from))} ${b.it.title}`;
        const lw = (label.length * 6.4 + 18) / width * 100;
        const x0 = pos(b.s), x1 = Math.max(pos(b.e), x0 + 0.4);
        // name inside a long bar; else right of it; left of it when it fits only there; else
        // right and shortened
        if (x1 - x0 >= lw) return { ...b, label, x0, x1, inside: true, from: x0, to: x1 };
        const right = x1 + lw <= 100 || x0 - lw < 0;
        return { ...b, label, x0, x1, right, from: right ? x0 : x0 - lw, to: right ? Math.min(100, x1 + lw) : x1 };
      }).sort((a, b) => a.from - b.from);
      const ends = [];
      for (const p of placed) {
        let i = ends.findIndex((e) => e <= p.from - 0.3);
        if (i < 0) { i = ends.length; ends.push(0); }
        ends[i] = p.to;
        p.lane = i;
      }
      const h = Math.max(1, ends.length) * lane + 8;
      return `<div class="pb-tl pb-tl--one"><div class="pb-tl__track pb-tl__axis">${axis()}</div>
        <div class="pb-tl__track pb-tl__lanes"${tlAt({ h })}>${grid}${nowLine}${placed.map((p) => {
          const clash = clashAt.has(p.it.key + "@" + p.s);
          const y = p.lane * lane + 4;
          return `<button type="button" class="${barCls(p.it, p, clash)}" data-open="${esc(p.it.key)}"${tlAt({ x: p.x0, w: p.x1 - p.x0, y })} ${tip(barTip(p, clash))}>${p.inside ? `<span>${esc(p.label)}</span>` : ""}</button>
            ${p.inside ? "" : `<button type="button" class="pb-tl__name${p.right ? "" : " pb-tl__name--left"}${clash ? " pb-tl--clash" : ""}${p.e <= now ? " pb-tl--past" : ""}" data-open="${esc(p.it.key)}" tabindex="-1" aria-hidden="true"${p.right ? tlAt({ x: p.x1, m: 100 - p.x1, y }) : tlAt({ r: 100 - p.x0, y })}>${esc(p.label)}</button>`}`;
        }).join("")}</div></div>`;
    };
    // the exact values of the chosen day, for reading and for screen readers
    const table = () => {
      const list = bars.slice().sort((a, b) => a.s - b.s || String(a.it.title).localeCompare(b.it.title, "de"));
      if (!list.length) return "";
      return `<details class="pk-more" data-keep="tl-table"><summary>${icon("chevron-down")} Als Tabelle</summary><div>${tableWrap(
        sortTh("Job") + sortTh("Art") + sortTh("Beginn") + sortTh("Ende") + sortTh("Dauer", "pk-table__num") + th("Hinweis", "pk-col-800"),
        list.map((b) => {
          const clash = clashAt.has(b.it.key + "@" + b.s);
          const note = [b.it.enabled ? "" : "ausgeschaltet", b.it.estimated ? "geschätzt" : "", clash ? "gleichzeitig auf demselben Datastore" : ""].filter(Boolean).join(" · ");
          return `<tr${b.it.enabled ? "" : ' class="pk-table__off"'}><td class="pk-break--any">${esc(b.it.title)}${note ? `<small class="pk-alt-800">${esc(note)}</small>` : ""}</td>
            <td data-label="Art">${esc(groupName[b.it.group] || "")}</td>
            <td data-label="Beginn" class="pk-nowrap" data-value="${int(b.s)}">${b.s < from ? "Vortag " : ""}${hmOf(b.s)}</td>
            <td data-label="Ende" class="pk-nowrap" data-value="${int(b.e)}">${b.e > to ? tlDay(b.e) + " " : ""}${hmOf(b.e)}</td>
            <td data-label="Dauer" class="pk-table__num" data-value="${int(b.e - b.s)}">${esc(fmtSecs(b.e - b.s))}</td>
            <td data-label="Hinweis" class="pk-col-800">${note ? esc(note) : NONE}</td></tr>`;
        }).join(""), "", 'data-table="tl-runs"')}</div></details>`;
    };
    const tabs = Array.from({ length: 7 }, (_, n) => {
      const d = new Date(dayStart(n) * 1000);
      // phones show the weekday only, so all seven days fit
      const name = n === 0 ? "Heute" : n === 1 ? "Morgen" : `${DAY_SHORT[(d.getDay() + 6) % 7]}<span class="pb-tl__date"> ${d.getDate()}.${d.getMonth() + 1}.</span>`;
      return [n, name, n > 1 ? tlDay(dayStart(n)) : ""];
    });
    const unplanned = data.items.filter((it) => it.problem);
    const proposal = suggestion ? jbSection("Vorschlag – noch nicht gespeichert", `<div class="pk-stack">
        <ul class="pk-stack">${suggestion.changes.map((c) => `<li><label class="pk-check"><input type="checkbox" data-pick="${esc(c.key)}" ${picked.has(c.key) ? "checked" : ""}>
          <span class="pk-break--any"><b class="pb-inline">${esc(c.title)}</b>: ${esc(c.from)} → <b class="pb-inline">${esc(c.to_text)}</b><small>${esc(c.reason)}</small></span></label></li>`).join("")}</ul>
        ${suggestion.notes.length ? callout("yellow", "Nicht alles passt", esc(suggestion.notes.join(" · "))) : ""}
        <div class="pk-actions pk-actions--end"><button class="pk-btn pk-btn--plain" type="button" data-discard>Verwerfen</button>${can("admin") ? `<button class="pk-btn" type="button" data-apply ${picked.size ? "" : "disabled"}>${picked.size === 1 ? "1 Änderung übernehmen" : `${picked.size} Änderungen übernehmen`}</button>` : `<span class="pk-muted pk-small">Übernehmen kann ein Administrator.</span>`}</div></div>`,
    { sub: "Sicherungen, Kopien und Wechselplatten bleiben, wo sie sind. Aufräumen, Speicher freigeben und Prüfen rücken je Datastore dahinter – darunter siehst du den Plan, wie er dann aussieht.", attrs: 'data-proposal' }) : "";
    const notes = [
      clashes.length ? callout("yellow", `${clashes.length} ${clashes.length === 1 ? "Überschneidung" : "Überschneidungen"} auf demselben Datastore`,
        `Das klappt, macht aber beides langsamer. Besser nacheinander legen.<ul class="pk-bullets">${clashes.slice(0, 8).map(({ a, b, store }) =>
          `<li><b class="pb-inline">${esc(a.it.title)}</b> ${hmOf(a.s)}–${hmOf(a.e)} und <b class="pb-inline">${esc(b.it.title)}</b> ${hmOf(b.s)}–${hmOf(b.e)} auf ${esc(storeName(store))}</li>`).join("")}</ul>`,
        suggestion ? "" : `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-suggest>${icon("sparkles")} Plan vorschlagen</button>`) : "",
      atWork.length ? callout("", `${atWork.length === 1 ? "1 Job läuft" : `${atWork.length} Jobs laufen`} in der Arbeitszeit (${esc(work.from)}–${esc(work.to)})`,
        `${atWork.slice(0, 8).map((b) => `<b class="pb-inline">${esc(b.it.title)}</b> ${hmOf(b.s)}–${hmOf(b.e)}`).join(" · ")}. Sicherungen dürfen das, sie stören kaum; Aufräumen, Freigeben und Prüfen legt „Plan vorschlagen“ davor oder dahinter.`) : "",
    ].join("");
    const legend = `<ul class="pb-tl__legend" aria-label="Farben">${TL_TONES.filter(([t]) => items.some((it) => tone[it.group] === t && (it.starts || []).length)).map(([t, l]) => `<li class="pb-tl--${t}">${l}</li>`).join("")}${items.some((it) => it.estimated) ? `<li class="pb-tl--est">geschätzt</li>` : ""}${work.enabled ? `<li class="pb-tl--work">Arbeitszeit</li>` : ""}</ul>`;
    const chart = view === "one"
      ? (bars.length ? together() : `<p class="pk-muted">An diesem Tag ist nichts geplant.</p>`)
      : `<div class="pb-tl pb-tl--rows"><div class="pb-tl__row pb-tl__row--axis"><span class="pb-tl__label"></span><div class="pb-tl__track pb-tl__axis">${axis()}</div></div>
          ${groups || `<p class="pk-muted">Nichts geplant.</p>`}</div>`;
    return pageHead("Zeitplan", "Was wann läuft und wie lange es zuletzt gedauert hat. Ein Klick auf einen Eintrag zeigt die letzten Läufe" + (can("admin") ? " und ändert die Uhrzeit." : "."),
      (can("admin") ? `<button class="pk-btn pk-btn--plain" type="button" data-work>${icon("clock")} Arbeitszeit</button>` : "") +
      `<button class="pk-btn pk-btn--plain" type="button" data-suggest>${icon("sparkles")} Plan vorschlagen</button><button class="pk-btn pk-btn--plain" type="button" data-reload>${icon("refresh")} Aktualisieren</button>`) +
      proposal +
      (data.errors.length ? callout("yellow", "Nicht alles erreichbar", esc(data.errors.join(" · "))) : "") +
      `<section class="pk-panel pk-panel--flush"><div class="pk-panel__head"><div class="pk-actions pb-tl__tools">${jbSegs("Tag", tabs, day, "day", "pb-tl__days")}
        ${jbSegs("Ansicht", [["one", "Eine Zeitleiste"], ["rows", "Je Job"]], view, "view")}</div>${legend}</div>
        ${jbPad(notes)}<div class="pk-pad pk-stack">${chart}${table()}</div></section>` +
      (unplanned.length ? jbSection("Nicht im Plan", `<ul class="pk-bullets">${unplanned.map((it) => `<li class="pk-break--any"><b class="pb-inline">${esc(it.title)}</b>: ${esc(it.problem)}</li>`).join("")}</ul>`) : "");
  };
  const draw = () => {
    jbRedraw(el, page(), () => jbPlace(el));
    qsa("[data-day]", el).forEach((b) => b.onclick = () => { day = +b.dataset.day; draw(); });
    qsa("[data-view]", el).forEach((b) => b.onclick = () => {
      view = b.dataset.view;
      try { localStorage.setItem("pk95pb-tl-view", view); } catch (e) { /* ignore */ }
      draw();
    });
    qs("[data-reload]", el).onclick = (e) => run(e.currentTarget, async () => { await load(); if (token === pageToken) draw(); });
    const wbtn = qs("[data-work]", el);
    if (wbtn) wbtn.onclick = () => workHoursDialog(data.work || {}, async () => { await load(); if (token === pageToken) draw(); });
    // in the head and in the overlap note; the proposal appears at the top of the page
    qsa("[data-suggest]", el).forEach((sb) => sb.onclick = (e) => busy(e.currentTarget, async () => {
      try {
        const r = await GET("/api/zeitplan/vorschlag");
        if (!r.changes.length) {
          suggestion = null;
          toast(r.notes.length ? r.notes.join(" · ") : "Der Plan passt: keine Überschneidungen auf einem Datastore, Aufräumen vor dem Freigeben.");
        } else {
          suggestion = r;
          picked = new Set(r.changes.map((c) => c.key));
        }
      } catch (err) { toastErr(err); }
      if (token !== pageToken) return;
      draw();
      qs("[data-proposal]", el)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }));
    qsa("[data-pick]", el).forEach((c) => c.onchange = () => { c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick); draw(); });
    const discard = qs("[data-discard]", el);
    if (discard) discard.onclick = () => { suggestion = null; picked = new Set(); draw(); };
    const apply = qs("[data-apply]", el);
    if (apply) apply.onclick = () => busy(apply, async () => {
      const chosen = suggestion.changes.filter((c) => picked.has(c.key));
      const failed = [];
      for (const c of chosen) {
        try { await PUT("/api/zeitplan", { key: c.key, schedule: c.to }); }
        catch (err) { if (!err.demo) failed.push(`${c.title}: ${err.message}`); }
      }
      if (failed.length) toast(failed.join(" · "), "error");
      else toast(chosen.length === 1 ? `${chosen[0].title} läuft jetzt ${chosen[0].to_text}.` : `${chosen.length} Zeiten geändert.`);
      suggestion = null; picked = new Set();
      await load();
      if (token === pageToken) draw();
    });
    qsa("[data-open]", el).forEach((b) => b.onclick = () => timelineDialog(data.items.find((x) => x.key === b.dataset.open), async () => { await load(); if (token === pageToken) draw(); }));
  };
  const load = async () => { data = await GET("/api/zeitplan"); };
  el.innerHTML = pageHead("Zeitplan") + loadingPanel();
  await loadConn();
  try { await load(); } catch (e) { if (token === pageToken) el.innerHTML = pageHead("Zeitplan") + callout("red", "Nicht geladen", esc(e.message)); return; }
  if (token === pageToken) draw();
  // the bars and labels are placed for the width of the page
  let wide = el.clientWidth;
  const onResize = () => {
    if (token !== pageToken) { removeEventListener("resize", onResize); return; }
    if (Math.abs(el.clientWidth - wide) > 40 && !pageBusy()) { wide = el.clientWidth; draw(); }
  };
  addEventListener("resize", onResize);
};

// workHoursDialog sets the working hours the time plan keeps housekeeping out of.
function workHoursDialog(work, done) {
  const days = work.weekdays || [1, 2, 3, 4, 5];
  formDialog({
    title: "Arbeitszeit", cls: "",
    text: "Wann bei euch gearbeitet wird. Der Zeitplan zeigt sie grau, und „Plan vorschlagen“ legt Aufräumen, Speicher freigeben und Prüfen außerhalb davon.",
    fields: [
      { name: "enabled", label: "Arbeitszeit bei der Planung berücksichtigen", type: "checkbox", value: !!work.enabled, wide: true },
      { name: "from", label: "Von", type: "time", value: work.from || "07:00", required: true },
      { name: "to", label: "Bis", type: "time", value: work.to || "18:00", required: true },
      { type: "html", name: "weekdays", wide: true, html: `<span class="pk-label">Arbeitstage</span>${dayPick(days, 'aria-label="Arbeitstage"')}` },
      { type: "html", name: "hint", wide: true, html: `<p class="pk-help" data-hint aria-live="polite"></p>` },
    ],
    onMount: (d) => {
      const from = qs('[name="from"]', d), to = qs('[name="to"]', d);
      // Over midnight is allowed (night shift), but easily the backup window entered by mistake:
      // say what it means and offer the other way round.
      const hint = () => {
        const a = from.value, b = to.value;
        const first = qsa(".pb-days input", d).findIndex((c) => c.checked);
        qs("[data-hint]", d).innerHTML = !a || !b || b >= a ? "" : `Geht über Mitternacht${first < 0 ? "" : `, zum Beispiel ${DAY_SHORT[first]} ${esc(a)} bis ${DAY_SHORT[(first + 1) % 7]} ${esc(b)}`}. Aufräumen, Speicher freigeben und Prüfen kommen dann tagsüber dran, zwischen ${esc(b)} und ${esc(a)} Uhr. <button class="pk-link" type="button" data-swap>Andersherum gemeint? Zeiten tauschen</button>`;
        const swap = qs("[data-swap]", d);
        if (swap) swap.onclick = () => { from.value = b; to.value = a; d.dataset.dirty = "1"; hint(); from.focus(); };
      };
      qs("form", d).addEventListener("input", hint);
      qs("form", d).addEventListener("change", hint);
      hint();
    },
    submit: async (v, d) => {
      await PUT("/api/zeitplan/arbeitszeit", { enabled: v.enabled, from: v.from, to: v.to, weekdays: pickedDays(d) });
      toast("Arbeitszeit gespeichert.");
      done();
    },
  });
}

// timelineDialog shows the last runs of a planned job; administrators change its time (weekdays
// and time, or a Proxmox calendar event), with the next runs as a preview.
function timelineDialog(it, done) {
  if (!it) return;
  const runs = (it.runs || []).slice().reverse();
  const edit = it.editable && can("admin");
  const simple = it.simple || null;
  const RESULT = { ok: ["Erfolgreich", "green"], warning: ["Warnung", "yellow"] };
  const info = `<p>${it.estimated ? `Noch kein Lauf bekannt – im Plan mit geschätzten ${fmtSecs(it.duration)} eingezeichnet.`
    : `Der letzte Lauf dauerte <b class="pb-inline">${fmtSecs(it.duration)}</b>${it.typical && runs.length >= 3 ? `, üblich sind ${fmtSecs(it.typical)} (Mittel der letzten ${runs.length} Läufe)` : ""}.`}</p>
    ${runs.length ? tableWrap(th("Start") + th("Ende") + th("Dauer", "pk-table__num") + th("Ergebnis"), runs.map((r) => `<tr><td class="pk-nowrap">${fmtTime(r.start)}</td><td data-label="Ende" class="pk-nowrap">${fmtTime(r.end)}</td>
      <td data-label="Dauer" class="pk-table__num">${fmtDur(r.start, r.end)}</td><td data-label="Ergebnis">${pill(...(RESULT[r.status] || ["Fehlgeschlagen", "red"]))}</td></tr>`).join("")) : ""}`;
  const toPage = `<a class="pk-btn pk-btn--plain" href="${esc(it.link)}" data-go>${icon("arrow-right")} Zur Seite</a>`;
  const sub = `${esc(it.sub)} · ${esc(it.text || it.schedule)}`;
  if (!edit) {
    openDialog(dialogHTML({
      title: it.title,
      body: `<p class="pk-muted">${sub}</p>${info}${it.editable ? "" : `<p class="pk-muted">Diese Zeit wird auf ihrer eigenen Seite eingestellt.</p>`}`,
      foot: `<div class="pk-actions pb-foot-left">${toPage}</div><button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>`,
    }), "pk-dialog--wide");
    return;
  }
  let mode = simple ? "simple" : "cal";
  formDialog({
    title: it.title, text: sub, extraButtons: toPage,
    fields: [
      { type: "html", name: "runs", wide: true, html: info },
      { type: "html", name: "sep", wide: true, html: `<b>Uhrzeit ändern</b>` },
      { name: "time", label: "Uhrzeit", type: "time", value: simple ? simple.time : "02:00" },
      { type: "html", name: "weekdays", wide: true, html: `<span class="pk-label">Wochentage</span>${dayPick(simple ? simple.weekdays : [1, 2, 3, 4, 5, 6, 7])}` },
      { name: "schedule", label: "Zeitplan im Proxmox-Format", value: it.schedule, mono: true, wide: true, hintHTML: true,
        hint: "Zum Beispiel <code>mon..fri 21:00</code>, <code>sat 04:00</code> oder <code>*-*-01 03:00</code>." },
      { type: "html", name: "mode", wide: true, html: `<button class="pk-link" type="button" data-mode></button><p class="pk-help" data-preview aria-live="polite"></p>` },
    ],
    onMount: (d) => {
      const v = () => formValues(qs("form", d));
      const body = () => mode === "simple" ? { key: it.key, time: v().time, weekdays: pickedDays(d) } : { key: it.key, schedule: v().schedule };
      let seq = 0;
      const preview = async () => {
        const b = body(), my = ++seq, box = qs("[data-preview]", d);
        const q = b.schedule !== undefined ? `schedule=${enc(b.schedule)}` : `time=${enc(b.time)}&weekdays=${b.weekdays.join(",")}`;
        try {
          const r = await GET(`/api/zeitplan/preview?${q}`);
          if (my === seq) box.innerHTML = `<b class="pb-inline">${esc(r.text)}</b> – nächste Läufe: ${r.next.map((t) => `${tlDay(t)} ${hmOf(t)}`).join(", ") || "keine"}`;
        } catch (e) { if (my === seq) box.innerHTML = `<span class="pb-bad">${esc(e.message)}</span>`; }
      };
      const show = () => {
        qs('[data-field="time"]', d).hidden = qs('[data-field="weekdays"]', d).hidden = mode !== "simple";
        qs('[data-field="schedule"]', d).hidden = mode !== "cal";
        qs("[data-mode]", d).textContent = mode === "simple" ? "Eigener Zeitplan im Proxmox-Format" : "Einfach: Uhrzeit und Wochentage";
      };
      qs("[data-mode]", d).onclick = () => { mode = mode === "simple" ? "cal" : "simple"; show(); preview(); };
      qs("form", d).addEventListener("input", preview);
      qs("form", d).addEventListener("change", preview);
      d._body = body;
      show();
      preview();
    },
    submit: async (_v, d) => {
      const r = await PUT("/api/zeitplan", d._body());
      toast(`${it.title} läuft jetzt ${r.text}.`);
      done();
    },
  });
}

// ---------- Sicherungsjobs ----------
PAGES["/jobs"] = async (el, token) => {
  el.innerHTML = pageHead("Sicherungsjobs") + loadingPanel();
  await loadConn();
  if (token !== pageToken) return;
  if (!state.clusters.length) {
    el.innerHTML = pageHead("Sicherungsjobs") + empty("Kein Proxmox VE verbunden", "Sicherungsjobs laufen in Proxmox VE. Zuerst eine Verbindung eintragen.", `<a class="pk-btn" href="/proxmox-ve" data-go>${icon("plus")} Proxmox VE verbinden</a>`, "calendar");
    return;
  }
  const MODES = { snapshot: "Snapshot", suspend: "Anhalten", stop: "Stopp" };
  const jobTable = (c, r, i) => {
    const names = Object.fromEntries(r.guests.map((g) => [String(g.vmid), g.name]));
    const rows = r.jobs.map((j) => {
      const name = j.comment || j.id, ids = (j.vmid || j.exclude || "").split(",").filter(Boolean);
      const list = ids.map((x) => `${esc(x)} ${esc(names[x] || "")}`).join(", ");
      const keep = esc((j["prune-backups"] || "").replace(/keep-/g, "").replace(/,/g, ", ")) || '<span class="pk-muted">vom Speicher</span>';
      const key = `${esc(c.id)}|${esc(j.id)}`;
      return `<tr${j.enabled === 0 ? ' class="pk-table__off"' : ""}><td class="pk-break--any">${esc(name)}${j.enabled === 0 ? ` ${pill("Deaktiviert")}` : ""}<small class="pk-mono">${esc(j.id)}</small></td>
        <td data-label="Zeitplan" class="pk-break--any" data-value="${int(j["next-run"])}"><span class="pk-mono">${esc(j.schedule)}</span>${j["next-run"] ? `<small class="pk-nowrap">nächster: ${fmtTime(j["next-run"])}</small>` : ""}</td>
        <td data-label="Was" class="pk-break--any">${j.all ? (j.exclude ? "alle außer " + list : "alle VMs & Container") : list}${j.node ? `<small>nur Knoten ${esc(j.node)}</small>` : ""}${(j.test_guests || []).length ? `<small data-pk-tip="Stehen gelassene Kopien aus Restore-Tests – die Appliance nimmt sie aus und trägt sie wieder aus, wenn sie gelöscht werden.">ohne Test-Gäste ${j.test_guests.map(esc).join(", ")}</small>` : ""}</td>
        <td data-label="Ziel" class="pk-break--any pb-min-8">${esc(j.storage)}<small>${esc(MODES[j.mode] || j.mode || "Snapshot")}</small><small class="pk-alt-1280">Aufbewahrung: ${keep}</small></td>
        <td data-label="Aufbewahrung" class="pk-col-1280 pk-break--any">${keep}</td>
        <td class="pk-table__act"><button class="pk-iconbtn" type="button" data-run="${key}" ${tip(`„${name}“ jetzt sichern`)}>${icon("play")}</button><button class="pk-iconbtn" type="button" data-edit="${key}" ${tip(`„${name}“ bearbeiten`)}>${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" data-del="${key}" ${tip(`„${name}“ löschen`)}>${icon("trash")}</button></td></tr>`;
    }).join("");
    return tableWrap(sortTh("Job") + sortTh("Zeitplan") + sortTh("Was") + sortTh("Ziel") + sortTh("Aufbewahrung", "pk-col-1280") + th('<span class="pk-sr">Aktionen</span>'), rows, "", `id="jb-jobs-${i}" data-table="jobs-${esc(c.id)}"`) + jbNone("Sicherungsjob");
  };
  const draw = async () => {
    const all = await Promise.all(state.clusters.map(async (c) => {
      try {
        const [r, mail] = await Promise.all([GET(`/api/pve/${c.id}/jobs`), GET(`/api/pve/${c.id}/mail`).catch(() => null)]);
        return { c, r, mail };
      } catch (e) { return { c, err: e.message }; }
    }));
    if (token !== pageToken) return;
    jbRedraw(el, pageHead("Sicherungsjobs", "Zeitgesteuerte Sicherungen in Proxmox VE (Rechenzentrum → Backup). Ziel ist ein Backup-Speicher, z. B. ein Datastore dieser Appliance.") +
      all.map(({ c, r, err, mail }, i) => `<section class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title pk-break--any">${esc(c.name)}</h2>
          <div class="pk-filters">${r && r.jobs.length > 1 ? jbSearch(`#jb-jobs-${i}`, "Job, Gast oder Ziel suchen") : ""}<button class="pk-btn" type="button" data-add="${esc(c.id)}">${icon("plus")} Job anlegen</button></div></div>
        ${mail && r && r.jobs.length ? jbPad(mailStrip(c, mail)) : ""}
        ${err ? jbPad(err.includes("fehlen Rechte") ? permCallout(c, (err.match(/\(([^)]*)\)/) || ["", ""])[1].split(", ").filter(Boolean)) : callout("red", "Nicht erreichbar", esc(err)))
          : r.jobs.length ? jobTable(c, r, i)
          : jbPad(empty("Noch kein Sicherungsjob", "Zum Beispiel jede Nacht um 21:00 alle VMs auf den Backup-Server.", `<button class="pk-btn" type="button" data-add="${esc(c.id)}">${icon("plus")} Job anlegen</button>`, "calendar"))}</section>`).join(""));
    bindPveMail(el, draw);
    const find = (v) => { const [cid, jid] = v.split("|"); const x = all.find((a) => a.c.id === cid); return { x, job: x.r?.jobs.find((j) => j.id === jid), jid }; };
    qsa("[data-add]", el).forEach((b) => b.onclick = () => jobForm(all.find((a) => a.c.id === b.dataset.add), null, draw));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => { const f = find(b.dataset.edit); jobForm(f.x, f.job, draw); });
    qsa("[data-run]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const f = find(b.dataset.run);
      const r = await POST(`/api/pve/${f.x.c.id}/jobs/${enc(f.jid)}/run`);
      if (r.errors?.length) toast("Teilweise gestartet: " + r.errors.join("; "), "error");
      showTask("pve:" + f.x.c.id, r.upids[0], "Sicherungsjob " + f.jid);
    }));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const f = find(b.dataset.del);
      if (await confirmDialog({ title: `Sicherungsjob „${f.job.comment || f.jid}“ löschen?`, text: "Vorhandene Sicherungen bleiben erhalten.", button: "Löschen" }))
        run(b, async () => { await DEL(`/api/pve/${f.x.c.id}/jobs/${enc(f.jid)}`); await draw(); }, "Gelöscht.");
    });
  };
  await draw();
};

// guestPick: choose VMs and containers from a list with search and filter. guestPickHTML() goes into a
// dialog as the html field "vmids"; guestPick() runs it: set(rows, missing) shows { vmid, name, type, sub },
// note(text) shows a text instead, value() is "100,101". Chosen guests the rows do not contain stay
// chosen and are listed at the end with the text missing. onPick runs after each change by hand.
// MISSING BLOCK (list of checkboxes with search): .pb-guests in proxbackup.css.
const guestPickHTML = (search = "Name, ID oder Knoten") => `<span class="pk-label">VMs & Container <span class="pk-muted" data-gcount></span></span>
    <div class="pb-guests__tools"><label class="pk-search">${icon("search")}<input class="pk-input" type="search" data-gsearch placeholder="Suchen: ${esc(search)}" aria-label="VMs und Container suchen" autocomplete="off"></label>
      ${jbSegs("Art", [["", "Alle"], ["qemu", "VMs"], ["lxc", "Container"], ["sel", "Ausgewählt"]], "", "gtype")}
      <div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-gall ${tip("Alle angezeigten auswählen")}>Alle an</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-gnone ${tip("Alle angezeigten abwählen")}>Alle aus</button></div></div>
    <p class="pk-help" data-ghint hidden></p>
    <div class="pb-guests" data-glist></div>`;

function guestPick(d, ids, onPick = () => {}) {
  const chosen = new Set((ids || "").split(",").map((x) => x.trim()).filter(Boolean));
  const search = qs("[data-gsearch]", d), list = qs("[data-glist]", d), hint = qs("[data-ghint]", d);
  let gtype = "", rows = [];
  // Search and filter; checked guests stay checked when hidden.
  const filter = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    rows.forEach((row) => {
      const ok = words.every((w) => row.dataset.g.includes(w)) && (!gtype || (gtype === "sel" ? qs("input", row).checked : row.dataset.gt === gtype));
      row.hidden = !ok;
      if (ok) shown++;
    });
    const none = qs("[data-gempty]", list);
    if (none) none.hidden = shown > 0;
    qs("[data-gcount]", d).textContent = rows.length ? `· ${chosen.size} von ${rows.length} gewählt` : chosen.size ? `· ${chosen.size} gewählt` : "";
  };
  const mark = (row, on) => { qs("input", row).checked = on; on ? chosen.add(row.dataset.vm) : chosen.delete(row.dataset.vm); };
  // searching changes nothing that would have to be saved: the dialog does not count it as input
  search.addEventListener("input", (e) => { e.stopPropagation(); filter(); });
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
  qsa("[data-gtype]", d).forEach((b) => b.onclick = () => { gtype = b.dataset.gtype; qsa("[data-gtype]", d).forEach((x) => x.setAttribute("aria-pressed", x === b)); filter(); });
  const setShown = (on) => { rows.filter((row) => !row.hidden).forEach((row) => mark(row, on)); d.dataset.dirty = "1"; filter(); onPick(); };
  qs("[data-gall]", d).onclick = () => setShown(true);
  qs("[data-gnone]", d).onclick = () => setShown(false);
  return {
    value: () => [...chosen].sort((a, b) => a - b).join(","),
    has: (id) => chosen.has(String(id)),
    note: (text) => { rows = []; list.innerHTML = `<p class="pk-muted">${esc(text)}</p>`; hint.hidden = true; filter(); },
    set: (guests, missing, hintText = "") => {
      const seen = new Set(guests.map((g) => String(g.vmid)));
      const all = guests.concat([...chosen].filter((id) => !seen.has(id)).map((id) => ({ vmid: id, name: "", sub: missing })));
      list.innerHTML = all.map((g) => `<label class="pk-check" data-vm="${esc(g.vmid)}" data-g="${esc((g.vmid + " " + g.name + " " + g.sub + " " + (g.type === "lxc" ? "ct container" : g.type ? "vm" : "")).toLowerCase())}" data-gt="${g.type === "lxc" ? "lxc" : g.type ? "qemu" : ""}"><input type="checkbox" ${chosen.has(String(g.vmid)) ? "checked" : ""}><span class="pk-break--any">${esc(g.vmid)} ${esc(g.name)} ${g.type ? `<span class="pk-tag">${guestKind(g.type)}</span>` : ""}${g.sub ? ` <span class="pk-muted pk-small">${esc(g.sub)}</span>` : ""}</span></label>`).join("") + `<p class="pk-muted" data-gempty hidden>Nichts gefunden.</p>`;
      rows = qsa("[data-vm]", list);
      rows.forEach((row) => qs("input", row).addEventListener("change", (e) => { mark(row, e.target.checked); filter(); onPick(); }));
      hint.textContent = hintText; hint.hidden = !hintText;
      filter();
    },
  };
}

function jobForm(x, j, done) {
  const edit = !!j;
  const { c, r } = x;
  const targets = r.storages.filter((s) => (s.content || "").includes("backup"));
  const sel = j ? (j.all ? (j.exclude ? "exclude" : "all") : "include") : "all";
  const guests = r.guests.filter((g) => !g.template).sort((a, b) => a.vmid - b.vmid);
  let pick;
  formDialog({
    title: edit ? "Sicherungsjob bearbeiten" : `Sicherungsjob in ${c.name}`,
    fields: [
      { name: "comment", label: "Beschreibung", value: j?.comment || "", wide: true, placeholder: "Jede Nacht alles" },
      { name: "schedule", label: "Zeitplan", value: j?.schedule || "21:00", required: true, mono: true, hint: "z. B. 21:00 · mon..fri 22:30 · sat 02:00 · */4:00" },
      { name: "storage", label: "Ziel", type: "select", value: j?.storage, required: true, options: targets.map((s) => [s.storage, `${s.storage} (${s.type === "pbs" ? "Backup-Server" : s.type})`]) },
      { name: "mode", label: "Modus", type: "select", value: j?.mode || "snapshot", options: [["snapshot", "Snapshot (läuft weiter)"], ["suspend", "Anhalten"], ["stop", "Herunterfahren"]] },
      { name: "node", label: "Nur auf Knoten", type: "select", value: j?.node || "", options: [["", "alle Knoten"], ...(r.nodes || []).map((n) => [n.node, n.node])] },
      { name: "selection", type: "radio", label: "Was sichern?", value: sel, options: [["all", "Alles", "Auch künftige VMs"], ["exclude", "Alles außer …", "Auswahl ausnehmen"], ["include", "Nur …", "Nur die Auswahl"]] },
      { type: "html", wide: true, html: guestPickHTML(), name: "vmids" },
      { name: "prune_backups", label: "Aufbewahrung im Job (optional)", value: j?.["prune-backups"] || "", mono: true, wide: true, placeholder: "keep-last=3,keep-daily=7,keep-weekly=4", hint: "Leer = die Aufbewahrung des Datastores (empfohlen, unter Datastores einstellen)." },
      { name: "notes_template", label: "Notiz an der Sicherung", value: j?.["notes-template"] ?? "{{guestname}}", mono: true, hint: "{{guestname}}, {{node}}, {{vmid}}, {{cluster}}" },
      { name: "enabled", label: "Job aktiv", type: "checkbox", value: j ? j.enabled !== 0 : true },
    ],
    onMount: (d) => {
      const form = qs("form", d);
      const show = () => { qs('[data-field="vmids"]', d).hidden = formValues(form).selection === "all"; };
      qsa('[name="selection"]', d).forEach((x2) => x2.addEventListener("change", show));
      show();
      pick = guestPick(d, j?.vmid || j?.exclude);
      pick.set(guests.map((g) => ({ vmid: g.vmid, name: g.name, type: g.type, sub: g.node })), "gibt es nicht mehr");
    },
    submit: async (v) => {
      v.vmids = pick.value();
      if (edit) await PUT(`/api/pve/${c.id}/jobs/${enc(j.id)}`, v); else await POST(`/api/pve/${c.id}/jobs`, v);
      toast("Gespeichert."); done();
    },
  });
}

// ---------- shared by hosts and Linux servers ----------
// jbSnaps: the backups of one host to choose from (the newest is chosen).
const jbSnaps = (snaps, emptyText) => snaps.length ? `<ul class="pk-list pb-jb-snaps">${snaps.map((s, i) => `<li><label class="pk-check"><input type="radio" name="snap" value="${int(s.time)}" ${i === 0 ? "checked" : ""}>
    <span><b class="pk-nowrap pb-inline">${fmtTime(s.time, true)}</b> ${i === 0 ? '<span class="pk-tag">neueste</span>' : ""}${s.protected ? ' <span class="pk-tag">geschützt</span>' : ""}${s.encrypted ? ` <span class="pk-tag">${icon("lock")}verschlüsselt</span>` : ""}
      <small>${esc(fmtAgo(s.time))} · ${fmtBytes(s.size)}</small></span></label></li>`).join("")}</ul>` : jbPad(empty("Noch keine Sicherung", emptyText, "", "archive"));
// jbLast: when a host was last backed up, with its error.
const jbLast = (st, extra = "") => `${st.last_ok ? `${esc(fmtAgo(st.last_ok))}<small class="pk-nowrap">${fmtTime(st.last_ok, true)}${st.duration ? " · " + int(st.duration) + " s" : ""}</small>` : NONE}${st.last_error ? jbBad(st.last_error) : ""}${extra}`;
const jbCount = (snaps, enc) => snaps.length ? `${snaps.length} ${snaps.length === 1 ? "Stand" : "Stände"}<small>neuester ${fmtBytes(snaps[0].size)}${enc && snaps[0].encrypted ? " · verschlüsselt" : ""}</small>` : '<span class="pk-muted">keine</span>';
// A backup counts as stale after two days.
const jbStale = (st) => Date.now() / 1000 - st.last_ok > 2 * 86400;

// ---------- Proxmox-VE-Hosts ----------
// Proxmox VE does not back up its own nodes: the appliance logs in over SSH and runs
// proxmox-backup-client there with the login of the PVE storage (see core/hostbackup.go).
const sshAddCmd = (key) => `mkdir -p /root/.ssh && grep -qxF '${key}' /root/.ssh/authorized_keys 2>/dev/null || echo '${key}' >> /root/.ssh/authorized_keys`;
const hostTarget = (t) => t ? `${esc(t.storage)} <span class="pk-muted">→ ${t.server_name ? esc(t.server_name) : esc(t.server)} / ${esc(t.datastore)}${t.ns ? " / " + esc(t.ns) : ""}</span>` : '<span class="pk-muted">kein Ziel</span>';

function hostState(n, enabled) {
  if (n.running) return pill("Wird ausgeführt", "blue", false, true);
  if (!n.online) return pill("Offline", "red");
  if (n.state.last_error) return pill("Fehlgeschlagen", "red");
  if (!n.state.last_ok) return enabled ? pill("Noch nie", "yellow") : pill("Deaktiviert");
  if (jbStale(n.state) && enabled) return pill("Veraltet", "yellow");
  return pill("Aktuell", "green");
}

PAGES["/hosts"] = async (el, token) => {
  el.innerHTML = pageHead("Proxmox-VE-Hosts") + loadingPanel();
  await loadConn();
  if (token !== pageToken) return;
  const p = new URLSearchParams(location.search);
  if (p.get("node")) return hostDetail(el, token, p.get("cluster"), p.get("node"));
  const head = pageHead("Proxmox-VE-Hosts", "Proxmox VE sichert seine Knoten nicht selbst. Die Appliance sichert jede Nacht /etc samt /etc/pve, /root und alles für den Neuaufbau (Netzwerk, Platten, Pools, Pakete) auf den Backup-Server – von dort wandert es mit auf die Wechselplatten.");
  if (!state.clusters.length) { el.innerHTML = head + empty("Kein Proxmox VE verbunden", "Zuerst eine Verbindung eintragen.", `<a class="pk-btn" href="/proxmox-ve" data-go>${icon("plus")} Proxmox VE verbinden</a>`, "server"); return; }
  el.innerHTML = head + loadingPanel();
  let data = null;
  const checked = new Map(); // "cluster|node" → result of the SSH check on this page
  const draw = async () => {
    const r = await GET("/api/hostbackup");
    if (token !== pageToken) return;
    data = r;
    jbRedraw(el, head + r.clusters.map((v, i) => hostPanel(v, r.ssh_key, checked, i)).join(""));
    const cl = (id) => data.clusters.find((v) => v.cluster === id);
    qsa("[data-hsetup]", el).forEach((b) => b.onclick = () => hostForm(cl(b.dataset.hsetup), data.ssh_key, draw));
    qsa("[data-hssh]", el).forEach((b) => b.onclick = () => hostSSHForm(cl(b.dataset.hssh), data.ssh_key, checked, draw));
    qsa("[data-hrun]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const [c, node] = b.dataset.hrun.split("|");
      await POST(`/api/hostbackup/${enc(c)}/run`, { node });
      noteStarted("hosts");
      await draw();
    }, "Gestartet."));
    qsa("[data-hcheck]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const [c, node] = b.dataset.hcheck.split("|");
      const r2 = await hostSSHCheck(c, node, checked);
      toast(`${node}: ${r2.text}`, r2.ok ? undefined : "error");
      await draw();
    }));
  };
  try { await draw(); } catch (e) { if (token === pageToken) el.innerHTML = head + callout("red", "Nicht geladen", esc(e.message)); return; }
  if (token !== pageToken) return;
  // ?ssh=<name of the Proxmox VE>: a restore test leads here to set up the SSH access
  if (p.has("ssh") && can("admin")) {
    history.replaceState({}, "", "/hosts");
    const v = data.clusters.find((x) => x.cluster_name === p.get("ssh")) || (data.clusters.length === 1 ? data.clusters[0] : null);
    if (v && !v.error) hostSSHForm(v, data.ssh_key, checked, draw);
  }
  // While a backup runs, look again every few seconds.
  every(4000, token, async () => { if (data && (startedLately("hosts") || data.clusters.some((v) => v.nodes.some((n) => n.running)))) await draw(); });
};

// hostSSHCheck logs in to a node and remembers the result for the page.
async function hostSSHCheck(cluster, node, checked) {
  let res;
  try {
    const r = await POST(`/api/hostbackup/${enc(cluster)}/check`, { node });
    res = r.problems.length ? { ok: false, text: r.problems.join("; ") } : { ok: true, text: `SSH funktioniert – ${r.version.split(" ")[0]}` };
  } catch (e) { res = { ok: false, text: e.message }; }
  checked.set(cluster + "|" + node, res);
  return res;
}

const hostHref = (v, n) => `/hosts?cluster=${enc(v.cluster)}&node=${enc(n.node)}`;

// hostSSHPanel: only the SSH access is set up, no host backup.
function hostSSHPanel(v, checked) {
  const admin = can("admin");
  const rows = v.nodes.map((n) => {
    const s = checked.get(v.cluster + "|" + n.node);
    return `<tr><td class="pk-break--any">${esc(n.node)}</td>
      <td data-label="SSH-Adresse" class="pk-mono pk-break--any">${esc(n.addr || "keine Adresse")}</td>
      <td data-label="SSH-Zugang">${!n.online ? pill("Offline", "red") : s ? `${pill(s.ok ? "Funktioniert" : "Fehler", s.ok ? "green" : "red")}${s.ok ? "" : jbBad(s.text)}` : '<span class="pk-muted">noch nicht geprüft</span>'}</td>
      <td class="pk-table__act">${admin ? `<button class="pk-iconbtn" type="button" data-hcheck="${esc(v.cluster)}|${esc(n.node)}" ${tip(`SSH zu ${n.node} prüfen`)}>${icon("terminal")}</button>` : ""}</td></tr>`;
  }).join("");
  return jbSection(v.cluster_name, tableWrap(sortTh("Knoten") + sortTh("SSH-Adresse") + sortTh("SSH-Zugang") + th('<span class="pk-sr">Aktionen</span>'), rows, "", `data-table="hostssh-${esc(v.cluster)}"`),
    { flush: true, sub: "Nur SSH-Zugang, für die Dienstprüfung in Containern bei Restore-Tests · keine Host-Sicherung",
      actions: admin ? `<div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-hssh="${esc(v.cluster)}">${icon("cog")} SSH-Zugang</button><button class="pk-btn" type="button" data-hsetup="${esc(v.cluster)}">${icon("plus")} Host-Sicherung einrichten</button></div>` : "" });
}

function hostPanel(v, key, checked, i) {
  if (v.ssh_only && !v.error) return hostSSHPanel(v, checked);
  const c = v.conf, t = v.target;
  const admin = can("admin"), op = can("operator");
  const sub = v.configured || c.enabled ? `${c.enabled ? `Täglich um ${esc(c.time)} · nächste ${fmtTime(v.next, true)}` : "Ausgeschaltet"} · ${hostTarget(t)} · ${int(c.keep)} Stände je Knoten` : "";
  const actions = `<div class="pk-actions">${op && c.enabled && v.nodes.length ? `<button class="pk-btn pk-btn--plain" type="button" data-hrun="${esc(v.cluster)}|">${icon("play")} Alle jetzt sichern</button>` : ""}
      ${admin && (v.configured || c.enabled) ? `<button class="pk-btn pk-btn--plain" type="button" data-hsetup="${esc(v.cluster)}">${icon("cog")} Einstellungen</button>` : ""}</div>`;
  if (v.error) return jbSection(v.cluster_name, callout("red", "Nicht erreichbar", esc(v.error)), { sub, actions });
  if (!v.configured && !c.enabled) {
    return jbSection(v.cluster_name, empty("Host-Sicherung noch nicht eingerichtet", `Die Appliance meldet sich dafür per SSH als root an den Knoten an und schreibt mit dem Zugang des Speichers ${t ? `„${esc(t.storage)}“` : ""} von Proxmox VE – ein vorhandener Schlüssel verschlüsselt auch diese Sicherung. Kein Kennwort verlässt den Knoten.${admin ? " Der SSH-Zugang allein reicht, damit Restore-Tests auch die Dienste in Containern prüfen." : ""}`,
      admin ? `<div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-hssh="${esc(v.cluster)}">Nur SSH-Zugang einrichten</button><button class="pk-btn" type="button" data-hsetup="${esc(v.cluster)}">${icon("plus")} Host-Sicherung einrichten</button></div>` : "", "server"), { sub, actions });
  }
  const notes = [];
  if (t && !t.server_id) notes.push(callout("yellow", "Ziel unbekannt", `Der Speicher „${esc(t.storage)}“ zeigt auf ${esc(t.server)}, den die Appliance nicht kennt. Die Sicherung läuft trotzdem; Stände und Aufräumen gibt es hier erst, wenn der Backup-Server unter „Backup-Server“ eingetragen ist.`));
  if (t && !t.encrypted && c.enabled) notes.push(callout("yellow", "Unverschlüsselt", `/etc/pve/priv enthält Kennwörter und Schlüssel von Proxmox VE. Sie liegen damit lesbar auf dem Backup-Server und den Wechselplatten. Für „${esc(t.storage)}“ unter <a href="/verschluesselung" data-go>Verschlüsselung</a> einen Schlüssel einschalten – die nächste Host-Sicherung nutzt ihn.`));
  const sshFail = v.nodes.filter((n) => /SSH|Hostschlüssel|authenticate/i.test(n.state.last_error || ""));
  if (sshFail.length) notes.push(callout("red", `SSH-Zugang zu ${sshFail.map((n) => n.node).join(", ")} fehlt`, `Auf ${sshFail.length === 1 ? "dem Knoten" : "jedem dieser Knoten"} in der Shell ausführen, danach „SSH prüfen“:${codeBlock(sshAddCmd(key))}`));
  const rows = v.nodes.map((n) => {
    const href = hostHref(v, n);
    return `<tr data-href="${esc(href)}">
      <td class="pk-break--any"><a href="${esc(href)}" data-go>${esc(n.node)}</a><small class="pk-mono">${esc(n.addr || "keine Adresse")}${n.addr && n.addr !== n.detected && n.detected ? ` (Cluster: ${esc(n.detected)})` : ""}</small></td>
      <td data-label="Letzte Sicherung" data-value="${int(n.state.last_ok)}">${jbLast(n.state, `<small class="pk-alt-800">${n.snapshots.length} ${n.snapshots.length === 1 ? "Stand" : "Stände"}</small>`)}</td>
      <td data-label="Stände" class="pk-col-800" data-value="${n.snapshots.length}">${jbCount(n.snapshots, true)}</td>
      <td data-label="Status">${hostState(n, c.enabled)}</td>
      <td class="pk-table__act">${admin ? `<button class="pk-iconbtn" type="button" data-hcheck="${esc(v.cluster)}|${esc(n.node)}" ${tip(`SSH zu ${n.node} prüfen: Anmeldung und alles Nötige auf dem Knoten`)}>${icon("terminal")}</button>` : ""}${op && n.online && !n.running ? `<button class="pk-iconbtn" type="button" data-hrun="${esc(v.cluster)}|${esc(n.node)}" ${tip(`${n.node} jetzt sichern`)}>${icon("play")}</button>` : ""}</td></tr>`;
  }).join("");
  return jbSection(v.cluster_name, jbPad(notes.join("")) +
    tableWrap(sortTh("Knoten") + sortTh("Letzte Sicherung") + sortTh("Stände", "pk-col-800") + sortTh("Status") + th('<span class="pk-sr">Aktionen</span>'), rows, "", `id="jb-hosts-${i}" data-table="hosts-${esc(v.cluster)}"`),
  { flush: true, sub, actions });
}

// The SSH part of both forms: the command for the nodes and their addresses.
const hostSSHFields = (v, key) => [
  { type: "html", name: "sshsep", wide: true, html: `<b>SSH-Zugang zu den Knoten</b>
    <span class="pk-help">Auf jedem Knoten einmal in der Shell ausführen (Rechenzentrum → Knoten → Shell). Der Hostschlüssel wird beim ersten Kontakt gemerkt.</span>${codeBlock(sshAddCmd(key))}` },
  ...v.nodes.map((n) => ({ name: "addr_" + n.node, label: `SSH-Adresse von ${n.node}`, value: (v.conf.addrs || {})[n.node] || "", mono: true, wide: true, placeholder: n.detected || "Adresse oder Name", hint: n.detected ? `Leer = ${n.detected} (Adresse im Cluster)` : "" })),
];
const hostAddrValues = (v, vals) => Object.fromEntries(v.nodes.filter((n) => vals["addr_" + n.node]).map((n) => [n.node, vals["addr_" + n.node]]));

// hostSSHForm sets up only the SSH access; an existing host backup keeps its settings.
function hostSSHForm(v, key, checked, done) {
  const c = v.conf;
  formDialog({
    title: `SSH-Zugang zu ${v.cluster_name}`, button: "Speichern und prüfen",
    text: "Damit Restore-Tests nachsehen können, ob die Dienste in einem Container laufen. Die Appliance meldet sich dafür als root an den Knoten an. Eine Host-Sicherung wird nicht eingerichtet.",
    fields: [...hostSSHFields(v, key), { name: "port", label: "SSH-Port", type: "number", min: 1, value: c.port || 22 }],
    submit: async (vals) => {
      await PUT(`/api/hostbackup/${enc(v.cluster)}`, { enabled: c.enabled, storage: v.configured && !v.ssh_only ? c.storage : "", time: c.time, keep: c.keep, port: Number(vals.port) || 22, user: "root", addrs: hostAddrValues(v, vals) });
      const nodes = v.nodes.filter((n) => n.online);
      const res = await Promise.all(nodes.map((n) => hostSSHCheck(v.cluster, n.node, checked)));
      await done();
      const bad = nodes.map((n, i) => [n.node, res[i]]).filter(([, r]) => !r.ok);
      if (bad.length) throw new Error(`Gespeichert, aber die Prüfung schlägt fehl. ${bad.map(([n, r]) => `${n}: ${r.text}`).join(" · ")} – den Befehl unten dort ausführen und noch einmal prüfen.`);
      toast(nodes.length ? "SSH-Zugang funktioniert." : "Gespeichert.");
    },
  });
}

function hostForm(v, key, done) {
  const c = v.conf;
  const storages = v.storages.filter((s) => !s.disabled || s.storage === c.storage);
  formDialog({
    title: `Host-Sicherung für ${v.cluster_name}`,
    text: "Jede Nacht meldet sich die Appliance per SSH als root an jedem Knoten an und ruft dort proxmox-backup-client auf – mit dem Zugang, den Proxmox VE für den gewählten Speicher hat.",
    fields: [
      { name: "enabled", label: "Host-Sicherung einschalten", type: "checkbox", value: v.configured && !v.ssh_only ? c.enabled : true, wide: true },
      { name: "storage", label: "Ziel (Speicher in Proxmox VE)", type: "select", value: c.storage, wide: true, required: true,
        options: storages.length ? storages.map((s) => [s.storage, `${s.storage} – ${s.server_name || s.server} / ${s.datastore}${s.ns ? " / " + s.ns : ""}${s.encrypted ? " · verschlüsselt" : ""}`]) : [["", "kein Backup-Server-Speicher in Proxmox VE"]],
        hint: "Am besten derselbe Speicher wie für die Gäste: dann gehen die Host-Sicherungen mit auf die Wechselplatten." },
      { name: "time", label: "Täglich um", value: c.time, mono: true, placeholder: "02:30" },
      { name: "keep", label: "Stände je Knoten", type: "number", min: 1, value: c.keep, hint: "Ältere löscht die Appliance." },
      { name: "port", label: "SSH-Port", type: "number", min: 1, value: c.port || 22, hint: "Als root – nur root liest /etc/pve/priv." },
      ...hostSSHFields(v, key),
    ],
    submit: async (vals) => {
      await PUT(`/api/hostbackup/${enc(v.cluster)}`, { enabled: !!vals.enabled, storage: vals.storage, time: vals.time, keep: Number(vals.keep) || 0, port: Number(vals.port) || 22, user: "root", addrs: hostAddrValues(v, vals) });
      toast(vals.enabled && !c.enabled ? "Eingeschaltet – die erste Sicherung läuft gleich." : "Gespeichert.");
      done();
    },
  });
}

async function hostDetail(el, token, clusterID, node) {
  const back = ["/hosts", "Alle Hosts"];
  if (token === pageToken) drawTitle("Proxmox-VE-Hosts", node);
  el.innerHTML = pageHead(`Host ${esc(node)}`, "", "", back) + loadingPanel();
  const r = await GET("/api/hostbackup");
  if (token !== pageToken) return;
  const v = r.clusters.find((x) => x.cluster === clusterID);
  const n = v && v.nodes.find((x) => x.node === node);
  if (!n) { el.innerHTML = pageHead(`Host ${esc(node)}`, "", "", back) + empty("Knoten nicht gefunden", "Vielleicht wurde er aus dem Cluster genommen. Die Liste zeigt alle Knoten.", `<a class="pk-btn" href="/hosts" data-go>Alle Hosts</a>`, "server"); return; }
  const t = v.target;
  let sel = n.snapshots[0]?.time || null, browse = null;
  const queryAt = (tm) => `cluster=${enc(v.cluster)}&pbs=${enc(t.server_id)}&store=${enc(t.datastore)}&storage=${enc(t.storage)}&type=host&bid=${enc(node)}&time=${tm}`;
  const ver = {
    times: () => n.snapshots.map((s) => s.time), queryAt,
    pick: (tm) => { const x = qs(`[name="snap"][value="${tm}"]`, el); if (x) { x.checked = true; sel = tm; drawRight(); } },
  };
  el.innerHTML = pageHead(`Host ${esc(node)} ${hostState(n, v.conf.enabled)}`, `${esc(v.cluster_name)} · ${hostTarget(t)}`,
    can("operator") && n.online ? `<button class="pk-btn" type="button" data-hrun>${icon("play")} Jetzt sichern</button>` : "", back) +
    (n.state.last_error ? callout("red", "Letzte Sicherung fehlgeschlagen", esc(n.state.last_error)) : "") +
    `<div class="pb-split">
      ${jbSection("Stände", !t || !t.server_id ? jbPad(empty("Stände hier nicht sichtbar", "Der Backup-Server des Ziels ist nicht unter „Backup-Server“ eingetragen.", `<a class="pk-btn pk-btn--plain" href="/backup-server" data-go>Backup-Server</a>`, "database"))
        : jbSnaps(n.snapshots, "Die erste Sicherung läuft zur eingestellten Zeit – oder gleich mit „Jetzt sichern“."), { flush: true })}
      <div class="pk-stack" data-right></div></div>`;
  const runBtn = qs("[data-hrun]", el);
  if (runBtn) runBtn.onclick = () => run(runBtn, async () => { await POST(`/api/hostbackup/${enc(v.cluster)}/run`, { node }); noteStarted("hosts"); go("/hosts"); }, "Gestartet.");
  qsa('[name="snap"]', el).forEach((x) => x.onchange = () => { sel = +x.value; drawRight(); });
  const drawRight = () => {
    const right = qs("[data-right]", el);
    const stamp = sel ? new Date(sel * 1000).toISOString().replace(/\.\d+Z$/, "Z") : "<zeit>";
    const repo = t ? `${t.user}@${t.server.includes(":") ? "[" + t.server + "]" : t.server}:${t.datastore}` : "";
    // every value from the Proxmox VE configuration is quoted for the shell it gets pasted into
    const opts = `${t && t.ns ? ` --ns ${shq(t.ns)}` : ""}${t && t.encrypted ? ` --keyfile ${shq(`/etc/pve/priv/storage/${t.storage}.enc`)}` : ""}`;
    const cmds = t ? [`export PBS_REPOSITORY=${shq(repo)}`, `export PBS_PASSWORD="$(cat ${shq(`/etc/pve/priv/storage/${t.storage}.pw`)})"`,
      ...["etc", "root", "info"].map((a) => `proxmox-backup-client restore ${shq(`host/${node}/${stamp}`)} ${a}.pxar ${shq(`/root/wiederherstellung/${a}`)}${opts}`)].join("\n") : "";
    right.innerHTML = `<div data-browser></div>
      ${jbSection("Knoten neu aufbauen", `<div class="pk-stack"><ol class="pb-jb-steps">
          <li>Proxmox VE in derselben Version (Systeminfo → pveversion.txt) mit gleichem Namen und gleicher IP installieren.</li>
          <li>/etc/network/interfaces und /etc/hosts übernehmen, ZFS-Pools mit <span class="pk-mono">zpool import -f</span> einbinden.</li>
          <li>Einzelner Knoten: Gäste aus /etc/pve/qemu-server und /etc/pve/lxc zurückkopieren, storage.cfg übernehmen. Im Cluster: mit <span class="pk-mono">pvecm add</span> wieder aufnehmen – /etc/pve kommt von den anderen Knoten.</li>
          <li>Ganzer Cluster verloren: config.db aus Systeminfo nach /var/lib/pve-cluster/ (bei gestopptem pve-cluster).</li></ol>
        ${t ? `<p class="pk-help">Alles auf einmal zurückholen – auf einem anderen Knoten des Clusters (er kennt Kennwort${t.encrypted ? " und Schlüssel" : ""}):</p>${codeBlock(cmds)}
        ${t.encrypted ? `<p class="pk-muted pk-small">Auf einem neu installierten Knoten fehlt der Schlüssel: Datei oder Papierschlüssel unter <a href="/verschluesselung" data-go>Verschlüsselung</a>.</p>` : ""}` : ""}</div>`)}`;
    // A wanted folder keeps the page from scrolling down to the browser.
    if (sel && t && t.server_id && can("admin")) browse = fileBrowser(qs("[data-browser]", right), queryAt(sel), null, "host", browse || { stack: [{ name: "Host", path: "" }] }, sel, ver, "Dateien");
    else qs("[data-browser]", right).innerHTML = can("admin") ? "" : callout("", "Nur für Administratoren", "Host-Sicherungen enthalten Kennwörter von Proxmox VE.");
  };
  drawRight();
}

// ---------- Linux-Server ----------
// Other Linux machines (and the configuration of connected Backup Servers) are backed up like
// the nodes of Proxmox VE: over SSH with proxmox-backup-client, but with a token of their own
// that may only back up (see core/linuxserver.go).
const linuxArchive = (p) => p.replace(/^\/+|\/+$/g, "").replace(/\//g, "-").replace(/[^A-Za-z0-9._-]/g, "_") || "rootfs";
const linuxTarget = (v) => `${esc(v.server_name || v.server)} / ${esc(v.store)}${v.ns ? " / " + esc(v.ns) : ""}`;

function linuxStatePill(v) {
  if (v.running) return pill("Wird ausgeführt", "blue", false, true);
  if (v.state.last_error) return pill("Fehlgeschlagen", "red");
  if (!v.enabled) return pill("Deaktiviert");
  if (!v.state.last_ok) return pill("Noch nie", "yellow");
  if (jbStale(v.state)) return pill("Veraltet", "yellow");
  return pill("Aktuell", "green");
}

PAGES["/linux-server"] = async (el, token) => {
  el.innerHTML = pageHead("Linux-Server") + loadingPanel();
  await loadConn();
  if (token !== pageToken) return;
  const p = new URLSearchParams(location.search);
  if (p.get("id")) return linuxDetail(el, token, p.get("id"));
  const admin = can("admin");
  const head = pageHead("Linux-Server", "Physische Server, Root-Server und NAS mit Debian oder Ubuntu – und die Konfiguration verbundener Backup-Server. Die Appliance meldet sich jede Nacht per SSH als root an und sichert die gewählten Ordner samt Systeminfo. Jeder Server bekommt einen eigenen Zugang zum Backup-Server, der nur sichern darf und nichts anderes lesen kann.",
    admin ? `<button class="pk-btn pk-btn--plain" type="button" data-lxpreset>${icon("box")} Backup-Server sichern</button><button class="pk-btn" type="button" data-lxadd>${icon("plus")} Linux-Server</button>` : "");
  el.innerHTML = head + loadingPanel();
  let data = null;
  const draw = async () => {
    const r = await GET("/api/linuxservers");
    if (token !== pageToken) return;
    data = r;
    jbRedraw(el, head + linuxPanel(r));
    const find = (id) => data.servers.find((v) => v.id === id);
    // the head and the empty list both have these buttons
    qsa("[data-lxadd]", el).forEach((b) => b.onclick = () => linuxForm(null, data, draw));
    qsa("[data-lxpreset]", el).forEach((b) => b.onclick = () => linuxPresetDialog(data, draw));
    qsa("[data-lxedit]", el).forEach((b) => b.onclick = () => linuxForm(find(b.dataset.lxedit), data, draw));
    qsa("[data-lxcheck]", el).forEach((b) => b.onclick = () => run(b, () => linuxCheckDialog(find(b.dataset.lxcheck), draw)));
    qsa("[data-lxrun]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/linuxservers/${enc(b.dataset.lxrun)}/run`, {}); noteStarted("linux"); await draw(); }, "Gestartet."));
    qsa("[data-lxdel]", el).forEach((b) => b.onclick = async () => {
      const v = find(b.dataset.lxdel);
      if (!await confirmDialog({ title: `„${v.name}“ entfernen?`, text: `Die Appliance sichert den Server nicht mehr und widerruft seinen Zugang auf ${esc(v.server_name)}. Die vorhandenen Sicherungen bleiben im Datastore ${esc(v.store)}.`, button: "Entfernen" })) return;
      await run(b, async () => { await DEL(`/api/linuxservers/${enc(v.id)}`); await draw(); }, "Entfernt.");
    });
  };
  try { await draw(); } catch (e) { if (token === pageToken) el.innerHTML = head + callout("red", "Nicht geladen", esc(e.message)); return; }
  every(4000, token, async () => { if (data && (startedLately("linux") || data.servers.some((v) => v.running))) await draw(); });
};

function linuxPanel(r) {
  const admin = can("admin"), op = can("operator");
  if (!r.servers.length) {
    return `<section class="pk-panel">${empty("Noch kein Linux-Server", "Für jeden Server: den SSH-Schlüssel der Appliance bei root eintragen, Ziel wählen, fertig. Fehlt proxmox-backup-client, bietet „Verbindung prüfen“ die Installation an (Debian, Ubuntu).",
      admin ? `<div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-lxpreset>${icon("box")} Backup-Server sichern</button><button class="pk-btn" type="button" data-lxadd>${icon("plus")} Linux-Server eintragen</button></div>` : "", "server")}</section>`;
  }
  const notes = [];
  const sshFail = r.servers.filter((v) => !v.pbs && /SSH|Hostschlüssel|authenticate/i.test(v.state.last_error || ""));
  if (sshFail.length) notes.push(callout("red", `SSH-Zugang zu ${sshFail.map((v) => v.name).join(", ")} fehlt`, `Auf ${sshFail.length === 1 ? "dem Server" : "jedem dieser Server"} als root ausführen, danach „Verbindung prüfen“:${codeBlock(sshAddCmd(r.ssh_key))}`));
  const noClient = r.servers.filter((v) => /nicht installiert/.test(v.state.last_error || ""));
  if (noClient.length) notes.push(callout("yellow", `proxmox-backup-client fehlt auf ${noClient.map((v) => v.name).join(", ")}`, "„Verbindung prüfen“ zeigt, ob die Appliance ihn installieren kann (Debian, Ubuntu)."));
  const self = r.servers.filter((v) => v.same_server);
  if (self.length) notes.push(callout("yellow", "Sicherung auf sich selbst", `${self.map((v) => esc(v.name)).join(", ")} ${self.length === 1 ? "sichert" : "sichern"} die Konfiguration auf denselben Backup-Server – fällt er aus, ist sie mit weg. Besser einen anderen Backup-Server als Ziel wählen.`));
  const rows = r.servers.map((v) => {
    const href = `/linux-server?id=${enc(v.id)}`;
    const target = `${linuxTarget(v)}<small>${v.enabled ? `täglich ${esc(v.time)}` : "ausgeschaltet"} · ${int(v.keep)} Stände</small>`;
    return `<tr data-href="${esc(href)}">
      <td class="pk-break--any"><a href="${esc(href)}" data-go>${esc(v.name)}</a>${v.pbs ? ' <span class="pk-tag">Backup-Server</span>' : ""}<small class="pk-mono">${v.pbs ? `SSH von ${esc(v.ssh_from)}` : esc(v.addr)}${v.port && v.port !== 22 ? ":" + int(v.port) : ""} · host/${esc(v.id)}</small><small class="pk-alt-1280">Ziel: ${linuxTarget(v)}</small></td>
      <td data-label="Ziel" class="pk-col-1280 pk-break--any">${target}</td>
      <td data-label="Letzte Sicherung" data-value="${int(v.state.last_ok)}">${jbLast(v.state, `${v.error ? jbBad(v.error) : ""}<small class="pk-alt-1440">${v.snapshots.length} ${v.snapshots.length === 1 ? "Stand" : "Stände"}</small>`)}</td>
      <td data-label="Stände" class="pk-col-1440" data-value="${v.snapshots.length}">${jbCount(v.snapshots)}</td>
      <td data-label="Status">${linuxStatePill(v)}</td>
      <td class="pk-table__act">${admin ? `<button class="pk-iconbtn" type="button" data-lxcheck="${esc(v.id)}" ${tip(`Verbindung zu ${v.name} prüfen: Anmeldung per SSH und Backup-Client`)}>${icon("terminal")}</button>` : ""}${op && !v.running ? `<button class="pk-iconbtn" type="button" data-lxrun="${esc(v.id)}" ${tip(`${v.name} jetzt sichern`)}>${icon("play")}</button>` : ""}${admin ? `<button class="pk-iconbtn" type="button" data-lxedit="${esc(v.id)}" ${tip(`${v.name} bearbeiten`)}>${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" data-lxdel="${esc(v.id)}" ${tip(`${v.name} entfernen`)}>${icon("trash")}</button>` : ""}</td></tr>`;
  }).join("");
  return jbSection("Gesicherte Server", jbPad(notes.join("")) +
    tableWrap(sortTh("Server") + sortTh("Ziel", "pk-col-1280") + sortTh("Letzte Sicherung") + sortTh("Stände", "pk-col-1440") + sortTh("Status") + th('<span class="pk-sr">Aktionen</span>'), rows, "pb-act4", 'id="jb-linux" data-table="linux"') + jbNone("Server"),
  { flush: true, actions: r.servers.length > 1 ? `<div class="pk-filters">${jbSearch("#jb-linux", "Server suchen")}</div>` : "" });
}

// linuxForm adds (v = null or a preset without id) or changes a Linux server.
function linuxForm(v, data, done, warn = "") {
  const edit = !!(v && v.id);
  const s = v || { name: "", host: "", port: 22, server: (state.servers.find((x) => x.local) || state.servers[0] || {}).id || "", store: "", ns: "", paths: data.default_paths, excludes: [], time: "01:30", keep: 30, enabled: true };
  const viaPBS = !!s.pbs;
  formDialog({
    title: edit ? `${s.name} bearbeiten` : viaPBS ? "Backup-Server sichern" : "Linux-Server eintragen",
    text: viaPBS ? `Die Appliance nutzt den SSH-Zugang von ${esc(serverName(s.pbs))} und sichert seine Konfiguration (Datastores, Benutzer, Jobs, Netzwerk, Einhängepunkte) samt Systeminfo.`
      : "Jede Nacht meldet sich die Appliance per SSH als root an und ruft proxmox-backup-client auf – mit einem eigenen Token, das nur in das gewählte Ziel sichern darf.",
    fields: [
      ...(warn ? [{ type: "html", name: "warn", wide: true, html: callout("yellow", "Ziel ist der Server selbst", esc(warn)) }] : []),
      { name: "name", label: "Name", value: s.name, wide: !edit, required: true, hint: edit ? `Sicherungsgruppe host/${s.id} – bleibt beim Umbenennen.` : "Daraus wird die Sicherungsgruppe host/<name>." },
      ...(viaPBS ? [{ type: "html", name: "pbs", wide: true, html: `<p class="pk-help">SSH-Zugang: ${esc(serverName(s.pbs))} (Backup-Server → Bearbeiten)</p>` }]
        : [{ name: "host", label: "Adresse", value: s.host, mono: true, required: true, placeholder: "192.0.2.30 oder server.example" },
          { name: "port", label: "SSH-Port", type: "number", min: 1, value: s.port || 22 }]),
      { name: "server", label: "Ziel: Backup-Server", type: "select", value: s.server, required: true, options: state.servers.map((x) => [x.id, x.name]) },
      { name: "store", label: "Datastore", type: "select", value: s.store, required: true, options: s.store ? [[s.store, s.store]] : [] },
      { name: "ns", label: "Namespace", value: s.ns || "", mono: true, placeholder: "leer = oberster", hint: "Wird angelegt, wenn es ihn nicht gibt." },
      { name: "paths", label: "Ordner", type: "textarea", rows: 6, mono: true, wide: true, value: (s.paths || []).join("\n"), hint: "Einer je Zeile. Ordner, die es auf dem Server nicht gibt, werden übersprungen. Eingehängte Laufwerke darunter gehören nicht dazu – bei Bedarf eigens eintragen." },
      { name: "excludes", label: "Ausnahmen", type: "textarea", rows: 3, mono: true, wide: true, value: (s.excludes || []).join("\n"), placeholder: "*.log\n/home/*/.cache", hint: "Muster je Zeile, wie --exclude von proxmox-backup-client." },
      { name: "time", label: "Täglich um", value: s.time, mono: true, placeholder: "01:30" },
      { name: "keep", label: "Stände", type: "number", min: 1, value: s.keep || 30, hint: "Ältere löscht die Appliance." },
      { name: "enabled", label: "Sicherung eingeschaltet", type: "checkbox", value: s.enabled, wide: true },
      ...(viaPBS ? [] : [{ type: "html", name: "sshsep", wide: true, html: `<b>SSH-Zugang</b>
        <span class="pk-help">Auf dem Server einmal als root ausführen. Der Hostschlüssel wird beim ersten Kontakt gemerkt.</span>${codeBlock(sshAddCmd(data.ssh_key))}` }]),
    ],
    onMount: (d) => {
      const srv = qs('[name="server"]', d), st = qs('[name="store"]', d);
      const fill = () => fillStores(st, srv.value, { value: st.value || s.store, fixedOnly: true, emptyText: "kein fester Datastore" });
      srv.addEventListener("change", () => { st.value = ""; fill(); });
      if (srv.value) fill();
    },
    submit: async (vals) => {
      const lines = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);
      const body = { name: vals.name, host: vals.host || "", port: Number(vals.port) || 22, pbs: s.pbs || "", server: vals.server, store: vals.store, ns: vals.ns,
        paths: lines(vals.paths), excludes: lines(vals.excludes), time: vals.time, keep: Number(vals.keep) || 0, enabled: !!vals.enabled };
      if (edit) await PUT(`/api/linuxservers/${enc(s.id)}`, body); else await POST("/api/linuxservers", body);
      toast(edit ? "Gespeichert." : "Eingetragen – jetzt „Verbindung prüfen“.");
      done();
    },
  });
}

// linuxPresetDialog picks a connected Backup Server whose configuration is to be backed up.
function linuxPresetDialog(data, done) {
  const others = state.servers.filter((x) => !x.local);
  if (!others.length) { toast("Außer dieser Appliance ist kein Backup-Server verbunden – sie sichert ihre Konfiguration selbst.", "error"); return; }
  formDialog({
    title: "Backup-Server sichern", button: "Weiter", cls: "",
    text: "Die Konfiguration eines verbundenen Backup-Servers (/etc/proxmox-backup, Netzwerk, Einhängepunkte) über seinen SSH-Zugang sichern – am besten auf einen anderen Backup-Server.",
    fields: [{ name: "pbs", label: "Backup-Server", type: "select", value: (others.find((x) => x.ssh_enabled) || others[0]).id, required: true,
      options: others.map((x) => [x.id, x.name + (x.ssh_enabled ? "" : " (kein SSH-Zugang)"), !x.ssh_enabled]),
      hint: "Ohne SSH-Zugang: zuerst unter Backup-Server → Bearbeiten einrichten." }],
    submit: async (vals) => {
      const r = await GET(`/api/linuxservers/preset/${enc(vals.pbs)}`);
      setTimeout(() => linuxForm(r.server, data, done, r.warning), 0);
    },
  });
}

// linuxCheckDialog logs in to a server and shows what it found; a missing client can be
// installed from there (only on this explicit click).
async function linuxCheckDialog(v, done) {
  let r;
  try { r = await POST(`/api/linuxservers/${enc(v.id)}/check`, {}); }
  catch (e) { await done(); throw e; }
  await done();
  const d = openDialog(dialogHTML({
    title: `Verbindung zu ${v.name}`,
    body: `<p class="pk-muted">${esc(r.os || "Betriebssystem unbekannt")}</p>
      <div data-result>${r.problems.length ? callout(r.client ? "red" : "yellow", "Noch nicht bereit", r.problems.map(esc).join("<br>")) : callout("green", "Bereit", `SSH funktioniert, proxmox-backup-client ${esc(r.client)}.`)}</div>
      ${!r.client ? (r.installable ? `<p>Die Appliance kann proxmox-backup-client mit <span class="pk-mono">apt-get install proxmox-backup-client</span> installieren. Fehlt das Paket in den Paketquellen (Debian 13), trägt sie vorher die Client-Paketquelle von Proxmox ein – mit geprüftem Schlüssel, nur für amd64.</p>` : `<p>Bitte proxmox-backup-client von Hand installieren (Paketquelle von Proxmox für den Client).</p>`) : ""}
      <pre class="pb-log" data-out tabindex="0" hidden></pre>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>${r.installable ? `<button class="pk-btn" type="button" data-install>${icon("download")} Client installieren</button>` : ""}`,
  }), "pk-dialog--wide");
  const btn = qs("[data-install]", d);
  if (btn) btn.onclick = () => run(btn, async () => {
    const out = qs("[data-out]", d);
    out.hidden = false; out.textContent = "Wird installiert … (das kann einige Minuten dauern)";
    const res = await POST(`/api/linuxservers/${enc(v.id)}/install`, {});
    out.textContent = res.output || "(keine Ausgabe)";
    out.scrollTop = out.scrollHeight;
    await done();
    if (!res.ok) throw new Error(res.error);
    btn.remove();
    qs("[data-result]", d).innerHTML = callout("green", "Bereit", "proxmox-backup-client ist installiert. Die erste Sicherung läuft zur eingestellten Zeit – oder gleich mit „Jetzt“.");
    toast("proxmox-backup-client installiert.");
  });
}

async function linuxDetail(el, token, id) {
  const back = ["/linux-server", "Alle Linux-Server"];
  el.innerHTML = pageHead("Linux-Server", "", "", back) + loadingPanel();
  const load = async () => (await GET("/api/linuxservers")).servers.find((x) => x.id === id) || null;
  // What the page shows: a run started or finished, or a new state, draws it anew.
  const mark = (x) => [x.running, x.state.last_run, x.state.last_error, x.snapshots.length, x.snapshots[0]?.time].join("|");
  let shown = "";
  const show = (x) => { shown = mark(x); linuxDetailDraw(el, x, back, started); };
  const started = async () => {
    noteStarted("linux"); noteStarted("linux:" + id);
    const x = await load();
    if (token === pageToken && x) show(x);
  };
  const first = await load();
  if (token !== pageToken) return;
  if (!first) { el.innerHTML = pageHead("Linux-Server", "", "", back) + empty("Server nicht gefunden", "Vielleicht wurde er entfernt. Die Liste zeigt alle Linux-Server.", `<a class="pk-btn" href="/linux-server" data-go>Alle Linux-Server</a>`, "server"); return; }
  drawTitle("Linux-Server", first.name);
  show(first);
  every(4000, token, async () => {
    if (!shown.startsWith("true") && !startedLately("linux:" + id)) return;
    const x = await load();
    if (token === pageToken && x && mark(x) !== shown) show(x);
  });
}

function linuxDetailDraw(el, v, back, started) {
  const cl = state.clusters[0];
  let sel = v.snapshots[0]?.time || null, browse = null;
  const queryAt = (tm) => `cluster=${enc(cl ? cl.id : "")}&pbs=${enc(v.server)}&store=${enc(v.store)}&ns=${enc(v.ns || "")}&type=host&bid=${enc(v.id)}&time=${tm}`;
  const ver = { times: () => v.snapshots.map((s) => s.time), queryAt,
    pick: (tm) => { const x = qs(`[name="snap"][value="${tm}"]`, el); if (x) { x.checked = true; sel = tm; drawRight(); } } };
  const where = v.pbs ? "SSH von " + esc(v.ssh_from) : `<span class="pk-nowrap">${esc(v.addr)}</span>`;
  el.innerHTML = pageHead(`${esc(v.name)} ${linuxStatePill(v)}`, `${where} · ${linuxTarget(v)} · host/${esc(v.id)}`,
    can("operator") && !v.running ? `<button class="pk-btn" type="button" data-lxrun>${icon("play")} Jetzt sichern</button>` : "", back) +
    (v.running ? callout("", "Sicherung wird ausgeführt", "Die Seite zeigt den neuen Stand, sobald sie fertig ist.") : "") +
    (!v.running && v.state.last_error ? callout("red", "Letzte Sicherung fehlgeschlagen", esc(v.state.last_error)) : "") +
    (v.state.skipped?.length ? callout("", "Nicht vorhanden, übersprungen", v.state.skipped.map(esc).join(", ")) : "") +
    `<div class="pb-split">
      ${jbSection("Stände", jbSnaps(v.snapshots, "Die erste Sicherung läuft zur eingestellten Zeit – oder gleich mit „Jetzt sichern“."), { flush: true })}
      <div class="pk-stack" data-right></div></div>`;
  const runBtn = qs("[data-lxrun]", el);
  if (runBtn) runBtn.onclick = () => run(runBtn, async () => { await POST(`/api/linuxservers/${enc(v.id)}/run`, {}); await started(); }, "Gestartet.");
  qsa('[name="snap"]', el).forEach((x) => x.onchange = () => { sel = +x.value; drawRight(); });
  const drawRight = () => {
    const right = qs("[data-right]", el);
    const stamp = sel ? new Date(sel * 1000).toISOString().replace(/\.\d+Z$/, "Z") : "<zeit>";
    const srv = state.servers.find((x) => x.id === v.server);
    const addr = srv ? sourceAddress(srv) : "<server>";
    const opts = v.ns ? ` --ns ${shq(v.ns)}` : "";
    const cmds = [`export PBS_REPOSITORY=${shq(`root@pam@${addr}:${v.store}`)}`,
      ...[...v.paths.map(linuxArchive), "info"].map((a) => `proxmox-backup-client restore ${shq(`host/${v.id}/${stamp}`)} ${a}.pxar ${shq(`/root/wiederherstellung/${a}`)}${opts}`)].join("\n");
    right.innerHTML = `<div data-browser></div>
      ${jbSection("Auf der Kommandozeile zurückholen", `<div class="pk-stack"><p class="pk-help">Auf dem Server (oder einem Ersatz) mit proxmox-backup-client, angemeldet als root@pam des Backup-Servers (fragt nach dem Kennwort). Der Zugang des Servers selbst darf nur sichern.</p>${codeBlock(cmds)}
        <p class="pk-muted pk-small">Neu aufbauen: dasselbe System installieren (Systeminfo → os-release.txt), Platten nach lsblk.txt und fstab.txt einrichten, Pakete aus packages.txt nachinstallieren, dann die Ordner zurückholen.</p></div>`)}`;
    const box = qs("[data-browser]", right);
    if (!can("admin")) box.innerHTML = callout("", "Nur für Administratoren", "Sicherungen von Servern enthalten Kennwörter und Schlüssel.");
    else if (!cl) box.innerHTML = callout("", "Dateien ansehen braucht Proxmox VE", "Proxmox VE öffnet die Sicherung zum Durchsehen. Ohne Verbindung bleibt die Kommandozeile.");
    else if (sel) browse = fileBrowser(box, queryAt(sel), null, "host", browse || { stack: [{ name: v.name, path: "" }] }, sel, ver, "Dateien");
  };
  drawRight();
}

// ---------- Netzwerk & Ports ----------
// Who talks to whom: grouped by the side that opens the connection or by the side that must let
// it in, depending on which firewall is being set up.
const NET_KIND = { user: "user", appliance: "archive", pve: "cpu", pbs: "box", nas: "folder", internet: "globe" };
const NET_STATUS = { ok: ["Erreichbar", "green"], fail: ["Keine Verbindung", "red"], unknown: ["Nicht prüfbar", ""] };

function netCSV(flows) {
  // A leading = + - @ would be a formula for a spreadsheet.
  const cell = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const rows = [["Von", "Adressen (von)", "Nach", "Adressen (nach)", "Protokoll", "Port", "Wofür", "Nötig", "Prüfung", "Hinweis"],
    ...flows.map((f) => [f.from, f.from_addrs.join(", "), f.to, f.to_addrs.join(", "), f.proto, f.port, f.use, f.optional ? "nur bei Bedarf" : "ja", f.status ? NET_STATUS[f.status][0] : "", f.note || ""])];
  return "\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

PAGES["/netzwerk"] = async (el, token) => {
  const head = pageHead("Netzwerk & Ports", "Wer mit wem spricht, auf welchem Port und in welche Richtung – aus der aktuellen Einrichtung. Freizugeben ist nur der Aufbau der Verbindung; Antworten gehören dazu.",
    `<button class="pk-btn pk-btn--plain" type="button" data-csv disabled>${icon("download")} Als CSV</button><button class="pk-btn" type="button" data-check disabled>${icon("check")} Verbindungen prüfen</button>`);
  el.innerHTML = head + `<div class="pk-stack" data-net>${loadingPanel()}</div>`;
  const box = qs("[data-net]", el);
  let by = "from", data = await GET("/api/network");
  if (token !== pageToken) return;

  const draw = () => {
    const other = by === "from" ? "to" : "from", checked = data.flows.some((f) => f.status);
    const groups = new Map();
    for (const f of data.flows) {
      const k = f[by + "_kind"] + "|" + f[by];
      if (!groups.has(k)) groups.set(k, { name: f[by], kind: f[by + "_kind"], addrs: new Set(), flows: [] });
      const g = groups.get(k);
      f[by + "_addrs"].forEach((a) => g.addrs.add(a));
      g.flows.push(f);
    }
    const failed = data.flows.filter((f) => f.status === "fail"), need = failed.filter((f) => !f.optional);
    const open = data.flows.filter((f) => f.status === "ok").length, unknown = data.flows.filter((f) => f.status === "unknown").length;
    const rest = `${open} erreichbar, ${unknown} von hier nicht prüfbar.`;
    const result = !checked ? "" : need.length
      ? callout("red", need.length === 1 ? "Eine nötige Verbindung kommt nicht zustande" : `${need.length} nötige Verbindungen kommen nicht zustande`, need.map((f) => `<b class="pb-inline">${esc(f.from)} → ${esc(f.to)}</b>, ${esc(f.proto)} ${esc(f.port)}: ${esc(f.note)}`).join("<br>") + `<br>${rest}`)
      : callout("green", "Alle prüfbaren nötigen Verbindungen stehen", rest + (failed.length ? ` ${failed.length} nur bei Bedarf nötige ${failed.length === 1 ? "ist" : "sind"} nicht erreichbar.` : ""));
    jbRedraw(box, (data.problems.length ? callout("yellow", "Liste unvollständig", `Nicht erreichbar, deshalb fehlen deren weitere Verbindungen:<br>${data.problems.map(esc).join("<br>")}`) : "") + result +
      `<div>${jbSegs("Gruppieren", [["from", "Ausgehend: wer verbindet sich"], ["to", "Eingehend: wer wird erreicht"]], by, "by")}</div>` +
      [...groups.values()].map((g, i) => `<section class="pk-panel pk-panel--flush"><div class="pk-panel__head"><div class="pb-jb-head"><h2 class="pk-panel__title pb-net__title pk-break--any">${icon(NET_KIND[g.kind])} ${esc(g.name)}</h2><p class="pk-mono pk-muted pk-small">${[...g.addrs].map((a) => `<span class="pk-nowrap">${esc(a)}</span>`).join(", ")}</p></div></div>
        ${tableWrap(sortTh(by === "from" ? "Verbindet sich zu" : "Wird erreicht von") + sortTh("Port") + sortTh("Wofür") + (checked ? sortTh("Prüfung") : ""),
          g.flows.map((f) => `<tr>
          <td class="pk-break--any"><span class="pb-net__dir" aria-hidden="true">${by === "from" ? "→" : "←"}</span> ${esc(f[other])}<small class="pk-mono">${f[other + "_addrs"].map((a) => `<span class="pk-nowrap">${esc(a)}</span>`).join("<br>")}</small></td>
          <td data-label="Port" class="pk-mono pk-nowrap">${esc(f.proto)} ${esc(f.port)}</td>
          <td data-label="Wofür" class="pk-break--any">${esc(f.use)}${f.optional ? ` <span class="pk-tag">nur bei Bedarf</span>` : ""}</td>
          ${checked ? `<td data-label="Prüfung">${f.status ? pill(...NET_STATUS[f.status]) : NONE}${f.note ? `<small class="pk-break--any">${esc(f.note)}</small>` : ""}</td>` : ""}</tr>`).join(""), "", `data-table="net-${by}-${i}"`)}</section>`).join(""));
    qsa("[data-by]", box).forEach((b) => b.onclick = () => { by = b.dataset.by; draw(); qs(`[data-by="${by}"]`, box).focus(); });
  };
  const csv = qs("[data-csv]", el), check = qs("[data-check]", el);
  csv.disabled = check.disabled = false;
  csv.onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([netCSV(data.flows)], { type: "text/csv;charset=utf-8" }));
    a.download = "pk95-proxbackup-ports.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  check.onclick = () => run(check, async () => {
    const r = await POST("/api/network/check");
    if (token !== pageToken) return;
    data = r;
    draw();
  });
  draw();
};

// ---------- Notfallhandbuch ----------
// One printable document for the day everything is gone. The appliance compares what was
// printed with the current set-up and asks for a new print when they differ.
function handbookCallout(st) {
  if (st.state === "never") return callout("yellow", "Noch nicht ausgedruckt", "Ansehen, ausdrucken (oder als PDF speichern) und außer Haus aufbewahren – danach „Als ausgedruckt vermerken“. Dann meldet sich die Appliance, sobald der Ausdruck nicht mehr stimmt.");
  if (st.state === "changed") return callout("yellow", `Seit dem Ausdruck vom ${fmtTime(st.printed_at, true).slice(0, 10)} geändert`, `Neu ist: ${esc(st.changed.join(", "))}. Bitte neu ausdrucken und den alten Ausdruck vernichten.`
    + ((st.details || []).length ? `<ul class="pk-bullets">${st.details.map((d) => `<li class="pk-break--any">${esc(d)}</li>`).join("")}</ul>` : ""));
  if (st.state === "old") return callout("yellow", "Ausdruck älter als ein halbes Jahr", `Zuletzt ausgedruckt am ${fmtTime(st.printed_at, true).slice(0, 10)}. Einmal durchsehen, Ansprechpartner prüfen und neu ausdrucken.`);
  return callout("green", `Ausdruck vom ${fmtTime(st.printed_at, true).slice(0, 10)} ist aktuell`, `Vermerkt von ${esc(st.printed_by || "–")}. Die Appliance prüft alle sechs Stunden, ob sich etwas geändert hat.`);
}

PAGES["/notfallhandbuch"] = async (el, token) => {
  const head = () => pageHead("Notfallhandbuch", "Alles für den Ernstfall auf Papier: wo welcher Server liegt, Adressen, Platten und Wechselplan, Schlüssel-Fingerabdrücke und was bei welchem Ausfall zu tun ist. Ohne Passwörter und ohne Schlüssel.",
    `<a class="pk-btn pk-btn--plain" href="/api/handbook/document" target="_blank" rel="noopener">${icon("external")} Ansehen und drucken</a>
     <button class="pk-btn" type="button" data-printed>${icon("check")} Als ausgedruckt vermerken</button>`);
  el.innerHTML = head() + loadingPanel();
  const draw = (r) => {
    const n = r.counts;
    el.innerHTML = head() + handbookCallout(r.status) +
      (r.problems.length ? callout("red", "Nicht alles erreichbar", "Diese Angaben fehlen im Handbuch: " + esc(r.problems.join("; "))) : "") +
      `<div class="pk-grid pk-grid--l">
        ${jbSection("Eigene Angaben", `<form class="pk-form" data-hb novalidate>
            ${formError()}
            ${field({ name: "contacts", label: "Ansprechpartner", type: "textarea", rows: 4, value: r.contacts, wide: true, placeholder: "IT-Dienstleister Muster GmbH, 0123 456789 (24 h)\nGeschäftsführung: …" })}
            ${field({ name: "order", label: "Reihenfolge beim Wiederherstellen", type: "textarea", rows: 4, value: r.order, wide: true, placeholder: "1. 100 dc01 (Anmeldung)\n2. 101 sql01 (Warenwirtschaft)\n3. Dateiserver" })}
            ${field({ name: "notes", label: "Wo liegt was", type: "textarea", rows: 4, value: r.notes, wide: true, placeholder: "Wechselplatten: Tresor Büro, Platte B bei Frau …\nUmschlag mit Wiederherstellungs-Passwort und Papierschlüssel: Bankschließfach" })}
            ${saveRow()}
          </form>`, { sub: "Stehen ganz vorn im Handbuch. Was hier fehlt, sucht im Ernstfall niemand mehr in Ruhe heraus." })}
        ${jbSection("Inhalt", `<ul class="pk-list">
            ${[["1. Im Notfall", `Ansprechpartner, Reihenfolge, Aufbewahrung${n.nobackup ? `, ${n.nobackup} bewusst nicht gesichert mit Grund` : ""}`], ["2. Was tun, wenn …", "VM kaputt, Knoten weg, Appliance weg, alles weg"], ["3.–4. Appliance und Backup-Server", `${n.servers} Server mit Adresse, Fingerabdruck und Datastores`],
              ["5. Proxmox VE", `${n.clusters} ${n.clusters === 1 ? "Verbindung" : "Verbindungen"}: Knoten, Host-Sicherung, Speicher, Löschschutz`], ["6. Wo liegt welcher Server", `${n.guests} VMs und Container`],
              ["7. Platten", `${n.rotations} ${n.rotations === 1 ? "Wechselsatz" : "Wechselsätze"} mit Wechselplan, ${n.archives ? n.archives + " Archiv-" + (n.archives === 1 ? "Platte" : "Platten") : "keine Archiv-Platten"}`], ["8. Schlüssel", n.keys ? `${n.keys} Fingerabdrücke zum Vergleichen` : "keine – unverschlüsselt"], ["Konten", "Benutzer und Rollen, ohne Passwörter"]]
              .map(([t, d]) => `<li><div><b>${esc(t)}</b><small>${esc(d)}</small></div></li>`).join("")}
          </ul>`, { flush: true })}</div>`;
    formSubmit(qs("[data-hb]", el), async (v) => {
      const r2 = await PUT("/api/handbook", v);
      toast("Gespeichert – bitte neu ausdrucken.");
      if (token === pageToken) draw(r2);
    });
    const pb = qs("[data-printed]", el);
    pb.onclick = async () => {
      if (await confirmDialog({ title: "Als ausgedruckt vermerken?", text: "Erst bestätigen, wenn der aktuelle Stand ausgedruckt (oder als PDF abgelegt) und außer Haus ist. Ab jetzt meldet sich die Appliance, sobald sich etwas Wichtiges ändert.", button: "Vermerken", tone: "" }))
        run(pb, async () => { await POST("/api/handbook/printed"); const r2 = await GET("/api/handbook"); if (token === pageToken && !unsaved()) draw(r2); }, "Vermerkt.");
    };
  };
  const r = await GET("/api/handbook");
  if (token !== pageToken) return;
  draw(r);
};

// ---------- Aufgaben ----------
// The server filters, joins the tasks of a run to one line and cuts pages. All filters are part of
// the address, so links open the page filtered; ?filter= is the old spelling.
const TASK_KINDS = [["backup", "sicherungen", "Sicherungen", "archive"], ["copy", "kopien", "Kopien", "copy"], ["verify", "pruefungen", "Prüfungen", "shield"], ["cleanup", "aufraeumen", "Aufräumen", "trash"],
  ["restore", "wiederherstellungen", "Wiederherstellungen", "restore"], ["other", "sonstiges", "Sonstiges", "list"], ["changes", "aenderungen", "Änderungen", "pencil"]];
const TASK_STATES = [["", "", "Alle"], ["error", "fehler", "Fehler"], ["running", "laufend", "Laufend"]];
const TASK_DAYS = [[1, "24 Std."], [7, "7 Tage"], [30, "30 Tage"]];
const TASK_RESULT = { ok: ["Erfolgreich", "green"], warning: ["Warnung", "yellow"], error: ["Fehlgeschlagen", "red"], running: ["Wird ausgeführt", "blue"] };

PAGES["/aufgaben"] = async (el, token) => {
  const p0 = new URLSearchParams(location.search), old = p0.get("filter") || "";
  const f = {
    kind: (TASK_KINDS.find((k) => k[1] === (p0.get("art") || old)) || [""])[0],
    state: (TASK_STATES.find((k) => k[1] && k[1] === (p0.get("stand") || old)) || [""])[0],
    days: TASK_DAYS.some(([d]) => d === +p0.get("tage")) ? +p0.get("tage") : 7,
    source: p0.get("server") || "", q: p0.get("suche") || "", page: Math.max(1, +p0.get("seite") || 1),
  };
  if (f.kind === "changes" && !can("admin")) f.kind = "";
  const open = new Set(); // joined lines the user opened
  let seq = 0, r = null;
  const period = () => f.days === 1 ? "in den letzten 24 Stunden" : `in den letzten ${f.days} Tagen`;
  const address = () => {
    const q = new URLSearchParams();
    const set = (k, v) => { if (v) q.set(k, v); };
    set("art", (TASK_KINDS.find((k) => k[0] === f.kind) || [])[1]); set("stand", (TASK_STATES.find((k) => k[0] === f.state) || [])[1]);
    set("tage", f.days !== 7 && f.days); set("server", f.source); set("suche", f.q); set("seite", f.page > 1 && f.page);
    history.replaceState({}, "", "/aufgaben" + (q.toString() ? "?" + q : ""));
  };
  const load = async (fresh) => {
    const my = ++seq;
    const got = await GET(`/api/tasks?kind=${f.kind}&state=${f.state}&days=${f.days}&source=${enc(f.source)}&q=${enc(f.q)}&page=${f.page}${fresh ? "&fresh=1" : ""}`);
    if (token !== pageToken || my !== seq) return;
    r = got;
    f.page = r.page;
    keepView(el, draw);
  };
  const list = () => qs("[data-list]", el);
  const change = (x) => {
    if (token !== pageToken) return; // the search box timer fired after leaving the page
    Object.assign(f, { page: 1 }, x);
    address(); controls();
    list().setAttribute("aria-busy", "true");
    return load().catch((e) => { list().removeAttribute("aria-busy"); toastErr(e); });
  };
  const controls = () => {
    qsa("[data-state]", el).forEach((b) => b.setAttribute("aria-pressed", b.dataset.state === f.state));
    qsa("[data-days]", el).forEach((b) => b.setAttribute("aria-pressed", +b.dataset.days === f.days));
    // who changed something knows no failed or running ones and no server
    qsa("[data-notchanges]", el).forEach((x) => { x.hidden = f.kind === "changes"; });
  };
  const tile = ([kind, , label, ic]) => {
    const ch = kind === "changes", k = ch ? r.changes : r.kinds.find((x) => x.kind === kind);
    if (!k || (kind === "other" && !k.count && f.kind !== kind)) return "";
    const last = k.last, when = !last ? "–" : !ch && last.result === "running" ? "läuft gerade" : fmtAgo(ch ? last.ts : last.endtime || last.starttime);
    const tn = !last || ch ? "" : TASK_RESULT[last.result][1];
    const sub = !last ? `keine ${f.days === 1 ? "in 24 Std." : `in ${f.days} Tagen`}` : ch ? `${last.user} · ${k.count} insgesamt` : k.errors ? `${k.errors} Fehler in ${f.days === 1 ? "24 Std." : `${f.days} Tagen`}` : last.result === "warning" ? "mit Warnung" : last.result === "running" ? `${k.running} ${k.running === 1 ? "Aufgabe" : "Aufgaben"}` : "erfolgreich";
    return `<button type="button" class="pk-tile" data-kind="${kind}" aria-pressed="${f.kind === kind}"${last && ch ? ` data-pk-tip="${esc(last.action)}"` : ""}><span class="pk-tile__icon${tn ? " pk-tile__icon--" + tn : ""}">${icon(ic)}</span>
      <span><small>${esc(label)}</small><b>${esc(when)}</b><small${k.errors ? ' class="pb-bad"' : ""}>${esc(sub)}</small></span></button>`;
  };
  const subject = (t) => [t.guest, t.target].filter(Boolean).map(esc).join(" · ") || (t.type === "vzdump" ? "mehrere Gäste" : esc(t.id || ""));
  const clock = (a, b) => `${fmtTime(a, true)}${b && b - a >= 60 ? `<small>bis ${fmtTime(b, true).slice(0, 10) === fmtTime(a, true).slice(0, 10) ? hmOf(b) : fmtTime(b, true)}</small>` : ""}`;
  const serverCell = (name, node) => `<span class="pk-clamp${node ? " pk-clamp--1" : ""} pb-full" data-pk-tip="${esc(name)}">${esc(name)}</span>${node ? `<small class="pk-clamp pk-clamp--1 pb-full">${esc(node)}</small>` : ""}`;
  const taskRow = (t, sub) => {
    const node = t.node && t.node !== t.server && t.node !== "localhost" ? t.node : "";
    return `<tr class="pb-rowlink${sub ? " pb-tk-part" : ""}" data-task="${esc(t.source)}|${esc(t.upid)}|${esc(taskLabel(t.type) + " " + (t.guest || t.target || t.id || ""))}"><td class="pk-nowrap">${clock(t.starttime, t.endtime)}</td>
      <td data-label="Aufgabe" class="pk-break--any"><button class="pk-link" type="button">${sub ? subject(t) : esc(taskLabel(t.type))}</button>${sub ? "" : `<small class="pk-clamp pk-clamp--1 pb-full" data-pk-tip="${subject(t)}">${subject(t)}</small>`}<small class="pk-alt-800">${esc(t.server)}</small></td>
      <td data-label="Server" class="pk-col-800 pk-break--any">${serverCell(t.server, node)}</td>
      <td data-label="Dauer" class="pk-table__num">${t.endtime ? fmtDur(t.starttime, t.endtime) : "…"}</td>
      <td data-label="Status">${taskPill(t)}${t.endtime && t.status !== "OK" ? `<small class="pk-clamp pk-clamp--1 pb-full" data-pk-tip="${esc((t.note || t.status).replace(/^ohne Befund: /, ""))}">${esc((t.note || t.status).replace(/^ohne Befund: /, ""))}</small>` : ""}</td></tr>`;
  };
  const lineRow = (l) => {
    if (l.count === 1) return taskRow(l.tasks[0]);
    const key = l.type + l.tasks[l.tasks.length - 1].upid, on = open.has(key), guests = new Set(l.tasks.map((t) => t.guest).filter(Boolean)).size, target = l.tasks[0].target;
    const nodes = l.tasks[0].source.startsWith("pve:") ? [...new Set(l.tasks.map((t) => t.node))].sort().join(", ") : "";
    const what = [guests ? `${guests} ${guests === 1 ? "Gast" : "Gäste"}` : "", target, nodes && `auf ${nodes}`].filter(Boolean).map(esc).join(" · ");
    const fine = l.count - l.errors - l.warns;
    return `<tr class="pb-rowlink" data-line="${esc(key)}"><td class="pk-nowrap">${clock(l.start, l.end)}</td>
      <td data-label="Aufgabe" class="pk-break--any"><button class="pk-link pb-tk-open" type="button" aria-expanded="${on}">${esc(taskLabel(l.type))} <span class="pk-muted">${l.count} ×</span> ${icon("chevron-down")}</button><small class="pk-clamp pk-clamp--1 pb-full" data-pk-tip="${what}">${what}</small><small class="pk-alt-800">${esc(l.server)}</small></td>
      <td data-label="Server" class="pk-col-800 pk-break--any">${serverCell(l.server)}</td><td data-label="Dauer" class="pk-table__num">${fmtDur(l.start, l.end)}</td>
      <td data-label="Status">${l.errors ? pill(`${l.errors} Fehler`, "red") : l.warns ? pill(`${l.warns} ${l.warns === 1 ? "Warnung" : "Warnungen"}`, "yellow") : pill("Alle erfolgreich", "green")}${l.errors || l.warns ? `<small>${fine} von ${l.count} erfolgreich</small>` : ""}</td></tr>` + (on ? l.tasks.map((t) => taskRow(t, true)).join("") : "");
  };
  const draw = () => {
    qs("[data-tiles]", el).innerHTML = TASK_KINDS.map(tile).join("");
    qsa("[data-kind]", el).forEach((b) => b.onclick = async () => {
      const kind = b.dataset.kind;
      await change({ kind: f.kind === kind ? "" : kind, ...(kind === "changes" ? { state: "", source: "" } : {}) });
      qs(`[data-kind="${kind}"]`, el)?.focus();
    });
    const src = qs("[data-source]", el);
    qs("[data-srcbox]", el).hidden = r.sources.length < 2 || f.kind === "changes";
    const opts = `<option value="">Alle Server</option>` + r.sources.map((s) => `<option value="${esc(s.id)}" ${s.id === f.source ? "selected" : ""}>${esc(s.name)}</option>`).join("");
    if (src.dataset.opts !== opts) { src.innerHTML = opts; src.dataset.opts = opts; }
    const changes = f.kind === "changes", kindName = (TASK_KINDS.find((k) => k[0] === f.kind) || [])[2];
    const narrowed = f.kind || f.state || f.source || f.q;
    const rows = changes ? (r.entries || []).map((e) => `<tr><td class="pk-nowrap">${fmtTime(e.ts, true)}</td><td data-label="Was" class="pk-break--any">${esc(e.action)}${e.target ? `<small>${esc(e.target)}</small>` : ""}</td><td data-label="Konto" class="pk-break--any">${esc(e.user)}</td></tr>`).join("") : r.lines.map(lineRow).join("");
    list().innerHTML = (r.errors.length ? jbPad(callout("yellow", "Nicht alles erreichbar", esc(r.errors.join(" · ")))) : "") +
      (narrowed ? `<p class="pk-pad pk-muted pk-small">${[kindName || "Alle Aufgaben", f.state && TASK_STATES.find((s) => s[0] === f.state)[2].toLowerCase() === "fehler" ? "nur Fehler" : f.state ? "nur laufende" : "", f.q && `„${f.q}“`].filter(Boolean).map(esc).join(" · ")}: ${int(r.total)} ${period()} · <button class="pk-link" type="button" data-reset>Filter zurücksetzen</button>${changes ? ` · <a href="/einstellungen/protokoll" data-go>Ganzes Protokoll mit Anmeldungen</a>` : ""}</p>` : "") +
      (rows ? tableWrap(changes ? th("Zeit") + th("Was") + th("Konto") : th("Start") + th("Aufgabe") + th("Server", "pk-col-800") + th("Dauer", "pk-table__num") + th("Status"), rows, "pk-table--even pb-tasks")
        : jbPad(empty(f.state === "error" ? "Keine Fehler" : f.state === "running" ? "Gerade läuft nichts" : changes ? "Keine Änderungen" : "Keine Aufgaben",
          `Nichts ${period()}${f.state === "error" ? " – alles ist ohne Fehler gelaufen" : ""}.`, narrowed ? `<button class="pk-btn pk-btn--plain" type="button" data-reset>Filter zurücksetzen</button>` : "", f.state === "error" ? "check" : "list"))) +
      (r.pages > 1 ? `<div class="pk-panel__foot"><span>Seite ${int(r.page)} von ${int(r.pages)}</span><div class="pk-pager"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-go-page="${r.page - 1}" ${r.page <= 1 ? "disabled" : ""}>Neuere</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-go-page="${r.page + 1}" ${r.page >= r.pages ? "disabled" : ""}>Ältere</button></div></div>` : "");
    list().removeAttribute("aria-busy");
    qsa("[data-task]", el).forEach((row) => row.onclick = () => { const [s, u, l] = row.dataset.task.split("|"); showTask(s, u, l); });
    qsa("[data-line]", el).forEach((row) => row.onclick = () => {
      const k = row.dataset.line;
      open.has(k) ? open.delete(k) : open.add(k);
      draw();
      qs(`[data-line="${CSS.escape(k)}"] button`, el)?.focus({ preventScroll: true });
    });
    qsa("[data-reset]", el).forEach((b) => b.onclick = () => { qs("[data-q]", el).value = ""; change({ kind: "", state: "", source: "", q: "" }); });
    qsa("[data-go-page]", el).forEach((b) => b.onclick = async () => {
      await change({ page: +b.dataset.goPage });
      qs("[data-tkpanel]", el).scrollIntoView({ block: "start" });
    });
  };
  el.innerHTML = pageHead("Aufgaben", `Was auf den Backup-Servern und in Proxmox VE gelaufen ist${can("admin") ? " und wer hier etwas geändert hat" : ""}. Oben auswählen, was du sehen willst; ein Klick auf eine Zeile zeigt das Protokoll.`,
    `<button class="pk-btn pk-btn--plain" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) +
    `<div class="pk-grid pk-grid--s" role="group" aria-label="Art" data-tiles></div>
    <section class="pk-panel pk-panel--flush" data-tkpanel><div class="pk-panel__head"><div class="pk-actions">
        <span data-notchanges>${jbSegs("Zustand", TASK_STATES.map(([k, , l]) => [k, l]), f.state, "state")}</span>
        ${jbSegs("Zeitraum", TASK_DAYS, f.days, "days")}</div>
      <div class="pk-filters"><div class="pb-tk-src" data-srcbox><select class="pk-input" data-source aria-label="Server"></select></div>
        <label class="pk-search">${icon("search")}<input class="pk-input" type="search" data-q placeholder="Gast, Nummer, Datastore …" aria-label="Aufgaben suchen" value="${esc(f.q)}"></label></div></div>
      <div class="pk-reload" data-list><div class="pk-pad pk-actions" role="status"><span class="pk-spinner"></span> Wird geladen</div></div></section>`;
  controls();
  qsa("[data-state]", el).forEach((b) => b.onclick = () => change({ state: b.dataset.state }));
  qsa("[data-days]", el).forEach((b) => b.onclick = () => change({ days: +b.dataset.days }));
  qs("[data-source]", el).addEventListener("change", (e) => { if (e.target.value !== f.source) change({ source: e.target.value }); });
  let typing;
  qs("[data-q]", el).oninput = (e) => { clearTimeout(typing); typing = setTimeout(() => change({ q: e.target.value.trim() }), 300); };
  qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => load(true));
  await load();
  every(20000, token, () => load());
};

// ---------- Ereignisse ----------
PAGES["/ereignisse"] = async (el, token) => {
  let sev = "", list = [], more = false;
  const box = () => qs("[data-list]", el);
  const draw = () => {
    keepView(box(), () => {
      box().innerHTML = list.length ? `<section class="pk-panel pk-panel--flush">${eventTable(list)}<div class="pk-panel__foot"><span>${list.length} ${list.length === 1 ? "Ereignis" : "Ereignisse"}${sev ? " · " + (sev === "warning" ? "ab Warnung" : "nur Kritisch") : ""}</span>${more ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-more>Ältere laden</button>` : ""}</div></section>`
        : empty(sev ? "Keine Ereignisse dieser Stufe" : "Keine Ereignisse", sev ? "Mit „Alle Stufen“ stehen auch die übrigen hier." : "Hier steht, was die Appliance beobachtet: fehlgeschlagene Aufgaben, Wechselplatten, Freigaben, volle Datastores.", "", "bell");
    });
    qsa("[data-ev]", el).forEach((row) => row.onclick = () => eventDialog(list.find((e) => e.id === +row.dataset.ev)));
    const m = qs("[data-more]", el);
    if (m) m.onclick = () => run(m, () => load(list[list.length - 1].id));
  };
  // load reads the newest events, or those before an ID and appends them.
  const load = async (before = 0) => {
    const want = sev, r = await GET(`/api/events?severity=${want}&before=${before}`);
    if (token !== pageToken || want !== sev) return;
    list = before ? list.concat(r.events) : r.events;
    more = r.more;
    draw();
  };
  // refresh puts new events on top; older ones already loaded stay.
  const refresh = async () => {
    const want = sev, { events } = await GET(`/api/events?severity=${want}&before=0`);
    if (token !== pageToken || want !== sev || (events[0]?.id === list[0]?.id)) return;
    const at = events.findIndex((e) => e.id === list[0]?.id);
    if (at < 0) return load();
    list = events.slice(0, at).concat(list);
    draw();
  };
  el.innerHTML = pageHead("Ereignisse", 'Was die Appliance beobachtet hat: fehlgeschlagene Aufgaben, Wechselplatten, Freigaben, volle Datastores. Wie davon berichtet wird, stellst du unter <a href="/benachrichtigungen" data-go>Benachrichtigungen</a> ein.',
    `<div class="pb-ev-sev"><select class="pk-input" data-sev aria-label="Schweregrad"><option value="">Alle Stufen</option><option value="warning">ab Warnung</option><option value="critical">nur Kritisch</option></select></div>`) + `<div data-list>${loadingPanel()}</div>`;
  qs("[data-sev]", el).addEventListener("change", (e) => { if (e.target.value === sev) return; sev = e.target.value; load().catch(toastErr); });
  await load();
  every(30000, token, refresh);
};
