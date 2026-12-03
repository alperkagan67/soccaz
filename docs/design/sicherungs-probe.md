# Sicherung regelmäßig prüfen (Anleitung, Entwurf)

Eine Sicherung ohne Wiederherstellungsprobe gilt nicht als Sicherung. Die Werkzeuge gibt es schon; dieses Blatt sagt nur, **wann welches** dran ist. Es wird kein neues Skript angelegt.

| Probe | Womit | Was sie belegt | Was sie nicht belegt |
|---|---|---|---|
| Kurzprobe auf dem Server | `sh scripts/restore-test.sh` (Runbook, Abschnitt 7) | Die neueste Sicherung lässt sich in eine Wegwerf-Datenbank einspielen, Tabellen und Nutzer sind da | Vollständigkeit gegen den Stand beim Sichern; die zweite Kopie |
| Gründliche Probe | `node scripts/restore-test.mjs <Sicherung>` (BETRIEB.md, „Restore-Probe“) | Zeilenzahlen gegen das Manifest, Summen und Beweiskette, je PASS/WARN/FAIL/SKIP | Die Sicherung des Hosters |
| Zweite Kopie | Datei von dort in einen **eigenen** Ordner holen (nicht nach `backups`) und mit der gründlichen Probe prüfen | Die Kopie ist lesbar und vollständig | Verschlüsselung (noch Entwurf: [backup-verschluesselung.md](backup-verschluesselung.md)) |

## Ablauf der gründlichen Probe auf einem eigenen Rechner

1. Sicherung **und** die gleichnamige `.manifest.json` in einen eigenen Ordner holen. Die Dateien enthalten personenbezogene Daten: nicht in Cloud-Ordner, nicht in das Repository, nach der Probe löschen.
2. Nur gegen eine **lokale** Datenbank laufen lassen (das Skript legt dort eine Wegwerf-Datenbank `restore_check_*` an und rührt sonst nichts an): Aufruf und Voraussetzungen stehen in [BETRIEB.md](../BETRIEB.md), „Restore-Probe“.
3. Ergebnis lesen: jedes `FAIL` ist ein Befund; `WARN` und `SKIP` nachlesen, nicht übergehen.
4. Datum, Datei, Ergebnis und Dauer notieren (ohne Inhalte der Datenbank).

## Wann

- nach der ersten Einrichtung, bevor echte Daten entstehen,
- danach monatlich,
- zusätzlich nach jeder Änderung an `scripts/backup-loop.sh` und nach Datenbank-Änderungen mit neuen Tabellen.

## Wenn die Probe scheitert

Nichts löschen. Sofort eine neue Sicherung ziehen (`docker compose exec backup sh /backup-loop.sh once`) und diese prüfen; die gescheiterte Datei aufheben. Zurückspielen in die echte Datenbank nur nach [notaus-wiederherstellen.md](notaus-wiederherstellen.md).

Stand: Diese Anleitung wurde nicht auf einem Server durchgespielt.
