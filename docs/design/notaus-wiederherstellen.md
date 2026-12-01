# Notaus: Sicherung zurückspielen (Anlage zu `notaus.md`, Abschnitt 3)

**UNGETESTET auf dem Server.** Nur bei beschädigten Daten oder wenn der alte Code nicht läuft. **Alles seit der Sicherung geht verloren** (Anmeldungen, Ergebnisse); Entscheidung nur durch Sie. Auf Staging `sh scripts/staging-compose.sh` statt `docker compose`.

## 1. Welche Datei?
```
cd ~/soccaz && cat ~/letzte-gute-sicherung; ls -lt backups | head -5
```
`~/letzte-gute-sicherung` stammt von **vor** dem letzten Deploy. Eine neuere geprüfte Sicherung (Runbook 13.2) so eintragen: `echo backups/<Datei> > ~/letzte-gute-sicherung`.

**ACHTUNG Datenverlust (neuer oder aus einem Hetzner-Backup wiederhergestellter Server):** der Spiegel-Auftrag löscht auf der Storage Box, was lokal fehlt; **eine** frische Sicherung kann um 03:45 UTC alle alten Kopien ersetzen. **Zuerst** den Auftrag entfernen (`crontab -l | grep -v soccaz-offsite.sh | crontab -`, auf neuem Server gar nicht einrichten), **dann alle** alten Kopien von der Box holen (Runbook 12.4) und nach `~/soccaz/backups` legen, erst danach wieder einrichten (Runbook 12.3).

**Neuer Server** (der alte ist verloren): zuerst Runbook 1 bis 4, **ohne** den Offsite-Auftrag. Die Datei vom zweiten Ziel auf Ihren Rechner holen (Runbook 12.4), von dort auf den Server bringen, dann eintragen:
```
scp socaz-<zeit>.sql.gz deploy@<Server-IP>:
ssh deploy@<Server-IP> 'sudo mkdir -p soccaz/backups && sudo cp socaz-<zeit>.sql.gz soccaz/backups/ && echo backups/socaz-<zeit>.sql.gz > letzte-gute-sicherung'
```

## 2. Zurückspielen (als EIN Block einfügen)
Er löscht die Datenbank nur, wenn die gewählte Datei vollständig ist **und** der jetzige Stand vorher wirklich gesichert wurde (geprüft wird der Inhalt, nicht die Meldung des Sicherungsskripts).
```
cd ~/soccaz && f="$(cat ~/letzte-gute-sicherung)" && test -s "$f" && gunzip -t "$f" \
 && gunzip -c "$f" | tail -n 10 | grep -q "PostgreSQL database dump complete" \
 && cp "$f" ~/restore-quelle.sql.gz \
 && docker compose exec -T backup sh /backup-loop.sh once </dev/null \
 && k="$(ls -1t backups/socaz-*.sql.gz | head -1)" && find "$k" -mmin -10 | grep -q . \
 && gunzip -c "$k" | tail -n 10 | grep -q "PostgreSQL database dump complete" \
 && docker compose stop app \
 && docker compose exec -T db psql -v ON_ERROR_STOP=1 -U socaz -d postgres -c "drop database socaz with (force)" -c "create database socaz owner socaz" </dev/null \
 && gunzip -c ~/restore-quelle.sql.gz | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U socaz -d socaz \
 && echo FERTIG || echo STOPP
```

## 3. Danach
- **`FERTIG`:** `docker compose up -d`, dann `docker compose ps` (`app` „healthy“) und der Smoke-Test vom eigenen Rechner (`notaus.md`, Abschnitt 3).
- **Den Code NICHT zusätzlich zurücksetzen.** Ausnahme: der Code selbst ist kaputt **und** die eingespielte Datei stammt von vor diesem Deploy; dann die Schritte „Leere Ausgabe“ aus `notaus.md`. Eine neuere Datei mit altem Code würde alten Code auf ein neueres Datenbankschema setzen.
- **`STOPP`:** nicht wiederholen, die Meldung darüber ansehen. Lässt sich der jetzige (kaputte) Stand nicht sichern, wird **nichts gelöscht**: in der Hetzner-Konsole einen **Snapshot** anlegen und Hilfe holen.
- Steht die Seite nach `STOPP` still (`app` wurde schon gestoppt): `docker compose up -d` startet sie wieder.
