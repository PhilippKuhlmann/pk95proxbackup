# PK95 ProxBackup – Funktionen im Detail

Was die Appliance kann, nach Bereichen. Installation und Einrichtung stehen in der [README](../README.md).

## Inhalt

- [Sichern](#sichern)
- [Wiederherstellen](#wiederherstellen)
- [Restore-Tests](#restore-tests)
- [Datastores und Backup-Server](#datastores-und-backup-server)
- [USB-Platten](#usb-platten)
- [Schutz](#schutz)
- [Festplatten und Updates](#festplatten-und-updates)
- [Meldungen, Berichte und Dokumentation](#meldungen-berichte-und-dokumentation)
- [NFS und SMB](#nfs-und-smb)

## Sichern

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
- **Sicherungen auf der Übersicht:** je Sicherungsjob in Proxmox VE, Kopierjob und Wechselplatten-Satz eine Zeile mit
  Link zur Einstellung und den letzten 14 Läufen als farbige Kästchen (grün, gelb bei einzelnen Fehlern, rot);
  der Tooltip zeigt Zeit, Ergebnis, gesicherte Server, Dauer und Datenmenge. Die Läufe eines Sicherungsjobs auf allen
  Knoten zählen als ein Lauf; beim ersten Start liest die Appliance die vorhandenen Läufe rückwirkend ein.
- **Mails zu Sicherungsjobs im eigenen Design:** je Proxmox VE umschaltbar („Appliance übernimmt“ unter
  Sicherungsjobs). Die Jobs in Proxmox VE schicken dann keine eigene Mail mehr, die Appliance meldet jeden Lauf mit
  allen Servern, Ergebnis, Dauer und Datenmenge; andere Proxmox-Meldungen bleiben unverändert, zurückstellen geht jederzeit.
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
- **Linux-Server und externe Backup-Server sichern:** Unter Sichern → Linux-Server trägt der Administrator weitere
  Server ein (physische Server, Root-Server, NAS mit Debian oder Ubuntu): Adresse, SSH-Port, Ziel (Backup-Server,
  Datastore, Namespace), Ordner (Vorgabe `/etc /root /home /var/www /srv /opt`, fehlende werden übersprungen),
  Ausnahmen, Uhrzeit, Stände. Die Appliance meldet sich jede Nacht mit ihrem SSH-Schlüssel als root an (Hostschlüssel
  beim ersten Kontakt gemerkt) und ruft `proxmox-backup-client` auf; „Verbindung prüfen“ zeigt System und Client-Version
  und bietet bei fehlendem Client „Client installieren“ an (`apt-get install proxmox-backup-client`, nur auf Klick, mit
  Ausgabe). Jeder Server bekommt einen eigenen Token `pk95-hosts@pbs!lx-<name>` mit `DatastoreBackup` nur auf seinem
  Datastore bzw. Namespace – er kann nichts anderes lesen. Das Geheimnis bleibt in der Appliance und erreicht den
  Server nur über die Standardeingabe der SSH-Sitzung, nie in einer Befehlszeile oder Datei; Entfernen widerruft Token
  und Rechte. Gesichert wird je Ordner ein Archiv plus „Systeminfo“ (System, Netzwerk, Platten, RAID/LVM/ZFS, Dienste,
  Pakete, Crontabs) als `host/<name>`; Fehlschläge wiederholt die Appliance stündlich bis zu dreimal und meldet sich
  dann (Ereignis, Hinweis in der Übersicht). Stände, Dateien (nur Administratoren, über Proxmox VE) und Befehle zum
  Zurückholen gibt es auf der Seite des Servers, die Liste mit letzter Sicherung und Fehler auch im Monatsbericht.
  „Backup-Server sichern“ legt für einen verbundenen Backup-Server mit SSH-Zugang einen Eintrag an, der seine
  Konfiguration (`/etc/proxmox-backup`, `/etc/network`, `/etc/systemd/system`) über diesen Zugang sichert – auf einen
  anderen Backup-Server, wenn es einen gibt, sonst mit Warnung auf ihn selbst.
- **Sicherung der Appliance selbst:** Datenbank, SSH-Schlüssel, Zertifikat und die Konfiguration des lokalen PBS
  (`/etc/proxmox-backup`, Mount-Units) werden täglich mit einem Wiederherstellungs-Passwort verschlüsselt (AES-256-GCM,
  scrypt) als Gruppe `host/pk95proxbackup` im Namespace `pk95-appliance` in die Datastores geschrieben (dort hat kein
  Proxmox-VE-Speicher Leserechte) und wandern so auf die Wechselplatten. Das Ziel
  ist wählbar (Einstellungen → Sicherung → Ziel): automatisch alle festen Datastores der Appliance (ohne
  eigenen Backup-Server: aller Backup-Server) oder selbst gewählte, auch auf einem externen PBS. Eine
  neue Appliance lässt sich bei der Ersteinrichtung aus der Datei oder später aus einem Datastore wiederherstellen.

## Wiederherstellen

- **Wiederherstellen** aus jeder Sicherung als neuer Gast (das Original bleibt unberührt).
- **Dateien aus Sicherungen:** Ordner durchklicken, Dateien einzeln oder Ordner als ZIP laden. Der geöffnete Ordner
  bleibt beim Wechsel des Stands offen (fehlt er dort, zeigt die Appliance den Ordner darüber). **Versionen** einer Datei:
  in welchen Ständen es sie gibt, wann sie sich geändert hat oder verschwunden ist – jede Fassung direkt ladbar.
  Bei VMs benennt die Appliance die Partitionen nach ihrem Inhalt („Windows (C:)“, „Linux-System (/)“,
  „EFI-Startpartition“, „Nicht lesbar“ …) und zeigt oben alle Laufwerke mit „Laufwerk C: öffnen“; hat eine VM nur ein
  Laufwerk mit Daten, öffnet es sich gleich.
- **Datei direkt in den Gast zurückschreiben** (Bediener und Administratoren): eine einzelne Datei bis 100 MiB aus
  der Sicherung zurück in den laufenden Gast, von dem sie stammt – nie in einen anderen Gast, nicht aus
  Host-Sicherungen. Das Ziel ist der ursprüngliche Pfad und lässt sich ändern (Linux `/…`, Windows `C:\…`; der Ordner
  muss vorhanden sein). Gibt es die Datei schon, bleibt sie, und die zurückgeholte kommt als
  `Name.wiederhergestellt-JJJJMMTT-HHMM.Endung` daneben; ersetzt wird nur mit Haken bei „Vorhandene Datei ersetzen“
  (Besitzer und Rechte der alten Datei bleiben). VMs über den Gast-Agent (Teile von 45 KiB, dann ein Befehl im Gast:
  `sh` bzw. PowerShell), Container per SSH auf den Knoten und `pct push` (SSH-Zugang unter Proxmox-VE-Hosts). Die
  Datei kommt erst an ihren Platz, wenn Größe und SHA-256 im Gast stimmen; Reste werden bei Fehlern entfernt. Jede
  Rückschreibung steht unter Ereignisse und im Protokoll (wer, welcher Gast, welcher Pfad).
- **Einzelne Disk zurückholen:** aus einer VM-Sicherung nur eine Platte zurückholen und zusätzlich an eine VM hängen
  (die eigene oder eine andere auf demselben Proxmox VE) – an der VM wird nichts überschrieben, eine laufende VM sieht
  die Disk sofort. Proxmox VE stellt nur ganze VMs wieder her; die Appliance spielt die Sicherung darum unter einer
  freien ID auf dem Knoten der Ziel-VM zurück, hängt die Disk um (`move_disk` an eine andere VM) und löscht die
  Hilfs-VM mit den übrigen Disks wieder. Der Dialog zeigt den nötigen Platz und den Fortschritt; braucht das Recht
  VM.Config.Disk und einen Speicher, der Disks umhängen kann (LVM, LVM-Thin, ZFS, Verzeichnis, Ceph …).
- **Notfall-Wiederherstellung** (Wiederherstellen → Notfall-Wiederherstellung): nach einem Totalausfall mehrere oder
  alle Server in einem Rutsch aus einem Datastore auf einen Knoten zurückholen – in Stufen: zuerst Domänencontroller,
  DNS und Firewall, dann Datenbanken, dann der Rest. Jeder Server kommt unter seiner ID mit seinen MAC-Adressen zurück,
  startet und muss laufen, bevor der nächste folgt. Fehlt dem neuen Knoten eine Netzwerkbrücke, kommt die Karte an die
  gewählte Brücke. Fortschritt, Restzeit und Verlauf stehen auf der Seite; Abbrechen lässt den laufenden Server fertig werden.
- **Wiederherstellungszeit (RTO)** je Gast (VMs & Container): wie lange das Zurückholen dauern würde – gemessen beim
  Restore-Test des Gastes (Zurückspielen plus Start, bis er antwortet), sonst aus der Geschwindigkeit anderer
  Restore-Tests und der Datenmenge, ohne Restore-Test mit angenommenen 100 MB/s. Mit einer Ziel-Zeit (für alle oder je
  Gast) warnt die Appliance, wenn ein Gast länger bräuchte.
- **Sicherungsnachweis** (VMs & Container bzw. Wiederherstellen → „Nachweis“): für Versicherung, Prüfer oder Kunden
  ein druckbares Dokument (HTML/PDF) für einen Zeitraum und alle oder ausgewählte Server – je Server erfolgreiche und
  fehlgeschlagene Läufe, Tage mit Sicherung, längste Lücke, zuletzt gesichert, letzter Restore-Test, dazu wo die
  Sicherungen heute liegen (Backup-Server, außer Haus, USB) und ein Feld für die Unterschrift. Laufdaten reichen sechs
  Monate zurück; auch Kunden mit der Rolle „Dateien wiederherstellen“ können ihn erstellen.

## Restore-Tests

- **Restore-Tests nach Zeitplan:** wöchentlich (auch alle 2–4 Wochen) oder monatlich – am ersten bis vierten oder
  letzten Wochentag bzw. an einem Datum (auch Monatsletzter), jeden Monat oder alle 2, 3, 4, 6 oder 12 Monate ab einem
  Startmonat. Der Dialog zeigt den Plan in Klartext und die nächsten Termine. Fehlt in Proxmox VE ein Speicher für den
  Datastore, trägt die Appliance ihn für den Lauf ein und entfernt ihn danach samt seinem Zugang auf dem Backup-Server –
  außer er wird inzwischen anders genutzt. Vorhandene Speicher und die Sicherungen bleiben unberührt. Auf Wunsch prüft
  der Test auch Dienste: Er schaut im Gast nach, ob die angegebenen TCP-Ports lauschen (VMs über den Gast-Agenten,
  Container über SSH zum Knoten), und wartet darauf so lange, wie der Plan es erlaubt (5 Minuten, einstellbar bis 60).
- **Restore-Test je Datastore:** Das Kalender-Symbol auf der Karte legt einen Plan für diesen Datastore an. Restore-Tests hängen
  USB-Datastores selbst ein und danach wieder aus.

## Datastores und Backup-Server

- **Datastores** auf einer freien (virtuellen) Platte, einer **NFS-/SMB-Freigabe** oder in einem Verzeichnis,
  mit Aufbewahrung (keep-last/daily/weekly/…), Prüfung (Verify) und Speicherfreigabe (Garbage Collection) nach Zeitplan.
- **Cloud-Speicher (S3):** Datastore im Bucket eines S3-Anbieters (Proxmox Backup Server 4) als Kopie außer Haus.
  Der Assistent unter Datastores → „Cloud (S3)“ kennt Hetzner Object Storage, Backblaze B2, Wasabi, Amazon S3,
  Cloudflare R2 und eigene S3-Server (MinIO, Ceph …): Anbieter und Schlüssel eintragen, Bucket wählen und prüfen,
  Cache-Verzeichnis (64–128 GiB empfohlen), Aufbewahrung und auf Wunsch den nächtlichen Kopierjob anlegen. Falsche
  Schlüssel fallen sofort auf; der Secret Key wird nur an den Backup-Server weitergegeben. Die Sicherungskette zählt
  die Cloud als Kopie außer Haus.
- **Vorhandener PBS:** weitere Backup-Server per API-Token einbinden; Kopierjobs zwischen den Servern (z. B. Außer-Haus-Kopie).
  Der Kopierjob-Dialog verbindet die beiden Server selbst: Er zeigt die Adresse, unter der das Ziel die Quelle erreicht
  (TCP 8007 vom Ziel zur Quelle), prüft die Verbindung vom Ziel aus und legt auf der Quelle einen eigenen Token an,
  der nur die kopierten Datastores lesen darf.
- **PBS in Proxmox VE eintragen** mit einem Klick: Die Appliance legt auf dem PBS einen eigenen Token an, der nur diesen
  Datastore benutzen darf, und trägt den Speicher in Proxmox VE ein.
- **Namespaces:** Sichert Proxmox VE in einen Namespace (z. B. einen je Cluster), zählen diese Sicherungen überall mit –
  Sicherungskette, Wiederherstellen, Restore-Tests, Notfall-Wiederherstellung, Langzeitschutz, Löschalarm und die Liste
  der Sicherungen eines Datastores. Zum Wiederherstellen nutzt die Appliance einen Speicher, der genau diesen Namespace
  liest, und trägt ihn bei Bedarf selbst ein.
- **Namespaces verwalten** (Datastores → Ordner-Symbol): alle Namespaces eines Datastores als Baum, je Namespace die
  Zahl der Sicherungen und Gäste, ihre Größe (vor Deduplizierung) und wer ihn benutzt – Speicher in Proxmox VE (auch die
  von Restore-Tests), Kopierjobs auf allen verbundenen Backup-Servern (Quelle oder Ziel), Wechselplatten-Sätze,
  Linux-Server und die Sicherung der Appliance (`pk95-appliance`). Administratoren legen neue Namespaces an (Regeln wie
  in PBS: Buchstaben, Ziffern, `- . _`, höchstens 31 Zeichen je Ebene und 7 Ebenen) und löschen einen Namespace nur,
  wenn er leer ist (auch alles darunter) und nichts ihn benutzt; ist eine Quelle nicht erreichbar, bleibt Löschen
  gesperrt. Sicherungen werden dabei nie gelöscht – die Appliance fragt den Backup-Server ohne „delete-groups“, er
  lehnt einen Namespace mit Sicherungen also selbst ab. Die Wurzel und `pk95-appliance` bleiben immer. USB-Platten
  zeigen ihre Namespaces, solange sie eingehängt sind.
- **Bandbreite und Zeitfenster:** je Backup-Server Grenzen für Empfangen und Senden – immer oder zu festen Zeiten
  (z. B. Mo–Fr 7–19 Uhr), für alle oder bestimmte Adressen (Traffic Control von PBS). Je Kopierjob eine Obergrenze und
  „spätestens fertig um“: Läuft die Kopie dann noch, hält die Appliance sie an, der nächste Lauf setzt fort. Für
  Cloud-Ziele ein Upload-Limit.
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
- **Platzprognose:** Die Appliance merkt sich täglich die Belegung jedes Datastores (beim ersten Start ein Jahr
  rückwirkend aus dem Verlauf des Backup-Servers, Wechselplatten an den Tagen, an denen sie stecken) und rechnet das
  Wachstum der letzten Wochen weiter. Datastores zeigt „voll ca. …“, ein Klick öffnet Verlauf, Prognose und was hilft
  (Speicherfreigabe, kürzere Aufbewahrung, nur die neuesten Stände auf die Platten, mehr Platz). 30 und 7 Tage vorher
  kommt eine Meldung, die Übersicht zeigt es ebenfalls.

## USB-Platten

- **Wechselplatten (USB):** Sätze aus zwei oder mehr Platten, die täglich oder wöchentlich getauscht werden – am PBS
  oder per USB-Durchreichung an dieser VM. Kopieren beim Anstecken und/oder zur Uhrzeit, aufräumen, aushängen,
  Meldung „kann abgezogen werden“, Erinnerung, wenn eine Platte lange nicht dran war. Mit **Wechselplan** bekommt
  jede Platte ihre Wochentage – auch „1. bis 5. Freitag im Monat“, gerade/ungerade Kalenderwoche oder zwei Platten,
  die sich Tag für Tag abwechseln („abwechselnd A/B“, läuft über Wochenende und Monatsende weiter; Vorlagen
  „Mo–Do + Freitag 1–5“ und „2 Platten abwechselnd“) –, die Liste zeigt „heute dran“, und auf Wunsch meldet die
  Appliance eine falsche Platte.
  Lässt sich eine Platte nicht mehr lesen (beschädigtes Dateisystem), steht dort die Empfehlung **„Neu aufsetzen“**:
  formatieren, neu befüllen und danach zur Kontrolle von der Platte zurücklesen (ein defektes USB-Gehäuse fällt so auf).
  Liegt auf den Platten nur die neueste Sicherung, kann die Appliance das auf Wunsch selbst tun und die Kopie wiederholen –
  aber erst, wenn die Prüfung der Sicherungen auf dem Backup-Server fehlerfrei war (sonst lag der Fehler dort) und auf der
  Platte nichts liegt, was es auf dem Backup-Server nicht mehr gibt (etwa die letzte Sicherung eines gelöschten Gastes).
  Sonst bleibt die Platte unverändert, und die Appliance meldet den Grund.
- **Archiv-Platten (USB):** einmalige Sicherung auf eine eigene Platte zum Mitnehmen oder Einlagern über Jahre –
  nur die neueste Sicherung je Server, auf Wunsch nur ausgewählte Server, danach vollständig geprüft und ausgehängt.
  Später anstecken und „Prüfen“ liest alles erneut; zum Wiederherstellen erscheint die Platte als Quelle.
- **Archiv-Platte als Quelle:** Zum Wiederherstellen erscheint die Platte erscheint als Quelle „Archiv: <Name>“ (Dateien oder ganze VMs/CTs).
- **Fremde Platten einlesen:** USB-Platte mit dem Datastore eines anderen Backup-Servers (Kundenplatte, altes Archiv)
  einbinden, ohne etwas zu löschen – danach wiederherstellen und automatisch per Restore-Test prüfen.
- **Fremde Platten:** Steckt an einem Backup-Server mit Wechselplatten eine USB-Platte, die zu keinem Datastore gehört
  (neu, von anderswo oder eine Platte des Satzes, deren Datastore nicht mehr passt), zeigt die Seite Wechselplatten sie
  an – zum Hinzufügen oder um sie als fehlende Platte des Satzes neu einzurichten (formatieren und neu befüllen).
- **Abgezogen ohne Aushängen:** Wird eine Wechsel- oder Archiv-Platte im eingehängten Zustand gezogen, meldet die
  Appliance das, entfernt den verwaisten Mount und liest die Platte nach der nächsten Kopie zur Kontrolle zurück.
  Bleibt ein Mount zurück, obwohl der Backup-Server den Datastore schon als ausgehängt meldet, löst sie ihn ebenfalls
  (mit Kommandozeilen-Zugang zum Server).

## Schutz

- **Verschlüsselte Sicherungen:** Proxmox VE verschlüsselt jede Sicherung vor dem Versand (AES-256-GCM), auf dem
  Backup-Server, den Wechsel- und Archiv-Platten liegen nur verschlüsselte Daten. Einschalten je Speicher unter
  Schutz → Verschlüsselung oder beim Eintragen eines Datastores; ein Schlüssel kann für mehrere Speicher und
  Cluster gelten. Die Appliance verwahrt die Schlüssel (auch in ihrer eigenen Sicherung), trägt sie für
  Wiederherstellungen und Restore-Tests selbst ein und erinnert, bis eine Kopie außer Haus liegt – als
  Papierschlüssel mit QR-Code oder als Datei. Beim Import prüft sie den Fingerabdruck und findet Tippfehler.
  Bestätigt Proxmox VE das Eintragen eines neuen Schlüssels nicht (Fehler, Zeitüberschreitung), bleibt er als
  „nicht bestätigt“ gespeichert; verwendet ihn kein Speicher, lässt er sich löschen.
- **Schlüssel des alten Systems:** Verschlüsselte Sicherungen brauchen zum Wiederherstellen den Schlüssel des alten Systems: unter Einstellungen →
  Verschlüsselung importieren (Datei, Papierschlüssel oder `/etc/pve/priv/storage/<speicher>.enc` des alten Clusters).
- **Löschschutz:** Proxmox VE darf je Speicher nur noch sichern und lesen, aber nichts löschen – übernimmt
  jemand Proxmox VE (Erpressersoftware), bleiben die Sicherungen auf dem Backup-Server. Die letzte Sicherung jedes
  Monats und Jahres lässt sich automatisch schützen (wird weder aufgeräumt noch gelöscht), einzelne Stände per Klick.
  Verschwinden alle Sicherungen eines Servers oder mehr als ein Fünftel eines Datastores auf einmal, kommt Alarm.
- **Auffällige Sicherungen:** Die Appliance liest aus jeder Sicherung auf den Backup-Servern, wie viele neue Daten
  hinzukamen. Sind es mindestens 1 GiB und mehr als das Fünffache des Üblichen (Median der letzten 14 Sicherungen) –
  typisch für einen Verschlüsselungstrojaner – oder ist eine Sicherung nur noch halb so groß wie sonst, kommt eine
  Warnung (Übersicht, VMs & Container, Mail/Telegram/Push). Die letzte unauffällige Sicherung des Servers wird
  geschützt, bis jemand die Meldung als geprüft markiert – auch wenn mehrere auffällige aufeinander folgen. Beim
  Wiederherstellen sind beide Stände markiert, und beim auffälligen steht, was daran ungewöhnlich war.
- **Prüfergebnisse verständlich:** Schlägt eine Prüfung (Verify) fehl, liest die Appliance das Protokoll. Stände, die
  das Aufräumen während der stundenlangen Prüfung entfernt hat, gelten nicht als Fehler („Ohne Befund“ unter Aufgaben,
  keine Fehlermeldung). Echte Schäden erscheinen je Server mit Datum und Fehler – in der Übersicht, beim Datastore und
  als Meldung, mit dem Rat, die betroffenen Server neu zu sichern.

## Festplatten und Updates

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
- **Update per Klick:** die Appliance sieht zweimal täglich bei GitHub nach (übertragen wird nur die Versionsnummer),
  prüft die Prüfsumme, testet das neue Programm vor dem Einsetzen und kehrt von selbst zur alten Version zurück, wenn
  die neue dreimal nicht startet. Auf Wunsch installiert sie neue Versionen selbst nach Plan (Wochentage, Uhrzeit);
  kopiert sie gerade auf eine USB- oder Archiv-Platte, läuft ein Restore-Test oder ein Systemupdate, wartet sie bis zu
  drei Stunden, sonst folgt das Update zum nächsten Termin. Nach dem Update meldet sie, was neu ist.

## Meldungen, Berichte und Dokumentation

- **Überwachung und Benachrichtigung** (E-Mail, Telegram, ntfy, Gotify, Webhook): fehlgeschlagene Aufgaben, Server offline,
  Datastore fast voll, Freigabe weg, Wechselplatte fertig oder überfällig. Telegram: Bot bei @BotFather anlegen,
  ihm schreiben (oder in die Gruppe aufnehmen), „Chat-ID ermitteln“ liest die Chat-ID aus; Screenshots und Berichte
  der Restore-Tests kommen als Bilder und Datei mit.
- **Mails über Microsoft 365** (Benachrichtigungen → Microsoft 365, danach unter Kanäle „Versand über“ wählen): statt
  über einen Mailserver gehen alle Mails der Appliance über Microsoft Graph hinaus, also Benachrichtigungen, Berichte
  und Einladungen. Zwei Wege: **App-Zugang der Firma** (auch gemeinsame Postfächer; ein globaler Administrator meldet
  sich einmal mit einem Code an, dann legt die Appliance die App „PK95 ProxBackup“ mit der Berechtigung `Mail.Send` und
  einem Schlüssel für zwei Jahre selbst an, seine Anmeldung wird nicht gespeichert; oder von Hand mit Verzeichnis-ID,
  Anwendungs-ID und Clientschlüssel) und **Mit einem Konto anmelden** (ein einzelnes Postfach, auch ein privates bei
  Outlook.com). Lesen darf die Appliance kein Postfach.
  - Mit `Mail.Send` aus Entra ID darf die App im Namen **aller** Postfächer der Firma senden. „Nur für eines“ gibt ihr
    das Recht stattdessen in Exchange Online, die Appliance zeigt die fertigen PowerShell-Befehle.
  - 30 Tage bevor ein selbst angelegter Schlüssel abläuft, steht das auf der Übersicht. Noch einmal einrichten gibt
    derselben App einen neuen. Bei einem von Hand angelegten kennt die Appliance das Datum nicht.
  - Microsoft nimmt rund 4 MB je Mail an. Sind die Anhänge größer, bleiben die größten weg, und die Mail sagt das.
  - Die Mails liegen nicht unter „Gesendet“. Die Appliance muss `login.microsoftonline.com` und `graph.microsoft.com`
    erreichen (Port 443), von außen braucht es nichts.
- **Was wohin** (Benachrichtigungen → Was wohin): je Kanal (E-Mail, Telegram, Push) und Art – Sicherungen, Kopierjobs,
  USB- und Archiv-Platten, Prüfungen, Auffällige Sicherungen, Speicherplatz, Festplatten, Erreichbarkeit, Updates,
  Konten, Änderungen an der Einrichtung, Monatsbericht – **Alles**, **Nur Probleme** (Warnungen und Fehler, z. B.
  Updates nur, wenn etwas schiefgeht) oder **Aus**; dazu je Kanal eine Mindeststufe.
- **Gestörter Benachrichtigungsweg:** Kommt eine Meldung über E-Mail, Telegram oder Push nicht an, steht das einmal
  unter Ereignisse und geht über die Wege, die noch funktionieren; die Übersicht und die Seite Benachrichtigungen
  zeigen den Fehler, bis der Weg wieder zustellt (eine erfolgreiche Testnachricht reicht) oder ein Administrator
  ihn „Als behoben markieren“ lässt – das steht mit Namen unter Ereignisse. Bei Verschlüsselung
  „keine“ meldet sich die Appliance auch ohne TLS am Mailserver an (interne Relays ohne STARTTLS); die Testmail
  lässt sich an eine eigene Adresse schicken.
- **Abfrage durch das Monitoring** (Einstellungen → API-Zugriff): Checkmk, Zabbix, Uptime Kuma, Prometheus oder
  PK95 Monitoring lesen über `GET /api/status` den Zustand der Appliance – dieselben Hinweise wie auf der Übersicht,
  dazu Gesamtzustand (`ok`, `warning`, `critical`), letzte Sicherung, USB-Kopie und Restore-Test, Backup-Server,
  Cluster, Belegung der Datastores und Wechselplatten-Sätze; mit `?format=prometheus` als Prometheus-Metriken
  (`pk95pb_status`, `pk95pb_issues`, `pk95pb_last_backup_timestamp_seconds` …). Zugang über einen API-Token
  (`Authorization: Bearer pk95pb_…`), den ein Administrator anlegt – gültig 30 Tage bis unbegrenzt, nur einmal
  angezeigt, jederzeit widerrufbar. Ein Token liest nur diese Abfrage und kann nichts ändern; falsche Tokens zählen
  wie falsche Passwörter, Anlegen und Widerrufen stehen unter Ereignisse.
- **Ausfall erst nach fünf Minuten:** Antwortet ein Backup-Server oder Proxmox VE nicht, zeigt die Übersicht das sofort,
  eine Meldung geht aber erst nach fünf Minuten ohne Antwort hinaus. War er vorher zurück, zum Beispiel nach einem
  Update seiner Dienste, steht das nur unter Ereignisse.
- **Ruhe bei Updates und Neustarts:** Je Update kommt eine Meldung mit dem Ergebnis („Updates eingespielt und neu
  gestartet, nach etwa 2 Minuten wieder erreichbar“) statt einer je Schritt; die Schritte stehen unter Ereignisse.
  Startet die Appliance einen Backup-Server selbst neu, meldet sie ihn nicht als ausgefallen – erst wenn er nach
  15 Minuten nicht zurück ist.
- **Monatsbericht:** am 1. jedes Monats per Mail, Telegram oder Push – Sicherungen je Server, USB-Kopien,
  Restore-Tests, Festplatten, Backup-Server, Archiv-Platten und alle Hinweise des Vormonats, vollständig als
  HTML-Datei (druckbar als PDF); jederzeit unter Benachrichtigungen → Monatsbericht ansehbar.
- **Notfallhandbuch** (Verwaltung → Notfallhandbuch): ein druckbares Dokument für den Tag, an dem alles weg ist –
  Ansprechpartner, Reihenfolge beim Wiederherstellen und wo was liegt (eigene Angaben), was bei welchem Ausfall zu tun
  ist (Gast kaputt, Knoten weg, Appliance weg, alles weg), Adressen und Fingerabdrücke der Backup-Server, Datastores,
  Proxmox-VE-Knoten mit Host-Sicherung, Speicher mit Verschlüsselung und Löschschutz, wo welcher Server gesichert ist,
  Wechselplatten mit Wechselplan, Archiv-Platten, Schlüssel-Fingerabdrücke und Konten – ohne Passwörter und ohne
  Schlüssel. Nach „Als ausgedruckt vermerken“ prüft die Appliance alle sechs Stunden, ob der Ausdruck noch stimmt,
  und meldet, welche Abschnitte sich geändert haben; nach einem halben Jahr erinnert sie ans Durchsehen.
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
