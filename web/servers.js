// PK95 ProxBackup web UI: Proxmox VE, Backup Servers, datastores, cloud, sync jobs and bandwidth.
"use strict";

// srvPath: a path that breaks after its slashes before it breaks inside a folder name.
const srvPath = (p) => esc(p).replace(/\//g, "/<wbr>");

// ---------- blocks of these pages ----------
// srvRowBtn: an action of a table row as a symbol; label names the action and the object.
const srvRowBtn = (ic, label, attrs, red = false) => `<button class="pk-iconbtn${red ? " pk-iconbtn--red" : ""}" type="button" ${tip(label)} ${attrs}>${icon(ic)}</button>`;
// srvAddrClass: addresses (IPv4/IPv6 with port) never break, host names may.
const srvAddrClass = (h) => (/^[\d.:[\]a-f]*$/i.test(String(h)) ? "pk-nowrap" : "pk-break--any");
const srvLoading = (text = "Wird geladen …") => `<div class="pk-actions pk-muted" role="status"><span class="pk-spinner"></span> ${esc(text)}</div>`;
const srvActTh = () => th('<span class="pk-sr">Aktionen</span>', "pk-table__act");
// srvFormHead: a heading inside a form (fields of type html).
const srvFormHead = (title, hint = "") => `<span class="pb-sv-formhead"><b>${esc(title)}</b>${hint ? `<span class="pk-help">${hint}</span>` : ""}</span>`;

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
    const addPBS = `<button class="pk-btn" type="button" data-add-pbs>${icon("plus")} Backup-Server hinzufügen</button>`;
    const addPVE = `<button class="pk-btn" type="button" data-add-pve>${icon("plus")} Proxmox VE hinzufügen</button>`;
    const pbsRow = (s) => {
      const x = st[s.id] || {};
      const addr = s.local ? (s.public_host || "—") : s.host + ":" + (s.port || 8007);
      const cmd = s.local ? "lokal" : s.ssh_enabled ? `SSH ${esc(s.ssh_user || "root")}@${esc(s.ssh_host || s.host)}` : '<span class="pk-muted">nur API</span>';
      return `<tr>
        <td class="pk-break--any"><b>${esc(s.name)}</b>${s.local ? ' <span class="pk-tag">Appliance</span>' : ""}<small class="pk-mono">${esc(s.auth_id)}</small>
          <small class="pk-alt-1280 pk-mono"><span class="${srvAddrClass(s.local ? s.public_host : s.host)}">${esc(addr)}</span></small><small class="pk-alt-1440">Kommandozeile: ${cmd}</small></td>
        <td data-label="Adresse" class="pk-col-1280"><span class="pk-mono ${srvAddrClass(s.local ? s.public_host : s.host)}">${esc(addr)}</span><small class="pk-mono" data-pk-tip="${esc(s.fingerprint)}">${esc(s.fingerprint.slice(0, 23))}…</small></td>
        <td data-label="Status" data-value="${x.online ? 1 : 0}">${x.online ? pill("Online", "green") + `<small class="pk-nowrap">PBS ${esc(x.version)}</small>` : pill("Offline", "red") + `<small class="pk-break--any">${esc(x.error || "")}</small>`}</td>
        <td data-label="Software">${softwareCell(sh[s.id], s.id)}</td>
        <td data-label="Kommandozeile" class="pk-col-1440">${cmd}</td>
        <td class="pk-table__act">${!s.local && s.ssh_enabled ? srvRowBtn("terminal", `SSH zu ${s.name} testen`, `data-ssh="${esc(s.id)}"`) : ""}${srvRowBtn("pencil", `${s.name} bearbeiten`, `data-edit-pbs="${esc(s.id)}"`)}${s.local ? "" : srvRowBtn("trash", `${s.name} entfernen`, `data-del-pbs="${esc(s.id)}"`, true)}</td></tr>`;
    };
    const pbsPanel = panel("Verbundene Server", `<p class="pk-pad pk-muted pb-intro">Der PBS dieser Appliance trägt sich selbst ein. Einen vorhandenen PBS bindest du mit einem API-Token ein; für Freigaben (NFS/SMB) auf ihm braucht die Appliance zusätzlich SSH.</p>` +
      (state.servers.length ? tableWrap(sortTh("Name") + th("Adresse", "pk-col-1280") + sortTh("Status") + th("Software") + th("Kommandozeile", "pk-col-1440") + srvActTh(), state.servers.map(pbsRow).join(""), "", 'data-table="pbs"')
        : `<div class="pk-pad">${empty("Noch kein Backup-Server", state.localPBS ? "Der lokale PBS wird gerade eingebunden …" : "Auf dieser Maschine ist kein Proxmox Backup Server installiert. Einen vorhandenen PBS hinzufügen.", state.localPBS ? "" : addPBS.replace("data-add-pbs", "data-add-pbs2"), "server")}</div>`),
      { flush: true, actions: addPBS, count: state.servers.length || "" });
    const pveRow = (c) => {
      const x = cst[c.id] || {};
      const addr = `${c.host}:${c.port || 8006}`;
      const peers = (c.peers || []).length ? `<small data-pk-tip="${esc(c.peers.map((p) => `${p.node}: ${p.host}`).join(", "))}">Ausweichen auf ${esc(c.peers.map((p) => p.node).join(", "))}</small>` : "";
      const status = x.online && x.via ? pill(`Über ${x.via}`, "yellow") + `<small class="pk-break--any">${esc(c.host)} antwortet nicht${x.via_why ? ": " + esc(x.via_why) : ""}</small>`
        : x.online ? pill("Online", "green") + `<small>PVE ${esc(x.version)} · ${int(x.nodes)} Knoten</small>` : pill("Offline", "red") + `<small class="pk-break--any">${esc(x.error || "")}</small>`;
      const guests = !x.online ? NONE : (x.missing || []).length ? '<span class="pb-bad">keine Rechte</span>' : `${int(x.guests)}${x.not_backed_up ? `<small class="pb-bad">${int(x.not_backed_up)} ohne Job</small>` : ""}`;
      return `<tr>
        <td class="pk-break--any"><b>${esc(c.name)}</b><small class="pk-mono">${esc(c.token_id)}</small><small class="pk-alt-1280 pk-mono"><span class="${srvAddrClass(c.host)}">${esc(addr)}</span></small></td>
        <td data-label="Adresse" class="pk-col-1280"><span class="pk-mono ${srvAddrClass(c.host)}">${esc(addr)}</span>${peers}</td>
        <td data-label="Status" data-value="${x.online ? (x.via ? 1 : 2) : 0}">${status}</td>
        <td data-label="Gäste" class="pk-table__num" data-value="${int(x.guests)}">${guests}</td>
        <td class="pk-table__act">${srvRowBtn("database", `Backup-Speicher in ${c.name}`, `data-storages="${esc(c.id)}"`)}${srvRowBtn("pencil", `${c.name} bearbeiten`, `data-edit-pve="${esc(c.id)}"`)}${srvRowBtn("trash", `${c.name} entfernen`, `data-del-pve="${esc(c.id)}"`, true)}</td></tr>`;
    };
    const perms = state.clusters.filter((c) => (cst[c.id]?.missing || []).length).map((c) => permCallout(c, cst[c.id].missing)).join("");
    const pvePanel = panel("Verbundene Systeme", `<p class="pk-pad pk-muted pb-intro">Ein Knoten genügt, auch bei einem Cluster: Die anderen Knoten findet die Appliance selbst und arbeitet über sie weiter, wenn dieser nicht antwortet. Darüber legt sie Sicherungsjobs an, startet Sicherungen und stellt wieder her.</p>` +
      (state.clusters.length ? tableWrap(sortTh("Name") + th("Adresse", "pk-col-1280") + sortTh("Status") + sortTh("Gäste", "pk-table__num") + srvActTh(), state.clusters.map(pveRow).join(""), "", 'data-table="pve"')
        : `<div class="pk-pad">${empty("Noch kein Proxmox VE verbunden", "Unten steht, wie du den API-Token anlegst.", addPVE.replace("data-add-pve", "data-add-pve2"), "server")}</div>`),
      { flush: true, actions: addPVE, count: state.clusters.length || "" });
    const html = pageHead(page.title, page.sub) + (kind === "pve"
      ? perms + pvePanel + panel("Token für Proxmox VE", `<div class="pk-stack"><p>In der Shell eines Proxmox-VE-Knotens (Weboberfläche → Knoten → Shell):</p>
          ${codeBlock("pveum user token add root@pam pk95 --privsep 0")}
          <p class="pk-muted pk-small">Zeigt Token-ID (<code class="pk-mono">root@pam!pk95</code>) und Secret. Das Secret erscheint nur einmal.</p></div>`)
      : pbsPanel + panel("Token für einen vorhandenen PBS", `<div class="pk-stack"><p>In der Shell des Backup-Servers:</p>
          ${codeBlock("proxmox-backup-manager user generate-token root@pam pk95\nproxmox-backup-manager acl update / Admin --auth-id 'root@pam!pk95'")}
          <p class="pk-muted pk-small">Für Freigaben am externen PBS zusätzlich den SSH-Schlüssel der Appliance eintragen:</p>
          ${codeBlock(`mkdir -p /root/.ssh && echo '${state.sshKey}' >> /root/.ssh/authorized_keys`)}</div>`));
    keepView(el, () => { el.innerHTML = html; });
    qsa("[data-add-pbs], [data-add-pbs2]", el).forEach((b) => b.onclick = () => pbsForm(null, draw));
    qsa("[data-add-pve], [data-add-pve2]", el).forEach((b) => b.onclick = () => pveForm(null, draw));
    qsa("[data-edit-pbs]", el).forEach((b) => b.onclick = () => pbsForm(state.servers.find((s) => s.id === b.dataset.editPbs), draw));
    qsa("[data-edit-pve]", el).forEach((b) => b.onclick = () => pveForm(state.clusters.find((s) => s.id === b.dataset.editPve), draw));
    qsa("[data-swcheck]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/pbs/${b.dataset.swcheck}/health`); await draw(); }, "Geprüft."));
    qsa("[data-reload]", el).forEach((b) => b.onclick = async () => {
      const ok = await confirmDialog({ title: "Dienste neu laden?", tone: "", button: "Neu laden",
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
        run(b, async () => { await DEL(`/api/pbs/${s.id}`); await draw(); }, "Verbindung entfernt.");
    });
    qsa("[data-del-pve]", el).forEach((b) => b.onclick = async () => {
      const s = state.clusters.find((x) => x.id === b.dataset.delPve);
      if (await confirmDialog({ title: `${s.name} entfernen?`, text: "Nur die Verbindung wird gelöscht. Sicherungsjobs und Speicher in Proxmox VE bleiben unverändert.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/pve/${s.id}`); await draw(); }, "Verbindung entfernt.");
    });
    qsa("[data-storages]", el).forEach((b) => b.onclick = () => pveStoragesDialog(state.clusters.find((c) => c.id === b.dataset.storages)));
  };
  el.innerHTML = pageHead(page.title, page.sub) + loadingPanel();
  await draw();
};
PAGES["/proxmox-ve"] = connPage("pve");
PAGES["/backup-server"] = connPage("pbs");
PAGES["/verbindungen"] = () => { history.replaceState({}, "", "/proxmox-ve"); render(); }; // old address: draw anew, menu included

// permCallout explains a PVE token without the needed rights, with the command that fixes it.
function permCallout(c, missing) {
  const user = c.token_id.split("!")[0];
  const cmds = (user !== "root@pam" ? `pveum acl modify / --users ${shq(user)} --roles Administrator\n` : "") + `pveum acl modify / --tokens ${shq(c.token_id)} --roles Administrator`;
  return callout("red", `${c.name}: dem API-Token fehlen Rechte`, `<div class="pk-stack">
    <p>Ohne sie sieht die Appliance keine VMs, Container und Sicherungsjobs. Fehlend: ${missing.map(esc).join(", ")}.</p>
    <p>Ein Token mit „Privilege Separation“ hat nie mehr Rechte als sein Benutzer${user !== "root@pam" ? ` – deshalb braucht auch <code class="pk-mono">${esc(user)}</code> die Rolle` : ""}. Auf einem Knoten von ${esc(c.name)} in der Shell ausführen:</p>
    ${codeBlock(cmds)}
    <p>Kontrolle: <code class="pk-mono pk-break--any">pveum user permissions ${esc(shq(c.token_id))} --path /</code> – danach diese Seite neu laden.</p></div>`);
}

// probeButton fills the fingerprint field from what the server shows (button of the field).
function probeButton(d, hostName, portName, fpName, defPort) {
  const btn = qs(`[data-fbtn="${fpName}"]`, d);
  if (!btn) return;
  btn.onclick = () => run(btn, async () => {
    const v = formValues(qs("form", d));
    showErrors(d, null);
    try {
      const r = await POST("/api/probe", { host: v[hostName], port: Number(v[portName]) || defPort });
      const fp = qs(`[name="${fpName}"]`, d);
      fp.value = r.fingerprint;
      fp.dispatchEvent(new Event("input", { bubbles: true }));
      toast("Fingerabdruck abgerufen – bitte mit dem auf dem Server vergleichen.");
    } catch (e) { showErrors(d, e); }
  });
}

function pbsForm(s, done) {
  const edit = !!s;
  s = s || { port: 8007, ssh_user: "root", ssh_port: 22 };
  if (s.local) {
    return formDialog({ title: "Backup-Server dieser Appliance", text: "Läuft in dieser VM und ist mit einem eigenen Token verbunden. Für Proxmox VE zählt die Adresse, unter der die Appliance im Netz erreichbar ist.",
      fields: [{ name: "name", label: "Name", value: s.name, required: true }, { name: "public_host", label: "Adresse für Proxmox VE", value: s.public_host, hint: "IP oder Hostname dieser VM, z. B. 192.168.1.20", mono: true }],
      submit: async (v) => { await PUT(`/api/pbs/${s.id}`, v); toast("Gespeichert."); done(); } });
  }
  formDialog({
    title: edit ? `${s.name} bearbeiten` : "Backup-Server hinzufügen",
    text: "Ein vorhandener Proxmox Backup Server. Token mit der Rolle Admin auf / (siehe unten auf der Seite).",
    fields: [
      { name: "name", label: "Name", value: s.name, required: true, placeholder: "PBS Büro" },
      { name: "host", label: "Adresse", value: s.host, required: true, placeholder: "192.168.1.30", mono: true },
      { name: "port", label: "Port", type: "number", value: s.port || 8007 },
      { name: "auth_id", label: "Token-ID", value: s.auth_id, required: true, placeholder: "root@pam!pk95", mono: true },
      { name: "secret", label: "Secret", type: "password", value: "", required: !edit, placeholder: edit ? "unverändert" : "xxxxxxxx-xxxx-…", mono: true },
      { name: "fingerprint", label: "Fingerabdruck des Zertifikats", value: s.fingerprint, required: true, wide: true, mono: true, button: "Abrufen", hint: "Steht im PBS unter Dashboard → „Show Fingerprint“." },
      { name: "public_host", label: "Adresse für Proxmox VE (optional)", value: s.public_host, placeholder: "wie Adresse", mono: true, hint: "Nur nötig, wenn PVE den Server unter einer anderen Adresse erreicht." },
      { type: "html", name: "sshsep", wide: true, html: srvFormHead("SSH-Zugang (für NFS/SMB-Freigaben auf diesem PBS)", "Schlüssel der Appliance auf dem PBS eintragen:") + codeBlock(`mkdir -p /root/.ssh && echo '${state.sshKey}' >> /root/.ssh/authorized_keys`) },
      { name: "ssh_enabled", label: "SSH verwenden", type: "checkbox", value: s.ssh_enabled, hint: "Der Hostschlüssel wird beim ersten Kontakt gemerkt." },
      { name: "ssh_host", label: "SSH-Adresse", value: s.ssh_host, placeholder: "wie Adresse", mono: true },
      { name: "ssh_port", label: "SSH-Port", type: "number", value: s.ssh_port || 22 },
      { name: "ssh_user", label: "SSH-Benutzer", value: s.ssh_user || "root", mono: true },
    ],
    onMount: (d) => probeButton(d, "host", "port", "fingerprint", 8007),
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
    title: edit ? `${s.name} bearbeiten` : "Proxmox VE hinzufügen",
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

// pveStoragesDialog lists the PBS storages of a Proxmox VE and enters another datastore there.
async function pveStoragesDialog(cl) {
  const d = openDialog(dialogHTML({
    title: `Backup-Speicher in ${cl.name}`,
    body: `<p class="pk-muted">PBS-Datastores, die Proxmox VE als Ziel für Sicherungen kennt. Beim Eintragen legt die Appliance auf dem Backup-Server einen eigenen Token an, der nur diesen Datastore benutzen darf.</p><div class="pk-stack" data-body>${srvLoading()}</div>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>`,
  }), "pk-dialog--wide");
  const body = qs("[data-body]", d);
  const draw = async () => {
    const [r, kr] = await Promise.all([GET(`/api/pve/${cl.id}/storages`), GET("/api/enckeys?usage=0")]);
    const pbs = r.storages.filter((s) => s.type === "pbs");
    const keyOpts = keyOptions(kr.keys);
    body.innerHTML = `${pbs.length ? tableWrap(th("Speicher") + th("Ziel") + th("Verschlüsselung") + th("Benutzer", "pk-col-1440") + srvActTh(),
      pbs.map((s) => `<tr><td class="pk-break--any"><b>${esc(s.storage)}</b>${s.disable ? " " + pill("Deaktiviert") : ""}<small class="pk-alt-1440 pk-mono">${esc(s.username)}</small></td>
        <td data-label="Ziel" class="pk-break--any">${esc(s.pbs_name || s.server)} / <b>${esc(s.datastore)}</b>${s.namespace ? ` <span class="pk-tag">ns ${esc(s.namespace)}</span>` : ""}</td>
        <td data-label="Verschlüsselung">${storageKeyCell(s["encryption-key"], s.key_name)}</td><td data-label="Benutzer" class="pk-col-1440 pk-mono pk-break--any">${esc(s.username)}</td>
        <td class="pk-table__act">${srvRowBtn("lock", `Verschlüsselung von ${s.storage}`, `data-key="${esc(s.storage)}"`)}${srvRowBtn("trash", `Speicher ${s.storage} austragen`, `data-del="${esc(s.storage)}"`, true)}</td></tr>`).join(""))
      : empty("Noch kein PBS-Speicher", "Unten einen Datastore eintragen.", "", "database")}
      <form class="pk-stack" novalidate data-add><h3 class="pk-panel__title">Datastore eintragen</h3>${formError()}<div class="pk-form">
        ${field({ name: "pbs", label: "Backup-Server", type: "select", options: [["", "– wählen –"], ...state.servers.map((s) => [s.id, s.name])] })}
        ${field({ name: "store", label: "Datastore", type: "select", options: [["", "– zuerst Server wählen –"]] })}
        ${field({ name: "name", label: "Name in Proxmox VE (optional)", placeholder: "automatisch: pk95-<datastore>", mono: true })}
        ${field({ name: "namespace", label: "Namespace (optional)", placeholder: "leer = Wurzel", mono: true })}
        ${field({ name: "key", label: "Verschlüsselung", type: "select", value: kr.keys[0]?.id || "new", options: keyOpts, hint: KEY_HINT, wide: true })}
        </div><div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">${icon("plus")} Eintragen</button></div></form>`;
    const form = qs("[data-add]", body);
    const sel = qs('[name="pbs"]', form);
    sel.onchange = async () => {
      const st = qs('[name="store"]', form);
      st.innerHTML = `<option value="">Wird geladen …</option>`;
      if (sel.value) await fillStores(st, sel.value, { fixedOnly: true, emptyText: "(kein Datastore)", loading: false });
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        showErrors(form, null);
        const res = await busy(qs("button[type=submit]", form), () => POST(`/api/pve/${cl.id}/storages`, formValues(form)));
        toast("In Proxmox VE eingetragen.");
        delete d.dataset.dirty;
        await draw();
        if (res.new_key) keyDialog(res.new_key, draw, true);
      } catch (err) { showErrors(form, err); }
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
  try { await draw(); } catch (e) { body.innerHTML = callout("red", "Nicht geladen", esc(e.message)); }
}

// ---------- server picker ----------
// noServer stands on the pages of a Backup Server while none is connected.
function noServer(el, title) {
  el.innerHTML = pageHead(title) + empty("Kein Backup-Server verbunden", state.hasLocal ? "Unter Backup-Server den PBS dieser Appliance prüfen oder einen vorhandenen PBS hinzufügen." : "Diese Appliance hat keinen eigenen PBS. Unter Backup-Server einen vorhandenen PBS mit API-Token eintragen.", `<a class="pk-btn" href="/backup-server" data-go>${icon("server")} Backup-Server</a>`, "server");
}

// ---------- Datastores ----------
PAGES["/datastores"] = async (el, token) => {
  await loadConn();
  if (token !== pageToken) return;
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
    const btn = missing.length && can("admin") ? `<button type="button" class="pk-link pk-small" data-connect="${esc(d.name)}">${icon("link")} ${l.length ? "Mit weiterem Proxmox VE verbinden" : "Mit Proxmox VE verbinden"}</button>` : "";
    if (l.length) return `<small>In Proxmox VE: ${l.map((x) => `<b>${esc(x.storage)}</b>${state.clusters.length > 1 ? " (" + esc(x.cluster_name) + ")" : ""}${esc(nodesText(x.nodes))}${x.disable ? " – abgeschaltet" : ""}`).join(", ")}${btn ? " · " + btn : ""}</small>`;
    return `<small><span class="pb-warn">Noch nicht in Proxmox VE</span> – Sicherungsjobs können ihn nicht nutzen.${btn ? " " + btn : ""}</small>`;
  };
  const keepCell = (d) => d.prune ? `${esc(keepText(d.prune))}<small>${esc(d.prune.schedule)}${d.prune["last-run-state"] && d.prune["last-run-state"] !== "OK" ? ' · <span class="pb-bad">' + esc(d.prune["last-run-state"]) + "</span>" : ""}</small>`
    : d.rotation ? '<span class="pk-muted">über Wechselplatten-Satz</span>' : '<span class="pk-muted">alles behalten</span>';
  const plansCell = (d) => `<small>Freigeben: ${esc(d.gc_schedule || "—")}</small><small>Prüfen: ${esc(d.verify?.schedule || "—")}</small>${checkLine(d)}`;
  const row = (srv, d) => {
    const mounted = d["mount-status"] !== "notmounted", s3 = s3Of(d), n = d.name;
    const dis = mounted ? "" : "disabled";
    const tags = [d.removable ? `<span class="pk-tag">USB</span> ${mounted ? pill("Eingehängt", "green") : pill("Ausgehängt")}` : "", d.share ? '<span class="pk-tag">Freigabe</span>' : "", s3 ? '<span class="pk-tag">Cloud (S3)</span>' : "", d["maintenance-mode"] ? pill("Wartung", "yellow") : ""].filter(Boolean).join(" ");
    return `<tr${mounted ? "" : ' class="pk-table__off"'}>
      <td class="pk-break--any pb-min-8" data-value="${esc(n)}"><b>${esc(n)}</b>${tags ? " " + tags : ""}
        ${s3 ? `<small>Bucket <b>${esc(s3.bucket)}</b> · S3-Ziel ${esc(s3.client)} · Cache <span class="pk-mono">${srvPath(d.path)}</span></small>` : `<small class="pk-mono">${srvPath(d.path)}</small>`}${d.comment ? `<small>${esc(d.comment)}</small>` : ""}${d.rotation ? `<small>Wechselplatte: ${esc(d.rotation)}</small>` : ""}${d.share ? `<small>auf „${esc(d.share)}“</small>` : ""}${pveCell(srv, d)}
        <span class="pk-alt-1280"><small>Aufbewahrung: ${keepCell(d)}</small></span><span class="pk-alt-1440">${plansCell(d)}</span></td>
      <td data-label="Belegung" class="pb-usecol" data-value="${d.total ? pct(d.used, d.total) : -1}">${d.total ? usageBar(d.used, d.total) + `<small>${fmtBytes(d.used)} von ${fmtBytes(d.total)}</small>` : `<span class="pk-muted">${esc(d.error || (mounted ? "—" : "Platte nicht eingehängt"))}</span>`}
        ${fcLine(d.forecast, n)}</td>
      <td data-label="Aufbewahrung" class="pk-col-1280">${keepCell(d)}</td>
      <td data-label="Zeitpläne" class="pk-col-1440">${plansCell(d)}</td>
      <td class="pk-table__act">
        ${d.removable ? srvRowBtn(mounted ? "eject" : "download", `${n} ${mounted ? "aushängen" : "einhängen"}`, `data-mount="${esc(n)}" data-on="${mounted ? 0 : 1}"`) : ""}
        ${srvRowBtn("archive", `Sicherungen in ${n}`, `data-snaps="${esc(n)}" ${dis}`)}
        ${srvRowBtn("sparkles", `Speicher in ${n} jetzt freigeben (Garbage Collection)`, `data-act="gc" data-store="${esc(n)}" ${dis}`)}
        ${srvRowBtn("shield", `${n} jetzt prüfen (Verify)`, `data-act="verify" data-store="${esc(n)}" ${dis}`)}
        ${!d.removable && !s3 ? srvRowBtn("chart", `Wer belegt den Platz in ${n}? (Platz je Gast)`, `data-space="${esc(n)}" ${dis}`) : ""}
        ${srvRowBtn("folder", `Namespaces in ${n}`, `data-ns="${esc(n)}" ${dis}`)}
        ${!d.removable && !s3 && can("admin") ? srvRowBtn("expand", `${n} vergrößern`, `data-grow="${esc(n)}"`) : ""}
        ${srvRowBtn("cog", `Aufbewahrung und Zeitpläne von ${n}`, `data-edit="${esc(n)}"`)}
        ${srvRowBtn("trash", `${n} entfernen`, `data-del="${esc(n)}"`, true)}</td></tr>`;
  };
  const section = ({ srv, list, s3, err }) => {
    if (err) return `<div class="pk-stack pb-srv" data-srv="${esc(srv.id)}">${panel(srv.name, callout("red", "Nicht erreichbar", esc(err)))}</div>`;
    const s3btn = s3 ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-s3>${icon("cloud")} Cloud (S3)</button>` : "";
    // Damaged backups belong to this server: inside its block, under the title.
    const dmg = damageCallouts(list);
    const stores = list.length
      ? panel(srv.name, (dmg ? `<div class="pk-pad pk-stack">${dmg}</div>` : "") + tableWrap(sortTh("Datastore") + sortTh("Belegung") + th("Aufbewahrung", "pk-col-1280") + th("Zeitpläne", "pk-col-1440") + srvActTh(), list.map((d) => row(srv, d)).join(""), "pb-manyacts", `data-table="ds-${esc(srv.id)}"`),
        { flush: true, count: list.length, actions: `<div class="pk-actions">${s3btn}<button class="pk-btn pk-btn--small" type="button" data-add>${icon("plus")} Datastore anlegen</button></div>` })
      : panel(srv.name, empty("Noch kein Datastore", "Ein Datastore kann auf einer freien Platte der VM, auf einer NFS/SMB-Freigabe oder in einem Verzeichnis liegen. USB-Wechselplatten richtest du unter „Wechselplatten“ ein.", `<button class="pk-btn" type="button" data-add2>${icon("plus")} Datastore anlegen</button>`, "database"), { actions: s3btn });
    const cloud = s3 && s3.endpoints.length ? panel("Cloud-Ziele (S3)", tableWrap(th("Ziel") + th("Anbieter") + th("Datastores") + th("Upload") + srvActTh(), s3.endpoints.map((e) => `<tr>
        <td class="pk-break--any"><b class="pk-mono">${esc(e.id)}</b><small class="pk-mono">${esc(e.endpoint)}${e.region ? " · " + esc(e.region) : ""}</small></td><td data-label="Anbieter">${esc(e.provider)}</td>
        <td data-label="Datastores" class="pk-break--any">${e.stores.length ? e.stores.map(esc).join(", ") : '<span class="pk-muted">noch keiner</span>'}</td>
        <td data-label="Upload">${e["rate-out"] ? "höchstens " + esc(rateLabel(e["rate-out"])) : '<span class="pk-muted">unbegrenzt</span>'}</td>
        <td class="pk-table__act">${srvRowBtn("signal", `Upload zu ${e.id} begrenzen`, `data-s3lim="${esc(e.id)}"`)}${srvRowBtn("trash", e.stores.length ? `S3-Ziel ${e.id} austragen: erst die Datastores darauf entfernen` : `S3-Ziel ${e.id} austragen`, `data-s3del="${esc(e.id)}" ${e.stores.length ? "disabled" : ""}`, true)}</td></tr>`).join("")),
      { flush: true, count: srv.name }) : "";
    return `<div class="pk-stack pb-srv" data-srv="${esc(srv.id)}">${stores}${cloud}</div>`;
  };
  const bind = (box, { srv, list, s3 }) => {
    const sid = srv.id;
    const add = () => datastoreCreate(srv, draw);
    qsa("[data-add], [data-add2]", box).forEach((b) => b.onclick = add);
    const s3b = qs("[data-s3]", box);
    if (s3b) s3b.onclick = () => s3Wizard(srv, s3, list, draw);
    qsa("[data-s3lim]", box).forEach((b) => b.onclick = () => {
      const e = s3.endpoints.find((x) => x.id === b.dataset.s3lim);
      formDialog({ title: `Upload zu ${e.id} begrenzen`, cls: "",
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
    keepView(el, () => {
      el.innerHTML = pageHead("Datastores", `Speicherorte der Sicherungen ${state.servers.length > 1 ? "auf allen Backup-Servern" : `auf <b>${esc(state.servers[0].name)}</b>`}. Aufbewahrung, Prüfung und Speicherfreigabe laufen nach Zeitplan auf dem jeweiligen Backup-Server.`) +
        all.map(section).join("") +
        callout("", "So funktioniert das Aufräumen", "„Aufbewahrung“ entfernt alte Sicherungen nach Regeln (z. B. 7 tägliche, 4 wöchentliche). Den Platz gibt erst „Speicher freigeben“ (Garbage Collection) frei – deshalb läuft beides nach Zeitplan. „Prüfen“ liest die Sicherungen und erkennt beschädigte Daten.");
    });
    all.forEach((x) => { const box = qs(`[data-srv="${CSS.escape(x.srv.id)}"]`, el); if (box && !x.err) bind(box, x); });
    if (!jumped && focus && all.length > 1) {
      jumped = true;
      const t = qs(`[data-srv="${CSS.escape(focus)}"]`, el);
      if (t) t.scrollIntoView({ block: "start" });
    }
  };
  el.innerHTML = pageHead("Datastores") + loadingPanel();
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
// fcLine: the forecast under the usage of a datastore; it opens the forecast dialog.
function fcLine(f, store) {
  if (!f || f.state === "unknown") return f && f.removable ? "" : `<small>Prognose ab zwei Wochen Verlauf</small>`;
  const t = { critical: "red", urgent: "yellow", soon: "yellow" }[f.state];
  const text = f.state === "stable" ? "wächst nicht" : fcWhen(f);
  return `<span class="pk-actions pb-fc">${t ? pill(f.state === "soon" ? "Bald voll" : "Wird voll", t) : ""}<button type="button" class="pk-link pk-small" data-fc="${esc(store)}" ${tip(`Platzprognose von ${store}: ${text}`)}>${icon("chart")} ${esc(text)}</button></span>`;
}
function perMonth(bytes) { return (bytes >= 0 ? "+" : "−") + fmtBytes(Math.abs(bytes) * 30.4) + " pro Monat"; }

// fcChart draws the usage history, the projection until full and the capacity (data-pk-chart,
// with the exact values as a table). A day per value, a week when the span is longer than 120 days.
function fcChart(f) {
  const pts = f.points || [];
  if (pts.length < 2) return empty("Noch zu wenig Verlauf", `Die Appliance merkt sich die Belegung täglich${f.removable ? ", wenn die Platte angesteckt ist" : ""}.`, "", "chart");
  const DAY = 86400, now = Date.now() / 1000;
  const t0 = pts[0][0], last = pts[pts.length - 1];
  let t1 = Math.max(now, last[0]) + 14 * DAY;
  if (f.full_at) t1 = Math.min(Math.max(t1, f.full_at + 7 * DAY), now + 400 * DAY);
  const step = (t1 - t0) / DAY > 120 ? 7 * DAY : DAY;
  const top = Math.max(f.total || 0, ...pts.map((p) => p[1] || 0));
  const [unit, div] = top >= 2 ** 40 ? ["TiB", 2 ** 40] : top >= 2 ** 30 ? ["GiB", 2 ** 30] : ["MiB", 2 ** 20];
  const val = (b) => Math.round((b / div) * 100) / 100;
  const grows = f.growth_day > 0 && f.state !== "stable";
  const tEnd = f.full_at ? Math.min(f.full_at, t1) : t1;
  const fmtD = (t) => new Date(t * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
  const labels = [], used = [], proj = [], cap = [];
  let i = 0;
  for (let t = t0; t < t1 + step; t += step) {
    let p = null; // the newest value of this day or week
    while (i < pts.length && pts[i][0] < t + step) p = pts[i++];
    labels.push(fmtD(t));
    used.push(p ? val(p[1]) : null);
    cap.push(val(p ? p[2] || f.total : f.total));
    proj.push(!grows ? null : p === last ? val(last[1]) : t > last[0] && t <= tEnd + step ? val(Math.min(f.total, last[1] + (f.growth_day * (Math.min(t, tEnd) - last[0])) / DAY)) : null);
  }
  const series = [{ name: "Belegt", color: "blue", values: used }];
  if (grows) series.push({ name: "Prognose", color: "gray", values: proj });
  series.push({ name: "Kapazität", color: "red", values: cap });
  const data = { type: "lines", label: "Belegung über die Zeit mit Prognose", labelsName: step === DAY ? "Tag" : "Woche ab", unit, labels, series };
  return `<div class="pk-chart" data-pk-chart><script type="application/json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script></div>`;
}

// spaceDialog shows which guests take the space of a datastore (after deduplication).
function spaceDialog(srv, store) {
  let timer = null;
  const dlg = openDialog(dialogHTML({
    title: `Wer belegt den Platz? ${store}`,
    body: `<p class="pk-muted" data-sub>${esc(srv.name)}</p><div class="pk-stack" data-body>${srvLoading()}</div>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-measure hidden>${icon("refresh")} Jetzt messen</button><button class="pk-btn" type="button" data-pk-close>Schließen</button>`,
  }), "pk-dialog--wide");
  dlg.addEventListener("close", () => clearTimeout(timer));
  const url = `/api/pbs/${enc(srv.id)}/datastores/${enc(store)}/space`;
  const kind = { vm: "VM", ct: "CT", host: "Host" };
  const growth = (g) => {
    if (!g.basis) return '<span class="pk-muted">noch kein Verlauf</span>';
    if (Math.abs(g.growth30) < 64 * 1024 * 1024) return '<span class="pk-muted">gleichbleibend</span>';
    const strong = g.share && g.growth30 > g.share * 0.1;
    return `<span class="${strong ? "pb-bad" : ""}">${g.growth30 > 0 ? "+" : "−"}${fmtBytes(Math.abs(g.growth30))}</span>${g.basis < 30 ? `<small>aus ${int(g.basis)} Tagen hochgerechnet</small>` : ""}`;
  };
  const draw = (s) => {
    const btn = qs("[data-measure]", dlg);
    btn.hidden = !s.shell || !can("operator");
    btn.disabled = s.running;
    qs("[data-sub]", dlg).innerHTML = `${esc(srv.name)}${s.measured ? ` · gemessen ${esc(fmtAgo(s.measured))}${s.duration ? ` in ${s.duration < 90 ? int(s.duration) + " s" : Math.round(s.duration / 60) + " min"}` : ""}` : ""}`;
    const body = qs("[data-body]", dlg);
    const running = s.running ? srvLoading("Zählt die Daten aller Sicherungen – bei großen Datastores einige Minuten.") : "";
    if (!s.shell) { body.innerHTML = callout("yellow", "Braucht den SSH-Zugang", `Die Appliance zählt dafür auf dem Backup-Server nach, welche Daten zu welchem Gast gehören. Unter <a href="/backup-server" data-go>Backup-Server</a> SSH für ${esc(srv.name)} einrichten.`); return; }
    if (!s.guests.length) {
      body.innerHTML = running || (s.error ? callout("red", "Messung fehlgeschlagen", esc(s.error)) : empty("Noch nicht gemessen", "Die Appliance misst einmal am Tag. „Jetzt messen“ zählt sofort nach.", "", "chart"));
      return;
    }
    const top = s.guests[0].share || 1;
    redraw(body, running + (s.error ? callout("yellow", "Letzte Messung fehlgeschlagen – angezeigt wird die davor", esc(s.error)) : "") +
      tableWrap(sortTh("Gast") + sortTh("Anteil am Datastore") + sortTh("Frei beim Löschen", "pk-table__num") + th("Wachstum 30 Tage", "pk-col-800"), s.guests.map((g) => `<tr>
        <td class="pk-break--any" data-value="${esc(g.id)}"><span class="pk-tag">${esc(kind[g.type] || g.type)}</span> <b>${esc(g.id)}</b> ${esc(g.type === "host" ? "" : g.name || "")}${g.gone ? `<small>nicht mehr in Proxmox VE – alte Stände</small>` : ""}${g.ns ? `<small>Namespace ${esc(g.ns)}</small>` : ""}
          <small>Neueste Sicherung ${g.logical ? fmtBytes(g.logical) : "—"} · ${g.snapshots ? plural(int(g.snapshots), "Stand", "Stände") : "keine Stände"}</small></td>
        <td data-label="Anteil" data-value="${Math.round(g.share)}"><div class="pk-bar" style="--pk-value:${Math.max(1, Math.round((g.share * 100) / top))}%"><span></span></div><small>${fmtBytes(g.share)} · ${pct(g.share, s.total)} %</small><small class="pk-alt-800">Wachstum 30 Tage: ${growth(g)}</small></td>
        <td data-label="Frei beim Löschen" class="pk-table__num" data-value="${Math.round(g.exclusive)}">${fmtBytes(g.exclusive)}</td>
        <td data-label="Wachstum 30 Tage" class="pk-col-800">${growth(g)}</td></tr>`).join(""), "", 'data-table="space"') +
      `<p><b>Zusammen ${fmtBytes(s.total)}</b> · ${s.chunks.toLocaleString("de-DE")} Datenblöcke</p>
      <p class="pk-help"><b class="pb-inline">Anteil:</b> Daten, die mehrere Gäste gemeinsam haben (z. B. dasselbe Betriebssystem), zählen anteilig – alle Anteile zusammen ergeben den belegten Platz. <b class="pb-inline">Frei beim Löschen:</b> Daten, die nur dieser Gast nutzt; frei werden sie, wenn alle seine Stände gelöscht sind und die Speicherfreigabe gelaufen ist. <b class="pb-inline">Neueste Sicherung:</b> Größe vor Deduplizierung und Kompression.</p>`);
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
  const dlg = openDialog(dialogHTML({
    title: `Namespaces: ${store}`,
    body: `<p class="pk-muted">${esc(srv.name)}</p><div class="pk-stack" data-body>${srvLoading()}</div>`,
    foot: `${admin ? `<button class="pk-btn pk-btn--plain pb-foot-left" type="button" data-new hidden>${icon("plus")} Namespace anlegen</button>` : ""}<button class="pk-btn" type="button" data-pk-close>Schließen</button>`,
  }), "pk-dialog--wide");
  const url = `/api/pbs/${enc(srv.id)}/datastores/${enc(store)}/namespaces`;
  let list = [];
  const depth = (ns) => (ns ? ns.split("/").length : 0);
  const draw = (r) => {
    const body = qs("[data-body]", dlg);
    const add = qs("[data-new]", dlg);
    if (add) add.hidden = !r.mounted;
    if (!r.mounted) { body.innerHTML = callout("yellow", "Platte nicht eingehängt", "Die Namespaces stehen auf der Platte. Zum Ansehen und Anlegen den Datastore zuerst einhängen."); return; }
    list = r.namespaces;
    redraw(body, (r.unknown?.length ? callout("yellow", "Nicht alles erreichbar – Löschen gesperrt", `Was diese Quellen benutzen, fehlt in der Liste: ${r.unknown.map(esc).join("; ")}.`) : "") +
      tableWrap(th("Namespace") + th("Sicherungen", "pk-table__num") + th("Größe", "pk-table__num pk-col-800") + th("Benutzt von") + (admin ? srvActTh() : ""), list.map((n) => {
        const dp = depth(n.ns);
        const name = n.ns ? n.ns.split("/").pop() : "Wurzel";
        const quiet = n.ns && !n.deletable && !n.snapshots && !n.uses.length; // the reason is not visible otherwise
        return `<tr><td class="pk-break--any"><div class="pb-ns pb-ns-${Math.min(6, Math.max(0, dp - 1))}">${n.ns ? `<span class="pk-mono">${esc(name)}</span>` : "<b>Wurzel</b>"}${dp > 1 ? `<small class="pk-mono">${esc(n.ns)}</small>` : ""}</div></td>
          <td data-label="Sicherungen" class="pk-table__num">${n.snapshots ? `${int(n.snapshots)}<small>${int(n.groups)} ${n.groups === 1 ? "Gast/Server" : "Gäste/Server"}</small>` : NONE}<small class="pk-alt-800">${n.size ? fmtBytes(n.size) : ""}</small></td>
          <td data-label="Größe" class="pk-table__num pk-col-800">${n.size ? fmtBytes(n.size) : NONE}</td>
          <td data-label="Benutzt von" class="pk-break--any">${n.uses.length ? n.uses.map((u) => `<span class="pb-line">${esc(u.label)}</span>`).join("") : '<span class="pk-muted">nichts</span>'}${quiet ? `<small>${esc(n.reason)}</small>` : ""}</td>
          ${admin ? `<td class="pk-table__act">${n.ns ? srvRowBtn("trash", n.deletable ? `Namespace ${n.ns} löschen` : `${n.ns}: ${n.reason}`, `data-del="${esc(n.ns)}" ${n.deletable ? "" : "disabled"}`, true) : ""}</td>` : ""}</tr>`;
      }).join("")) +
      `<p class="pk-help"><b class="pb-inline">Sicherungen</b> und <b class="pb-inline">Größe</b> zählen nur, was direkt in diesem Namespace liegt; die Größe ist die Summe der Sicherungen vor Deduplizierung. Löschen lässt sich nur ein Namespace, der leer ist (auch darunter) und den nichts benutzt – Sicherungen werden hier nie gelöscht.</p>`);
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
    title: `Namespace in ${store} anlegen`, button: "Anlegen", cls: "",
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
  const st = { critical: ["Wird sehr bald voll", "red"], urgent: ["Wird in wenigen Wochen voll", "yellow"], soon: ["Wird in den nächsten Monaten voll", "yellow"], ok: ["Reicht noch lange", "green"], stable: ["Wächst nicht", "green"], unknown: ["Noch keine Prognose", ""] }[f.state] || ["", ""];
  const rows = [["Belegt", `${fmtBytes(f.used)} von ${fmtBytes(f.total)} (${pct(f.used, f.total)} %)`]];
  if (f.basis_days) rows.push(["Wachstum", `${perMonth(f.growth_day)} <span class="pk-muted pk-small">(gemessen über ${int(f.basis_days)} Tage)</span>`]);
  if (f.pct90_at && f.pct90_at * 1000 > Date.now()) rows.push(["90 % erreicht", new Date(f.pct90_at * 1000).toLocaleDateString("de-DE")]);
  if (f.full_at) rows.push(["Voll", esc(fcWhen(f).replace(/^voll ca\. /, "etwa "))]);
  if (f.removable) rows.push(["Messwerte", "nur an Tagen, an denen die Platte angesteckt war"]);
  const advice = d.advice || [];
  const dlg = openDialog(dialogHTML({
    title: `Platzprognose: ${d.name}`,
    body: `<div class="pk-actions">${st[0] ? pill(st[0], st[1]) : ""}<span class="pk-muted pk-break--any">${esc(srv.name)}</span></div>${fcChart(f)}${kv(rows)}
      ${advice.length ? `<h3 class="pk-panel__title">Was hilft</h3><ul class="pk-bullets">${advice.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
      <p class="pk-help">Die Prognose verlängert das Wachstum der letzten ${f.removable ? "sechs Monate" : "zwei Monate"} gerade weiter. Neue Server, eine geänderte Aufbewahrung oder eine Speicherfreigabe ändern sie; sie wird täglich neu berechnet.</p>`,
    foot: `${!f.removable && !s3Of(d) ? `<button class="pk-btn pk-btn--plain pb-foot-left" type="button" data-who>${icon("chart")} Wer belegt den Platz?</button>` : ""}<button class="pk-btn" type="button" data-pk-close>Schließen</button>`,
  }), "pk-dialog--wide");
  const who = qs("[data-who]", dlg);
  if (who) who.onclick = () => { dlg.close(); spaceDialog(srv, d.name); };
}

const retentionFields = (v = {}) => [
  { type: "html", wide: true, html: srvFormHead("Aufbewahrung", "Leer oder 0 = diese Regel nicht verwenden. Ganz leer = nichts wird automatisch gelöscht.") },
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
// The access is stored on the Backup Server after the first step; closing the dialog before the
// end takes it back.
function s3Wizard(srv, s3, stores, done) {
  const P = s3.providers;
  let prov = P[0], ep = null, submit = null;
  const d = openDialog(`<form method="dialog" novalidate>${dialogHTML({
    title: "Cloud-Speicher (S3) anbinden",
    body: `<p class="pk-muted">Ein Datastore im Bucket eines S3-Anbieters, als Kopie außer Haus. Der Backup-Server legt die Daten dort ab und hält einen lokalen Cache. Anbieter berechnen Speicher, Abrufe und teils Übertragung – die Kosten im Blick behalten.</p>${formError()}<div class="pk-stack" data-step></div>`,
    foot: `<span class="pb-foot-left" data-back-slot></span><button class="pk-btn pk-btn--plain" type="button" data-pk-close>Abbrechen</button><button class="pk-btn" type="submit" data-next>Weiter</button>`,
  })}</form>`, "pk-dialog--wide");
  const form = qs("form", d), box = qs("[data-step]", d), next = qs("[data-next]", d), backSlot = qs("[data-back-slot]", d);
  const forget = async (x) => { try { await DEL(`/api/pbs/${srv.id}/s3/${enc(x.id)}`); } catch (e) { /* stays listed */ } };
  d.addEventListener("close", () => { if (ep) { const x = ep; ep = null; forget(x); } });
  form.onsubmit = async (e) => {
    e.preventDefault();
    showErrors(d, null);
    try { await busy(next, () => submit(formValues(form))); } catch (err) { showErrors(d, err); }
  };

  const step1 = () => {
    backSlot.innerHTML = "";
    next.textContent = "Weiter";
    box.innerHTML = `${field({ name: "provider", type: "radio", label: "Anbieter", value: prov.id, options: P.map((p) => [p.id, p.name, ""]) })}
      <div data-help></div><div class="pk-form" data-pf></div>`;
    const fields = () => {
      qs("[data-help]", box).innerHTML = callout("", "", esc(prov.help));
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
    qsa('[name="provider"]', box).forEach((x) => x.onchange = () => { prov = P.find((p) => p.id === x.value); fields(); });
    submit = async (v) => {
      ep = await POST(`/api/pbs/${srv.id}/s3`, { ...v, port: Number(v.port) || 0 });
      step2();
    };
  };

  const step2 = () => {
    const fixed = stores.filter((x) => !x.removable && !s3Of(x));
    const free = s3.root_free;
    const freeHint = free >= 0 ? ` Auf der Systemplatte des Backup-Servers sind ${fmtBytes(free)} frei${free < 64 * 2 ** 30 ? " – das ist knapp; besser ein Verzeichnis auf einer eigenen Platte nehmen" : ""}.` : "";
    backSlot.innerHTML = `<button class="pk-btn pk-btn--plain" type="button" data-back>${icon("back")} Zurück</button>`;
    next.textContent = "Anlegen";
    box.innerHTML = `${callout("green", `Zugang ${ep.id} funktioniert`, ep.buckets.length ? `${ep.buckets.length} ${ep.buckets.length === 1 ? "Bucket" : "Buckets"} gefunden.` : esc(ep.list_error || "Keine Buckets gefunden – den Namen eintippen oder zuerst beim Anbieter einen anlegen."))}
      <div class="pk-form">
        ${ep.buckets.length ? field({ name: "bucket", label: "Bucket", type: "select", options: ep.buckets.map((b) => [b, b]) }) : field({ name: "bucket", label: "Bucket", mono: true, placeholder: "pbs-backup" })}
        ${field({ name: "name", label: "Name des Datastores", value: "cloud", mono: true, hint: "Steht im Bucket als Ordner – ein Bucket kann mehrere Datastores tragen." })}
        ${field({ name: "path", label: "Lokaler Cache", value: "/mnt/datastore/cloud-cache", mono: true, wide: true, hint: "Verzeichnis auf dem Backup-Server; empfohlen sind 64–128 GiB." + freeHint })}
        ${field({ name: "reuse", type: "checkbox", label: "Vorhandenen Cloud-Datastore übernehmen", wide: true, hint: "Nach einer Neuinstallation: gleicher Bucket und gleicher Name wie vorher, die Sicherungen darin bleiben." })}
        ${field({ type: "html", wide: true, html: srvFormHead("Aufbewahrung in der Cloud") })}
        ${field({ name: "keep_daily", label: "Täglich", type: "number", min: 0, value: 7 })}
        ${field({ name: "keep_weekly", label: "Wöchentlich", type: "number", min: 0, value: 4 })}
        ${field({ name: "keep_monthly", label: "Monatlich", type: "number", min: 0, value: 6 })}
        ${fixed.length ? `${field({ type: "html", wide: true, html: srvFormHead("Jede Nacht hineinkopieren") })}
        ${field({ name: "copy", type: "checkbox", label: "Kopierjob anlegen", value: true, wide: true })}
        ${field({ name: "source", label: "Aus Datastore", type: "select", options: fixed.map((x) => [x.name, x.name]) })}
        ${field({ name: "time", label: "Uhrzeit", value: "03:30", mono: true })}
        ${field({ name: "transfer_last", label: "Nur die neuesten (je Server)", type: "number", min: 0, value: 3, wide: true, hint: "Beim ersten Lauf nicht die ganze Geschichte hochladen; danach kommt jede neue Sicherung dazu. 0 = alle." })}` : ""}
      </div>`;
    const nm = qs('[name="name"]', box), pa = qs('[name="path"]', box);
    let pathEdited = false;
    pa.oninput = () => { pathEdited = true; };
    nm.oninput = () => { if (!pathEdited) pa.value = `/mnt/datastore/${nm.value}-cache`; };
    qs("[data-back]", backSlot).onclick = async () => { const old = ep; ep = null; showErrors(d, null); await forget(old); step1(); };
    submit = async (v) => {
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
    };
  };
  step1();
  focusFirst(d);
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
    title: `${store} mit Proxmox VE verbinden`, button: "Verbinden",
    text: `Danach kann Proxmox VE auf <b>${esc(srv.name)} / ${esc(store)}</b> sichern: Der Datastore steht bei den Sicherungsjobs als Ziel zur Auswahl. Die Appliance legt dafür auf dem Backup-Server einen eigenen Zugang an, der nur diesen Datastore benutzen darf.`,
    fields: [
      { type: "html", wide: true, html: srvFormHead("Eintragen in", "Je Proxmox VE: ganzer Cluster, nur ein Knoten (ein einzelner Host) oder gar nicht.") },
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
    title: "Datastore anlegen",
    text: `Auf <b>${esc(srv.name)}</b>.`,
    fields: [
      { name: "kind", type: "radio", label: "Wo sollen die Sicherungen liegen?", value: "disk", options: [
        ["disk", "Freie Platte", "Eine leere (virtuelle) Platte wird formatiert."],
        ["share", "NFS/SMB-Freigabe", "Auf einer unter „NFS & SMB“ eingerichteten Freigabe."],
        ["path", "Verzeichnis", "Ein Pfad auf einem vorhandenen Dateisystem."]] },
      { name: "name", label: "Name", required: true, placeholder: "backup", mono: true, hint: "Buchstaben, Ziffern, - und _" },
      { name: "disk", label: "Platte", type: "select", options: [["", "Wird geladen …"]] },
      { name: "fs", label: "Dateisystem", type: "select", value: "ext4", options: [["ext4", "ext4"], ["xfs", "XFS"]] },
      { name: "share_id", label: "Freigabe", type: "select", options: [["", "Wird geladen …"]] },
      { name: "path", label: "Pfad", placeholder: "/srv/backup", mono: true },
      { name: "gc_schedule", label: "Speicher freigeben um", value: "daily", mono: true, hint: "Garbage Collection, z. B. daily oder sun 06:00" },
      { name: "verify_schedule", label: "Prüfen um", value: "sat 04:00", mono: true, hint: "Leer = nicht automatisch prüfen" },
      ...retentionFields({ "keep-last": 3, "keep-daily": 14, "keep-weekly": 8, "keep-monthly": 12 }),
      ...(state.clusters.length && can("admin") ? [
        { type: "html", wide: true, html: srvFormHead("Gleich in Proxmox VE eintragen", `Danach steht der Datastore dort bei den Sicherungsjobs als Ziel zur Auswahl.${state.clusters.length > 1 ? " " + SHARED_NS_HINT : ""}`) },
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
    openDialog(dialogHTML({ title: `${store} vergrößern`, body: `<p>${esc(p.problem)}</p>`, foot: `<button class="pk-btn" type="button" data-pk-close>Schließen</button>` }));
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
  const rows = [["Virtuelle Platte", `${esc(p.drive)} der VM ${int(p.vmid)} „${esc(p.vm_name)}“ · ${esc(p.cluster_name)} / ${esc(p.node)}`],
    ["Größe jetzt", `${cur} GiB${p.fs_size ? ` · Datastore ${fmtBytes(p.fs_size)} (${esc(p.fs)} auf ${esc(p.device)})` : ""}`],
    ["Frei auf " + p.storage, fmtBytes(p.free)]];
  formDialog({ title: `${store} vergrößern`, button: p.pending ? "Nachziehen" : "Vergrößern",
    text: `Die Appliance vergrößert die virtuelle Platte in Proxmox VE und danach Partition und Dateisystem auf ${esc(srv.name)} – im laufenden Betrieb, Sicherungen laufen weiter. Verkleinern geht nicht.`,
    fields: [
      { type: "html", wide: true, html: kv(rows) +
        (p.pending ? callout("yellow", "Die Platte ist schon größer als der Datastore", `Die Platte hat ${cur} GiB, der Datastore erst ${fmtBytes(p.fs_size)} – mit ${cur} GiB holt die Appliance Partition und Dateisystem nach.`) : "") },
      { name: "size_gib", label: "Neue Größe der Platte (GiB)", type: "number", min: p.pending ? cur : cur + 1, max, value: p.pending ? cur : step(1.25), required: true,
        hint: `Bisher ${cur} GiB, höchstens ${max} GiB.` },
      { type: "html", name: "quick", wide: true, html: `<span class="pk-label">Schnellwahl</span><div class="pk-actions">${quick.map(([l, n]) => `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-q="${n}">${l} · ${n} GiB</button>`).join("")}</div>` },
    ],
    onMount: (d) => qsa("[data-q]", d).forEach((b) => b.onclick = () => {
      const inp = qs('[name="size_gib"]', d);
      inp.value = b.dataset.q;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    }),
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
    const rows = x.damaged.map((b) => `<li><b class="pb-inline">${esc(b.type.toUpperCase())} ${esc(b.id)}${b.name ? " " + esc(b.name) : ""}</b> – ${b.time ? "Stand vom " + fmtTime(b.time, true) : "alle Stände"}${b.error ? `<br><span class="pk-mono pk-small pk-break--any">${esc(b.error)}</span>` : ""}</li>`).join("");
    return callout("red", `Prüfung von ${d.name}: ${x.damaged.length} ${x.damaged.length === 1 ? "Sicherung ist" : "Sicherungen sind"} beschädigt`,
      `Aus diesen Ständen lässt sich nicht verlässlich wiederherstellen. Bei der nächsten Sicherung schickt Proxmox VE die fehlenden Daten neu – am besten die betroffenen Server jetzt sichern. Treten immer wieder neue Schäden auf, die Festplatten des Backup-Servers prüfen.<ul class="pk-bullets">${rows}</ul>`,
      `<a class="pk-btn pk-btn--plain pk-btn--small" href="/sicherungen" data-go>${icon("download")} Server sichern</a>`);
  }).join("");
}

// checkLine says how the last verification of a datastore went.
function checkLine(d) {
  const x = d.last_check;
  if (x && x.state === "damaged") {
    const list = x.damaged.map((b) => `${b.type.toUpperCase()} ${b.id}${b.name ? " " + b.name : ""}${b.time ? " vom " + fmtTime(b.time, true) : " (alle Stände)"}`).join("\n");
    return `<small class="pb-bad" data-pk-tip="${esc(list)}">${icon("warn")} ${x.damaged.length} beschädigt (${esc(fmtAgo(x.end))})</small>`;
  }
  if (x) return `<small${x.vanished.length ? ` data-pk-tip="${esc(x.vanished.join("\n"))}"` : ""}>zuletzt ohne Befund · ${x.vanished.length} ${x.vanished.length === 1 ? "Stand" : "Stände"} währenddessen aufgeräumt</small>`;
  const j = d.verify;
  if (j && j["last-run-endtime"]) return `<small>zuletzt ${j["last-run-state"] === "OK" ? "OK" : `<span class="pb-bad">${esc(j["last-run-state"] || "")}</span>`} · ${esc(fmtAgo(j["last-run-endtime"]))}</small>`;
  return "";
}

function datastoreSettings(srv, d, done) {
  formDialog({
    title: `${d.name}: Aufbewahrung & Zeitpläne`,
    fields: [
      { name: "comment", label: "Beschreibung", value: d.comment, wide: true },
      { name: "gc_schedule", label: "Speicher freigeben um", value: d.gc_schedule, mono: true, hint: "Leer = nie automatisch" },
      { name: "verify_schedule", label: "Prüfen um", value: d.verify?.schedule || "", mono: true, hint: "Leer = nie automatisch" },
      ...retentionFields(d.prune || { schedule: "daily" }),
    ],
    extra: `<div class="pk-stack" data-pp><div class="pk-actions"><span class="pb-grow">${srvFormHead("Vorschau", "Was das Aufräumen mit diesen Werten behalten würde – der Backup-Server rechnet es durch, gelöscht wird nichts.")}</span>
      <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-pp-run>${icon("eye")} Vorschau berechnen</button></div><div class="pk-stack" data-pp-out></div></div>`,
    onMount: (dlg) => prunePreview(dlg, srv, d.name),
    submit: async (v) => { await PUT(`/api/pbs/${srv.id}/datastores/${enc(d.name)}`, v); toast("Gespeichert."); done(); },
  });
}

// prunePreview fills the preview of a datastore dialog: per guest which backups the cleanup
// with the entered retention would keep (green), delete (red, the higher mark) or leave
// protected (blue). Once shown, it follows changes of the numbers.
function prunePreview(dlg, srv, store) {
  const out = qs("[data-pp-out]", dlg), btn = qs("[data-pp-run]", dlg), form = qs("form", dlg);
  let shown = false, seq = 0, timer = null;
  const word = (it) => (it.protected ? "geschützt" : it.keep ? "bleibt" : "wird gelöscht");
  const calc = async () => {
    const v = formValues(form);
    const body = Object.fromEntries(["keep_last", "keep_daily", "keep_weekly", "keep_monthly", "keep_yearly"].map((k) => [k, +v[k] || 0]));
    const my = ++seq;
    btn.disabled = true;
    out.innerHTML = srvLoading("Der Backup-Server rechnet …");
    let r;
    try { r = await POST(`/api/pbs/${srv.id}/datastores/${enc(store)}/prune-preview`, body); }
    catch (e) { if (my === seq) { out.innerHTML = callout("red", "Vorschau nicht möglich", esc(e.message)); btn.disabled = false; } return; }
    if (my !== seq) return;
    btn.disabled = false;
    shown = true;
    const none = !Object.values(body).some((x) => x > 0);
    const head = r.remove
      ? `<p><b class="pb-inline">${int(r.keep + r.protected)}</b> bleiben · <b class="pb-inline pb-bad">${int(r.remove)}</b> ${r.remove === 1 ? "würde" : "würden"} gelöscht${r.protected ? ` · ${int(r.protected)} geschützt` : ""}</p>
        <p class="pk-help">In den gelöschten Ständen stecken ${fmtBytes(r.remove_bytes)}. Frei wird davon nur, was keine andere Sicherung mehr nutzt – beim nächsten „Speicher freigeben“.</p>`
      : callout("green", none ? "Ohne Regel wird nichts gelöscht" : "Mit diesen Werten wird nichts gelöscht", none ? "Alle Stände bleiben, der Datastore wächst weiter." : `Alle ${int(r.keep + r.protected)} Stände bleiben.`);
    const list = r.groups.slice(0, 40);
    out.innerHTML = head +
      (r.errors.length ? callout("yellow", "Nicht alles ließ sich durchrechnen", esc(r.errors.join(" · "))) : "") +
      (r.remove ? `<ul class="pk-list pb-pplist">${list.map((g) => `<li><span class="pb-grow pk-break--any"><b>${g.type === "ct" ? "CT" : esc(g.type.toUpperCase())} ${esc(g.bid)}</b> ${esc(g.name || "")}
          <small>${g.ns ? `Namespace ${esc(g.ns)} · ` : ""}${int(g.keep + g.protected)} bleiben${g.remove ? ` · <span class="pb-bad">${int(g.remove)} weg</span>` : ""}</small></span>
        <span class="pk-history pb-ppstrip" role="img" aria-label="${int(g.keep + g.protected)} bleiben, ${int(g.remove)} weg">${g.items.map((it) => `<span class="${it.protected ? "blue" : it.keep ? "green" : "red"}" data-pk-tip="${esc(`${fmtTime(it.time, true)} – ${word(it)}`)}"></span>`).join("")}</span></li>`).join("")}</ul>
        ${r.groups.length > list.length ? `<p class="pk-muted pk-small">… und ${r.groups.length - list.length} weitere</p>` : ""}
        <ul class="pk-legend"><li style="--pk-series:var(--pk-green)">bleibt</li><li style="--pk-series:var(--pk-red)">wird gelöscht</li><li style="--pk-series:var(--pk-blue)">geschützt</li><li class="pb-nomark">neueste links</li></ul>` : "");
  };
  btn.onclick = calc;
  // after the first preview: follow the numbers
  form.addEventListener("input", (e) => {
    if (!shown || !/^keep_/.test(e.target.name || "")) return;
    clearTimeout(timer);
    timer = setTimeout(calc, 600);
  });
}

// datastoreDelete asks before a datastore goes; with its backups only after its name and the password.
async function datastoreDelete(srv, name, done, links = []) {
  const pveText = links.length
    ? ` Proxmox VE verliert den Zugang: ${links.length > 1 ? "die Speicher" : "der Speicher"} ${links.map((x) => x.storage + (state.clusters.length > 1 ? ` (${x.cluster_name})` : "")).join(", ")} ${links.length > 1 ? "werden" : "wird"} dort ausgetragen.`
    : " Zugänge von Proxmox VE auf diesen Datastore nimmt die Appliance zurück.";
  const d = openDialog(`<form method="dialog" novalidate>${dialogHTML({
    title: `Datastore ${name} entfernen?`,
    body: `<p>${esc("Standard: Der Backup-Server vergisst den Datastore, die Dateien bleiben liegen und lassen sich später wieder einbinden." + pveText)}</p>${formError()}
      ${field({ name: "destroy", type: "checkbox", label: "Auch alle Sicherungen darin löschen", hint: "Kann nicht rückgängig gemacht werden." })}
      ${field({ name: "confirm", label: "Zur Bestätigung den Namen eintippen", mono: true, required: true })}
      ${field({ name: "pw", label: "Und dein Passwort", type: "password", autocomplete: "current-password", required: true })}`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Abbrechen</button><button class="pk-btn pk-btn--red" type="submit" data-ok>Entfernen</button>`,
  })}</form>`);
  const cb = qs('[name="destroy"]', d);
  const show = () => { qs('[data-field="confirm"]', d).hidden = !cb.checked; qs('[data-field="pw"]', d).hidden = !cb.checked; };
  cb.onchange = show; show();
  qs(".pk-dialog__foot [data-pk-close]", d).focus();
  qs("form", d).onsubmit = async (e) => {
    e.preventDefault();
    showErrors(d, null);
    let hdr;
    if (cb.checked) {
      if (qs('[name="confirm"]', d).value !== name) { showErrors(d, { fields: { confirm: "Name stimmt nicht." } }); return; }
      // the backups go too: only with the password (a wrong one keeps the dialog open)
      try { hdr = confirmHeader((await busy(qs("[data-ok]", d), () => POST("/api/account/confirm", { password: qs('[name="pw"]', d).value }))).token); }
      catch (e2) { showErrors(d, { fields: { pw: e2.message } }); qs('[name="pw"]', d).select(); return; }
    }
    d.close();
    await run(null, async () => {
      const r = await DEL(`/api/pbs/${srv.id}/datastores/${enc(name)}${cb.checked ? "?destroy=1" : ""}`, hdr);
      if (r && r.problems && r.problems.length) toastErr(new Error(`Datastore entfernt, aber nicht alles erledigt: ${r.problems.join("; ")}`));
      done();
    }, "Datastore entfernt.");
  };
}

// snapshotsDialog lists the backups of a datastore; they can be protected and deleted.
async function snapshotsDialog(srv, store) {
  const d = openDialog(dialogHTML({
    title: `Sicherungen in ${store}`,
    body: `<div class="pk-actions"><span class="pb-grow pk-muted pk-break--any">${esc(srv.name)}</span>${searchBox("data-filter", "", "Filtern: ID, Typ …")}</div><div class="pk-stack" data-body>${srvLoading()}</div>`,
    foot: `<span class="pk-muted pk-small pb-foot-left" data-count></span><span data-delgroup></span><button class="pk-btn" type="button" data-pk-close>Schließen</button>`,
  }), "pk-dialog--wide");
  let snaps = [];
  const body = qs("[data-body]", d), filter = qs("[data-filter]", d);
  const sid = (s) => `${esc(s["backup-type"])}|${esc(s["backup-id"])}|${int(s["backup-time"])}|${esc(s.ns || "")}`;
  const draw = () => {
    const f = filter.value.trim().toLowerCase();
    const list = snaps.filter((s) => !f || `${s["backup-type"]}/${s["backup-id"]} ${s.ns || ""} ${s.comment || ""}`.toLowerCase().includes(f));
    qs("[data-count]", d).textContent = `${list.length} von ${snaps.length} Sicherungen`;
    // filtered down to one guest: offer to delete all of its backups
    const groups = [...new Set(list.map((s) => s["backup-type"] + "/" + s["backup-id"]))];
    const one = f && groups.length === 1 && can("admin") && groups[0].match(/^(vm|ct)\/(\d+)$/);
    qs("[data-delgroup]", d).innerHTML = one ? `<button class="pk-btn pk-btn--delete" type="button">${icon("trash")} Alle Sicherungen von ${esc(one[1].toUpperCase())} ${esc(one[2])} …</button>` : "";
    if (one) qs("[data-delgroup] button", d).onclick = () => deleteGuestDialog(one[1], one[2], (list[0] || {}).comment || "", async () => {
      snaps = (await GET(`/api/pbs/${srv.id}/datastores/${enc(store)}/snapshots`)).snapshots; draw();
    });
    const what = (s) => `${s["backup-type"]}/${s["backup-id"]} vom ${fmtTime(s["backup-time"], true)}`;
    redraw(body, list.length ? `<div class="pb-scroll">${tableWrap(sortTh("Gast") + sortTh("Zeitpunkt") + sortTh("Größe", "pk-table__num pk-col-800") + th("Geprüft") + srvActTh(),
      list.slice(0, 500).map((s) => `<tr><td class="pk-break--any"><span class="pk-tag pk-mono">${esc(s["backup-type"])}</span> <b>${esc(s["backup-id"])}</b>${s.comment ? `<small>${esc(s.comment)}</small>` : ""}${s.ns ? `<small>Namespace ${esc(s.ns)}</small>` : ""}</td>
        <td data-label="Zeitpunkt" class="pk-nowrap" data-value="${int(s["backup-time"])}">${fmtTime(s["backup-time"], true)}<small class="pk-alt-800">${fmtBytes(s.size)}</small></td><td class="pk-table__num pk-col-800" data-label="Größe" data-value="${int(s.size)}">${fmtBytes(s.size)}</td>
        <td data-label="Geprüft"><span class="pk-actions pb-sv-tags">${s.verification ? (s.verification.state === "ok" ? pill("OK", "green") : pill("Fehler", "red")) : '<span class="pk-muted">nein</span>'}${s.protected ? `<span class="pk-tag" data-pk-tip="${s.auto_protected ? "Von der Appliance geschützt (Monats- oder Jahresstand)" : "Geschützt: wird weder aufgeräumt noch gelöscht"}">${icon("shield")}${s.auto_protected ? "auto-geschützt" : "geschützt"}</span>` : ""}${keyPill(s.fingerprint)}</span></td>
        <td class="pk-table__act">${srvRowBtn("shield", s.protected ? `Schutz von ${what(s)} aufheben` : `${what(s)} schützen`, `aria-pressed="${s.protected ? "true" : "false"}" data-prot="${sid(s)}"`)}${srvRowBtn("trash", s.protected ? `${what(s)} ist geschützt und lässt sich nicht löschen` : `${what(s)} löschen`, `data-del="${sid(s)}" ${s.protected ? "disabled" : ""}`, true)}</td></tr>`).join(""), "", 'data-table="snaps"')}</div>`
      : empty(snaps.length ? "Keine Treffer" : "Keine Sicherungen", snaps.length ? "Such nach etwas anderem." : "In diesem Datastore liegt noch keine Sicherung.", "", snaps.length ? "search" : "archive"));
    qsa("[data-prot]", body).forEach((b) => b.onclick = async () => {
      const [t, id, time, ns] = b.dataset.prot.split("|");
      const sn = snaps.find((s) => s["backup-type"] === t && s["backup-id"] === id && s["backup-time"] === +time && (s.ns || "") === ns);
      const on = !sn.protected;
      if (!on && !(await confirmDialog({ title: `Schutz von ${t}/${id} vom ${fmtTime(+time, true)} aufheben?`, tone: "", button: "Schutz aufheben",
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
  // the filter is no input to keep: closing the dialog does not ask for it
  filter.addEventListener("input", (e) => { e.stopPropagation(); draw(); });
  try { snaps = (await GET(`/api/pbs/${srv.id}/datastores/${enc(store)}/snapshots`)).snapshots; draw(); }
  catch (e) { body.innerHTML = callout("red", "Nicht geladen", esc(e.message)); }
}

// ---------- Kopierjobs ----------
const srvTrafficShown = new Map(); // server → the last bandwidth panel, shown again while it reloads
PAGES["/kopierjobs"] = async (el, token) => {
  await loadConn();
  if (token !== pageToken) return;
  if (!state.servers.length) return noServer(el, "Kopierjobs");
  // Links to one server (?server=…) jump to its block.
  const focus = new URLSearchParams(location.search).get("server");
  let jumped = false;
  const row = (r, j) => {
    const remotes = Object.fromEntries((r.remotes || []).map((x) => [x.name, x]));
    const rot = j.id.startsWith("pk95r-"), rem = j.remote ? remotes[j.remote] : null, name = j.comment || j.id;
    const plan = `${esc(j.schedule || (j["run-on-mount"] ? "beim Anstecken" : "von Hand"))}${j["next-run"] ? `<small>nächster: ${fmtTime(j["next-run"])}</small>` : ""}${(r.windows || {})[j.id] ? `<small>spätestens fertig um ${esc(r.windows[j.id])}</small>` : ""}${j["rate-in"] ? `<small>höchstens ${esc(rateLabel(j["rate-in"]))}</small>` : ""}`;
    const runningNow = j["last-run-upid"] && !j["last-run-endtime"];
    return `<tr>
      <td class="pk-break--any" data-value="${esc(name)}"><b>${esc(name)}</b>${rot ? ' <span class="pk-tag">Wechselplatte</span>' : ""}<small class="pk-mono">${esc(j.id)}</small><small class="pk-alt-800">Von: ${j.remote ? `${esc(rem ? (rem.comment || "").replace("PK95 ProxBackup: ", "") || rem.host : j.remote)} / ` : ""}${esc(j["remote-store"])}</small><span class="pk-alt-1280"><small>Zeitplan: ${plan}</small></span></td>
      <td data-label="Von" class="pk-break--any pb-minw pk-col-800">${j.remote ? `${esc(rem ? (rem.comment || "").replace("PK95 ProxBackup: ", "") || rem.host : j.remote)} / ` : ""}<b>${esc(j["remote-store"])}</b></td>
      <td data-label="Nach" class="pk-break--any pb-minw"><b>${esc(j.store)}</b>${j["transfer-last"] ? `<small>${esc(transferText(j["transfer-last"]))}</small>` : ""}</td>
      <td data-label="Zeitplan" class="pk-col-1280">${plan}</td>
      <td data-label="Letzter Lauf" data-value="${runningNow ? 9e9 : int(j["last-run-endtime"])}">${runningNow ? pill("Wird ausgeführt", "blue", false, true) : j["last-run-endtime"] ? `${taskPill({ endtime: 1, status: j["last-run-state"] })}<small class="pk-nowrap">${fmtTime(j["last-run-endtime"])}</small>` : '<span class="pk-muted">nie</span>'}</td>
      <td class="pk-table__act">${j["last-run-upid"] ? srvRowBtn("terminal", `Protokoll von ${name}`, `data-log="${esc(j["last-run-upid"])}"`) : ""}${srvRowBtn("play", `${name} jetzt ausführen`, `data-run="${esc(j.id)}"`)}${rot ? "" : srvRowBtn("pencil", `${name} bearbeiten`, `data-edit="${esc(j.id)}"`) + srvRowBtn("trash", `${name} löschen`, `data-del="${esc(j.id)}"`, true)}</td></tr>`;
  };
  const section = ({ srv, r, err }) => {
    if (err) return `<div class="pk-stack pb-srv" data-srv="${esc(srv.id)}">${panel(srv.name, callout("red", "Nicht erreichbar", esc(err)))}</div>`;
    const jobs = r.jobs || [];
    const add = (attr) => `<button class="pk-btn${attr === "data-add" ? " pk-btn--small" : ""}" type="button" ${attr}>${icon("plus")} Kopierjob anlegen</button>`;
    return `<div class="pk-stack pb-srv" data-srv="${esc(srv.id)}">` +
      (jobs.length ? panel(srv.name, tableWrap(sortTh("Job") + th("Von", "pk-col-800") + th("Nach") + th("Zeitplan", "pk-col-1280") + sortTh("Letzter Lauf") + srvActTh(), jobs.map((j) => row(r, j)).join(""), "", `data-table="sync-${esc(srv.id)}"`),
        { flush: true, count: "holt die Kopien zu sich", actions: add("data-add") })
        : panel(srv.name, empty("Noch kein Kopierjob", "Zum Beispiel: Diese Appliance holt jede Nacht eine Kopie vom PBS im Büro – oder umgekehrt.", add("data-add2"), "sync"), { count: "holt die Kopien zu sich" })) +
      `<section class="pk-panel pk-panel--flush" data-traffic>${srvTrafficShown.get(srv.id) || `<div class="pk-pad">${srvLoading()}</div>`}</section></div>`;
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
    keepView(el, () => {
      el.innerHTML = pageHead("Kopierjobs", "Kopien zwischen Datastores, auch von einem anderen Backup-Server (z. B. Außer-Haus-Kopie). Ein Kopierjob läuft immer auf dem Ziel: Er holt die Sicherungen zu sich.") +
        all.map(section).join("");
    });
    all.forEach((x) => { const box = qs(`[data-srv="${CSS.escape(x.srv.id)}"]`, el); if (box && !x.err) bind(box, x); });
    if (!jumped && focus && all.length > 1) {
      jumped = true;
      const t = qs(`[data-srv="${CSS.escape(focus)}"]`, el);
      if (t) t.scrollIntoView({ block: "start" });
    }
  };
  el.innerHTML = pageHead("Kopierjobs") + loadingPanel();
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

// trafficPanel fills the panel of the bandwidth limits of a Backup Server.
async function trafficPanel(box, srv) {
  if (!box) return;
  let r;
  try { r = await GET(`/api/pbs/${srv.id}/traffic`); } catch (e) { box.remove(); return; }
  if (!box.isConnected) return;
  const all = (n) => (n || []).every((x) => x === "0.0.0.0/0" || x === "::/0");
  box.innerHTML = `<div class="pk-panel__head"><h2 class="pk-panel__title">Bandbreite <span class="pk-muted">· ${esc(srv.name)}</span></h2><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-tcadd>${icon("plus")} Begrenzen</button></div>
    <p class="pk-pad pk-muted pb-intro">Damit tagsüber Leitung und Platten frei bleiben: Grenzen für alles, was dieser Backup-Server empfängt (Sicherungen von Proxmox VE, Kopien, die er holt) oder sendet (Kopien, die andere bei ihm abholen, Wiederherstellungen) – zu festen Zeiten oder immer, für alle oder bestimmte Adressen.</p>
    ${r.rules.length ? tableWrap(th("Wann") + th("Für") + th("Empfangen") + th("Senden") + srvActTh(), r.rules.map((x) => `<tr>
        <td class="pk-break--any"><b>${esc(tcWhen(x))}</b>${x.comment ? `<small>${esc(x.comment)}</small>` : ""}</td>
        <td data-label="Für" class="pk-break">${all(x.network) ? "alle Adressen" : `<span class="pk-mono">${(x.network || []).map(esc).join(", ")}</span>`}</td>
        <td data-label="Empfangen">${x["rate-in"] ? "höchstens " + esc(rateLabel(x["rate-in"])) : '<span class="pk-muted">unbegrenzt</span>'}</td>
        <td data-label="Senden">${x["rate-out"] ? "höchstens " + esc(rateLabel(x["rate-out"])) : '<span class="pk-muted">unbegrenzt</span>'}</td>
        <td class="pk-table__act">${srvRowBtn("pencil", `Regel ${x.name} bearbeiten`, `data-tcedit="${esc(x.name)}"`)}${srvRowBtn("trash", `Regel ${x.name} entfernen`, `data-tcdel="${esc(x.name)}"`, true)}</td></tr>`).join(""))
      : `<p class="pk-pad">Keine Grenze – alles läuft so schnell wie möglich.</p>`}`;
  srvTrafficShown.set(srv.id, box.innerHTML);
  const reload = () => trafficPanel(box, srv);
  qs("[data-tcadd]", box).onclick = () => trafficForm(srv, null, reload);
  qsa("[data-tcedit]", box).forEach((b) => b.onclick = () => trafficForm(srv, r.rules.find((x) => x.name === b.dataset.tcedit), reload));
  qsa("[data-tcdel]", box).forEach((b) => b.onclick = async () => {
    if (await confirmDialog({ title: `Grenze ${b.dataset.tcdel} entfernen?`, text: "Danach läuft dieser Verkehr wieder ohne Begrenzung.", button: "Entfernen" }))
      run(b, async () => { await DEL(`/api/pbs/${srv.id}/traffic/${enc(b.dataset.tcdel)}`); reload(); }, "Entfernt.");
  });
}

function trafficForm(srv, rule, done) {
  const tf = (rule?.timeframe || [])[0] || "";
  const [days, span] = tf ? tf.split(" ") : [rule ? "always" : "mon..fri", "07:00-19:00"];
  const [from, to] = (span || "07:00-19:00").split("-");
  const all = !rule || (rule.network || []).every((x) => x === "0.0.0.0/0" || x === "::/0");
  formDialog({
    title: rule ? "Bandbreite ändern" : "Bandbreite begrenzen",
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
    title: edit ? "Kopierjob bearbeiten" : "Kopierjob anlegen",
    text: `Ziel-Server: <b>${esc(srv.name)}</b> – die Kopie wird dorthin geholt.`,
    fields: [
      { name: "source_server", label: "Quelle: Backup-Server", type: "select", value: srcServer, options: state.servers.map((s) => [s.id, s.name]) },
      { name: "source_store", label: "Quelle: Datastore", type: "select", options: [["", "Wird geladen …"]] },
      { type: "html", name: "conn_head", wide: true, html: `<div class="pk-stack" data-conn-head>${srvFormHead("Verbindung zwischen den Servern", `${esc(srv.name)} holt die Sicherungen bei <b class="pb-inline" data-src-name></b> ab. Dafür muss ${esc(srv.name)} die Quelle über das Netzwerk erreichen: <b class="pb-inline">TCP-Port 8007 vom Ziel zur Quelle</b> – auch durch Firewall, Router oder VPN. Die Appliance legt auf der Quelle einen eigenen Zugang an, der nur lesen darf.`)}</div>` },
      { name: "source_host", label: "Adresse der Quelle aus Sicht des Ziels", mono: true, wide: true, button: "Verbindung prüfen",
        hint: "IP oder Name, optional mit :Port – so, wie der Ziel-Server die Quelle erreicht (z. B. die öffentliche IP oder die VPN-Adresse)." },
      { type: "html", name: "conn_res", wide: true, html: `<div data-conn-res></div>` },
      { name: "store", label: "Ziel-Datastore", type: "select", options: [["", "Wird geladen …"]] },
      { name: "schedule", label: "Zeitplan", value: job?.schedule ?? "daily", mono: true, hint: "z. B. daily, 03:00, mon..fri 23:00 – leer = nur von Hand" },
      { name: "transfer_last", label: "Was kopieren?", type: "select", value: job?.["transfer-last"] || 0, options: TRANSFER_OPTIONS, hint: "Pro VM bzw. Container." },
      { name: "window_end", label: "Spätestens fertig um", value: job ? windows[job.id] || "" : "", mono: true, placeholder: "06:30",
        hint: "Läuft die Kopie dann noch, hält die Appliance sie an; der nächste Lauf setzt fort. Leer = ohne Grenze." },
      { name: "rate_in", label: "Bandbreite höchstens (MB/s)", type: "number", min: 0, value: job?.["rate-in"] ? rateMB(job["rate-in"]) : "", placeholder: "unbegrenzt",
        hint: "Schont die Leitung, z. B. 10 MB/s ≈ 80 Mbit/s." },
      { name: "comment", label: "Beschreibung", value: job?.comment || "", placeholder: "z. B. Kopie ins Büro" },
      { name: "remove_vanished", label: "Am Ziel löschen, was an der Quelle gelöscht wurde", type: "checkbox", value: job?.["remove-vanished"], wide: true, hint: "Aus: Das Ziel behält auch ältere Sicherungen (eigene Aufbewahrung am Ziel einstellen)." },
    ],
    extraButtons: `<button class="pk-btn pk-btn--plain" type="button" data-add-src>${icon("plus")} Backup-Server verbinden</button>`,
    onMount: async (d) => {
      const fill = (sel, sid, value) => fillStores(sel, sid, { value });
      const ss = qs('[name="source_server"]', d), host = qs('[name="source_host"]', d), res = qs("[data-conn-res]", d);
      const showConn = () => {
        const other = ss.value !== srv.id;
        qs('[data-field="conn_head"]', d).hidden = !other;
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
          : callout("red", `${srv.name} erreicht ${src} nicht`, `${esc(r.hint || "")}${r.error ? `<br><span class="pk-mono pk-small pk-break--any">${esc(r.error)}</span>` : ""}`);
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
