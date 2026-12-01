# Notaus (für den Nutzer; Stand 2026-12-01, nicht durchgespielt)

## 1. Alle Agenten stoppen
**Fenster schließen reicht NICHT** (Herdr-Agenten laufen unter `herdr-core`, andere unter einem Editor). Eigenes PowerShell-Fenster:
```
hc server stop                                   # alle Herdr-Terminals (einzeln: hc ls, hc interrupt <t>)
Get-CimInstance Win32_Process -Filter "Name='claude.exe' OR Name='codex.exe'" | Select-Object ProcessId, Name
Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='bash.exe' OR Name='chrome-headless-shell.exe'" | Select-Object ProcessId, Name, CreationDate
Get-NetTCPConnection -State Listen -LocalPort 3100,3101,3102,3103,3104,3122 -ErrorAction SilentlyContinue | Select-Object LocalPort, OwningProcess
```
**Editor und Desktop-Apps mit Agenten schließen.** Reste mit `taskkill /PID <PID> /T /F` beenden (3100 ist Ihrer). **Am sichersten: Windows neu starten**, Herdr und Editor zu lassen, erneut prüfen. Erwartet: Zeile 2 und 4 leer (3 zeigt auch Harmloses).
**Cloud** (läuft auch ohne PC): geplante Aufgaben und Sitzungen auf `claude.ai/code/routines` und claude.ai beenden. GitHub arbeitet weiter.

## 2. GitHub-Zugang sperren
1. **Auto-Merge aus** (solange angemeldet): `gh pr list -R alperkagan67/soccaz --state open --json number,autoMergeRequest`, je Treffer `gh pr merge <nr> -R alperkagan67/soccaz --disable-auto`; im Repository **Settings → General → Pull Requests → „Allow auto-merge“** abwählen.
2. **Auf github.com**, Profilbild → **Settings**: **Applications** → Reiter **„Authorized OAuth Apps“** („GitHub CLI“, „Git Credential Manager“: **Revoke**) **und** **„Authorized GitHub Apps“** sowie **„Installed GitHub Apps“**; **Developer settings → Personal access tokens**; **SSH and GPG keys**. Unbekanntes und Agenten-Zugänge widerrufen.
3. **Lokal:** `gh auth logout --hostname github.com` (kann je nach Version nur lokal löschen: Schritt 2 ist der Widerruf). Windows-**Anmeldeinformationsverwaltung → Windows-Anmeldeinformationen**: Einträge zu `github.com` entfernen.
4. **Beleg:** `gh auth status` ohne Anmeldung; `cmdkey /list | findstr /i github` leer; `ssh -T git@github.com` abgelehnt; im Projektordner `git push --dry-run origin main` verlangt eine Anmeldung oder scheitert.

## 3. socaz.de zurücksetzen
**Vor JEDEM Deploy** (nur wenn der laufende Stand funktioniert), auf dem Server (Staging: `sh scripts/staging-compose.sh` statt `docker compose`):
```
cd ~/soccaz && git rev-parse HEAD | tee ~/letzter-guter-stand
docker image tag socaz-app:latest socaz-app:vorher
docker compose exec backup sh /backup-loop.sh once
f="$(ls -1t backups/socaz-*.sql.gz | head -1)"
find "$f" -mmin -10 | grep -q . && gunzip -c "$f" | tail -n 10 | grep -q "PostgreSQL database dump complete" && echo "$f" | tee ~/letzte-gute-sicherung || echo STOPP
```
Erwartet: der Dateiname; bei `STOPP` **nicht deployen**. **Zurück:** erst prüfen, ob Migrationen dazukamen:
```
cd ~/soccaz && git diff --name-only "$(cat ~/letzter-guter-stand)" HEAD -- drizzle
```
- **Leere Ausgabe** (ohne Neubau):
```
cd ~/soccaz && git switch --detach "$(cat ~/letzter-guter-stand)"
docker image tag socaz-app:vorher socaz-app:latest
docker compose up -d --no-build --no-deps --force-recreate app
docker compose ps app
```
 Fehlt das Image: statt der zweiten bis dritten Zeile `docker compose up -d --build`. Wenn `app` „healthy“ ist: **auf dem eigenen Rechner** im Projektordner (der Server hat kein Node) `node scripts/smoke.mjs https://socaz.de --turnier-only --zahlungen-aus`, **mit `--apple`, wenn Apple eingeschaltet ist**. Später: `git switch main && git pull`.
- **Ausgabe nicht leer:** Migrationen laufen **nur vorwärts**. **Nicht** blind zurücksetzen; ist niemand zum Klären da: `docker compose stop app` (Seite aus, Daten bleiben).
- **Sicherung zurückspielen** nur bei beschädigten Daten oder wenn der alte Code nicht läuft; **alles seit der Sicherung geht verloren**, Entscheidung nur durch Sie:
```
cd ~/soccaz && f="$(cat ~/letzte-gute-sicherung)" && echo "$f" && gunzip -c "$f" | tail -n 10 | grep -c "PostgreSQL database dump complete"
```
 Erwartet: die **gute** Datei von vor dem Deploy und `1`, sonst **STOPP**. Dann in eine **leere** Datenbank (die erste Zeile sichert den kaputten Stand):
```
docker compose exec backup sh /backup-loop.sh once
docker compose stop app
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U socaz -d postgres -c "drop database socaz with (force)" -c "create database socaz owner socaz"
gunzip -c "$f" | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U socaz -d socaz
```
 Danach die Schritte unter „Leere Ausgabe“. **Löschschritt ungeprüft.** Server verloren: Runbook 12.4.

## 4. Erreichbarkeits-Check (Handy)
Endpunkt `https://socaz.de/api/health` mit Datenbankprüfung gibt es schon (`200`, bei Datenbankausfall `503`). **Empfehlung: UptimeRobot** (gratis, gewerblich laut Terms erlaubt, 5 Minuten; Vergleich und Quellen: [`erreichbarkeit-check.md`](erreichbarkeit-check.md)). App aufs Handy. **Testalarm:** zweiter Monitor auf `https://socaz.de/gibt-es-nicht`; **keine** Meldung am Handy = nicht fertig. Danach löschen.
