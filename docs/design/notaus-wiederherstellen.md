# Notaus: Sicherung zurückspielen (Anlage zu [`notaus.md`](notaus.md), Abschnitt 3)
**Zusammen mit `notaus.md` ausdrucken.**

**UNGETESTET auf dem Server.** Nur bei beschädigten Daten oder wenn der alte Code nicht läuft. **Alles seit der Sicherung geht verloren** (Anmeldungen, Ergebnisse); Entscheidung nur durch Sie. Auf Staging `sh scripts/staging-compose.sh` statt `docker compose`.

## 1. Welche Datei?
```
cd ~/soccaz && cat ~/letzte-gute-sicherung; ls -lt backups | head -5
```
`~/letzte-gute-sicherung` stammt von **vor** dem letzten Deploy. Eine neuere geprüfte Sicherung (Runbook 13.2) so eintragen: `echo backups/<Datei> > ~/letzte-gute-sicherung`.

**ACHTUNG Datenverlust (neuer oder aus einem Hetzner-Backup wiederhergestellter Server):** der Spiegel-Auftrag löscht auf der Storage Box, was lokal fehlt; **eine** frische Sicherung kann um 03:45 UTC alle alten Kopien ersetzen. **Zuerst** den Auftrag entfernen (`crontab -l | grep -v soccaz-offsite.sh | crontab -`, auf neuem Server gar nicht einrichten), **dann** auf der Box den Ordner beiseitestellen und die Kopien auf den Server holen (Runbook 12.3, „Neuaufbau: Box-Kopien auf den Server holen“), erst danach wieder einrichten.

**Neuer Server** (der alte ist verloren): zuerst Runbook 1 bis 4, **ohne** den Offsite-Auftrag; dann die Kopien nach Runbook 12.3 („Neuaufbau“) nach `~/soccaz/backups` holen und die gewünschte Datei eintragen: `echo backups/<Datei> > ~/letzte-gute-sicherung`.

## 2. Zurückspielen (als EIN Block einfügen)
Er löscht die Datenbank nur, wenn die gewählte Datei vollständig ist **und** der jetzige Stand vorher wirklich gesichert wurde (geprüft wird der Inhalt, nicht die Meldung des Sicherungsskripts).
```
cd ~/soccaz && f="$(cat ~/letzte-gute-sicherung)" && test -s "$f" && gunzip -t "$f" \
 && gunzip -c "$f" | tail -n 10 | grep -q "PostgreSQL database dump complete" \
 && cp "$f" ~/restore-quelle.sql.gz && gunzip -t ~/restore-quelle.sql.gz \
 && touch ~/vor-sicherung \
 && docker compose exec -T backup sh /backup-loop.sh once </dev/null \
 && k="$(ls -1t backups/socaz-*.sql.gz | head -1)" && [ "$k" -nt ~/vor-sicherung ] \
 && gunzip -c "$k" | tail -n 10 | grep -q "PostgreSQL database dump complete" \
 && docker compose stop app \
 && echo "--- AB HIER WIRD GELOESCHT ---" \
 && docker compose exec -T db psql -v ON_ERROR_STOP=1 -U socaz -d postgres -c "drop database socaz with (force)" -c "create database socaz owner socaz" </dev/null \
 && gunzip -c ~/restore-quelle.sql.gz | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U socaz -d socaz \
 && echo FERTIG || echo STOPP
```

## 3. Danach
**Bei `FERTIG`: erst den Code entscheiden, DANN starten.**
- **Code in Ordnung** (Normalfall): `docker compose up -d`, dann `docker compose ps` (`app` „healthy“) und der Smoke-Test vom eigenen Rechner ([`notaus.md`](notaus.md), Abschnitt 3). Den Code **nicht** zurücksetzen.
- **Ausnahme:** der Code selbst ist kaputt **und** die eingespielte Datei stammt von **vor** diesem Deploy: **kein `up -d`** (es würde die Datenbank auf den neuen Stand migrieren), sondern direkt die Schritte „Leere Ausgabe“ aus [`notaus.md`](notaus.md).
- Lief `up -d` schon und `git diff --name-only "$(cat ~/letzter-guter-stand)" HEAD -- drizzle` ist **nicht** leer: **nicht** zurücksetzen.
- **Neuer Server:** jetzt den Offsite-Auftrag wieder einrichten (Runbook 12.3).

**Bei `STOPP`:** nicht wiederholen, die Meldung darüber ansehen.
- Steht darüber **`AB HIER WIRD GELOESCHT`**: die Datenbank ist leer oder halb eingespielt. **App NICHT starten** (kein `up -d`). `~/restore-quelle.sql.gz` und die neue Sicherung in `backups` **behalten**, Offsite-Auftrag entfernen (oben), in der Hetzner-Konsole einen **Snapshot** anlegen, Hilfe holen.
- Steht die Zeile **nicht** darüber: nichts wurde gelöscht. Lässt sich der jetzige Stand nicht sichern, Snapshot anlegen und Hilfe holen. Wurde `app` schon gestoppt: `docker compose up -d` startet sie wieder.
