# PK95 ProxBackup

Backup-Appliance für Proxmox: eine Debian-13-VM mit einer eigenen Weboberfläche, über die du die Sicherungen
deiner Proxmox-VE-Umgebung einrichtest, überwachst und zurückholst. Wahlweise mit eigenem **Proxmox Backup Server**
in der VM oder **nur für vorhandene Backup-Server** – dann verwaltet die Appliance einen oder mehrere PBS im Netz,
ohne selbst Sicherungen zu speichern.

- Sicherungsjobs, Kopien auf einen zweiten Server, USB-Wechselplatten und Archiv-Platten, Cloud-Speicher (S3)
- Wiederherstellen ganzer Server, einzelner Disks oder Dateien – auch alle Server nach einem Totalausfall
- Restore-Tests nach Zeitplan, Löschschutz gegen Erpressersoftware, Warnung bei auffälligen Sicherungen
- Festplatten (SMART), Platzprognose, Updates der Backup-Server, Benachrichtigung per Mail, Telegram oder Push
- Notfallhandbuch, Sicherungsnachweis und Monatsbericht zum Ausdrucken

Die Oberfläche ist deutsch, ein einziges Programm ohne weitere Abhängigkeiten.

## Inhalt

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
- [Funktionen im Detail](#funktionen-im-detail)
- [NFS und SMB](#nfs-und-smb)
- [Sicherheit](#sicherheit)
- [Entwicklung](#entwicklung)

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
8. **Benachrichtigungen** (E-Mail, Telegram, Push) einrichten und unter Einstellungen → Sicherung das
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

## Funktionen im Detail

- **Sichern:** Sicherungsjobs in Proxmox VE anlegen, bearbeiten und sofort starten; einzelne VMs und
  Container „jetzt sichern“; Übersicht, welche Gäste wann wohin gesichert wurden und welche in keinem Job sind.
- **Bewusst nicht sichern:** Gäste ohne Sicherungsjob (Testsysteme, Vorlagen …) lassen sich unter VMs & Container als
  „Nicht sichern“ markieren, mit Grund. Die Übersicht meldet sie dann nicht mehr als ungesichert, die Liste zeigt Grund,
  wer und wann; das Notfallhandbuch führt sie vorn in einem eigenen Block. Kommt der Gast in einen Job, wird er gelöscht
  oder umbenannt, fällt die Markierung von selbst weg.
- **Sicherungskette je Gast** (VMs & Container): Sicherung → Kopie auf einem zweiten Backup-Server → USB-Platte →
  Restore-Test, jedes Glied mit Alter und Ampel. Was auf USB-Platten liegt, merkt sich die Appliance beim Lesen und nach
  jeder Kopie – auch abgezogene Platten zählen. Reißt die Kette (z. B. gesichert, aber seit drei Wochen auf keiner
  Platte), erscheint ein Hinweis in der Übersicht.
- **Wiederherstellen** aus jeder Sicherung als neuer Gast (das Original bleibt unberührt).
- **Notfall-Wiederherstellung** (Wiederherstellen → Notfall-Wiederherstellung): nach einem Totalausfall mehrere oder
  alle Server in einem Rutsch aus einem Datastore auf einen Knoten zurückholen – in Stufen: zuerst Domänencontroller,
  DNS und Firewall, dann Datenbanken, dann der Rest. Jeder Server kommt unter seiner ID mit seinen MAC-Adressen zurück,
  startet und muss laufen, bevor der nächste folgt. Fehlt dem neuen Knoten eine Netzwerkbrücke, kommt die Karte an die
  gewählte Brücke. Fortschritt, Restzeit und Verlauf stehen auf der Seite; Abbrechen lässt den laufenden Server fertig werden.
- **Wiederherstellungszeit (RTO)** je Gast (VMs & Container): wie lange das Zurückholen dauern würde – gemessen beim
  Restore-Test des Gastes (Zurückspielen plus Start, bis er antwortet), sonst aus der Geschwindigkeit anderer
  Restore-Tests und der Datenmenge, ohne Restore-Test mit angenommenen 100 MB/s. Mit einer Ziel-Zeit (für alle oder je
  Gast) warnt die Appliance, wenn ein Gast länger bräuchte.
- **Einzelne Disk zurückholen:** aus einer VM-Sicherung nur eine Platte zurückholen und zusätzlich an eine VM hängen
  (die eigene oder eine andere auf demselben Proxmox VE) – an der VM wird nichts überschrieben, eine laufende VM sieht
  die Disk sofort. Proxmox VE stellt nur ganze VMs wieder her; die Appliance spielt die Sicherung darum unter einer
  freien ID auf dem Knoten der Ziel-VM zurück, hängt die Disk um (`move_disk` an eine andere VM) und löscht die
  Hilfs-VM mit den übrigen Disks wieder. Der Dialog zeigt den nötigen Platz und den Fortschritt; braucht das Recht
  VM.Config.Disk und einen Speicher, der Disks umhängen kann (LVM, LVM-Thin, ZFS, Verzeichnis, Ceph …).
- **Dateien aus Sicherungen:** Ordner durchklicken, Dateien einzeln oder Ordner als ZIP laden. Der geöffnete Ordner
  bleibt beim Wechsel des Stands offen (fehlt er dort, zeigt die Appliance den Ordner darüber). **Versionen** einer Datei:
  in welchen Ständen es sie gibt, wann sie sich geändert hat oder verschwunden ist – jede Fassung direkt ladbar.
  Bei VMs benennt die Appliance die Partitionen nach ihrem Inhalt („Windows (C:)“, „Linux-System (/)“,
  „EFI-Startpartition“, „Nicht lesbar“ …) und zeigt oben alle Laufwerke mit „Laufwerk C: öffnen“; hat eine VM nur ein
  Laufwerk mit Daten, öffnet es sich gleich.
- **Datastores** auf einer freien (virtuellen) Platte, einer **NFS-/SMB-Freigabe** oder in einem Verzeichnis,
  mit Aufbewahrung (keep-last/daily/weekly/…), Prüfung (Verify) und Speicherfreigabe (Garbage Collection) nach Zeitplan.
- **Cloud-Speicher (S3):** Datastore im Bucket eines S3-Anbieters (Proxmox Backup Server 4) als Kopie außer Haus.
  Der Assistent unter Datastores → „Cloud (S3)“ kennt Hetzner Object Storage, Backblaze B2, Wasabi, Amazon S3,
  Cloudflare R2 und eigene S3-Server (MinIO, Ceph …): Anbieter und Schlüssel eintragen, Bucket wählen und prüfen,
  Cache-Verzeichnis (64–128 GiB empfohlen), Aufbewahrung und auf Wunsch den nächtlichen Kopierjob anlegen. Falsche
  Schlüssel fallen sofort auf; der Secret Key wird nur an den Backup-Server weitergegeben. Die Sicherungskette zählt
  die Cloud als Kopie außer Haus.
- **Bandbreite und Zeitfenster:** je Backup-Server Grenzen für Empfangen und Senden – immer oder zu festen Zeiten
  (z. B. Mo–Fr 7–19 Uhr), für alle oder bestimmte Adressen (Traffic Control von PBS). Je Kopierjob eine Obergrenze und
  „spätestens fertig um“: Läuft die Kopie dann noch, hält die Appliance sie an, der nächste Lauf setzt fort. Für
  Cloud-Ziele ein Upload-Limit.
- **Vorhandener PBS:** weitere Backup-Server per API-Token einbinden; Kopierjobs zwischen den Servern (z. B. Außer-Haus-Kopie).
  Der Kopierjob-Dialog verbindet die beiden Server selbst: Er zeigt die Adresse, unter der das Ziel die Quelle erreicht
  (TCP 8007 vom Ziel zur Quelle), prüft die Verbindung vom Ziel aus und legt auf der Quelle einen eigenen Token an,
  der nur die kopierten Datastores lesen darf.
- **PBS in Proxmox VE eintragen** mit einem Klick: Die Appliance legt auf dem PBS einen eigenen Token an, der nur diesen
  Datastore benutzen darf, und trägt den Speicher in Proxmox VE ein.
- **Wechselplatten (USB):** Sätze aus zwei oder mehr Platten, die täglich oder wöchentlich getauscht werden – am PBS
  oder per USB-Durchreichung an dieser VM. Kopieren beim Anstecken und/oder zur Uhrzeit, aufräumen, aushängen,
  Meldung „kann abgezogen werden“, Erinnerung, wenn eine Platte lange nicht dran war. Mit **Wechselplan** bekommt
  jede Platte ihre Wochentage – auch „1. bis 5. Freitag im Monat“, gerade/ungerade Kalenderwoche oder zwei Platten,
  die sich Tag für Tag abwechseln („abwechselnd A/B“, läuft über Wochenende und Monatsende weiter; Vorlagen
  „Mo–Do + Freitag 1–5“ und „2 Platten abwechselnd“) –, die Liste zeigt „heute dran“, und auf Wunsch meldet die
  Appliance eine falsche Platte.
  Lässt sich eine Platte nicht mehr lesen (beschädigtes Dateisystem), steht dort die Empfehlung **„Neu aufsetzen“**:
  formatieren, neu befüllen und danach zur Kontrolle von der Platte zurücklesen (ein defektes USB-Gehäuse fällt so auf).
  Liegt auf den Platten nur die neueste Sicherung, kann die Appliance das auf Wunsch selbst tun und die Kopie wiederholen.
- **Archiv-Platten (USB):** einmalige Sicherung auf eine eigene Platte zum Mitnehmen oder Einlagern über Jahre –
  nur die neueste Sicherung je Server, auf Wunsch nur ausgewählte Server, danach vollständig geprüft und ausgehängt.
  Später anstecken und „Prüfen“ liest alles erneut; zum Wiederherstellen erscheint die Platte als Quelle.
- **Fremde Platten einlesen:** USB-Platte mit dem Datastore eines anderen Backup-Servers (Kundenplatte, altes Archiv)
  einbinden, ohne etwas zu löschen – danach wiederherstellen und automatisch per Restore-Test prüfen.
- **Restore-Tests nach Zeitplan:** wöchentlich (auch alle 2–4 Wochen) oder monatlich – am ersten bis vierten oder
  letzten Wochentag bzw. an einem Datum (auch Monatsletzter), jeden Monat oder alle 2, 3, 4, 6 oder 12 Monate ab einem
  Startmonat. Der Dialog zeigt den Plan in Klartext und die nächsten Termine. Fehlt in Proxmox VE ein Speicher für den
  Datastore, trägt die Appliance ihn für den Lauf ein und entfernt ihn danach samt seinem Zugang auf dem Backup-Server –
  außer er wird inzwischen anders genutzt. Vorhandene Speicher und die Sicherungen bleiben unberührt. Auf Wunsch prüft
  der Test auch Dienste: Er schaut im Gast nach, ob die angegebenen TCP-Ports lauschen (VMs über den Gast-Agenten,
  Container über SSH zum Knoten), und wartet darauf so lange, wie der Plan es erlaubt (5 Minuten, einstellbar bis 60).
- **Datastore vergrößern:** Läuft ein Backup-Server als VM in einem verbundenen Proxmox VE (oder die Appliance
  selbst), vergrößert ein Klick beim Datastore die virtuelle Platte in Proxmox VE und danach Partition und Dateisystem
  (ext4, xfs) auf dem Backup-Server – im laufenden Betrieb. Braucht den SSH-Zugang zum Backup-Server und das Recht
  VM.Config.Disk; Wechsel-, Archiv- und Cloud-Datastores sowie Datastores auf LVM oder ZFS bleiben außen vor.
- **Wer belegt den Platz?** (Datastores → Diagramm-Symbol, auch aus der Platzprognose): PBS dedupliziert über alle
  Sicherungen eines Datastores, die Größe einer Sicherung sagt deshalb wenig. Einmal am Tag zählt ein Skript auf dem
  Backup-Server (Perl, ist auf jedem Debian dabei) aus den Indexdateien aller Stände, welche Datenblöcke welcher Gast
  nutzt: **Anteil** (gemeinsame Blöcke zählen anteilig, alles zusammen ergibt den belegten Platz), **frei beim
  Löschen** (nur dieser Gast nutzt die Blöcke), Größe der neuesten Sicherung, Zahl der Stände und **Wachstum über 30
  Tage** aus dem täglichen Verlauf. Gäste, die es in Proxmox VE nicht mehr gibt, sind markiert – ihre alten Stände
  sind oft der schnellste Weg zu Platz. Braucht beim externen PBS den SSH-Zugang; Wechsel-, Archiv- und
  Cloud-Datastores bleiben außen vor.
- **Sicherungen auf der Übersicht:** je Sicherungsjob in Proxmox VE, Kopierjob und Wechselplatten-Satz eine Zeile mit
  Link zur Einstellung und den letzten 14 Läufen als farbige Kästchen (grün, gelb bei einzelnen Fehlern, rot);
  der Tooltip zeigt Zeit, Ergebnis, gesicherte Server, Dauer und Datenmenge. Die Läufe eines Sicherungsjobs auf allen
  Knoten zählen als ein Lauf; beim ersten Start liest die Appliance die vorhandenen Läufe rückwirkend ein.
- **Platzprognose:** Die Appliance merkt sich täglich die Belegung jedes Datastores (beim ersten Start ein Jahr
  rückwirkend aus dem Verlauf des Backup-Servers, Wechselplatten an den Tagen, an denen sie stecken) und rechnet das
  Wachstum der letzten Wochen weiter. Datastores zeigt „voll ca. …“, ein Klick öffnet Verlauf, Prognose und was hilft
  (Speicherfreigabe, kürzere Aufbewahrung, nur die neuesten Stände auf die Platten, mehr Platz). 30 und 7 Tage vorher
  kommt eine Meldung, die Übersicht zeigt es ebenfalls.
- **Festplatten (SMART):** alle Platten der Backup-Server und der Proxmox-VE-Knoten werden täglich und gleich nach dem
  Einstecken geprüft – schwebende oder unlesbare Sektoren, ersetzte Sektoren, Selbsttest, SSD-Verschleiß, Temperatur.
  Lesefehler im Flash-Speicher einer SSD: ein oder zwei alte, zu denen seit 30 Tagen keiner dazukam, sind in Ordnung
  (nur ein Hinweis im Befund); neu hinzugekommene oder ab drei sind gelb (beobachten); ab 10 oder fünf neue in
  30 Tagen sind rot (bald tauschen). Durch Reserve ersetzte Sektoren einer Festplatte ebenso: ein paar, die nicht mehr
  werden, sind normaler Verschleiß (nur ein Hinweis); kommen neue dazu oder sind es 100 und mehr, gelb; zehn neue in
  30 Tagen rot.
  Wird eine Platte schlechter, kommt eine Meldung. Archiv-Platten, die über ein Jahr nicht angesteckt waren, erscheinen
  als Hinweis in der Übersicht. Überwacht ein anderes Monitoring die Platten schon, lässt sich die Prüfung unter
  Festplatten → „Überwachung“ abschalten – für eingebaute Platten und USB-Platten getrennt.
- **ZFS-Pools:** die Pools der Backup-Server und Proxmox-VE-Knoten stehen unter Festplatten bei ihrem Server – Zustand,
  Fehlerzähler je Platte (Lesen/Schreiben/Prüfsumme), laufender Resilver oder Scrub mit Fortschritt, letzter Scrub.
  Eine Meldung kommt, wenn ein Pool nicht mehr ONLINE ist (der monatliche Scrub von Debian überspringt solche Pools
  stillschweigend – ein Pool kann so monatelang ohne Redundanz laufen), wenn ZFS neue Fehler zählt, Daten beschädigt
  sind oder seit 40 Tagen kein Scrub lief, und wenn der Pool wieder vollständig ist. „Platte tauschen“ führt durch den
  Tausch: die alte Platte mit Seriennummer (sdX-Namen wandern nach einem Neustart), die freien Platten als Ersatz, auf
  Backup-Servern das Leeren einer gebrauchten Platte (mit Passwort) und der fertige `zpool replace`-Befehl. Den führt
  man in der Shell aus – Proxmox bietet den Tausch über seine Schnittstelle nicht an.
- **Abgezogen ohne Aushängen:** Wird eine Wechsel- oder Archiv-Platte im eingehängten Zustand gezogen, meldet die
  Appliance das, entfernt den verwaisten Mount und liest die Platte nach der nächsten Kopie zur Kontrolle zurück.
  Bleibt ein Mount zurück, obwohl der Backup-Server den Datastore schon als ausgehängt meldet, löst sie ihn ebenfalls
  (mit Kommandozeilen-Zugang zum Server).
- **Fremde Platten:** Steckt an einem Backup-Server mit Wechselplatten eine USB-Platte, die zu keinem Datastore gehört
  (neu, von anderswo oder eine Platte des Satzes, deren Datastore nicht mehr passt), zeigt die Seite Wechselplatten sie
  an – zum Hinzufügen oder um sie als fehlende Platte des Satzes neu einzurichten (formatieren und neu befüllen).
- **Zustand der Backup-Server:** laufende und installierte PBS-Version („Dienste neu laden“ per Klick), Neustart nötig
  wegen neuem Kernel, verfügbare Updates – geprüft alle sechs Stunden, zu sehen unter Verbindungen.
- **Systemupdates:** unter Einstellungen → Aktualisierung je Backup-Server nach Updates suchen, die Debian- und
  Proxmox-Pakete per Klick einspielen (`apt dist-upgrade` im Hintergrund, geänderte Konfigurationsdateien bleiben,
  das Protokoll läuft mit) und den Server neu starten. Der Neustart fragt nach, wenn gerade Sicherungen, Kopien oder
  Prüfungen laufen. Bei einem angebundenen PBS braucht das Einspielen den SSH-Zugang (als root); er lässt sich direkt
  dort einrichten – die Appliance zeigt den Befehl für ihren Schlüssel und schaltet SSH erst ein, wenn die Verbindung
  klappt.
- **Automatische Updates:** je Backup-Server nach Plan (Wochentage, Uhrzeit) einspielen und bei Bedarf (neuer
  Kernel) neu starten. Läuft dabei noch eine Sicherung, Kopie oder Prüfung, wartet die Appliance bis zu drei Stunden;
  sonst verschiebt sie den Neustart auf den nächsten Termin und meldet das.
- **Sicherungsnachweis** (VMs & Container bzw. Wiederherstellen → „Nachweis“): für Versicherung, Prüfer oder Kunden
  ein druckbares Dokument (HTML/PDF) für einen Zeitraum und alle oder ausgewählte Server – je Server erfolgreiche und
  fehlgeschlagene Läufe, Tage mit Sicherung, längste Lücke, zuletzt gesichert, letzter Restore-Test, dazu wo die
  Sicherungen heute liegen (Backup-Server, außer Haus, USB) und ein Feld für die Unterschrift. Laufdaten reichen sechs
  Monate zurück; auch Kunden mit der Rolle „Dateien wiederherstellen“ können ihn erstellen.
- **Monatsbericht:** am 1. jedes Monats per Mail, Telegram oder Push – Sicherungen je Server, USB-Kopien,
  Restore-Tests, Festplatten, Backup-Server, Archiv-Platten und alle Hinweise des Vormonats, vollständig als
  HTML-Datei (druckbar als PDF); jederzeit unter Benachrichtigungen → Monatsbericht ansehbar.
- **Update per Klick:** die Appliance sieht zweimal täglich bei GitHub nach (übertragen wird nur die Versionsnummer),
  prüft die Prüfsumme, testet das neue Programm vor dem Einsetzen und kehrt von selbst zur alten Version zurück, wenn
  die neue dreimal nicht startet. Auf Wunsch installiert sie neue Versionen selbst nach Plan (Wochentage, Uhrzeit);
  kopiert sie gerade auf eine USB- oder Archiv-Platte, läuft ein Restore-Test oder ein Systemupdate, wartet sie bis zu
  drei Stunden, sonst folgt das Update zum nächsten Termin. Nach dem Update meldet sie, was neu ist.
- **Proxmox-VE-Hosts sichern:** Proxmox VE sichert seine Knoten nicht selbst. Die Appliance meldet sich jede Nacht
  per SSH als root an jedem Knoten an und ruft dort `proxmox-backup-client` auf – mit dem Zugang, den Proxmox VE für
  den gewählten PBS-Speicher ohnehin hat (`/etc/pve/priv/storage/<id>.pw`, ein vorhandener Schlüssel verschlüsselt
  auch diese Sicherung); kein Kennwort verlässt den Knoten. Gesichert werden `/etc` samt `/etc/pve`, `/root` (ohne
  ISO- und Disk-Images) und ein Ordner „Systeminfo“ mit allem für den Neuaufbau: Versionen, Netzwerk, Platten,
  ZFS/LVM, Pakete, Bootloader, Crontabs und eine konsistente Kopie von `config.db`. Die Sicherung liegt als
  `host/<knoten>` neben den Gästen und wandert mit auf zweiten Server und Wechselplatten. Unter Sichern →
  Proxmox-VE-Hosts: Stände je Knoten, Dateien durchsuchen und laden (nur Administratoren), Befehle zum Zurückholen
  und eine Anleitung zum Neuaufbau. Schlägt eine Sicherung fehl, versucht es die Appliance stündlich bis zu dreimal
  und meldet sich dann. Ohne Host-Sicherung lässt sich dort auch nur der SSH-Zugang einrichten: Er reicht, damit
  Restore-Tests die Dienste in Containern prüfen.
- **Notfallhandbuch** (Verwaltung → Notfallhandbuch): ein druckbares Dokument für den Tag, an dem alles weg ist –
  Ansprechpartner, Reihenfolge beim Wiederherstellen und wo was liegt (eigene Angaben), was bei welchem Ausfall zu tun
  ist (Gast kaputt, Knoten weg, Appliance weg, alles weg), Adressen und Fingerabdrücke der Backup-Server, Datastores,
  Proxmox-VE-Knoten mit Host-Sicherung, Speicher mit Verschlüsselung und Löschschutz, wo welcher Server gesichert ist,
  Wechselplatten mit Wechselplan, Archiv-Platten, Schlüssel-Fingerabdrücke und Konten – ohne Passwörter und ohne
  Schlüssel. Nach „Als ausgedruckt vermerken“ prüft die Appliance alle sechs Stunden, ob der Ausdruck noch stimmt,
  und meldet, welche Abschnitte sich geändert haben; nach einem halben Jahr erinnert sie ans Durchsehen.
- **Sicherung der Appliance selbst:** Datenbank, SSH-Schlüssel, Zertifikat und die Konfiguration des lokalen PBS
  (`/etc/proxmox-backup`, Mount-Units) werden täglich mit einem Wiederherstellungs-Passwort verschlüsselt (AES-256-GCM,
  scrypt) als Gruppe `host/pk95proxbackup` in die Datastores geschrieben und wandern so auf die Wechselplatten. Das Ziel
  ist wählbar (Einstellungen → Sicherung der Appliance → Ziel): automatisch alle festen Datastores der Appliance (ohne
  eigenen Backup-Server: aller Backup-Server) oder selbst gewählte, auch auf einem externen PBS. Eine
  neue Appliance lässt sich bei der Ersteinrichtung aus der Datei oder später aus einem Datastore wiederherstellen.
- **Verschlüsselte Sicherungen:** Proxmox VE verschlüsselt jede Sicherung vor dem Versand (AES-256-GCM), auf dem
  Backup-Server, den Wechsel- und Archiv-Platten liegen nur verschlüsselte Daten. Einschalten je Speicher unter
  Schutz → Verschlüsselung oder beim Eintragen eines Datastores; ein Schlüssel kann für mehrere Speicher und
  Cluster gelten. Die Appliance verwahrt die Schlüssel (auch in ihrer eigenen Sicherung), trägt sie für
  Wiederherstellungen und Restore-Tests selbst ein und erinnert, bis eine Kopie außer Haus liegt – als
  Papierschlüssel mit QR-Code oder als Datei. Beim Import prüft sie den Fingerabdruck und findet Tippfehler.
- **Löschschutz:** Proxmox VE darf je Speicher nur noch sichern und lesen, aber nichts löschen – übernimmt
  jemand Proxmox VE (Erpressersoftware), bleiben die Sicherungen auf dem Backup-Server. Die letzte Sicherung jedes
  Monats und Jahres lässt sich automatisch schützen (wird weder aufgeräumt noch gelöscht), einzelne Stände per Klick.
  Verschwinden alle Sicherungen eines Servers oder mehr als ein Fünftel eines Datastores auf einmal, kommt Alarm.
- **Prüfergebnisse verständlich:** Schlägt eine Prüfung (Verify) fehl, liest die Appliance das Protokoll. Stände, die
  das Aufräumen während der stundenlangen Prüfung entfernt hat, gelten nicht als Fehler („Ohne Befund“ unter Aufgaben,
  keine Fehlermeldung). Echte Schäden erscheinen je Server mit Datum und Fehler – in der Übersicht, beim Datastore und
  als Meldung, mit dem Rat, die betroffenen Server neu zu sichern.
- **Auffällige Sicherungen:** Die Appliance liest aus jeder Sicherung auf den Backup-Servern, wie viele neue Daten
  hinzukamen. Sind es mindestens 1 GiB und mehr als das Fünffache des Üblichen (Median der letzten 14 Sicherungen) –
  typisch für einen Verschlüsselungstrojaner – oder ist eine Sicherung nur noch halb so groß wie sonst, kommt eine
  Warnung (Übersicht, VMs & Container, Mail/Telegram/Push). Die letzte unauffällige Sicherung des Servers wird
  geschützt, bis jemand die Meldung als geprüft markiert; beim Wiederherstellen sind beide Stände markiert.
- **Mails zu Sicherungsjobs im eigenen Design:** je Proxmox VE umschaltbar („Appliance übernimmt“ unter
  Sicherungsjobs). Die Jobs in Proxmox VE schicken dann keine eigene Mail mehr, die Appliance meldet jeden Lauf mit
  allen Servern, Ergebnis, Dauer und Datenmenge; andere Proxmox-Meldungen bleiben unverändert, zurückstellen geht jederzeit.
- **Überwachung und Benachrichtigung** (E-Mail, Telegram, ntfy, Gotify, Webhook): fehlgeschlagene Aufgaben, Server offline,
  Datastore fast voll, Freigabe weg, Wechselplatte fertig oder überfällig. Telegram: Bot bei @BotFather anlegen,
  ihm schreiben (oder in die Gruppe aufnehmen), „Chat-ID ermitteln“ liest die Chat-ID aus; Screenshots und Berichte
  der Restore-Tests kommen als Bilder und Datei mit.
- **Gestörter Benachrichtigungsweg:** Kommt eine Meldung über E-Mail, Telegram oder Push nicht an, steht das einmal
  unter Ereignisse und geht über die Wege, die noch funktionieren; die Übersicht und die Seite Benachrichtigungen
  zeigen den Fehler, bis der Weg wieder zustellt (eine erfolgreiche Testnachricht reicht) oder ein Administrator
  ihn „Als behoben markieren“ lässt – das steht mit Namen unter Ereignisse. Bei Verschlüsselung
  „keine“ meldet sich die Appliance auch ohne TLS am Mailserver an (interne Relays ohne STARTTLS); die Testmail
  lässt sich an eine eigene Adresse schicken.
- **Was wohin** (Benachrichtigungen → Was wohin): je Kanal (E-Mail, Telegram, Push) und Art – Sicherungen, Kopierjobs,
  USB- und Archiv-Platten, Prüfungen, Auffällige Sicherungen, Speicherplatz, Festplatten, Erreichbarkeit, Updates,
  Konten, Änderungen an der Einrichtung, Monatsbericht – **Alles**, **Nur Probleme** (Warnungen und Fehler, z. B.
  Updates nur, wenn etwas schiefgeht) oder **Aus**; dazu je Kanal eine Mindeststufe.
- **Ruhe bei Updates und Neustarts:** Je Update kommt eine Meldung mit dem Ergebnis („Updates eingespielt und neu
  gestartet, nach etwa 2 Minuten wieder erreichbar“) statt einer je Schritt; die Schritte stehen unter Ereignisse.
  Startet die Appliance einen Backup-Server selbst neu, meldet sie ihn nicht als ausgefallen – erst wenn er nach
  15 Minuten nicht zurück ist.
- **Wiederherstellen:** die Platte erscheint als Quelle „Archiv: <Name>“ (Dateien oder ganze VMs/CTs).
- **Restore-Tests:** das Kalender-Symbol auf der Karte legt einen Plan für diesen Datastore an. Restore-Tests hängen
  USB-Datastores selbst ein und danach wieder aus.
- Verschlüsselte Sicherungen brauchen zum Wiederherstellen den Schlüssel des alten Systems: unter Einstellungen →
  Verschlüsselung importieren (Datei, Papierschlüssel oder `/etc/pve/priv/storage/<speicher>.enc` des alten Clusters).
- **Netzwerk & Ports:** Wer mit wem spricht, auf welchem Port und in welche Richtung – aus der eigenen Einrichtung
  (Proxmox VE, Backup-Server, Speicher, Kopierjobs, Freigaben, S3, Mail, Updates), als CSV für die Firewall. „Verbindungen
  prüfen“ probiert sie von dem Rechner aus, der sie aufbaut: von der Appliance direkt, von Proxmox VE über den Zustand
  der Speicher, von anderen Backup-Servern mit SSH-Zugang. Was von dort nicht geht (Browser, DNS, Zeit), steht als
  „Nicht prüfbar“ da.

## NFS und SMB

Freigaben werden als systemd-Mount-Unit (`/etc/systemd/system/mnt-pk95-<kennung>.mount`) unter `/mnt/pk95/<kennung>`
eingehängt, SMB-Zugangsdaten liegen in `/etc/pk95proxbackup/cifs-<kennung>.cred` (0600). Der leere Mountpunkt ist
unveränderlich (`chattr +i`), damit PBS bei fehlender Freigabe nicht ins Systemdateisystem schreibt. PBS schreibt als
`backup` (UID 34): bei NFS braucht das NAS `no_root_squash` bzw. eine passende Zuordnung, SMB wird mit `uid=34` eingehängt.
„Verbindung testen“ hängt testweise ein und schreibt als `backup` eine Datei.

## Sicherheit

- HTTPS mit selbst erzeugtem Zertifikat (`/var/lib/pk95proxbackup/cert.pem`, `key.pem` – durch eigene ersetzbar).
- Anmeldung mit bcrypt, Sitzungscookie `HttpOnly`/`Secure`/`SameSite=Strict`, Sperre nach 10 Fehlversuchen,
  ändernde Anfragen brauchen einen eigenen Header (CSRF-Schutz).
- **Zwei-Faktor-Anmeldung (TOTP):** unter Einstellungen → Konto einschalten, QR-Code mit einer Authenticator-App
  scannen (Microsoft/Google Authenticator, Bitwarden, 1Password …), Code bestätigen. Danach fragt die Anmeldung nach
  Passwort und 6-stelligem Code; jeder Code gilt nur einmal. Dazu gibt es zehn einmalige Wiederherstellungscodes für
  den Fall, dass das Telefon fehlt. Sind Telefon und Codes weg, schaltet root auf der Konsole der VM sie ab:
  `pk95proxbackup -totp-off admin`.
- **Passkeys:** unter Einstellungen → Konto hinzufügen (mit Passwort), danach reicht an der Anmeldung „Mit Passkey
  anmelden“ – mit Fingerabdruck, Gesicht, Geräte-PIN oder Sicherheitsschlüssel, ohne Passwort und ohne Code. Das Passwort
  bleibt als zweiter Weg. Browser erlauben Passkeys nur über einen **Hostnamen mit gültigem Zertifikat** (z. B. hinter
  einem Reverse Proxy), nicht über die IP-Adresse; ein Passkey gilt nur für die Adresse, unter der er angelegt wurde.
  Gerät verloren: den Passkey unter Konto entfernen, für andere Konten ein Administrator unter Einstellungen → Konten.
- **Schlüssel der Sicherungen** liegen in der Datenbank der Appliance und in Proxmox VE
  (`/etc/pve/priv/storage/<speicher>.enc`). Ohne Schlüssel sind verschlüsselte Sicherungen verloren: den
  Papierschlüssel getrennt von den Platten aufbewahren. Löschen in der Appliance geht nur mit Passwort und nur,
  solange kein Speicher den Schlüssel verwendet.
- **Löschschutz** (Schutz → Löschschutz): Der Token, mit dem Proxmox VE sich am Backup-Server anmeldet, hat
  dann die Rollen `DatastoreBackup` und `DatastoreReader` statt `DatastorePowerUser`. Aufbewahrung gehört dann in den
  Datastore (Prune-Job des Backup-Servers); eine eigene Aufbewahrung im Sicherungsjob von Proxmox VE schlägt fehl –
  die Seite zeigt solche Jobs an. Feste Datastores werden alle zehn Minuten auf verschwundene Sicherungen geprüft.
- **Konten und Rollen** (Einstellungen → Konten): *Administrator* darf alles; *Bediener* erledigt den Alltag (jetzt
  sichern, wiederherstellen, Restore-Tests und Kopien starten, USB-Platten ein- und aushängen, prüfen, freigeben), aber
  keine Einstellungen; *Dateien wiederherstellen* (für Kunden) sieht nur Übersicht und Wiederherstellen und darf
  einzelne Dateien und Ordner aus Sicherungen herunterladen, aber keine ganzen VMs zurückspielen und nichts starten
  oder ändern; *Nur lesen* sieht alles, ändert nichts und liest weder Dateien aus Sicherungen noch Schlüssel.
  Neue Benutzer lassen sich **per E-Mail einladen**: Sie bekommen einen Link (gilt 7 Tage, nur einmal) und vergeben ihr
  Passwort selbst. Dafür muss unter Benachrichtigungen ein Mailserver eingetragen sein; der Link führt zur „Adresse der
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
| `PK95PB_DEMO` | – | `1` = simulierte Server |

Eigene Einstellungen für den Dienst in `/etc/pk95proxbackup/env`.
