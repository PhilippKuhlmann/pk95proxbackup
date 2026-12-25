// PK95 ProxBackup web UI: NFS & SMB shares, removable disks, archive disks, disks and ZFS pools.
"use strict";

// lines: the small lines of a table cell or card, only those with text (HTML each).
const stLines = (list) => list.filter(Boolean).map((x) => `<small>${x}</small>`).join("");
// stNamed: the label of a disk or share for buttons and tooltips.
const stNamed = (what, name) => `„${name}“ ${what}`;

// ---------- NFS & SMB ----------
const SHARE_SUB = "Netzwerkfreigaben (z. B. ein NAS), die auf einem Backup-Server eingehängt werden. Darauf legst du einen Datastore an – die Sicherungen landen dann auf dem NAS.";

PAGES["/freigaben"] = async (el, token) => {
  el.innerHTML = pageHead("NFS & SMB", esc(SHARE_SUB)) + loadingPanel();
  await loadConn();
  const addBtn = (attr) => `<button class="pk-btn" type="button" ${attr}>${icon("plus")} Freigabe hinzufügen</button>`;
  const row = (s) => {
    const used = s.mounted && s.total ? pct(s.used, s.total) : -1;
    const where = `${esc(s.server_name || s.server_id)} · <span class="pk-mono">/mnt/pk95/${esc(s.id)}</span>`;
    return `<tr>
      <td class="pk-break--any"><b>${esc(s.name)}</b> <span class="pk-tag">${s.type === "cifs" ? "SMB" : "NFS"}</span>${stLines([`<span class="pk-mono">${esc(s.source)}</span>`])}<small class="pk-alt-1440">auf ${where}</small></td>
      <td data-label="Eingehängt auf" class="pk-col-1440 pk-break--any">${esc(s.server_name || s.server_id)}<small class="pk-mono">/mnt/pk95/${esc(s.id)}</small></td>
      <td data-label="Status" data-value="${s.mounted ? 1 : 0}">${s.mounted ? pill("Eingehängt", "green") : pill("Nicht eingehängt", "red")}${s.error ? `<small class="pb-red pk-break--any">${esc(s.error)}</small>` : ""}${s.mounted ? `<small class="pk-alt-1280">${used >= 0 ? `${used}${NNBSP}% belegt, ` : ""}${esc(fmtBytes(s.avail))} frei</small>` : ""}</td>
      <td data-label="Belegung" data-value="${used}" class="pk-col-1280">${s.mounted ? usageBar(s.used, s.total) + `<small>${esc(fmtBytes(s.avail))} frei</small>` : NONE}</td>
      <td data-label="Datastore" class="pk-break--any">${s.store ? `<a href="/datastores?server=${esc(s.server_id)}" data-go><b>${esc(s.store)}</b></a>` : `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-store="${esc(s.server_id)}">${icon("plus")} Datastore anlegen</button>`}</td>
      <td class="pk-table__act">
        <button class="pk-iconbtn" type="button" ${tip(stNamed(s.mounted ? "aushängen" : "einhängen", s.name))} data-mount="${esc(s.id)}" data-on="${s.mounted ? 0 : 1}">${icon(s.mounted ? "eject" : "link")}</button><button class="pk-iconbtn" type="button" ${tip(stNamed("bearbeiten", s.name))} data-edit="${esc(s.id)}">${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" ${tip(stNamed("entfernen", s.name))} data-del="${esc(s.id)}">${icon("trash")}</button></td></tr>`;
  };
  const draw = async () => {
    const r = await GET("/api/shares");
    if (token !== pageToken) return;
    const list = r.shares;
    keepView(el, () => {
      el.innerHTML = pageHead("NFS & SMB", esc(SHARE_SUB), addBtn("data-add")) +
        (list.length ? panel("Freigaben", tableWrap(sortTh("Freigabe") + sortTh("Eingehängt auf", "pk-col-1440") + sortTh("Status") + sortTh("Belegung", "pk-col-1280") + sortTh("Datastore") + `<th><span class="pk-sr">Aktionen</span></th>`,
          list.map(row).join(""), "", 'data-table="shares"'), { flush: true, count: list.length })
          : `<div class="pk-panel">${empty("Noch keine Freigabe", "Zum Beispiel ein Ordner auf einer Synology oder QNAP. Für den PBS in dieser Appliance klappt es sofort; für einen externen PBS braucht die Appliance dort SSH-Zugang.", addBtn("data-add"), "folder")}</div>`) +
        `<div class="pk-grid">${panel("NFS auf dem NAS", `<p class="pk-muted">Freigabe für die IP des Backup-Servers mit Lese-/Schreibrecht. PBS schreibt als Benutzer <span class="pk-mono">backup</span> (UID 34): bei Synology „Keine Zuordnung“ bzw. <span class="pk-mono">no_root_squash</span> wählen, sonst kann der Datastore nicht angelegt werden.</p>`)}
         ${panel("SMB auf dem NAS", `<p class="pk-muted">Ein eigener Benutzer mit Schreibrecht auf den Ordner. Eingehängt wird mit SMB 3.0 und UID 34 (<span class="pk-mono">backup</span>). NFS ist für PBS meist schneller und robuster als SMB.</p>`)}</div>`;
    });
    qsa("[data-add]", el).forEach((b) => b.onclick = () => shareForm(null, draw));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => shareForm(list.find((s) => s.id === b.dataset.edit), draw));
    qsa("[data-store]", el).forEach((b) => b.onclick = () => datastoreCreate(state.servers.find((s) => s.id === b.dataset.store), () => go("/datastores?server=" + b.dataset.store)));
    qsa("[data-mount]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/shares/${b.dataset.mount}/${b.dataset.on === "1" ? "mount" : "unmount"}`); await draw(); }, b.dataset.on === "1" ? "Eingehängt." : "Ausgehängt."));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const s = list.find((x) => x.id === b.dataset.del);
      if (await confirmDialog({ title: `Freigabe ${s.name} entfernen?`, text: "Die Freigabe wird ausgehängt und nicht mehr beim Start eingebunden. Die Daten auf dem NAS bleiben erhalten.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/shares/${s.id}`); await draw(); }, "Entfernt.");
    });
  };
  await draw();
  every(30000, token, draw);
};

function shareForm(s, done) {
  const edit = !!s;
  s = s || { type: "nfs", server_id: state.servers.find((x) => x.local)?.id || state.servers[0]?.id };
  formDialog({
    title: edit ? `${s.name} bearbeiten` : "Freigabe hinzufügen",
    fields: [
      { name: "type", type: "radio", label: "Art", value: s.type, options: [["nfs", "NFS", "Linux/NAS-Standard, empfohlen"], ["cifs", "SMB / CIFS", "Windows-Freigabe, NAS"]] },
      { name: "name", label: "Name", value: s.name, required: true, placeholder: "Synology NAS" },
      { name: "id", label: "Kennung", value: s.id, required: true, mono: true, placeholder: "nas", hint: "Kleinbuchstaben, Ziffern, _ – wird zu /mnt/pk95/<kennung>" },
      { name: "server_id", label: "Einhängen auf", type: "select", value: s.server_id, options: state.servers.map((x) => [x.id, x.name + (x.local || x.ssh_enabled ? "" : " (kein SSH)"), !(x.local || x.ssh_enabled)]) },
      { name: "source", label: "Quelle", value: s.source, required: true, mono: true, wide: true, placeholder: "192.168.1.5:/volume1/pbs" },
      { name: "username", label: "Benutzer", value: s.username, autocomplete: "off" },
      { name: "password", label: "Passwort", type: "password", placeholder: edit ? "unverändert" : "" },
      { name: "domain", label: "Domäne (optional)", value: s.domain },
      { name: "options", label: "Zusätzliche Optionen", value: s.options, mono: true, placeholder: "z. B. vers=4.1 oder vers=3.1.1", hint: "Werden an die Mount-Optionen angehängt." },
    ],
    extraButtons: `<button class="pk-btn pk-btn--plain" type="button" data-test>${icon("check")} Verbindung testen</button>`,
    onMount: (d) => {
      const form = qs("form", d);
      if (edit) { qs('[name="id"]', d).readOnly = true; qs('[name="server_id"]', d).disabled = true; }
      const show = () => {
        const t = formValues(form).type;
        ["username", "password", "domain"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = t !== "cifs"; });
        qs('[name="source"]', d).placeholder = t === "cifs" ? "//nas.local/backup" : "192.168.1.5:/volume1/pbs";
      };
      qsa('[name="type"]', d).forEach((r) => r.onchange = show);
      show();
      const nm = qs('[name="name"]', d), idf = qs('[name="id"]', d);
      if (!edit) nm.oninput = () => { idf.value = nm.value.toLowerCase().replace(/[äöü]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue" })[c]).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32); };
      const tb = qs("[data-test]", d);
      tb.onclick = () => run(tb, async () => {
        showErrors(d, null);
        const v = formValues(form);
        if (edit) { v.id = "t" + Date.now().toString(36); v.password = v.password || ""; v.server_id = s.server_id; }
        try { await POST("/api/shares/test" + (edit ? "?of=" + enc(s.id) : ""), v); toast("Verbindung klappt: eingehängt und beschreibbar."); }
        catch (e) { showErrors(d, e); }
      });
    },
    submit: async (v) => {
      if (edit) { v.server_id = s.server_id; await PUT(`/api/shares/${s.id}`, v); } else await POST("/api/shares", v);
      toast(edit ? "Gespeichert und neu eingehängt." : "Freigabe eingehängt.");
      done();
    },
  });
}

// ---------- Wechselplatten ----------
// A disk that is plugged in and waits for its time is grey like everything planned; a copy that
// runs is blue and says what it does.
const DISK_STATE = {
  absent: ["Nicht angesteckt", ""], idle: ["Angesteckt", ""], running: ["Wird kopiert", "blue"],
  ready: ["Fertig – abziehen", "green"], error: ["Fehler", "red"],
};
const PHASE = { pruning: "Räumt auf", gc: "Gibt Speicher frei", unmounting: "Hängt aus", mounting: "Hängt ein", rebuilding: "Wird neu aufgesetzt", verifying: "Wird zurückgelesen" };

PAGES["/wechselplatten"] = async (el, token) => {
  el.innerHTML = pageHead("Wechselplatten", esc(ROT_SUB)) + loadingPanel();
  await loadConn();
  // Polled every few seconds so plugging, pulling and ejecting show up at once; the page
  // is only drawn again when something changed (and once a minute for the times).
  let lastSig = "", lastDraw = 0;
  const draw = async (force = true) => {
    const [r, ar] = await Promise.all([GET("/api/rotations"), GET("/api/archives")]);
    if (token !== pageToken) return;
    const sig = JSON.stringify([r, ar]);
    if (!force && sig === lastSig && Date.now() - lastDraw < 60000) return;
    lastSig = sig; lastDraw = Date.now();
    const rots = r.rotations, archives = ar.archives;
    keepView(el, () => {
      el.innerHTML = pageHead("Wechselplatten", esc(ROT_SUB),
        `${state.hasLocal ? `<button class="pk-btn pk-btn--plain" type="button" data-usb>${icon("usb")} USB an diese VM durchreichen</button>` : ""}<button class="pk-btn pk-btn--plain" type="button" data-archive>${icon("archive")} Archiv-Sicherung</button><button class="pk-btn" type="button" data-add>${icon("plus")} Satz anlegen</button>`) +
        (rots.length ? rots.map(rotationPanel).join("") :
          `<div class="pk-panel">${empty("Noch kein Wechselplatten-Satz", "Ein Satz sind zwei oder mehr USB-Platten (z. B. „Montag“ bis „Freitag“ oder „Woche A“ und „Woche B“). Jede Platte wird ein eigener Wechsel-Datastore; die Appliance kopiert die Sicherungen darauf, räumt auf, hängt die Platte aus und meldet, wann gewechselt werden kann.", `<button class="pk-btn" type="button" data-add>${icon("plus")} Satz anlegen</button>`, "disk")}</div>`) +
        archivePanel(archives) +
        stMore("hilfe", "So läuft ein Wechsel", `<div class="pk-stack"><ol class="pb-st-steps">
          <li>${state.hasLocal ? "Platte anstecken – am Backup-Server oder (über USB-Durchreichung) an dieser VM." : "Platte am Backup-Server anstecken."}</li>
          <li>Der Backup-Server hängt sie ein, die Appliance startet die Kopie (sofort oder zur eingestellten Uhrzeit).</li>
          <li>Danach wird auf der Platte nach den Aufbewahrungsregeln aufgeräumt und sie wird ausgehängt.</li>
          <li>„Fertig – abziehen“ erscheint, optional kommt eine Benachrichtigung. Platte abziehen und außer Haus bringen.</li></ol>
          ${state.hasLocal ? `<p class="pk-muted">Steckt die Platte am Proxmox-Host, reicht die Appliance den <b>USB-Anschluss</b> an diese VM durch (nicht das Gerät). So erscheint jede Platte, die später in diesem Anschluss steckt, automatisch. Voraussetzung: Proxmox VE ist unter „Proxmox VE“ eingetragen.</p>` : ""}</div>`, "pb-st-help");
    });
    drawRunning();
    // Space per disk: estimated by the appliance, fetched once in a few minutes per set.
    for (const x of rots.filter((y) => y.disks.length)) {
      const c = spaceCache[x.id];
      if (c && Date.now() - c.at < 300000) continue;
      spaceCache[x.id] = { at: Date.now(), e: c?.e };
      GET(`/api/rotations/${x.id}/space`).then((e) => {
        spaceCache[x.id] = { at: Date.now(), e };
        if (token !== pageToken) return;
        const warn = qs(`[data-space="${CSS.escape(x.id)}"]`, el), info = qs(`[data-spaceinfo="${CSS.escape(x.id)}"]`, el);
        if (warn) { warn.innerHTML = spaceWarn(x, e); bindSpace(warn, rots, draw); }
        if (info) info.innerHTML = spaceInfo(e);
      }).catch(() => {});
    }
    qsa("[data-space]", el).forEach((box) => bindSpace(box, rots, draw));
    qsa("[data-add]", el).forEach((b) => b.onclick = () => rotationForm(null, draw));
    qsa("[data-usb]", el).forEach((b) => b.onclick = passthroughDialog);
    bindArchives(el, archives, draw);
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => rotationForm(rots.find((x) => x.id === b.dataset.edit), draw));
    qsa("[data-plan]", el).forEach((b) => b.onclick = () => planForm(rots.find((x) => x.id === b.dataset.plan), draw));
    qsa("[data-autounmount]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const x = rots.find((r1) => r1.id === b.dataset.autounmount);
      await PUT(`/api/rotations/${x.id}`, { ...x, unmount_on_done: true });
      await draw();
    }, "Platten werden jetzt nach jeder Kopie ausgehängt."));
    qsa("[data-rebuild]", el).forEach((b) => b.onclick = async () => {
      const [rid, k] = b.dataset.rebuild.split("|");
      const x = rots.find((r1) => r1.id === rid), d = x.disks.find((d1) => d1.key === k);
      const keeps = onlyNewest(x);
      const ok = await confirmDialog({ title: `„${d.label}“ neu aufsetzen?`, button: x.mode === "direct" ? "Formatieren und neu sichern" : "Formatieren und neu kopieren",
        text: x.mode === "direct" ? `Alles auf der Platte wird gelöscht und sie wird neu formatiert. Danach sichert ${esc(x.source_name)} sofort neu auf die Platte und die Appliance liest alles zurück, um zu prüfen, ob sie zuverlässig speichert. <b>Alle älteren Stände auf dieser Platte gehen dabei verloren</b> – es gibt sie nirgends sonst.`
          : `Alles auf der Platte wird gelöscht, sie wird neu formatiert und mit den Sicherungen von ${esc(x.source_name)} / ${esc(x.source_store)} neu befüllt. Danach liest die Appliance alles von der Platte zurück, um zu prüfen, ob sie zuverlässig speichert.${keeps ? "" : " <b>Ältere Stände, die nur auf dieser Platte liegen, gehen dabei verloren.</b>"}` });
      if (!ok) return;
      await run(b, async () => { await POST(`/api/rotations/${rid}/disks/${k}/rebuild`); setTimeout(draw, 1500); }, "Die Platte wird neu aufgesetzt – das dauert je nach Größe einige Minuten.");
    });
    qsa("[data-adddisk]", el).forEach((b) => b.onclick = () => addDiskForm(rots.find((x) => x.id === b.dataset.adddisk), draw));
    qsa("[data-adopt]", el).forEach((b) => b.onclick = async () => {
      const [rid, k, dev] = b.dataset.adopt.split("|");
      const x = rots.find((r1) => r1.id === rid), d = x.disks.find((d1) => d1.key === k), f = x.foreign.find((f1) => f1.name === dev);
      const ok = await confirmDialog({ title: `Als „${d.label}“ neu aufsetzen?`, button: "Formatieren und neu befüllen",
        text: `Alles auf <b>${esc(foreignName(f))}</b> (/dev/${esc(f.name)}, ${esc(fmtBytes(f.size))}${f.uuid ? `, Kennung ${esc(f.uuid.slice(0, 8))}…` : ""}) wird gelöscht. Die Platte wird als „${esc(d.label)}“ formatiert, ${x.mode === "direct" ? `${esc(x.source_name)} sichert sofort darauf` : `mit den Sicherungen von ${esc(x.source_name)} / ${esc(x.source_store)} neu befüllt`} und danach vollständig zurückgelesen.` });
      if (!ok) return;
      await run(b, async () => { await POST(`/api/rotations/${rid}/disks/${k}/adopt`, { disk: dev, serial: f.serial || "" }); setTimeout(draw, 1500); }, `„${d.label}“ wird neu aufgesetzt – das dauert je nach Größe einige Minuten.`);
    });
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const x = rots.find((y) => y.id === b.dataset.del);
      if (await confirmDialog({ title: `Satz „${x.name}“ entfernen?`, text: x.mode === "direct" ? "Der Sicherungsjob in Proxmox VE wird gelöscht – danach sichert niemand mehr auf diese Platten. Die Platten mit ihren Sicherungen und ihre Speicher in Proxmox VE (zum Wiederherstellen) bleiben erhalten." : "Die Kopierjobs werden gelöscht. Die Wechsel-Datastores und die Sicherungen auf den Platten bleiben erhalten.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/rotations/${x.id}`); await draw(); }, "Entfernt.");
    });
    qsa("[data-diskrun]", el).forEach((b) => b.onclick = () => { const [r1, k] = b.dataset.diskrun.split("|"); run(b, async () => { await POST(`/api/rotations/${r1}/disks/${k}/run`); setTimeout(draw, 1500); }, rots.find((y) => y.id === r1)?.mode === "direct" ? "Sicherung gestartet." : "Kopie gestartet."); });
    qsa("[data-eject]", el).forEach((b) => b.onclick = () => run(b, async () => { const [r1, k] = b.dataset.eject.split("|"); await POST(`/api/rotations/${r1}/disks/${k}/eject`); await draw(); }, "Ausgehängt – die Platte kann abgezogen werden."));
    qsa("[data-rmdisk]", el).forEach((b) => b.onclick = async () => {
      const [r1, k] = b.dataset.rmdisk.split("|");
      const x = rots.find((y) => y.id === r1), label = (x.disks.find((d1) => d1.key === k) || {}).label || k;
      const direct = x.mode === "direct";
      if (await confirmDialog({ title: `${label} aus dem Satz nehmen?`, text: direct ? "Auf diese Platte wird nicht mehr gesichert. Datastore und Sicherungen auf der Platte bleiben erhalten." : "Der Kopierjob für diese Platte wird gelöscht. Datastore und Daten auf der Platte bleiben erhalten.", button: "Herausnehmen" }))
        run(b, async () => { await DEL(`/api/rotations/${r1}/disks/${k}`); await draw(); }, "Herausgenommen.");
    });
  };
  await draw();
  every(3000, token, () => (document.hidden ? null : draw(false)));
};

const ROT_SUB = "USB-Platten im Wechsel: Eine steckt am Backup-Server, die andere liegt sicher außer Haus.";

// stMore: details folded away; keepView keeps them open when the page is drawn again.
const stMore = (id, title, body, cls = "") => `<details class="pk-more${cls ? " " + cls : ""}" data-keep="${esc(id)}"><summary>${icon("chevron-down")} ${esc(title)}</summary><div>${body}</div></details>`;

// rotDetails: what a set does, where its disks are plugged in, what stays on them, and their datastores.
function rotDetails(x) {
  const direct = x.mode === "direct", word = direct ? "Sicherung" : "Kopie";
  return kv([
    ["Wechsel", x.rhythm === "weekly" ? `wöchentlich am ${["", ...DAY_LONG][x.swap_day]}` : "täglich"],
    direct ? ["Sichert", `<b>${esc(x.source_name || x.cluster)}</b>: ${x.guests ? "die Server " + esc(x.guests.split(",").join(", ")) : "alle VMs und Container"}, direkt auf die angesteckte Platte`]
      : ["Quelle", `<b>${esc(x.source_name)}</b> / ${esc(x.source_store)}`],
    ["Platten an", esc(x.server_name)],
    [word, esc(rotTimes(x))],
    direct ? ["Auf jeder Platte", `bleiben ${esc(diskKeepText(x))}`]
      : ["Umfang", `${transferText(x.transfer_last)} je VM/CT${x.keep_last === 1 && !x.keep_daily && !x.keep_weekly && !x.keep_monthly ? ", auf der Platte bleibt nur die neueste" : ""}`],
    ["Aushängen", x.unmount_on_done ? `von selbst nach der ${word}` : "von Hand"],
    x.disks.length ? ["Platzbedarf", `<div data-spaceinfo="${esc(x.id)}">${spaceInfo(spaceCache[x.id]?.e)}</div>`] : null,
    ...x.disks.map((d) => [d.label, `<span class="pk-mono">${esc(d.store)}</span><small class="pb-block pk-muted">${d.last_ok ? `Letzte ${word} ${esc(fmtTime(d.last_ok, true))} · ` : ""}${smartText(d.health)}</small>`]),
  ]);
}
const rotTimes = (x) => (x.mode === "direct" ? `täglich um ${x.time}` : [x.time ? "täglich um " + x.time : "", x.run_on_mount ? "beim Anstecken" : ""].filter(Boolean).join(" und ") || "nur von Hand");

// rotStatus answers the question of the page in one sentence: which disk is plugged in, may it be
// pulled, which one is due? Returns the tone, the symbol, the sentence and what follows from it.
function rotStatus(x) {
  const word = x.mode === "direct" ? "Sicherung" : "Kopie";
  const names = (list) => list.map((d) => `„${d.label}“`).join(" und "), many = (list, one, more) => (list.length === 1 ? one : more);
  const inNow = x.disks.filter((d) => d.present), busy = x.disks.filter((d) => d.running || d.phase), orphan = x.disks.filter((d) => d.orphan);
  const bad = inNow.filter((d) => d.damaged), failed = inNow.filter((d) => d.state === "error"), ready = inNow.filter((d) => d.state === "ready");
  const next = x.plan_next ? `Danach: ${x.plan_next}` : "";
  const swapTone = x.plan_late || x.check_plan ? "yellow" : "blue";
  if (x.error) return ["red", "x", "Backup-Server nicht erreichbar", x.error];
  if (busy.length) return ["blue", "refresh", `${names(busy)} noch nicht abziehen`, busy.map((d) => (d.phase ? PHASE[d.phase] || d.phase : x.mode === "direct" ? "Wird gesichert" : "Wird kopiert")).join(", ")];
  if (orphan.length) return ["yellow", "warn", `${names(orphan)} ${many(orphan, "wurde", "wurden")} abgezogen, ohne ausgehängt zu sein`, "Nach dem nächsten Anstecken und Kopieren liest die Appliance zur Kontrolle alles zurück."];
  if (bad.length) return ["red", "x", `${names(bad)} ${many(bad, "ist", "sind")} beschädigt`, "Daten darauf lassen sich nicht mehr richtig lesen."];
  if (failed.length) return ["red", "x", `Letzte ${word} auf ${names(failed)} fehlgeschlagen`, failed[0].last_error || ""];
  if (ready.length) return ["green", "check", `${names(ready)} ${many(ready, "kann", "können")} abgezogen werden`, x.plan_state === "swap" ? `${word} fertig. Heute dran ist „${x.plan_today}“.` : `${word} fertig und ausgehängt. ${next || "Danach die nächste Platte anstecken."}`];
  if (x.plan_state === "swap") return [swapTone, "sync", `Bitte „${x.plan_today}“ anstecken`, inNow.some((d) => d.mounted) ? `Heute dran. Vorher ${names(inNow)} aushängen und abziehen.` : `Heute dran. Angesteckt ist noch ${names(inNow)}.`];
  if (x.plan_state === "missing") return [swapTone, "disk", `Bitte „${x.plan_today}“ anstecken`, "Heute dran, aber noch nicht angesteckt."];
  if (!inNow.length) return x.plan_next ? ["", "disk", "Heute ist keine Platte dran", `Als Nächstes: ${x.plan_next}`] : ["yellow", "warn", "Keine Platte angesteckt", "Bitte die nächste Platte anstecken."];
  const wait = inNow.some((d) => d.mounted) ? "Noch eingehängt – vor dem Abziehen aushängen." : x.time ? `Wartet auf die ${word} um ${x.time}.` : "";
  return [x.overdue ? "yellow" : "green", x.overdue ? "warn" : "check", `${names(inNow)} ${many(inNow, "ist", "sind")} angesteckt`, wait];
}

// rotationPanel: one set: the answer first, then its disks as cards, then what needs a decision; the rest is folded away.
function rotationPanel(x) {
  const direct = x.mode === "direct", word = direct ? "Sicherung" : "Kopie";
  const [tone, ic, head, sub] = rotStatus(x);
  const fact = (label, value, small) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd><dd>${esc(small)}</dd></div>`;
  const status = `<div class="pk-health pb-rot-status">
      <div class="pk-health__main"><span class="pk-tile__icon${tone ? " pk-tile__icon--" + tone : ""}">${icon(ic)}</span><div class="pk-break--any"><h3>${esc(head)}</h3>${sub ? `<p class="pk-muted">${esc(sub)}</p>` : ""}</div></div>
      <dl>${fact(`Letzte ${word}`, x.last_copy ? fmtAgo(x.last_copy) : "noch keine", x.last_copy ? fmtTime(x.last_copy, true) : "")}${fact("Nächster Wechsel", x.next_swap || "—", x.time ? `${word} um ${x.time}` : x.run_on_mount ? `${word} beim Anstecken` : "")}</dl></div>`;
  const urgent = [
    x.overdue ? callout("yellow", `${word} überfällig`, `Letzte erfolgreiche ${word}: ${x.last_copy ? esc(fmtTime(x.last_copy, true)) : "noch keine"}.`) : "",
    x.disks.filter((d) => d.damaged && !d.phase).map((d) => damageCallout(x, d)).join(""),
  ].join("");
  const notes = [
    foreignCallouts(x),
    direct && x.disks.length === 1 ? callout("yellow", "Nur eine Platte im Satz", "Geht sie kaputt oder verloren, sind alle Stände weg. Besser: eine zweite Platte im Wechsel außer Haus lagern.", `<button class="pk-btn pk-btn--small" type="button" data-adddisk="${esc(x.id)}">${icon("plus")} Platte hinzufügen</button>`) : "",
    !x.unmount_on_done && x.disks.length ? callout("yellow", `Platten bleiben nach der ${word} eingehängt`,
      `Wer eine eingehängte Platte abzieht, riskiert Datenverlust. Besser: nach jeder ${word} von selbst aushängen.${x.disks.some((d) => d.unplugged_at) ? ` Zuletzt am ${esc(fmtTime(Math.max(...x.disks.map((d) => d.unplugged_at || 0))))} eingehängt abgezogen.` : ""}`,
      `<button class="pk-btn pk-btn--small" type="button" data-autounmount="${esc(x.id)}">Einschalten</button>`) : "",
    `<div data-space="${esc(x.id)}">${x.disks.length ? spaceWarn(x, spaceCache[x.id]?.e) : ""}</div>`,
  ].join("");
  const body = x.disks.length ? `${status}${urgent}<div class="pk-devices">${x.disks.map((d) => rotDiskCard(x, d)).join("")}</div>`
    : `${x.error ? status : ""}${empty("Noch keine Platte im Satz", "Platte anstecken und „Platte hinzufügen“ wählen. Für einen sinnvollen Wechsel mindestens zwei Platten.", `<button class="pk-btn" type="button" data-adddisk="${esc(x.id)}">${icon("plus")} Platte hinzufügen</button>`, "disk")}`;
  return `<section class="pk-panel pk-panel--flush">
    <div class="pk-panel__head"><h2 class="pk-panel__title pb-st-title pk-break--any">${esc(x.name)} <span class="pk-tag">${x.rhythm === "weekly" ? "wöchentlich" : "täglich"}</span>${direct ? ` <span class="pk-tag">Direkt auf USB</span>` : ""}</h2>
      <div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-plan="${esc(x.id)}">${icon("calendar")} Wechselplan</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-adddisk="${esc(x.id)}">${icon("plus")} Platte hinzufügen</button><button class="pk-iconbtn" type="button" ${tip(stNamed("bearbeiten", x.name))} data-edit="${esc(x.id)}">${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" ${tip(`Satz ${stNamed("entfernen", x.name)}`)} data-del="${esc(x.id)}">${icon("trash")}</button></div></div>
    <div class="pk-pad pk-stack pb-notes">${body}${notes}${stMore("satz-" + x.id, "Einzelheiten", rotDetails(x))}</div></section>`;
}

// rotDiskCard: one disk of a set; its edge and its symbol are its state. The [data-live] box is
// filled by drawRunning (app.js) while a copy runs.
function rotDiskCard(x, d) {
  const direct = x.mode === "direct", word = direct ? "Sicherung" : "Kopie";
  const [l0, t0] = DISK_STATE[d.state] || DISK_STATE.absent;
  const busyNow = d.running || !!d.phase;
  const [label, t] = d.orphan ? ["Abgezogen ohne Aushängen", "yellow"] : d.damaged && !d.phase ? ["Beschädigt", "red"]
    : d.phase ? [PHASE[d.phase] || d.phase, "blue"] : [direct && d.state === "running" ? "Wird gesichert" : l0, d.state === "idle" ? "green" : t0];
  const problem = d.damaged || busyNow ? "" : d.last_fail > d.last_ok ? `${fmtTime(d.last_fail)} ${d.last_error || ""}` : d.partial ? `unvollständig, nicht gesichert: ${d.partial}` : d.error || "";
  const sick = d.health && ["warning", "error"].includes(d.health.status);
  const lines = [
    problem ? `<small class="pk-device__bad">${esc(problem)}</small>` : "",
    sick ? `<small>${smartText(d.health)}</small>` : "",
    d.stale ? `<small class="pk-device__warn">Lange nicht angesteckt${d.stale_hint ? ": " + esc(d.stale_hint) : ""}</small>` : "",
    d.verify_next && !d.phase && !d.damaged ? `<small>Wird nach der nächsten Kopie zurückgelesen</small>` : "",
  ].join("");
  const acts = [
    d.present && !busyNow ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" aria-label="${esc(direct ? `Jetzt auf „${d.label}“ sichern` : `Jetzt auf „${d.label}“ kopieren`)}" data-diskrun="${esc(x.id)}|${esc(d.key)}">${icon("play")} ${direct ? "Jetzt sichern" : "Jetzt kopieren"}</button>` : "",
    d.mounted && !d.running ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" ${tip(`„${d.label}“ aushängen – danach kann die Platte abgezogen werden`)} data-eject="${esc(x.id)}|${esc(d.key)}">${icon("eject")} Aushängen</button>` : "",
  ].join("");
  return `<article class="pk-device${t ? " pk-device--" + t : ""}">
      <div class="pk-device__top"><span class="pk-tile__icon${t ? " pk-tile__icon--" + t : ""}">${icon("disk")}</span>
        <div class="pk-break--any"><h3>${esc(d.label)}</h3>${pill(label, t, false, busyNow)}${d.today ? ` <span class="pk-tag">heute dran</span>` : ""}</div>
        <button class="pk-iconbtn pk-iconbtn--red" type="button" ${tip(`„${d.label}“ aus dem Satz nehmen`)} data-rmdisk="${esc(x.id)}|${esc(d.key)}">${icon("x")}</button></div>
      <p>Letzte ${word}: <b>${d.last_ok ? `<span data-pk-tip="${esc(fmtTime(d.last_ok, true))}">${esc(fmtAgo(d.last_ok))}</span>` : "noch keine"}</b>${d.plan ? `<small>Dran: ${esc(d.plan)}</small>` : ""}${lines}</p>
      ${d.total ? usageBar(d.used, d.total) : ""}
      <div class="pb-live" data-live="${esc(d.label)}" hidden><div class="pb-live__top pk-small"><span data-live-text></span><b class="pk-mono" data-live-pct></b></div>${progressBar({ percent: -1 }, d.label, "data-live-bar")}</div>
      ${acts ? `<div class="pk-actions">${acts}</div>` : ""}</article>`;
}

const spaceCache = {};

// spaceText: one line on what one disk of a set needs.
function spaceText(e) {
  const parts = [`${e.guests} Server`, `je ${e.keep} ${e.keep === 1 ? "Stand" : "Stände"}${e.span_days ? ` über ${e.span_days} Tage` : ""}`,
    `Grundbestand ${fmtBytes(e.base)}`];
  if (e.per_day) parts.push(`Änderungen ca. ${fmtBytes(e.per_day)} am Tag`);
  return parts.join(" · ");
}

const spaceRough = (e) => (e.rough?.length ? `<span class="pb-block">Noch ohne Sicherungsprotokoll, mit der Größe ihrer Platten gerechnet (eher zu hoch): ${esc(e.rough.join(", "))}</span>` : "");

// spaceWarn: the note when a disk of the set does not hold what it is meant to hold.
function spaceWarn(x, e) {
  if (!e || !e.guests || e.fits !== "no") return "";
  const edit = can("admin") ? `<button class="pk-btn pk-btn--small" type="button" data-spaceedit="${esc(x.id)}">${icon("pencil")} Aufbewahrung ändern</button>` : "";
  const fix = [e.suggest ? `Aufbewahrung auf <b>${esc(e.suggest)}</b> verringern` : "", e.min_disk ? `Platten mit mindestens <b>${esc(fmtDisk(e.min_disk))}</b> verwenden` : ""].filter(Boolean).join(" oder ");
  const head = e.keep_all ? `Nichts wird gelöscht – „${e.label}“ ist in etwa ${fmtDays(e.lasts_days)} voll` : "Platten zu klein für die Aufbewahrung";
  return callout("yellow", head, `Gebraucht werden etwa <b>${esc(fmtBytes(e.need))}</b>, die kleinste Platte („${esc(e.label)}“) hat ${esc(fmtBytes(e.smallest))}.${fix ? " Abhilfe: " + fix + "." : ""}`, edit);
}

// spaceInfo: how much one disk of the set needs and how that is reckoned, for the details.
function spaceInfo(e) {
  if (!e || !e.guests) return NONE;
  const verdict = e.fits === "yes" ? ` – kleinste Platte ${esc(fmtBytes(e.smallest))}, <b class="pb-green">passt</b>` : e.fits === "no" ? ` – kleinste Platte ${esc(fmtBytes(e.smallest))}, <b class="pb-red">zu klein</b>` : "";
  return `ca. <b>${esc(fmtBytes(e.need))}</b> je Platte (mit 20 % Reserve)${verdict}<div class="pk-small pk-muted">${esc(spaceText(e))}${e.fits !== "no" && e.keep_all && e.lasts_days ? ` · nichts wird gelöscht: voll in etwa ${esc(fmtDays(e.lasts_days))}` : ""}${spaceRough(e)}</div>`;
}

function bindSpace(box, rots, draw) {
  qsa("[data-spaceedit]", box).forEach((b) => b.onclick = () => rotationForm(rots.find((r1) => r1.id === b.dataset.spaceedit), draw));
}

// fmtDisk: a disk size as sold ("2 TB").
const fmtDisk = (n) => (n >= 1e12 ? `${String(+(n / 1e12).toFixed(1)).replace(".", ",")} TB` : `${Math.round(n / 1e9)} GB`);
const fmtDays = (d) => (d >= 60 ? `${Math.round(d / 30)} Monaten` : d >= 14 ? `${Math.round(d / 7)} Wochen` : `${d} Tagen`);

const foreignName = (f) => [f.vendor, f.model].filter(Boolean).join(" ").replace(/_/g, " ") || "Unbekannte Platte";

// foreignCallouts: disks plugged into the server of a set that belong to no datastore – a new
// disk to add, or a disk of the set whose datastore no longer matches it (take it over).
// Taking one over formats it: that button is red.
function foreignCallouts(x) {
  const away = x.disks.filter((d) => !d.present && !d.phase && !d.running);
  return (x.foreign || []).map((f) => {
    const what = `${esc(foreignName(f))} · ${esc(fmtBytes(f.size))} · /dev/${esc(f.name)}`;
    const adopt = can("admin") ? away.map((d) => `<button class="pk-btn pk-btn--delete pk-btn--small" type="button" data-adopt="${esc(x.id)}|${esc(d.key)}|${esc(f.name)}">${icon("refresh")} Als „${esc(d.label)}“ einrichten</button>`).join("") : "";
    if (f.blank) return callout("", "Neue, leere Platte angesteckt", what,
      `<button class="pk-btn pk-btn--small" type="button" data-adddisk="${esc(x.id)}">${icon("plus")} Platte hinzufügen</button>${adopt}`);
    return callout("yellow", "Unbekannte Platte angesteckt", `${what}. Sie gehört zu keinem Datastore und wird nicht benutzt. ` +
      (adopt ? "Einrichten löscht alles auf ihr." : "Gehört sie nicht hierher, einfach abziehen.") + " Sind Sicherungen von anderswo darauf: unten „Fremde Platte einlesen“.", adopt);
  }).join("");
}

const TRANSFER_OPTIONS = [[1, "Nur die neueste Sicherung"], [2, "Die neuesten 2"], [3, "Die neuesten 3"], [7, "Die neuesten 7"], [14, "Die neuesten 14"], [0, "Alle Sicherungen"]];
const transferText = (n) => (!n ? "alle Sicherungen" : n === 1 ? "nur die neueste Sicherung" : `die neuesten ${n} Sicherungen`);

// damageCallout recommends formatting a disk whose files cannot be read any more.
function damageCallout(x, d) {
  const src = `${x.source_name} / ${x.source_store}`;
  const plug = d.present ? "" : " <b>Dazu die Platte anstecken.</b>";
  const detail = `<small class="pb-block pk-mono pk-break--any">${esc(d.damaged)}</small>`;
  const button = (label) => `<button class="pk-btn pk-btn--delete pk-btn--small" type="button" data-rebuild="${esc(x.id)}|${esc(d.key)}" ${d.present ? "" : "disabled"}>${icon("refresh")} ${label}</button>`;
  if (x.mode === "direct" && !d.repair_failed) return callout("red", `„${d.label}“ ist beschädigt – Empfehlung: neu aufsetzen`,
    `Dateien auf der Platte lassen sich nicht mehr richtig lesen, deshalb schlägt die Sicherung fehl. Neu aufsetzen formatiert die Platte, sichert sofort neu und liest danach zur Kontrolle alles zurück. <b>Die älteren Stände auf dieser Platte gehen dabei verloren.</b>${plug}${detail}`,
    button("Neu aufsetzen"));
  if (d.repair_failed) return callout("red", `„${d.label}“ speichert nicht zuverlässig`,
    `Die Platte wurde neu aufgesetzt, beim Zurücklesen waren die Daten aber wieder fehlerhaft. Meist liegt das am USB-Gehäuse oder Kabel, seltener an der Platte. <b>Empfehlung:</b> Gehäuse bzw. Platte tauschen und danach erneut neu aufsetzen.${detail}`,
    button("Erneut neu aufsetzen"));
  return callout("red", `„${d.label}“ ist beschädigt – Empfehlung: neu aufsetzen`,
    `Dateien auf der Platte lassen sich nicht mehr richtig lesen, deshalb schlägt die Kopie fehl. Neu aufsetzen formatiert die Platte, kopiert alles neu von ${esc(src)} und liest es danach zur Kontrolle von der Platte zurück. Die Sicherungen auf dem Backup-Server bleiben unberührt.${plug}${detail}`,
    button("Neu aufsetzen"));
}

const WEEK_OPTS = [["", "jede Woche"], ["1", "1. im Monat"], ["2", "2. im Monat"], ["3", "3. im Monat"], ["4", "4. im Monat"], ["5", "5. im Monat"], ["odd", "ungerade KW"], ["even", "gerade KW"], ["a", "abwechselnd A"], ["b", "abwechselnd B"]];

// planForm assigns the disks of a set to weekdays.
function planForm(x, done) {
  const row = (d) => `<tr data-key="${esc(d.key)}">
      <td><input type="text" class="pk-input" data-plan-label value="${esc(d.label)}" aria-label="Name der Platte" maxlength="40"></td>
      <td data-label="Wochentage">${dayPick(d.days)}</td>
      <td data-label="Woche"><select class="pk-input" data-plan-week aria-label="Welche Woche">${WEEK_OPTS.map(([v, l]) => `<option value="${v}" ${(d.week || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></td></tr>`;
  const n = x.disks.length;
  formDialog({
    title: `Wechselplan für ${x.name}`, button: "Speichern", cls: "wide",
    text: "Welche Platte an welchem Tag dran ist. Maßgeblich ist der Tag, an dem kopiert wird. Für mehrere Platten am selben Wochentag (z. B. Freitag 1–5) die Woche wählen: „1. im Monat“ ist der erste Freitag des Monats. Zwei Platten, die sich jeden Tag abwechseln, bekommen dieselben Tage und „abwechselnd A“ bzw. „B“.",
    fields: [
      { type: "html", name: "plan", wide: true, html: `<div class="pk-actions"><span class="pk-small pk-muted">Vorlage:</span>
          <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-tpl="row">Der Reihe nach Mo–Fr</button>
          ${n >= 2 ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-tpl="alt">2 Platten abwechselnd</button>` : ""}
          ${n >= 5 ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-tpl="fri">Mo–Do + ${n - 4} ${n - 4 === 1 ? "Freitag" : "Freitage"}</button>` : ""}
          <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-tpl="none">Leeren</button></div>
        ${tableWrap(th("Platte") + th("Wochentage") + th("Woche"), x.disks.map(row).join(""), "pb-plan")}` },
      { name: "check_plan", label: "Melden, wenn die falsche Platte steckt", type: "checkbox", value: x.check_plan, wide: true,
        hint: "Beim Anstecken einer Platte, die heute nicht dran ist, und zur Kopierzeit, wenn die geplante Platte fehlt – je einmal am Tag per Mail, Telegram oder Push." },
    ],
    onMount: (d) => {
      const rows = qsa("tbody tr", d);
      const setRow = (tr, days, week, label) => {
        qsa('input[type="checkbox"]', tr).forEach((c) => { c.checked = days.includes(+c.value); });
        qs("[data-plan-week]", tr).value = week;
        if (label) qs("[data-plan-label]", tr).value = label;
      };
      qsa("[data-tpl]", d).forEach((b) => b.onclick = () => {
        const t = b.dataset.tpl;
        rows.forEach((tr, i) => {
          if (t === "none") return setRow(tr, [], "");
          if (t === "row") return setRow(tr, i < 5 ? [i + 1] : [], "", i < 5 ? DAY_LONG[i] : "");
          if (t === "alt") return setRow(tr, i < 2 ? [1, 2, 3, 4, 5] : [], i < 2 ? "ab"[i] : "");
          if (i < 4) return setRow(tr, [i + 1], "", DAY_LONG[i]);
          const k = i - 3;
          setRow(tr, k <= 5 ? [5] : [], k <= 5 ? String(k) : "", k <= 5 ? "Freitag " + k : "");
        });
        d.dataset.dirty = "1"; // a template changes the plan as typing would
      });
    },
    submit: async (v, d) => {
      const disks = qsa("tbody tr", d).map((tr) => ({ key: tr.dataset.key, label: qs("[data-plan-label]", tr).value.trim(),
        days: pickedDays(tr), week: qs("[data-plan-week]", tr).value }));
      await PUT(`/api/rotations/${x.id}/plan`, { check_plan: v.check_plan, disks });
      toast("Wechselplan gespeichert.");
      done();
    },
  });
}

function rotationForm(x, done) {
  const edit = !!x;
  const local = state.servers.find((s) => s.local)?.id || state.servers[0]?.id;
  x = x || { mode: "", rhythm: "daily", swap_day: 5, time: "22:30", run_on_mount: true, unmount_on_done: true, transfer_last: 1, keep_last: 1, keep_weekly: 0, keep_monthly: 0, keep_daily: 0, server_id: local, source_server: local, cluster: state.clusters[0]?.id || "" };
  const hasDisks = edit && x.disks.length > 0;
  formDialog({
    title: edit ? `${x.name} bearbeiten` : "Wechselplatten-Satz anlegen",
    fields: [
      { name: "name", label: "Name", value: x.name, required: true, placeholder: "USB täglich", wide: true },
      { name: "mode", type: "radio", label: "Was kommt auf die Platten?", value: x.mode || "", options: [["", "Kopie der Sicherungen"], ["direct", "Direkt auf die Platte"]],
        hint: hasDisks ? "Umstellen geht jederzeit: Die Sicherungen auf den Platten bleiben erhalten und gehören danach dem neuen Schreiber." : "" },
      { type: "html", name: "direct_note", wide: true, html: callout("yellow", "Jede Sicherung liegt nur auf ihrer Platte", "Es gibt keine zweite Kopie auf dem Backup-Server. Geht eine Platte kaputt oder verloren, fehlen ihre Stände – mit zwei oder mehr Platten im Wechsel bleibt immer die andere. Steckt zur Sicherungszeit keine Platte, fällt die Sicherung aus; die Appliance warnt drei Stunden vorher.") },
      { name: "cluster", label: "Wer sichert", type: "select", value: x.cluster, options: state.clusters.map((c) => [c.id, c.name]), hint: "Proxmox VE, das direkt auf die Platten sichert." },
      { name: "guests", label: "Welche Server", value: x.guests || "", mono: true, placeholder: "alle", hint: "Leer = alle VMs und Container. Sonst die IDs mit Komma, z. B. 100,101." },
      { name: "server_id", label: "Platten stecken an", type: "select", value: x.server_id, options: state.servers.map((s) => [s.id, s.name]), hint: "Backup-Server, an dem die USB-Platten angesteckt werden." },
      { name: "source_server", label: "Sicherungen kommen von", type: "select", value: x.source_server, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Datastore mit den Sicherungen", type: "select", options: [["", "Wird geladen …"]] },
      { name: "rhythm", type: "radio", label: "Wechsel", value: x.rhythm, options: [["daily", "Täglich"], ["weekly", "Wöchentlich"]] },
      { name: "swap_day", label: "Wechseltag", type: "select", value: x.swap_day || 5, options: dayOptions() },
      { name: "time", label: "Täglich kopieren um", type: "time", value: x.time, hint: "Kopiert auf die Platte, die zu dieser Zeit steckt. Wird später angesteckt, wartet sie auf den nächsten Termin. Leer = nur beim Anstecken kopieren." },
      { name: "run_on_mount", label: "Beim Anstecken sofort kopieren", type: "checkbox", value: x.run_on_mount, wide: true },
      { name: "unmount_on_done", label: "Nach der Kopie aushängen", type: "checkbox", value: x.unmount_on_done, wide: true, hint: "Dann kann die Platte gefahrlos abgezogen werden." },
      { name: "transfer_last", label: "Was auf die Platte kopieren?", type: "select", wide: true, value: x.transfer_last ?? 0, options: TRANSFER_OPTIONS,
        hint: "Pro VM bzw. Container. „Nur die neueste“ spart Zeit und Platz: ältere Stände bleiben nur auf dem Backup-Server." },
      { type: "html", name: "keep_head", wide: true, html: `<h3 class="pb-st-formhead">Aufbewahrung auf jeder Platte</h3><p class="pk-help" data-keephint></p>` },
      { name: "keep_last", label: "Letzte", type: "number", min: 0, value: x.keep_last },
      { name: "keep_daily", label: "Täglich", type: "number", min: 0, value: x.keep_daily },
      { name: "keep_weekly", label: "Wöchentlich", type: "number", min: 0, value: x.keep_weekly },
      { name: "keep_monthly", label: "Monatlich", type: "number", min: 0, value: x.keep_monthly },
      { type: "html", name: "space_preview", wide: true, html: `<p class="pk-small pk-muted" data-spacepreview role="status">Platzbedarf wird berechnet …</p>` },
      { name: "auto_repair", label: "Beschädigte Platte automatisch neu aufsetzen und die Kopie wiederholen", type: "checkbox", value: x.auto_repair, wide: true,
        hint: "Lässt sich eine Platte nicht mehr lesen (Dateisystem beschädigt), formatiert die Appliance sie neu, kopiert erneut und liest danach alles zurück. Nur möglich, wenn auf der Platte nur die neueste Sicherung liegt. Vorher prüft sie die Sicherungen auf dem Backup-Server und ob auf der Platte etwas liegt, was es dort nicht mehr gibt – sonst bleibt die Platte unverändert und sie meldet sich." },
    ],
    onMount: async (d) => {
      const form = qs("form", d);
      const set = (n, v) => { qs(`[name="${n}"]`, d).value = v; };
      const show = () => {
        const v = formValues(form);
        const direct = v.mode === "direct";
        qs('[data-field="swap_day"]', d).hidden = v.rhythm !== "weekly";
        ["source_server", "source_store", "run_on_mount", "transfer_last", "auto_repair"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = direct; });
        ["direct_note", "cluster", "guests"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = !direct; });
        qs('[data-field="time"] .pk-label', d).textContent = direct ? "Täglich sichern um" : "Täglich kopieren um";
        qs('[data-field="time"] .pk-help', d).textContent = direct ? "Proxmox VE sichert zu dieser Zeit auf die Platte, die gerade steckt. Steckt keine, warnt die Appliance drei Stunden vorher."
          : "Kopiert auf die Platte, die zu dieser Zeit steckt. Wird später angesteckt, wartet sie auf den nächsten Termin. Leer = nur beim Anstecken kopieren.";
        qs('[data-field="unmount_on_done"] small', d).textContent = direct ? "Nach jeder Sicherung – dann kann die Platte gefahrlos abgezogen werden. Vor der nächsten Sicherung hängt die Appliance eine noch steckende Platte wieder ein." : "Dann kann die Platte gefahrlos abgezogen werden.";
        qs("[data-keephint]", d).textContent = direct ? "Wie viele Stände nach jeder Sicherung auf der Platte bleiben – sie sind die einzigen. Beispiel: 7 tägliche, 4 wöchentliche, 3 monatliche. 0 = Regel nicht verwenden; alles 0 = nichts löschen."
          : "Was nach der Kopie auf der Platte bleibt. „Letzte = 1“: Die Platte enthält nur die neueste Sicherung, ältere werden nach der Kopie entfernt. 0 = Regel nicht verwenden; alles 0 = nichts löschen.";
        // Automatic repair only when the disk holds just the newest backup.
        const single = onlyNewest(v);
        const ar = qs('[name="auto_repair"]', d);
        ar.disabled = !single;
        if (!single) ar.checked = false;
      };
      qsa('[name="transfer_last"], [name="keep_last"], [name="keep_daily"], [name="keep_weekly"], [name="keep_monthly"]', d).forEach((i) => i.addEventListener("input", show));
      // "only the newest": the disk should then hold just that one, too.
      qs('[name="transfer_last"]', d).addEventListener("change", (e) => {
        show();
        if (e.target.value !== "1") return;
        set("keep_last", 1); set("keep_daily", 0); set("keep_weekly", 0); set("keep_monthly", 0);
        show();
      });
      // Space per disk for what is entered right now.
      let spaceTimer = 0, spaceSeq = 0;
      const preview = () => {
        clearTimeout(spaceTimer);
        spaceTimer = setTimeout(async () => {
          const seq = ++spaceSeq, box = qs("[data-spacepreview]", d);
          const v = formValues(form);
          ["swap_day", "transfer_last", "keep_last", "keep_daily", "keep_weekly", "keep_monthly"].forEach((n) => { v[n] = Number(v[n]) || 0; });
          if (edit) v.id = x.id;
          try {
            const e = await POST("/api/rotations/space", v);
            if (seq !== spaceSeq) return;
            box.className = "pk-small pk-muted";
            if (!e.guests) { box.textContent = "Platzbedarf: noch nichts zu rechnen."; return; }
            const verdict = e.fits === "yes" ? `, kleinste Platte ${fmtBytes(e.smallest)} – passt` : e.fits === "no" ? `, kleinste Platte nur ${fmtBytes(e.smallest)} – zu klein${e.suggest ? " (passen würde: " + e.suggest + ")" : ""}` : "";
            box.className = "pk-small " + (e.fits === "no" ? "pb-yellow" : "pk-muted");
            box.textContent = `Platzbedarf je Platte: ca. ${fmtBytes(e.need)}${verdict}. ${spaceText(e)}.${e.note ? " " + e.note : ""}`;
          } catch { if (seq === spaceSeq) box.textContent = ""; }
        }, 400);
      };
      form.addEventListener("input", preview);
      form.addEventListener("change", preview);
      preview();
      qsa('[name="rhythm"]', d).forEach((r) => r.onchange = show);
      qsa('[name="mode"]', d).forEach((r) => r.onchange = () => {
        // A direct set keeps history on the disk itself: start from a useful retention.
        if (r.value === "direct" && !(x.mode === "direct")) {
          set("keep_last", 0); set("keep_daily", 7); set("keep_weekly", 4); set("keep_monthly", 3);
          if (!edit && qs('[name="time"]', d).value === "22:30") set("time", "21:00");
        }
        show();
      });
      show();
      if (edit && x.disks.length) qs('[name="server_id"]', d).disabled = true;

      const ss = qs('[name="source_server"]', d), st = qs('[name="source_store"]', d);
      const fill = (val) => fillStores(st, ss.value, { value: val, fixedOnly: true, emptyText: "(kein Datastore)" });
      ss.onchange = () => fill("");
      await fill(x.source_store);
    },
    submit: async (v) => {
      v.swap_day = Number(v.swap_day);
      v.transfer_last = Number(v.transfer_last);
      const switching = hasDisks && ((v.mode || "") !== (x.mode || "") || (v.mode === "direct" && v.cluster !== x.cluster));
      if (switching && !(await confirmDialog({ title: `„${x.name}“ umstellen?`, button: "Umstellen",
        text: v.mode === "direct"
          ? `Die Kopierjobs der Platten werden gelöscht. Danach sichert Proxmox VE täglich um ${esc(v.time)} direkt auf die Platte, die gerade steckt. Die Stände auf den Platten bleiben erhalten; sobald eine Platte eingehängt ist, übergibt die Appliance sie an Proxmox VE, damit dort weiter gesichert werden kann.`
          : "Der Sicherungsjob in Proxmox VE wird gelöscht. Danach bekommen die Platten wieder eine Kopie der Sicherungen vom gewählten Datastore. Die Stände auf den Platten bleiben erhalten und werden an den Kopierjob übergeben." }))) return false;
      if (edit) { if (x.disks.length) v.server_id = x.server_id; await PUT(`/api/rotations/${x.id}`, v); }
      else await POST("/api/rotations", v);
      toast("Gespeichert."); done();
    },
  });
}

// Disks that may be wiped: nothing mounted, not the system disk, no removable datastore on them.
function freeDisks(disks, stores) {
  const backing = new Set(stores.map((s) => (s["backing-device"] || "").toLowerCase()).filter(Boolean));
  const rank = (k) => (k["disk-type"] === "usb" ? 0 : 2) + (k.used === "unused" ? 0 : 1);
  return disks.filter((k) => k.name !== "sda" && !(k.partitions || []).some((p) => p.mounted || backing.has((p.uuid || "").toLowerCase())))
    .sort((a, b) => rank(a) - rank(b));
}
const diskOption = (k) => `<option value="${esc(k.name)}">${esc(k.name)} – ${fmtBytes(k.size)} ${esc(k.vendor || "")} ${esc(k.model || "")} (${k["disk-type"] === "usb" ? "USB" : esc(k["disk-type"])}${k.used !== "unused" ? ", enthält Daten" : ", leer"})</option>`;

// wipeSubmit: the main button of a dialog that may format a disk is red while it would.
const wipeSubmit = (d, on) => qs('button[type="submit"]', d).classList.toggle("pk-btn--red", on);

function addDiskForm(x, done) {
  formDialog({
    title: `Platte zu „${x.name}“ hinzufügen`,
    text: `Die Platte muss an <b>${esc(x.server_name)}</b> stecken. Eine neue Platte wird gelöscht und als Wechsel-Datastore eingerichtet; eine schon vorbereitete wählst du als vorhandenen Datastore.`,
    fields: [
      { name: "mode", type: "radio", value: "new", options: [["new", "Neue Platte vorbereiten", "Wird gelöscht und formatiert"], ["existing", "Vorhandener Wechsel-Datastore", "Schon in PBS eingerichtet"]] },
      { name: "label", label: "Bezeichnung", required: true, placeholder: "Montag / Woche A", hint: "Am besten auch außen auf die Platte schreiben." },
      { name: "store", label: "Datastore-Name", required: true, mono: true, placeholder: "usb-montag" },
      { name: "disk", label: "Platte", type: "select", options: [["", "Wird geladen …"]], wide: true },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "confirm", label: "Zur Bestätigung den Plattennamen eintippen", mono: true, placeholder: "z. B. sdc", hint: "Alle Daten auf der Platte gehen verloren." },
      { name: "existing", label: "Wechsel-Datastore", type: "select", options: [["", "Wird geladen …"]], wide: true },
    ],
    button: "Hinzufügen",
    extraButtons: `<button class="pk-btn pk-btn--plain" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const form = qs("form", d);
      const show = () => {
        const m = formValues(form).mode;
        ["store", "disk", "fs", "confirm"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = m !== "new"; });
        qs('[data-field="existing"]', d).hidden = m !== "existing";
        wipeSubmit(d, m === "new");
      };
      qsa('[name="mode"]', d).forEach((r) => r.onchange = show);
      show();
      const lb = qs('[name="label"]', d), stn = qs('[name="store"]', d);
      lb.oninput = () => { stn.value = ("usb-" + lb.value.toLowerCase().replace(/[äöü]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue" })[c]).replace(/[^a-z0-9]+/g, "-")).replace(/-+$/, "").slice(0, 32); };
      const load = async () => {
        try {
          const [disks, stores] = await Promise.all([GET(`/api/pbs/${x.server_id}/disks`), storesOf(x.server_id)]);
          const usedStores = new Set(x.disks.map((y) => y.store));
          const cand = freeDisks(disks.disks, stores);
          const need = spaceCache[x.id]?.e?.need || 0;
          qs('[name="disk"]', d).innerHTML = cand.length ? cand.map((k) => (need && k.size < need ? diskOption(k).replace("</option>", ` – zu klein, Bedarf ca. ${fmtBytes(need)}</option>`) : diskOption(k))).join("") : `<option value="">Keine freie Platte gefunden – anstecken und neu einlesen</option>`;
          const nh = qs("[data-needhint]", d);
          if (need && !nh) qs('[data-field="disk"] [data-error]', d).insertAdjacentHTML("beforebegin", `<span class="pk-help" data-needhint>Jede Platte braucht nach der Aufbewahrung des Satzes ca. ${esc(fmtBytes(need))}.</span>`);
          const rem = stores.filter((s) => s.removable && !usedStores.has(s.name));
          qs('[name="existing"]', d).innerHTML = rem.length ? rem.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}${s.rotation ? " (in " + esc(s.rotation) + ")" : ""}</option>`).join("") : `<option value="">Kein freier Wechsel-Datastore</option>`;
        } catch (e) { toastErr(e); }
      };
      const rb = qs("[data-reload]", d);
      rb.onclick = () => run(rb, load);
      await load();
    },
    submit: async (v) => {
      const body = { label: v.label };
      if (v.mode === "new") Object.assign(body, { store: v.store, disk: v.disk, fs: v.fs, confirm: v.confirm });
      else { body.store = v.existing; }
      await POST(`/api/rotations/${x.id}/disks`, body);
      toast("Platte hinzugefügt."); done();
    },
  });
}

// ---------- Archiv-Platten (einmalige Sicherung) ----------
const ARCH_STATUS = { running: ["Wird ausgeführt", "blue"], ok: ["Fertig", "green"], warning: ["Mit Hinweisen", "yellow"], error: ["Fehlgeschlagen", "red"] };
const ARCH_PHASE = { preparing: "Platte wird vorbereitet", mounting: "Wird eingehängt", copying: "Sicherungen werden kopiert", verifying: "Kopie wird geprüft", reading: "Inhalt wird gelesen", unmounting: "Wird ausgehängt" };

// archiveItem: one archive disk as a part of the archive panel (no card in the card).
function archiveItem(a) {
  const busyNow = a.busy || a.status === "running";
  const pull = !busyNow && a.status === "ok" && a.present && !a.mounted;
  const [l, t] = busyNow ? [ARCH_PHASE[a.phase] || "Wird ausgeführt", "blue"] : pull ? [a.imported ? "Kann abgezogen werden" : "Fertig – kann abgezogen werden", "green"]
    : a.imported && a.status === "ok" ? ["Eingelesen", "green"] : ARCH_STATUS[a.status] || ARCH_STATUS.error;
  const last = (a.checks || []).slice(-1)[0];
  const unseen = a.last_seen ? Math.floor((Date.now() / 1000 - a.last_seen) / 86400) : 0;
  const names = (a.contents || []).map((x) => `${guestKind(x.type)} ${x.id}${x.name ? " " + x.name : ""}`);
  const readable = `<b class="pb-green">lesbar</b>`;
  // What needs a decision stays in view, the rest is folded away.
  const alerts = [
    a.error ? `<p class="pb-red pk-break--any">${esc(a.error)}</p>` : "",
    (a.problems || []).length && a.status !== "error" ? `<p class="pb-red pk-break--any">${esc(a.problems.join(" · "))}</p>` : "",
    last && !last.ok ? `<p class="pb-red pk-break--any">Prüfung am ${esc(fmtTime(last.at, true))}: ${esc(last.error || "Fehler")}</p>` : "",
    a.health && ["warning", "error"].includes(a.health.status) ? `<p class="pk-small">${smartText(a.health)}</p>` : "",
    !busyNow && a.status === "ok" && !a.present && unseen >= 365 ? `<p class="pb-yellow">Seit ${unseen >= 730 ? Math.floor(unseen / 365) + " Jahren" : "über einem Jahr"} nicht angesteckt: Platte einmal anstecken und „Prüfen“ wählen.</p>` : "",
  ].join("");
  const short = [a.end ? fmtTime(a.end, true).split(" ")[0] : "", names.length ? `${names.length} Server` : "", a.location].filter(Boolean).join(" · ");
  const rows = [
    ["Datastore", `<span class="pk-mono">${esc(a.store)}</span> an ${esc(a.server_name || a.server_id)}`],
    [a.imported ? "Eingelesen" : "Erstellt", a.end ? esc(fmtTime(a.end, true)) : busyNow ? "läuft seit " + esc(fmtTime(a.start)) : NONE],
    ["Inhalt", names.length ? `${names.length} Server${a.latest ? ", je die neueste Sicherung" : a.imported ? `, neueste vom ${esc(fmtTime(Math.max(...a.contents.map((x) => x.time)), true))}` : ""}<small class="pb-block pk-muted">${esc(names.join(", "))}</small>` : NONE],
    a.location ? ["Aufbewahrt", esc(a.location)] : null,
    a.copy_secs ? ["Dauer", `${a.end > a.start ? fmtSecs(a.end - a.start) + " – " : ""}Kopie ${fmtSecs(a.copy_secs)}${a.verify_secs ? `, Prüfung ${fmtSecs(a.verify_secs)}` : ""}${a.copied ? `<small class="pb-block pk-muted">${esc(a.copied)}</small>` : ""}`] : null,
    ["Geprüft", last ? `${esc(fmtTime(last.at, true))} ${last.ok ? readable : `<b class="pb-red">${esc(last.error || "Fehler")}</b>`}` : a.verify && a.status === "ok" ? `beim Erstellen ${readable}` : `<span class="pk-muted">noch nie</span>`],
    a.note ? ["Notiz", `<span class="pb-pre">${esc(a.note)}</span>`] : null,
    healthLine(a.health),
  ];
  return `<article class="pb-arch pk-stack">
      <div class="pb-arch__head">${icon("archive")}<div class="pb-st-grow pk-break--any"><h3 class="pb-arch__name">${esc(a.name)}</h3><small class="pk-muted">${esc(short)}</small></div>
        <div class="pk-actions">${pill(l, t, false, busyNow)}${!busyNow && !pull && a.present ? `<span class="pk-badge">${a.mounted ? "Eingehängt" : "Angesteckt"}</span>` : ""}${a.missing ? pill("Datastore fehlt", "red") : ""}${a.orphan ? pill("Abgezogen ohne Aushängen", "yellow") : ""}</div></div>
      ${alerts}
      ${a.total ? usageBar(a.used, a.total) : ""}
      <div class="pk-actions">
        <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-acheck="${esc(a.id)}" ${a.present && !busyNow && !a.missing && a.status !== "error" ? "" : "disabled"} data-pk-tip="Einhängen, alle Sicherungen zurücklesen, aushängen">${icon("shield")} Prüfen</button>
        ${!busyNow && a.mounted ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-aeject="${esc(a.id)}">${icon("eject")} Aushängen</button>` : ""}
        <span class="pb-push"><a class="pk-iconbtn" href="/wiederherstellen" data-go ${tip(`Von „${a.name}“ wiederherstellen`)}>${icon("restore")}</a><button class="pk-iconbtn" type="button" ${tip(`Automatischen Restore-Test für „${a.name}“ planen`)} data-artest="${esc(a.id)}">${icon("calendar")}</button><button class="pk-iconbtn" type="button" ${tip(stNamed("bearbeiten", a.name))} data-aedit="${esc(a.id)}" ${busyNow ? "disabled" : ""}>${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" ${tip(`„${a.name}“ aus der Liste entfernen`)} data-adel="${esc(a.id)}" ${busyNow ? "disabled" : ""}>${icon("trash")}</button></span></div>
      ${stMore("archiv-" + a.id, "Einzelheiten", kv(rows))}</article>`;
}

function archivePanel(list) {
  const buttons = (primary) => `<button class="pk-btn ${primary ? "" : "pk-btn--plain "}pk-btn--small" type="button" data-archive>${icon("plus")} Archiv-Sicherung erstellen</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-import>${icon("download")} Fremde Platte einlesen</button>`;
  return `<section class="pk-panel pk-panel--flush" id="archiv">
    <div class="pk-panel__head"><div class="pb-st-grow"><h2 class="pk-panel__title">Archiv-Platten${list.length ? ` <span class="pk-muted">${list.length}</span>` : ""}</h2>
      <p class="pk-small pk-muted">Einmalige Sicherung zum Mitnehmen oder Aufbewahren über Jahre.</p></div>
      <div class="pk-actions">${buttons(false)}</div></div>
    ${list.length ? list.map(archiveItem).join("") :
      `<div class="pk-pad">${empty("Noch keine Archiv-Platte", "Zum Beispiel ein Jahresabschluss für das Bankschließfach oder ein Stand vor einem großen Umbau. Die Appliance bereitet die Platte vor, kopiert die neueste Sicherung jedes Servers, prüft alles und hängt die Platte aus. Eine Platte von einem anderen Backup-Server lässt sich hier auch einlesen.", `<div class="pk-actions">${buttons(true)}</div>`, "archive")}</div>`}
  </section>`;
}

function bindArchives(el, list, draw) {
  qsa("[data-archive]", el).forEach((b) => b.onclick = () => archiveForm(draw));
  qsa("[data-import]", el).forEach((b) => b.onclick = () => importForm(draw));
  qsa("[data-aeject]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/archives/${b.dataset.aeject}/eject`); await draw(); }, "Ausgehängt – die Platte kann abgezogen werden."));
  qsa("[data-artest]", el).forEach((b) => b.onclick = async () => {
    const a = list.find((x) => x.id === b.dataset.artest);
    await loadConn();
    if (!state.clusters.length) { toast("Für Restore-Tests zuerst unter „Proxmox VE“ eine Verbindung eintragen.", "error"); return; }
    rtPlanForm(null, () => go("/restoretests"), { name: "Test " + a.name, pbs: a.server_id, store: a.store, weekdays: [], enabled: false });
  });
  qsa("[data-acheck]", el).forEach((b) => b.onclick = async () => {
    const a = list.find((x) => x.id === b.dataset.acheck);
    if (await confirmDialog({ title: `Archiv „${a.name}“ prüfen?`, text: "Die Platte wird eingehängt, alle Sicherungen darauf werden vollständig gelesen und geprüft, danach wird sie wieder ausgehängt. Das kann je nach Größe Stunden dauern.", button: "Prüfen", tone: "" }))
      run(b, async () => { await POST(`/api/archives/${a.id}/check`); setTimeout(draw, 1000); }, "Prüfung gestartet.");
  });
  qsa("[data-aedit]", el).forEach((b) => b.onclick = () => {
    const a = list.find((x) => x.id === b.dataset.aedit);
    formDialog({
      title: `Archiv „${a.name}“ bearbeiten`,
      fields: [
        { name: "name", label: "Name", value: a.name, required: true, wide: true },
        { name: "location", label: "Aufbewahrungsort", value: a.location, placeholder: "Bankschließfach, Tresor Büro …", wide: true },
        { name: "note", label: "Notiz", type: "textarea", value: a.note, wide: true },
      ],
      submit: async (v) => { await PUT(`/api/archives/${a.id}`, v); toast("Gespeichert."); draw(); },
    });
  });
  qsa("[data-adel]", el).forEach((b) => b.onclick = () => {
    const a = list.find((x) => x.id === b.dataset.adel);
    formDialog({
      title: `Archiv „${a.name}“ aus der Liste entfernen?`, tone: "red", button: "Entfernen", cls: "",
      text: "Die Sicherungen auf der Platte bleiben erhalten. Nur der Eintrag hier verschwindet.",
      fields: [{ name: "store", type: "checkbox", wide: true, label: `Auch den Wechsel-Datastore ${a.store} vom Backup-Server entfernen`,
        hint: "Dann erkennt der Backup-Server die Platte beim Anstecken nicht mehr von selbst, und Zugänge von Proxmox VE darauf werden mit entfernt. Nur wählen, wenn die Platte nicht mehr gebraucht wird." }],
      submit: async (v) => { await DEL(`/api/archives/${a.id}${v.store ? "?store=1" : ""}`); toast("Entfernt."); draw(); },
    });
  });
}

function importForm(done) {
  const local = state.servers.find((s) => s.local)?.id || state.servers[0]?.id;
  formDialog({
    title: "Fremde Platte einlesen",
    text: "Eine USB-Platte mit Sicherungen eines anderen Backup-Servers – z. B. die Wechselplatte eines Kunden oder ein altes Archiv. Sie wird nur eingebunden, nichts darauf wird gelöscht. Danach kann von ihr wiederhergestellt und automatisch getestet werden.",
    fields: [
      { name: "server_id", label: "Platte steckt an", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]), wide: true },
      { name: "uuid", label: "Platte", type: "select", options: [["", "Wird geladen …"]], wide: true },
      { type: "html", name: "found", wide: true, html: `<div data-found></div>` },
      { name: "path", label: "Ordner des Datastores auf der Platte", mono: true, required: true, placeholder: "usb-montag", wide: true,
        hint: "Bei Platten, die ein Backup-Server eingerichtet hat, heißt der Ordner wie der Datastore dort (z. B. usb-montag)." },
      { name: "name", label: "Name", required: true, placeholder: "Platte von Müller GmbH", wide: true, hint: "Unter diesem Namen erscheint die Platte hier und beim Wiederherstellen." },
      { name: "store", label: "Datastore-Name hier", required: true, mono: true, placeholder: "import-mueller" },
      { name: "location", label: "Aufbewahrungsort", placeholder: "optional" },
      { name: "note", label: "Notiz", type: "textarea", wide: true },
    ],
    button: "Einlesen",
    extraButtons: `<button class="pk-btn pk-btn--plain" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const nm = qs('[name="name"]', d), stn = qs('[name="store"]', d), path = qs('[name="path"]', d), box = qs("[data-found]", d), sel = qs('[name="uuid"]', d);
      let touched = false, canScan = false;
      stn.oninput = () => { touched = true; };
      nm.oninput = () => { if (!touched) stn.value = ("import-" + nm.value.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c]).replace(/^platte (von )?/, "").replace(/[^a-z0-9]+/g, "-")).replace(/-+$/, "").slice(0, 32); };
      const scan = async () => {
        box.innerHTML = "";
        if (!sel.value) return;
        if (!canScan) { box.innerHTML = callout("", "Ordner von Hand angeben", "Für die automatische Suche braucht die Appliance SSH-Zugang zu diesem Backup-Server (unter „Backup-Server“). Ohne ihn bitte den Ordner unten eintragen."); return; }
        box.innerHTML = `<div class="pk-actions pk-muted" role="status"><span class="pk-spinner"></span> Platte wird durchsucht (nur lesend) …</div>`;
        try {
          const r = await GET(`/api/pbs/${qs('[name="server_id"]', d).value}/foreign/scan?uuid=${enc(sel.value)}`);
          if (!r.stores.length) { box.innerHTML = callout("yellow", "Kein Datastore gefunden", "Auf dieser Platte liegt kein Datastore eines Backup-Servers (kein Ordner mit .chunks)."); return; }
          box.innerHTML = `<fieldset class="pk-group"><legend class="pk-label">Gefunden</legend><div class="pk-stack">${r.stores.map((x, i) => `<label class="pk-check"><input type="radio" name="pick" value="${esc(x.path)}" ${i === 0 ? "checked" : ""}><span><b class="pk-mono pk-break--any">${esc(x.path)}</b><small>${int(x.vms)} VMs, ${int(x.cts)} Container</small></span></label>`).join("")}</div></fieldset>`;
          const pick = () => { path.value = (qs('[name="pick"]:checked', d) || {}).value || ""; if (!nm.value) { nm.value = "Platte " + path.value.split("/").pop(); nm.oninput(); } };
          qsa('[name="pick"]', d).forEach((r) => r.onchange = pick);
          pick();
        } catch (e) { box.innerHTML = callout("red", "Platte konnte nicht gelesen werden", esc(e.message)); }
      };
      const load = async () => {
        try {
          const r = await GET(`/api/pbs/${qs('[name="server_id"]', d).value}/foreign`);
          canScan = r.can_scan;
          sel.innerHTML = r.partitions.length ? r.partitions.map((p) => `<option value="${esc(p.uuid)}">${esc(p.partition)} – ${fmtBytes(p.size)} ${esc(p.vendor)} ${esc(p.model)} (${p.usb ? "USB, " : ""}${esc(p.fs)})</option>`).join("") : `<option value="">Keine fremde Platte gefunden – anstecken und neu einlesen</option>`;
        } catch (e) { sel.innerHTML = ""; toastErr(e); }
        await scan();
      };
      sel.onchange = scan;
      qs('[name="server_id"]', d).onchange = load;
      const rb = qs("[data-reload]", d);
      rb.onclick = () => run(rb, load);
      await load();
    },
    submit: async (v) => {
      const r = await POST("/api/archives/import", { server_id: v.server_id, uuid: v.uuid, path: v.path, store: v.store, name: v.name, location: v.location, note: v.note });
      toast(`Eingelesen: ${r.count} Server. Die Platte ist eingehängt – jetzt wiederherstellen oder testen.`);
      done();
    },
  });
}

function archiveForm(done) {
  const local = state.servers.find((s) => s.local)?.id || state.servers[0]?.id;
  const year = new Date().getFullYear();
  formDialog({
    title: "Archiv-Sicherung erstellen",
    text: "Eine einmalige Kopie auf eine eigene USB-Platte. Sie wird nicht wie ein Wechselplatten-Satz wieder überschrieben, sondern mitgenommen oder eingelagert. Bleibt sie in PBS eingetragen, wird sie beim späteren Anstecken erkannt und kann zum Wiederherstellen gewählt werden.",
    fields: [
      { name: "name", label: "Name", required: true, placeholder: `Jahresarchiv ${year}`, wide: true, hint: "Steht in der Benachrichtigung und gehört außen auf die Platte." },
      { type: "html", wide: true, html: `<h3 class="pb-st-formhead">Platte</h3>` },
      { name: "server_id", label: "Platte steckt an", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]), wide: true },
      { name: "mode", type: "radio", value: "new", options: [["new", "Neue Platte vorbereiten", "Wird gelöscht und formatiert"], ["existing", "Vorhandener Wechsel-Datastore", "Schon in PBS eingerichtet"]] },
      { name: "disk", label: "Platte", type: "select", options: [["", "Wird geladen …"]], wide: true },
      { name: "store", label: "Datastore-Name", required: true, mono: true, placeholder: `archiv-${year}` },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "confirm", label: "Zur Bestätigung den Plattennamen eintippen", mono: true, placeholder: "z. B. sdd", hint: "Alle Daten auf der Platte gehen verloren.", wide: true },
      { name: "existing", label: "Wechsel-Datastore", type: "select", options: [["", "Wird geladen …"]], wide: true },
      { type: "html", wide: true, html: `<h3 class="pb-st-formhead">Was kommt drauf?</h3>` },
      { name: "source_server", label: "Sicherungen kommen von", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Datastore mit den Sicherungen", type: "select", options: [["", "Wird geladen …"]] },
      { name: "select", type: "radio", value: "all", options: [["all", "Alle Server", "Alles, was im Datastore gesichert ist"], ["some", "Nur ausgewählte", "Einzelne VMs und Container"]] },
      { type: "html", name: "groups", wide: true, html: `<div class="pk-stack pb-st-picklist" data-groups role="group" aria-label="Server"><span class="pk-muted">Wird geladen …</span></div>` },
      { name: "latest", label: "Nur die neueste Sicherung je Server", type: "checkbox", value: true, wide: true, hint: "Sonst kommen alle vorhandenen Stände mit – das braucht deutlich mehr Platz und Zeit." },
      { name: "verify", label: "Nach dem Kopieren alles zurücklesen und prüfen (empfohlen)", type: "checkbox", value: true, wide: true, hint: "Dauert etwa so lange wie die Kopie, stellt aber sicher, dass die Platte lesbar ist, bevor sie weggelegt wird." },
      { type: "html", wide: true, html: `<h3 class="pb-st-formhead">Aufbewahrung</h3>` },
      { name: "location", label: "Aufbewahrungsort", placeholder: "Bankschließfach, Tresor Büro …", wide: true },
      { name: "note", label: "Notiz", type: "textarea", placeholder: "z. B. Stand vor der Umstellung auf das neue ERP", wide: true },
    ],
    button: "Sicherung starten",
    extraButtons: `<button class="pk-btn pk-btn--plain" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const form = qs("form", d);
      const show = () => {
        const v = formValues(form);
        ["disk", "store", "fs", "confirm"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = v.mode !== "new"; });
        qs('[data-field="existing"]', d).hidden = v.mode !== "existing";
        qs('[data-field="groups"]', d).hidden = v.select !== "some";
        wipeSubmit(d, v.mode === "new");
      };
      qsa('[name="mode"], [name="select"]', d).forEach((r) => r.onchange = show);
      show();
      const nm = qs('[name="name"]', d), stn = qs('[name="store"]', d);
      let touched = false;
      stn.oninput = () => { touched = true; };
      nm.oninput = () => { if (!touched) stn.value = ("archiv-" + nm.value.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c]).replace(/^jahresarchiv-?\s*/, "").replace(/[^a-z0-9]+/g, "-")).replace(/-+$/, "").slice(0, 32); };
      const loadDisks = async () => {
        const sid = qs('[name="server_id"]', d).value;
        try {
          const [disks, stores, rots, arch] = await Promise.all([GET(`/api/pbs/${sid}/disks`), storesOf(sid), GET("/api/rotations"), GET("/api/archives")]);
          const taken = new Set([...rots.rotations.filter((r) => r.server_id === sid).flatMap((r) => r.disks.map((x) => x.store)), ...arch.archives.filter((a) => a.server_id === sid).map((a) => a.store)]);
          const cand = freeDisks(disks.disks, stores);
          qs('[name="disk"]', d).innerHTML = cand.length ? cand.map(diskOption).join("") : `<option value="">Keine freie Platte gefunden – anstecken und neu einlesen</option>`;
          const rem = stores.filter((s) => s.removable && !taken.has(s.name));
          qs('[name="existing"]', d).innerHTML = rem.length ? rem.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join("") : `<option value="">Kein freier Wechsel-Datastore</option>`;
        } catch (e) { toastErr(e); }
      };
      const box = qs("[data-groups]", d);
      const loadGroups = async () => {
        const pbs = qs('[name="source_server"]', d).value, st = qs('[name="source_store"]', d).value;
        if (!st) { box.innerHTML = ""; return; }
        box.innerHTML = `<span class="pk-muted">Wird geladen …</span>`;
        try {
          const seen = new Set();
          const g = (await GET(`/api/restore/source?pbs=${enc(pbs)}&store=${enc(st)}`)).guests.filter((x) => { const k = x.type + "/" + x.vmid; return !seen.has(k) && seen.add(k); });
          box.innerHTML = g.length ? g.map((x) => `<label class="pk-check"><input type="checkbox" value="${x.type === "lxc" ? "ct" : "vm"}/${esc(x.vmid)}"><span class="pk-break--any"><b>${esc(x.vmid)}</b> ${esc(x.name || "")}<small>${x.type === "lxc" ? "Container" : "VM"} · ${int(x.count)} Sicherungen, neueste ${esc(fmtTime(x.last_backup, true))}${x.exists ? "" : " · gibt es nicht mehr"}</small></span></label>`).join("") : `<span class="pk-muted">Keine Sicherungen in diesem Datastore.</span>`;
        } catch (e) { box.innerHTML = `<span class="pb-red">${esc(e.message)}</span>`; }
      };
      const ss = qs('[name="source_server"]', d), sst = qs('[name="source_store"]', d);
      const loadStores = async () => {
        await fillStores(sst, ss.value, { fixedOnly: true, emptyText: "(kein Datastore)" });
        await loadGroups();
      };
      ss.onchange = loadStores;
      sst.onchange = loadGroups;
      qs('[name="server_id"]', d).onchange = loadDisks;
      const rb = qs("[data-reload]", d);
      rb.onclick = () => run(rb, loadDisks);
      await Promise.all([loadDisks(), loadStores()]);
    },
    submit: async (v, d) => {
      const body = { name: v.name, server_id: v.server_id, source_server: v.source_server, source_store: v.source_store, latest: v.latest, verify: v.verify, location: v.location, note: v.note, groups: [] };
      if (v.select === "some") {
        body.groups = qsa("[data-groups] input", d).filter((x) => x.checked).map((x) => x.value);
        if (!body.groups.length) throw Object.assign(new Error("Bitte mindestens einen Server auswählen."), { fields: { groups: "Bitte mindestens einen Server auswählen." } });
      }
      if (v.mode === "new") Object.assign(body, { disk: v.disk, store: v.store, fs: v.fs, confirm: v.confirm });
      else body.store = v.existing;
      await POST("/api/archives", body);
      toast("Archiv-Sicherung gestartet. Sie erhalten eine Nachricht, wenn die Platte abgezogen werden kann.");
      done();
    },
  });
}

async function passthroughDialog() {
  const d = openDialog(dialogHTML({
    title: "USB-Anschluss an diese VM durchreichen",
    body: `<p class="pk-muted">Durchgereicht wird der Anschluss am Proxmox-Host. Jede Platte, die später dort steckt, erscheint in der Appliance. Nach dem Durchreichen die Platte einmal ab- und wieder anstecken.</p>
      <div class="pk-stack" data-body><div class="pk-actions pk-muted" role="status"><span class="pk-spinner"></span> Suche diese VM in Proxmox VE …</div></div>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>`,
  }), "pk-dialog--wide");
  const body = qs("[data-body]", d);
  let target = {}; // the VM shown: changes go only to it
  const draw = async () => {
    const r = await GET("/api/passthrough");
    if (r.error && !r.self) { body.innerHTML = callout("red", "", esc(r.error)); return; }
    const self = r.self;
    target = { cluster: self.cluster, vmid: self.vmid };
    const used = Object.fromEntries(self.usb.map((u) => { const [k] = u.split("="); return [(u.match(/host=([\d.-]+)/) || [])[1], k]; }));
    const devices = (r.devices || []).filter((x) => x.class !== 9);
    body.innerHTML = kv([["Diese VM", `<b>${esc(self.vmid)}</b> ${esc(self.name)} auf ${esc(self.node)} (${esc(self.cluster_name)})`],
      ["Durchgereicht", self.usb.length ? `<div class="pk-stack pb-usblist">${self.usb.map((u) => `<div class="pk-actions"><span class="pk-tag pk-mono">${esc(u)}</span><button class="pk-iconbtn pk-iconbtn--red" type="button" ${tip(`${u.split("=")[0]} entfernen`)} data-rm="${esc(u.split("=")[0])}">${icon("x")}</button></div>`).join("")}</div>` : `<span class="pk-muted">nichts</span>`]]) +
      (r.error ? callout("red", "", esc(r.error)) : tableWrap(th("Gerät am Host") + th("Anschluss") + th("Tempo") + `<th><span class="pk-sr">Aktionen</span></th>`,
        devices.map((x) => {
          const port = `${x.busnum}-${x.usbpath}`;
          return `<tr><td class="pk-break--any">${esc(x.manufacturer || "")} ${esc(x.product || "")}<small class="pk-mono">${esc(x.vendid)}:${esc(x.prodid)}</small></td>
            <td data-label="Anschluss" class="pk-mono pk-nowrap">${esc(port)}</td><td data-label="Tempo" class="pk-nowrap">${x.speed >= 5000 ? "USB 3" : x.speed >= 480 ? "USB 2" : "langsam"}</td>
            <td class="pk-table__act">${used[port] ? pill("Durchgereicht", "green") : `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-port="${esc(port)}">Anschluss durchreichen</button>`}</td></tr>`;
        }).join("")));
    qsa("[data-port]", body).forEach((b) => b.onclick = () => change(b, { port: b.dataset.port }, "Durchgereicht."));
    qsa("[data-rm]", body).forEach((b) => b.onclick = () => change(b, { remove: b.dataset.rm }, "Entfernt."));
  };
  // change asks Proxmox VE; when it keeps USB ports to root@pam, it offers the command for the
  // host shell or a one-time login with the root password.
  const change = async (b, payload, okText) => {
    try {
      await run(b, async () => {
        try { await POST("/api/passthrough", { ...payload, ...target }); toast(okText); await draw(); }
        catch (e) { if (e.data?.need_root) rootBox(payload, e.data, okText); else throw e; }
      });
    } catch (e) { /* run reported it */ }
  };
  const rootBox = (payload, info, okText) => {
    qs("[data-root]", body)?.remove();
    const box = document.createElement("div");
    box.dataset.root = "1";
    box.className = "pk-stack";
    const pwId = "pt-pw-" + rid();
    box.innerHTML = `${callout("yellow", "Nur root@pam darf USB-Anschlüsse durchreichen", esc(info.error))}
      <h3 class="pb-st-formhead">Entweder: in der Shell von ${esc(info.node)} als root</h3>
      <p class="pk-help">Proxmox-Oberfläche → Knoten ${esc(info.node)} → Shell, dann:</p>${codeBlock(info.command)}
      <div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-reload>${icon("refresh")} Erledigt – neu laden</button></div>
      <h3 class="pb-st-formhead">Oder: mit dem root-Passwort von Proxmox VE</h3>
      <div class="pk-field"><label class="pk-label" for="${pwId}">root-Passwort von Proxmox VE</label>
        <div class="pk-inputrow"><input class="pk-input" type="password" id="${pwId}" data-pw autocomplete="off" placeholder="root-Passwort" aria-describedby="${pwId}-hint">
          <button class="pk-btn" type="button" data-asroot>Als root eintragen</button></div>
        <span class="pk-help" id="${pwId}-hint">Die Appliance meldet sich damit einmal als root@pam an und trägt den Anschluss ein. Das Passwort wird nicht gespeichert.</span>
        <span class="pk-error" data-rerr hidden></span></div>`;
    body.appendChild(box);
    box.scrollIntoView({ block: "nearest" });
    qs("[data-reload]", box).onclick = (e) => run(e.currentTarget, draw);
    const go1 = qs("[data-asroot]", box), pw = qs("[data-pw]", box), err = qs("[data-rerr]", box);
    const submit = () => {
      if (!pw.value) { pw.focus(); return; }
      err.hidden = true;
      pw.removeAttribute("aria-invalid");
      run(go1, async () => {
        try { await POST("/api/passthrough", { ...payload, ...target, password: pw.value }); pw.value = ""; delete d.dataset.dirty; toast(okText); await draw(); }
        catch (e) { pw.value = ""; err.innerHTML = `${icon("warn")}<span>${esc(e.message)}</span>`; err.hidden = false; pw.setAttribute("aria-invalid", "true"); pw.focus(); }
      });
    };
    go1.onclick = submit;
    pw.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } };
    pw.focus();
  };
  try { await draw(); } catch (e) { body.innerHTML = callout("red", "", esc(e.message)); }
}


// ---------- Festplatten ----------
const HEALTH = { ok: ["In Ordnung", "green"], warning: ["Beobachten", "yellow"], error: ["Bald tauschen", "red"], unknown: ["Keine Werte", ""] };
const HEALTH_RANK = { error: 0, warning: 1, unknown: 2, ok: 3 };
const DISK_KIND = { hdd: "Festplatte", ssd: "SSD", nvme: "NVMe-SSD", usb: "USB-Platte" };

// ---------- ZFS pools ----------
const ZSTATE = { ONLINE: ["In Ordnung", "green"], DEGRADED: ["Eingeschränkt", "yellow"], FAULTED: ["Ausgefallen", "red"], UNAVAIL: ["Fehlt", "red"],
  REMOVED: ["Entfernt", "red"], OFFLINE: ["Offline", "yellow"], SUSPENDED: ["Angehalten", "red"], AVAIL: ["Ersatz bereit", "green"], INUSE: ["Ersatz im Einsatz", "yellow"] };
const zstatePill = (s) => { const [l, t] = ZSTATE[s] || [s || "—", ""]; return pill(l, t); };
const zdevName = (n) => n.replace(/^\/dev\/disk\/by-id\//, "");
const zpoolKey = (z) => z.host + (z.source.startsWith("pve:") ? " (Proxmox VE)" : "");

// zscanLine: the running scrub/resilver with its progress, or when the last scrub ran.
function zscanLine(z) {
  const s = z.scan || {};
  if (s.running) {
    const what = s.kind === "resilver" ? "Resilver läuft – ZFS kopiert die Daten auf die neue Platte" : "Scrub läuft – ZFS prüft alle Daten";
    const known = s.percent > 0;
    const rest = known ? `${String(s.percent).replace(".", ",")}${NNBSP}%${s.eta ? ` · noch ${esc(s.eta)}` : ""}` : "liest den Pool erst ein";
    return `<div class="pb-live"><div class="pb-live__top pk-small"><span>${esc(what)}${s.paused ? " (pausiert)" : ""}</span><b class="pk-mono">${rest}</b></div>${progressBar({ percent: known ? s.percent : -1 }, what)}</div>`;
  }
  const parts = [];
  if (z.last_scrub) parts.push(`Letzter Scrub: ${fmtTime(z.last_scrub, true)}`);
  else parts.push("Noch kein Scrub gesehen");
  if (s.kind === "resilver" && s.done_at) parts.push(`Resilver fertig: ${fmtTime(s.done_at, true)}${s.errors ? `, ${s.errors} Fehler` : ""}`);
  return `<p class="pk-small pk-muted">${parts.map(esc).join(" · ")}</p>`;
}

// zpoolBlock: a pool with its devices as a tree, a part of the panel of its server.
function zpoolBlock(z, admin) {
  const rows = z.devices.map((d) => {
    const depth = `pb-depth-${Math.min(int(d.depth), 5)}`;
    if (!d.leaf) {
      return `<tr class="pb-zgroup"><td class="pk-break--any"><div class="${depth}"><b>${esc(d.name)}</b></div></td><td data-label="Zustand">${zstatePill(d.state)}</td><td data-label="Fehler L / S / P" class="pk-table__num"></td><td class="pk-table__act"></td></tr>`;
    }
    const guid = /^\d{6,}$/.test(d.name);
    const where = d.present ? esc(d.disk) : "nicht angeschlossen";
    const notes = [];
    if (d.msg) notes.push(esc(d.msg.replace(/^was /, "war ").replace("/dev/disk/by-id/", "")));
    if (d.in_replace) notes.push("wird gerade ersetzt");
    if (d.smart === "error" && d.state === "ONLINE") notes.push("SMART: bald tauschen");
    const errs = d.read + d.write + d.cksum;
    return `<tr${d.present ? "" : ' class="pk-table__off"'}><td class="pk-break--any"><div class="${depth}">
        <b>${esc(d.label || (guid ? "Fehlende Platte" : zdevName(d.name)))}</b>
        <small class="pk-mono">${where}${d.serial ? " · " + esc(d.serial) : ""}${d.size ? " · " + esc(fmtBytes(d.size)) : ""}</small>
        ${d.label || guid ? `<small class="pk-mono">${esc(guid ? "GUID " + d.name : zdevName(d.name))}</small>` : ""}</div></td>
      <td data-label="Zustand">${zstatePill(d.state)}${stLines(notes)}</td>
      <td data-label="Fehler L / S / P" class="pk-table__num pk-mono${errs ? " pb-red" : " pk-muted"}" data-pk-tip="Lesen / Schreiben / Prüfsumme">${int(d.read)} / ${int(d.write)} / ${int(d.cksum)}</td>
      <td class="pk-table__act">${admin && d.replace ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-zreplace="${esc(d.name)}" data-pool="${esc(z.id)}">${icon("refresh")} Platte tauschen</button>` : ""}</td></tr>`;
  }).join("");
  const probs = z.problems.map((p) => `<p class="pk-small ${z.status === "error" ? "pb-red" : "pb-yellow"}">${esc(p)}</p>`).join("");
  return `<div class="pb-pool">
    <div class="pk-pad pk-stack"><div class="pb-arch__head">${icon("database")}<div class="pb-st-grow pk-break--any"><h3 class="pb-arch__name">ZFS-Pool ${esc(z.name)}</h3><small class="pk-muted">${esc(fmtBytes(z.alloc))} von ${esc(fmtBytes(z.size))} belegt</small></div>${zstatePill(z.health)}</div>
      ${probs}${zscanLine(z)}</div>
    ${tableWrap(th("Gerät") + th("Zustand") + `<th class="pk-table__num"><span data-pk-tip="Lesen / Schreiben / Prüfsumme">Fehler L / S / P</span></th>` + `<th><span class="pk-sr">Aktionen</span></th>`, rows, "pb-zpool")}</div>`;
}

// zreplaceDialog guides through replacing a disk of a pool: identify the old disk by its serial
// number, pick the new one, clear it if needed and copy the command for the shell.
async function zreplaceDialog(poolID, dev, onDone) {
  let info;
  try { info = await GET(`/api/health/replace?pool=${enc(poolID)}&dev=${enc(dev)}`); }
  catch (e) { toastErr(e); return; }
  const d = openDialog(dialogHTML({
    title: `Platte tauschen – ${info.pool}`,
    body: `<div class="pk-stack" data-body></div>`,
    foot: `<button class="pk-btn" type="button" data-pk-close>Fertig</button>`,
  }), "pk-dialog--wide");
  let pick = "";
  const draw = () => {
    const o = info.old;
    const cands = info.candidates;
    if (!cands.some((c) => c.name === pick && !c.too_small)) pick = (cands.find((c) => !c.too_small) || {}).name || "";
    const c = cands.find((x) => x.name === pick);
    const host = info.local ? `${location.hostname}:8007` : info.address;
    const shell = info.kind === "pbs" ? "Proxmox Backup Server: Administration → Shell" : `Proxmox VE: Knoten ${esc(info.host)} → Shell`;
    const candList = cands.length ? `<div class="pk-stack" role="radiogroup" aria-label="Neue Platte">${cands.map((x) => `<label class="pk-check"><input type="radio" name="zc" value="${esc(x.name)}" ${x.name === pick ? "checked" : ""} ${x.too_small ? "disabled" : ""}>
        <span class="pk-break--any"><b>${esc(x.label)}</b> · Seriennummer <b class="pk-mono">${esc(x.serial || "—")}</b>
        <small class="pk-mono">${esc(x.name)} · ${esc(fmtBytes(x.size))}</small>
        <small>${x.too_small ? `<span class="pb-red">zu klein – die alte Platte hat ${esc(fmtBytes(o.size))}</span>` : x.empty ? "leer" : `<span class="pb-yellow">enthält noch ${esc(x.content)}</span>`}${x.stable ? "" : " · ohne WWN: der Befehl nennt sie /dev/" + esc(x.name) + " – dieser Name kann sich nach einem Neustart ändern"}</small></span></label>`).join("")}</div>`
      : `<p class="pk-small pk-muted">Keine freie Platte gefunden. Die neue Platte einbauen bzw. anschließen und dann „Neu suchen“.</p>`;
    const steps = [];
    steps.push(`<b>Alte Platte finden</b>
      <p class="pk-small">${esc(o.label || "Unbekannte Platte")} mit der Seriennummer <b class="pk-mono">${esc(o.serial || "unbekannt")}</b>${o.present ? ` – steckt gerade als ${esc(o.disk)}` : " – ist nicht mehr angeschlossen"}. Die Seriennummer steht auf dem Etikett der Platte; sdX-Namen ändern sich nach einem Neustart.</p>
      ${info.offline ? `<p class="pk-small">Hat der Server einen freien Anschluss, die neue Platte zusätzlich einbauen – ZFS liest beim Tausch dann noch von der alten, das ist sicherer. Sonst die alte erst aus dem Pool nehmen und dann ausbauen:</p>${codeBlock(info.offline)}` : ""}`);
    steps.push(`<div class="pk-actions"><b>Neue Platte wählen</b><button class="pk-link pk-small" type="button" data-rescan>Neu suchen</button></div>${candList}`);
    if (c && !c.empty) {
      steps.push(`<b>Neue Platte leeren</b>
        <p class="pk-small">Auf ${esc(c.label)} (${esc(c.serial)}) liegen noch ${esc(c.content)}. ZFS nimmt die Platte so nicht. Beim Leeren geht alles darauf verloren.</p>
        ${info.can_wipe ? `<div class="pk-actions"><button class="pk-btn pk-btn--delete pk-btn--small" type="button" data-wipe>${icon("trash")} Platte leeren</button><span class="pk-small pk-muted">oder in der Shell:</span></div>` : `<p class="pk-small">In der Shell:</p>`}
        ${codeBlock(c.wipe)}`);
    }
    steps.push(`<b>Tauschen</b>
      <p class="pk-small">Den Befehl in der Shell ausführen – ${shell}${host ? ` (<a href="https://${esc(host)}" target="_blank" rel="noopener">Oberfläche öffnen</a>)` : ""}.</p>
      ${c ? (c.empty ? codeBlock(c.command) : `<p class="pk-small pk-muted">Erst nach dem Leeren.</p>`) : `<p class="pk-small pk-muted">Erst eine neue Platte wählen.</p>`}`);
    steps.push(`<b>Warten und prüfen</b>
      <p class="pk-small">ZFS kopiert jetzt alles auf die neue Platte (Resilver) – das dauert Stunden. Den Fortschritt zeigt diese Seite; ist er fertig, meldet die Appliance „ZFS-Pool wieder vollständig“. Dann einmal alles prüfen lassen:</p>${codeBlock(info.scrub)}`);
    const box = qs("[data-body]", d);
    const top = box.scrollTop;
    box.innerHTML = `<p class="pk-muted">${esc(info.host)}. Proxmox bietet den Tausch nicht über seine Schnittstelle an: die Appliance sucht die Platten heraus, der Befehl läuft in der Shell.</p>
      ${info.resilver ? callout("", "Es läuft schon ein Resilver", "Ein Tausch jetzt startet ihn neu – sinnvoll, wenn er auf eine Platte läuft, die raus soll.") : ""}<ol class="pb-st-steps">${steps.map((s) => `<li><div class="pk-stack">${s}</div></li>`).join("")}</ol>`;
    box.scrollTop = top;
    // picking the new disk is no input to keep: "Fertig" closes without asking
    qsa('input[name="zc"]', d).forEach((r) => r.onchange = () => { pick = r.value; delete d.dataset.dirty; draw(); qs(`input[name="zc"][value="${CSS.escape(pick)}"]`, d)?.focus(); });
    qs("[data-rescan]", d).onclick = (e) => run(e.currentTarget, async () => { info = await GET(`/api/health/replace?pool=${enc(poolID)}&dev=${enc(dev)}`); draw(); });
    const wipe = qs("[data-wipe]", d);
    if (wipe) wipe.onclick = async () => {
      const token = await askPassword({ title: "Platte leeren", text: `${esc(c.label)} · Seriennummer <b>${esc(c.serial)}</b> (${esc(c.name)}): alles darauf geht verloren.`, button: "Leeren" });
      if (!token) return;
      await run(qs("[data-wipe]", d), async () => {
        info = await POST("/api/health/replace/wipe", { pool: poolID, dev, disk: c.name, serial: c.serial }, confirmHeader(token));
        draw();
      }, "Platte geleert.");
    };
  };
  draw();
  d.addEventListener("close", () => onDone && onDone());
}
const fmtYears = (h) => h < 0 ? "—" : h < 8766 ? `${Math.round(h / 730)} Monate` : `${(h / 8766).toFixed(1).replace(".", ",")} Jahre`;

// healthLine is the short health of an archive disk, as a line of its list ([name, value]).
function healthLine(h) {
  if (!h) return null;
  const [l, t] = HEALTH[h.status] || HEALTH.unknown;
  const what = h.status === "unknown" ? esc(h.note || "keine SMART-Werte") : (h.problems || []).length ? `<span class="${h.status === "error" ? "pb-red" : ""}">${esc(h.problems.join(" "))}</span>` : "keine Fehler";
  return ["Zustand", `${pill(l, t)} <span class="pk-small">${what}</span><small class="pb-block pk-muted">SMART geprüft ${esc(fmtAgo(h.last_check))}${h.hours > 0 ? ` · ${fmtYears(h.hours)} in Betrieb` : ""}</small>`];
}

// healthCell is the short health of a rotation disk in its table row.
function healthCell(h) {
  if (!h) return '<span class="pk-muted">noch nicht geprüft</span>';
  const [l, t] = HEALTH[h.status] || HEALTH.unknown;
  const sub = h.status === "warning" || h.status === "error" ? (h.problems || [])[0] || "" : h.hours > 0 ? `${fmtYears(h.hours)} in Betrieb` : h.note || "";
  return `${pill(l, t)}${sub ? `<small class="${h.status === "error" ? "pb-red" : h.status === "warning" ? "pb-yellow" : ""}">${esc(sub)}</small>` : ""}`;
}
// smartText is the same as one line of words, where the column gives way.
function smartText(h) {
  if (!h) return "SMART: noch nicht geprüft";
  const [l] = HEALTH[h.status] || HEALTH.unknown;
  const sub = h.status === "warning" || h.status === "error" ? (h.problems || [])[0] || "" : h.hours > 0 ? `${fmtYears(h.hours)} in Betrieb` : h.note || "";
  return `<span class="${h.status === "error" ? "pb-red" : h.status === "warning" ? "pb-yellow" : ""}">SMART: ${esc(l)}${sub ? " – " + esc(sub) : ""}</span>`;
}

PAGES["/festplatten"] = async (el, token) => {
  const SUB = "SMART-Werte der Platten, auf denen die Sicherungen liegen: Backup-Server, Wechsel- und Archiv-Platten und die Platten der Proxmox-VE-Knoten unter dieser Appliance. Geprüft wird täglich und gleich nach dem Einstecken.";
  let showAll = lsGet("pk95pb-disks-all") === "1";
  let last = [], lastMap = null, watch = { internal: true, usb: true }, lastPools = [];
  const admin = can("admin");
  const watchDialog = () => formDialog({ title: "Festplatten überwachen", button: "Speichern",
    text: "Was hier aus ist, prüft die Appliance nicht mehr und meldet dazu nichts – sinnvoll, wenn ein anderes Monitoring (z. B. Checkmk oder Zabbix) die Platten schon im Blick hat.",
    fields: [
      { name: "internal", label: "Eingebaute Platten überwachen", type: "checkbox", value: watch.internal, wide: true, hint: "Platten der Backup-Server und der Proxmox-VE-Knoten unter dieser Appliance – täglich." },
      { name: "usb", label: "USB-Platten überwachen", type: "checkbox", value: watch.usb, wide: true, hint: "Wechsel- und Archiv-Platten und alles, was per USB angeschlossen ist – gleich nach dem Einstecken und täglich." },
    ],
    submit: async (v) => {
      const r = await PUT("/api/health/watch", { internal: !!v.internal, usb: !!v.usb });
      draw(r.disks, r.map, r.watch, r.pools);
      toast(v.internal || v.usb ? "Überwachung gespeichert." : "Festplatten-Überwachung ausgeschaltet.");
    } });
  const checkBtn = (attr = "") => `<button class="pk-btn pk-btn--plain" type="button" data-check ${attr}>${icon("refresh")} Jetzt prüfen</button>`;
  const draw = (all, map, w, pl) => {
    if (token !== pageToken) return;
    last = all;
    if (map) lastMap = map;
    if (w) watch = w;
    if (pl) lastPools = pl;
    keepView(el, () => drawPage(all));
    const cb = qs("[data-all]", el);
    if (cb) cb.onchange = () => { showAll = cb.checked; lsSet("pk95pb-disks-all", showAll ? "1" : "0"); draw(last); };
    qsa("[data-check]", el).forEach((b) => b.onclick = (e) => run(e.currentTarget, async () => { const r = await POST("/api/health/check"); draw(r.disks, r.map, r.watch, r.pools); }, "Alle Platten geprüft."));
    qsa("[data-forget]", el).forEach((b) => b.onclick = () => run(b, async () => { await DEL("/api/health?id=" + enc(b.dataset.forget)); const r = await GET("/api/health"); draw(r.disks, r.map, r.watch, r.pools); }));
    qsa("[data-zreplace]", el).forEach((b) => b.onclick = () => zreplaceDialog(b.dataset.pool, b.dataset.zreplace, load));
    qsa("[data-watch]", el).forEach((b) => b.onclick = watchDialog);
  };
  const drawPage = (all) => {
    const watchBtn = admin ? `<button class="pk-btn pk-btn--plain" type="button" data-watch>${icon("cog")} Überwachung</button>` : "";
    if (!watch.internal && !watch.usb) {
      el.innerHTML = pageHead("Festplatten", "SMART-Werte der Platten, auf denen die Sicherungen liegen.", watchBtn) +
        `<div class="pk-panel">${empty("Festplatten-Überwachung ausgeschaltet", "Die Appliance liest keine SMART-Werte und meldet nichts zu den Platten – das übernimmt ein anderes Monitoring." + (admin ? "" : " Einschalten kann ein Administrator."), admin ? `<button class="pk-btn" type="button" data-watch>${icon("cog")} Überwachung einschalten</button>` : "", "heart")}</div>`;
      return;
    }
    const off = !watch.internal ? "Eingebaute Platten (Backup-Server, Proxmox-VE-Knoten)" : !watch.usb ? "USB-Platten (Wechsel- und Archiv-Platten)" : "";
    // Only what matters for the backup: real disks of the backup servers, USB disks and the
    // disks of a Proxmox VE node under this appliance. Virtual disks have no values of their own.
    const hidden = all.filter((d) => !d.relevant).length;
    const disks = showAll ? all : all.filter((d) => d.relevant);
    const n = (st) => disks.filter((d) => d.status === st && d.relevant).length;
    const groups = new Map();
    for (const d of disks) {
      const k = d.host + (d.source.startsWith("pve:") ? " (Proxmox VE)" : "");
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(d);
    }
    // ZFS pools sit with the disks of their server; one with a problem always shows
    const pools = new Map();
    for (const z of lastPools) {
      const k = zpoolKey(z);
      if (!groups.has(k) && z.status === "ok" && !showAll) continue;
      if (!groups.has(k)) groups.set(k, []);
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(z);
    }
    const badPools = lastPools.filter((z) => z.status === "error");
    const inPool = new Map();
    for (const z of lastPools) for (const dv of z.devices) if (dv.disk_id) inPool.set(dv.disk_id, z.name);
    const finding = (d) => {
      if (d.status === "unknown") return `<span class="pk-muted">${esc(d.note || "Keine SMART-Werte")}</span>`;
      const p = (d.problems || []).map((x) => `<span class="pb-block ${d.status === "error" ? "pb-red" : "pb-yellow"}">${esc(x)}</span>`).join("");
      const s = d.smart || {};
      const facts = [s.reallocated >= 0 ? `${s.reallocated} ersetzte Sektoren` : "", s.wearout >= 0 ? `Lebensdauer ${s.wearout} %` : ""].filter(Boolean).join(" · ");
      return p || `Keine Fehler${facts ? `<small>${esc(facts)}</small>` : ""}${d.info ? `<small>${esc(d.info)}</small>` : ""}`;
    };
    const row = (d) => {
      const [l, t] = HEALTH[d.status] || HEALTH.unknown;
      const s = d.smart || {};
      const use = d.use || (inPool.has(d.id) ? "ZFS-Pool " + inPool.get(d.id) : "") || (d.virtual ? "Virtuelle Platte" : DISK_KIND[d.type] || d.type || "—");
      const hours = s.power_on_hours >= 0 ? `${esc(fmtYears(s.power_on_hours))}<small>${s.power_on_hours.toLocaleString("de-DE")} Std.</small>` : NONE;
      const temp = s.temperature >= 0 ? `<span${s.temperature >= 60 ? ' class="pb-red"' : ""}>${int(s.temperature)}${NNBSP}°C</span>` : NONE;
      const when = d.virtual ? "—" : esc(fmtAgo(d.last_check)), seen = d.present ? "" : `gesehen ${esc(fmtAgo(d.last_seen))}`;
      const facts = [s.power_on_hours >= 0 ? `${fmtYears(s.power_on_hours)} in Betrieb` : "", s.temperature >= 0 ? `${int(s.temperature)}${NNBSP}°C` : ""].filter(Boolean).join(" · ");
      return `<tr${d.present ? "" : ' class="pk-table__off"'}>
        <td class="pk-break--any"><b>${esc(d.label)}</b><small class="pk-mono">${esc(d.disk.replace("/dev/", ""))} · ${esc(fmtBytes(d.size))}${d.serial ? " · " + esc(d.serial) : ""}</small><small class="pk-alt-1280">${esc(use)}</small></td>
        <td data-label="Zustand" data-value="${HEALTH_RANK[d.status] ?? 2}">${pill(l, t)}${d.present ? "" : `<small>nicht angeschlossen</small>`}${d.relevant ? "" : `<small>ohne Bezug zur Sicherung, keine Meldungen</small>`}<small class="pk-alt-1280">geprüft ${when}${seen ? " · " + seen : ""}</small></td>
        <td data-label="Verwendung" class="pk-col-1280 pk-break--any">${esc(use)}</td>
        <td data-label="Befund" class="pk-break">${finding(d)}${facts ? `<small class="pk-alt-1440${s.temperature >= 60 ? " pb-red" : ""}">${esc(facts)}</small>` : ""}</td>
        <td data-label="In Betrieb" data-value="${s.power_on_hours >= 0 ? s.power_on_hours : -1}" class="pk-table__num pk-col-1440">${hours}</td>
        <td data-label="Temperatur" data-value="${s.temperature >= 0 ? s.temperature : -1}" class="pk-table__num pk-col-1440">${temp}</td>
        <td data-label="Geprüft" data-value="${int(d.last_check)}" class="pk-col-1280 pk-nowrap">${when}${seen ? `<small>${seen}</small>` : ""}</td>
        <td class="pk-table__act">${d.present ? "" : `<button class="pk-iconbtn pk-iconbtn--red" type="button" ${tip(`${d.label} (${d.serial || d.disk}) aus der Liste entfernen`)} data-forget="${esc(d.id)}">${icon("trash")}</button>`}</td></tr>`;
    };
    const bad = n("error"), warn = n("warning");
    const order = [...groups.keys()].sort((a, b) => (a.includes("(Proxmox VE)") - b.includes("(Proxmox VE)")) || a.localeCompare(b, "de"));
    const head = sortTh("Platte") + sortTh("Zustand") + sortTh("Verwendung", "pk-col-1280") + th("Befund") + sortTh("In Betrieb", "pk-table__num pk-col-1440") + sortTh("Temp.", "pk-table__num pk-col-1440") + sortTh("Geprüft", "pk-col-1280") + `<th><span class="pk-sr">Aktionen</span></th>`;
    const hostPanel = (host, list) => {
      const pl = pools.get(host) || [];
      const count = `${list.length} ${list.length === 1 ? "Platte" : "Platten"}${pl.length ? ` · ${pl.length} ${pl.length === 1 ? "ZFS-Pool" : "ZFS-Pools"}` : ""}`;
      return `<section class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title pk-break--any">${esc(host)}</h2><span class="pk-small pk-muted">${esc(count)}</span></div>
        ${list.length ? tableWrap(head, list.map(row).join(""), "pb-health", `data-table="disks:${esc(host)}"`) : ""}
        ${pl.map((z) => zpoolBlock(z, admin)).join("")}</section>`;
    };
    el.innerHTML = pageHead("Festplatten", esc(SUB),
      `${hidden ? `<label class="pk-check"><input type="checkbox" data-all ${showAll ? "checked" : ""}><span>Alle Platten (${hidden} weitere)</span></label>` : ""}${checkBtn()}${watchBtn}`) +
      (off ? `<div class="pk-note pk-note--slim" role="note">${icon("info")}<div>${esc(off)} überwacht die Appliance nicht – das übernimmt ein anderes Monitoring.${admin ? ` <button class="pk-link" type="button" data-watch>Ändern</button>` : ""}</div></div>` : "") +
      badPools.map((z) => callout("red", `ZFS-Pool ${z.name} auf ${z.host}: ${ZSTATE[z.health]?.[0] || z.health}`, esc(z.problems.join(" ")) + " Fällt jetzt noch eine Platte aus, sind die Daten verloren." + (admin && z.devices.some((d) => d.replace) ? " „Platte tauschen“ unten am Pool führt Schritt für Schritt durch den Tausch." : ""))).join("") +
      (bad ? callout("red", `${bad} ${bad === 1 ? "Platte sollte" : "Platten sollten"} bald ersetzt werden`, "Unlesbare oder schwebende Sektoren, neue Lesefehler einer SSD bzw. ein nicht bestandener Selbsttest: Die Platte kann jederzeit ausfallen. Liegt eine Wechselplatte darauf, aus dem Satz nehmen und eine neue hinzufügen.") : "") +
      (!bad && warn ? callout("yellow", `${warn} ${warn === 1 ? "Platte zeigt" : "Platten zeigen"} erste Verschleißspuren`, "Noch kein Grund zur Sorge, aber im Blick behalten. Wächst die Zahl der ersetzten Sektoren oder der Lesefehler, kommt eine neue Meldung.") : "") +
      (groups.size ? order.map((host) => hostPanel(host, groups.get(host))).join("") :
        `<div class="pk-panel">${empty("Noch keine Platte geprüft", "Die erste Prüfung läuft wenige Minuten nach dem Start. Mit „Jetzt prüfen“ geht es sofort.", checkBtn('data-fk="check-empty"').replace("pk-btn--plain", ""), "heart")}</div>`) +
      `<p class="pk-small pk-muted">Virtuelle Platten haben keine SMART-Werte – die echten Platten darunter findet und prüft die Appliance über Proxmox VE (Recht Sys.Audit): bei ihrer eigenen VM und bei Backup-Servern, die als VM laufen. Andere Platten der Knoten erscheinen nur unter „Alle Platten“ und lösen keine Meldung aus. Manche USB-Gehäuse geben keine Werte weiter.</p>` +
      (lastMap && lastMap.lines.length ? `<details class="pk-more pb-more" data-keep="diskmap"><summary>${icon("chevron-down")}<span>So wurden die Platten unter den Sicherungen gefunden${lastMap.at ? ` <span class="pk-small pk-muted">(${esc(fmtAgo(lastMap.at))})</span>` : ""}</span></summary>
        <div class="pk-stack"><ul class="pb-list">${lastMap.lines.map((l) => `<li${/keine|nicht|unbekannt/.test(l) ? ' class="pb-yellow"' : ""}>${esc(l)}</li>`).join("")}</ul>${lastMap.found ? "" : `<p class="pk-small">Ohne gefundene VM zählen alle Platten der Knoten.</p>`}</div></details>` : "");
  };
  el.innerHTML = pageHead("Festplatten", esc(SUB)) + loadingPanel();
  const load = async () => { const r = await GET("/api/health"); draw(r.disks, r.map, r.watch, r.pools); };
  await load();
  every(60000, token, load);
};
