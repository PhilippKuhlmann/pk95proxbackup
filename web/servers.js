// PK95 ProxBackup web UI: Proxmox VE, Backup Servers, datastores, cloud, sync jobs and bandwidth.
"use strict";

// ---------- Proxmox VE und Backup-Server ----------
// Two pages of connections: the Proxmox VE systems (clusters or single hosts) and the Backup
// Servers. "/verbindungen" (the page both were on before) leads to Proxmox VE.
const CONN_PAGES = {
  pve: { path: "/proxmox-ve", title: "Proxmox VE", sub: "Cluster und einzelne Hosts, auf denen die Appliance Sicherungsjobs anlegt, sichert und wiederherstellt. Zugang über einen API-Token." },
  pbs: { path: "/backup-server", title: "Backup-Server", sub: "Proxmox Backup Server mit den Datastores der Sicherungen – der dieser Appliance und vorhandene. Zugang über einen API-Token, für Freigaben zusätzlich SSH." },
};
const connPage = (kind) => async (el, token) => {
  const page = CONN_PAGES[kind];
  const draw = async () => {
    const [ovr] = await Promise.all([GET("/api/overview"), loadConn()]);
    if (token !== pageToken) return;
    const st = Object.fromEntries((ovr.overview.servers || []).map((s) => [s.id, s]));
    const cst = Object.fromEntries((ovr.overview.clusters || []).map((s) => [s.id, s]));
    const sh = Object.fromEntries((ovr.server_health || []).map((h) => [h.server_id, h]));
    const pbsPanel = `
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Verbundene Server</div><div class="actions"><button class="btn" type="button" data-add-pbs>${icon("plus")} Backup-Server hinzufügen</button></div></div>
        <p class="panel-intro">Der PBS dieser Appliance trägt sich selbst ein. Einen vorhandenen PBS bindest du mit einem API-Token ein; für Freigaben (NFS/SMB) auf ihm braucht die Appliance zusätzlich SSH.</p>
        ${state.servers.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Adresse</th><th>Status</th><th>Software</th><th>Kommandozeile</th><th></th></tr></thead><tbody>
        ${state.servers.map((s) => { const x = st[s.id] || {}; return `<tr>
          <td data-l="Name"><div class="t-main">${esc(s.name)} ${s.local ? pill("Appliance", "blue") : ""}</div><div class="t-sub mono">${esc(s.auth_id)}</div></td>
          <td data-l="Adresse"><span class="mono small">${esc(s.local ? (s.public_host || "—") : s.host + ":" + (s.port || 8007))}</span><div class="t-sub">${esc(s.fingerprint.slice(0, 23))}…</div></td>
          <td data-l="Status">${x.online ? pill("Online", "green", true) + `<div class="t-sub">PBS ${esc(x.version)}</div>` : pill("Offline", "rose") + `<div class="t-sub">${esc(x.error || "")}</div>`}</td>
          <td data-l="Software">${softwareCell(sh[s.id], s.id)}</td>
          <td data-l="Kommandozeile">${s.local ? '<span class="small">lokal</span>' : s.ssh_enabled ? '<span class="small">SSH ' + esc(s.ssh_user || "root") + "@" + esc(s.ssh_host || s.host) + "</span>" : '<span class="small muted">nur API</span>'}</td>
          <td class="act"><div class="row-actions">${!s.local && s.ssh_enabled ? `<button class="btn gray sm" type="button" data-ssh="${s.id}">SSH testen</button>` : ""}<button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit-pbs="${s.id}">${icon("pencil")}</button>${s.local ? "" : `<button class="ib red" type="button" title="Entfernen" aria-label="Entfernen" data-del-pbs="${s.id}">${icon("trash")}</button>`}</div></td></tr>`; }).join("")}
        </tbody></table></div>` : `<div class="flush-pad">${empty("Noch kein Backup-Server", state.localPBS ? "Der lokale PBS wird gerade eingebunden …" : "Auf dieser Maschine ist kein Proxmox Backup Server installiert. Einen vorhandenen PBS hinzufügen.", "", "server")}</div>`}
      </div>`;
    const pvePanel = `
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Verbundene Systeme</div><div class="actions"><button class="btn" type="button" data-add-pve>${icon("plus")} Proxmox VE hinzufügen</button></div></div>
        <p class="panel-intro">Ein Knoten genügt, auch bei einem Cluster: Die anderen Knoten findet die Appliance selbst und arbeitet über sie weiter, wenn dieser nicht antwortet. Darüber legt sie Sicherungsjobs an, startet Sicherungen und stellt wieder her.</p>
        ${state.clusters.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Adresse</th><th>Status</th><th>Gäste</th><th></th></tr></thead><tbody>
        ${state.clusters.map((c) => { const x = cst[c.id] || {}; return `<tr>
          <td data-l="Name"><div class="t-main">${esc(c.name)}</div><div class="t-sub mono">${esc(c.token_id)}</div></td>
          <td data-l="Adresse"><span class="mono small">${esc(c.host)}:${c.port || 8006}</span>${(c.peers || []).length ? `<div class="t-sub" title="${esc(c.peers.map((p) => `${p.node}: ${p.host}`).join(", "))}">Ausweichen auf ${esc(c.peers.map((p) => p.node).join(", "))}</div>` : ""}</td>
          <td data-l="Status">${x.online && x.via ? pill(`Über ${x.via}`, "amber", true) + `<div class="t-sub">${esc(c.host)} antwortet nicht${x.via_why ? ": " + esc(x.via_why) : ""}</div>` : x.online ? pill("Online", "green", true) + `<div class="t-sub">PVE ${esc(x.version)} · ${x.nodes} Knoten</div>` : pill("Offline", "rose") + `<div class="t-sub">${esc(x.error || "")}</div>`}</td>
          <td data-l="Gäste">${x.online ? ((x.missing || []).length ? '<span class="bad small">keine Rechte</span>' : `${x.guests} ${x.not_backed_up ? `<div class="t-sub bad">${x.not_backed_up} ohne Job</div>` : ""}`) : "—"}</td>
          <td class="act"><div class="row-actions"><button class="btn gray sm" type="button" data-storages="${c.id}">${icon("database")} Backup-Speicher</button><button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit-pve="${c.id}">${icon("pencil")}</button><button class="ib red" type="button" title="Entfernen" aria-label="Entfernen" data-del-pve="${c.id}">${icon("trash")}</button></div></td></tr>`; }).join("")}
        </tbody></table></div>` : `<div class="flush-pad">${empty("Noch kein Proxmox VE verbunden", "Unten steht, wie du den API-Token anlegst.", "", "server")}</div>`}
        ${state.clusters.filter((c) => (cst[c.id]?.missing || []).length).map((c) => `<div class="flush-pad">${permCallout(c, cst[c.id].missing)}</div>`).join("")}
      </div>`;
    el.innerHTML = pageHead(page.title, page.sub) + (kind === "pve"
      ? pvePanel + `<div class="panel">
<div class="panel-head"><div class="panel-title">Token für Proxmox VE</div></div>
          <p class="panel-intro">In der Shell eines Proxmox-VE-Knotens (Weboberfläche → Knoten → Shell):</p>
          ${codeBlock("pveum user token add root@pam pk95 --privsep 0")}
          <p class="muted small mt">Zeigt Token-ID (<code>root@pam!pk95</code>) und Secret. Das Secret erscheint nur einmal.</p></div>`
      : pbsPanel + `<div class="panel">
<div class="panel-head"><div class="panel-title">Token für einen vorhandenen PBS</div></div>
          <p class="panel-intro">In der Shell des Backup-Servers:</p>
          ${codeBlock("proxmox-backup-manager user generate-token root@pam pk95\nproxmox-backup-manager acl update / Admin --auth-id 'root@pam!pk95'")}
          <p class="muted small mt">Für Freigaben am externen PBS zusätzlich den SSH-Schlüssel der Appliance eintragen:</p>
          ${codeBlock(`mkdir -p /root/.ssh && echo '${state.sshKey}' >> /root/.ssh/authorized_keys`)}</div>`);
    bindCopy(el);
    const addPBS = qs("[data-add-pbs]", el), addPVE = qs("[data-add-pve]", el);
    if (addPBS) addPBS.onclick = () => pbsForm(null, draw);
    if (addPVE) addPVE.onclick = () => pveForm(null, draw);
    qsa("[data-edit-pbs]", el).forEach((b) => b.onclick = () => pbsForm(state.servers.find((s) => s.id === b.dataset.editPbs), draw));
    qsa("[data-edit-pve]", el).forEach((b) => b.onclick = () => pveForm(state.clusters.find((s) => s.id === b.dataset.editPve), draw));
    qsa("[data-swcheck]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/pbs/${b.dataset.swcheck}/health`); await draw(); }, "Geprüft."));
    qsa("[data-reload]", el).forEach((b) => b.onclick = async () => {
      const ok = await confirmDialog({ title: "Dienste neu laden?", tone: "", ic: "refresh", button: "Neu laden",
        text: "proxmox-backup und proxmox-backup-proxy werden sanft neu geladen: Die installierte Version läuft danach, laufende Sicherungen und Kopien arbeiten im alten Prozess zu Ende. Die PBS-Oberfläche ist dabei wenige Sekunden nicht erreichbar." });
      if (ok) run(b, async () => { await POST(`/api/pbs/${b.dataset.reload}/reload`); await draw(); }, "Dienste neu geladen.");
    });
    qsa("[data-ssh]", el).forEach((b) => b.onclick = () => run(b, async () => {
      const r = await POST(`/api/pbs/${b.dataset.ssh}/test-ssh`);
      toast("SSH funktioniert: " + r.output.split("\n")[0] + (r.missing.length ? ` – es fehlt: ${r.missing.join(", ")} (apt install nfs-common cifs-utils)` : ""), r.missing.length ? "error" : "ok");
    }));
    qsa("[data-del-pbs]", el).forEach((b) => b.onclick = async () => {
      const s = state.servers.find((x) => x.id === b.dataset.delPbs);
      if (await confirmDialog({ title: `${s.name} entfernen?`, text: "Die Verbindung wird gelöscht. Sicherungen und Einstellungen auf dem Server bleiben unverändert. Kopierjobs dieses Servers von anderen Backup-Servern funktionieren danach nicht mehr: ihre Lesezugänge dort nimmt die Appliance zurück.", button: "Entfernen" }))
        run(null, async () => { await DEL(`/api/pbs/${s.id}`); await draw(); }, "Verbindung entfernt.");
    });
    qsa("[data-del-pve]", el).forEach((b) => b.onclick = async () => {
      const s = state.clusters.find((x) => x.id === b.dataset.delPve);
      if (await confirmDialog({ title: `${s.name} entfernen?`, text: "Nur die Verbindung wird gelöscht. Sicherungsjobs und Speicher in Proxmox VE bleiben unverändert.", button: "Entfernen" }))
        run(null, async () => { await DEL(`/api/pve/${s.id}`); await draw(); }, "Verbindung entfernt.");
    });
    qsa("[data-storages]", el).forEach((b) => b.onclick = () => pveStoragesDialog(state.clusters.find((c) => c.id === b.dataset.storages)));
  };
  el.innerHTML = pageHead(page.title, "Lade …");
  await draw();
};
PAGES["/proxmox-ve"] = connPage("pve");
PAGES["/backup-server"] = connPage("pbs");
PAGES["/verbindungen"] = () => { history.replaceState({}, "", "/proxmox-ve"); render(); }; // old address: draw anew, menu included

// permCallout explains a PVE token without the needed rights, with the command that fixes it.
function permCallout(c, missing) {
  const user = c.token_id.split("!")[0];
  const cmds = (user !== "root@pam" ? `pveum acl modify / --users ${shq(user)} --roles Administrator\n` : "") + `pveum acl modify / --tokens ${shq(c.token_id)} --roles Administrator`;
  return `<div class="callout red" style="margin:0"><div class="ct"><div class="ch">${esc(c.name)}: dem API-Token fehlen Rechte</div>
    <div class="cb">Ohne sie sieht die Appliance keine VMs, Container und Sicherungsjobs. Fehlend: ${missing.map(esc).join(", ")}.<br>
    Ein Token mit „Privilege Separation“ hat nie mehr Rechte als sein Benutzer${user !== "root@pam" ? ` – deshalb braucht auch <code>${esc(user)}</code> die Rolle` : ""}. Auf einem Knoten von ${esc(c.name)} in der Shell ausführen:</div>
    <div class="mt">${codeBlock(cmds)}</div>
    <div class="cb mt">Kontrolle: <code>pveum user permissions ${esc(shq(c.token_id))} --path /</code> – danach diese Seite neu laden.</div></div></div>`;
}

function codeBlock(text) {
  return `<div class="code"><pre>${esc(text)}</pre><button class="ib" type="button" title="Kopieren" aria-label="Kopieren" data-copy="${esc(text)}">${icon("copy")}</button></div>`;
}
function bindCopy(root) {
  qsa("[data-copy]", root).forEach((b) => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast("Kopiert."); }
    catch (e) { toast("Kopieren nicht möglich – bitte markieren und kopieren.", "error"); }
  });
}

function probeButton(d, hostName, portName, fpName, defPort) {
  const btn = qs(`[data-fbtn="${fpName}"]`, d);
  if (!btn) return;
  btn.onclick = () => run(btn, async () => {
    const v = formValues(qs("form", d));
    showErrors(d, null);
    try {
      const r = await POST("/api/probe", { host: v[hostName], port: Number(v[portName]) || defPort });
      qs(`[name="${fpName}"]`, d).value = r.fingerprint;
      toast("Fingerabdruck abgerufen – bitte mit dem auf dem Server vergleichen.");
    } catch (e) { showErrors(d, e); }
  });
}

function pbsForm(s, done) {
  const edit = !!s;
  s = s || { port: 8007, ssh_user: "root", ssh_port: 22 };
  if (s.local) {
    return formDialog({ title: "Backup-Server dieser Appliance", ic: "server", text: "Läuft in dieser VM und ist mit einem eigenen Token verbunden. Für Proxmox VE zählt die Adresse, unter der die Appliance im Netz erreichbar ist.",
      fields: [{ name: "name", label: "Name", value: s.name, required: true }, { name: "public_host", label: "Adresse für Proxmox VE", value: s.public_host, hint: "IP oder Hostname dieser VM, z. B. 192.168.1.20", mono: true }],
      submit: async (v) => { await PUT(`/api/pbs/${s.id}`, v); toast("Gespeichert."); done(); } });
  }
  formDialog({
    title: edit ? `${s.name} bearbeiten` : "Backup-Server hinzufügen", ic: "server",
    text: "Ein vorhandener Proxmox Backup Server. Token mit der Rolle Admin auf / (siehe unten auf der Seite).",
    fields: [
      { name: "name", label: "Name", value: s.name, required: true, placeholder: "PBS Büro" },
      { name: "host", label: "Adresse", value: s.host, required: true, placeholder: "192.168.1.30", mono: true },
      { name: "port", label: "Port", type: "number", value: s.port || 8007 },
      { name: "auth_id", label: "Token-ID", value: s.auth_id, required: true, placeholder: "root@pam!pk95", mono: true },
      { name: "secret", label: "Secret", type: "password", value: "", required: !edit, placeholder: edit ? "unverändert" : "xxxxxxxx-xxxx-…", mono: true },
      { name: "fingerprint", label: "Fingerabdruck des Zertifikats", value: s.fingerprint, required: true, wide: true, mono: true, button: "Abrufen", hint: "Steht im PBS unter Dashboard → „Show Fingerprint“." },
      { name: "public_host", label: "Adresse für Proxmox VE (optional)", value: s.public_host, placeholder: "wie Adresse", mono: true, hint: "Nur nötig, wenn PVE den Server unter einer anderen Adresse erreicht." },
      { type: "html", name: "sshsep", wide: true, html: `<div class="section-title" style="margin-top:6px">SSH-Zugang (für NFS/SMB-Freigaben auf diesem PBS)</div><div class="hint">Schlüssel der Appliance auf dem PBS eintragen:</div>${codeBlock(`mkdir -p /root/.ssh && echo '${state.sshKey}' >> /root/.ssh/authorized_keys`)}` },
      { name: "ssh_enabled", label: "SSH verwenden", type: "checkbox", value: s.ssh_enabled, hint: "Der Hostschlüssel wird beim ersten Kontakt gemerkt." },
      { name: "ssh_host", label: "SSH-Adresse", value: s.ssh_host, placeholder: "wie Adresse", mono: true },
      { name: "ssh_port", label: "SSH-Port", type: "number", value: s.ssh_port || 22 },
      { name: "ssh_user", label: "SSH-Benutzer", value: s.ssh_user || "root", mono: true },
    ],
    onMount: (d) => { probeButton(d, "host", "port", "fingerprint", 8007); bindCopy(d); },
    submit: async (v) => {
      if (edit) await PUT(`/api/pbs/${s.id}`, v); else await POST("/api/pbs", v);
      toast(edit ? "Gespeichert." : "Backup-Server verbunden.");
      done();
    },
  });
}

function pveForm(s, done) {
  const edit = !!s;
  s = s || { port: 8006 };
  formDialog({
    title: edit ? `${s.name} bearbeiten` : "Proxmox VE hinzufügen", ic: "server",
    text: "Adresse eines Knotens und ein API-Token ohne Privilege Separation (oder mit der Rolle Administrator).",
    fields: [
      { name: "name", label: "Name", value: s.name, required: true, placeholder: "Cluster Zuhause" },
      { name: "host", label: "Adresse eines Knotens", value: s.host, required: true, placeholder: "192.168.1.10", mono: true },
      { name: "port", label: "Port", type: "number", value: s.port || 8006 },
      { name: "token_id", label: "Token-ID", value: s.token_id, required: true, placeholder: "root@pam!pk95", mono: true },
      { name: "secret", label: "Secret", type: "password", required: !edit, placeholder: edit ? "unverändert" : "xxxxxxxx-xxxx-…", mono: true },
      { name: "fingerprint", label: "Fingerabdruck des Zertifikats", value: s.fingerprint, required: true, wide: true, mono: true, button: "Abrufen", hint: "Steht in PVE unter Knoten → System → Zertifikate (pve-ssl.pem)." },
    ],
    onMount: (d) => probeButton(d, "host", "port", "fingerprint", 8006),
    submit: async (v) => {
      if (edit) await PUT(`/api/pve/${s.id}`, v); else await POST("/api/pve", v);
      toast(edit ? "Gespeichert." : "Proxmox VE verbunden.");
      done();
    },
  });
}

async function pveStoragesDialog(cl) {
  const d = openDialog(`${dlgHead({ ic: "database", title: `Backup-Speicher in ${esc(cl.name)}`, text: "PBS-Datastores, die Proxmox VE als Ziel für Sicherungen kennt. Beim Eintragen legt die Appliance auf dem Backup-Server einen eigenen Token an, der nur diesen Datastore benutzen darf." })}
    <div class="dlg-body" data-body><div class="flex"><span class="spinner"></span> Lade …</div></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
  const body = qs("[data-body]", d);
  const draw = async () => {
    const [r, kr] = await Promise.all([GET(`/api/pve/${cl.id}/storages`), GET("/api/enckeys?usage=0")]);
    const pbs = r.storages.filter((s) => s.type === "pbs");
    const keyOpts = keyOptions(kr.keys);
    body.innerHTML = `${pbs.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Speicher</th><th>Ziel</th><th>Verschlüsselung</th><th>Benutzer</th><th></th></tr></thead><tbody>
      ${pbs.map((s) => `<tr><td data-l="Speicher"><div class="t-main">${esc(s.storage)} ${s.disable ? pill("aus") : ""}</div></td><td data-l="Ziel">${esc(s.pbs_name || s.server)} / <b>${esc(s.datastore)}</b>${s.namespace ? ` <span class="tag">ns ${esc(s.namespace)}</span>` : ""}</td>
        <td data-l="Verschlüsselung">${storageKeyCell(s["encryption-key"], s.key_name)}</td><td data-l="Benutzer" class="mono small">${esc(s.username)}</td>
        <td class="act"><button class="ib" type="button" title="Verschlüsselung" aria-label="Verschlüsselung von ${esc(s.storage)}" data-key="${esc(s.storage)}">${icon("lock")}</button><button class="ib red" type="button" title="Austragen" aria-label="Austragen" data-del="${esc(s.storage)}">${icon("trash")}</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">${icon("database")}<b>Noch kein PBS-Speicher</b><p>Unten einen Datastore eintragen.</p></div>`}
      <div class="section"><div class="section-title">Datastore eintragen</div><div class="form-error" hidden></div><form class="form-grid" novalidate data-add>
        ${field({ name: "pbs", label: "Backup-Server", type: "select", options: [["", "– wählen –"], ...state.servers.map((s) => [s.id, s.name])] })}
        ${field({ name: "store", label: "Datastore", type: "select", options: [["", "– zuerst Server wählen –"]] })}
        ${field({ name: "name", label: "Name in Proxmox VE (optional)", placeholder: "automatisch: pk95-<datastore>", mono: true })}
        ${field({ name: "namespace", label: "Namespace (optional)", placeholder: "leer = Wurzel", mono: true })}
        ${field({ name: "key", label: "Verschlüsselung", type: "select", value: kr.keys[0]?.id || "new", options: keyOpts, hint: KEY_HINT })}
        <div class="field wide"><div><button class="btn" type="submit">${icon("plus")} Eintragen</button></div></div></form></div>`;
    const form = qs("[data-add]", body);
    const sel = qs('[name="pbs"]', form);
    sel.onchange = async () => {
      const st = qs('[name="store"]', form);
      st.innerHTML = `<option value="">Lade …</option>`;
      if (!sel.value || !(await fillStores(st, sel.value, { fixedOnly: true, emptyText: "(kein Datastore)", loading: false }))) return;

    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs("button[type=submit]", form);
      try {
        btn.disabled = true; showErrors(body, null);
        const res = await POST(`/api/pve/${cl.id}/storages`, formValues(form));
        toast("In Proxmox VE eingetragen."); await draw();
        if (res.new_key) keyDialog(res.new_key, draw, true);
      } catch (err) { showErrors(body, err); } finally { btn.disabled = false; }
    };
    qsa("[data-key]", body).forEach((b) => b.onclick = () => {
      const st = pbs.find((x) => x.storage === b.dataset.key);
      storageKeyDialog({ cluster: cl.id, cluster_name: cl.name, storage: st.storage, key_fp: st["encryption-key"], key_id: st.key_id, state: !st["encryption-key"] ? "plain" : st.key_id ? "ok" : "missing" }, kr.keys, draw);
    });
    qsa("[data-del]", body).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: `Speicher ${b.dataset.del} austragen?`, text: "Proxmox VE kennt den Speicher danach nicht mehr; Sicherungsjobs mit diesem Ziel schlagen fehl. Die Sicherungen auf dem Backup-Server bleiben erhalten.", button: "Austragen" }))
        run(b, async () => { await DEL(`/api/pve/${cl.id}/storages/${enc(b.dataset.del)}`); await draw(); }, "Ausgetragen.");
    });
  };
  try { await draw(); } catch (e) { body.innerHTML = `<div class="form-error">${esc(e.message)}</div>`; }
}

// ---------- server picker ----------
function noServer(el, title) {
  el.innerHTML = pageHead(title) + empty("Kein Backup-Server verbunden", state.hasLocal ? "Unter Backup-Server den PBS dieser Appliance prüfen oder einen vorhandenen PBS hinzufügen." : "Diese Appliance hat keinen eigenen PBS. Unter Backup-Server einen vorhandenen PBS mit API-Token eintragen.", `<a class="btn" href="/backup-server" data-go>Backup-Server</a>`, "server");
}

// ---------- Datastores ----------
PAGES["/datastores"] = async (el, token) => {
  await loadConn();
  if (!state.servers.length) return noServer(el, "Datastores");
  // Links to one server (?server=…) jump to its block.
  const focus = new URLSearchParams(location.search).get("server");
  let jumped = false;
  let links = {}; // "server|store" → the Proxmox VE storages that point to it
  const linksOf = (srv, d) => links[srv.id + "|" + d.name] || [];
  // pveCell says whether Proxmox VE can back up onto a datastore, or offers to connect it.
  const pveCell = (srv, d) => {
    if (d.removable || !state.clusters.length) return ""; // USB disks: see Wechselplatten
    const l = linksOf(srv, d);
    const missing = state.clusters.filter((c) => !l.some((x) => x.cluster === c.id));
    const btn = missing.length && can("admin") ? `<button type="button" class="linkbtn" data-connect="${esc(d.name)}">${icon("link", "sm")} ${l.length ? "Mit weiterem Proxmox VE verbinden" : "Mit Proxmox VE verbinden"}</button>` : "";
    if (l.length) return `<div class="t-sub">In Proxmox VE: ${l.map((x) => `<b>${esc(x.storage)}</b>${state.clusters.length > 1 ? " (" + esc(x.cluster_name) + ")" : ""}${esc(nodesText(x.nodes))}${x.disable ? " – abgeschaltet" : ""}`).join(", ")}${btn ? " · " + btn : ""}</div>`;
    return `<div class="t-sub"><span class="warnc">Noch nicht in Proxmox VE</span> – Sicherungsjobs können ihn nicht nutzen.${btn ? " " + btn : ""}</div>`;
  };
  const section = ({ srv, list, s3, err }) => {
    if (err) return `<div data-srv="${esc(srv.id)}"><div class="panel"><div class="panel-head"><div class="panel-title">${esc(srv.name)}</div></div>${callout("red", "Nicht erreichbar", esc(err))}</div></div>`;
    // Damaged backups belong to this server: inside its block, under the title.
    const dmg = damageCallouts(list) ? `<div style="padding:0 16px">${damageCallouts(list)}</div>` : "";
    return `<div data-srv="${esc(srv.id)}">` +
      (list.length ? `<div class="panel flush"><div class="panel-head"><div class="panel-title">${esc(srv.name)}</div><div class="actions">${s3 ? `<button class="btn gray sm" type="button" data-s3>${icon("globe")} Cloud (S3)</button>` : ""}<button class="btn sm" type="button" data-add>${icon("plus")} Datastore anlegen</button></div></div>${dmg}<div class="table-wrap"><table class="resp"><thead><tr><th>Datastore</th><th style="min-width:180px">Belegung</th><th>Aufbewahrung</th><th>Zeitpläne</th><th></th></tr></thead><tbody>
      ${list.map((d) => {
        const mounted = d["mount-status"] !== "notmounted";
        return `<tr class="${mounted ? "" : "off"}">
        <td data-l="Datastore"><div class="t-main">${esc(d.name)} ${d.removable ? pill(mounted ? "USB eingehängt" : "USB ausgehängt", mounted ? "blue" : "") : ""} ${d.share ? pill("Freigabe", "blue") : ""} ${s3Of(d) ? pill("Cloud (S3)", "blue") : ""} ${d["maintenance-mode"] ? pill("Wartung", "amber") : ""}</div>
          ${s3Of(d) ? `<div class="t-sub">Bucket <b>${esc(s3Of(d).bucket)}</b> · S3-Ziel ${esc(s3Of(d).client)} · Cache <span class="mono">${esc(d.path)}</span></div>` : `<div class="t-sub mono">${esc(d.path)}</div>`}${d.comment ? `<div class="t-sub">${esc(d.comment)}</div>` : ""}${d.rotation ? `<div class="t-sub">Wechselplatte: ${esc(d.rotation)}</div>` : ""}${d.share ? `<div class="t-sub">auf „${esc(d.share)}“</div>` : ""}${pveCell(srv, d)}</td>
        <td data-l="Belegung">${d.total ? usageBar(d.used, d.total) + `<div class="t-sub">${fmtBytes(d.used)} von ${fmtBytes(d.total)}</div>` : `<span class="small muted">${esc(d.error || (mounted ? "—" : "Platte nicht eingehängt"))}</span>`}
          ${fcLine(d.forecast, d.name)}</td>
        <td data-l="Aufbewahrung" class="small">${d.prune ? esc(keepText(d.prune)) + `<div class="t-sub">${esc(d.prune.schedule)}${d.prune["last-run-state"] && d.prune["last-run-state"] !== "OK" ? ' · <span class="bad">' + esc(d.prune["last-run-state"]) + "</span>" : ""}</div>` : d.rotation ? '<span class="muted">über Wechselplatten-Satz</span>' : '<span class="muted">alles behalten</span>'}</td>
        <td data-l="Zeitpläne" class="small"><div>Freigeben: ${esc(d.gc_schedule || "—")}</div><div>Prüfen: ${esc(d.verify?.schedule || "—")}</div>${checkLine(d)}</td>
        <td class="act"><div class="row-actions">
          ${d.removable ? `<button class="btn gray sm" type="button" data-mount="${esc(d.name)}" data-on="${mounted ? 0 : 1}">${icon(mounted ? "eject" : "download")} ${mounted ? "Aushängen" : "Einhängen"}</button>` : ""}
          <button class="btn gray sm" type="button" data-snaps="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("archive")} Sicherungen</button>
          <button class="ib" type="button" title="Speicher jetzt freigeben (Garbage Collection)" aria-label="Speicher freigeben" data-act="gc" data-store="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("sparkles")}</button>
          <button class="ib" type="button" title="Jetzt prüfen (Verify)" aria-label="Prüfen" data-act="verify" data-store="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("shield")}</button>
          ${!d.removable && !s3Of(d) ? `<button class="ib" type="button" title="Wer belegt den Platz? (Platz je Gast)" aria-label="Platz je Gast in ${esc(d.name)}" data-space="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("chart")}</button>` : ""}
          <button class="ib" type="button" title="Namespaces" aria-label="Namespaces in ${esc(d.name)}" data-ns="${esc(d.name)}" ${mounted ? "" : "disabled"}>${icon("folder")}</button>
          ${!d.removable && !s3Of(d) && can("admin") ? `<button class="ib" type="button" title="Datastore vergrößern" aria-label="Vergrößern" data-grow="${esc(d.name)}">${icon("expand")}</button>` : ""}
          <button class="ib" type="button" title="Aufbewahrung und Zeitpläne" aria-label="Einstellungen" data-edit="${esc(d.name)}">${icon("cog")}</button>
          <button class="ib red" type="button" title="Entfernen" aria-label="Entfernen" data-del="${esc(d.name)}">${icon("trash")}</button></div></td></tr>`; }).join("")}
      </tbody></table></div></div>` : `<div class="panel"><div class="panel-head"><div class="panel-title">${esc(srv.name)}</div><div class="actions">${s3 ? `<button class="btn gray sm" type="button" data-s3>${icon("globe")} Cloud (S3)</button>` : ""}</div></div>${empty("Noch kein Datastore", "Ein Datastore kann auf einer freien Platte der VM, auf einer NFS/SMB-Freigabe oder in einem Verzeichnis liegen. USB-Wechselplatten richtest du unter „Wechselplatten“ ein.", `<button class="btn" type="button" data-add2>${icon("plus")} Datastore anlegen</button>`, "database")}</div>`) +
      (s3 && s3.endpoints.length ? `<div class="panel"><div class="panel-head"><div class="panel-title">Cloud-Ziele (S3)</div></div>
        <div class="table-wrap"><table class="resp"><thead><tr><th>Ziel</th><th>Anbieter</th><th>Datastores</th><th>Upload</th><th></th></tr></thead><tbody>
        ${s3.endpoints.map((e) => `<tr><td data-l="Ziel"><div class="t-main mono">${esc(e.id)}</div><div class="t-sub mono">${esc(e.endpoint)}${e.region ? " · " + esc(e.region) : ""}</div></td><td data-l="Anbieter">${esc(e.provider)}</td>
          <td data-l="Datastores">${e.stores.length ? e.stores.map(esc).join(", ") : '<span class="muted small">noch keiner</span>'}</td>
          <td data-l="Upload" class="small">${e["rate-out"] ? "höchstens " + esc(rateLabel(e["rate-out"])) : '<span class="muted">unbegrenzt</span>'}</td>
          <td class="act"><button class="ib" type="button" title="Upload begrenzen" aria-label="Upload zu ${esc(e.id)} begrenzen" data-s3lim="${esc(e.id)}">${icon("signal")}</button><button class="ib red" type="button" title="S3-Ziel austragen" aria-label="S3-Ziel ${esc(e.id)} austragen" data-s3del="${esc(e.id)}" ${e.stores.length ? "disabled" : ""}>${icon("trash")}</button></td></tr>`).join("")}</tbody></table></div></div>` : "") + `</div>`;
  };
  const bind = (box, { srv, list, s3 }) => {
    const sid = srv.id;
    const add = () => datastoreCreate(srv, draw);
    qsa("[data-add], [data-add2]", box).forEach((b) => b.onclick = add);
    const s3b = qs("[data-s3]", box);
    if (s3b) s3b.onclick = () => s3Wizard(srv, s3, list, draw);
    qsa("[data-s3lim]", box).forEach((b) => b.onclick = () => {
      const e = s3.endpoints.find((x) => x.id === b.dataset.s3lim);
      formDialog({ title: `Upload zu ${e.id} begrenzen`, ic: "signal", cls: "",
        text: "Gilt für alles, was der Backup-Server in diesen Cloud-Speicher hochlädt – zu jeder Uhrzeit. Für die Uhrzeit: im Kopierjob „Spätestens fertig um“ setzen.",
        fields: [{ name: "rate_out", label: "Höchstens (MB/s)", type: "number", min: 0, value: e["rate-out"] ? rateMB(e["rate-out"]) : "", placeholder: "unbegrenzt", wide: true, hint: "Leer oder 0 = unbegrenzt. 10 MB/s ≈ 80 Mbit/s." }],
        submit: async (v) => { await PUT(`/api/pbs/${sid}/s3/${enc(e.id)}/limit`, { rate_out: Number(v.rate_out) || 0 }); toast("Gespeichert."); draw(); } });
    });
    qsa("[data-s3del]", box).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: `S3-Ziel ${b.dataset.s3del} austragen?`, text: "Der Backup-Server vergisst Adresse und Schlüssel. Die Daten im Bucket bleiben unverändert.", button: "Austragen" }))
        run(b, async () => { await DEL(`/api/pbs/${sid}/s3/${enc(b.dataset.s3del)}`); await draw(); }, "Ausgetragen.");
    });
    qsa("[data-act]", box).forEach((b) => b.onclick = () => run(b, async () => {
      const r = await POST(`/api/pbs/${sid}/datastores/${enc(b.dataset.store)}/${b.dataset.act}`);
      showTask("pbs:" + sid, r.upid, (b.dataset.act === "gc" ? "Speicher freigeben: " : "Prüfung: ") + b.dataset.store);
    }));
    qsa("[data-mount]", box).forEach((b) => b.onclick = () => run(b, async () => {
      const r = await POST(`/api/pbs/${sid}/datastores/${enc(b.dataset.mount)}/${b.dataset.on === "1" ? "mount" : "unmount"}`);
      showTask("pbs:" + sid, r.upid, (b.dataset.on === "1" ? "Einhängen: " : "Aushängen: ") + b.dataset.mount);
      setTimeout(draw, 2500);
    }));
    qsa("[data-snaps]", box).forEach((b) => b.onclick = () => snapshotsDialog(srv, b.dataset.snaps));
    qsa("[data-fc]", box).forEach((b) => b.onclick = () => forecastDialog(srv, list.find((d) => d.name === b.dataset.fc)));
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => datastoreSettings(srv, list.find((d) => d.name === b.dataset.edit), draw));
    qsa("[data-grow]", box).forEach((b) => b.onclick = () => growDialog(srv, b.dataset.grow, draw, b));
    qsa("[data-space]", box).forEach((b) => b.onclick = () => spaceDialog(srv, b.dataset.space));
    qsa("[data-ns]", box).forEach((b) => b.onclick = () => namespacesDialog(srv, b.dataset.ns));
    qsa("[data-del]", box).forEach((b) => b.onclick = () => datastoreDelete(srv, b.dataset.del, draw, linksOf(srv, { name: b.dataset.del })));
    qsa("[data-connect]", box).forEach((b) => b.onclick = () => connectStoreDialog(srv, b.dataset.connect, linksOf(srv, { name: b.dataset.connect }), draw));
  };
  const draw = async () => {
    const [all, stores] = await Promise.all([Promise.all(state.servers.map(async (srv) => {
      try {
        const [r, s3] = await Promise.all([GET(`/api/pbs/${srv.id}/datastores`), GET(`/api/pbs/${srv.id}/s3`).catch(() => null)]);
        return { srv, list: r.datastores, s3 };
      } catch (e) { return { srv, err: e.message }; }
    })), Promise.all(state.clusters.map((c) => GET(`/api/pve/${c.id}/storages`).then((r) => ({ c, list: r.storages })).catch(() => ({ c, list: [] }))))]);
    if (token !== pageToken) return;
    links = {};
    for (const { c, list } of stores) {
      for (const st of list) {
        if (st.type !== "pbs" || !st.pbs_server) continue;
        (links[st.pbs_server + "|" + st.datastore] ||= []).push({ cluster: c.id, cluster_name: c.name, storage: st.storage, disable: !!st.disable, nodes: st.nodes ? st.nodes.split(",") : [] });
      }
    }
    el.innerHTML = pageHead("Datastores", `Speicherorte der Sicherungen ${state.servers.length > 1 ? "auf allen Backup-Servern" : `auf <b>${esc(state.servers[0].name)}</b>`}. Aufbewahrung, Prüfung und Speicherfreigabe laufen nach Zeitplan auf dem jeweiligen Backup-Server.`) +
      all.map(section).join("") +
      `<div class="callout"><div class="ct"><div class="ch">So funktioniert das Aufräumen</div><div class="cb">„Aufbewahrung“ entfernt alte Sicherungen nach Regeln (z. B. 7 tägliche, 4 wöchentliche). Den Platz gibt erst „Speicher freigeben“ (Garbage Collection) frei – deshalb läuft beides nach Zeitplan. „Prüfen“ liest die Sicherungen und erkennt beschädigte Daten.</div></div></div>`;
    all.forEach((x) => { const box = qs(`[data-srv="${CSS.escape(x.srv.id)}"]`, el); if (box && !x.err) bind(box, x); });
    if (!jumped && focus && all.length > 1) {
      jumped = true;
      const t = qs(`[data-srv="${CSS.escape(focus)}"]`, el);
      if (t) t.scrollIntoView({ block: "start" });
    }
  };
  el.innerHTML = pageHead("Datastores", "Lade …");
  await draw();
  every(30000, token, draw);
};

// ---------- Platzprognose ----------
function fcWhen(f) {
  if (!f.full_at) return "";
  const days = f.days_left;
  const ahead = days <= 0 ? "jetzt" : days < 60 ? `in ${days} ${days === 1 ? "Tag" : "Tagen"}` : `in ${Math.round(days / 30.4)} Monaten`;
  return `voll ca. ${new Date(f.full_at * 1000).toLocaleDateString("de-DE", days < 60 ? { day: "2-digit", month: "2-digit", year: "numeric" } : { month: "long", year: "numeric" })} (${ahead})`;
}
function fcLine(f, store) {
  if (!f || f.state === "unknown") return f && f.removable ? "" : `<div class="t-sub muted">Prognose ab zwei Wochen Verlauf</div>`;
  const tone = { critical: "rose", urgent: "amber", soon: "amber" }[f.state];
  const text = f.state === "stable" ? "wächst nicht" : fcWhen(f);
  return `<div class="t-sub fc-line">${tone ? pill(f.state === "soon" ? "bald voll" : "wird voll", tone) + " " : ""}<button type="button" class="linkbtn" data-fc="${esc(store)}">${icon("chart", "sm")} ${esc(text)}</button></div>`;
}
function perMonth(bytes) { return (bytes >= 0 ? "+" : "−") + fmtBytes(Math.abs(bytes) * 30.4) + " pro Monat"; }

// fcChart draws the usage history, the capacity and the projection until full (one series).
function fcChart(f) {
  const pts = f.points || [];
  if (pts.length < 2) return `<div class="empty">${icon("chart")}<b>Noch zu wenig Verlauf</b><p>Die Appliance merkt sich die Belegung täglich${f.removable ? ", wenn die Platte angesteckt ist" : ""}.</p></div>`;
  const W = 640, H = 220, L = 52, R = 12, T = 14, B = 26;
  const now = Date.now() / 1000;
  const t0 = pts[0][0];
  let t1 = Math.max(now, pts[pts.length - 1][0]) + 14 * 86400;
  if (f.full_at) t1 = Math.min(Math.max(t1, f.full_at + 7 * 86400), now + 400 * 86400);
  // an empty or unknown size must not divide by zero (NaN in every coordinate)
  const yMax = Math.max(f.total || 0, ...pts.map((p) => p[1] || 0)) * 1.06 || 1;
  const x = (t) => L + (t - t0) / (t1 - t0) * (W - L - R);
  const y = (v) => T + (1 - v / yMax) * (H - T - B);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join("");
  const last = pts[pts.length - 1];
  let proj = "";
  if (f.growth_day > 0 && f.state !== "stable") {
    const tEnd = f.full_at ? Math.min(f.full_at, t1) : t1;
    const vEnd = Math.min(f.total, last[1] + f.growth_day * (tEnd - last[0]) / 86400);
    proj = `<path class="fc-proj" d="M${x(last[0]).toFixed(1)} ${y(last[1]).toFixed(1)}L${x(tEnd).toFixed(1)} ${y(vEnd).toFixed(1)}"/>` +
      (f.full_at && f.full_at <= t1 ? `<circle class="fc-end" cx="${x(f.full_at).toFixed(1)}" cy="${y(f.total).toFixed(1)}" r="4"/>` : "");
  }
  const grid = [0, 0.5, 1].map((k) => { const v = f.total * k; return `<line class="fc-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="fc-ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(fmtBytes(v))}</text>`; }).join("");
  const fmtD = (t) => new Date(t * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
  const xl = [[t0, "start"], [now, "middle"], [t1, "end"]].map(([t, a]) => `<text class="fc-ax" x="${x(t).toFixed(1)}" y="${H - 6}" text-anchor="${a}">${a === "middle" ? "heute" : fmtD(t)}</text>`).join("");
  return `<div class="fc-chart" data-chart><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Belegung über die Zeit mit Prognose">
    ${grid}<line class="fc-cap" x1="${L}" x2="${W - R}" y1="${y(f.total).toFixed(1)}" y2="${y(f.total).toFixed(1)}"/>
    <text class="fc-ax" x="${L + 6}" y="${(y(f.total) - 5).toFixed(1)}">Kapazität ${esc(fmtBytes(f.total))}</text>
    <line class="fc-today" x1="${x(now).toFixed(1)}" x2="${x(now).toFixed(1)}" y1="${T}" y2="${H - B}"/>
    <path class="fc-used" d="${line}"/>${proj}${xl}
    <line class="fc-cross" data-cross x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="fc-dot" data-dot r="4" visibility="hidden"/>
  </svg><div class="fc-hover" data-hover hidden></div></div>`;
}
function bindFcChart(box, f) {
  const c = qs("[data-chart]", box);
  if (!c) return;
  const svg = qs("svg", c), cross = qs("[data-cross]", c), dot = qs("[data-dot]", c), hv = qs("[data-hover]", c);
  const pts = f.points;
  const W = 640, L = 52, R = 12;
  const xs = [...qs(".fc-used", c).getAttribute("d").matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  const hide = () => { cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); hv.hidden = true; };
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const vx = (e.clientX - r.left) / r.width * W;
    if (vx < L || vx > W - R) return hide();
    let i = 0;
    for (let k = 1; k < xs.length; k++) if (Math.abs(xs[k][0] - vx) < Math.abs(xs[i][0] - vx)) i = k;
    const [px, py] = xs[i];
    cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
    dot.setAttribute("cx", px); dot.setAttribute("cy", py); dot.setAttribute("visibility", "visible");
    hv.innerHTML = `<b>${new Date(pts[i][0] * 1000).toLocaleDateString("de-DE")}</b><br>${fmtBytes(pts[i][1])} von ${fmtBytes(pts[i][2])} (${pct(pts[i][1], pts[i][2])} %)`;
    hv.hidden = false;
    const left = px / W * r.width;
    hv.style.left = `${Math.min(Math.max(left - hv.offsetWidth / 2, 0), r.width - hv.offsetWidth)}px`;
  });
  svg.addEventListener("pointerleave", hide);
}

// spaceDialog shows which guests take the space of a datastore (after deduplication).
function spaceDialog(srv, store) {
  let timer = null;
  const dlg = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("chart")}</span><div class="grow"><div class="dlg-title">Wer belegt den Platz? ${esc(store)}</div><p class="dlg-text" data-sub>${esc(srv.name)}</p></div></div>
    <div class="dlg-body" data-body><div class="row flex"><span class="spinner"></span> Lade …</div></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-measure hidden>${icon("refresh")} Jetzt messen</button><button class="btn" type="button" data-close>Schließen</button></div>`, "xwide");
  dlg.addEventListener("close", () => clearTimeout(timer));
  const url = `/api/pbs/${enc(srv.id)}/datastores/${enc(store)}/space`;
  const kind = { vm: "VM", ct: "CT", host: "Host" };
  const growth = (g) => {
    if (!g.basis) return '<span class="muted">noch kein Verlauf</span>';
    if (Math.abs(g.growth30) < 64 * 1024 * 1024) return '<span class="muted">gleichbleibend</span>';
    const strong = g.share && g.growth30 > g.share * 0.1;
    return `<span class="${strong ? "bad" : ""}">${g.growth30 > 0 ? "+" : "−"}${fmtBytes(Math.abs(g.growth30))}</span>${g.basis < 30 ? `<div class="t-sub">aus ${g.basis} Tagen hochgerechnet</div>` : ""}`;
  };
  const draw = (s) => {
    const btn = qs("[data-measure]", dlg);
    btn.hidden = !s.shell || !can("operator");
    btn.disabled = s.running;
    qs("[data-sub]", dlg).innerHTML = `${esc(srv.name)}${s.measured ? ` · gemessen ${esc(fmtAgo(s.measured))}${s.duration ? ` in ${s.duration < 90 ? s.duration + " s" : Math.round(s.duration / 60) + " min"}` : ""}` : ""}`;
    const body = qs("[data-body]", dlg);
    const running = s.running ? `<div class="row flex"><span class="spinner"></span> Zählt die Daten aller Sicherungen – bei großen Datastores einige Minuten.</div>` : "";
    if (!s.shell) { body.innerHTML = callout("yellow", "Braucht den SSH-Zugang", `Die Appliance zählt dafür auf dem Backup-Server nach, welche Daten zu welchem Gast gehören. Unter <a href="/backup-server" data-go>Backup-Server</a> SSH für ${esc(srv.name)} einrichten.`); return; }
    if (!s.guests.length) {
      body.innerHTML = running || (s.error ? callout("red", "Messung fehlgeschlagen", esc(s.error)) : empty("Noch nicht gemessen", "Die Appliance misst einmal am Tag. „Jetzt messen“ zählt sofort nach.", "", "chart"));
      return;
    }
    const top = s.guests[0].share || 1;
    body.innerHTML = running + (s.error ? callout("yellow", "Letzte Messung fehlgeschlagen – angezeigt wird die davor", esc(s.error)) : "") +
      `<div class="table-wrap"><table class="resp"><thead><tr><th>Gast</th><th style="min-width:200px">Anteil am Datastore</th><th class="num">Frei beim Löschen</th><th class="num">Neueste Sicherung</th><th class="num">Stände</th><th>Wachstum 30 Tage</th></tr></thead><tbody>
      ${s.guests.map((g) => `<tr><td data-l="Gast"><div class="t-main">${pill(kind[g.type] || g.type)} <b>${esc(g.id)}</b> ${esc(g.type === "host" ? "" : g.name || "")}</div>${g.gone ? `<div class="t-sub">nicht mehr in Proxmox VE – alte Stände</div>` : ""}${g.ns ? `<div class="t-sub">Namespace ${esc(g.ns)}</div>` : ""}</td>
        <td data-l="Anteil"><div class="usage"><span class="track"><span class="fill" style="width:${Math.max(1, Math.round((g.share * 100) / top))}%"></span></span></div><div class="t-sub">${fmtBytes(g.share)} · ${pct(g.share, s.total)} %</div></td>
        <td data-l="Frei beim Löschen" class="num">${fmtBytes(g.exclusive)}</td>
        <td data-l="Neueste Sicherung" class="num">${g.logical ? fmtBytes(g.logical) : "—"}</td>
        <td data-l="Stände" class="num">${g.snapshots || "—"}</td>
        <td data-l="Wachstum">${growth(g)}</td></tr>`).join("")}
      <tr><td><b>Zusammen</b></td><td><b>${fmtBytes(s.total)}</b><div class="t-sub">${s.chunks.toLocaleString("de-DE")} Datenblöcke</div></td><td></td><td></td><td></td><td></td></tr></tbody></table></div>
      <p class="hint mt"><b>Anteil:</b> Daten, die mehrere Gäste gemeinsam haben (z. B. dasselbe Betriebssystem), zählen anteilig – alle Anteile zusammen ergeben den belegten Platz. <b>Frei beim Löschen:</b> Daten, die nur dieser Gast nutzt; frei werden sie, wenn alle seine Stände gelöscht sind und die Speicherfreigabe gelaufen ist. <b>Neueste Sicherung:</b> Größe vor Deduplizierung und Kompression.</p>`;
  };
  const load = async () => {
    try {
      const s = await GET(url);
      if (!dlg.open) return;
      draw(s);
      if (s.running) timer = setTimeout(load, 3000);
    } catch (e) { qs("[data-body]", dlg).innerHTML = callout("red", "Nicht geladen", esc(e.message)); }
  };
  qs("[data-measure]", dlg).onclick = (e) => run(e.currentTarget, async () => { draw(await POST(url)); clearTimeout(timer); timer = setTimeout(load, 1500); });
  load();
}

// namespacesDialog lists the namespaces of a datastore with their backups and who uses them;
// admins create new ones and delete those that are empty and unused (never backups).
function namespacesDialog(srv, store) {
  const admin = can("admin");
  const dlg = openDialog(`${dlgHead({ ic: "folder", title: `Namespaces: ${esc(store)}`, text: esc(srv.name) })}
    <div class="dlg-body" data-body><div class="row flex"><span class="spinner"></span> Lade …</div></div>
    <div class="dlg-foot">${admin ? `<button class="btn gray" type="button" data-new hidden>${icon("plus")} Namespace anlegen</button>` : ""}<span class="spacer"></span><button class="btn" type="button" data-close>Schließen</button></div>`, "xwide");
  const url = `/api/pbs/${enc(srv.id)}/datastores/${enc(store)}/namespaces`;
  let list = [];
  const depth = (ns) => (ns ? ns.split("/").length : 0);
  const draw = (r) => {
    const body = qs("[data-body]", dlg);
    const add = qs("[data-new]", dlg);
    if (add) add.hidden = !r.mounted;
    if (!r.mounted) { body.innerHTML = callout("yellow", "Platte nicht eingehängt", "Die Namespaces stehen auf der Platte. Zum Ansehen und Anlegen den Datastore zuerst einhängen."); return; }
    list = r.namespaces;
    body.innerHTML = (r.unknown?.length ? callout("yellow", "Nicht alles erreichbar – Löschen gesperrt", `Was diese Quellen benutzen, fehlt in der Liste: ${r.unknown.map(esc).join("; ")}.`) : "") +
      `<div class="table-wrap"><table class="resp"><thead><tr><th>Namespace</th><th class="num">Sicherungen</th><th class="num">Größe</th><th>Benutzt von</th>${admin ? "<th></th>" : ""}</tr></thead><tbody>
      ${list.map((n) => {
        const dp = depth(n.ns);
        const name = n.ns ? n.ns.split("/").pop() : "Wurzel";
        const quiet = n.ns && !n.deletable && !n.snapshots && !n.uses.length; // the reason is not visible otherwise
        return `<tr><td data-l="Namespace"><div style="padding-left:${Math.max(0, dp - 1) * 18}px"><div class="t-main">${n.ns ? `<span class="mono">${esc(name)}</span>` : "<b>Wurzel</b>"}</div>${dp > 1 ? `<div class="t-sub mono">${esc(n.ns)}</div>` : ""}</div></td>
          <td data-l="Sicherungen" class="num">${n.snapshots ? `${n.snapshots}<div class="t-sub">${n.groups} ${n.groups === 1 ? "Gast/Server" : "Gäste/Server"}</div>` : '<span class="muted">—</span>'}</td>
          <td data-l="Größe" class="num">${n.size ? fmtBytes(n.size) : '<span class="muted">—</span>'}</td>
          <td data-l="Benutzt von" class="small">${n.uses.length ? n.uses.map((u) => `<div>${esc(u.label)}</div>`).join("") : '<span class="muted">nichts</span>'}${quiet ? `<div class="t-sub">${esc(n.reason)}</div>` : ""}</td>
          ${admin ? `<td class="act">${n.ns ? `<button class="ib red" type="button" title="${esc(n.deletable ? "Löschen" : n.reason)}" aria-label="Namespace ${esc(n.ns)} löschen" data-del="${esc(n.ns)}" ${n.deletable ? "" : "disabled"}>${icon("trash")}</button>` : ""}</td>` : ""}</tr>`;
      }).join("")}</tbody></table></div>
      <p class="hint mt"><b>Sicherungen</b> und <b>Größe</b> zählen nur, was direkt in diesem Namespace liegt; die Größe ist die Summe der Sicherungen vor Deduplizierung. Löschen lässt sich nur ein Namespace, der leer ist (auch darunter) und den nichts benutzt – Sicherungen werden hier nie gelöscht.</p>`;
    qsa("[data-del]", body).forEach((b) => b.onclick = async () => {
      const ns = b.dataset.del;
      const kids = list.filter((n) => n.ns.startsWith(ns + "/")).length;
      if (!await confirmDialog({ title: `Namespace ${ns} löschen?`, text: `Er ist leer und wird von nichts benutzt${kids === 1 ? "; der leere Namespace darunter geht mit" : kids ? `; die ${kids} leeren Namespaces darunter gehen mit` : ""}. Sicherungen werden dabei nie gelöscht – liegt inzwischen doch eine darin, lehnt der Backup-Server ab.` })) return;
      run(b, async () => { await DEL(`${url}?ns=${enc(ns)}`); await load(); }, "Namespace gelöscht.");
    });
  };
  const load = async () => {
    try {
      const r = await GET(url);
      if (dlg.open) draw(r);
    } catch (e) { qs("[data-body]", dlg).innerHTML = callout("red", "Nicht geladen", esc(e.message)); }
  };
  const add = qs("[data-new]", dlg);
  if (add) add.onclick = () => formDialog({
    title: `Namespace in ${store} anlegen`, ic: "folder", button: "Anlegen", cls: "",
    text: "Proxmox VE, Linux-Server und Kopierjobs können danach in diesen Namespace sichern – getrennt von allem anderen im Datastore.",
    fields: [
      { name: "name", label: "Name", required: true, mono: true, wide: true, placeholder: "z. B. kunde-mueller", hint: "Buchstaben (ohne Umlaute), Ziffern und - . _ – höchstens 31 Zeichen, bis zu 7 Ebenen." },
      { name: "parent", label: "Liegt in", type: "select", wide: true, value: "", options: [["", "Wurzel"], ...list.filter((n) => n.ns && depth(n.ns) < 7 && n.ns !== "pk95-appliance" && !n.ns.startsWith("pk95-appliance/")).map((n) => [n.ns, n.ns])] },
    ],
    submit: async (v) => { const r = await POST(url, v); toast(`Namespace ${r.ns} angelegt.`); await load(); },
  });
  load();
}

function forecastDialog(srv, d) {
  const f = d.forecast;
  const state = { critical: ["Wird sehr bald voll", "rose"], urgent: ["Wird in wenigen Wochen voll", "amber"], soon: ["Wird in den nächsten Monaten voll", "amber"], ok: ["Reicht noch lange", "green"], stable: ["Wächst nicht", "green"], unknown: ["Noch keine Prognose", ""] }[f.state] || ["", ""];
  const rows = [["Belegt", `${fmtBytes(f.used)} von ${fmtBytes(f.total)} (${pct(f.used, f.total)} %)`]];
  if (f.basis_days) rows.push(["Wachstum", `${perMonth(f.growth_day)} <span class="muted small">(gemessen über ${f.basis_days} Tage)</span>`]);
  if (f.pct90_at && f.pct90_at * 1000 > Date.now()) rows.push(["90 % erreicht", new Date(f.pct90_at * 1000).toLocaleDateString("de-DE")]);
  if (f.full_at) rows.push(["Voll", esc(fcWhen(f).replace(/^voll ca\. /, "etwa "))]);
  if (f.removable) rows.push(["Messwerte", "nur an Tagen, an denen die Platte angesteckt war"]);
  const advice = d.advice || [];
  const dlg = openDialog(`${dlgHead({ ic: "chart", title: `Platzprognose: ${esc(d.name)}`, text: `${esc(srv.name)} · ${pill(state[0], state[1], true)}` })}
    <div class="dlg-body">${fcChart(f)}
      <table class="kv mt">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>
      ${advice.length ? `<div class="section-title mt">Was hilft</div><ul class="fc-advice">${advice.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
      <p class="hint mt">Die Prognose verlängert das Wachstum der letzten ${f.removable ? "sechs Monate" : "zwei Monate"} gerade weiter. Neue Server, eine geänderte Aufbewahrung oder eine Speicherfreigabe ändern sie; sie wird täglich neu berechnet.</p></div>
    <div class="dlg-foot">${!f.removable && !s3Of(d) ? `<button class="btn gray" type="button" data-who>${icon("chart")} Wer belegt den Platz?</button>` : ""}<span class="spacer"></span><button class="btn" type="button" data-close>Schließen</button></div>`, "wide");
  const who = qs("[data-who]", dlg);
  if (who) who.onclick = () => { dlg.close(); spaceDialog(srv, d.name); };
  bindFcChart(dlg, f);
}

const retentionFields = (v = {}) => [
  { type: "html", wide: true, html: `<div class="section-title">Aufbewahrung</div><div class="hint">Leer oder 0 = diese Regel nicht verwenden. Ganz leer = nichts wird automatisch gelöscht.</div>` },
  { name: "keep_last", label: "Letzte", type: "number", min: 0, value: v["keep-last"] || "" },
  { name: "keep_daily", label: "Täglich", type: "number", min: 0, value: v["keep-daily"] || "" },
  { name: "keep_weekly", label: "Wöchentlich", type: "number", min: 0, value: v["keep-weekly"] || "" },
  { name: "keep_monthly", label: "Monatlich", type: "number", min: 0, value: v["keep-monthly"] || "" },
  { name: "keep_yearly", label: "Jährlich", type: "number", min: 0, value: v["keep-yearly"] || "" },
  { name: "prune_schedule", label: "Aufräumen um", value: v.schedule || "daily", mono: true, hint: "PBS-Zeitplan: daily, 03:00, sat 02:00 …" },
];

// ---------- Cloud (S3) ----------
function s3Of(d) {
  const b = d.backend || "";
  if (!b.includes("type=s3")) return null;
  const kv = Object.fromEntries(b.split(",").map((x) => x.split("=")));
  return { client: kv.client || "", bucket: kv.bucket || "" };
}

// s3Wizard: provider and keys → bucket → datastore with cache, retention and nightly copy.
function s3Wizard(srv, s3, stores, done) {
  const P = s3.providers;
  let prov = P[0], ep = null;
  const d = openDialog(`${dlgHead({ ic: "globe", title: "Cloud-Speicher (S3) anbinden", text: "Ein Datastore im Bucket eines S3-Anbieters, als Kopie außer Haus. Der Backup-Server legt die Daten dort ab und hält einen lokalen Cache. Anbieter berechnen Speicher, Abrufe und teils Übertragung – die Kosten im Blick behalten." })}
    <div class="dlg-body" data-step></div>`, "wide");
  d.dataset.busy = "1";
  const box = qs("[data-step]", d);
  const cancel = async () => { if (ep) { try { await DEL(`/api/pbs/${srv.id}/s3/${enc(ep.id)}`); } catch (e) { /* stays listed */ } } d.close(); };

  const step1 = () => {
    box.innerHTML = `<form novalidate class="wiz-form" data-f1><div class="form-error" hidden></div>
      ${field({ name: "provider", type: "radio", label: "Anbieter", value: prov.id, options: P.map((p) => [p.id, p.name, ""]) })}
      <div class="callout wiz-help" data-help></div>
      <div class="form-grid cols-2" data-pf></div>
      <div class="wiz-actions"><button class="btn gray" type="button" data-x>Abbrechen</button><button class="btn" type="submit">Weiter</button></div></form>`;
    const f = qs("[data-f1]", box);
    const fields = () => {
      qs("[data-help]", box).innerHTML = `<div class="ct"><div class="cb">${esc(prov.help)}</div></div>`;
      const fs = [];
      if (prov.custom) {
        fs.push({ name: "endpoint", label: "Adresse des S3-Servers", placeholder: "s3.example.org oder 192.168.1.20", mono: true, wide: true },
          { name: "port", label: "Port", type: "number", placeholder: "443" }, { name: "region", label: "Region (optional)", placeholder: "us-east-1", mono: true },
          { name: "path_style", type: "checkbox", label: "Bucket im Pfad (path style)", value: true, wide: true, hint: "Für MinIO, Ceph und die meisten eigenen Server richtig." },
          { name: "fingerprint", label: "Fingerabdruck (bei selbst signiertem Zertifikat)", mono: true, wide: true });
      } else if (prov.account) {
        fs.push({ name: "account", label: "Konto-ID", mono: true, wide: true, placeholder: "32 Zeichen" });
      } else {
        fs.push({ name: "region", label: "Region", type: "select", value: prov.region, options: prov.regions.map((r) => [r, r]), wide: true });
      }
      fs.push({ name: "access_key", label: "Access Key", mono: true, autocomplete: "off" }, { name: "secret_key", label: "Secret Key", type: "password", mono: true, autocomplete: "new-password" });
      qs("[data-pf]", box).innerHTML = fs.map(field).join("");
    };
    fields();
    qsa('[name="provider"]', f).forEach((x) => x.onchange = () => { prov = P.find((p) => p.id === x.value); fields(); });
    qs("[data-x]", f).onclick = cancel;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs('button[type="submit"]', f);
      const v = formValues(f);
      try {
        btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Prüfe Zugang …`; showErrors(f, null);
        ep = await POST(`/api/pbs/${srv.id}/s3`, { ...v, port: Number(v.port) || 0 });
        step2();
      } catch (err) { showErrors(f, err); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = "Weiter"; } }
    };
  };

  const step2 = () => {
    const fixed = stores.filter((x) => !x.removable && !s3Of(x));
    const free = s3.root_free;
    const freeHint = free >= 0 ? ` Auf der Systemplatte des Backup-Servers sind ${fmtBytes(free)} frei${free < 64 * 2 ** 30 ? " – das ist knapp; besser ein Verzeichnis auf einer eigenen Platte nehmen" : ""}.` : "";
    box.innerHTML = `<form novalidate class="wiz-form" data-f2><div class="form-error" hidden></div>
      <div class="callout green wiz-help"><div class="ct"><div class="ch">Zugang ${esc(ep.id)} funktioniert</div><div class="cb">${ep.buckets.length ? `${ep.buckets.length} ${ep.buckets.length === 1 ? "Bucket" : "Buckets"} gefunden.` : esc(ep.list_error || "Keine Buckets gefunden – den Namen eintippen oder zuerst beim Anbieter einen anlegen.")}</div></div></div>
      <div class="form-grid cols-2">
        ${ep.buckets.length ? field({ name: "bucket", label: "Bucket", type: "select", options: ep.buckets.map((b) => [b, b]) }) : field({ name: "bucket", label: "Bucket", mono: true, placeholder: "pbs-backup" })}
        ${field({ name: "name", label: "Name des Datastores", value: "cloud", mono: true, hint: "Steht im Bucket als Ordner – ein Bucket kann mehrere Datastores tragen." })}
        ${field({ name: "path", label: "Lokaler Cache", value: "/mnt/datastore/cloud-cache", mono: true, wide: true, hint: "Verzeichnis auf dem Backup-Server; empfohlen sind 64–128 GiB." + freeHint })}
        ${field({ name: "reuse", type: "checkbox", label: "Vorhandenen Cloud-Datastore übernehmen", wide: true, hint: "Nach einer Neuinstallation: gleicher Bucket und gleicher Name wie vorher, die Sicherungen darin bleiben." })}
      </div>
      <div class="section-title">Aufbewahrung in der Cloud</div>
      <div class="form-grid cols-3">
        ${field({ name: "keep_daily", label: "Täglich", type: "number", min: 0, value: 7 })}
        ${field({ name: "keep_weekly", label: "Wöchentlich", type: "number", min: 0, value: 4 })}
        ${field({ name: "keep_monthly", label: "Monatlich", type: "number", min: 0, value: 6 })}
      </div>
      ${fixed.length ? `<div class="section-title">Jede Nacht hineinkopieren</div>
      ${field({ name: "copy", type: "checkbox", label: "Kopierjob anlegen", value: true })}
      <div class="form-grid cols-3">
        ${field({ name: "source", label: "Aus Datastore", type: "select", options: fixed.map((x) => [x.name, x.name]) })}
        ${field({ name: "time", label: "Uhrzeit", value: "03:30", mono: true })}
        ${field({ name: "transfer_last", label: "Nur die neuesten (je Server)", type: "number", min: 0, value: 3 })}
      </div>
      <p class="hint" style="margin:0">„Nur die neuesten“: beim ersten Lauf nicht die ganze Geschichte hochladen; danach kommt jede neue Sicherung dazu. 0 = alle.</p>` : ""}
      <div class="wiz-actions"><button class="btn gray" type="button" data-back>${icon("back")} Zurück</button><span class="spacer"></span><button class="btn gray" type="button" data-x>Abbrechen</button><button class="btn" type="submit">Anlegen</button></div></form>`;
    const f = qs("[data-f2]", box);
    const nm = qs('[name="name"]', f), pa = qs('[name="path"]', f);
    let pathEdited = false;
    pa.oninput = () => { pathEdited = true; };
    nm.oninput = () => { if (!pathEdited) pa.value = `/mnt/datastore/${nm.value}-cache`; };
    qs("[data-x]", f).onclick = cancel;
    qs("[data-back]", f).onclick = async () => { const old = ep; ep = null; try { await DEL(`/api/pbs/${srv.id}/s3/${enc(old.id)}`); } catch (e) { /* ignore */ } step1(); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = qs('button[type="submit"]', f);
      const v = formValues(f);
      try {
        btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Lege an …`; showErrors(f, null);
        await POST(`/api/pbs/${srv.id}/datastores`, { name: v.name, kind: "s3", s3: ep.id, bucket: v.bucket, path: v.path, reuse: v.reuse,
          keep_daily: v.keep_daily, keep_weekly: v.keep_weekly, keep_monthly: v.keep_monthly, prune_schedule: "daily", gc_schedule: "daily" });
        let copied = false;
        if (v.copy && v.source) {
          try {
            await POST(`/api/pbs/${srv.id}/sync`, { store: v.name, source_server: srv.id, source_store: v.source, schedule: v.time, transfer_last: v.transfer_last, comment: "In die Cloud" });
            copied = true;
          } catch (err) { toastErr(err); }
        }
        ep = null;
        d.close();
        toast(copied ? `Datastore ${v.name} in der Cloud angelegt – jede Nacht um ${v.time} kommen die Sicherungen hinein.` : `Datastore ${v.name} in der Cloud angelegt.`);
        done();
      } catch (err) { showErrors(f, err); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = "Anlegen"; } }
    };
  };
  step1();
}

// keyOptions: the stored keys, a new one, or none (for a Proxmox VE storage).
const keyOptions = (keys) => [...keys.map((k) => [k.id, `${k.name} (${k.short.slice(0, 11)})`]), ["new", "Neuer Schlüssel"], ["", "Nicht verschlüsseln"]];
const KEY_HINT = "Proxmox VE verschlüsselt die Sicherungen, bevor sie den Knoten verlassen. Die Appliance verwahrt den Schlüssel.";

// pveTargets: one choice per Proxmox VE – the whole cluster, one of its nodes (a single host),
// or not at all. fillPVETargets adds the nodes, pickedPVE reads the choices back.
const pveTargets = (clusters) => clusters.map((c) => ({ name: "pve_" + c.id, label: c.name, type: "select", value: "all", wide: true, options: [["all", "Eintragen"], ["", "Nicht eintragen"]] }));
async function fillPVETargets(d, clusters) {
  await Promise.all(clusters.map(async (c) => {
    const sel = qs(`[name="pve_${CSS.escape(c.id)}"]`, d);
    let nodes = [];
    try { nodes = ((await GET(`/api/pve/${c.id}/storages`)).nodes || []).map((n) => n.node).sort(); } catch (e) { return; }
    if (!sel || nodes.length < 2) return;
    const cur = sel.value;
    sel.innerHTML = [["all", `Ganzer Cluster (${nodes.length} Knoten)`], ...nodes.map((n) => ["node:" + n, `Nur Knoten ${n}`]), ["", "Nicht eintragen"]]
      .map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`).join("");
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }));
}
const pickedPVE = (v) => state.clusters.filter((c) => v["pve_" + c.id]).map((c) => {
  const x = v["pve_" + c.id];
  return x.startsWith("node:") ? { cluster: c.id, nodes: [x.slice(5)] } : { cluster: c.id };
});
const withoutPVE = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith("pve_")));
const nodesText = (nodes) => nodes && nodes.length ? ` (nur ${nodes.join(", ")})` : "";
const storedText = (list) => list.map((x) => (state.clusters.length > 1 ? `${x.name} in ${x.cluster_name}` : x.name) + nodesText(x.nodes)).join(", ");

// clusterNS is the namespace of a Proxmox VE on a datastore several of them use (the same as
// clusterNamespace in internal/api/pve.go).
const clusterNS = (id) => ("pve-" + id.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^[-.]+|[-.]+$/g, "")).slice(0, 31).replace(/[-.]+$/, "");
const SHARED_NS_HINT = "Nutzen mehrere Proxmox VE einen Datastore, bekommt jeder einen eigenen Namespace (pve-…): So kann keiner die Sicherungen der anderen lesen.";

// connectStoreDialog enters a datastore in one or more Proxmox VE as backup storage: name, token
// and rights come from the appliance, only the Proxmox VE and the encryption are asked.
async function connectStoreDialog(srv, store, links, done) {
  let keys = [];
  try { keys = (await GET("/api/enckeys?usage=0")).keys; } catch (e) { /* none stored */ }
  const free = state.clusters.filter((c) => !links.some((l) => l.cluster === c.id));
  if (!free.length) return;
  formDialog({
    title: `${store} mit Proxmox VE verbinden`, ic: "link", button: "Verbinden",
    text: `Danach kann Proxmox VE auf <b>${esc(srv.name)} / ${esc(store)}</b> sichern: Der Datastore steht bei den Sicherungsjobs als Ziel zur Auswahl. Die Appliance legt dafür auf dem Backup-Server einen eigenen Zugang an, der nur diesen Datastore benutzen darf.`,
    fields: [
      { type: "html", wide: true, html: `<span class="fl">Eintragen in</span><div class="hint">Je Proxmox VE: ganzer Cluster, nur ein Knoten (ein einzelner Host) oder gar nicht.</div>` },
      ...pveTargets(free),
      { name: "key", label: "Verschlüsselung", type: "select", value: keys[0]?.id || "new", options: keyOptions(keys), wide: true, hint: KEY_HINT + (free.length > 1 ? " Ein Schlüssel für alle gewählten Proxmox VE." : "") },
      { name: "own", label: "Name und Namespace selbst festlegen", type: "checkbox", wide: true, hint: `Sonst heißt der Speicher in Proxmox VE „pk95-${store}“. ${SHARED_NS_HINT}` },
      { name: "name", label: "Name in Proxmox VE", placeholder: `pk95-${store}`, mono: true },
      { name: "namespace", label: "Namespace (optional)", placeholder: "leer = Wurzel", mono: true, hint: "Ein eigener Namespace je Proxmox VE hält die Sicherungen getrennt; in der Wurzel liest ein Speicher alles, was dort liegt." },
    ],
    onMount: (d) => {
      const own = qs('[name="own"]', d);
      const show = () => ["name", "namespace"].forEach((k) => { qs(`[data-field="${k}"]`, d).hidden = !own.checked; });
      own.onchange = show; show();
      fillPVETargets(d, free);
    },
    submit: async (v) => {
      const targets = pickedPVE(v);
      if (!targets.length) throw new Error("Mindestens ein Proxmox VE wählen.");
      // shared with another Proxmox VE: each one in a namespace of its own
      const shared = links.length > 0 || targets.length > 1;
      // one after the other: a new key is made with the first and used for the others
      let key = v.key, newKey = "";
      const okList = [], problems = [];
      for (const t of targets) {
        const cl = state.clusters.find((c) => c.id === t.cluster) || { name: t.cluster };
        try {
          const ns = v.own ? v.namespace : shared ? clusterNS(t.cluster) : "";
          const r = await POST(`/api/pve/${t.cluster}/storages`, { pbs: srv.id, store, key, nodes: t.nodes || [], name: v.own ? v.name : "", namespace: ns });
          okList.push({ name: r.name, cluster_name: cl.name, nodes: t.nodes });
          if (r.new_key) key = newKey = r.new_key;
        } catch (e) { problems.push(`${cl.name}: ${e.message}`); }
      }
      if (!okList.length) throw new Error(problems.join("; "));
      toast(`Verbunden: ${storedText(okList)}.`);
      if (problems.length) toastErr(new Error(`Nicht eingetragen – ${problems.join("; ")}`));
      done();
      if (newKey) setTimeout(() => keyDialog(newKey, done, true), 0);
    },
  });
}

function datastoreCreate(srv, done) {
  formDialog({
    title: "Datastore anlegen", ic: "database",
    text: `Auf <b>${esc(srv.name)}</b>.`,
    fields: [
      { name: "kind", type: "radio", label: "Wo sollen die Sicherungen liegen?", value: "disk", options: [
        ["disk", "Freie Platte", "Eine leere (virtuelle) Platte wird formatiert."],
        ["share", "NFS/SMB-Freigabe", "Auf einer unter „NFS & SMB“ eingerichteten Freigabe."],
        ["path", "Verzeichnis", "Ein Pfad auf einem vorhandenen Dateisystem."]] },
      { name: "name", label: "Name", required: true, placeholder: "backup", mono: true, hint: "Buchstaben, Ziffern, - und _" },
      { name: "disk", label: "Platte", type: "select", options: [["", "Lade …"]] },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "share_id", label: "Freigabe", type: "select", options: [["", "Lade …"]] },
      { name: "path", label: "Pfad", placeholder: "/srv/backup", mono: true },
      { name: "gc_schedule", label: "Speicher freigeben um", value: "daily", mono: true, hint: "Garbage Collection, z. B. daily oder sun 06:00" },
      { name: "verify_schedule", label: "Prüfen um", value: "sat 04:00", mono: true, hint: "Leer = nicht automatisch prüfen" },
      ...retentionFields({ "keep-last": 3, "keep-daily": 14, "keep-weekly": 8, "keep-monthly": 12 }),
      ...(state.clusters.length && can("admin") ? [
        { type: "html", wide: true, html: `<div class="section-title">Gleich in Proxmox VE eintragen</div><div class="hint">Danach steht der Datastore dort bei den Sicherungsjobs als Ziel zur Auswahl.${state.clusters.length > 1 ? " " + SHARED_NS_HINT : ""}</div>` },
        ...pveTargets(state.clusters),
        { name: "key", label: "Verschlüsselung", type: "select", options: [["new", "Neuer Schlüssel"], ["", "Nicht verschlüsseln"]], hint: KEY_HINT + (state.clusters.length > 1 ? " Ein Schlüssel für alle gewählten Proxmox VE." : ""), wide: true },
      ] : []),
    ],
    button: "Anlegen",
    onMount: async (d) => {
      const show = () => {
        const k = formValues(qs("form", d)).kind;
        qs('[data-field="disk"]', d).hidden = k !== "disk";
        qs('[data-field="fs"]', d).hidden = k !== "disk";
        qs('[data-field="share_id"]', d).hidden = k !== "share";
        qs('[data-field="path"]', d).hidden = k !== "path";
      };
      qsa('[name="kind"]', d).forEach((r) => r.onchange = show);
      show();
      const cons = qsa('select[name^="pve_"]', d);
      if (cons.length) {
        const showCon = () => { qs('[data-field="key"]', d).hidden = !cons.some((c) => c.value); };
        cons.forEach((c) => c.addEventListener("change", showCon)); showCon();
        fillPVETargets(d, state.clusters);
        GET("/api/enckeys?usage=0").then((r) => {
          const sel = qs('[name="key"]', d);
          sel.innerHTML = keyOptions(r.keys).map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
        }).catch(() => {});
      }
      try {
        const [disks, sh] = await Promise.all([GET(`/api/pbs/${srv.id}/disks`), GET("/api/shares")]);
        const free = disks.disks.filter((x) => x.used === "unused");
        qs('[name="disk"]', d).innerHTML = free.length ? free.map((x) => `<option value="${esc(x.name)}">${esc(x.name)} – ${fmtBytes(x.size)} ${esc(x.vendor || "")} ${esc(x.model || "")} (${esc(x["disk-type"])})</option>`).join("") : `<option value="">Keine freie Platte – der VM in Proxmox eine Platte hinzufügen</option>`;
        const mine = sh.shares.filter((x) => x.server_id === srv.id && !x.store);
        qs('[name="share_id"]', d).innerHTML = mine.length ? mine.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.source)})${x.mounted ? "" : " – nicht eingehängt"}</option>`).join("") : `<option value="">Keine freie Freigabe – unter „NFS & SMB“ anlegen</option>`;
      } catch (e) { toastErr(e); }
    },
    submit: async (v) => {
      if (v.kind === "disk" && v.disk && !(await confirmDialog({ title: `Platte ${v.disk} formatieren?`, text: "Alle Daten auf der Platte gehen verloren.", button: "Formatieren" }))) return false;
      const r = await POST(`/api/pbs/${srv.id}/datastores`, { ...withoutPVE(v), connect: pickedPVE(v) });
      toast(r.storages ? `Datastore ${v.name} angelegt und eingetragen: ${storedText(r.storages)}.` : `Datastore ${v.name} angelegt.`);
      if (r.connect_errors) toastErr(new Error(`Nicht eingetragen – ${r.connect_errors.join("; ")}`));
      done();
      if (r.new_key) setTimeout(() => keyDialog(r.new_key, done, true), 0);
    },
  });
}

// growDialog enlarges a datastore on the virtual disk of a Backup Server VM.
async function growDialog(srv, store, done, btn) {
  const p = await run(btn, () => GET(`/api/pbs/${srv.id}/datastores/${enc(store)}/grow`));
  if (!p) return;
  if (p.problem) {
    const dlg = openDialog(`${dlgHead({ ic: "expand", title: `${esc(store)} vergrößern`, text: esc(p.problem) })}
      <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-close>Schließen</button></div>`);
    return;
  }
  const GiB = 2 ** 30;
  const cur = Math.round(p.size / GiB), max = cur + Math.floor(p.free / GiB);
  const step = (f) => Math.min(max, Math.ceil(cur * f / 64) * 64);
  // Quick choices: +25 %, +50 %, double – capped by the free space, each size once.
  const quick = [];
  for (const [l, f] of [["+25 %", 1.25], ["+50 %", 1.5], ["doppelt", 2]]) {
    const n = step(f);
    if (n > cur && !quick.some((q) => q[1] === n)) quick.push([n === max && Math.ceil(cur * f / 64) * 64 > max ? "alles Freie" : l, n]);
  }
  const kv = [["Virtuelle Platte", `${esc(p.drive)} der VM ${p.vmid} „${esc(p.vm_name)}“ · ${esc(p.cluster_name)} / ${esc(p.node)}`],
    ["Größe jetzt", `${cur} GiB${p.fs_size ? ` · Datastore ${fmtBytes(p.fs_size)} (${esc(p.fs)} auf ${esc(p.device)})` : ""}`],
    ["Frei auf " + esc(p.storage), fmtBytes(p.free)]];
  formDialog({ title: `${store} vergrößern`, ic: "expand", button: p.pending ? "Nachziehen" : "Vergrößern",
    text: `Die Appliance vergrößert die virtuelle Platte in Proxmox VE und danach Partition und Dateisystem auf ${esc(srv.name)} – im laufenden Betrieb, Sicherungen laufen weiter. Verkleinern geht nicht.`,
    fields: [
      { type: "html", wide: true, html: `<table class="kv">${kv.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>` +
        (p.pending ? `<div class="mt">${callout("yellow", "Die Platte ist schon größer als der Datastore", `Die Platte hat ${cur} GiB, der Datastore erst ${fmtBytes(p.fs_size)} – mit ${cur} GiB holt die Appliance Partition und Dateisystem nach.`)}</div>` : "") },
      { name: "size_gib", label: "Neue Größe der Platte (GiB)", type: "number", min: p.pending ? cur : cur + 1, max, value: p.pending ? cur : step(1.25), required: true,
        hint: `Bisher ${cur} GiB, höchstens ${max} GiB.` },
      { type: "html", name: "quick", wide: true, html: `<span class="fl">Schnellwahl</span><div class="flex" style="flex-wrap:wrap">${quick.map(([l, n]) => `<button class="btn gray sm" type="button" data-q="${n}">${l} · ${n} GiB</button>`).join("")}</div>` },
    ],
    onMount: (d) => qsa("[data-q]", d).forEach((b) => b.onclick = () => { qs('[name="size_gib"]', d).value = b.dataset.q; }),
    submit: async (v) => {
      const r = await POST(`/api/pbs/${srv.id}/datastores/${enc(store)}/grow`, { size_gib: Number(v.size_gib) });
      toast(`${store} hat jetzt ${fmtBytes(r.fs_size)}.`);
      done();
    } });
}

// damageCallouts lists the backups the last verification could not read back.
function damageCallouts(list) {
  return list.filter((d) => d.last_check?.state === "damaged").map((d) => {
    const x = d.last_check;
    const rows = x.damaged.map((b) => `<li><b>${b.type.toUpperCase()} ${esc(b.id)}${b.name ? " " + esc(b.name) : ""}</b> – ${b.time ? "Stand vom " + fmtTime(b.time, true) : "alle Stände"}${b.error ? `<div class="t-sub mono">${esc(b.error)}</div>` : ""}</li>`).join("");
    return `<div style="margin-bottom:16px">${callout("red", `Prüfung von ${d.name}: ${x.damaged.length} ${x.damaged.length === 1 ? "Sicherung ist" : "Sicherungen sind"} beschädigt`,
      `Aus diesen Ständen lässt sich nicht verlässlich wiederherstellen. Bei der nächsten Sicherung schickt Proxmox VE die fehlenden Daten neu – am besten die betroffenen Server jetzt sichern. Treten immer wieder neue Schäden auf, die Festplatten des Backup-Servers prüfen.<ul class="fc-advice">${rows}</ul>`,
      `<a class="btn gray sm" href="/sicherungen" data-go>${icon("download")} Server sichern</a>`)}</div>`;
  }).join("");
}

// checkLine says how the last verification of a datastore went.
function checkLine(d) {
  const x = d.last_check;
  if (x && x.state === "damaged") {
    const list = x.damaged.map((b) => `${b.type.toUpperCase()} ${b.id}${b.name ? " " + b.name : ""}${b.time ? " vom " + fmtTime(b.time, true) : " (alle Stände)"}`).join("\n");
    return `<div class="t-sub bad" title="${esc(list)}">${icon("warn", "sm")} ${x.damaged.length} beschädigt (${fmtAgo(x.end)})</div>`;
  }
  if (x) return `<div class="t-sub" title="${esc(x.vanished.join("\n"))}">zuletzt ohne Befund · ${x.vanished.length} ${x.vanished.length === 1 ? "Stand" : "Stände"} währenddessen aufgeräumt</div>`;
  const j = d.verify;
  if (j && j["last-run-endtime"]) return `<div class="t-sub">zuletzt ${j["last-run-state"] === "OK" ? "OK" : `<span class="bad">${esc(j["last-run-state"] || "")}</span>`} · ${fmtAgo(j["last-run-endtime"])}</div>`;
  return "";
}

function datastoreSettings(srv, d, done) {
  formDialog({
    title: `${d.name}: Aufbewahrung & Zeitpläne`, ic: "cog",
    fields: [
      { name: "comment", label: "Beschreibung", value: d.comment, wide: true },
      { name: "gc_schedule", label: "Speicher freigeben um", value: d.gc_schedule, mono: true, hint: "Leer = nie automatisch" },
      { name: "verify_schedule", label: "Prüfen um", value: d.verify?.schedule || "", mono: true, hint: "Leer = nie automatisch" },
      ...retentionFields(d.prune || { schedule: "daily" }),
    ],
    extra: `<div class="prune-prev" data-pp><div class="flex" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
      <div><div class="section-title">Vorschau</div><div class="hint">Was das Aufräumen mit diesen Werten behalten würde – der Backup-Server rechnet es durch, gelöscht wird nichts.</div></div>
      <button class="btn gray sm" type="button" data-pp-run>${icon("eye")} Vorschau berechnen</button></div><div data-pp-out></div></div>`,
    onMount: (dlg) => prunePreview(dlg, srv, d.name),
    submit: async (v) => { await PUT(`/api/pbs/${srv.id}/datastores/${enc(d.name)}`, v); toast("Gespeichert."); done(); },
  });
}

// prunePreview fills the preview of a datastore dialog: per guest which backups the cleanup
// with the entered retention would keep (green), delete (red) or leave protected (blue).
// Once shown, it follows changes of the numbers.
function prunePreview(dlg, srv, store) {
  const out = qs("[data-pp-out]", dlg), btn = qs("[data-pp-run]", dlg), form = qs("form", dlg);
  let shown = false, seq = 0, timer = null;
  const run = async () => {
    const v = formValues(form);
    const body = Object.fromEntries(["keep_last", "keep_daily", "keep_weekly", "keep_monthly", "keep_yearly"].map((k) => [k, +v[k] || 0]));
    const my = ++seq;
    btn.disabled = true;
    out.innerHTML = `<div class="flex small muted" style="margin-top:10px"><span class="spinner"></span> Der Backup-Server rechnet …</div>`;
    let r;
    try { r = await POST(`/api/pbs/${srv.id}/datastores/${enc(store)}/prune-preview`, body); }
    catch (e) { if (my === seq) { out.innerHTML = `<div class="form-error" style="margin-top:10px">${esc(e.message)}</div>`; btn.disabled = false; } return; }
    if (my !== seq) return;
    btn.disabled = false;
    shown = true;
    const none = !Object.values(body).some((x) => x > 0);
    const head = r.remove
      ? `<div class="pp-sum"><b>${r.keep + r.protected}</b> bleiben · <b class="bad">${r.remove}</b> ${r.remove === 1 ? "würde" : "würden"} gelöscht${r.protected ? ` · ${r.protected} geschützt` : ""}</div>
        <div class="hint">In den gelöschten Ständen stecken ${fmtBytes(r.remove_bytes)}. Frei wird davon nur, was keine andere Sicherung mehr nutzt – beim nächsten „Speicher freigeben“.</div>`
      : callout("green", none ? "Ohne Regel wird nichts gelöscht" : "Mit diesen Werten wird nichts gelöscht", none ? "Alle Stände bleiben, der Datastore wächst weiter." : `Alle ${r.keep + r.protected} Stände bleiben.`);
    const list = r.groups.slice(0, 40);
    out.innerHTML = `<div style="margin-top:10px">${head}</div>
      ${r.errors.length ? callout("yellow", "Nicht alles ließ sich durchrechnen", esc(r.errors.join(" · "))) : ""}
      ${r.remove ? `<div class="pp-list">${list.map((g) => `<div class="pp-row"><div class="pp-name"><b>${g.type === "ct" ? "CT" : g.type.toUpperCase()} ${esc(g.bid)}</b> ${esc(g.name || "")}
          <div class="t-sub">${g.ns ? `Namespace ${esc(g.ns)} · ` : ""}${g.keep + g.protected} bleiben${g.remove ? ` · <span class="bad">${g.remove} weg</span>` : ""}</div></div>
        <div class="run-strip pp-strip" aria-label="${g.keep + g.protected} bleiben, ${g.remove} weg">${g.items.map((it) => `<span class="run-sq ${it.protected ? "prot" : it.keep ? "ok" : "error"}" title="${fmtTime(it.time, true)} – ${it.protected ? "geschützt" : it.keep ? "bleibt" : "wird gelöscht"}"></span>`).join("")}</div></div>`).join("")}
        ${r.groups.length > list.length ? `<div class="small muted">… und ${r.groups.length - list.length} weitere</div>` : ""}</div>
        <div class="small muted pp-legend"><span class="run-sq ok"></span> bleibt <span class="run-sq error"></span> wird gelöscht <span class="run-sq prot"></span> geschützt · neueste links</div>` : ""}`;
  };
  btn.onclick = run;
  // after the first preview: follow the numbers
  form.addEventListener("input", (e) => {
    if (!shown || !/^keep_/.test(e.target.name || "")) return;
    clearTimeout(timer);
    timer = setTimeout(run, 600);
  });
}

async function datastoreDelete(srv, name, done, links = []) {
  const pveText = links.length
    ? ` Proxmox VE verliert den Zugang: ${links.length > 1 ? "die Speicher" : "der Speicher"} ${links.map((x) => x.storage + (state.clusters.length > 1 ? ` (${x.cluster_name})` : "")).join(", ")} ${links.length > 1 ? "werden" : "wird"} dort ausgetragen.`
    : " Zugänge von Proxmox VE auf diesen Datastore nimmt die Appliance zurück.";
  const d = openDialog(`<form method="dialog">${dlgHead({ ic: "trash", tone: "red", title: `Datastore ${esc(name)} entfernen?`, text: esc("Standard: Der Backup-Server vergisst den Datastore, die Dateien bleiben liegen und lassen sich später wieder einbinden." + pveText) })}
    <div class="dlg-body"><label class="check"><input type="checkbox" name="destroy"><span class="ct"><span><b>Auch alle Sicherungen darin löschen</b></span><small>Kann nicht rückgängig gemacht werden.</small></span></label>
    <div class="field" data-field="confirm" hidden><label class="fl" for="ds-confirm">Zur Bestätigung den Namen eintippen</label><input type="text" id="ds-confirm" name="confirm" class="mono" autocomplete="off"></div>
    <div class="field" data-field="pw" hidden><label class="fl" for="ds-pw">Und dein Passwort</label><input type="password" id="ds-pw" name="pw" autocomplete="current-password"><span class="err" data-err hidden></span></div></div>
    <div class="dlg-foot"><button class="btn gray" type="button" data-cancel>Abbrechen</button><button class="btn red" type="submit" data-ok>Entfernen</button></div></form>`);
  const cb = qs('[name="destroy"]', d);
  cb.onchange = () => { qs('[data-field="confirm"]', d).hidden = !cb.checked; qs('[data-field="pw"]', d).hidden = !cb.checked; };
  qs("[data-cancel]", d).onclick = () => d.close();
  qs("form", d).onsubmit = async (e) => {
    e.preventDefault();
    let hdr;
    if (cb.checked) {
      if (qs('[name="confirm"]', d).value !== name) { toast("Name stimmt nicht.", "error"); return; }
      // the backups go too: only with the password (a wrong one keeps the dialog open)
      const ok = qs("[data-ok]", d), err = qs("[data-err]", d);
      ok.disabled = true;
      try { hdr = confirmHeader((await POST("/api/account/confirm", { password: qs('[name="pw"]', d).value })).token); }
      catch (e2) { ok.disabled = false; err.hidden = false; err.textContent = e2.message; qs('[name="pw"]', d).select(); return; }
    }
    d.close();
    await run(null, async () => {
      const r = await DEL(`/api/pbs/${srv.id}/datastores/${enc(name)}${cb.checked ? "?destroy=1" : ""}`, hdr);
      if (r && r.problems && r.problems.length) toastErr(new Error(`Datastore entfernt, aber nicht alles erledigt: ${r.problems.join("; ")}`));
      done();
    }, "Datastore entfernt.");
  };
}

async function snapshotsDialog(srv, store) {
  const d = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("archive")}</span><div class="grow"><div class="dlg-title">Sicherungen in ${esc(store)}</div><p class="dlg-text">${esc(srv.name)}</p></div>
    <input type="search" placeholder="Filtern: ID, Typ …" data-filter style="max-width:220px"></div>
    <div class="dlg-body" data-body><div class="flex"><span class="spinner"></span> Lade …</div></div>
    <div class="dlg-foot"><span class="muted small" data-count></span><span class="spacer"></span><span data-delgroup></span><button class="btn gray" type="button" data-close>Schließen</button></div>`, "xwide");
  let snaps = [];
  const body = qs("[data-body]", d);
  const draw = () => {
    const f = qs("[data-filter]", d).value.trim().toLowerCase();
    const list = snaps.filter((s) => !f || `${s["backup-type"]}/${s["backup-id"]} ${s.ns || ""} ${s.comment || ""}`.toLowerCase().includes(f));
    qs("[data-count]", d).textContent = `${list.length} von ${snaps.length} Sicherungen`;
    // filtered down to one guest: offer to delete all of its backups
    const groups = [...new Set(list.map((s) => s["backup-type"] + "/" + s["backup-id"]))];
    const one = f && groups.length === 1 && can("admin") && groups[0].match(/^(vm|ct)\/(\d+)$/);
    qs("[data-delgroup]", d).innerHTML = one ? `<button class="btn red" type="button">${icon("trash")} Alle Sicherungen von ${one[1].toUpperCase()} ${esc(one[2])} …</button>` : "";
    if (one) qs("[data-delgroup] button", d).onclick = () => deleteGuestDialog(one[1], one[2], (list[0] || {}).comment || "", async () => {
      snaps = (await GET(`/api/pbs/${srv.id}/datastores/${enc(store)}/snapshots`)).snapshots; draw();
    });
    body.innerHTML = list.length ? `<div class="table-wrap" style="max-height:60dvh;overflow:auto"><table class="resp"><thead><tr><th>Gast</th><th>Zeitpunkt</th><th class="num">Größe</th><th>Geprüft</th><th></th></tr></thead><tbody>
      ${list.slice(0, 500).map((s) => `<tr><td data-l="Gast"><span class="tag mono">${esc(s["backup-type"])}</span> <b>${esc(s["backup-id"])}</b>${s.comment ? `<div class="t-sub">${esc(s.comment)}</div>` : ""}${s.ns ? `<div class="t-sub">Namespace ${esc(s.ns)}</div>` : ""}</td>
        <td data-l="Zeitpunkt" class="nowrap">${fmtTime(s["backup-time"], true)}</td><td class="num" data-l="Größe">${fmtBytes(s.size)}</td>
        <td data-l="Geprüft">${s.verification ? (s.verification.state === "ok" ? pill("OK", "green") : pill("Fehler", "rose")) : '<span class="muted small">nein</span>'} ${s.protected ? `<span class="pill blue" title="${s.auto_protected ? "Von der Appliance geschützt (Monats- oder Jahresstand)" : "Geschützt: wird weder aufgeräumt noch gelöscht"}">${icon("shield")}${s.auto_protected ? "auto-geschützt" : "geschützt"}</span>` : ""} ${keyPill(s.fingerprint)}</td>
        <td class="act"><button class="ib" type="button" title="${s.protected ? "Schutz aufheben" : "Schützen"}" aria-label="${s.protected ? "Schutz aufheben" : "Schützen"}" aria-pressed="${s.protected ? "true" : "false"}" data-prot="${esc(s["backup-type"])}|${esc(s["backup-id"])}|${s["backup-time"]}|${esc(s.ns || "")}">${icon("shield")}</button><button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${esc(s["backup-type"])}|${esc(s["backup-id"])}|${s["backup-time"]}|${esc(s.ns || "")}" ${s.protected ? "disabled" : ""}>${icon("trash")}</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">${icon("archive")}<b>Keine Sicherungen</b></div>`;
    qsa("[data-prot]", body).forEach((b) => b.onclick = async () => {
      const [t, id, time, ns] = b.dataset.prot.split("|");
      const sn = snaps.find((s) => s["backup-type"] === t && s["backup-id"] === id && s["backup-time"] === +time && (s.ns || "") === ns);
      const on = !sn.protected;
      if (!on && !(await confirmDialog({ title: `Schutz von ${t}/${id} vom ${fmtTime(+time, true)} aufheben?`, tone: "", ic: "shield", button: "Aufheben",
        text: (sn.auto_protected ? "Die Appliance hat diesen Stand als Monats- oder Jahresstand geschützt und schützt ihn danach nicht wieder. " : "") + "Ohne Schutz räumt die Aufbewahrung ihn irgendwann weg, und er lässt sich löschen." }))) return;
      await run(b, async () => {
        await PUT(`/api/pbs/${srv.id}/datastores/${enc(store)}/protected`, { ns, type: t, bid: id, time: +time, protected: on });
        sn.protected = on; sn.auto_protected = false; draw();
      }, on ? "Geschützt." : "Schutz aufgehoben.");
    });
    qsa("[data-del]", body).forEach((b) => b.onclick = async () => {
      const [t, id, time, ns] = b.dataset.del.split("|");
      const token = await askPassword({ title: `Sicherung ${t}/${id} vom ${fmtTime(+time, true)} löschen?`, text: "Das lässt sich nicht rückgängig machen. Der Platz wird beim nächsten „Speicher freigeben“ frei.", button: "Löschen" });
      if (!token) return;
      await run(b, async () => { await DEL(`/api/pbs/${srv.id}/datastores/${enc(store)}/snapshots?type=${enc(t)}&bid=${enc(id)}&time=${time}${ns ? "&ns=" + enc(ns) : ""}`, confirmHeader(token)); snaps = snaps.filter((s) => !((s.ns || "") === ns && s["backup-type"] === t && s["backup-id"] === id && s["backup-time"] === +time)); draw(); }, "Gelöscht.");
    });
  };
  qs("[data-filter]", d).oninput = draw;
  try { snaps = (await GET(`/api/pbs/${srv.id}/datastores/${enc(store)}/snapshots`)).snapshots; draw(); }
  catch (e) { body.innerHTML = `<div class="form-error">${esc(e.message)}</div>`; }
}

// ---------- Kopierjobs ----------
PAGES["/kopierjobs"] = async (el, token) => {
  await loadConn();
  if (!state.servers.length) return noServer(el, "Kopierjobs");
  // Links to one server (?server=…) jump to its block.
  const focus = new URLSearchParams(location.search).get("server");
  let jumped = false;
  const section = ({ srv, r, err }) => {
    if (err) return `<div data-srv="${esc(srv.id)}"><div class="panel"><div class="panel-head"><div class="panel-title">${esc(srv.name)}</div></div>${callout("red", "Nicht erreichbar", esc(err))}</div></div>`;
    const remotes = Object.fromEntries((r.remotes || []).map((x) => [x.name, x]));
    const jobs = r.jobs || [];
    return `<div data-srv="${esc(srv.id)}">` +
      (jobs.length ? `<div class="panel flush"><div class="panel-head"><div><div class="panel-title">${esc(srv.name)}</div><div class="muted small">holt die Kopien zu sich</div></div><div class="actions"><button class="btn sm" type="button" data-add>${icon("plus")} Kopierjob anlegen</button></div></div><div class="table-wrap"><table class="resp"><thead><tr><th>Job</th><th>Von</th><th>Nach</th><th>Zeitplan</th><th>Letzter Lauf</th><th></th></tr></thead><tbody>
      ${jobs.map((j) => { const rot = j.id.startsWith("pk95r-"); const rem = j.remote ? remotes[j.remote] : null; return `<tr>
        <td data-l="Job"><div class="t-main">${esc(j.comment || j.id)}</div><div class="t-sub mono">${esc(j.id)}</div>${rot ? pill("Wechselplatte", "blue") : ""}</td>
        <td data-l="Von">${j.remote ? `<span class="small">${esc(rem ? (rem.comment || "").replace("PK95 ProxBackup: ", "") || rem.host : j.remote)}</span> / ` : ""}<b>${esc(j["remote-store"])}</b></td>
        <td data-l="Nach"><b>${esc(j.store)}</b>${j["transfer-last"] ? `<div class="t-sub">${esc(transferText(j["transfer-last"]))}</div>` : ""}</td>
        <td data-l="Zeitplan" class="small">${esc(j.schedule || (j["run-on-mount"] ? "beim Anstecken" : "von Hand"))}${j["next-run"] ? `<div class="t-sub">nächster: ${fmtTime(j["next-run"])}</div>` : ""}
          ${(r.windows || {})[j.id] ? `<div class="t-sub">spätestens fertig um ${esc(r.windows[j.id])}</div>` : ""}${j["rate-in"] ? `<div class="t-sub">höchstens ${esc(rateLabel(j["rate-in"]))}</div>` : ""}</td>
        <td data-l="Letzter Lauf">${j["last-run-upid"] && !j["last-run-endtime"] ? pill("Läuft", "blue", true, true) : j["last-run-endtime"] ? `${taskPill({ endtime: 1, status: j["last-run-state"] })}<div class="t-sub">${fmtTime(j["last-run-endtime"])}</div>` : '<span class="muted small">nie</span>'}</td>
        <td class="act"><div class="row-actions">${j["last-run-upid"] ? `<button class="ib gray" type="button" title="Protokoll" aria-label="Protokoll" data-log="${esc(j["last-run-upid"])}">${icon("terminal")}</button>` : ""}
          <button class="ib" type="button" title="Jetzt ausführen" aria-label="Jetzt ausführen" data-run="${esc(j.id)}">${icon("play")}</button>
          ${rot ? "" : `<button class="ib" type="button" title="Bearbeiten" aria-label="Bearbeiten" data-edit="${esc(j.id)}">${icon("pencil")}</button><button class="ib red" type="button" title="Löschen" aria-label="Löschen" data-del="${esc(j.id)}">${icon("trash")}</button>`}</div></td></tr>`; }).join("")}
      </tbody></table></div></div>` : `<div class="panel"><div class="panel-head"><div><div class="panel-title">${esc(srv.name)}</div><div class="muted small">holt die Kopien zu sich</div></div></div>${empty("Noch kein Kopierjob", "Zum Beispiel: Diese Appliance holt jede Nacht eine Kopie vom PBS im Büro – oder umgekehrt.", `<button class="btn" type="button" data-add2>${icon("plus")} Kopierjob anlegen</button>`, "sync")}</div>`) +
      `<div class="panel" data-traffic></div></div>`;
  };
  const bind = (box, { srv, r }) => {
    const sid = srv.id;
    const remotes = Object.fromEntries((r.remotes || []).map((x) => [x.name, x]));
    const jobs = r.jobs || [];
    qsa("[data-add], [data-add2]", box).forEach((b) => b.onclick = () => syncForm(srv, null, draw, remotes));
    qsa("[data-edit]", box).forEach((b) => b.onclick = () => syncForm(srv, jobs.find((j) => j.id === b.dataset.edit), draw, remotes, r.windows || {}));
    trafficPanel(qs("[data-traffic]", box), srv);
    qsa("[data-run]", box).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/pbs/${sid}/sync/${enc(b.dataset.run)}/run`); setTimeout(draw, 1500); }, "Kopierjob gestartet."));
    qsa("[data-log]", box).forEach((b) => b.onclick = () => showTask("pbs:" + sid, b.dataset.log, "Kopierjob"));
    qsa("[data-del]", box).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: `Kopierjob ${b.dataset.del} löschen?`, text: "Bereits kopierte Sicherungen bleiben erhalten.", button: "Löschen" }))
        run(b, async () => { await DEL(`/api/pbs/${sid}/sync/${enc(b.dataset.del)}`); await draw(); }, "Gelöscht.");
    });
  };
  const draw = async () => {
    const all = await Promise.all(state.servers.map(async (srv) => {
      try { return { srv, r: await GET(`/api/pbs/${srv.id}/sync`) }; } catch (e) { return { srv, err: e.message }; }
    }));
    if (token !== pageToken) return;
    el.innerHTML = pageHead("Kopierjobs", "Kopien zwischen Datastores, auch von einem anderen Backup-Server (z. B. Außer-Haus-Kopie). Ein Kopierjob läuft immer auf dem Ziel: Er holt die Sicherungen zu sich.") +
      all.map(section).join("");
    all.forEach((x) => { const box = qs(`[data-srv="${CSS.escape(x.srv.id)}"]`, el); if (box && !x.err) bind(box, x); });
    if (!jumped && focus && all.length > 1) {
      jumped = true;
      const t = qs(`[data-srv="${CSS.escape(focus)}"]`, el);
      if (t) t.scrollIntoView({ block: "start" });
    }
  };
  el.innerHTML = pageHead("Kopierjobs", "Lade …");
  await draw();
  every(15000, token, draw);
};

async function storesOf(serverId) {
  const r = await GET(`/api/pbs/${serverId}/datastores`);
  return r.datastores;
}

// sourceAddress is the default address under which other servers reach a Backup Server.
function sourceAddress(s) {
  if (!s) return "";
  if (s.local) return s.public_host || "";
  const h = s.public_host || s.host;
  return s.port && s.port !== 8007 ? `${h}:${s.port}` : h;
}

// ---------- Bandbreite ----------
// rateMB reads a Proxmox byte size ("20MB", "10 MiB", 10485760) as MB.
function rateMB(v) {
  const m = /^\s*([\d.]+)\s*([KMGT]?)(i?)B?\s*$/i.exec(String(v));
  if (!m) return "";
  const pow = { "": 0, K: 1, M: 2, G: 3, T: 4 }[m[2].toUpperCase()];
  const bytes = Number(m[1]) * (m[3] ? 1024 : 1000) ** pow;
  return Math.round(bytes / 1e6 * 10) / 10;
}
const rateLabel = (v) => `${String(rateMB(v)).replace(".", ",")} MB/s`;
const TC_DAYS = [["mon..fri", "Montag bis Freitag"], ["mon..sun", "Jeden Tag"], ["sat,sun", "Samstag und Sonntag"], ["always", "Immer"]];
const DAY_NAMES = { "mon..fri": "Mo–Fr", "mon..sun": "täglich", "sat,sun": "Sa–So" };

function tcWhen(r) {
  const tf = (r.timeframe || [])[0];
  if (!tf) return "immer";
  const [days, span] = tf.split(" ");
  return `${DAY_NAMES[days] || days} ${(span || "").replace("-", "–")} Uhr`;
}

async function trafficPanel(box, srv) {
  if (!box) return;
  let r;
  try { r = await GET(`/api/pbs/${srv.id}/traffic`); } catch (e) { box.remove(); return; }
  const all = (n) => (n || []).every((x) => x === "0.0.0.0/0" || x === "::/0");
  box.innerHTML = `<div class="panel-head"><div class="panel-title">Bandbreite <span class="muted" style="font-weight:500">· ${esc(srv.name)}</span></div><button class="btn gray sm" type="button" data-tcadd>${icon("plus")} Begrenzen</button></div>
    <p class="panel-intro">Damit tagsüber Leitung und Platten frei bleiben: Grenzen für alles, was dieser Backup-Server empfängt (Sicherungen von Proxmox VE, Kopien, die er holt) oder sendet (Kopien, die andere bei ihm abholen, Wiederherstellungen) – zu festen Zeiten oder immer, für alle oder bestimmte Adressen.</p>
    ${r.rules.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Wann</th><th>Für</th><th>Empfangen</th><th>Senden</th><th></th></tr></thead><tbody>
      ${r.rules.map((x) => `<tr><td data-l="Wann"><div class="t-main">${esc(tcWhen(x))}</div>${x.comment ? `<div class="t-sub">${esc(x.comment)}</div>` : ""}</td>
        <td data-l="Für" class="small">${all(x.network) ? "alle Adressen" : `<span class="mono">${(x.network || []).map(esc).join(", ")}</span>`}</td>
        <td data-l="Empfangen" class="small">${x["rate-in"] ? "höchstens " + esc(rateLabel(x["rate-in"])) : '<span class="muted">unbegrenzt</span>'}</td>
        <td data-l="Senden" class="small">${x["rate-out"] ? "höchstens " + esc(rateLabel(x["rate-out"])) : '<span class="muted">unbegrenzt</span>'}</td>
        <td class="act"><button class="ib" type="button" title="Bearbeiten" aria-label="Regel ${esc(x.name)} bearbeiten" data-tcedit="${esc(x.name)}">${icon("pencil")}</button><button class="ib red" type="button" title="Entfernen" aria-label="Regel ${esc(x.name)} entfernen" data-tcdel="${esc(x.name)}">${icon("trash")}</button></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muted small" style="margin:0">Keine Grenze – alles läuft so schnell wie möglich.</p>`}`;
  const reload = () => trafficPanel(box, srv);
  qs("[data-tcadd]", box).onclick = () => trafficForm(srv, null, reload);
  qsa("[data-tcedit]", box).forEach((b) => b.onclick = () => trafficForm(srv, r.rules.find((x) => x.name === b.dataset.tcedit), reload));
  qsa("[data-tcdel]", box).forEach((b) => b.onclick = async () => {
    if (await confirmDialog({ title: "Grenze entfernen?", text: "Danach läuft dieser Verkehr wieder ohne Begrenzung.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/pbs/${srv.id}/traffic/${enc(b.dataset.tcdel)}`); reload(); }, "Entfernt.");
  });
}

function trafficForm(srv, rule, done) {
  const tf = (rule?.timeframe || [])[0] || "";
  const [days, span] = tf ? tf.split(" ") : [rule ? "always" : "mon..fri", "07:00-19:00"];
  const [from, to] = (span || "07:00-19:00").split("-");
  const all = !rule || (rule.network || []).every((x) => x === "0.0.0.0/0" || x === "::/0");
  formDialog({
    title: rule ? "Bandbreite ändern" : "Bandbreite begrenzen", ic: "signal", grid: "cols-2",
    text: `Gilt auf <b>${esc(srv.name)}</b>. 10 MB/s ≈ 80 Mbit/s – bei einem Anschluss mit 100 Mbit/s Upload lässt das tagsüber Platz für alles andere.`,
    fields: [
      { name: "days", label: "Wann", type: "select", value: TC_DAYS.some(([k]) => k === days) ? days : "mon..fri", options: TC_DAYS, wide: true },
      { name: "from", label: "von", value: from || "07:00", mono: true },
      { name: "to", label: "bis", value: to || "19:00", mono: true },
      { name: "rate_in", label: "Empfangen höchstens (MB/s)", type: "number", min: 0, value: rule?.["rate-in"] ? rateMB(rule["rate-in"]) : "", placeholder: "unbegrenzt", hint: "Sicherungen von Proxmox VE, Kopien, die dieser Server holt." },
      { name: "rate_out", label: "Senden höchstens (MB/s)", type: "number", min: 0, value: rule?.["rate-out"] ? rateMB(rule["rate-out"]) : "", placeholder: "unbegrenzt", hint: "Kopien, die andere hier abholen, Wiederherstellungen." },
      { name: "networks", label: "Nur für diese Adressen (optional)", value: all ? "" : (rule.network || []).join(", "), mono: true, wide: true, placeholder: "leer = alle, z. B. 10.20.0.5 oder 192.168.10.0/24" },
      { name: "comment", label: "Beschreibung", value: rule?.comment || "", wide: true, placeholder: "z. B. Tagsüber Leitung freihalten" },
    ],
    onMount: (d) => {
      const sel = qs('[name="days"]', d);
      const show = () => ["from", "to"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = sel.value === "always"; });
      sel.onchange = show; show();
    },
    submit: async (v) => {
      const body = { ...v, rate_in: Number(v.rate_in) || 0, rate_out: Number(v.rate_out) || 0 };
      if (rule) await PUT(`/api/pbs/${srv.id}/traffic/${enc(rule.name)}`, body); else await POST(`/api/pbs/${srv.id}/traffic`, body);
      toast("Gespeichert."); done();
    },
  });
}

function syncForm(srv, job, done, remotes = {}, windows = {}) {
  const edit = !!job;
  let srcServer = srv.id;
  if (job?.remote) {
    const m = state.servers.find((s) => "pk95-" + s.id === job.remote);
    if (m) srcServer = m.id;
  }
  // Address the target uses now (editing) or the default of the source.
  const remoteAddr = (sid) => {
    const r = remotes["pk95-" + sid];
    if (r && r.host) return r.port && r.port !== 8007 ? `${r.host}:${r.port}` : r.host;
    return sourceAddress(state.servers.find((s) => s.id === sid));
  };
  formDialog({
    title: edit ? "Kopierjob bearbeiten" : "Kopierjob anlegen", ic: "sync",
    text: `Ziel-Server: <b>${esc(srv.name)}</b> – die Kopie wird dorthin geholt.`,
    fields: [
      { name: "source_server", label: "Quelle: Backup-Server", type: "select", value: srcServer, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Quelle: Datastore", type: "select", options: [["", "Lade …"]] },
      { type: "html", name: "conn_head", wide: true, html: `<div data-conn-head hidden><div class="section-title">Verbindung zwischen den Servern</div>
        <div class="hint">${esc(srv.name)} holt die Sicherungen bei <b data-src-name></b> ab. Dafür muss ${esc(srv.name)} die Quelle über das Netzwerk erreichen: <b>TCP-Port 8007 vom Ziel zur Quelle</b> – auch durch Firewall, Router oder VPN. Die Appliance legt auf der Quelle einen eigenen Zugang an, der nur lesen darf.</div></div>` },
      { name: "source_host", label: "Adresse der Quelle aus Sicht des Ziels", mono: true, wide: true, button: "Verbindung prüfen",
        hint: "IP oder Name, optional mit :Port – so, wie der Ziel-Server die Quelle erreicht (z. B. die öffentliche IP oder die VPN-Adresse)." },
      { type: "html", name: "conn_res", wide: true, html: `<div data-conn-res></div>` },
      { name: "store", label: "Ziel-Datastore", type: "select", options: [["", "Lade …"]] },
      { name: "schedule", label: "Zeitplan", value: job?.schedule ?? "daily", mono: true, hint: "z. B. daily, 03:00, mon..fri 23:00 – leer = nur von Hand" },
      { name: "transfer_last", label: "Was kopieren?", type: "select", value: job?.["transfer-last"] || 0, options: TRANSFER_OPTIONS, hint: "Pro VM bzw. Container." },
      { name: "window_end", label: "Spätestens fertig um", value: job ? windows[job.id] || "" : "", mono: true, placeholder: "06:30",
        hint: "Läuft die Kopie dann noch, hält die Appliance sie an; der nächste Lauf setzt fort. Leer = ohne Grenze." },
      { name: "rate_in", label: "Bandbreite höchstens (MB/s)", type: "number", min: 0, value: job?.["rate-in"] ? rateMB(job["rate-in"]) : "", placeholder: "unbegrenzt",
        hint: "Schont die Leitung, z. B. 10 MB/s ≈ 80 Mbit/s." },
      { name: "comment", label: "Beschreibung", value: job?.comment || "", placeholder: "z. B. Kopie ins Büro" },
      { name: "remove_vanished", label: "Am Ziel löschen, was an der Quelle gelöscht wurde", type: "checkbox", value: job?.["remove-vanished"], wide: true, hint: "Aus: Das Ziel behält auch ältere Sicherungen (eigene Aufbewahrung am Ziel einstellen)." },
    ],
    extraButtons: `<button class="btn gray" type="button" data-add-src>${icon("plus")} Backup-Server verbinden</button>`,
    onMount: async (d) => {
      const fill = (sel, sid, value) => fillStores(sel, sid, { value });
      const ss = qs('[name="source_server"]', d), host = qs('[name="source_host"]', d), res = qs("[data-conn-res]", d);
      const showConn = () => {
        const other = ss.value !== srv.id;
        qs("[data-conn-head]", d).hidden = !other;
        qs('[data-field="source_host"]', d).hidden = !other;
        qs("[data-src-name]", d).textContent = state.servers.find((s) => s.id === ss.value)?.name || "";
        res.innerHTML = "";
      };
      ss.onchange = () => { host.value = remoteAddr(ss.value); showConn(); fill(qs('[name="source_store"]', d), ss.value, ""); };
      host.value = remoteAddr(srcServer);
      showConn();
      const btn = qs('[data-fbtn="source_host"]', d);
      btn.onclick = () => run(btn, async () => {
        res.innerHTML = "";
        const r = await POST(`/api/pbs/${srv.id}/sync/check`, { source_server: ss.value, source_store: qs('[name="source_store"]', d).value, source_host: host.value });
        const src = state.servers.find((s) => s.id === ss.value)?.name || "die Quelle";
        res.innerHTML = r.ok
          ? callout("green", `${srv.name} erreicht ${src}`, `Unter ${esc(r.host)} angemeldet; sichtbar: ${r.stores.map(esc).join(", ") || "–"}.`)
          : callout("red", `${srv.name} erreicht ${src} nicht`, `${esc(r.hint || "")}<div class="t-sub mono" style="margin-top:6px">${esc(r.error || "")}</div>`);
      });
      qs("[data-add-src]", d).onclick = () => pbsForm(null, async () => {
        await loadConn();
        const cur = ss.value;
        ss.innerHTML = state.servers.map((s) => `<option value="${esc(s.id)}" ${s.id === cur ? "selected" : ""}>${esc(s.name)}</option>`).join("");
        toast("Backup-Server verbunden – jetzt als Quelle wählbar.");
      });
      await Promise.all([fill(qs('[name="source_store"]', d), srcServer, job?.["remote-store"]), fill(qs('[name="store"]', d), srv.id, job?.store)]);
    },
    submit: async (v) => {
      v.transfer_last = Number(v.transfer_last);
      v.rate_in = Number(v.rate_in) || 0;
      if (v.source_server === srv.id) v.source_host = "";
      if (edit) await PUT(`/api/pbs/${srv.id}/sync/${enc(job.id)}`, v); else await POST(`/api/pbs/${srv.id}/sync`, v);
      toast("Gespeichert."); done();
    },
  });
}
