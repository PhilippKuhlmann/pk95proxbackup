// PK95 ProxBackup web UI: backup jobs, time plan, hosts, Linux servers, network, emergency manual, tasks and events.
"use strict";

// ---------- Sicherungsjobs ----------
// mailStrip says who mails about the backup jobs of a Proxmox VE and switches it.
function mailStrip(c, m) {
  const who = m.appliance
    ? `<b>von der Appliance</b> – im eigenen Design mit allen Servern, Dauer und Datenmenge${m.appliance_to ? `, an ${esc(m.appliance_to)}` : ""}`
    : `<b>von Proxmox VE</b> – die schlichte Proxmox-Mail`;
  const notes = [];
  if (m.appliance && m.pve_sends) notes.push(`${m.pve_sends} ${m.pve_sends === 1 ? "Job meldet" : "Jobs melden"} sich noch selbst und ${m.pve_sends === 1 ? "wird" : "werden"} in Kürze umgestellt.`);
  if (m.appliance && !m.success_mail) notes.push(`Erfolgreiche Läufe bekommt niemand per Mail – unter <a href="/benachrichtigungen/auswahl" data-go>Was wohin</a> steht „Sicherungen“ bei keinem E-Mail-Empfänger auf „Alles“.`);
  if (!m.appliance && !m.appliance_mail) notes.push(`Damit die Appliance übernehmen kann, zuerst unter <a href="/benachrichtigungen" data-go>Benachrichtigungen</a> E-Mail einrichten.`);
  return `<div class="mail-strip"><span class="ms-ic">${icon("bell")}</span><div class="grow"><div>Mails zu diesen Sicherungsjobs ${who}.</div>${notes.map((n) => `<div class="t-sub">${n}</div>`).join("")}</div>
    <div class="flex"><a class="btn gray sm" href="/api/settings/preview?status=ok" target="_blank" rel="noopener">${icon("eye")} So sieht unsere Mail aus</a>
    ${m.appliance ? `<button class="btn gray sm" type="button" data-pvemail="${c.id}|0">Wieder Proxmox VE</button>`
      : `<button class="btn sm" type="button" data-pvemail="${c.id}|1" ${m.appliance_mail ? "" : "disabled"}>Appliance übernimmt</button>`}</div></div>`;
}

// bindPveMail wires the buttons of mailStrip (mails of the backup jobs from the appliance or PVE).
function bindPveMail(root, redraw) {
  qsa("[data-pvemail]", root).forEach((b) => b.onclick = async () => {
    const [cid, on] = b.dataset.pvemail.split("|");
    if (on === "1") {
      const ok = await confirmDialog({ title: "Mails zu Sicherungsjobs von der Appliance?", tone: "", ic: "bell", button: "Umstellen",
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
const TL_GROUPS = [
  ["maint", "Wartung", "maint"], ["backup", "Sicherungen", "save"], ["copy", "Kopien", "copy"], ["usb", "Wechselplatten", "copy"],
  ["verify", "Prüfungen", "verify"], ["prune", "Aufräumen", "clean"], ["gc", "Speicher freigeben", "clean"],
  ["restoretest", "Restore-Tests", "verify"], ["host", "Host-Sicherungen", "save"], ["update", "Updates", "update"],
];
const TL_TONES = [["save", "Sichern"], ["copy", "Kopieren"], ["verify", "Prüfen"], ["clean", "Aufräumen"], ["update", "Updates"], ["maint", "Wartung"]];

PAGES["/zeitplan"] = async (el, token) => {
  let data = null, day = 0; // 0 = today … 6
  // view: "one" = everything on a single timeline (overlaps stack), "rows" = one track per job
  let view = "one";
  // a proposal shown as preview: changes the user keeps ticked replace the current items
  let suggestion = null, picked = new Set();
  try { view = localStorage.getItem("pk95pb-tl-view") || "one"; } catch (e) { /* ignore */ }
  const dayStart = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime() / 1000; };
  const tone = Object.fromEntries(TL_GROUPS.map(([g, , t]) => [g, t]));
  // bars of one item on the chosen day: runs that start that day or reach into it
  const barsOf = (it, from, to) => (it.starts || []).map((s) => ({ s, e: s + Math.max(it.duration, 60) })).filter((b) => b.e > from && b.s < to);
  const draw = () => {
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
    const nowLine = isToday ? `<span class="tl-past" style="width:${pos(now)}%"></span><span class="tl-now" style="left:${pos(now)}%" title="Jetzt ${hmOf(now)}"></span>` : "";
    // ticks next to the "jetzt" label are hidden (not removed, the phone layout counts them)
    const nearPct = 80 / Math.max(300, (el.clientWidth || 800) - 64) * 100; // about the width of the label
    const near = (x) => isToday && Math.abs(x - pos(now)) < nearPct;
    const axis = () => hours.map((hr) => `<span class="tl-tick${near(hr / 24 * 100) ? " near" : ""}" style="left:${hr / 24 * 100}%">${String(hr).padStart(2, "0")}:00</span>`).join("") +
      `<span class="tl-tick end${near(100) ? " near" : ""}">24:00</span>` +
      (isToday ? `<span class="tl-now-tick" style="left:${pos(now)}%">jetzt ${hmOf(now)}</span>` : "");
    // when a job does not run on the chosen day: its next start
    const nextText = (it) => {
      const s = (it.starts || []).find((x) => x >= to);
      if (!s) return "in den nächsten Tagen nicht geplant";
      const d = new Date(s * 1000);
      return `an diesem Tag nicht – nächster Lauf ${DAY_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}. ${hmOf(s)}`;
    };
    // working hours of the chosen day as bands behind the bars; a night shift that started the
    // day before reaches into it
    const work = data.work || {};
    const hm = (x) => { const [h, m] = String(x || "0:0").split(":").map(Number); return h * 60 + m; };
    const shifts = !work.enabled ? [] : [dayStart(day - 1), from].filter((d) => (work.weekdays || []).includes((new Date(d * 1000).getDay() + 6) % 7 + 1))
      .map((d) => ({ s: d + hm(work.from) * 60, e: d + (hm(work.to) + (hm(work.to) < hm(work.from) ? 1440 : 0)) * 60 })).filter((w) => w.e > from && w.s < to);
    const grid = hours.map((h) => `<span class="tl-hour" style="left:${h / 24 * 100}%"></span>`).join("") +
      shifts.map((w) => `<span class="tl-work" style="left:${pos(w.s)}%;width:${pos(w.e) - pos(w.s)}%" title="Arbeitszeit ${esc(work.from)}–${esc(work.to)}"></span>`).join("");
    const atWork = bars.filter((b) => b.it.enabled && shifts.some((w) => b.s < w.e && b.e > w.s));
    const row = (it) => {
      const own = barsOf(it, from, to);
      const dur = it.estimated ? `geschätzt ${fmtSecs(it.duration)}` : `zuletzt ${fmtSecs(it.duration)}${it.typical && it.runs.length >= 3 && Math.abs(it.typical - it.duration) > 60 ? ` · üblich ${fmtSecs(it.typical)}` : ""}`;
      return `<div class="tl-row${it.enabled ? "" : " off"}" data-key="${esc(it.key)}">
        <button class="tl-label" type="button" data-open="${esc(it.key)}"><span class="tl-dot ${tone[it.group]}"></span><span class="grow" style="min-width:0"><b>${esc(it.title)}</b>
          <small>${esc(it.text || it.schedule)}${it.enabled ? "" : " · ausgeschaltet"} · ${esc(dur)}</small></span></button>
        <div class="tl-track">${grid}${nowLine}${own.map((b) => {
          const clash = clashAt.has(it.key + "@" + b.s);
          const tip = `${it.title}: ${b.s < from ? "seit Vortag " : ""}${hmOf(b.s)}–${hmOf(b.e)} (${it.estimated ? "geschätzt" : "dauerte zuletzt"} ${fmtSecs(it.duration)})${clash ? " – gleichzeitig mit einem anderen Job auf demselben Datastore" : ""}`;
          const w = pos(b.e) - pos(b.s);
          return `<button type="button" class="tl-bar ${tone[it.group]}${it.estimated ? " est" : ""}${clash ? " clash" : ""}${b.e <= now ? " past" : ""}" data-open="${esc(it.key)}" style="left:${pos(b.s)}%;width:${w}%" title="${esc(tip)}" aria-label="${esc(tip)}">${w > 7 ? `<span>${hmOf(Math.max(b.s, from))}</span>` : ""}</button>`;
        }).join("")}${own.length || !it.enabled ? "" : `<span class="tl-none"><span>${esc(nextText(it))}</span></span>`}</div></div>`;
    };
    const groups = TL_GROUPS.map(([g, label]) => {
      const list = items.filter((it) => it.group === g);
      return list.length ? `<div class="tl-group">${esc(label)}</div>${list.map(row).join("")}` : "";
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
      return `<div class="tl-one"><div class="tl-track tl-one-axis">${axis()}</div>
        <div class="tl-track tl-one-track" style="height:${h}px">${grid}${nowLine}${placed.map((p) => {
          const clash = clashAt.has(p.it.key + "@" + p.s);
          const tip = `${p.it.title}: ${p.s < from ? "seit Vortag " : ""}${hmOf(p.s)}–${hmOf(p.e)} (${p.it.estimated ? "geschätzt" : "dauerte zuletzt"} ${fmtSecs(p.it.duration)})${clash ? " – gleichzeitig mit einem anderen Job auf demselben Datastore" : ""}`;
          const top = p.lane * lane + 4;
          return `<button type="button" class="tl-bar ${tone[p.it.group]}${p.it.estimated ? " est" : ""}${clash ? " clash" : ""}${p.e <= now ? " past" : ""}" data-open="${esc(p.it.key)}" style="left:${p.x0}%;width:${p.x1 - p.x0}%;top:${top}px;bottom:auto;height:${lane - 8}px" title="${esc(tip)}" aria-label="${esc(tip)}">${p.inside ? `<span class="tl-in">${esc(p.label)}</span>` : ""}</button>
            ${p.inside ? "" : `<button type="button" class="tl-tag${clash ? " clash" : ""}${p.e <= now ? " past" : ""}" data-open="${esc(p.it.key)}" tabindex="-1" style="${p.right ? `left:calc(${p.x1}% + 7px);max-width:calc(${100 - p.x1}% - 7px)` : `right:calc(${100 - p.x0}% + 7px)`};top:${top}px">${esc(p.label)}</button>`}`;
        }).join("")}</div></div>`;
    };
    const tabs = Array.from({ length: 7 }, (_, n) => {
      const d = new Date(dayStart(n) * 1000);
      // phones show the weekday only, so all seven days fit
      const name = n === 0 ? "Heute" : n === 1 ? "Morgen" : `${DAY_SHORT[(d.getDay() + 6) % 7]}<span class="tl-date"> ${d.getDate()}.${d.getMonth() + 1}.</span>`;
      return `<button type="button" data-day="${n}" aria-pressed="${n === day}" aria-label="${n > 1 ? `${DAY_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}.` : name}">${name}</button>`;
    }).join("");
    const unplanned = data.items.filter((it) => it.problem);
    const proposal = suggestion ? `<div class="panel tl-proposal"><div class="panel-head"><div><div class="panel-title">Vorschlag – noch nicht gespeichert</div>
        <div class="muted small">Sicherungen, Kopien und Wechselplatten bleiben, wo sie sind. Aufräumen, Speicher freigeben und Prüfen rücken je Datastore dahinter – darunter siehst du den Plan, wie er dann aussieht.</div></div></div>
      <div class="rows">${suggestion.changes.map((c) => `<label class="row check tl-change"><input type="checkbox" data-pick="${esc(c.key)}" ${picked.has(c.key) ? "checked" : ""}>
        <span class="grow"><b>${esc(c.title)}</b>: ${esc(c.from)} → <b>${esc(c.to_text)}</b><small>${esc(c.reason)}</small></span></label>`).join("")}</div>
      ${suggestion.notes.length ? `<div class="mt">${callout("yellow", "Nicht alles passt", esc(suggestion.notes.join(" · ")))}</div>` : ""}
      <div class="flex mt" style="gap:8px;flex-wrap:wrap">${can("admin") ? `<button class="btn" type="button" data-apply ${picked.size ? "" : "disabled"}>${picked.size === 1 ? "1 Änderung übernehmen" : `${picked.size} Änderungen übernehmen`}</button>` : `<span class="small muted">Übernehmen kann ein Administrator.</span>`}
        <button class="btn gray" type="button" data-discard>Verwerfen</button></div></div>` : "";
    el.innerHTML = pageHead("Zeitplan", "Was wann läuft und wie lange es zuletzt gedauert hat. Ein Klick auf einen Eintrag zeigt die letzten Läufe" + (can("admin") ? " und ändert die Uhrzeit." : "."),
      (can("admin") ? `<button class="btn gray" type="button" data-work>${icon("clock")} Arbeitszeit</button>` : "") +
      `<button class="btn gray" type="button" data-suggest>${icon("sparkles")} Plan vorschlagen</button><button class="btn gray" type="button" data-reload>${icon("refresh")} Aktualisieren</button>`) +
      proposal +
      (data.errors.length ? `<div class="panel">${callout("yellow", "Nicht alles erreichbar", esc(data.errors.join(" · ")))}</div>` : "") +
      `<div class="panel flush"><div class="panel-head"><div class="flex" style="gap:8px;flex-wrap:wrap;min-width:0"><div class="seg tl-days" role="group" aria-label="Tag">${tabs}</div>
        <div class="seg" role="group" aria-label="Ansicht"><button type="button" data-view="one" aria-pressed="${view === "one"}">Eine Zeitleiste</button><button type="button" data-view="rows" aria-pressed="${view === "rows"}">Je Job</button></div></div>
        <div class="tl-legend">${TL_TONES.filter(([t]) => items.some((it) => tone[it.group] === t && (it.starts || []).length)).map(([t, l]) => `<span><span class="tl-dot ${t}"></span>${l}</span>`).join("")}${items.some((it) => it.estimated) ? `<span><span class="tl-dot est"></span>geschätzt</span>` : ""}${work.enabled ? `<span><span class="tl-dot work"></span>Arbeitszeit</span>` : ""}</div></div>
        ${clashes.length ? `<div style="padding:0 16px 12px">${callout("yellow", `${clashes.length} ${clashes.length === 1 ? "Überschneidung" : "Überschneidungen"} auf demselben Datastore`,
          `Das klappt, macht aber beides langsamer. Besser nacheinander legen.<ul class="tl-clashes">${clashes.slice(0, 8).map(({ a, b, store }) =>
            `<li><b>${esc(a.it.title)}</b> ${hmOf(a.s)}–${hmOf(a.e)} und <b>${esc(b.it.title)}</b> ${hmOf(b.s)}–${hmOf(b.e)} auf ${esc(storeName(store))}</li>`).join("")}</ul>`,
          suggestion ? "" : `<button class="btn sm" type="button" data-suggest>${icon("sparkles")} Plan vorschlagen</button>`)}</div>` : ""}
        ${atWork.length ? `<div style="padding:0 16px 12px">${callout("", `${atWork.length === 1 ? "1 Job läuft" : `${atWork.length} Jobs laufen`} in der Arbeitszeit (${esc(work.from)}–${esc(work.to)})`,
          `${atWork.slice(0, 8).map((b) => `<b>${esc(b.it.title)}</b> ${hmOf(b.s)}–${hmOf(b.e)}`).join(" · ")}. Sicherungen dürfen das, sie stören kaum; Aufräumen, Freigeben und Prüfen legt „Plan vorschlagen“ davor oder dahinter.`)}</div>` : ""}
        ${view === "one" ? (bars.length ? together() : `<div class="row muted" style="padding:0 16px 16px">An diesem Tag ist nichts geplant.</div>`) : `<div class="tl-scroll"><div class="tl">
          <div class="tl-row tl-axis"><span class="tl-label"></span><div class="tl-track">${axis()}</div></div>
          ${groups || `<div class="row muted">Nichts geplant.</div>`}
        </div></div>`}</div>` +
      (unplanned.length ? `<div class="panel"><div class="panel-head"><div class="panel-title">Nicht im Plan</div></div>${unplanned.map((it) => `<div class="small">${esc(it.title)}: ${esc(it.problem)}</div>`).join("")}</div>` : "");
    qsa("[data-day]", el).forEach((b) => b.onclick = () => { day = +b.dataset.day; draw(); });
    qsa("[data-view]", el).forEach((b) => b.onclick = () => {
      view = b.dataset.view;
      try { localStorage.setItem("pk95pb-tl-view", view); } catch (e) { /* ignore */ }
      draw();
    });
    qs("[data-reload]", el).onclick = async () => { await load(); draw(); };
    const wbtn = qs("[data-work]", el);
    if (wbtn) wbtn.onclick = () => workHoursDialog(work, async () => { await load(); if (token === pageToken) draw(); });
    // in the head and in the overlap note; the proposal appears at the top of the page
    qsa("[data-suggest]", el).forEach((sb) => sb.onclick = async (e) => {
      e.currentTarget.disabled = true;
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
      draw();
      qs(".tl-proposal", el)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
    qsa("[data-pick]", el).forEach((c) => c.onchange = () => { c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick); draw(); });
    const discard = qs("[data-discard]", el);
    if (discard) discard.onclick = () => { suggestion = null; picked = new Set(); draw(); };
    const apply = qs("[data-apply]", el);
    if (apply) apply.onclick = async () => {
      apply.disabled = true;
      const chosen = suggestion.changes.filter((c) => picked.has(c.key));
      const failed = [];
      for (const c of chosen) {
        try { await PUT("/api/zeitplan", { key: c.key, schedule: c.to }); }
        catch (err) { failed.push(`${c.title}: ${err.message}`); }
      }
      if (failed.length) toast(failed.join(" · "), "error");
      else toast(chosen.length === 1 ? `${chosen[0].title} läuft jetzt ${chosen[0].to_text}.` : `${chosen.length} Zeiten geändert.`);
      suggestion = null; picked = new Set();
      await load();
      if (token === pageToken) draw();
    };
    qsa("[data-open]", el).forEach((b) => b.onclick = () => timelineDialog(data.items.find((x) => x.key === b.dataset.open), async () => { await load(); if (token === pageToken) draw(); }));
  };
  const load = async () => { data = await GET("/api/zeitplan"); };
  el.innerHTML = pageHead("Zeitplan") + `<div class="panel flex"><span class="spinner"></span> Lade …</div>`;
  await loadConn();
  try { await load(); } catch (e) { if (token === pageToken) el.innerHTML = pageHead("Zeitplan") + `<div class="panel"><div class="form-error">${esc(e.message)}</div></div>`; return; }
  if (token === pageToken) draw();
};

// workHoursDialog sets the working hours the time plan keeps housekeeping out of.
function workHoursDialog(work, saved) {
  const days = work.weekdays || [1, 2, 3, 4, 5];
  const dlg = openDialog(`${dlgHead({ ic: "clock", title: "Arbeitszeit", text: "Wann bei euch gearbeitet wird. Der Zeitplan zeigt sie grau, und „Plan vorschlagen“ legt Aufräumen, Speicher freigeben und Prüfen außerhalb davon." })}
    <form class="dlg-body" data-form novalidate>
      <label class="check"><input type="checkbox" data-on ${work.enabled ? "checked" : ""}><span>Arbeitszeit bei der Planung berücksichtigen</span></label>
      <div class="flex" style="gap:12px;flex-wrap:wrap;align-items:center"><span class="small">von</span><input type="time" data-from value="${esc(work.from || "07:00")}" style="width:130px" aria-label="Beginn">
        <span class="small">bis</span><input type="time" data-to value="${esc(work.to || "18:00")}" style="width:130px" aria-label="Ende"></div>
      <div class="tl-wd" role="group" aria-label="Arbeitstage">${DAY_SHORT.map((d, i) => `<label class="check"><input type="checkbox" data-wd="${i + 1}" ${days.includes(i + 1) ? "checked" : ""}><span>${d}</span></label>`).join("")}</div>
      <div class="small muted" data-hint aria-live="polite"></div>
      <div class="small" data-err aria-live="polite"></div>
    </form>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Abbrechen</button><button class="btn" type="button" data-save>Speichern</button></div>`, "wide");
  qs("[data-form]", dlg).addEventListener("submit", (e) => e.preventDefault());
  // Over midnight is allowed (night shift), but easily the backup window entered by mistake:
  // say what it means and offer the other way round.
  const hint = () => {
    const from = qs("[data-from]", dlg), to = qs("[data-to]", dlg), a = from.value, b = to.value;
    const first = qsa("[data-wd]", dlg).findIndex((c) => c.checked);
    qs("[data-err]", dlg).textContent = "";
    qs("[data-hint]", dlg).innerHTML = !a || !b || b >= a ? "" : `Geht über Mitternacht${first < 0 ? "" : `, zum Beispiel ${DAY_SHORT[first]} ${esc(a)} bis ${DAY_SHORT[(first + 1) % 7]} ${esc(b)}`}. Aufräumen, Speicher freigeben und Prüfen kommen dann tagsüber dran, zwischen ${esc(b)} und ${esc(a)} Uhr. <button class="link-btn" type="button" data-swap>Andersherum gemeint? Zeiten tauschen</button>`;
    const swap = qs("[data-swap]", dlg);
    if (swap) swap.onclick = () => { from.value = b; to.value = a; hint(); from.focus(); };
  };
  qsa("input", dlg).forEach((i) => i.addEventListener("input", hint));
  hint();
  qs("[data-save]", dlg).onclick = async () => {
    const btn = qs("[data-save]", dlg);
    btn.disabled = true;
    try {
      await PUT("/api/zeitplan/arbeitszeit", { enabled: qs("[data-on]", dlg).checked, from: qs("[data-from]", dlg).value, to: qs("[data-to]", dlg).value,
        weekdays: qsa("[data-wd]", dlg).filter((c) => c.checked).map((c) => +c.dataset.wd) });
      toast("Arbeitszeit gespeichert.");
      dlg.close();
      saved();
    } catch (e) { btn.disabled = false; qs("[data-err]", dlg).innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
  };
}

// timelineDialog shows the last runs of a planned job; administrators change its time (weekdays
// and time, or a Proxmox calendar event), with the next runs as a preview.
function timelineDialog(it, saved) {
  if (!it) return;
  const runs = (it.runs || []).slice().reverse();
  const edit = it.editable && can("admin");
  const simple = it.simple || null;
  const dlg = openDialog(`${dlgHead({ ic: "clock", title: esc(it.title), text: `${esc(it.sub)} · ${esc(it.text || it.schedule)}` })}
    <form class="dlg-body" data-form novalidate>
      <div class="small">${it.estimated ? `Noch kein Lauf bekannt – im Plan mit geschätzten ${fmtSecs(it.duration)} eingezeichnet.`
        : `Der letzte Lauf dauerte <b>${fmtSecs(it.duration)}</b>${it.typical && runs.length >= 3 ? `, üblich sind ${fmtSecs(it.typical)} (Mittel der letzten ${runs.length} Läufe)` : ""}.`}</div>
      ${runs.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Start</th><th>Ende</th><th class="num">Dauer</th><th>Ergebnis</th></tr></thead><tbody>
        ${runs.map((r) => `<tr><td data-l="Start">${fmtTime(r.start)}</td><td data-l="Ende">${fmtTime(r.end)}</td><td data-l="Dauer" class="num">${fmtDur(r.start, r.end)}</td>
          <td data-l="Ergebnis">${pill(r.status === "ok" ? "OK" : r.status === "warning" ? "Hinweise" : "Fehler", r.status === "ok" ? "green" : r.status === "warning" ? "amber" : "rose")}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${edit ? `<fieldset class="tl-edit"><legend>Uhrzeit ändern</legend>
        <div data-simple ${simple ? "" : "hidden"}><div class="flex" style="gap:12px;flex-wrap:wrap;align-items:center">
          <input type="time" data-time value="${esc(simple ? simple.time : "02:00")}" style="width:130px" aria-label="Uhrzeit">
          <div class="tl-wd" role="group" aria-label="Wochentage">${DAY_SHORT.map((d, i) => `<label class="check"><input type="checkbox" data-wd="${i + 1}" ${!simple || simple.weekdays.includes(i + 1) ? "checked" : ""}><span>${d}</span></label>`).join("")}</div></div></div>
        <div data-cal ${simple ? "hidden" : ""}><input type="text" class="mono" data-spec value="${esc(it.schedule)}" aria-label="Zeitplan im Proxmox-Format" spellcheck="false">
          <div class="hint small muted" style="margin-top:6px">Proxmox-Format, z. B. <code>mon..fri 21:00</code>, <code>sat 04:00</code> oder <code>*-*-01 03:00</code>.</div></div>
        <button class="link-btn small" type="button" data-mode>${simple ? "Eigener Zeitplan im Proxmox-Format" : "Einfach: Uhrzeit und Wochentage"}</button>
        <div class="small" data-preview aria-live="polite"></div></fieldset>`
      : it.editable ? "" : `<div class="small muted">Diese Zeit wird auf ihrer eigenen Seite eingestellt.</div>`}
    </form>
    <div class="dlg-foot"><a class="btn gray" href="${esc(it.link)}" data-go data-close>Zur Seite</a><span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button>${edit ? `<button class="btn" type="button" data-save>Speichern</button>` : ""}</div>`, "wide");
  if (!edit) return;
  let mode = simple ? "simple" : "cal";
  const body = () => mode === "simple"
    ? { key: it.key, time: qs("[data-time]", dlg).value, weekdays: qsa("[data-wd]", dlg).filter((c) => c.checked).map((c) => +c.dataset.wd) }
    : { key: it.key, schedule: qs("[data-spec]", dlg).value };
  let seq = 0;
  const preview = async () => {
    const b = body(), my = ++seq, box = qs("[data-preview]", dlg);
    const q = b.schedule !== undefined ? `schedule=${enc(b.schedule)}` : `time=${enc(b.time)}&weekdays=${b.weekdays.join(",")}`;
    try {
      const r = await GET(`/api/zeitplan/preview?${q}`);
      if (my === seq) box.innerHTML = `<b>${esc(r.text)}</b> – nächste Läufe: ${r.next.map((t) => { const d = new Date(t * 1000); return `${DAY_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}. ${hmOf(t)}`; }).join(", ") || "keine"}`;
    } catch (e) { if (my === seq) box.innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
  };
  qs("[data-mode]", dlg).onclick = () => {
    mode = mode === "simple" ? "cal" : "simple";
    qs("[data-simple]", dlg).hidden = mode !== "simple";
    qs("[data-cal]", dlg).hidden = mode !== "cal";
    qs("[data-mode]", dlg).textContent = mode === "simple" ? "Eigener Zeitplan im Proxmox-Format" : "Einfach: Uhrzeit und Wochentage";
    preview();
  };
  qs("[data-form]", dlg).addEventListener("input", preview);
  qs("[data-form]", dlg).addEventListener("submit", (e) => e.preventDefault());
  preview();
  qs("[data-save]", dlg).onclick = async () => {
    const btn = qs("[data-save]", dlg);
    btn.disabled = true;
    try {
      const r = await PUT("/api/zeitplan", body());
      toast(`${it.title} läuft jetzt ${r.text}.`);
      dlg.close();
      saved();
    } catch (e) { btn.disabled = false; qs("[data-preview]", dlg).innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
  };
}

PAGES["/jobs"] = async (el, token) => {
  await loadConn();
  if (!state.clusters.length) {
    el.innerHTML = pageHead("Sicherungsjobs") + empty("Kein Proxmox VE verbunden", "Sicherungsjobs laufen in Proxmox VE. Zuerst eine Verbindung eintragen.", `<a class="btn" href="/proxmox-ve" data-go>Proxmox VE</a>`, "calendar");
    return;
  }
  const draw = async () => {
    const all = await Promise.all(state.clusters.map(async (c) => {
      try {
        const [r, mail] = await Promise.all([GET(`/api/pve/${c.id}/jobs`), GET(`/api/pve/${c.id}/mail`).catch(() => null)]);
        return { c, r, mail };
      } catch (e) { return { c, err: e.message }; }
    }));
    if (token !== pageToken) return;
    el.innerHTML = pageHead("Sicherungsjobs", "Zeitgesteuerte Sicherungen in Proxmox VE (Rechenzentrum → Backup). Ziel ist ein Backup-Speicher, z. B. ein Datastore dieser Appliance.") +
      all.map(({ c, r, err, mail }) => `<div class="panel flush"><div class="panel-head"><div class="panel-title">${esc(c.name)}</div><div class="actions"><button class="btn" type="button" data-add="${c.id}">${icon("plus")} Job anlegen</button></div></div>
        ${mail && r && r.jobs.length ? mailStrip(c, mail) : ""}
        ${err ? `<div class="flush-pad">${err.includes("fehlen Rechte") ? permCallout(c, (err.match(/\(([^)]*)\)/) || ["", ""])[1].split(", ").filter(Boolean)) : callout("red", "Nicht erreichbar", esc(err))}</div>` : r.jobs.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Job</th><th>Zeitplan</th><th>Was</th><th>Ziel</th><th>Aufbewahrung</th><th></th></tr></thead><tbody>
        ${r.jobs.map((j) => { const names = Object.fromEntries(r.guests.map((g) => [String(g.vmid), g.name])); const ids = (j.vmid || j.exclude || "").split(",").filter(Boolean);
          return `<tr class="${j.enabled === 0 ? "off" : ""}"><td data-l="Job"><div class="t-main">${esc(j.comment || j.id)} ${j.enabled === 0 ? pill("aus") : ""}</div><div class="t-sub mono">${esc(j.id)}</div></td>
          <td data-l="Zeitplan"><span class="mono">${esc(j.schedule)}</span>${j["next-run"] ? `<div class="t-sub">nächster: ${fmtTime(j["next-run"])}</div>` : ""}</td>
          <td data-l="Was" class="small">${j.all ? (j.exclude ? "alle außer " + ids.map((i) => `${i} ${esc(names[i] || "")}`).join(", ") : "alle VMs & Container") : ids.map((i) => `${i} ${esc(names[i] || "")}`).join(", ")}${j.node ? `<div class="t-sub">nur Knoten ${esc(j.node)}</div>` : ""}${(j.test_guests || []).length ? `<div class="t-sub" title="Stehen gelassene Kopien aus Restore-Tests – die Appliance nimmt sie aus und trägt sie wieder aus, wenn sie gelöscht werden.">ohne Test-Gäste ${j.test_guests.map(esc).join(", ")}</div>` : ""}</td>
          <td data-l="Ziel"><b>${esc(j.storage)}</b><div class="t-sub">${esc({ snapshot: "Snapshot", suspend: "Anhalten", stop: "Stopp" }[j.mode] || j.mode || "Snapshot")}</div></td>
          <td data-l="Aufbewahrung" class="small">${esc((j["prune-backups"] || "").replace(/keep-/g, "").replace(/,/g, ", ")) || '<span class="muted">vom Speicher</span>'}</td>
          <td class="act"><div class="row-actions"><button class="btn gray sm" type="button" data-run="${c.id}|${esc(j.id)}">${icon("play")} Jetzt</button>
            <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${c.id}|${esc(j.id)}">${icon("pencil")}</button>
            <button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${c.id}|${esc(j.id)}">${icon("trash")}</button></div></td></tr>`; }).join("")}</tbody></table></div>` :
          `<div class="flush-pad">${empty("Noch kein Sicherungsjob", "Zum Beispiel jede Nacht um 21:00 alle VMs auf den Backup-Server.", "", "calendar")}</div>`}</div>`).join("");
    bindPveMail(el, draw);
    bindCopy(el);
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
      if (await confirmDialog({ title: `Sicherungsjob ${f.job.comment || f.jid} löschen?`, text: "Vorhandene Sicherungen bleiben erhalten.", button: "Löschen" }))
        run(b, async () => { await DEL(`/api/pve/${f.x.c.id}/jobs/${enc(f.jid)}`); await draw(); }, "Gelöscht.");
    });
  };
  el.innerHTML = pageHead("Sicherungsjobs", "Lade …");
  await draw();
};

// guestPick: choose VMs and containers from a list with search and filter. guestPickHTML() goes into a
// dialog as the html field "vmids"; guestPick() runs it: set(rows, missing) shows { vmid, name, type, sub },
// note(text) shows a text instead, value() is "100,101". Chosen guests the rows do not contain stay
// chosen and are listed at the end with the text missing. onPick runs after each change by hand.
const guestPickHTML = (search = "Name, ID oder Knoten") => `<span class="fl">VMs & Container <span class="muted small" data-gcount></span></span>
    <div class="guest-tools"><input type="search" data-gsearch placeholder="Suchen: ${search}" aria-label="VMs und Container suchen" autocomplete="off">
      <div class="seg" role="group" aria-label="Art">${[["", "Alle"], ["qemu", "VMs"], ["lxc", "Container"], ["sel", "Ausgewählt"]].map(([k, l]) => `<button type="button" data-gtype="${k}" aria-pressed="${k === ""}">${l}</button>`).join("")}</div>
      <button class="btn gray sm" type="button" data-gall title="Alle angezeigten auswählen">Alle an</button><button class="btn gray sm" type="button" data-gnone title="Alle angezeigten abwählen">Alle aus</button></div>
    <div class="hint" data-ghint hidden></div>
    <div class="section guest-list" style="max-height:240px;overflow:auto;gap:6px" data-glist></div><span class="err" hidden></span>`;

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
    const empty = qs("[data-gempty]", list);
    if (empty) empty.hidden = shown > 0;
    qs("[data-gcount]", d).textContent = rows.length ? `· ${chosen.size} von ${rows.length} gewählt` : chosen.size ? `· ${chosen.size} gewählt` : "";
  };
  const mark = (row, on) => { qs("input", row).checked = on; on ? chosen.add(row.dataset.vm) : chosen.delete(row.dataset.vm); };
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
  qsa("[data-gtype]", d).forEach((b) => b.onclick = () => { gtype = b.dataset.gtype; qsa("[data-gtype]", d).forEach((x) => x.setAttribute("aria-pressed", x === b)); filter(); });
  const setShown = (on) => { rows.filter((row) => !row.hidden).forEach((row) => mark(row, on)); filter(); onPick(); };
  qs("[data-gall]", d).onclick = () => setShown(true);
  qs("[data-gnone]", d).onclick = () => setShown(false);
  return {
    value: () => [...chosen].sort((a, b) => a - b).join(","),
    has: (id) => chosen.has(String(id)),
    note: (text) => { rows = []; list.innerHTML = `<div class="muted small">${esc(text)}</div>`; hint.hidden = true; filter(); },
    set: (guests, missing, hintText = "") => {
      const seen = new Set(guests.map((g) => String(g.vmid)));
      const all = guests.concat([...chosen].filter((id) => !seen.has(id)).map((id) => ({ vmid: id, name: "", sub: missing })));
      list.innerHTML = all.map((g) => `<label class="check" data-vm="${esc(g.vmid)}" data-g="${esc((g.vmid + " " + g.name + " " + g.sub + " " + (g.type === "lxc" ? "ct container" : g.type ? "vm" : "")).toLowerCase())}" data-gt="${g.type === "lxc" ? "lxc" : g.type ? "qemu" : ""}"><input type="checkbox" class="plain" ${chosen.has(String(g.vmid)) ? "checked" : ""}><span>${esc(g.vmid)} ${esc(g.name)} <span class="muted small">${[g.type ? guestKind(g.type) : "", g.sub].filter(Boolean).map(esc).join(" · ")}</span></span></label>`).join("") + `<div class="muted small" data-gempty hidden>Nichts gefunden.</div>`;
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
    title: edit ? "Sicherungsjob bearbeiten" : `Sicherungsjob in ${c.name}`, ic: "calendar",
    fields: [
      { name: "comment", label: "Beschreibung", value: j?.comment || "", wide: true, placeholder: "Jede Nacht alles" },
      { name: "schedule", label: "Zeitplan", value: j?.schedule || "21:00", required: true, mono: true, hint: "z. B. 21:00 · mon..fri 22:30 · sat 02:00 · */4:00" },
      { name: "storage", label: "Ziel", type: "select", value: j?.storage, options: targets.map((s) => [s.storage, `${s.storage} (${s.type === "pbs" ? "Backup-Server" : s.type})`]) },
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
      qsa('[name="selection"]', d).forEach((x2) => x2.onchange = show);
      show();
      pick = guestPick(d, j?.vmid || j?.exclude);
      pick.set(guests.map((g) => ({ vmid: g.vmid, name: g.name, type: g.type, sub: g.node })), "gibt es nicht mehr");
    },
    submit: async (v, d) => {
      v.vmids = pick.value();
      if (edit) await PUT(`/api/pve/${c.id}/jobs/${enc(j.id)}`, v); else await POST(`/api/pve/${c.id}/jobs`, v);
      toast("Gespeichert."); done();
    },
  });
}

// ---------- Proxmox-VE-Hosts ----------
// Proxmox VE does not back up its own nodes: the appliance logs in over SSH and runs
// proxmox-backup-client there with the login of the PVE storage (see core/hostbackup.go).
const sshAddCmd = (key) => `mkdir -p /root/.ssh && grep -qxF '${key}' /root/.ssh/authorized_keys 2>/dev/null || echo '${key}' >> /root/.ssh/authorized_keys`;
const hostTarget = (t) => t ? `${esc(t.storage)} <span class="muted">→ ${t.server_name ? esc(t.server_name) : esc(t.server)} / ${esc(t.datastore)}${t.ns ? " / " + esc(t.ns) : ""}</span>` : '<span class="muted">kein Ziel</span>';

function hostState(n, enabled) {
  if (n.running) return pill("läuft …", "blue", true, true);
  if (!n.online) return pill("offline");
  if (n.state.last_error) return pill("Fehler", "rose", true);
  if (!n.state.last_ok) return enabled ? pill("noch nie", "amber") : pill("aus");
  if (Date.now() / 1000 - n.state.last_ok > 2 * 86400 && enabled) return pill("veraltet", "amber", true);
  return pill("OK", "green", true);
}

PAGES["/hosts"] = async (el, token) => {
  await loadConn();
  const p = new URLSearchParams(location.search);
  if (p.get("node")) return hostDetail(el, token, p.get("cluster"), p.get("node"));
  const head = pageHead("Proxmox-VE-Hosts", "Proxmox VE sichert seine Knoten nicht selbst. Die Appliance sichert jede Nacht /etc samt /etc/pve, /root und alles für den Neuaufbau (Netzwerk, Platten, Pools, Pakete) auf den Backup-Server – von dort wandert es mit auf die Wechselplatten.");
  if (!state.clusters.length) { el.innerHTML = head + empty("Kein Proxmox VE verbunden", "Zuerst eine Verbindung eintragen.", `<a class="btn" href="/proxmox-ve" data-go>Proxmox VE</a>`, "server"); return; }
  el.innerHTML = head + `<div class="panel"><div class="row flex"><span class="spinner"></span> Lade …</div></div>`;
  let data = null;
  const checked = new Map(); // "cluster|node" → result of the SSH check on this page
  const draw = async () => {
    const r = await GET("/api/hostbackup");
    if (token !== pageToken) return;
    data = r;
    el.innerHTML = head + r.clusters.map((v) => hostPanel(v, r.ssh_key, checked)).join("");
    bindCopy(el);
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
    qsa("[data-hopen]", el).forEach((row) => row.onclick = (e) => {
      if (e.target.closest("button, a")) return;
      go(`/hosts?cluster=${enc(row.dataset.hc)}&node=${enc(row.dataset.hopen)}`);
    });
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

// hostSSHPanel: only the SSH access is set up, no host backup.
function hostSSHPanel(v, checked) {
  const admin = can("admin");
  return `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">${esc(v.cluster_name)}</div><div class="muted small">Nur SSH-Zugang, für die Dienstprüfung in Containern bei Restore-Tests · keine Host-Sicherung</div></div>
      ${admin ? `<div class="actions"><button class="btn gray" type="button" data-hsetup="${esc(v.cluster)}">${icon("plus")} Host-Sicherung einrichten</button><button class="btn gray" type="button" data-hssh="${esc(v.cluster)}">${icon("cog")} SSH-Zugang</button></div>` : ""}</div>
    <div class="table-wrap"><table class="resp"><thead><tr><th>Knoten</th><th>SSH-Adresse</th><th>SSH-Zugang</th><th></th></tr></thead><tbody>
    ${v.nodes.map((n) => { const s = checked.get(v.cluster + "|" + n.node); return `<tr><td data-l="Knoten"><div class="t-main">${icon("server", "sm")} ${esc(n.node)}</div></td>
      <td data-l="SSH-Adresse" class="mono small">${esc(n.addr || "keine Adresse")}</td>
      <td data-l="SSH-Zugang">${!n.online ? pill("Knoten aus", "amber") : s ? `${pill(s.ok ? "Funktioniert" : "Fehler", s.ok ? "green" : "rose")}${s.ok ? "" : `<div class="t-sub bad">${esc(s.text)}</div>`}` : '<span class="muted small">noch nicht geprüft</span>'}</td>
      <td class="act">${admin ? `<button class="btn gray sm" type="button" data-hcheck="${esc(v.cluster)}|${esc(n.node)}">${icon("terminal")} SSH prüfen</button>` : ""}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
}

function hostPanel(v, key, checked) {
  if (v.ssh_only && !v.error) return hostSSHPanel(v, checked);
  const c = v.conf, t = v.target;
  const admin = can("admin"), op = can("operator");
  const head = `<div class="panel-head"><div><div class="panel-title">${esc(v.cluster_name)}</div>
      ${v.configured || c.enabled ? `<div class="muted small">${c.enabled ? `Täglich um ${esc(c.time)} · nächste ${fmtTime(v.next, true)}` : "Ausgeschaltet"} · ${hostTarget(t)} · ${c.keep} Stände je Knoten</div>` : ""}</div>
    <div class="actions">${op && c.enabled && v.nodes.length ? `<button class="btn gray" type="button" data-hrun="${esc(v.cluster)}|">${icon("play")} Alle jetzt sichern</button>` : ""}
      ${admin && (v.configured || c.enabled) ? `<button class="btn gray" type="button" data-hsetup="${esc(v.cluster)}">${icon("cog")} Einstellungen</button>` : ""}</div></div>`;
  if (v.error) return `<div class="panel">${head}${callout("red", "Nicht erreichbar", esc(v.error))}</div>`;
  if (!v.configured && !c.enabled) {
    return `<div class="panel">${head}${empty("Host-Sicherung noch nicht eingerichtet", `Die Appliance meldet sich dafür per SSH als root an den Knoten an und schreibt mit dem Zugang des Speichers ${t ? `„${esc(t.storage)}“` : ""} von Proxmox VE – ein vorhandener Schlüssel verschlüsselt auch diese Sicherung. Kein Kennwort verlässt den Knoten.`,
      admin ? `<div class="flex" style="justify-content:center"><button class="btn" type="button" data-hsetup="${esc(v.cluster)}">Host-Sicherung einrichten</button><button class="btn gray" type="button" data-hssh="${esc(v.cluster)}">Nur SSH-Zugang einrichten</button></div>
        <p>Der SSH-Zugang allein reicht, damit Restore-Tests auch die Dienste in Containern prüfen.</p>` : "", "server")}</div>`;
  }
  const notes = [];
  if (t && !t.server_id) notes.push(callout("yellow", "Ziel unbekannt", `Der Speicher „${esc(t.storage)}“ zeigt auf ${esc(t.server)}, den die Appliance nicht kennt. Die Sicherung läuft trotzdem; Stände und Aufräumen gibt es hier erst, wenn der Backup-Server unter „Backup-Server“ eingetragen ist.`));
  if (t && !t.encrypted && c.enabled) notes.push(callout("yellow", "Unverschlüsselt", `/etc/pve/priv enthält Kennwörter und Schlüssel von Proxmox VE. Sie liegen damit lesbar auf dem Backup-Server und den Wechselplatten. Für „${esc(t.storage)}“ unter <a href="/verschluesselung" data-go>Verschlüsselung</a> einen Schlüssel einschalten – die nächste Host-Sicherung nutzt ihn.`));
  const sshFail = v.nodes.filter((n) => /SSH|Hostschlüssel|authenticate/i.test(n.state.last_error || ""));
  if (sshFail.length) notes.push(callout("red", `SSH-Zugang zu ${sshFail.map((n) => n.node).join(", ")} fehlt`, `Auf ${sshFail.length === 1 ? "dem Knoten" : "jedem dieser Knoten"} in der Shell ausführen, danach „SSH prüfen“:${codeBlock(sshAddCmd(key))}`));
  const rows = v.nodes.map((n) => {
    const last = n.snapshots[0];
    return `<tr style="cursor:pointer" data-hopen="${esc(n.node)}" data-hc="${esc(v.cluster)}">
      <td data-l="Knoten"><div class="t-main">${icon("server", "sm")} ${esc(n.node)}</div><div class="t-sub mono">${esc(n.addr || "keine Adresse")}${n.addr && n.addr !== n.detected && n.detected ? ` <span class="muted">(Cluster: ${esc(n.detected)})</span>` : ""}</div></td>
      <td data-l="Letzte Sicherung">${n.state.last_ok ? `<div>${esc(fmtAgo(n.state.last_ok))}</div><div class="t-sub">${fmtTime(n.state.last_ok, true)}${n.state.duration ? " · " + n.state.duration + " s" : ""}</div>` : '<span class="muted">—</span>'}
        ${n.state.last_error ? `<div class="t-sub bad">${esc(n.state.last_error)}</div>` : ""}</td>
      <td data-l="Stände" class="small">${n.snapshots.length ? `${n.snapshots.length} ${n.snapshots.length === 1 ? "Stand" : "Stände"}<div class="t-sub">neuester ${fmtBytes(last.size)}${last.encrypted ? " · verschlüsselt" : ""}</div>` : '<span class="muted">keine</span>'}</td>
      <td data-l="Status">${hostState(n, c.enabled)}</td>
      <td class="act"><div class="row-actions">
        ${admin ? `<button class="btn gray sm" type="button" data-hcheck="${esc(v.cluster)}|${esc(n.node)}" title="Anmeldung per SSH und alles Nötige auf dem Knoten prüfen">${icon("terminal")} SSH prüfen</button>` : ""}
        ${op && n.online && !n.running ? `<button class="btn gray sm" type="button" data-hrun="${esc(v.cluster)}|${esc(n.node)}">${icon("play")} Jetzt</button>` : ""}
        <a class="ib" href="/hosts?cluster=${enc(v.cluster)}&node=${enc(n.node)}" data-go title="Stände und Dateien" aria-label="Stände und Dateien von ${esc(n.node)}">${icon("arrow-right")}</a></div></td></tr>`;
  }).join("");
  return `<div class="panel flush">${head}${notes.length ? `<div style="padding:0 16px 12px;display:grid;gap:10px">${notes.join("")}</div>` : ""}
    <div class="table-wrap"><table class="resp"><thead><tr><th>Knoten</th><th>Letzte Sicherung</th><th>Stände</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// The SSH part of both forms: the command for the nodes and their addresses.
const hostSSHFields = (v, key) => [
  { type: "html", name: "sshsep", wide: true, html: `<div class="section-title" style="margin-top:6px">SSH-Zugang zu den Knoten</div>
    <div class="hint">Auf jedem Knoten einmal in der Shell ausführen (Rechenzentrum → Knoten → Shell). Der Hostschlüssel wird beim ersten Kontakt gemerkt.</div>${codeBlock(sshAddCmd(key))}` },
  ...v.nodes.map((n) => ({ name: "addr_" + n.node, label: `SSH-Adresse von ${n.node}`, value: (v.conf.addrs || {})[n.node] || "", mono: true, wide: true, placeholder: n.detected || "Adresse oder Name", hint: n.detected ? `Leer = ${n.detected} (Adresse im Cluster)` : "" })),
];
const hostAddrValues = (v, vals) => Object.fromEntries(v.nodes.filter((n) => vals["addr_" + n.node]).map((n) => [n.node, vals["addr_" + n.node]]));

// hostSSHForm sets up only the SSH access; an existing host backup keeps its settings.
function hostSSHForm(v, key, checked, done) {
  const c = v.conf;
  formDialog({
    title: `SSH-Zugang zu ${v.cluster_name}`, ic: "terminal", button: "Speichern und prüfen",
    text: "Damit Restore-Tests nachsehen können, ob die Dienste in einem Container laufen. Die Appliance meldet sich dafür als root an den Knoten an. Eine Host-Sicherung wird nicht eingerichtet.",
    fields: [...hostSSHFields(v, key), { name: "port", label: "SSH-Port", type: "number", min: 1, value: c.port || 22 }],
    onMount: (d) => bindCopy(d),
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
    title: `Host-Sicherung für ${v.cluster_name}`, ic: "server", grid: "cols-3",
    text: "Jede Nacht meldet sich die Appliance per SSH als root an jedem Knoten an und ruft dort proxmox-backup-client auf – mit dem Zugang, den Proxmox VE für den gewählten Speicher hat.",
    fields: [
      { name: "enabled", label: "Host-Sicherung einschalten", type: "checkbox", value: v.configured && !v.ssh_only ? c.enabled : true, wide: true },
      { name: "storage", label: "Ziel (Speicher in Proxmox VE)", type: "select", value: c.storage, wide: true,
        options: storages.length ? storages.map((s) => [s.storage, `${s.storage} – ${s.server_name || s.server} / ${s.datastore}${s.ns ? " / " + s.ns : ""}${s.encrypted ? " · verschlüsselt" : ""}`]) : [["", "kein Backup-Server-Speicher in Proxmox VE"]],
        hint: "Am besten derselbe Speicher wie für die Gäste: dann gehen die Host-Sicherungen mit auf die Wechselplatten." },
      { name: "time", label: "Täglich um", value: c.time, mono: true, placeholder: "02:30" },
      { name: "keep", label: "Stände je Knoten", type: "number", min: 1, value: c.keep, hint: "Ältere löscht die Appliance." },
      { name: "port", label: "SSH-Port", type: "number", min: 1, value: c.port || 22, hint: "Als root – nur root liest /etc/pve/priv." },
      ...hostSSHFields(v, key),
    ],
    onMount: (d) => bindCopy(d),
    submit: async (vals) => {
      await PUT(`/api/hostbackup/${enc(v.cluster)}`, { enabled: !!vals.enabled, storage: vals.storage, time: vals.time, keep: Number(vals.keep) || 0, port: Number(vals.port) || 22, user: "root", addrs: hostAddrValues(v, vals) });
      toast(vals.enabled && !c.enabled ? "Eingeschaltet – die erste Sicherung läuft gleich." : "Gespeichert.");
      done();
    },
  });
}

async function hostDetail(el, token, clusterID, node) {
  if (token === pageToken) drawTitle(`Host ${node}`);
  el.innerHTML = pageHead(`Host ${esc(node)}`, "Lade …", "", ["/hosts", "Alle Hosts"]);
  const r = await GET("/api/hostbackup");
  if (token !== pageToken) return;
  const v = r.clusters.find((x) => x.cluster === clusterID);
  const n = v && v.nodes.find((x) => x.node === node);
  if (!n) { el.innerHTML = pageHead(`Host ${esc(node)}`, "", "", ["/hosts", "Alle Hosts"]) + empty("Knoten nicht gefunden", "", "", "server"); return; }
  const t = v.target;
  let sel = n.snapshots[0]?.time || null, browse = null;
  const queryAt = (tm) => `cluster=${enc(v.cluster)}&pbs=${enc(t.server_id)}&store=${enc(t.datastore)}&storage=${enc(t.storage)}&type=host&bid=${enc(node)}&time=${tm}`;
  const ver = {
    times: () => n.snapshots.map((s) => s.time), queryAt,
    pick: (tm) => { const x = qs(`[name="snap"][value="${tm}"]`, el); if (x) { x.checked = true; sel = tm; drawRight(); } },
  };
  el.innerHTML = pageHead(`Host ${esc(node)}`, `${esc(v.cluster_name)} · ${hostTarget(t)}`,
    can("operator") && n.online ? `<button class="btn gray" type="button" data-hrun>${icon("play")} Jetzt sichern</button>` : "", ["/hosts", "Alle Hosts"]) +
    (n.state.last_error ? callout("red", "Letzte Sicherung fehlgeschlagen", esc(n.state.last_error)) : "") +
    `<div class="grid grid-restore">
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Stände</div></div>
        ${!t || !t.server_id ? `<div class="flush-pad">${empty("Stände hier nicht sichtbar", "Der Backup-Server des Ziels ist nicht unter „Backup-Server“ eingetragen.", "", "database")}</div>` :
        `<div class="rows" style="max-height:62vh;overflow:auto">${n.snapshots.map((s, i) => `
          <label class="row snap-row"><input type="radio" name="snap" value="${s.time}" ${i === 0 ? "checked" : ""} style="accent-color:var(--c600)">
            <div class="grow"><div class="title"><b>${fmtTime(s.time, true)}</b>${i === 0 ? pill("neueste", "blue") : ""}${s.protected ? pill("geschützt", "blue") : ""}${s.encrypted ? pill("verschlüsselt", "green") : ""}</div>
              <div class="t-sub">${fmtAgo(s.time)} · ${fmtBytes(s.size)}</div></div></label>`).join("") || `<div class="row muted">Noch keine Sicherung.</div>`}</div>`}</div>
      <div data-right></div></div>`;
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
      <div class="panel"><div class="panel-head"><div class="panel-title">Knoten neu aufbauen</div></div>
        <ol class="small" style="margin:0 0 12px;padding-left:20px;line-height:1.6">
          <li>Proxmox VE in derselben Version (Systeminfo → pveversion.txt) mit gleichem Namen und gleicher IP installieren.</li>
          <li>/etc/network/interfaces und /etc/hosts übernehmen, ZFS-Pools mit <span class="mono">zpool import -f</span> einbinden.</li>
          <li>Einzelner Knoten: Gäste aus /etc/pve/qemu-server und /etc/pve/lxc zurückkopieren, storage.cfg übernehmen. Im Cluster: mit <span class="mono">pvecm add</span> wieder aufnehmen – /etc/pve kommt von den anderen Knoten.</li>
          <li>Ganzer Cluster verloren: config.db aus Systeminfo nach /var/lib/pve-cluster/ (bei gestopptem pve-cluster).</li></ol>
        ${t ? `<div class="hint" style="margin-bottom:6px">Alles auf einmal zurückholen – auf einem anderen Knoten des Clusters (er kennt Kennwort${t.encrypted ? " und Schlüssel" : ""}):</div>${codeBlock(cmds)}
        ${t.encrypted ? `<p class="muted small">Auf einem neu installierten Knoten fehlt der Schlüssel: Datei oder Papierschlüssel unter <a href="/verschluesselung" data-go>Verschlüsselung</a>.</p>` : ""}` : ""}</div>`;
    bindCopy(right);
    // A wanted folder keeps the page from scrolling down to the browser.
    if (sel && t && t.server_id && can("admin")) browse = fileBrowser(qs("[data-browser]", right), queryAt(sel), null, "host", browse || { stack: [{ name: "Host", path: "" }] }, sel, ver, "Dateien");
    else qs("[data-browser]", right).innerHTML = can("admin") ? "" : `<div class="panel">${callout("", "Nur für Administratoren", "Host-Sicherungen enthalten Kennwörter von Proxmox VE.")}</div>`;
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
  if (v.running) return pill("läuft …", "blue", true, true);
  if (v.state.last_error) return pill("Fehler", "rose", true);
  if (!v.enabled) return pill("aus");
  if (!v.state.last_ok) return pill("noch nie", "amber");
  if (Date.now() / 1000 - v.state.last_ok > 2 * 86400) return pill("veraltet", "amber", true);
  return pill("OK", "green", true);
}

PAGES["/linux-server"] = async (el, token) => {
  await loadConn();
  const p = new URLSearchParams(location.search);
  if (p.get("id")) return linuxDetail(el, token, p.get("id"));
  const admin = can("admin"), op = can("operator");
  const head = pageHead("Linux-Server", "Physische Server, Root-Server und NAS mit Debian oder Ubuntu – und die Konfiguration verbundener Backup-Server. Die Appliance meldet sich jede Nacht per SSH als root an und sichert die gewählten Ordner samt Systeminfo. Jeder Server bekommt einen eigenen Zugang zum Backup-Server, der nur sichern darf und nichts anderes lesen kann.",
    admin ? `<button class="btn gray" type="button" data-lxpreset>${icon("box")} Backup-Server sichern</button><button class="btn" type="button" data-lxadd>${icon("plus")} Linux-Server</button>` : "");
  el.innerHTML = head + `<div class="panel"><div class="row flex"><span class="spinner"></span> Lade …</div></div>`;
  let data = null;
  const draw = async () => {
    const r = await GET("/api/linuxservers");
    if (token !== pageToken) return;
    data = r;
    el.innerHTML = head + linuxPanel(r);
    bindCopy(el);
    const find = (id) => data.servers.find((v) => v.id === id);
    // the head and the empty list both have these buttons
    qsa("[data-lxadd]", el).forEach((b) => b.onclick = () => linuxForm(null, data, draw));
    qsa("[data-lxpreset]", el).forEach((b) => b.onclick = () => linuxPresetDialog(data, draw));
    qsa("[data-lxedit]", el).forEach((b) => b.onclick = () => linuxForm(find(b.dataset.lxedit), data, draw));
    qsa("[data-lxcheck]", el).forEach((b) => b.onclick = () => run(b, () => linuxCheckDialog(find(b.dataset.lxcheck), draw)));
    qsa("[data-lxrun]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/linuxservers/${enc(b.dataset.lxrun)}/run`, {}); noteStarted("linux"); await draw(); }, "Gestartet."));
    qsa("[data-lxdel]", el).forEach((b) => b.onclick = async () => {
      const v = find(b.dataset.lxdel);
      if (!await confirmDialog({ title: `${v.name} entfernen?`, text: `Die Appliance sichert den Server nicht mehr und widerruft seinen Zugang auf ${esc(v.server_name)}. Die vorhandenen Sicherungen bleiben im Datastore ${esc(v.store)}.`, button: "Entfernen" })) return;
      await run(b, async () => { await DEL(`/api/linuxservers/${enc(v.id)}`); await draw(); }, "Entfernt.");
    });
    qsa("[data-lxopen]", el).forEach((row) => row.onclick = (e) => {
      if (e.target.closest("button, a")) return;
      go(`/linux-server?id=${enc(row.dataset.lxopen)}`);
    });
  };
  try { await draw(); } catch (e) { if (token === pageToken) el.innerHTML = head + callout("red", "Nicht geladen", esc(e.message)); return; }
  every(4000, token, async () => { if (data && (startedLately("linux") || data.servers.some((v) => v.running))) await draw(); });
};

function linuxPanel(r) {
  const admin = can("admin"), op = can("operator");
  if (!r.servers.length) {
    return `<div class="panel">${empty("Noch kein Linux-Server", "Für jeden Server: den SSH-Schlüssel der Appliance bei root eintragen, Ziel wählen, fertig. Fehlt proxmox-backup-client, bietet „Verbindung prüfen“ die Installation an (Debian, Ubuntu).",
      admin ? `<div class="flex" style="justify-content:center"><button class="btn" type="button" data-lxadd>Linux-Server eintragen</button><button class="btn gray" type="button" data-lxpreset>Backup-Server sichern</button></div>` : "", "server")}</div>`;
  }
  const notes = [];
  const sshFail = r.servers.filter((v) => !v.pbs && /SSH|Hostschlüssel|authenticate/i.test(v.state.last_error || ""));
  if (sshFail.length) notes.push(callout("red", `SSH-Zugang zu ${sshFail.map((v) => v.name).join(", ")} fehlt`, `Auf ${sshFail.length === 1 ? "dem Server" : "jedem dieser Server"} als root ausführen, danach „Verbindung prüfen“:${codeBlock(sshAddCmd(r.ssh_key))}`));
  const noClient = r.servers.filter((v) => /nicht installiert/.test(v.state.last_error || ""));
  if (noClient.length) notes.push(callout("yellow", `proxmox-backup-client fehlt auf ${noClient.map((v) => v.name).join(", ")}`, "„Verbindung prüfen“ zeigt, ob die Appliance ihn installieren kann (Debian, Ubuntu)."));
  const self = r.servers.filter((v) => v.same_server);
  if (self.length) notes.push(callout("yellow", "Sicherung auf sich selbst", `${self.map((v) => esc(v.name)).join(", ")} ${self.length === 1 ? "sichert" : "sichern"} die Konfiguration auf denselben Backup-Server – fällt er aus, ist sie mit weg. Besser einen anderen Backup-Server als Ziel wählen.`));
  const rows = r.servers.map((v) => {
    const last = v.snapshots[0];
    return `<tr style="cursor:pointer" data-lxopen="${esc(v.id)}">
      <td data-l="Server"><div class="t-main">${icon(v.pbs ? "box" : "server", "sm")} ${esc(v.name)}</div><div class="t-sub mono">${v.pbs ? `SSH von ${esc(v.ssh_from)}` : esc(v.addr)}${v.port && v.port !== 22 ? ":" + v.port : ""} · host/${esc(v.id)}</div></td>
      <td data-l="Ziel" class="small">${linuxTarget(v)}<div class="t-sub">${v.enabled ? `täglich ${esc(v.time)}` : "ausgeschaltet"} · ${v.keep} Stände</div></td>
      <td data-l="Letzte Sicherung">${v.state.last_ok ? `<div>${esc(fmtAgo(v.state.last_ok))}</div><div class="t-sub">${fmtTime(v.state.last_ok, true)}${v.state.duration ? " · " + v.state.duration + " s" : ""}</div>` : '<span class="muted">—</span>'}
        ${v.state.last_error ? `<div class="t-sub bad">${esc(v.state.last_error)}</div>` : ""}${v.error ? `<div class="t-sub bad">${esc(v.error)}</div>` : ""}</td>
      <td data-l="Stände" class="small">${v.snapshots.length ? `${v.snapshots.length} ${v.snapshots.length === 1 ? "Stand" : "Stände"}<div class="t-sub">neuester ${fmtBytes(last.size)}</div>` : '<span class="muted">keine</span>'}</td>
      <td data-l="Status">${linuxStatePill(v)}</td>
      <td class="act"><div class="row-actions">
        ${admin ? `<button class="btn gray sm" type="button" data-lxcheck="${esc(v.id)}" title="Anmeldung per SSH und den Backup-Client prüfen">${icon("terminal")} Verbindung prüfen</button>` : ""}
        ${op && !v.running ? `<button class="btn gray sm" type="button" data-lxrun="${esc(v.id)}">${icon("play")} Jetzt</button>` : ""}
        ${admin ? `<button class="ib" type="button" title="Einstellungen" aria-label="Einstellungen von ${esc(v.name)}" data-lxedit="${esc(v.id)}">${icon("pencil")}</button><button class="ib red" type="button" title="Entfernen" aria-label="${esc(v.name)} entfernen" data-lxdel="${esc(v.id)}">${icon("trash")}</button>` : ""}
        <a class="ib" href="/linux-server?id=${enc(v.id)}" data-go title="Stände und Dateien" aria-label="Stände und Dateien von ${esc(v.name)}">${icon("arrow-right")}</a></div></td></tr>`;
  }).join("");
  return `<div class="panel flush"><div class="panel-head"><div class="panel-title">Gesicherte Server</div></div>${notes.length ? `<div style="padding:0 16px 12px;display:grid;gap:10px">${notes.join("")}</div>` : ""}
    <div class="table-wrap"><table class="resp"><thead><tr><th>Server</th><th>Ziel</th><th>Letzte Sicherung</th><th>Stände</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// linuxForm adds (v = null or a preset without id) or changes a Linux server.
function linuxForm(v, data, done, warn = "") {
  const edit = !!(v && v.id);
  const s = v || { name: "", host: "", port: 22, server: (state.servers.find((x) => x.local) || state.servers[0] || {}).id || "", store: "", ns: "", paths: data.default_paths, excludes: [], time: "01:30", keep: 30, enabled: true };
  const viaPBS = !!s.pbs;
  formDialog({
    title: edit ? `${s.name} bearbeiten` : viaPBS ? "Backup-Server sichern" : "Linux-Server eintragen", ic: viaPBS ? "box" : "server", grid: "cols-3",
    text: viaPBS ? `Die Appliance nutzt den SSH-Zugang von ${esc(serverName(s.pbs))} und sichert seine Konfiguration (Datastores, Benutzer, Jobs, Netzwerk, Einhängepunkte) samt Systeminfo.`
      : "Jede Nacht meldet sich die Appliance per SSH als root an und ruft proxmox-backup-client auf – mit einem eigenen Token, das nur in das gewählte Ziel sichern darf.",
    fields: [
      ...(warn ? [{ type: "html", name: "warn", wide: true, html: callout("yellow", "Ziel ist der Server selbst", esc(warn)) }] : []),
      { name: "name", label: "Name", value: s.name, wide: !edit, required: true, hint: edit ? `Sicherungsgruppe host/${s.id} – bleibt beim Umbenennen.` : "Daraus wird die Sicherungsgruppe host/<name>." },
      ...(viaPBS ? [{ type: "html", name: "pbs", wide: true, html: `<div class="hint">SSH-Zugang: ${esc(serverName(s.pbs))} (Backup-Server → Bearbeiten)</div>` }]
        : [{ name: "host", label: "Adresse", value: s.host, mono: true, required: true, placeholder: "192.168.10.30 oder server.example" },
          { name: "port", label: "SSH-Port", type: "number", min: 1, value: s.port || 22 }]),
      { name: "server", label: "Ziel: Backup-Server", type: "select", value: s.server, options: state.servers.map((x) => [x.id, x.name]) },
      { name: "store", label: "Datastore", type: "select", value: s.store, options: s.store ? [[s.store, s.store]] : [] },
      { name: "ns", label: "Namespace", value: s.ns || "", mono: true, placeholder: "leer = oberster", hint: "Wird angelegt, wenn es ihn nicht gibt." },
      { name: "paths", label: "Ordner", type: "textarea", rows: 6, mono: true, wide: true, value: (s.paths || []).join("\n"), hint: "Einer je Zeile. Ordner, die es auf dem Server nicht gibt, werden übersprungen. Eingehängte Laufwerke darunter gehören nicht dazu – bei Bedarf eigens eintragen." },
      { name: "excludes", label: "Ausnahmen", type: "textarea", rows: 3, mono: true, wide: true, value: (s.excludes || []).join("\n"), placeholder: "*.log\n/home/*/.cache", hint: "Muster je Zeile, wie --exclude von proxmox-backup-client." },
      { name: "time", label: "Täglich um", value: s.time, mono: true, placeholder: "01:30" },
      { name: "keep", label: "Stände", type: "number", min: 1, value: s.keep || 30, hint: "Ältere löscht die Appliance." },
      { name: "enabled", label: "Sicherung eingeschaltet", type: "checkbox", value: s.enabled },
      ...(viaPBS ? [] : [{ type: "html", name: "sshsep", wide: true, html: `<div class="section-title" style="margin-top:6px">SSH-Zugang</div>
        <div class="hint">Auf dem Server einmal als root ausführen. Der Hostschlüssel wird beim ersten Kontakt gemerkt.</div>${codeBlock(sshAddCmd(data.ssh_key))}` }]),
    ],
    onMount: (d) => {
      bindCopy(d);
      const srv = qs('[name="server"]', d), st = qs('[name="store"]', d);
      const fill = () => fillStores(st, srv.value, { value: st.value || s.store, fixedOnly: true, emptyText: "kein fester Datastore" });
      srv.onchange = () => { st.value = ""; fill(); };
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
    title: "Backup-Server sichern", ic: "box", button: "Weiter",
    text: "Die Konfiguration eines verbundenen Backup-Servers (/etc/proxmox-backup, Netzwerk, Einhängepunkte) über seinen SSH-Zugang sichern – am besten auf einen anderen Backup-Server.",
    fields: [{ name: "pbs", label: "Backup-Server", type: "select", value: (others.find((x) => x.ssh_enabled) || others[0]).id,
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
  const d = openDialog(`${dlgHead({ ic: "terminal", title: `Verbindung zu ${esc(v.name)}`, text: esc(r.os || "Betriebssystem unbekannt") })}
    <div class="dlg-body">${r.problems.length ? callout(r.client ? "red" : "yellow", "Noch nicht bereit", r.problems.map(esc).join("<br>")) : callout("green", "Bereit", `SSH funktioniert, proxmox-backup-client ${esc(r.client)}.`)}
      ${!r.client ? (r.installable ? `<p class="small">Die Appliance kann proxmox-backup-client mit <span class="mono">apt-get install proxmox-backup-client</span> installieren. Fehlt das Paket in den Paketquellen (Debian 13), trägt sie vorher die Client-Paketquelle von Proxmox ein – mit geprüftem Schlüssel, nur für amd64.</p>` : `<p class="small">Bitte proxmox-backup-client von Hand installieren (Paketquelle von Proxmox für den Client).</p>`) : ""}
      <pre class="log" data-out hidden></pre></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-close>Schließen</button>${r.installable ? `<button class="btn" type="button" data-install>${icon("download")} Client installieren</button>` : ""}</div>`, "wide");
  const btn = qs("[data-install]", d);
  if (btn) btn.onclick = () => run(btn, async () => {
    const out = qs("[data-out]", d);
    out.hidden = false; out.textContent = "Installiere … (das kann einige Minuten dauern)";
    const res = await POST(`/api/linuxservers/${enc(v.id)}/install`, {});
    out.textContent = res.output || "(keine Ausgabe)";
    out.scrollTop = out.scrollHeight;
    await done();
    if (!res.ok) throw new Error(res.error);
    btn.remove();
    qs(".callout", d).outerHTML = callout("green", "Bereit", "proxmox-backup-client ist installiert. Die erste Sicherung läuft zur eingestellten Zeit – oder gleich mit „Jetzt“.");
    toast("proxmox-backup-client installiert.");
  });
}

async function linuxDetail(el, token, id) {
  const back = ["/linux-server", "Alle Linux-Server"];
  el.innerHTML = pageHead("Linux-Server", "Lade …", "", back);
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
  if (!first) { el.innerHTML = pageHead("Linux-Server", "", "", back) + empty("Server nicht gefunden", "", "", "server"); return; }
  drawTitle(first.name);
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
  el.innerHTML = pageHead(esc(v.name), `${v.pbs ? "SSH von " + esc(v.ssh_from) : esc(v.addr)} · ${linuxTarget(v)} · host/${esc(v.id)}`,
    can("operator") && !v.running ? `<button class="btn gray" type="button" data-lxrun>${icon("play")} Jetzt sichern</button>` : "", back) +
    (v.running ? callout("", "Sicherung läuft …", "Die Seite zeigt den neuen Stand, sobald sie fertig ist.") : "") +
    (!v.running && v.state.last_error ? callout("red", "Letzte Sicherung fehlgeschlagen", esc(v.state.last_error)) : "") +
    (v.state.skipped?.length ? callout("", "Nicht vorhanden, übersprungen", v.state.skipped.map(esc).join(", ")) : "") +
    `<div class="grid grid-restore">
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Stände</div></div>
        <div class="rows" style="max-height:62vh;overflow:auto">${v.snapshots.map((s, i) => `
          <label class="row snap-row"><input type="radio" name="snap" value="${s.time}" ${i === 0 ? "checked" : ""} style="accent-color:var(--c600)">
            <div class="grow"><div class="title"><b>${fmtTime(s.time, true)}</b>${i === 0 ? pill("neueste", "blue") : ""}${s.protected ? pill("geschützt", "blue") : ""}</div>
              <div class="t-sub">${fmtAgo(s.time)} · ${fmtBytes(s.size)}</div></div></label>`).join("") || `<div class="row muted">Noch keine Sicherung.</div>`}</div></div>
      <div data-right></div></div>`;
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
      <div class="panel"><div class="panel-head"><div class="panel-title">Auf der Kommandozeile zurückholen</div></div>
        <div class="hint" style="margin-bottom:6px">Auf dem Server (oder einem Ersatz) mit proxmox-backup-client, angemeldet als root@pam des Backup-Servers (fragt nach dem Kennwort). Der Zugang des Servers selbst darf nur sichern.</div>${codeBlock(cmds)}
        <p class="muted small">Neu aufbauen: dasselbe System installieren (Systeminfo → os-release.txt), Platten nach lsblk.txt und fstab.txt einrichten, Pakete aus packages.txt nachinstallieren, dann die Ordner zurückholen.</p></div>`;
    bindCopy(right);
    const box = qs("[data-browser]", right);
    if (!can("admin")) box.innerHTML = `<div class="panel">${callout("", "Nur für Administratoren", "Sicherungen von Servern enthalten Kennwörter und Schlüssel.")}</div>`;
    else if (!cl) box.innerHTML = `<div class="panel">${callout("", "Dateien ansehen braucht Proxmox VE", "Proxmox VE öffnet die Sicherung zum Durchsehen. Ohne Verbindung bleibt die Kommandozeile.")}</div>`;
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
    `<button class="btn gray" type="button" data-csv disabled>${icon("download")} Als CSV</button><button class="btn" type="button" data-check disabled>${icon("check")} Verbindungen prüfen</button>`);
  el.innerHTML = head + `<div data-net><div class="panel"><div class="row flex"><span class="spinner"></span> Lade …</div></div></div>`;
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
      ? callout("red", need.length === 1 ? "Eine nötige Verbindung kommt nicht zustande" : `${need.length} nötige Verbindungen kommen nicht zustande`, need.map((f) => `<b>${esc(f.from)} → ${esc(f.to)}</b>, ${esc(f.proto)} ${esc(f.port)}: ${esc(f.note)}`).join("<br>") + `<br>${rest}`)
      : callout("green", "Alle prüfbaren nötigen Verbindungen stehen", rest + (failed.length ? ` ${failed.length} nur bei Bedarf nötige ${failed.length === 1 ? "ist" : "sind"} nicht erreichbar.` : ""));
    box.innerHTML = (data.problems.length ? callout("yellow", "Liste unvollständig", `Nicht erreichbar, deshalb fehlen deren weitere Verbindungen:<br>${data.problems.map(esc).join("<br>")}`) : "") + result +
      `<div class="seg net-by" role="group" aria-label="Gruppieren">${[["from", "Ausgehend: wer verbindet sich"], ["to", "Eingehend: wer wird erreicht"]].map(([k, l]) => `<button type="button" data-by="${k}" aria-pressed="${k === by}">${l}</button>`).join("")}</div>` +
      [...groups.values()].map((g) => `<section class="panel flush net-group"><div class="panel-head"><div class="panel-title">${icon(NET_KIND[g.kind])} ${esc(g.name)}</div><div class="t-sub mono net-addrs">${[...g.addrs].map(esc).join(", ")}</div></div>
        <div class="table-wrap"><table class="resp net${checked ? " checked" : ""}"><thead><tr><th>${by === "from" ? "Verbindet sich zu" : "Wird erreicht von"}</th><th>Port</th><th>Wofür</th>${checked ? "<th>Prüfung</th>" : ""}</tr></thead><tbody>
        ${g.flows.map((f) => `<tr>
          <td data-l="${by === "from" ? "Zu" : "Von"}"><div class="net-peer"><span class="net-dir" aria-hidden="true">${by === "from" ? "→" : "←"}</span><div><div class="t-main">${esc(f[other])}</div><div class="t-sub mono">${f[other + "_addrs"].map(esc).join("<br>")}</div></div></div></td>
          <td data-l="Port"><span class="mono net-port">${esc(f.proto)} ${esc(f.port)}</span></td>
          <td data-l="Wofür"><div>${esc(f.use)}${f.optional ? ` <span class="tag">nur bei Bedarf</span>` : ""}</div></td>
          ${checked ? `<td data-l="Prüfung"><div>${pill(NET_STATUS[f.status][0], f.status === "fail" && f.optional ? "yellow" : NET_STATUS[f.status][1])}${f.note ? `<div class="t-sub">${esc(f.note)}</div>` : ""}</div></td>` : ""}</tr>`).join("")}
        </tbody></table></div></section>`).join("");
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
    + ((st.details || []).length ? `<ul class="hb-diff">${st.details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""));
  if (st.state === "old") return callout("yellow", "Ausdruck älter als ein halbes Jahr", `Zuletzt ausgedruckt am ${fmtTime(st.printed_at, true).slice(0, 10)}. Einmal durchsehen, Ansprechpartner prüfen und neu ausdrucken.`);
  return callout("green", `Ausdruck vom ${fmtTime(st.printed_at, true).slice(0, 10)} ist aktuell`, `Vermerkt von ${esc(st.printed_by || "–")}. Die Appliance prüft alle sechs Stunden, ob sich etwas geändert hat.`);
}

PAGES["/notfallhandbuch"] = async (el, token) => {
  const head = (r) => pageHead("Notfallhandbuch", "Alles für den Ernstfall auf Papier: wo welcher Server liegt, Adressen, Platten und Wechselplan, Schlüssel-Fingerabdrücke und was bei welchem Ausfall zu tun ist. Ohne Passwörter und ohne Schlüssel.",
    `<a class="btn gray" href="/api/handbook/document" target="_blank" rel="noopener">${icon("external")} Ansehen und drucken</a>
     <button class="btn" type="button" data-printed>${icon("check")} Als ausgedruckt vermerken</button>`);
  el.innerHTML = head() + `<div class="panel"><div class="row flex"><span class="spinner"></span> Lade …</div></div>`;
  const draw = (r) => {
    const n = r.counts;
    el.innerHTML = head(r) + handbookCallout(r.status) +
      (r.problems.length ? `<div class="mt">${callout("red", "Nicht alles erreichbar", "Diese Angaben fehlen im Handbuch: " + esc(r.problems.join("; ")))}</div>` : "") +
      `<div class="grid">
        <div class="panel"><div class="panel-head"><div class="panel-title">Eigene Angaben</div></div>
          <p class="panel-intro">Stehen ganz vorn im Handbuch. Was hier fehlt, sucht im Ernstfall niemand mehr in Ruhe heraus.</p>
          <form data-hb class="form-grid">
            ${field({ name: "contacts", label: "Ansprechpartner", type: "textarea", rows: 4, value: r.contacts, wide: true, placeholder: "IT-Dienstleister Muster GmbH, 0123 456789 (24 h)\nGeschäftsführung: …" })}
            ${field({ name: "order", label: "Reihenfolge beim Wiederherstellen", type: "textarea", rows: 4, value: r.order, wide: true, placeholder: "1. 100 dc01 (Anmeldung)\n2. 101 sql01 (Warenwirtschaft)\n3. Dateiserver" })}
            ${field({ name: "notes", label: "Wo liegt was", type: "textarea", rows: 4, value: r.notes, wide: true, placeholder: "Wechselplatten: Tresor Büro, Platte B bei Frau …\nUmschlag mit Wiederherstellungs-Passwort und Papierschlüssel: Bankschließfach" })}
            <div class="wide flex" style="justify-content:flex-end"><button class="btn" type="submit">Speichern</button></div>
          </form></div>
        <div class="panel"><div class="panel-head"><div class="panel-title">Inhalt</div></div>
          <div class="rows">
            ${[["1. Im Notfall", `Ansprechpartner, Reihenfolge, Aufbewahrung${n.nobackup ? `, ${n.nobackup} bewusst nicht gesichert mit Grund` : ""}`], ["2. Was tun, wenn …", "VM kaputt, Knoten weg, Appliance weg, alles weg"], ["3.–4. Appliance und Backup-Server", `${n.servers} Server mit Adresse, Fingerabdruck und Datastores`],
              ["5. Proxmox VE", `${n.clusters} ${n.clusters === 1 ? "Verbindung" : "Verbindungen"}: Knoten, Host-Sicherung, Speicher, Löschschutz`], ["6. Wo liegt welcher Server", `${n.guests} VMs und Container`],
              ["7. Platten", `${n.rotations} ${n.rotations === 1 ? "Wechselsatz" : "Wechselsätze"} mit Wechselplan, ${n.archives ? n.archives + " Archiv-" + (n.archives === 1 ? "Platte" : "Platten") : "keine Archiv-Platten"}`], ["8. Schlüssel", n.keys ? `${n.keys} Fingerabdrücke zum Vergleichen` : "keine – unverschlüsselt"], ["Konten", "Benutzer und Rollen, ohne Passwörter"]]
              .map(([t, d]) => `<div class="row"><div class="grow"><div class="title"><b>${esc(t)}</b></div><div class="t-sub">${esc(d)}</div></div></div>`).join("")}
          </div></div></div>`;
    const f = qs("[data-hb]", el);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs('[type="submit"]', f);
      run(btn, async () => draw(await PUT("/api/handbook", formValues(f))), "Gespeichert – bitte neu ausdrucken.");
    };
    const pb = qs("[data-printed]", el);
    pb.onclick = async () => {
      if (await confirmDialog({ title: "Als ausgedruckt vermerken?", text: "Erst bestätigen, wenn der aktuelle Stand ausgedruckt (oder als PDF abgelegt) und außer Haus ist. Ab jetzt meldet sich die Appliance, sobald sich etwas Wichtiges ändert.", button: "Vermerken", tone: "", ic: "check" }))
        run(pb, async () => { await POST("/api/handbook/printed"); draw(await GET("/api/handbook")); }, "Vermerkt.");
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
const TASK_RESULT = { ok: ["OK", "green"], warning: ["Warnung", "amber"], error: ["Fehler", "rose"], running: ["Läuft", "blue"] };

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
    draw();
  };
  const change = (x) => {
    if (token !== pageToken) return; // the search box timer fired after leaving the page
    Object.assign(f, { page: 1 }, x);
    address(); controls();
    qs("[data-list]", el).classList.add("loading");
    return load().catch((e) => { qs("[data-list]", el).classList.remove("loading"); toastErr(e); });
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
    const last = k.last, when = !last ? "" : !ch && last.result === "running" ? "läuft gerade" : fmtAgo(ch ? last.ts : last.endtime || last.starttime);
    const tone = !last || ch ? "" : TASK_RESULT[last.result][1];
    const sub = !last ? `keine ${f.days === 1 ? "in 24 Std." : `in ${f.days} Tagen`}` : ch ? `${last.user} · ${k.count} insgesamt` : k.errors ? `${k.errors} Fehler in ${f.days === 1 ? "24 Std." : `${f.days} Tagen`}` : last.result === "warning" ? "mit Warnung" : last.result === "running" ? `${k.running} ${k.running === 1 ? "Aufgabe" : "Aufgaben"}` : "erfolgreich";
    return `<button type="button" class="tk-tile" data-kind="${kind}" aria-pressed="${f.kind === kind}"${last && ch ? ` title="${esc(last.action)}"` : ""}><span class="tk-name">${icon(ic)} ${label}</span>
      <span class="tk-when">${tone ? `<span class="chain-dot ${tone}" aria-hidden="true"></span>` : ""}${last ? esc(when) : "–"}</span><span class="tk-sub${k.errors ? " bad" : ""}">${esc(sub)}</span></button>`;
  };
  const subject = (t) => [t.guest, t.target].filter(Boolean).map(esc).join(" · ") || (t.type === "vzdump" ? "mehrere Gäste" : esc(t.id || ""));
  const clock = (a, b) => `${fmtTime(a, true)}${b && b - a >= 60 ? `<div class="t-sub">bis ${fmtTime(b, true).slice(0, 10) === fmtTime(a, true).slice(0, 10) ? hmOf(b) : fmtTime(b, true)}</div>` : ""}`;
  const taskRow = (t, sub) => `<tr class="tk-row${sub ? " tk-part" : ""}" data-task="${esc(t.source)}|${esc(t.upid)}|${esc(taskLabel(t.type) + " " + (t.guest || t.target || t.id || ""))}"><td data-l="Start" class="nowrap">${clock(t.starttime, t.endtime)}</td>
      <td data-l="Aufgabe"><button class="tk-open" type="button">${sub ? subject(t) : esc(taskLabel(t.type))}</button>${sub ? "" : `<div class="t-sub">${subject(t)}</div>`}</td>
      <td data-l="Server">${esc(t.server)}${t.node && t.node !== t.server && t.node !== "localhost" ? `<div class="t-sub">${esc(t.node)}</div>` : ""}</td>
      <td data-l="Dauer" class="nowrap">${t.endtime ? fmtDur(t.starttime, t.endtime) : "…"}</td>
      <td data-l="Status">${taskPill(t)}${t.endtime && t.status !== "OK" ? `<div class="t-sub">${esc((t.note || t.status).replace(/^ohne Befund: /, ""))}</div>` : ""}</td></tr>`;
  const lineRow = (l) => {
    if (l.count === 1) return taskRow(l.tasks[0]);
    const key = l.type + l.tasks[l.tasks.length - 1].upid, on = open.has(key), guests = new Set(l.tasks.map((t) => t.guest).filter(Boolean)).size, target = l.tasks[0].target;
    const nodes = l.tasks[0].source.startsWith("pve:") ? [...new Set(l.tasks.map((t) => t.node))].sort().join(", ") : "";
    const what = [guests ? `${guests} ${guests === 1 ? "Gast" : "Gäste"}` : "", target, nodes && `auf ${nodes}`].filter(Boolean).map(esc).join(" · ");
    const fine = l.count - l.errors - l.warns;
    return `<tr class="tk-row" data-line="${esc(key)}"><td data-l="Start" class="nowrap">${clock(l.start, l.end)}</td>
      <td data-l="Aufgabe"><button class="tk-open" type="button" aria-expanded="${on}">${esc(taskLabel(l.type))} <span class="tk-count">${l.count} ×</span> ${icon("chevron-down")}</button><div class="t-sub">${what}</div></td>
      <td data-l="Server">${esc(l.server)}</td><td data-l="Dauer" class="nowrap">${fmtDur(l.start, l.end)}</td>
      <td data-l="Status">${l.errors ? pill(`${l.errors} Fehler`, "rose") : l.warns ? pill(`${l.warns} ${l.warns === 1 ? "Warnung" : "Warnungen"}`, "amber") : pill("Alle OK", "green")}${l.errors || l.warns ? `<div class="t-sub">${fine} von ${l.count} OK</div>` : ""}</td></tr>` + (on ? l.tasks.map((t) => taskRow(t, true)).join("") : "");
  };
  const draw = () => {
    qs("[data-tiles]", el).innerHTML = TASK_KINDS.map(tile).join("");
    qsa("[data-kind]", el).forEach((b) => b.onclick = async () => {
      const kind = b.dataset.kind;
      await change({ kind: f.kind === kind ? "" : kind, ...(kind === "changes" ? { state: "", source: "" } : {}) });
      qs(`[data-kind="${kind}"]`, el)?.focus();
    });
    const src = qs("[data-source]", el);
    src.parentElement.hidden = r.sources.length < 2 || f.kind === "changes";
    src.innerHTML = `<option value="">Alle Server</option>` + r.sources.map((s) => `<option value="${esc(s.id)}" ${s.id === f.source ? "selected" : ""}>${esc(s.name)}</option>`).join("");
    const changes = f.kind === "changes", kindName = (TASK_KINDS.find((k) => k[0] === f.kind) || [])[2];
    const narrowed = f.kind || f.state || f.source || f.q;
    const rows = changes ? (r.entries || []).map((e) => `<tr><td data-l="Zeit" class="nowrap">${fmtTime(e.ts, true)}</td><td data-l="Was"><div class="t-main">${esc(e.action)}</div>${e.target ? `<div class="t-sub">${esc(e.target)}</div>` : ""}</td><td data-l="Konto">${esc(e.user)}</td></tr>`).join("") : r.lines.map(lineRow).join("");
    qs("[data-list]", el).innerHTML = (r.errors.length ? `<div class="flush-pad">${callout("yellow", "Nicht alles erreichbar", esc(r.errors.join(" · ")))}</div>` : "") +
      (narrowed ? `<div class="tk-shown">${[kindName || "Alle Aufgaben", f.state && TASK_STATES.find((s) => s[0] === f.state)[2].toLowerCase() === "fehler" ? "nur Fehler" : f.state ? "nur laufende" : "", f.q && `„${f.q}“`].filter(Boolean).map(esc).join(" · ")}: ${r.total} ${period()} <button class="link-btn" type="button" data-reset>Filter zurücksetzen</button>${changes ? ` · <a href="/einstellungen/protokoll" data-go>Ganzes Protokoll mit Anmeldungen</a>` : ""}</div>` : "") +
      (rows ? `<div class="table-wrap"><table class="resp tk-table"><thead><tr>${changes ? "<th>Zeit</th><th>Was</th><th>Konto</th>" : "<th>Start</th><th>Aufgabe</th><th>Server</th><th>Dauer</th><th>Status</th>"}</tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="flush-pad">${empty(f.state === "error" ? "Keine Fehler" : f.state === "running" ? "Gerade läuft nichts" : changes ? "Keine Änderungen" : "Keine Aufgaben", f.state === "running" ? "" : `Nichts ${period()}.`, "", f.state === "error" ? "check" : "list")}</div>`) +
      (r.pages > 1 ? `<nav class="tk-pager" aria-label="Seiten"><button class="btn gray sm" type="button" data-go-page="${r.page - 1}" ${r.page <= 1 ? "disabled" : ""}>Neuere</button><span>Seite ${r.page} von ${r.pages}</span><button class="btn gray sm" type="button" data-go-page="${r.page + 1}" ${r.page >= r.pages ? "disabled" : ""}>Ältere</button></nav>` : "");
    qs("[data-list]", el).classList.remove("loading");
    qsa("[data-task]", el).forEach((row) => row.onclick = () => { const [s, u, l] = row.dataset.task.split("|"); showTask(s, u, l); });
    qsa("[data-line]", el).forEach((row) => row.onclick = () => {
      const k = row.dataset.line;
      open.has(k) ? open.delete(k) : open.add(k);
      draw();
      qs(`[data-line="${CSS.escape(k)}"] button`, el)?.focus({ preventScroll: true });
    });
    const reset = qs("[data-reset]", el);
    if (reset) reset.onclick = () => { qs("[data-q]", el).value = ""; change({ kind: "", state: "", source: "", q: "" }); };
    qsa("[data-go-page]", el).forEach((b) => b.onclick = async () => {
      await change({ page: +b.dataset.goPage });
      qs(".tk-panel", el).scrollIntoView({ block: "start" });
    });
  };
  el.innerHTML = pageHead("Aufgaben", `Was auf den Backup-Servern und in Proxmox VE gelaufen ist${can("admin") ? " und wer hier etwas geändert hat" : ""}. Oben auswählen, was du sehen willst; ein Klick auf eine Zeile zeigt das Protokoll.`,
    `<button class="btn gray" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) +
    `<div class="tk-tiles" role="group" aria-label="Art" data-tiles></div><div class="panel flush tk-panel"><div class="tk-head">
      <div class="seg" role="group" aria-label="Zustand" data-notchanges>${TASK_STATES.map(([k, , l]) => `<button type="button" data-state="${k}">${l}</button>`).join("")}</div>
      <div class="seg" role="group" aria-label="Zeitraum">${TASK_DAYS.map(([d, l]) => `<button type="button" data-days="${d}">${l}</button>`).join("")}</div>
      <span class="spacer"></span><span><select data-source aria-label="Server"></select></span>
      <input type="search" data-q placeholder="Suchen: Gast, Nummer, Datastore …" aria-label="Aufgaben suchen" value="${esc(f.q)}"></div>
      <div data-list><div class="flush-pad flex"><span class="spinner"></span> Lade …</div></div></div>`;
  controls();
  qsa("[data-state]", el).forEach((b) => b.onclick = () => change({ state: b.dataset.state }));
  qsa("[data-days]", el).forEach((b) => b.onclick = () => change({ days: +b.dataset.days }));
  qs("[data-source]", el).onchange = (e) => change({ source: e.target.value });
  let typing;
  qs("[data-q]", el).oninput = (e) => { clearTimeout(typing); typing = setTimeout(() => change({ q: e.target.value.trim() }), 300); };
  qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => load(true));
  await load();
  every(20000, token, () => load());
};

// ---------- Ereignisse ----------
PAGES["/ereignisse"] = async (el, token) => {
  let sev = "", list = [], more = false;
  const draw = () => {
    qs("[data-list]", el).innerHTML = list.length ? `<div class="panel flush ev-panel">${eventTable(list)}</div>${more ? `<div style="text-align:center;margin:12px"><button class="btn gray" type="button" data-more>Ältere laden</button></div>` : ""}` : empty("Keine Ereignisse", "", "", "bell");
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
    `<select data-sev aria-label="Schweregrad" style="width:auto"><option value="">Alle Stufen</option><option value="warning">ab Warnung</option><option value="critical">nur Kritisch</option></select>`) + `<div data-list></div>`;
  qs("[data-sev]", el).onchange = (e) => { sev = e.target.value; load(); };
  await load();
  every(30000, token, refresh);
};
