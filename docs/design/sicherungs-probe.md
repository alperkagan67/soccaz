# Sicherung regelmäßig prüfen (Anleitung, Entwurf)

Eine Sicherung ohne Wiederherstellungsprobe gilt nicht als Sicherung. Die Werkzeuge gibt es schon; dieses Blatt sagt nur, **wann welches** dran ist. Eingebunden ist nichts Neues; ein nicht ausführbarer Entwurf, der die Handschritte in einem Aufruf macht, steht unten.

| Probe | Womit | Was sie belegt | Was sie nicht belegt |
|---|---|---|---|
| Kurzprobe auf dem Server | `sh scripts/restore-test.sh` (Runbook, Abschnitt 7) | Die neueste Sicherung lässt sich in eine Wegwerf-Datenbank einspielen, Tabellen und Nutzer sind da | Vollständigkeit gegen den Stand beim Sichern; die zweite Kopie |
| Gründliche Probe | `node scripts/restore-test.mjs <Sicherung>` (BETRIEB.md, „Restore-Probe“) | Zeilenzahlen gegen das Manifest, Summen und Beweiskette, je PASS/WARN/FAIL/SKIP | Die Sicherung des Hosters |
| Zweite Kopie | Datei von dort in einen **eigenen** Ordner holen (nicht nach `backups`) und mit der gründlichen Probe prüfen | Die Kopie ist lesbar und vollständig | Verschlüsselung (noch Entwurf: [backup-verschluesselung.md](backup-verschluesselung.md)) |

## Ablauf der gründlichen Probe

**Maßgeblich ist der [Einseiter](go-live-runbook.md), Abschnitt 12.4** (Probe auf dem eigenen Rechner mit der zweiten Kopie, mit eigenem Schlüssel); Aufruf und Prüfungen: [BETRIEB.md](../BETRIEB.md), „Restore-Probe“. Hier nur, was leicht untergeht:

- Nur gegen eine **lokale** Datenbank (das Skript legt dort eine Wegwerf-Datenbank `restore_check_*` an); das Konto braucht das Recht, Datenbanken anzulegen.
- `psql` und `pg_dump` müssen mindestens so neu sein wie der Datenbank-Server.
- Die gleichnamige `.manifest.json` gehört dazu; ohne sie fehlt der Vergleich der Zeilenzahlen.
- Die Dateien enthalten personenbezogene Daten: nicht in Cloud-Ordner, nicht in das Repository, nach der Probe löschen.
- Jedes `FAIL` ist ein Befund; `WARN` und `SKIP` nachlesen, nicht übergehen. Datum, Datei, Ergebnis und Dauer notieren (ohne Inhalte der Datenbank).

## Entwurf: die Probe in einem Aufruf

`scripts/entwurf/restore-probe.sh.entwurf` macht die Handschritte aus Abschnitt 12.4: neueste Sicherung im Ordner wählen, Alter (Grenze 26 Stunden), Manifest, Packung und Vollständigkeit prüfen, erst dann `scripts/restore-test.mjs`. Trockenlauf ist der Standard; die Datenbank-Adresse kommt nur aus der Umgebung `RESTORE_ADMIN_URL`. Das Holen der Kopie vom zweiten Ziel bleibt Handarbeit (eigener Schlüssel, Abschnitt 12.4).

## Wann

- nach der ersten Einrichtung, bevor echte Daten entstehen,
- danach monatlich,
- zusätzlich nach jeder Änderung an `scripts/backup-loop.sh` und nach Datenbank-Änderungen mit neuen Tabellen.

## Wenn die Probe scheitert

Nichts löschen. Sofort eine neue Sicherung ziehen (`docker compose exec backup sh /backup-loop.sh once`) und diese prüfen; die gescheiterte Datei aufheben. Zurückspielen in die echte Datenbank nur nach [notaus-wiederherstellen.md](notaus-wiederherstellen.md).

Stand: Der Entwurf lief einmal lokal gegen eine Wegwerf-Datenbank mit erfundenen Daten (Sicherung wie `backup-loop.sh` erzeugt, dann Trockenlauf und echter Lauf: BESTANDEN; die Prüfungen der Schutz-Trigger entfallen bei leeren Büchern, die Beweiskette ist ohne externen Anker nur WARN). Mit einer echten Sicherung vom Server wurde nichts durchgespielt.
