// PK95 ProxBackup web UI: NFS & SMB shares, removable disks, archive disks, disks and ZFS pools.
"use strict";

// ---------- NFS & SMB ----------
PAGES["/freigaben"] = async (el, token) => {
  await loadConn();
  const draw = async () => {
    const r = await GET("/api/shares");
    if (token !== pageToken) return;
    const list = r.shares;
    el.innerHTML = pageHead("NFS & SMB", "Netzwerkfreigaben (z. B. ein NAS), die auf einem Backup-Server eingehängt werden. Darauf legst du einen Datastore an – die Sicherungen landen dann auf dem NAS.",
      `<button class="btn" type="button" data-add>${icon("plus")} Freigabe hinzufügen</button>`) +
      (list.length ? `<div class="panel flush"><div class="table-wrap"><table class="resp"><thead><tr><th>Freigabe</th><th>Eingehängt auf</th><th>Status</th><th style="min-width:160px">Belegung</th><th>Datastore</th><th></th></tr></thead><tbody>
      ${list.map((s) => `<tr><td data-l="Freigabe"><div class="t-main">${esc(s.name)} <span class="tag">${s.type === "cifs" ? "SMB" : "NFS"}</span></div><div class="t-sub mono">${esc(s.source)}</div></td>
        <td data-l="Eingehängt auf"><div class="small">${esc(s.server_name || s.server_id)}</div><div class="t-sub mono">/mnt/pk95/${esc(s.id)}</div></td>
        <td data-l="Status">${s.mounted ? pill("Eingehängt", "green", true) : pill("Nicht eingehängt", "rose")}${s.error ? `<div class="t-sub bad">${esc(s.error)}</div>` : ""}</td>
        <td data-l="Belegung">${s.mounted ? usageBar(s.used, s.total) + `<div class="t-sub">${fmtBytes(s.avail)} frei</div>` : "—"}</td>
        <td data-l="Datastore">${s.store ? `<a href="/datastores?server=${esc(s.server_id)}" data-go><b>${esc(s.store)}</b></a>` : `<button class="btn gray sm" type="button" data-store="${esc(s.server_id)}">${icon("plus")} Datastore anlegen</button>`}</td>
        <td class="act"><div class="row-actions">
          <button class="btn gray sm" type="button" data-mount="${esc(s.id)}" data-on="${s.mounted ? 0 : 1}">${s.mounted ? "Aushängen" : "Einhängen"}</button>
          <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${esc(s.id)}">${icon("pencil")}</button>
          <button class="ib red" type="button" title="Entfernen" aria-label="Entfernen" data-del="${esc(s.id)}">${icon("trash")}</button></div></td></tr>`).join("")}
      </tbody></table></div></div>` : empty("Noch keine Freigabe", "Zum Beispiel ein Ordner auf einer Synology oder QNAP. Für den PBS in dieser Appliance klappt es sofort; für einen externen PBS braucht die Appliance dort SSH-Zugang.", `<button class="btn" type="button" data-add2>${icon("plus")} Freigabe hinzufügen</button>`, "folder")) +
      `<div class="grid"><div class="panel"><div class="panel-head"><div class="panel-title">NFS auf dem NAS</div></div><p class="muted" style="font-size:14px">Freigabe für die IP des Backup-Servers mit Lese-/Schreibrecht. PBS schreibt als Benutzer <code>backup</code> (UID 34): bei Synology „Keine Zuordnung“ bzw. <code>no_root_squash</code> wählen, sonst kann der Datastore nicht angelegt werden.</p></div>
       <div class="panel"><div class="panel-head"><div class="panel-title">SMB auf dem NAS</div></div><p class="muted" style="font-size:14px">Ein eigener Benutzer mit Schreibrecht auf den Ordner. Eingehängt wird mit SMB 3.0 und UID 34 (<code>backup</code>). NFS ist für PBS meist schneller und robuster als SMB.</p></div></div>`;
    qsa("[data-add], [data-add2]", el).forEach((b) => b.onclick = () => shareForm(null, draw));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => shareForm(list.find((s) => s.id === b.dataset.edit), draw));
    qsa("[data-store]", el).forEach((b) => b.onclick = () => datastoreCreate(state.servers.find((s) => s.id === b.dataset.store), () => go("/datastores?server=" + b.dataset.store)));
    qsa("[data-mount]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/shares/${b.dataset.mount}/${b.dataset.on === "1" ? "mount" : "unmount"}`); await draw(); }, b.dataset.on === "1" ? "Eingehängt." : "Ausgehängt."));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const s = list.find((x) => x.id === b.dataset.del);
      if (await confirmDialog({ title: `Freigabe ${s.name} entfernen?`, text: "Die Freigabe wird ausgehängt und nicht mehr beim Start eingebunden. Die Daten auf dem NAS bleiben erhalten.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/shares/${s.id}`); await draw(); }, "Entfernt.");
    });
  };
  el.innerHTML = pageHead("NFS & SMB", "Lade …");
  await draw();
  every(30000, token, draw);
};

function shareForm(s, done) {
  const edit = !!s;
  s = s || { type: "nfs", server_id: state.servers.find((x) => x.local)?.id || state.servers[0]?.id };
  formDialog({
    title: edit ? `${s.name} bearbeiten` : "Freigabe hinzufügen", ic: "folder",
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
    extraButtons: `<button class="btn gray" type="button" data-test>${icon("check")} Verbindung testen</button>`,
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
const DISK_STATE = {
  absent: ["Nicht angesteckt", ""], idle: ["Angesteckt", "blue"], running: ["Kopiert …", "blue"],
  ready: ["Fertig – abziehen", "green"], error: ["Fehler", "rose"],
};
const PHASE = { pruning: "räumt auf", gc: "gibt Speicher frei", unmounting: "hängt aus", mounting: "hängt ein", rebuilding: "wird neu aufgesetzt", verifying: "wird zurückgelesen" };

PAGES["/wechselplatten"] = async (el, token) => {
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
    el.innerHTML = pageHead("Wechselplatten", "USB-Platten, die sich abwechseln: Eine steckt am Backup-Server und bekommt die Kopie, die andere liegt sicher außer Haus. Getauscht wird täglich oder wöchentlich.",
      `${state.hasLocal ? `<button class="btn gray" type="button" data-usb>${icon("usb")} USB an diese VM durchreichen</button>` : ""}<button class="btn gray" type="button" data-archive>${icon("archive")} Archiv-Sicherung</button><button class="btn" type="button" data-add>${icon("plus")} Satz anlegen</button>`) +
      (rots.length ? rots.map((x) => `
      <div class="panel">
        <div class="panel-head"><div><div class="panel-title">${esc(x.name)}</div>
          <div class="muted small">${x.mode === "direct" ? `<span class="pill blue">Direkt auf USB</span> ` : ""}${x.rhythm === "weekly" ? `Wechsel wöchentlich am ${["", ...DAY_LONG][x.swap_day]}` : "Wechsel täglich"}
          ${x.mode === "direct" ? `· <b>${esc(x.source_name || x.cluster)}</b> sichert ${x.guests ? "die Server " + esc(x.guests.split(",").join(", ")) : "alle VMs und Container"} täglich um ${esc(x.time)} direkt auf die angesteckte Platte · Platten an <b>${esc(x.server_name)}</b>
          · auf jeder Platte bleiben ${esc(diskKeepText(x))}` : `· Quelle <b>${esc(x.source_name)}</b> / ${esc(x.source_store)} · Platten an <b>${esc(x.server_name)}</b>
          · ${x.time ? "Kopie täglich um " + esc(x.time) : ""}${x.time && x.run_on_mount ? " und " : ""}${x.run_on_mount ? "beim Anstecken" : ""}
          · kopiert ${transferText(x.transfer_last)} je VM/CT${x.keep_last === 1 && !x.keep_daily && !x.keep_weekly && !x.keep_monthly ? ", auf der Platte bleibt nur die neueste" : ""}`}</div></div>
          <div class="actions"><button class="btn gray sm" type="button" data-plan="${x.id}">${icon("calendar")} Wechselplan</button><button class="btn gray sm" type="button" data-adddisk="${x.id}">${icon("plus")} Platte hinzufügen</button>
            <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${x.id}">${icon("pencil")}</button>
            <button class="ib red" type="button" title="Satz entfernen" aria-label="Satz entfernen" data-del="${x.id}">${icon("trash")}</button></div></div>
        ${x.error ? callout("red", "Backup-Server nicht erreichbar", esc(x.error)) : ""}
        ${x.overdue ? callout("yellow", `${x.mode === "direct" ? "Sicherung" : "Kopie"} überfällig`, `Letzte erfolgreiche ${x.mode === "direct" ? "Sicherung" : "Kopie"}: ${esc(fmtTime(x.last_copy, true))}.`) : ""}
        ${x.mode === "direct" && x.disks.length === 1 ? callout("yellow", "Nur eine Platte im Satz", "Jede Sicherung liegt nur auf dieser Platte. Geht sie kaputt oder verloren, sind alle Stände weg. Empfehlung: eine zweite Platte hinzufügen und im Wechsel außer Haus lagern.", `<button class="btn sm" type="button" data-adddisk="${x.id}">${icon("plus")} Platte hinzufügen</button>`) : ""}
        ${x.disks.filter((d) => d.damaged && !d.phase).map((d) => damageCallout(x, d)).join("")}
        ${!x.unmount_on_done && x.disks.length ? callout("yellow", "Platten bleiben nach der Kopie eingehängt",
          `Wer eine eingehängte Platte abzieht, riskiert Datenverlust auf der Platte. Empfehlung: „Nach der Kopie aushängen“ einschalten – dann kann jede fertige Platte gefahrlos gezogen werden.${x.disks.some((d) => d.unplugged_at) ? ` Zuletzt wurde eine Platte am ${esc(fmtTime(Math.max(...x.disks.map((d) => d.unplugged_at || 0))))} eingehängt abgezogen.` : ""}`,
          `<button class="btn sm" type="button" data-autounmount="${x.id}">Einschalten</button>`) : ""}
        ${planCallout(x)}
        ${foreignCallouts(x)}
        <div data-space="${x.id}">${x.disks.length ? spaceBlock(x, spaceCache[x.id]?.e) : ""}</div>
        ${(x.plan_today || x.plan_next) && !x.disks.some((d) => d.state === "ready") ? "" : callout(x.disks.some((d) => d.state === "ready") ? "green" : "", x.hint,
          `Nächster Wechsel: ${esc(x.next_swap || "—")} · Letzte ${x.mode === "direct" ? "Sicherung" : "Kopie"}: ${esc(fmtAgo(x.last_copy))}${x.unmount_on_done ? ` · Platten werden nach der ${x.mode === "direct" ? "Sicherung" : "Kopie"} ausgehängt` : ""}`, "", "mb16")}
        ${x.disks.length ? `<div class="table-wrap"><table class="resp disk-table"><thead><tr><th>Platte</th><th>Status</th><th>Letzte ${x.mode === "direct" ? "Sicherung" : "Kopie"}</th><th>Belegung</th><th>Zustand</th><th></th></tr></thead><tbody>${x.disks.map((d) => {
          const [l0, t] = DISK_STATE[d.state] || DISK_STATE.absent;
          const l = x.mode === "direct" && d.state === "running" ? "Sichert …" : l0;
          const cls = d.state === "ready" ? "ready" : d.state === "error" ? "error" : d.present ? "present" : "";
          const busy = d.running || !!d.phase;
          const problem = d.damaged || busy ? "" : d.last_fail > d.last_ok ? `${fmtTime(d.last_fail)} ${d.last_error || ""}` : d.partial ? `unvollständig, nicht gesichert: ${d.partial}` : d.error || "";
          return `<tr class="disk-row ${cls}">
            <td data-l="Platte"><div class="disk-cell"><span class="disk-ic">${icon("disk")}</span><div><div class="t-main">${esc(d.label)}${d.today ? ` <span class="today-tag">heute dran</span>` : ""}</div><div class="t-sub"><span class="mono">${esc(d.store)}</span>${d.plan ? ` · ${esc(d.plan)}` : ""}</div></div></div></td>
            <td data-l="Status">${d.orphan ? pill("Abgezogen ohne Aushängen", "amber", true) : d.damaged && !d.phase ? pill("Beschädigt", "rose", true) : pill(d.phase ? PHASE[d.phase] || d.phase : l, t, true, d.state === "running" || !!d.phase)}${d.verify_next && !d.phase && !d.damaged ? `<div class="t-sub">wird nach der nächsten Kopie zurückgelesen</div>` : ""}${d.stale ? `<div class="t-sub warnc"${d.stale_hint ? ` title="${esc("Lange nicht angesteckt: " + d.stale_hint)}"` : ""}>lange nicht angesteckt${d.stale_hint ? " " + icon("info", "sm") : ""}</div>` : ""}</td>
            <td data-l="${x.mode === "direct" ? "Letzte Sicherung" : "Letzte Kopie"}" class="nowrap">${d.last_ok ? `${esc(fmtAgo(d.last_ok))}<div class="t-sub">${esc(fmtTime(d.last_ok, true))}</div>` : '<span class="muted">noch keine</span>'}${problem ? `<div class="t-sub bad">${esc(problem)}</div>` : ""}</td>
            <td data-l="Belegung" class="bar-cell">${d.total ? usageBar(d.used, d.total) : '<span class="muted small">—</span>'}
              <div data-live="${esc(d.label)}" hidden><div class="flex small"><span class="grow" data-live-text></span><b class="mono" data-live-pct></b></div><div class="pbar"><span></span></div></div></td>
            <td data-l="Zustand">${healthCell(d.health)}</td>
            <td class="act"><div class="row-actions">
              ${d.present && !d.running && !d.phase ? `<button class="btn sm" type="button" title="${x.mode === "direct" ? "Jetzt auf diese Platte sichern" : "Jetzt kopieren"}" data-run="${x.id}|${d.key}">${icon("play")}<span class="lbl">${x.mode === "direct" ? "Sichern" : "Kopieren"}</span></button>` : ""}
              ${d.mounted && !d.running ? `<button class="btn gray sm" type="button" title="Aushängen – danach kann die Platte abgezogen werden" data-eject="${x.id}|${d.key}">${icon("eject")}<span class="lbl">Aushängen</span></button>` : ""}
              <button class="ib red" type="button" title="Aus dem Satz nehmen" aria-label="Aus dem Satz nehmen" data-rmdisk="${x.id}|${d.key}|${esc(d.label)}">${icon("x")}</button></div></td></tr>`; }).join("")}</tbody></table></div>` :
          empty("Noch keine Platte im Satz", "Platte anstecken und „Platte hinzufügen“ wählen. Für einen sinnvollen Wechsel mindestens zwei Platten.", `<button class="btn sm" type="button" data-adddisk="${x.id}">${icon("plus")} Platte hinzufügen</button>`, "disk")}
      </div>`).join("") :
      empty("Noch kein Wechselplatten-Satz", "Ein Satz sind zwei oder mehr USB-Platten (z. B. „Montag“ bis „Freitag“ oder „Woche A“ und „Woche B“). Jede Platte wird ein eigener Wechsel-Datastore; die Appliance kopiert die Sicherungen darauf, räumt auf, hängt die Platte aus und meldet, wann gewechselt werden kann.", `<button class="btn" type="button" data-add2>${icon("plus")} Satz anlegen</button>`, "disk")) +
      archivePanel(archives) +
      `<div class="${state.hasLocal ? "grid" : ""}"><div class="panel"><div class="panel-head"><div class="panel-title">So läuft ein Wechsel</div></div><ol class="steps">
        <li><span>${state.hasLocal ? "Platte anstecken – am Backup-Server oder (über USB-Durchreichung) an dieser VM." : "Platte am Backup-Server anstecken."}</span></li>
        <li><span>Der Backup-Server hängt sie ein, die Appliance startet die Kopie (sofort oder zur eingestellten Uhrzeit).</span></li>
        <li><span>Danach wird auf der Platte nach den Aufbewahrungsregeln aufgeräumt und sie wird ausgehängt.</span></li>
        <li><span>„Fertig – abziehen“ erscheint, optional kommt eine Benachrichtigung. Platte abziehen und außer Haus bringen.</span></li></ol></div>
       ${state.hasLocal ? `<div class="panel"><div class="panel-head"><div class="panel-title">Platte an dieser VM</div></div><p class="muted" style="font-size:14px">Steckt die Platte am Proxmox-Host, reicht die Appliance den <b>USB-Anschluss</b> an diese VM durch (nicht das Gerät). So erscheint jede Platte, die später in diesem Anschluss steckt, automatisch – ideal zum Wechseln. Voraussetzung: Proxmox VE ist unter „Proxmox VE“ eingetragen.</p>
        <div class="mt"><button class="btn gray" type="button" data-usb2>${icon("usb")} USB-Anschluss durchreichen</button></div></div>` : ""}</div>`;
    drawRunning();
    // Space per disk: estimated by the appliance, fetched once in a few minutes per set.
    for (const x of rots.filter((y) => y.disks.length)) {
      const c = spaceCache[x.id];
      if (c && Date.now() - c.at < 300000) continue;
      spaceCache[x.id] = { at: Date.now(), e: c?.e };
      GET(`/api/rotations/${x.id}/space`).then((e) => {
        spaceCache[x.id] = { at: Date.now(), e };
        const box = qs(`[data-space="${x.id}"]`, el);
        if (box && token === pageToken) { box.innerHTML = spaceBlock(x, e); bindSpace(box, rots, draw); }
      }).catch(() => {});
    }
    qsa("[data-space]", el).forEach((box) => bindSpace(box, rots, draw));
    qsa("[data-add], [data-add2]", el).forEach((b) => b.onclick = () => rotationForm(null, draw));
    qsa("[data-usb], [data-usb2]", el).forEach((b) => b.onclick = passthroughDialog);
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
      const ok = await confirmDialog({ title: `„${d.label}“ neu aufsetzen?`, button: x.mode === "direct" ? "Formatieren und neu sichern" : "Formatieren und neu kopieren", ic: "refresh",
        text: x.mode === "direct" ? `Alles auf der Platte wird gelöscht und sie wird neu formatiert. Danach sichert ${esc(x.source_name)} sofort neu auf die Platte und die Appliance liest alles zurück, um zu prüfen, ob sie zuverlässig speichert. <b>Alle älteren Stände auf dieser Platte gehen dabei verloren</b> – es gibt sie nirgends sonst.`
          : `Alles auf der Platte wird gelöscht, sie wird neu formatiert und mit den Sicherungen von ${esc(x.source_name)} / ${esc(x.source_store)} neu befüllt. Danach liest die Appliance alles von der Platte zurück, um zu prüfen, ob sie zuverlässig speichert.${keeps ? "" : " <b>Ältere Stände, die nur auf dieser Platte liegen, gehen dabei verloren.</b>"}` });
      if (!ok) return;
      await run(b, async () => { await POST(`/api/rotations/${rid}/disks/${k}/rebuild`); setTimeout(draw, 1500); }, "Die Platte wird neu aufgesetzt – das dauert je nach Größe einige Minuten.");
    });
    qsa("[data-adddisk]", el).forEach((b) => b.onclick = () => addDiskForm(rots.find((x) => x.id === b.dataset.adddisk), draw));
    qsa("[data-adopt]", el).forEach((b) => b.onclick = async () => {
      const [rid, k, dev] = b.dataset.adopt.split("|");
      const x = rots.find((r1) => r1.id === rid), d = x.disks.find((d1) => d1.key === k), f = x.foreign.find((f1) => f1.name === dev);
      const ok = await confirmDialog({ title: `Als „${d.label}“ neu aufsetzen?`, button: "Formatieren und neu befüllen", ic: "refresh",
        text: `Alles auf <b>${esc(foreignName(f))}</b> (/dev/${esc(f.name)}, ${esc(fmtBytes(f.size))}${f.uuid ? `, Kennung ${esc(f.uuid.slice(0, 8))}…` : ""}) wird gelöscht. Die Platte wird als „${esc(d.label)}“ formatiert, ${x.mode === "direct" ? `${esc(x.source_name)} sichert sofort darauf` : `mit den Sicherungen von ${esc(x.source_name)} / ${esc(x.source_store)} neu befüllt`} und danach vollständig zurückgelesen.` });
      if (!ok) return;
      await run(b, async () => { await POST(`/api/rotations/${rid}/disks/${k}/adopt`, { disk: dev, serial: f.serial || "" }); setTimeout(draw, 1500); }, `„${d.label}“ wird neu aufgesetzt – das dauert je nach Größe einige Minuten.`);
    });
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const x = rots.find((y) => y.id === b.dataset.del);
      if (await confirmDialog({ title: `Satz „${x.name}“ entfernen?`, text: x.mode === "direct" ? "Der Sicherungsjob in Proxmox VE wird gelöscht – danach sichert niemand mehr auf diese Platten. Die Platten mit ihren Sicherungen und ihre Speicher in Proxmox VE (zum Wiederherstellen) bleiben erhalten." : "Die Kopierjobs werden gelöscht. Die Wechsel-Datastores und die Sicherungen auf den Platten bleiben erhalten.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/rotations/${x.id}`); await draw(); }, "Entfernt.");
    });
    qsa("[data-run]", el).forEach((b) => b.onclick = () => { const [r1, k] = b.dataset.run.split("|"); run(b, async () => { await POST(`/api/rotations/${r1}/disks/${k}/run`); setTimeout(draw, 1500); }, rots.find((y) => y.id === r1)?.mode === "direct" ? "Sicherung gestartet." : "Kopie gestartet."); });
    qsa("[data-eject]", el).forEach((b) => b.onclick = () => run(b, async () => { const [r1, k] = b.dataset.eject.split("|"); await POST(`/api/rotations/${r1}/disks/${k}/eject`); await draw(); }, "Ausgehängt – die Platte kann abgezogen werden."));
    qsa("[data-rmdisk]", el).forEach((b) => b.onclick = async () => {
      const [r1, k, label] = b.dataset.rmdisk.split("|");
      const direct = rots.find((y) => y.id === r1)?.mode === "direct";
      if (await confirmDialog({ title: `${label} aus dem Satz nehmen?`, text: direct ? "Auf diese Platte wird nicht mehr gesichert. Datastore und Sicherungen auf der Platte bleiben erhalten." : "Der Kopierjob für diese Platte wird gelöscht. Datastore und Daten auf der Platte bleiben erhalten.", button: "Herausnehmen" }))
        run(b, async () => { await DEL(`/api/rotations/${r1}/disks/${k}`); await draw(); }, "Herausgenommen.");
    });
  };
  el.innerHTML = pageHead("Wechselplatten", "Lade …");
  await draw();
  every(3000, token, () => (document.hidden ? null : draw(false)));
};

const spaceCache = {};

// spaceText: one line on what one disk of a set needs.
function spaceText(e) {
  const parts = [`${e.guests} Server`, `je ${e.keep} ${e.keep === 1 ? "Stand" : "Stände"}${e.span_days ? ` über ${e.span_days} Tage` : ""}`,
    `Grundbestand ${fmtBytes(e.base)}`];
  if (e.per_day) parts.push(`Änderungen ca. ${fmtBytes(e.per_day)} am Tag`);
  return parts.join(" · ");
}

// spaceBlock: does one disk of the set hold what it is meant to hold?
function spaceBlock(x, e) {
  if (!e || !e.guests) return "";
  const rough = e.rough?.length ? `<div class="t-sub">Noch ohne Sicherungsprotokoll, mit der Größe ihrer Platten gerechnet (eher zu hoch): ${esc(e.rough.join(", "))}</div>` : "";
  const edit = can("admin") ? `<button class="btn sm" type="button" data-spaceedit="${x.id}">${icon("pencil")} Aufbewahrung ändern</button>` : "";
  if (e.fits === "no") {
    const fix = [e.suggest ? `Aufbewahrung auf <b>${esc(e.suggest)}</b> verringern` : "", e.min_disk ? `Platten mit mindestens <b>${esc(fmtDisk(e.min_disk))}</b> verwenden` : ""].filter(Boolean).join(" oder ");
    const head = e.keep_all ? `Nichts wird gelöscht – „${esc(e.label)}“ ist in etwa ${esc(fmtDays(e.lasts_days))} voll` : "Platten zu klein für die Aufbewahrung";
    return callout("yellow", head, `Auf jede Platte kommen voraussichtlich <b>${esc(fmtBytes(e.need))}</b> (mit 20 % Reserve), die kleinste („${esc(e.label)}“) hat ${esc(fmtBytes(e.smallest))}. ${fix ? "Abhilfe: " + fix + "." : ""}<div class="t-sub">${esc(spaceText(e))}</div>${rough}`, edit);
  }
  const verdict = e.fits === "yes" ? ` – kleinste Platte ${esc(fmtBytes(e.smallest))}, <span class="okc">passt</span>` : "";
  return `<div class="space-line"><span class="space-ic">${icon("disk", "sm")}</span><div>Platzbedarf je Platte: ca. <b>${esc(fmtBytes(e.need))}</b>${verdict}<div class="t-sub">${esc(spaceText(e))}${e.keep_all && e.lasts_days ? ` · nichts wird gelöscht: voll in etwa ${esc(fmtDays(e.lasts_days))}` : ""}</div>${rough}</div></div>`;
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
function foreignCallouts(x) {
  const away = x.disks.filter((d) => !d.present && !d.phase && !d.running);
  return (x.foreign || []).map((f) => {
    const what = `${esc(foreignName(f))} · ${esc(fmtBytes(f.size))} · /dev/${esc(f.name)}`;
    const adopt = can("admin") ? away.map((d) => `<button class="btn ${f.blank ? "gray " : ""}sm" type="button" data-adopt="${x.id}|${d.key}|${esc(f.name)}">${icon("refresh")} Als „${esc(d.label)}“ einrichten</button>`).join("") : "";
    if (f.blank) return callout("", `Neue Platte angesteckt an ${x.server_name}`, `${what} – noch leer. Als weitere Platte in den Satz aufnehmen oder als Ersatz für eine fehlende.`,
      `<button class="btn sm" type="button" data-adddisk="${x.id}">${icon("plus")} Platte hinzufügen</button>${adopt}`);
    return callout("yellow", `Platte angesteckt, die zu keinem Datastore gehört`,
      `${what}${f.uuid ? ` · Kennung <span class="mono">${esc(f.uuid.slice(0, 8))}…</span>` : ""}. ${esc(x.server_name)} hängt sie deshalb nicht ein. ` +
      (away.length ? `Ist es eine Platte dieses Satzes, passt ihr Datastore nicht mehr zu ihr (etwa nach Formatieren an einem anderen Rechner) – dann als die fehlende Platte neu einrichten. Alles auf ihr wird dabei gelöscht.` : `Alle Platten dieses Satzes sind da; gehört sie nicht dazu, einfach abziehen.`) +
      ` Trägt sie Sicherungen von anderswo, unten bei den Archiv-Platten „Fremde Platte einlesen“ wählen.`, adopt);
  }).join("");
}

const TRANSFER_OPTIONS = [[1, "Nur die neueste Sicherung"], [2, "Die neuesten 2"], [3, "Die neuesten 3"], [7, "Die neuesten 7"], [14, "Die neuesten 14"], [0, "Alle Sicherungen"]];
const transferText = (n) => (!n ? "alle Sicherungen" : n === 1 ? "nur die neueste Sicherung" : `die neuesten ${n} Sicherungen`);

// damageCallout recommends formatting a disk whose files cannot be read any more.
function damageCallout(x, d) {
  const src = `${x.source_name} / ${x.source_store}`;
  const plug = d.present ? "" : " <b>Dazu die Platte anstecken.</b>";
  const detail = `<div class="t-sub mono" style="margin-top:6px">${esc(d.damaged)}</div>`;
  const button = (label) => `<button class="btn red sm" type="button" data-rebuild="${x.id}|${d.key}" ${d.present ? "" : "disabled"}>${icon("refresh")} ${label}</button>`;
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

// planCallout says which disk is due today according to the swap plan.
function planCallout(x) {
  if (!x.plan_today && !x.plan_next) return "";
  const last = ` · Letzte Kopie: ${esc(fmtAgo(x.last_copy))}`;
  if (!x.plan_today) return callout("", "Heute ist laut Wechselplan keine Platte dran", `Als Nächstes: ${esc(x.plan_next)}${last}`, "", "mb16");
  const tone = x.plan_state === "ok" ? "green" : x.plan_late || x.check_plan ? "yellow" : "";
  const what = x.plan_state === "ok" ? "steckt" : x.plan_state === "swap" ? `angesteckt ist „${x.disks.filter((d) => d.present).map((d) => d.label).join("“, „")}“ – bitte tauschen` : "noch nicht angesteckt";
  return callout(tone, `Heute dran: „${x.plan_today}“ – ${what}`,
    `${x.plan_next ? "Danach: " + esc(x.plan_next) : ""}${last}${x.check_plan ? " · Eine falsche Platte wird gemeldet." : ""}`, "", "mb16");
}

const WEEK_OPTS = [["", "jede Woche"], ["1", "1. im Monat"], ["2", "2. im Monat"], ["3", "3. im Monat"], ["4", "4. im Monat"], ["5", "5. im Monat"], ["odd", "ungerade KW"], ["even", "gerade KW"], ["a", "abwechselnd A"], ["b", "abwechselnd B"]];

// planForm assigns the disks of a set to weekdays.
function planForm(x, done) {
  const row = (d) => `<tr data-key="${esc(d.key)}">
      <td><input type="text" class="plan-label" value="${esc(d.label)}" aria-label="Name der Platte" maxlength="40"></td>
      <td>${dayPick(d.days)}</td>
      <td><select class="plan-week" aria-label="Welche Woche">${WEEK_OPTS.map(([v, l]) => `<option value="${v}" ${(d.week || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></td></tr>`;
  const n = x.disks.length;
  formDialog({
    title: `Wechselplan für ${x.name}`, ic: "calendar", button: "Speichern", cls: "xwide",
    text: "Welche Platte an welchem Tag dran ist. Maßgeblich ist der Tag, an dem kopiert wird. Für mehrere Platten am selben Wochentag (z. B. Freitag 1–5) die Woche wählen: „1. im Monat“ ist der erste Freitag des Monats. Zwei Platten, die sich jeden Tag abwechseln, bekommen dieselben Tage und „abwechselnd A“ bzw. „B“.",
    fields: [
      { type: "html", name: "plan", wide: true, html: `<div class="flex" style="margin-bottom:10px"><span class="small muted">Vorlage:</span>
          <button class="btn gray sm" type="button" data-tpl="row">Der Reihe nach Mo–Fr</button>
          ${n >= 2 ? `<button class="btn gray sm" type="button" data-tpl="alt">2 Platten abwechselnd</button>` : ""}
          ${n >= 5 ? `<button class="btn gray sm" type="button" data-tpl="fri">Mo–Do + ${n - 4} ${n - 4 === 1 ? "Freitag" : "Freitage"}</button>` : ""}
          <button class="btn gray sm" type="button" data-tpl="none">Leeren</button></div>
        <div class="table-wrap"><table class="plan-table"><thead><tr><th>Platte</th><th>Wochentage</th><th>Woche</th></tr></thead><tbody>${x.disks.map(row).join("")}</tbody></table></div>
        <div class="err" hidden></div>` },
      { name: "check_plan", label: "Melden, wenn die falsche Platte steckt", type: "checkbox", value: x.check_plan, wide: true,
        hint: "Beim Anstecken einer Platte, die heute nicht dran ist, und zur Kopierzeit, wenn die geplante Platte fehlt – je einmal am Tag per Mail, Telegram oder Push." },
    ],
    onMount: (d) => {
      const rows = qsa("tbody tr", d);
      const setRow = (tr, days, week, label) => {
        qsa('input[type="checkbox"]', tr).forEach((c) => { c.checked = days.includes(+c.value); });
        qs(".plan-week", tr).value = week;
        if (label) qs(".plan-label", tr).value = label;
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
      });
    },
    submit: async (v, d) => {
      const disks = qsa("tbody tr", d).map((tr) => ({ key: tr.dataset.key, label: qs(".plan-label", tr).value.trim(),
        days: pickedDays(tr), week: qs(".plan-week", tr).value }));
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
    title: edit ? `${x.name} bearbeiten` : "Wechselplatten-Satz anlegen", ic: "disk",
    fields: [
      { name: "name", label: "Name", value: x.name, required: true, placeholder: "USB täglich", wide: true },
      { name: "mode", type: "radio", label: "Was kommt auf die Platten?", value: x.mode || "", options: [["", "Kopie der Sicherungen"], ["direct", "Direkt auf die Platte"]],
        hint: hasDisks ? "Umstellen geht jederzeit: Die Sicherungen auf den Platten bleiben erhalten und gehören danach dem neuen Schreiber." : "" },
      { type: "html", name: "direct_note", wide: true, html: callout("yellow", "Jede Sicherung liegt nur auf ihrer Platte", "Es gibt keine zweite Kopie auf dem Backup-Server. Geht eine Platte kaputt oder verloren, fehlen ihre Stände – mit zwei oder mehr Platten im Wechsel bleibt immer die andere. Steckt zur Sicherungszeit keine Platte, fällt die Sicherung aus; die Appliance warnt drei Stunden vorher.", "", "flat") },
      { name: "cluster", label: "Wer sichert", type: "select", value: x.cluster, options: state.clusters.map((c) => [c.id, c.name]), hint: "Proxmox VE, das direkt auf die Platten sichert." },
      { name: "guests", label: "Welche Server", value: x.guests || "", mono: true, placeholder: "alle", hint: "Leer = alle VMs und Container. Sonst die IDs mit Komma, z. B. 100,101." },
      { name: "server_id", label: "Platten stecken an", type: "select", value: x.server_id, options: state.servers.map((s) => [s.id, s.name]), hint: "Backup-Server, an dem die USB-Platten angesteckt werden." },
      { name: "source_server", label: "Sicherungen kommen von", type: "select", value: x.source_server, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Datastore mit den Sicherungen", type: "select", options: [["", "Lade …"]] },
      { name: "rhythm", type: "radio", label: "Wechsel", value: x.rhythm, options: [["daily", "Täglich"], ["weekly", "Wöchentlich"]] },
      { name: "swap_day", label: "Wechseltag", type: "select", value: x.swap_day || 5, options: dayOptions() },
      { name: "time", label: "Täglich kopieren um", type: "time", value: x.time, hint: "Kopiert auf die Platte, die zu dieser Zeit steckt. Wird später angesteckt, wartet sie auf den nächsten Termin. Leer = nur beim Anstecken kopieren." },
      { name: "run_on_mount", label: "Beim Anstecken sofort kopieren", type: "checkbox", value: x.run_on_mount, wide: true },
      { name: "unmount_on_done", label: "Nach der Kopie aushängen", type: "checkbox", value: x.unmount_on_done, wide: true, hint: "Dann kann die Platte gefahrlos abgezogen werden." },
      { name: "transfer_last", label: "Was auf die Platte kopieren?", type: "select", wide: true, value: x.transfer_last ?? 0, options: TRANSFER_OPTIONS,
        hint: "Pro VM bzw. Container. „Nur die neueste“ spart Zeit und Platz: ältere Stände bleiben nur auf dem Backup-Server." },
      { type: "html", name: "keep_head", wide: true, html: `<div class="section-title">Aufbewahrung auf jeder Platte</div><div class="hint" data-keephint></div>` },
      { name: "keep_last", label: "Letzte", type: "number", min: 0, value: x.keep_last },
      { name: "keep_daily", label: "Täglich", type: "number", min: 0, value: x.keep_daily },
      { name: "keep_weekly", label: "Wöchentlich", type: "number", min: 0, value: x.keep_weekly },
      { name: "keep_monthly", label: "Monatlich", type: "number", min: 0, value: x.keep_monthly },
      { type: "html", name: "space_preview", wide: true, html: `<div data-spacepreview class="space-preview muted small">Platzbedarf wird berechnet …</div>` },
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
        qs('[data-field="time"] .fl', d).firstChild.textContent = direct ? "Täglich sichern um" : "Täglich kopieren um";
        qs('[data-field="time"] .hint', d).textContent = direct ? "Proxmox VE sichert zu dieser Zeit auf die Platte, die gerade steckt. Steckt keine, warnt die Appliance drei Stunden vorher."
          : "Kopiert auf die Platte, die zu dieser Zeit steckt. Wird später angesteckt, wartet sie auf den nächsten Termin. Leer = nur beim Anstecken kopieren.";
        qs('[data-field="unmount_on_done"] small', d).textContent = direct ? "Nach jeder Sicherung – dann kann die Platte gefahrlos abgezogen werden. Vor der nächsten Sicherung hängt die Appliance eine noch steckende Platte wieder ein." : "Dann kann die Platte gefahrlos abgezogen werden.";
        qs("[data-keephint]", d).textContent = direct ? "Wie viele Stände nach jeder Sicherung auf der Platte bleiben – sie sind die einzigen. Beispiel: 7 tägliche, 4 wöchentliche, 3 monatliche. 0 = Regel nicht verwenden; alles 0 = nichts löschen."
          : "Was nach der Kopie auf der Platte bleibt. „Letzte = 1“: Die Platte enthält nur die neueste Sicherung, ältere werden nach der Kopie entfernt. 0 = Regel nicht verwenden; alles 0 = nichts löschen.";
        // Automatic repair only when the disk holds just the newest backup.
        const single = onlyNewest(v);
        const ar = qs('[name="auto_repair"]', d);
        ar.disabled = !single;
        if (!single) ar.checked = false;
        qs('[data-field="auto_repair"]', d).classList.toggle("dim-field", !single);
      };
      qsa('[name="transfer_last"], [name="keep_last"], [name="keep_daily"], [name="keep_weekly"], [name="keep_monthly"]', d).forEach((i) => i.addEventListener("input", show));
      // "only the newest": the disk should then hold just that one, too.
      qs('[name="transfer_last"]', d).addEventListener("change", (e) => {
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
            if (!e.guests) { box.textContent = "Platzbedarf: noch nichts zu rechnen."; return; }
            const verdict = e.fits === "yes" ? `, kleinste Platte ${fmtBytes(e.smallest)} – passt` : e.fits === "no" ? `, kleinste Platte nur ${fmtBytes(e.smallest)} – zu klein${e.suggest ? " (passen würde: " + e.suggest + ")" : ""}` : "";
            box.className = "space-preview small " + (e.fits === "no" ? "warnc" : "muted");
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
      if (switching && !(await confirmDialog({ title: `„${x.name}“ umstellen?`, ic: "refresh", button: "Umstellen",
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

function addDiskForm(x, done) {
  formDialog({
    title: `Platte zu „${x.name}“ hinzufügen`, ic: "disk",
    text: `Die Platte muss an <b>${esc(x.server_name)}</b> stecken. Eine neue Platte wird gelöscht und als Wechsel-Datastore eingerichtet; eine schon vorbereitete wählst du als vorhandenen Datastore.`,
    fields: [
      { name: "mode", type: "radio", value: "new", options: [["new", "Neue Platte vorbereiten", "Wird gelöscht und formatiert"], ["existing", "Vorhandener Wechsel-Datastore", "Schon in PBS eingerichtet"]] },
      { name: "label", label: "Bezeichnung", required: true, placeholder: "Montag / Woche A", hint: "Am besten auch außen auf die Platte schreiben." },
      { name: "store", label: "Datastore-Name", required: true, mono: true, placeholder: "usb-montag" },
      { name: "disk", label: "Platte", type: "select", options: [["", "Lade …"]], wide: true },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "confirm", label: "Zur Bestätigung den Plattennamen eintippen", mono: true, placeholder: "z. B. sdc", hint: "Alle Daten auf der Platte gehen verloren." },
      { name: "existing", label: "Wechsel-Datastore", type: "select", options: [["", "Lade …"]], wide: true },
    ],
    button: "Hinzufügen",
    extraButtons: `<button class="btn gray" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const form = qs("form", d);
      const show = () => {
        const m = formValues(form).mode;
        ["store", "disk", "fs", "confirm"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = m !== "new"; });
        qs('[data-field="existing"]', d).hidden = m !== "existing";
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
          if (need && !nh) qs('[data-field="disk"]', d).insertAdjacentHTML("beforeend", `<span class="hint" data-needhint>Jede Platte braucht nach der Aufbewahrung des Satzes ca. ${esc(fmtBytes(need))}.</span>`);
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
const ARCH_STATUS = { running: ["Läuft", "blue"], ok: ["Fertig", "green"], warning: ["Mit Hinweisen", "amber"], error: ["Fehlgeschlagen", "rose"] };
const ARCH_PHASE = { preparing: "Platte wird vorbereitet", mounting: "wird eingehängt", copying: "Sicherungen werden kopiert", verifying: "Kopie wird geprüft", reading: "Inhalt wird gelesen", unmounting: "wird ausgehängt" };

function archivePanel(list) {
  const card = (a) => {
    const busy = a.busy || a.status === "running";
    const pull = !busy && a.status === "ok" && a.present && !a.mounted;
    const [l, t] = busy ? [ARCH_PHASE[a.phase] || "Läuft", "blue"] : pull ? [a.imported ? "Kann abgezogen werden" : "Fertig – kann abgezogen werden", "green"]
      : a.imported && a.status === "ok" ? ["Eingelesen", "green"] : ARCH_STATUS[a.status] || ARCH_STATUS.error;
    const cls = busy ? "present" : a.status === "error" ? "error" : pull ? "ready" : a.present ? "present" : "";
    const last = (a.checks || []).slice(-1)[0];
    const unseen = a.last_seen ? Math.floor((Date.now() / 1000 - a.last_seen) / 86400) : 0;
    const names = (a.contents || []).map((x) => `${guestKind(x.type)} ${x.id}${x.name ? " " + x.name : ""}`);
    return `<div class="disk ${cls}"><div class="disk-head"><span class="disk-ic">${icon("archive")}</span><div class="grow"><div class="disk-name">${esc(a.name)}</div>
        <div class="disk-meta mono">${esc(a.store)} · ${esc(a.server_name || a.server_id)}</div>
        <div style="margin-top:6px" class="flex">${pill(l, t, true, busy)}${!busy && !pull && a.present ? pill(a.mounted ? "Eingehängt" : "Angesteckt", "blue") : ""}${a.missing ? pill("Datastore fehlt", "rose") : ""}${a.orphan ? pill("Abgezogen ohne Aushängen", "amber") : ""}</div></div></div>
      ${a.total ? usageBar(a.used, a.total) : ""}
      <table class="kv">
        <tr><td>${a.imported ? "Eingelesen" : "Erstellt"}</td><td>${a.end ? fmtTime(a.end, true) : busy ? "läuft seit " + fmtTime(a.start) : "—"}</td></tr>
        <tr><td>Inhalt</td><td>${names.length ? `${names.length} Server${a.latest ? ", je die neueste Sicherung" : a.imported ? `, neueste vom ${fmtTime(Math.max(...a.contents.map((x) => x.time)), true)}` : ""}<div class="t-sub">${esc(names.join(", "))}</div>` : '<span class="muted">—</span>'}</td></tr>
        ${a.location ? `<tr><td>Aufbewahrt</td><td>${esc(a.location)}</td></tr>` : ""}
        ${a.copy_secs ? `<tr><td>Dauer</td><td>${a.end > a.start ? fmtSecs(a.end - a.start) + " – " : ""}Kopie ${fmtSecs(a.copy_secs)}${a.verify_secs ? `, Prüfung ${fmtSecs(a.verify_secs)}` : ""}${a.copied ? `<div class="t-sub">${esc(a.copied)}</div>` : ""}</td></tr>` : ""}
        <tr><td>Geprüft</td><td>${last ? `${fmtTime(last.at, true)} ${last.ok ? '<span class="ok">lesbar</span>' : '<span class="bad">' + esc(last.error || "Fehler") + "</span>"}` : a.verify && a.status === "ok" ? `beim Erstellen <span class="ok">lesbar</span>` : '<span class="muted">noch nie</span>'}</td></tr>
        ${a.note ? `<tr><td>Notiz</td><td>${esc(a.note)}</td></tr>` : ""}
        ${a.error ? `<tr><td>Fehler</td><td class="bad">${esc(a.error)}</td></tr>` : ""}
        ${(a.problems || []).length && a.status !== "error" ? `<tr><td>Hinweise</td><td class="bad">${esc(a.problems.join(" · "))}</td></tr>` : ""}
        ${healthLine(a.health)}
        ${!busy && a.status === "ok" && !a.present && unseen >= 365 ? `<tr><td>Tipp</td><td class="warnc">Seit ${unseen >= 730 ? Math.floor(unseen / 365) + " Jahren" : "über einem Jahr"} nicht angesteckt: Platte einmal anstecken und „Prüfen“ wählen – die Festplatte wird dabei auch auf Fehler untersucht.</td></tr>` : ""}</table>
      <div class="disk-foot">
        <button class="btn sm" type="button" data-acheck="${a.id}" ${a.present && !busy && !a.missing && a.status !== "error" ? "" : "disabled"} title="Einhängen, alle Sicherungen zurücklesen, aushängen">${icon("shield")} Prüfen</button>
        ${!busy && a.mounted ? `<button class="btn gray sm" type="button" data-aeject="${a.id}">${icon("eject")} Aushängen</button>` : ""}
        <span class="flex" style="margin-left:auto;gap:6px">
        <a class="ib" href="/wiederherstellen" data-go title="Wiederherstellen" aria-label="Wiederherstellen">${icon("restore")}</a>
        <button class="ib" type="button" title="Automatischen Restore-Test planen" aria-label="Automatischen Restore-Test planen" data-artest="${a.id}">${icon("calendar")}</button>
        <button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-aedit="${a.id}" ${busy ? "disabled" : ""}>${icon("pencil")}</button>
        <button class="ib red" type="button" title="Aus der Liste entfernen" aria-label="Aus der Liste entfernen" data-adel="${a.id}" ${busy ? "disabled" : ""}>${icon("trash")}</button></span></div></div>`;
  };
  return `<div class="panel" id="archiv">
    <div class="panel-head"><div><div class="panel-title">Archiv-Platten</div>
      <div class="muted small">Einmalige Sicherung auf eine eigene USB-Platte – zum Mitnehmen oder zum Aufbewahren über Jahre. Die Platte wird danach nicht mehr beschrieben.</div></div>
      <div class="actions"><button class="btn gray sm" type="button" data-import>${icon("download")} Fremde Platte einlesen</button><button class="btn gray sm" type="button" data-archive>${icon("plus")} Archiv-Sicherung erstellen</button></div></div>
    ${list.length ? `<div class="rot-disks">${list.map(card).join("")}</div>` :
      empty("Noch keine Archiv-Platte", "Zum Beispiel ein Jahresabschluss für das Bankschließfach oder ein Stand vor einem großen Umbau. Die Appliance bereitet die Platte vor, kopiert die neueste Sicherung jedes Servers, prüft alles und hängt die Platte aus. Eine Platte von einem anderen Backup-Server lässt sich hier auch einlesen.", `<div class="flex"><button class="btn sm" type="button" data-archive>${icon("plus")} Archiv-Sicherung erstellen</button><button class="btn gray sm" type="button" data-import>${icon("download")} Fremde Platte einlesen</button></div>`, "archive")}
  </div>`;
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
    if (await confirmDialog({ title: `Archiv „${a.name}“ prüfen?`, text: "Die Platte wird eingehängt, alle Sicherungen darauf werden vollständig gelesen und geprüft, danach wird sie wieder ausgehängt. Das kann je nach Größe Stunden dauern.", button: "Prüfen", tone: "", ic: "shield" }))
      run(b, async () => { await POST(`/api/archives/${a.id}/check`); setTimeout(draw, 1000); }, "Prüfung gestartet.");
  });
  qsa("[data-aedit]", el).forEach((b) => b.onclick = () => {
    const a = list.find((x) => x.id === b.dataset.aedit);
    formDialog({
      title: `Archiv „${a.name}“ bearbeiten`, ic: "archive",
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
      title: `Archiv „${a.name}“ aus der Liste entfernen?`, ic: "trash", tone: "red", button: "Entfernen", cls: "",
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
    title: "Fremde Platte einlesen", ic: "download",
    text: "Eine USB-Platte mit Sicherungen eines anderen Backup-Servers – z. B. die Wechselplatte eines Kunden oder ein altes Archiv. Sie wird nur eingebunden, nichts darauf wird gelöscht. Danach kann von ihr wiederhergestellt und automatisch getestet werden.",
    fields: [
      { name: "server_id", label: "Platte steckt an", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]), wide: true },
      { name: "uuid", label: "Platte", type: "select", options: [["", "Lade …"]], wide: true },
      { type: "html", name: "found", wide: true, html: `<div data-found></div>` },
      { name: "path", label: "Ordner des Datastores auf der Platte", mono: true, required: true, placeholder: "usb-montag", wide: true,
        hint: "Bei Platten, die ein Backup-Server eingerichtet hat, heißt der Ordner wie der Datastore dort (z. B. usb-montag)." },
      { name: "name", label: "Name", required: true, placeholder: "Platte von Müller GmbH", wide: true, hint: "Unter diesem Namen erscheint die Platte hier und beim Wiederherstellen." },
      { name: "store", label: "Datastore-Name hier", required: true, mono: true, placeholder: "import-mueller" },
      { name: "location", label: "Aufbewahrungsort", placeholder: "optional" },
      { name: "note", label: "Notiz", type: "textarea", wide: true },
    ],
    button: "Einlesen",
    extraButtons: `<button class="btn gray" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const nm = qs('[name="name"]', d), stn = qs('[name="store"]', d), path = qs('[name="path"]', d), box = qs("[data-found]", d), sel = qs('[name="uuid"]', d);
      let touched = false, canScan = false;
      stn.oninput = () => { touched = true; };
      nm.oninput = () => { if (!touched) stn.value = ("import-" + nm.value.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c]).replace(/^platte (von )?/, "").replace(/[^a-z0-9]+/g, "-")).replace(/-+$/, "").slice(0, 32); };
      const scan = async () => {
        box.innerHTML = "";
        if (!sel.value) return;
        if (!canScan) { box.innerHTML = callout("", "Ordner von Hand angeben", "Für die automatische Suche braucht die Appliance SSH-Zugang zu diesem Backup-Server (unter „Backup-Server“). Ohne ihn bitte den Ordner unten eintragen."); return; }
        box.innerHTML = `<span class="muted small"><span class="spinner"></span> Platte wird durchsucht (nur lesend) …</span>`;
        try {
          const r = await GET(`/api/pbs/${qs('[name="server_id"]', d).value}/foreign/scan?uuid=${enc(sel.value)}`);
          if (!r.stores.length) { box.innerHTML = callout("yellow", "Kein Datastore gefunden", "Auf dieser Platte liegt kein Datastore eines Backup-Servers (kein Ordner mit .chunks)."); return; }
          box.innerHTML = `<div class="fl">Gefunden</div><div class="radio-cards">${r.stores.map((x, i) => `<label class="radio-card"><input type="radio" name="pick" value="${esc(x.path)}" ${i === 0 ? "checked" : ""}><span><b class="mono">${esc(x.path)}</b><small>${x.vms} VMs, ${x.cts} Container</small></span></label>`).join("")}</div>`;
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
    title: "Archiv-Sicherung erstellen", ic: "archive",
    text: "Eine einmalige Kopie auf eine eigene USB-Platte. Sie wird nicht wie ein Wechselplatten-Satz wieder überschrieben, sondern mitgenommen oder eingelagert. Bleibt sie in PBS eingetragen, wird sie beim späteren Anstecken erkannt und kann zum Wiederherstellen gewählt werden.",
    fields: [
      { name: "name", label: "Name", required: true, placeholder: `Jahresarchiv ${year}`, wide: true, hint: "Steht in der Benachrichtigung und gehört außen auf die Platte." },
      { type: "html", wide: true, html: `<div class="section-title">Platte</div>` },
      { name: "server_id", label: "Platte steckt an", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]), wide: true },
      { name: "mode", type: "radio", value: "new", options: [["new", "Neue Platte vorbereiten", "Wird gelöscht und formatiert"], ["existing", "Vorhandener Wechsel-Datastore", "Schon in PBS eingerichtet"]] },
      { name: "disk", label: "Platte", type: "select", options: [["", "Lade …"]], wide: true },
      { name: "store", label: "Datastore-Name", required: true, mono: true, placeholder: `archiv-${year}` },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "confirm", label: "Zur Bestätigung den Plattennamen eintippen", mono: true, placeholder: "z. B. sdd", hint: "Alle Daten auf der Platte gehen verloren.", wide: true },
      { name: "existing", label: "Wechsel-Datastore", type: "select", options: [["", "Lade …"]], wide: true },
      { type: "html", wide: true, html: `<div class="section-title">Was kommt drauf?</div>` },
      { name: "source_server", label: "Sicherungen kommen von", type: "select", value: local, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Datastore mit den Sicherungen", type: "select", options: [["", "Lade …"]] },
      { name: "select", type: "radio", value: "all", options: [["all", "Alle Server", "Alles, was im Datastore gesichert ist"], ["some", "Nur ausgewählte", "Einzelne VMs und Container"]] },
      { type: "html", name: "groups", wide: true, html: `<div class="pick-list" data-groups><span class="muted small">Lade …</span></div><span class="err" hidden></span>` },
      { name: "latest", label: "Nur die neueste Sicherung je Server", type: "checkbox", value: true, wide: true, hint: "Sonst kommen alle vorhandenen Stände mit – das braucht deutlich mehr Platz und Zeit." },
      { name: "verify", label: "Nach dem Kopieren alles zurücklesen und prüfen (empfohlen)", type: "checkbox", value: true, wide: true, hint: "Dauert etwa so lange wie die Kopie, stellt aber sicher, dass die Platte lesbar ist, bevor sie weggelegt wird." },
      { type: "html", wide: true, html: `<div class="section-title">Aufbewahrung</div>` },
      { name: "location", label: "Aufbewahrungsort", placeholder: "Bankschließfach, Tresor Büro …", wide: true },
      { name: "note", label: "Notiz", type: "textarea", placeholder: "z. B. Stand vor der Umstellung auf das neue ERP", wide: true },
    ],
    button: "Sicherung starten",
    extraButtons: `<button class="btn gray" type="button" data-reload>${icon("refresh")} Platten neu einlesen</button>`,
    onMount: async (d) => {
      const form = qs("form", d);
      const show = () => {
        const v = formValues(form);
        ["disk", "store", "fs", "confirm"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = v.mode !== "new"; });
        qs('[data-field="existing"]', d).hidden = v.mode !== "existing";
        qs('[data-field="groups"]', d).hidden = v.select !== "some";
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
        box.innerHTML = `<span class="muted small">Lade …</span>`;
        try {
          const seen = new Set();
          const g = (await GET(`/api/restore/source?pbs=${enc(pbs)}&store=${enc(st)}`)).guests.filter((x) => { const k = x.type + "/" + x.vmid; return !seen.has(k) && seen.add(k); });
          box.innerHTML = g.length ? g.map((x) => `<label class="check"><input type="checkbox" class="plain" value="${x.type === "lxc" ? "ct" : "vm"}/${x.vmid}"><span class="ct"><span><b>${x.vmid}</b> ${esc(x.name || "")}</span><small>${x.type === "lxc" ? "Container" : "VM"} · ${x.count} Sicherungen, neueste ${fmtTime(x.last_backup, true)}${x.exists ? "" : " · gibt es nicht mehr"}</small></span></label>`).join("") : `<span class="muted small">Keine Sicherungen in diesem Datastore.</span>`;
        } catch (e) { box.innerHTML = `<span class="bad small">${esc(e.message)}</span>`; }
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
  const d = openDialog(`${dlgHead({ ic: "usb", title: "USB-Anschluss an diese VM durchreichen", text: "Durchgereicht wird der Anschluss am Proxmox-Host. Jede Platte, die später dort steckt, erscheint in der Appliance. Nach dem Durchreichen die Platte einmal ab- und wieder anstecken." })}
    <div class="dlg-body" data-body><div class="flex"><span class="spinner"></span> Suche diese VM in Proxmox VE …</div></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-close>Schließen</button></div>`, "wide");
  const body = qs("[data-body]", d);
  let target = {}; // the VM shown: changes go only to it
  const draw = async () => {
    const r = await GET("/api/passthrough");
    if (r.error && !r.self) { body.innerHTML = `<div class="form-error">${esc(r.error)}</div>`; return; }
    const self = r.self;
    target = { cluster: self.cluster, vmid: self.vmid };
    const used = Object.fromEntries(self.usb.map((u) => { const [k, v] = u.split("="); return [(u.match(/host=([\d.-]+)/) || [])[1], k]; }));
    body.innerHTML = `<table class="kv"><tr><td>Diese VM</td><td><b>${self.vmid}</b> ${esc(self.name)} auf ${esc(self.node)} (${esc(self.cluster_name)})</td></tr>
      <tr><td>Durchgereicht</td><td>${self.usb.length ? self.usb.map((u) => `<span class="tag mono">${esc(u)}</span> <button class="btn ghost sm" type="button" data-rm="${esc(u.split("=")[0])}">entfernen</button>`).join("<br>") : '<span class="muted">nichts</span>'}</td></tr></table>
      ${r.error ? `<div class="form-error">${esc(r.error)}</div>` : `<div class="table-wrap"><table class="resp"><thead><tr><th>Gerät am Host</th><th>Anschluss</th><th>Tempo</th><th></th></tr></thead><tbody>
      ${(r.devices || []).filter((x) => x.class !== 9).map((x) => { const port = `${x.busnum}-${x.usbpath}`; return `<tr><td data-l="Gerät"><div class="t-main">${esc(x.manufacturer || "")} ${esc(x.product || "")}</div><div class="t-sub mono">${esc(x.vendid)}:${esc(x.prodid)}</div></td>
        <td data-l="Anschluss" class="mono">${esc(port)}</td><td data-l="Tempo" class="small">${x.speed >= 5000 ? "USB 3" : x.speed >= 480 ? "USB 2" : "langsam"}</td>
        <td class="act">${used[port] ? pill("durchgereicht", "green") : `<button class="btn sm" type="button" data-port="${esc(port)}">Anschluss durchreichen</button>`}</td></tr>`; }).join("")}</tbody></table></div>`}`;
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
    box.className = "mt";
    box.innerHTML = `${callout("yellow", "Nur root@pam darf USB-Anschlüsse durchreichen", esc(info.error))}
      <div class="section-title mt">Entweder: in der Shell von ${esc(info.node)} als root</div>
      <p class="hint">Proxmox-Oberfläche → Knoten ${esc(info.node)} → Shell, dann:</p>${codeBlock(info.command)}
      <div class="flex mt"><button class="btn gray sm" type="button" data-reload>${icon("refresh")} Erledigt – neu laden</button></div>
      <div class="section-title mt">Oder: mit dem root-Passwort von Proxmox VE</div>
      <p class="hint">Die Appliance meldet sich damit einmal als root@pam an und trägt den Anschluss ein. Das Passwort wird nicht gespeichert.</p>
      <div class="flex"><input type="password" data-pw autocomplete="off" placeholder="root-Passwort" aria-label="root-Passwort von Proxmox VE" style="max-width:260px">
        <button class="btn sm" type="button" data-asroot>Als root eintragen</button></div>
      <div class="form-error mt" data-rerr hidden></div>`;
    body.appendChild(box);
    bindCopy(box);
    box.scrollIntoView({ block: "nearest" });
    qs("[data-reload]", box).onclick = (e) => run(e.currentTarget, draw);
    const go1 = qs("[data-asroot]", box), pw = qs("[data-pw]", box), err = qs("[data-rerr]", box);
    const submit = () => {
      if (!pw.value) { pw.focus(); return; }
      err.hidden = true;
      run(go1, async () => {
        try { await POST("/api/passthrough", { ...payload, ...target, password: pw.value }); pw.value = ""; toast(okText); await draw(); }
        catch (e) { pw.value = ""; err.textContent = e.message; err.hidden = false; }
      });
    };
    go1.onclick = submit;
    pw.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } };
    pw.focus();
  };
  try { await draw(); } catch (e) { body.innerHTML = `<div class="form-error">${esc(e.message)}</div>`; }
}


// ---------- Festplatten ----------
const HEALTH = { ok: ["In Ordnung", "green"], warning: ["Beobachten", "amber"], error: ["Bald tauschen", "rose"], unknown: ["Keine Werte", ""] };
const DISK_KIND = { hdd: "Festplatte", ssd: "SSD", nvme: "NVMe-SSD", usb: "USB-Platte" };

// ---------- ZFS pools ----------
const ZSTATE = { ONLINE: ["In Ordnung", "green"], DEGRADED: ["Eingeschränkt", "amber"], FAULTED: ["Ausgefallen", "rose"], UNAVAIL: ["Fehlt", "rose"],
  REMOVED: ["Entfernt", "rose"], OFFLINE: ["Offline", "amber"], SUSPENDED: ["Angehalten", "rose"], AVAIL: ["Ersatz bereit", "green"], INUSE: ["Ersatz im Einsatz", "amber"] };
const zstatePill = (s) => { const [l, t] = ZSTATE[s] || [s || "—", ""]; return pill(l, t, true); };
const zdevName = (n) => n.replace(/^\/dev\/disk\/by-id\//, "");
const zpoolKey = (z) => z.host + (z.source.startsWith("pve:") ? " (Proxmox VE)" : "");

// zscanLine: the running scrub/resilver with its progress, or when the last scrub ran.
function zscanLine(z) {
  const s = z.scan || {};
  if (s.running) {
    const what = s.kind === "resilver" ? "Resilver läuft – ZFS kopiert die Daten auf die neue Platte" : "Scrub läuft – ZFS prüft alle Daten";
    const known = s.percent > 0;
    const rest = known ? `${String(s.percent).replace(".", ",")} %${s.eta ? ` · noch ${esc(s.eta)}` : ""}` : "liest den Pool erst ein";
    return `<div class="zscan"><div class="flex small"><span class="grow">${esc(what)}${s.paused ? " (pausiert)" : ""}</span><b class="mono">${rest}</b></div>
      <div class="pbar ${known ? "" : "indet"}"><span style="${known ? `width:${s.percent}%` : ""}"></span></div></div>`;
  }
  const parts = [];
  if (z.last_scrub) parts.push(`Letzter Scrub: ${fmtTime(z.last_scrub, true)}`);
  else parts.push("Noch kein Scrub gesehen");
  if (s.kind === "resilver" && s.done_at) parts.push(`Resilver fertig: ${fmtTime(s.done_at, true)}${s.errors ? `, ${s.errors} Fehler` : ""}`);
  return `<div class="zscan small muted">${parts.map(esc).join(" · ")}</div>`;
}

function zpoolBlock(z, admin) {
  const rows = z.devices.map((d) => {
    const pad = `style="padding-left:${d.depth * 18}px"`;
    if (!d.leaf) {
      return `<tr class="zgroup"><td data-l="Gerät"><div ${pad}><span class="t-main">${esc(d.name)}</span></div></td><td data-l="Zustand">${zstatePill(d.state)}</td><td data-l="Fehler"></td><td class="act"></td></tr>`;
    }
    const guid = /^\d{6,}$/.test(d.name);
    const where = d.present ? esc(d.disk) : "nicht angeschlossen";
    const notes = [];
    if (d.msg) notes.push(esc(d.msg.replace(/^was /, "war ").replace("/dev/disk/by-id/", "")));
    if (d.in_replace) notes.push("wird gerade ersetzt");
    if (d.smart === "error" && d.state === "ONLINE") notes.push("SMART: bald tauschen");
    const errs = d.read + d.write + d.cksum;
    return `<tr class="${d.present ? "" : "dim"}"><td data-l="Gerät"><div ${pad}>
        <div class="t-main">${esc(d.label || (guid ? "Fehlende Platte" : zdevName(d.name)))}</div>
        <div class="t-sub mono">${where}${d.serial ? " · " + esc(d.serial) : ""}${d.size ? " · " + esc(fmtBytes(d.size)) : ""}</div>
        ${d.label || guid ? `<div class="t-sub mono zdev">${esc(guid ? "GUID " + d.name : zdevName(d.name))}</div>` : ""}</div></td>
      <td data-l="Zustand">${zstatePill(d.state)}${notes.map((n) => `<div class="t-sub">${n}</div>`).join("")}</td>
      <td data-l="Fehler" class="mono nowrap ${errs ? "bad" : "muted"}" title="Lesen / Schreiben / Prüfsumme">${d.read} / ${d.write} / ${d.cksum}</td>
      <td class="act">${admin && d.replace ? `<button class="btn gray sm" type="button" data-zreplace="${esc(d.name)}" data-pool="${esc(z.id)}">${icon("refresh")} Platte tauschen</button>` : ""}</td></tr>`;
  }).join("");
  const probs = z.problems.map((p) => `<div class="${z.status === "error" ? "bad" : "warnc"} small">${esc(p)}</div>`).join("");
  return `<div class="zpool"><div class="zpool-head"><div class="grow"><div class="t-main">ZFS-Pool ${esc(z.name)}</div>
      <div class="t-sub">${esc(fmtBytes(z.alloc))} von ${esc(fmtBytes(z.size))} belegt</div></div>${zstatePill(z.health)}</div>
    ${probs ? `<div class="zprobs">${probs}</div>` : ""}${zscanLine(z)}
    <div class="table-wrap"><table class="resp zpool-table"><thead><tr><th>Gerät</th><th>Zustand</th><th title="Lesen / Schreiben / Prüfsumme">Fehler L / S / P</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// zreplaceDialog guides through replacing a disk of a pool: identify the old disk by its serial
// number, pick the new one, clear it if needed and copy the command for the shell.
async function zreplaceDialog(poolID, dev, onDone) {
  let info;
  try { info = await GET(`/api/health/replace?pool=${enc(poolID)}&dev=${enc(dev)}`); }
  catch (e) { toast(e.message, "error"); return; }
  const d = openDialog(`<div data-body></div>`, "wide");
  let pick = "";
  const draw = () => {
    const o = info.old;
    const cands = info.candidates;
    if (!cands.some((c) => c.name === pick && !c.too_small)) pick = (cands.find((c) => !c.too_small) || {}).name || "";
    const c = cands.find((x) => x.name === pick);
    const host = info.local ? `${location.hostname}:8007` : info.address;
    const shell = info.kind === "pbs" ? "Proxmox Backup Server: Administration → Shell" : `Proxmox VE: Knoten ${esc(info.host)} → Shell`;
    const candList = cands.length ? `<div class="pick-list zcands">${cands.map((x) => `<label class="check"><input type="radio" name="zc" value="${esc(x.name)}" ${x.name === pick ? "checked" : ""} ${x.too_small ? "disabled" : ""}>
        <span class="ct"><span><b>${esc(x.label)}</b> · Seriennummer <b class="mono">${esc(x.serial || "—")}</b></span>
        <small class="mono">${esc(x.name)} · ${esc(fmtBytes(x.size))}</small>
        <small>${x.too_small ? `<span class="bad">zu klein – die alte Platte hat ${esc(fmtBytes(o.size))}</span>` : x.empty ? "leer" : `<span class="warnc">enthält noch ${esc(x.content)}</span>`}${x.stable ? "" : " · ohne WWN: der Befehl nennt sie /dev/" + esc(x.name) + " – dieser Name kann sich nach einem Neustart ändern"}</small></span></label>`).join("")}</div>`
      : `<p class="small muted">Keine freie Platte gefunden. Die neue Platte einbauen bzw. anschließen und dann „Neu suchen“.</p>`;
    const steps = [];
    steps.push(`<div><b>Alte Platte finden</b>
      <p class="small">${esc(o.label || "Unbekannte Platte")} mit der Seriennummer <b class="mono">${esc(o.serial || "unbekannt")}</b>${o.present ? ` – steckt gerade als ${esc(o.disk)}` : " – ist nicht mehr angeschlossen"}. Die Seriennummer steht auf dem Etikett der Platte; sdX-Namen ändern sich nach einem Neustart.</p>
      ${info.offline ? `<p class="small">Hat der Server einen freien Anschluss, die neue Platte zusätzlich einbauen – ZFS liest beim Tausch dann noch von der alten, das ist sicherer. Sonst die alte erst aus dem Pool nehmen und dann ausbauen:</p>${codeBlock(info.offline)}` : ""}</div>`);
    steps.push(`<div><div class="flex"><b>Neue Platte wählen</b><button class="link-btn small" type="button" data-rescan>Neu suchen</button></div>${candList}</div>`);
    if (c && !c.empty) {
      steps.push(`<div><b>Neue Platte leeren</b>
        <p class="small">Auf ${esc(c.label)} (${esc(c.serial)}) liegen noch ${esc(c.content)}. ZFS nimmt die Platte so nicht. Beim Leeren geht alles darauf verloren.</p>
        ${info.can_wipe ? `<div class="flex"><button class="btn red sm" type="button" data-wipe>${icon("trash")} Platte leeren</button><span class="small muted">oder in der Shell:</span></div>` : `<p class="small">In der Shell:</p>`}
        ${codeBlock(c.wipe)}</div>`);
    }
    steps.push(`<div><b>Tauschen</b>
      <p class="small">Den Befehl in der Shell ausführen – ${shell}${host ? ` (<a href="https://${esc(host)}" target="_blank" rel="noopener">Oberfläche öffnen</a>)` : ""}.</p>
      ${c ? (c.empty ? codeBlock(c.command) : `<p class="small muted">Erst nach dem Leeren.</p>`) : `<p class="small muted">Erst eine neue Platte wählen.</p>`}</div>`);
    steps.push(`<div><b>Warten und prüfen</b>
      <p class="small">ZFS kopiert jetzt alles auf die neue Platte (Resilver) – das dauert Stunden. Den Fortschritt zeigt diese Seite; ist er fertig, meldet die Appliance „ZFS-Pool wieder vollständig“. Dann einmal alles prüfen lassen:</p>${codeBlock(info.scrub)}</div>`);
    qs("[data-body]", d).innerHTML = `${dlgHead({ ic: "disk", title: `Platte tauschen – ${esc(info.pool)}`, text: `${esc(info.host)}. Proxmox bietet den Tausch nicht über seine Schnittstelle an: die Appliance sucht die Platten heraus, der Befehl läuft in der Shell.` })}
      <div class="dlg-body">${info.resilver ? callout("blue", "Es läuft schon ein Resilver", "Ein Tausch jetzt startet ihn neu – sinnvoll, wenn er auf eine Platte läuft, die raus soll.") : ""}<ol class="steps zsteps">${steps.map((s) => `<li>${s}</li>`).join("")}</ol></div>
      <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-close>Fertig</button></div>`;
    qs("[data-close]", d).onclick = () => d.close();
    bindCopy(d);
    qsa('input[name="zc"]', d).forEach((r) => r.onchange = () => { pick = r.value; draw(); });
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

// healthLine is the short health of a rotation or archive disk.
function healthLine(h) {
  if (!h) return "";
  const [l, t] = HEALTH[h.status] || HEALTH.unknown;
  const what = h.status === "unknown" ? esc(h.note || "keine SMART-Werte") : (h.problems || []).length ? `<span class="${h.status === "error" ? "bad" : ""}">${esc(h.problems.join(" "))}</span>` : "keine Fehler";
  return `<tr><td>Zustand</td><td>${pill(l, t)} <span class="small">${what}</span><div class="t-sub">SMART geprüft ${esc(fmtAgo(h.last_check))}${h.hours > 0 ? ` · ${fmtYears(h.hours)} in Betrieb` : ""}</div></td></tr>`;
}

// healthCell is the short health of a rotation disk in its table row.
function healthCell(h) {
  if (!h) return '<span class="muted small">noch nicht geprüft</span>';
  const [l, t] = HEALTH[h.status] || HEALTH.unknown;
  const sub = h.status === "warning" || h.status === "error" ? (h.problems || [])[0] || "" : h.hours > 0 ? `${fmtYears(h.hours)} in Betrieb` : h.note || "";
  return `${pill(l, t)}${sub ? `<div class="t-sub ${h.status === "error" ? "bad" : h.status === "warning" ? "warnc" : ""}">${esc(sub)}</div>` : ""}`;
}

PAGES["/festplatten"] = async (el, token) => {
  let showAll = false;
  try { showAll = localStorage.getItem("pk95pb-disks-all") === "1"; } catch (e) { /* ignore */ }
  let last = [], lastMap = null, watch = { internal: true, usb: true }, lastPools = [];
  const admin = can("admin");
  const watchDialog = () => formDialog({ title: "Festplatten überwachen", ic: "cog", button: "Speichern",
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
  const draw = (all, map, w, pl) => {
    if (token !== pageToken) return;
    last = all;
    if (map) lastMap = map;
    if (w) watch = w;
    if (pl) lastPools = pl;
    const watchBtn = admin ? `<button class="btn gray" type="button" data-watch>${icon("cog")} Überwachung</button>` : "";
    if (!watch.internal && !watch.usb) {
      el.innerHTML = pageHead("Festplatten", "SMART-Werte der Platten, auf denen die Sicherungen liegen.", watchBtn) +
        `<div class="panel">${empty("Festplatten-Überwachung ausgeschaltet", "Die Appliance liest keine SMART-Werte und meldet nichts zu den Platten – das übernimmt ein anderes Monitoring." + (admin ? "" : " Einschalten kann ein Administrator."), "", "heart")}</div>`;
      if (admin) qs("[data-watch]", el).onclick = watchDialog;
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
    const state1 = (d) => {
      if (d.status === "unknown") return `<span class="muted small">${esc(d.note || "Keine SMART-Werte")}</span>`;
      const p = (d.problems || []).map((x) => `<div class="${d.status === "error" ? "bad" : "warnc"} small">${esc(x)}</div>`).join("");
      const s = d.smart || {};
      const facts = [s.reallocated >= 0 ? `${s.reallocated} ersetzte Sektoren` : "", s.wearout >= 0 ? `Lebensdauer ${s.wearout} %` : ""].filter(Boolean).join(" · ");
      return p || `<span class="small">Keine Fehler</span>${facts ? `<div class="t-sub">${esc(facts)}</div>` : ""}${d.info ? `<div class="t-sub">${esc(d.info)}</div>` : ""}`;
    };
    const row = (d) => {
      const [l, t] = HEALTH[d.status] || HEALTH.unknown;
      const s = d.smart || {};
      return `<tr class="${d.present ? "" : "dim"}">
        <td data-l="Zustand">${pill(l, t, true)}${d.present ? "" : `<div class="t-sub">nicht angeschlossen</div>`}${d.relevant ? "" : `<div class="t-sub">ohne Bezug zur Sicherung, keine Meldungen</div>`}</td>
        <td data-l="Platte"><div class="t-main">${esc(d.label)}</div><div class="t-sub mono">${esc(d.disk.replace("/dev/", ""))} · ${esc(fmtBytes(d.size))}${d.serial ? " · " + esc(d.serial) : ""}</div></td>
        <td data-l="Verwendung"><span class="small">${esc(d.use || (inPool.has(d.id) ? "ZFS-Pool " + inPool.get(d.id) : "") || (d.virtual ? "Virtuelle Platte" : DISK_KIND[d.type] || d.type || "—"))}</span></td>
        <td data-l="Befund">${state1(d)}</td>
        <td data-l="In Betrieb" class="nowrap">${s.power_on_hours >= 0 ? esc(fmtYears(s.power_on_hours)) + `<div class="t-sub">${s.power_on_hours.toLocaleString("de-DE")} Std.</div>` : "—"}</td>
        <td data-l="Temperatur" class="nowrap">${s.temperature >= 0 ? `<span class="${s.temperature >= 60 ? "bad" : ""}">${s.temperature} °C</span>` : "—"}</td>
        <td data-l="Geprüft" class="nowrap small">${d.virtual ? "—" : esc(fmtAgo(d.last_check))}${d.present ? "" : `<div class="t-sub">gesehen ${esc(fmtAgo(d.last_seen))}</div>`}</td>
        <td class="act">${d.present ? "" : `<button class="ib red" type="button" title="Aus der Liste entfernen" aria-label="Aus der Liste entfernen" data-forget="${esc(d.id)}">${icon("trash")}</button>`}</td></tr>`;
    };
    const bad = n("error"), warn = n("warning");
    const order = [...groups.keys()].sort((a, b) => (a.includes("(Proxmox VE)") - b.includes("(Proxmox VE)")) || a.localeCompare(b, "de"));
    el.innerHTML = pageHead("Festplatten", "SMART-Werte der Platten, auf denen die Sicherungen liegen: Backup-Server, Wechsel- und Archiv-Platten und die Platten der Proxmox-VE-Knoten unter dieser Appliance. Geprüft wird täglich und gleich nach dem Einstecken.",
      `${hidden ? `<label class="check"><input type="checkbox" data-all ${showAll ? "checked" : ""}><span>Alle Platten (${hidden} weitere)</span></label>` : ""}<button class="btn gray" type="button" data-check>${icon("refresh")} Jetzt prüfen</button>${watchBtn}`) +
      (off ? `<p class="small muted watch-off">${icon("info", "sm")}<span>${esc(off)} überwacht die Appliance nicht – das übernimmt ein anderes Monitoring.${admin ? ` <button class="link-btn small" type="button" data-watch>ändern</button>` : ""}</span></p>` : "") +
      badPools.map((z) => callout("red", `ZFS-Pool ${z.name} auf ${z.host}: ${ZSTATE[z.health]?.[0] || z.health}`, esc(z.problems.join(" ")) + " Fällt jetzt noch eine Platte aus, sind die Daten verloren." + (admin && z.devices.some((d) => d.replace) ? " „Platte tauschen“ unten am Pool führt Schritt für Schritt durch den Tausch." : ""))).join("") +
      (bad ? callout("red", `${bad} ${bad === 1 ? "Platte sollte" : "Platten sollten"} bald ersetzt werden`, "Unlesbare oder schwebende Sektoren, neue Lesefehler einer SSD bzw. ein nicht bestandener Selbsttest: Die Platte kann jederzeit ausfallen. Liegt eine Wechselplatte darauf, aus dem Satz nehmen und eine neue hinzufügen.") : "") +
      (!bad && warn ? callout("yellow", `${warn} ${warn === 1 ? "Platte zeigt" : "Platten zeigen"} erste Verschleißspuren`, "Noch kein Grund zur Sorge, aber im Blick behalten. Wächst die Zahl der ersetzten Sektoren oder der Lesefehler, kommt eine neue Meldung.") : "") +
      (groups.size ? order.map((host) => [host, groups.get(host)]).map(([host, list]) => `<div class="panel flush"><div class="panel-head"><div class="panel-title">${esc(host)}</div><span class="muted small">${list.length} ${list.length === 1 ? "Platte" : "Platten"}${pools.get(host) ? ` · ${pools.get(host).length} ${pools.get(host).length === 1 ? "ZFS-Pool" : "ZFS-Pools"}` : ""}</span></div>
        ${list.length ? `<div class="table-wrap"><table class="resp health-table"><thead><tr><th>Zustand</th><th>Platte</th><th>Verwendung</th><th>Befund</th><th>In Betrieb</th><th>Temp.</th><th>Geprüft</th><th></th></tr></thead><tbody>${list.map(row).join("")}</tbody></table></div>` : ""}
        ${(pools.get(host) || []).map((z) => zpoolBlock(z, admin)).join("")}</div>`).join("") :
        `<div class="panel">${empty("Noch keine Platte geprüft", "Die erste Prüfung läuft wenige Minuten nach dem Start. Mit „Jetzt prüfen“ geht es sofort.", "", "heart")}</div>`) +
      `<p class="muted small" style="margin:16px 29px">Virtuelle Platten haben keine SMART-Werte – die echten Platten darunter findet und prüft die Appliance über Proxmox VE (Recht Sys.Audit): bei ihrer eigenen VM und bei Backup-Servern, die als VM laufen. Andere Platten der Knoten erscheinen nur unter „Alle Platten“ und lösen keine Meldung aus. Manche USB-Gehäuse geben keine Werte weiter.</p>` +
      (lastMap && lastMap.lines.length ? `<details class="panel diskmap"><summary>So wurden die Platten unter den Sicherungen gefunden${lastMap.at ? ` <span class="muted small">(${esc(fmtAgo(lastMap.at))})</span>` : ""}</summary>
        <ul>${lastMap.lines.map((l) => `<li class="${/keine|nicht|unbekannt/.test(l) ? "warnc" : ""}">${esc(l)}</li>`).join("")}</ul>${lastMap.found ? "" : `<p class="small">Ohne gefundene VM zählen alle Platten der Knoten.</p>`}</details>` : "");
    const cb = qs("[data-all]", el);
    if (cb) cb.onchange = () => { showAll = cb.checked; try { localStorage.setItem("pk95pb-disks-all", showAll ? "1" : "0"); } catch (e) { /* ignore */ } draw(last); };
    const det = qs(".diskmap", el);
    if (det) { det.open = !!draw.mapOpen; det.ontoggle = () => { draw.mapOpen = det.open; }; }
    qs("[data-check]", el).onclick = (e) => run(e.currentTarget, async () => { const r = await POST("/api/health/check"); draw(r.disks, r.map, r.watch, r.pools); }, "Alle Platten geprüft.");
    qsa("[data-forget]", el).forEach((b) => b.onclick = () => run(b, async () => { await DEL("/api/health?id=" + enc(b.dataset.forget)); const r = await GET("/api/health"); draw(r.disks, r.map, r.watch, r.pools); }));
    qsa("[data-zreplace]", el).forEach((b) => b.onclick = () => zreplaceDialog(b.dataset.pool, b.dataset.zreplace, load));
    qsa("[data-watch]", el).forEach((b) => b.onclick = watchDialog);
  };
  el.innerHTML = pageHead("Festplatten", "Lade …");
  const load = async () => { const r = await GET("/api/health"); draw(r.disks, r.map, r.watch, r.pools); };
  await load();
  every(60000, token, load);
};
