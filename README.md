# PK95 ProxBackup

[![Release](https://img.shields.io/github/v/release/PhilippKuhlmann/pk95proxbackup?label=Version)](https://github.com/PhilippKuhlmann/pk95proxbackup/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/PhilippKuhlmann/pk95proxbackup/release.yml?label=Build)](https://github.com/PhilippKuhlmann/pk95proxbackup/actions)

**Die Backup-Appliance für Proxmox.** Eine Debian-13-VM mit Proxmox Backup Server und einer deutschen
Weboberfläche: Darüber richtest du die Sicherungen deiner Proxmox-VE-Umgebung ein, überwachst sie und holst sie
zurück, von der einzelnen Datei bis zum Neuaufbau nach einem Totalausfall.

Teil von PK95, mehr auf [pk95.de](https://pk95.de/produkte/proxbackup/).

![Übersicht: Probleme und Hinweise, letzte Sicherung, USB-Kopie und Restore-Test auf einen Blick](docs/screenshots/uebersicht.png)

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/PhilippKuhlmann/pk95proxbackup/main/install/proxmox.sh)"
```

In der Shell eines Proxmox-VE-Knotens ausführen. Das Skript legt die VM an, nach 5 bis 15 Minuten stehen Adresse
und Einrichtungscode im Terminal. Die Einzelheiten stehen unter [Installation](#installation).

## Was die Appliance kann

- **Sichern:** Sicherungsjobs in Proxmox VE anlegen und überwachen. Je Gast zeigt sie die Sicherungskette (Sicherung
  → Kopie außer Haus → USB-Platte → Restore-Test). Auch die Proxmox-VE-Hosts selbst werden gesichert.
- **Wiederherstellen:** ganze VMs und Container, einzelne Disks oder Dateien und Ordner (mit allen Versionen einer
  Datei). Nach einem Totalausfall holt die Notfall-Wiederherstellung alle Server in Stufen zurück.
- **Restore-Tests:** Sicherungen nach Zeitplan zurückspielen und abgeschottet starten. Der Test prüft die Dienste und
  räumt danach wieder auf.
- **Außer Haus:** Kopien auf einen zweiten Backup-Server, USB-Wechselplatten mit Wechselplan, Archiv-Platten und
  Cloud-Speicher (S3).
- **Schutz:** Verschlüsselung mit Papierschlüssel, Löschschutz gegen Erpressersoftware und Warnung bei auffälligen
  Sicherungen.
- **Überwachen:** Festplatten (SMART) und ZFS-Pools, Platzprognose und Updates der Backup-Server. Meldungen gehen per
  E-Mail, Telegram, ntfy, Gotify oder Webhook raus; Checkmk, Zabbix oder Prometheus fragen den Zustand über
  `/api/status` mit einem API-Token ab.
- **Dokumentieren:** Notfallhandbuch, Sicherungsnachweis und Monatsbericht zum Ausdrucken.

Die Appliance bringt einen eigenen Proxmox Backup Server mit oder verwaltet nur vorhandene Backup-Server. Sie ist ein
einziges Programm ohne weitere Abhängigkeiten. Alle Funktionen im Einzelnen beschreibt
**[docs/funktionen.md](docs/funktionen.md)**.

## Screenshots

<table>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/vms-und-container.png"><img src="docs/screenshots/vms-und-container.png" alt="VMs & Container"></a><br><b>VMs & Container</b><br>Sicherungskette je Gast, gemessene Wiederherstellungszeit und auffällige Sicherungen</td>
<td width="50%" valign="top"><a href="docs/screenshots/wiederherstellen.png"><img src="docs/screenshots/wiederherstellen.png" alt="Wiederherstellen"></a><br><b>Wiederherstellen</b><br>Stand wählen, dann Dateien, ganze VM oder einzelne Disk. Laufwerke erkennt die Appliance selbst.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/restore-test-plan.png"><img src="docs/screenshots/restore-test-plan.png" alt="Restore-Test planen"></a><br><b>Restore-Test planen</b><br>Welche Server, auf welchem Knoten, wann</td>
<td width="50%" valign="top"><a href="docs/screenshots/restore-test-ergebnis.png"><img src="docs/screenshots/restore-test-ergebnis.png" alt="Restore-Test-Ergebnis"></a><br><b>Restore-Test-Ergebnis</b><br>Je Server: Dauer, ob das System antwortet und wie es abgeschottet war</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/datastores.png"><img src="docs/screenshots/datastores.png" alt="Datastores"></a><br><b>Datastores</b><br>Belegung, Aufbewahrung, Zeitpläne und Platzprognose</td>
<td width="50%" valign="top"><a href="docs/screenshots/wechselplatten.png"><img src="docs/screenshots/wechselplatten.png" alt="Wechselplatten"></a><br><b>Wechselplatten</b><br>USB-Platten im Wechsel, mit Platzbedarf und Zustand</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/festplatten.png"><img src="docs/screenshots/festplatten.png" alt="Festplatten"></a><br><b>Festplatten</b><br>SMART-Werte und ZFS-Pools aller Backup-Server und Knoten</td>
<td width="50%" valign="top"><a href="docs/screenshots/zeitplan.png"><img src="docs/screenshots/zeitplan.png" alt="Zeitplan"></a><br><b>Zeitplan</b><br>Was wann läuft, mit Überschneidungen und Planvorschlag</td>
</tr>
</table>

<sub>Aufgenommen im Demo-Modus mit simulierten Servern (siehe [Entwicklung](#entwicklung)).</sub>

## Inhalt

- [Demo](#demo)
- [Voraussetzungen](#voraussetzungen)
- [Installation](#installation)
  - [Als VM auf Proxmox VE (empfohlen)](#als-vm-auf-proxmox-ve-empfohlen)
  - [Auf einer vorhandenen Debian-13-VM](#auf-einer-vorhandenen-debian-13-vm)
  - [Auf einem vorhandenen Proxmox Backup Server](#auf-einem-vorhandenen-proxmox-backup-server)
  - [Ohne eigenen Backup-Server](#ohne-eigenen-backup-server)
  - [Eigenen Backup-Server nachrüsten oder entfernen](#eigenen-backup-server-nachrüsten-oder-entfernen)
- [Ersteinrichtung](#ersteinrichtung)
- [Aktualisieren](#aktualisieren)
- [Fehlersuche](#fehlersuche)
- [Sicherheit](#sicherheit)
- [Entwicklung](#entwicklung)
- [Funktionen im Detail](docs/funktionen.md)

## Demo

Zum Ansehen ohne Proxmox und ohne VM:

```bash
docker run --rm -p 8080:8080 ghcr.io/philippkuhlmann/pk95proxbackup-demo:latest
```

Dann `http://localhost:8080` öffnen und mit Benutzer `demo`, Passwort `pk95-demo-2026` anmelden (die Anmeldeseite
zeigt beides). Zu sehen ist die Umgebung der Muster GmbH: ein Cluster mit zwei Knoten, der eigene Backup-Server, ein
zweiter in der Außenstelle, Wechselplatten, Restore-Tests und 90 Nächte Verlauf, dazu ein paar Probleme, wie sie im
Alltag vorkommen. Alle Zeiten sind relativ zum Start.

- **Nur lesen.** Ansehen, filtern, in Sicherungen blättern und Formulare öffnen geht wie sonst. Alles, was etwas
  speichert, ändert, startet, hochlädt oder verschickt, antwortet „In der Demo nicht möglich.“, auch über die API;
  ebenso das Herunterladen von Schlüsseln, der Konfiguration und von Dateien aus Sicherungen. Erlaubt sind An- und
  Abmelden und Vorschauen, die nur rechnen. Die Sperre nach Fehlversuchen bleibt an und zählt je Besucheradresse.
- **Nichts ist echt, nichts geht nach außen.** Proxmox VE, Backup-Server, GitHub und SSH sind Nachbildungen im
  Programm; jede andere Verbindung und jeder Prozess wird verweigert.
- **Bei jedem Start frisch**, in einem temporären Verzeichnis. `docker restart` setzt die Demo zurück.
- **Hinter einem HTTPS-Proxy:** Die Demo spricht HTTP auf Port 8080. Mit `-e PK95_TRUSTED_PROXIES=<Adresse oder Netz des
  Proxys>` gilt die Besucheradresse aus `X-Forwarded-For`; ohne die Variable wird der Header nicht gelesen, und alle
  Besucher zählen zusammen als der Proxy.

**Das Image ist nur die Demo, keine Appliance:** Es läuft immer im Demo-Modus und sichert nichts. Die echte Appliance
ist eine VM, siehe [Installation](#installation). Das normale Programm startet dieselbe Demo mit `PK95_DEMO=1`.

## Voraussetzungen

- Ein aktuelles **Proxmox VE** mit Zugang zur Shell eines Knotens (als root).
- Für die VM: 2 Kerne, 4 GB RAM und 32 GB Systemplatte mit eigenem Backup-Server; ohne eigenen Backup-Server
  reichen 2 GB RAM und 16 GB. Dazu Platz für die Sicherungen: eine zweite virtuelle Platte, eine NFS-/SMB-Freigabe
  oder USB-Platten.
- **Internetzugang** während der Installation: GitHub (Programm), `cloud.debian.org` (Debian-Image) und
  `download.proxmox.com` (Backup-Server bzw. Backup-Client).
- **amd64**. Auf arm64 läuft die Appliance nur ohne eigenen Backup-Server (Proxmox Backup Server gibt es nur für amd64).
- Im Netz erreichbar: die Appliance braucht Port 8006 der Proxmox-VE-Knoten und Port 8007 der Backup-Server,
  Proxmox VE braucht Port 8007 des Backup-Servers. Die Oberfläche läuft auf Port 443 (80 leitet um).
  Die vollständige Liste für die eigene Einrichtung zeigt **Verbindungen → Netzwerk & Ports**.

## Installation

### Als VM auf Proxmox VE (empfohlen)

In der Shell eines Proxmox-VE-Knotens (Weboberfläche → Knoten → Shell) als root:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/PhilippKuhlmann/pk95proxbackup/main/install/proxmox.sh)"
```

Das Skript fragt Schritt für Schritt, Enter übernimmt den Vorschlag in Klammern:

| Frage | Vorschlag | Hinweis |
|---|---|---|
| VM-ID, Hostname | nächste freie ID, `pk95-backup` | |
| Eigenen Backup-Server in der VM installieren? | `j` | `n` = nur vorhandene PBS verwalten, siehe [Ohne eigenen Backup-Server](#ohne-eigenen-backup-server) |
| CPU-Kerne, RAM, Systemplatte | 2 · 4096 MB · 32 GB | ohne eigenen Backup-Server 2048 MB · 16 GB |
| Datenplatte für Sicherungen | 0 = keine | z. B. `500` für 500 GB; Proxmox VE sichert diese Platte nicht mit (`backup=0`) |
| Speicher | `local-lvm` bzw. `local-zfs` | wo die Platten der VM liegen |
| Bridge, VLAN, IP | `vmbr0`, kein VLAN, `dhcp` | feste Adresse als `192.168.1.20/24`, dann Gateway und DNS |
| root-Passwort | – | für die Konsole der VM und die Oberfläche des Backup-Servers (Port 8007); leer = wird erzeugt und angezeigt |
| SSH-Schlüssel übernehmen | ja | die Schlüssel aus `/root/.ssh/authorized_keys` des Knotens |

Danach lädt das Skript das offizielle Debian-13-Cloud-Image (mit Prüfsumme), legt die VM an und startet sie. Beim
ersten Start installiert die VM den Backup-Server und die Appliance; das dauert 5 bis 15 Minuten. Am Ende stehen
**Adresse und Einrichtungscode** im Terminal:

```
Fertig! PK95 ProxBackup läuft in VM 260.

  Weboberfläche:     https://192.168.1.20
  Einrichtungscode:  ABCD-EFGH
```

Cloud-init braucht für das Startskript einen Speicher mit dem Inhalt „Snippets“. Gibt es keinen, bietet das Skript an,
ihn beim Speicher `local` einzuschalten.

**Ohne Rückfragen:** Umgebungsvariablen werden zu Vorschlägen; ohne Terminal läuft das Skript mit ihnen durch.

```bash
VMID=260 VM_HOSTNAME=pk95-backup IP=192.168.1.20/24 GW=192.168.1.1 DNS=192.168.1.1 DATA_DISK=500 \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/PhilippKuhlmann/pk95proxbackup/main/install/proxmox.sh)" </dev/null
```

Weitere Variablen: `LOCAL_PBS` (`j`/`n`), `CORES`, `MEMORY`, `DISK`, `STORAGE`, `BRIDGE`, `VLAN`, `ROOT_PASSWORD`,
`COPY_SSH_KEYS` (`0` = keine Schlüssel übernehmen), `SNIPPETS` (Speicher für das Startskript).

### Auf einer vorhandenen Debian-13-VM

Auf einer frischen Debian-13-Installation (trixie) als root:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/PhilippKuhlmann/pk95proxbackup/main/install/appliance.sh)"
```

Das Skript installiert Proxmox Backup Server (Repository `pbs-no-subscription`), die Werkzeuge für NFS/SMB, den
QEMU-Gast-Agenten und die Appliance als Dienst `pk95proxbackup`. Am Ende zeigt es Adresse und Einrichtungscode; der
Code steht auch auf der Konsole der VM und in `/var/lib/pk95proxbackup/setup-code`.

### Auf einem vorhandenen Proxmox Backup Server

Derselbe Befehl wie oben, direkt in der Shell des PBS. Der vorhandene Backup-Server bleibt, wie er ist; die Appliance
trägt ihn mit einem eigenen API-Token als „Diese Appliance“ ein. Die Oberfläche des PBS bleibt auf Port 8007, die
Appliance läuft auf Port 443.

### Ohne eigenen Backup-Server

Die Appliance kann auch nur vorhandene Backup-Server verwalten – etwa einen PBS im Büro und einen außer Haus. Dann
installiert sie keinen Proxmox Backup Server, sondern nur den `proxmox-backup-client` (für die Sicherung ihrer eigenen
Konfiguration) aus dem Client-Repository von Proxmox.

- Als VM: beim Installer auf „Eigenen Backup-Server in der VM installieren?“ mit `n` antworten (oder `LOCAL_PBS=n`).
- Auf einer vorhandenen Debian-VM:

  ```bash
  INSTALL_PBS=0 bash -c "$(curl -fsSL https://raw.githubusercontent.com/PhilippKuhlmann/pk95proxbackup/main/install/appliance.sh)"
  ```

Danach die Backup-Server unter **Verbindungen → Backup-Server** eintragen (siehe [Ersteinrichtung](#ersteinrichtung)).
Was dabei anders ist:

- Datastores, Wechselplatten und Freigaben liegen auf den eingetragenen Backup-Servern. Für Freigaben (NFS/SMB),
  „Datastore vergrößern“, „Wer belegt den Platz?“ und Systemupdates braucht die Appliance dort SSH-Zugang als root;
  den Befehl dafür zeigt die Seite Backup-Server.
- USB-Platten werden am Backup-Server angesteckt; das Durchreichen an die Appliance-VM entfällt.
- Debian-Updates der Appliance selbst spielt `unattended-upgrades` ein (Sicherheitsupdates, täglich). Die Seite
  Einstellungen → Aktualisierung zeigt nur die Backup-Server; das Programm der Appliance aktualisiert sich wie sonst.
- Die Sicherung der Appliance-Konfiguration landet in den Datastores der eingetragenen Backup-Server.

Die Wahl merkt sich die Appliance (`/etc/pk95proxbackup/no-local-pbs`), ein späteres `appliance.sh` installiert also
keinen Backup-Server nach.

### Eigenen Backup-Server nachrüsten oder entfernen

Beides geht in der Oberfläche unter **Einstellungen → System → Eigener Backup-Server** (nur Administratoren). Es
läuft im Hintergrund weiter, das Protokoll erscheint auf der Seite; die Seite darf zwischendurch geschlossen werden.

**Nachrüsten** – „Backup-Server installieren“ (nur amd64). Die Appliance installiert Proxmox Backup Server aus
`pbs-no-subscription` und trägt ihn danach selbst als „Diese Appliance“ ein. Die automatischen Debian-Updates werden
abgeschaltet, Updates laufen dann über Einstellungen → Aktualisierung. Für Sicherungen braucht der neue Server noch
Platz: in Proxmox VE eine zweite Platte an die VM hängen und unter Datastores → „Freie Platte“ einrichten, oder eine
NFS-/SMB-Freigabe.

**Entfernen** – „Entfernen …“ prüft zuerst, was den Server noch nutzt, und verlinkt jede Stelle:

- Speicher in Proxmox VE, die auf ihn zeigen (Sicherungsjobs vorher auf einen anderen Speicher umstellen),
- Wechselplatten-Sätze, Archiv-Platten, NFS-/SMB-Freigaben und Restore-Tests dieses Servers,
- das Ziel der Sicherung der Appliance (oder die automatische Wahl, wenn es sonst kein Ziel mehr gäbe),
- Kopierjobs anderer Backup-Server, die von dieser Appliance holen.

Erst wenn nichts mehr davon übrig ist, lässt er sich entfernen – mit dem Hostnamen der Appliance und dem eigenen
Passwort als Bestätigung. Die Sicherungen darauf sind danach nicht mehr erreichbar: was bleiben soll, vorher per
Kopierjob auf einen anderen Backup-Server bringen. Die Appliance deinstalliert Proxmox Backup Server, löscht den
Eintrag „Diese Appliance“, schaltet die automatischen Debian-Sicherheitsupdates ein und merkt sich die Wahl für
spätere Aktualisierungen. Die Datenplatte der VM kann danach in Proxmox VE abgehängt werden.

In der Shell geht es auch: `INSTALL_PBS=1` bzw. – nach `apt purge -y proxmox-backup-server` – `INSTALL_PBS=0` vor den
Installationsbefehl aus [Aktualisieren](#aktualisieren) setzen.

## Ersteinrichtung

1. **Oberfläche öffnen:** `https://<IP der VM>`. Das Zertifikat ist selbst signiert, der Browser warnt beim ersten
   Aufruf. Es lässt sich durch ein eigenes ersetzen (`/var/lib/pk95proxbackup/cert.pem`, `key.pem`).
2. **Konto anlegen:** Einrichtungscode, Benutzername und Passwort (mindestens 10 Zeichen). Ersetzt die VM eine
   ausgefallene Appliance, stattdessen „Aus einer Sicherung wiederherstellen“ wählen (Sicherungsdatei und
   Wiederherstellungs-Passwort).
3. **Proxmox VE verbinden** (Verbindungen → Proxmox VE): In der Shell eines Knotens einen API-Token anlegen und mit
   Adresse, Token-ID und Secret eintragen. Das Secret erscheint nur einmal.

   ```bash
   pveum user token add root@pam pk95 --privsep 0
   ```

   Bei einem Cluster genügt ein Knoten. Die übrigen findet die Appliance selbst (mit den Fingerabdrücken ihrer
   Zertifikate, abgefragt über den eingetragenen Knoten). Antwortet der eingetragene Knoten nicht, arbeitet sie über den
   nächsten weiter und meldet das; sobald er wieder antwortet, kehrt sie zurück. Die Sicherungsjobs selbst laufen in
   Proxmox VE ohnehin auf jedem Knoten, auch ohne die Appliance.

4. **Backup-Server:** Der PBS in der VM ist schon eingetragen. Einen vorhandenen PBS trägst du unter Verbindungen →
   Backup-Server ein; den Token legst du in seiner Shell an:

   ```bash
   proxmox-backup-manager user generate-token root@pam pk95
   proxmox-backup-manager acl update / Admin --auth-id 'root@pam!pk95'
   ```

   Für Freigaben, Platten und Updates am externen PBS zusätzlich den SSH-Schlüssel der Appliance eintragen – den
   fertigen Befehl zeigt die Seite Backup-Server.
5. **Datastore anlegen** (Speicher → Datastores): auf der Datenplatte („Freie Platte“), einer NFS-/SMB-Freigabe,
   in einem Verzeichnis oder in der Cloud (S3).
6. **In Proxmox VE eintragen:** beim Datastore „In Proxmox VE eintragen“ – die Appliance legt dafür einen eigenen
   Token an, der nur diesen Datastore benutzen darf. Danach unter **Sicherungsjobs** einen Job anlegen.
7. **Außer Haus:** Wechselplatten-Satz (USB), Kopierjob auf einen zweiten Backup-Server oder Cloud-Speicher.
8. **Benachrichtigungen** (E-Mail über einen Mailserver oder Microsoft 365, Telegram, Push) einrichten und unter Einstellungen → Sicherung das
   Wiederherstellungs-Passwort für die Sicherung der Appliance setzen.
9. **Notfallhandbuch** ausdrucken und „Als ausgedruckt vermerken“.

Die Übersicht zeigt bis dahin die offenen Schritte und danach alles, was Aufmerksamkeit braucht.

## Aktualisieren

- **Per Klick:** Die Appliance sieht zweimal täglich bei GitHub nach neuen Versionen (übertragen wird nur die
  Versionsnummer) und bietet sie unter Einstellungen → Aktualisierung an; auf Wunsch installiert sie Updates selbst
  nach Plan und meldet danach, was neu ist. Ein Update prüft die Prüfsumme, testet das neue Programm und kehrt zur alten Version zurück, wenn
  die neue nicht startet.
- **Von Hand:** `appliance.sh` noch einmal ausführen – es aktualisiert das Programm und lässt Daten und Einstellungen,
  wie sie sind (eine Appliance ohne eigenen Backup-Server bleibt ohne). Eine bestimmte Version:
  `PK95PB_VERSION=v1.62.0`.
- **Backup-Server und Debian-Pakete:** unter Einstellungen → Aktualisierung je Backup-Server, auch automatisch nach Plan.

## Fehlersuche

| Was | Wo |
|---|---|
| Installation beim ersten Start der VM | `/var/log/pk95-install.log` in der VM |
| Protokoll der Appliance | `journalctl -u pk95proxbackup` |
| Dienst neu starten | `systemctl restart pk95proxbackup` |
| Einrichtungscode | Konsole der VM oder `/var/lib/pk95proxbackup/setup-code` |
| Zwei-Faktor-Anmeldung abschalten (Telefon weg) | `pk95proxbackup -totp-off <benutzer>` auf der Konsole |
| Daten, Datenbank, Zertifikat, SSH-Schlüssel | `/var/lib/pk95proxbackup` |
| Eigene Einstellungen für den Dienst | `/etc/pk95proxbackup/env` (Variablen siehe [Entwicklung](#entwicklung)) |

- **Kein Einrichtungscode erschienen:** In der VM `/var/log/pk95-install.log` ansehen. Meist fehlte der Internetzugang
  (DNS, Proxy) – danach `bash /root/pk95-appliance.sh` erneut ausführen.
- **Proxmox VE oder Backup-Server „offline“:** Unter Verbindungen → Netzwerk & Ports „Verbindungen prüfen“. Hat der
  Server ein neues Zertifikat bekommen, bricht die Verbindung absichtlich ab (Fingerabdruck): unter Verbindungen den
  Server bearbeiten, den Fingerabdruck mit „Abrufen“ neu holen und mit dem auf dem Server vergleichen.
- **Fehlende Rechte:** Die Seite Proxmox VE zeigt fehlende Rechte des Tokens mit dem Befehl, der sie nachträgt.

## Sicherheit

- HTTPS mit selbst erzeugtem Zertifikat (`/var/lib/pk95proxbackup/cert.pem`, `key.pem` – durch eigene ersetzbar).
- Anmeldung mit bcrypt, Sitzungscookie `HttpOnly`/`Secure`/`SameSite=Strict`, Sperre nach 10 Fehlversuchen,
  ändernde Anfragen brauchen einen eigenen Header (CSRF-Schutz).
- **Automatische Abmeldung:** nach 1 Stunde ohne Benutzung und spätestens 12 Stunden nach der Anmeldung, zwei Minuten
  vorher mit Nachfrage. Seiten, die sich selbst aktualisieren, zählen nicht als Benutzung. Beide Zeiten unter
  Einstellungen → Zugriff einstellbar.
- **Zwei-Faktor-Anmeldung (TOTP):** unter Einstellungen → Mein Konto einschalten, QR-Code mit einer Authenticator-App
  scannen (Microsoft/Google Authenticator, Bitwarden, 1Password …), Code bestätigen. Danach fragt die Anmeldung nach
  Passwort und 6-stelligem Code; jeder Code gilt nur einmal. Dazu gibt es zehn einmalige Wiederherstellungscodes für
  den Fall, dass das Telefon fehlt. Sind Telefon und Codes weg, schaltet root auf der Konsole der VM sie ab:
  `pk95proxbackup -totp-off admin`.
- **Passkeys:** unter Einstellungen → Mein Konto hinzufügen (mit Passwort), danach reicht an der Anmeldung „Mit Passkey
  anmelden“ – mit Fingerabdruck, Gesicht, Geräte-PIN oder Sicherheitsschlüssel, ohne Passwort und ohne Code. Das Passwort
  bleibt als zweiter Weg. Browser erlauben Passkeys nur über einen **Hostnamen mit gültigem Zertifikat** (z. B. hinter
  einem Reverse Proxy), nicht über die IP-Adresse; ein Passkey gilt nur für die Adresse, unter der er angelegt wurde.
  Gerät verloren: den Passkey unter Mein Konto entfernen, für andere Konten ein Administrator unter Einstellungen → Benutzer.
- **Schlüssel der Sicherungen** liegen in der Datenbank der Appliance und in Proxmox VE
  (`/etc/pve/priv/storage/<speicher>.enc`). Ohne Schlüssel sind verschlüsselte Sicherungen verloren: den
  Papierschlüssel getrennt von den Platten aufbewahren. Löschen in der Appliance geht nur mit Passwort und nur,
  solange kein Speicher den Schlüssel verwendet.
- **Löschschutz** (Schutz → Löschschutz): Der Token, mit dem Proxmox VE sich am Backup-Server anmeldet, hat
  dann die Rollen `DatastoreBackup` und `DatastoreReader` statt `DatastorePowerUser`. Aufbewahrung gehört dann in den
  Datastore (Prune-Job des Backup-Servers); eine eigene Aufbewahrung im Sicherungsjob von Proxmox VE schlägt fehl –
  die Seite zeigt solche Jobs an. Feste Datastores werden alle zehn Minuten auf verschwundene Sicherungen geprüft.
- **Konten und Rollen** (Einstellungen → Benutzer): *Administrator* darf alles; *Bediener* erledigt den Alltag (jetzt
  sichern, wiederherstellen, Restore-Tests und Kopien starten, USB-Platten ein- und aushängen, prüfen, freigeben), aber
  keine Einstellungen; *Dateien wiederherstellen* (für Kunden) sieht nur Übersicht und Wiederherstellen und darf
  einzelne Dateien und Ordner aus Sicherungen herunterladen, aber keine ganzen VMs zurückspielen und nichts starten
  oder ändern; *Nur lesen* sieht alles, ändert nichts und liest weder Dateien aus Sicherungen noch Schlüssel.
  Neue Benutzer lassen sich **per E-Mail einladen**: Sie bekommen einen Link (gilt 7 Tage, nur einmal) und vergeben ihr
  Passwort selbst. Dafür muss unter Benachrichtigungen der Mailversand eingerichtet sein (Mailserver oder Microsoft 365); der Link führt zur „Adresse der
  Oberfläche“ (Einstellungen → Zugriff). Ohne Mail legt der Administrator ein erstes Passwort fest.
  Je Konto lässt sich die Zwei-Faktor-Anmeldung vorschreiben – bis sie eingerichtet ist, sieht das Konto nur „Mein
  Konto“. Das letzte Administrator-Konto lässt sich weder löschen noch herabstufen. Bestehende Konten sind nach dem
  Update Administratoren.
- **Protokoll** (Einstellungen → Protokoll): jede Änderung, An- und Abmeldungen, abgelehnte Versuche und jeder Zugriff
  auf Schlüssel und Dateien aus Sicherungen, mit Konto, Uhrzeit und Adresse; 400 Tage aufbewahrt.
- PBS und PVE werden über den **SHA-256-Fingerabdruck** ihres Zertifikats gepinnt; ändert er sich, bricht die Verbindung ab.
- API-Tokens und Passwörter liegen in der SQLite-Datenbank unter `/var/lib/pk95proxbackup` (nur root).
- Port 443 nicht ins Internet freigeben; von außen per VPN.

## Entwicklung

```bash
go test -race ./...          # PBS und PVE simuliert (internal/fake)
PK95PB_DEMO=1 PK95PB_NO_TLS=1 PK95PB_LISTEN=127.0.0.1:18095 PK95PB_HTTP_REDIRECT= PK95PB_DATA_DIR=data/demo go run .
```

Der Demo-Modus startet simulierte PBS- und PVE-Server mit Beispieldaten (Gäste, Datastores, Wechselplatten), die
Ersteinrichtung läuft wie echt (Code in `data/demo/setup-code`).

Release: Tag `vX.Y.Z` pushen – der Workflow baut `pk95proxbackup-linux-amd64/arm64` und `SHA256SUMS`, die
`install/appliance.sh` herunterlädt.

| Variable | Standard | Bedeutung |
|---|---|---|
| `PK95PB_LISTEN` | `:443` | HTTPS |
| `PK95PB_HTTP_REDIRECT` | `:80` | leitet auf HTTPS um (leer = aus) |
| `PK95PB_DATA_DIR` | `/var/lib/pk95proxbackup` | Datenbank, Zertifikat, SSH-Schlüssel, Einrichtungscode |
| `PK95PB_NO_TLS` | – | `1` = nur HTTP (Entwicklung) |
| `PK95PB_DEMO` | – | `1` = simulierte Server (Entwicklung, alles änderbar) |
| `PK95_DEMO` | – | `1` = öffentliche [Demo](#demo): nur lesen, Daten bei jedem Start neu, HTTP auf `:8080` |
| `PK95_TRUSTED_PROXIES` | – | Reverse Proxys (IP-Adressen oder Netze, mit Komma getrennt), deren `X-Forwarded-For` gilt – zusätzlich zu denen unter Einstellungen → Zugriff; in der Demo gelten nur diese |

Eigene Einstellungen für den Dienst in `/etc/pk95proxbackup/env`.

## Lizenz

PK95 ProxBackup ist freie Software unter der [GNU Affero General Public License, Version 3](LICENSE)
(AGPL-3.0-only), Copyright © 2026 Philipp Kuhlmann. Du darfst es nutzen, ändern und weitergeben. Gibst du es weiter
oder bietest du eine geänderte Version über ein Netzwerk an, gehört der Quellcode unter derselben Lizenz dazu.
Mitgelieferte Bibliotheken, Schriften und Daten behalten ihre eigenen Lizenzen.
