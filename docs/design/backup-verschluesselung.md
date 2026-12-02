# Sicherungen verschlüsseln und Löschregel für die zweite Kopie (Entwurf)

Stand: 2026-12-02 · Anwaltspaket Punkt 4d · Verfasser: worker-3 · Status: **Entwurf zur Freigabe, nichts ist eingebaut, nichts ist installiert.** Dieses Dokument ändert weder `scripts/backup-loop.sh` noch `docker-compose.yml` noch das Runbook (12.3) noch einen laufenden Auftrag. Rechts- und Fristfragen beantwortet dieser Entwurf nicht; sie stehen als Frage K9 in `docs/loop/KANZLEI-FRAGEN.md`.

## 1. Ist-Stand (aus dem Code und aus `docs/BETRIEB.md`)

- Der Dienst `backup` (Image `postgres:17-alpine`) schreibt täglich 03:30 UTC eine Sicherung `socaz-<zeit>.sql.gz` und ein Manifest nach `./backups`; Aufbewahrung 14 Tage (`KEEP_DAYS`, heutiger Standard).
- Die Dateien sind **nicht verschlüsselt**. Wer Zugriff auf `./backups` oder auf die zweite Kopie hat, liest alle Daten.
- Die zweite Kopie (Hetzner Storage Box) entsteht nur mit dem Skript aus dem Runbook, Abschnitt 12.3: es löscht und überschreibt dort nie. Eine **Löschregel für die zweite Kopie gibt es nicht**: Dateien bleiben dort, bis jemand sie von Hand entfernt.

## 2. Vorschlag: Verschlüsselung mit `age` (Entscheid steht beim Task Manager und beim Nutzer)

`age` ist ein **neues Werkzeug** für dieses Projekt. Dieser Abschnitt ist ein Vorschlag, keine Installation.

| Angabe | Inhalt |
|---|---|
| Quelle | Projekt `FiloSottile/age` auf GitHub (Go, ein einzelnes Programm, kein Dienst). Lizenz und Versionsangaben **laut Release-Seite, vom Betreiber zu prüfen**. |
| Version | Vorschlag: eine ältere, feste Version (laut Release-Seite zuletzt v1.3.2 vom 2026-08-29; v1.4.0 vom 2026-12-01 ist sehr neu). Alle Angaben zu Versionen und Daten **laut Release-Seite, vom Betreiber zu prüfen**; dieser Entwurf behauptet sie nicht. |
| Prüfsumme und Signatur | **Nennt der Betreiber** nach Prüfung auf der Release-Seite. Dieser Entwurf enthält keine Prüfsumme und lädt nichts herunter. |
| Warum `age` | Verschlüsselung mit einem **öffentlichen Schlüssel**: der Server kennt nur den öffentlichen Teil und kann Sicherungen schreiben, aber nicht lesen. Kein Passwort-Management auf dem Server. |
| Alternativen ohne neues Werkzeug | `gpg` (im Image paketierbar, mehr Konfiguration) oder `openssl enc` mit Passphrase-Datei (schwächer, die Passphrase müsste auf den Server). Empfehlung des Entwurfs: `age`. |

### Risiken

1. **Verlust des privaten Schlüssels = alle verschlüsselten Sicherungen unlesbar.** Der private Schlüssel liegt nie auf dem Server, nie im Repository, nie im Image; er wird offline an mindestens zwei getrennten Orten verwahrt. Die Wiederherstellungsprobe (`scripts/restore-test.mjs`) entschlüsselt vor jedem Einspielen und gilt erst dann als bestanden.
2. **Keine Schlüssel oder Passwörter in Dateien dieses Repositorys.** Die Entwürfe enthalten nur Platzhalter.
3. **Das Backup-Image enthält `age` nicht.** Ein Einbau wäre eine spätere, eigene Freigabe (Image- oder Compose-Änderung mit Versionsfestlegung); sie gehört nicht in diesen PR.
4. **Verschlüsseln und Manifest:** Das Manifest (Zeilenzahlen, Summen) enthält keine Nutzerdaten, wird aber mit der Sicherung gemeinsam verwahrt; ob es ebenfalls verschlüsselt wird, entscheidet die Freigabe.

## 3. Ablauf (Entwurf)

1. `backup-loop.sh` erzeugt wie heute `socaz-<zeit>.sql.gz` (unverändert).
2. Ein **nachgelagerter Schritt** verschlüsselt jede neue Datei an den öffentlichen Schlüssel: `socaz-<zeit>.sql.gz.age` (Entwurf: `scripts/entwurf/backup-verschluesseln.sh.entwurf`). Vorher prüft der Entwurf, dass `age` vorhanden ist und die Quelle nicht leer und als gzip lesbar ist (`gzip -t`, wie das Offsite-Skript im Runbook 12.3); erst wenn die verschlüsselte Datei vollständig geschrieben und nicht leer ist, darf die Klartextdatei entfernt werden. Der Entwurf läuft mit `bash` (nicht `sh`, wegen `pipefail`) und standardmäßig als **Trockenlauf**; er zeigt nur an, was er täte.
3. Die zweite Kopie bekommt **nur die verschlüsselten Dateien**. **Voraussetzung, heute nicht erfüllt:** Der `rsync`-Aufruf im Runbook 12.3 kopiert aktuell die **Klartext-Dateien** `socaz-*.sql.gz` (Muster `$SRC`, ohne Unterscheidung). Erst nach einer Änderung dieses Aufrufs (eigene Freigabe, Runbook-Änderung außerhalb dieses PR) bekommt die zweite Kopie nur `*.sql.gz.age`; bis dahin liegt dort weiter Klartext.
4. Wiederherstellen: erst entschlüsseln (privater Schlüssel, offline), dann wie bisher nach `docs/design/notaus-wiederherstellen.md`. Wer entschlüsselt, tut es auf einem getrennten Rechner, nie auf dem Produktionsserver.
5. **Schlüsselwechsel:** neuer Schlüssel für neue Sicherungen; alte Sicherungen bleiben mit dem alten Schlüssel lesbar, solange sie aufbewahrt werden; den alten privaten Schlüssel erst verwerfen, wenn die letzte damit verschlüsselte Sicherung abgelaufen ist.

## 4. Löschregel für die zweite Kopie (Entwurf)

- **Ist-Stand lokal:** 14 Tage (`KEEP_DAYS`). **Offener Vorschlag für die zweite Kopie:** eine feste, kurze Aufbewahrung (Vorschlag zur Diskussion: 30 Tage ab Anlage). Die richtige Frist hängt an der Löschpflicht bei Konto-Löschung; das ist eine **Frage an die Kanzlei (K9)**, keine Entscheidung dieses Entwurfs.
- **Wer löscht:** ein eigener Aufräum-Lauf (Entwurf: `scripts/entwurf/kopie-aufraeumen.sh.entwurf`), der **nur Dateien namentlich nennt, deren Alter die Frist überschreitet**. Standard ist der Trockenlauf (Liste, keine Löschung). Kein `sync`, kein `--delete`, kein rekursives Löschen, keine Platzhalter außerhalb des Musters `socaz-*.sql.gz.age`.
- **Kein Überschreiben:** Das Runbook 12.3 bleibt unverändert; die Löschregel läuft getrennt vom Kopieren und wird erst nach Freigabe als Job eingerichtet.
- **Beginn der Frist:** Das Alter einer Datei ist ihre Änderungszeit (`mtime`), `rsync -a` erhält sie. Die `.age`-Datei entsteht erst bei der Verschlüsselung; ihre Frist beginnt daher mit der **Verschlüsselung**, nicht mit der Datenbank-Sicherung (so gewollt; ob der Beginn früher liegen muss, ist Teil von K9).
- **Offener Punkt:** Unfertige Zwischendateien (`.socaz-*`, `*.part`; das Runbook schließt sie vom Kopieren aus) und Klartext-Altbestand in der zweiten Kopie erfasst das Aufräum-Muster nicht. Wie sie behandelt werden (einmaliger Bestandslauf von Hand), ist noch zu entscheiden.
- **Konto-Löschung und Sicherungen:** Sicherungen werden nicht einzeln bereinigt. Gelöschte Konten stehen bis zum Ablauf der Aufbewahrung in älteren Sicherungen. **Pflicht-Schritt nach jeder Wiederherstellung:** die seit der Sicherung gelöschten Konten erneut löschen (Liste aus dem Eingriffsprotokoll). Die rechtliche Einordnung dieser Frist ist Teil von K9.

## 5. Prüfpunkte vor einer Freigabe

- [ ] Version, Datum, Prüfsumme und Signatur von `age` vom Betreiber auf der Release-Seite geprüft und im Betriebsprotokoll vermerkt.
- [ ] Schlüsselpaar auf einem getrennten Rechner erzeugt; privater Schlüssel an zwei Orten offline verwahrt; nur der öffentliche Schlüssel (`age1…`) wird dem Server genannt.
- [ ] Verschlüsselung und Entschlüsselung mit einer Testdatei geprobt; danach `scripts/restore-test.mjs` mit einer entschlüsselten Sicherung.
- [ ] Trockenlauf des Aufräum-Skripts gegen eine Kopie der Dateinamen; erst danach ein echter Lauf.
- [ ] Freigabe für die Änderung von `backup-loop.sh` bzw. des Images (eigener Schritt, nicht Teil dieses PR).
- [ ] Der `rsync`-Aufruf im Runbook 12.3 ist so geändert (eigene Freigabe), dass die zweite Kopie nur `*.sql.gz.age` bekommt; Klartext-Altbestand dort ist geprüft und entfernt.
- [ ] Antwort der Kanzlei zu K9 liegt vor; Frist eingetragen.
