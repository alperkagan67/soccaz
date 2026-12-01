# Notaus (für den Nutzer; Stand 2026-12-01, nicht durchgespielt)
## 1. Alle Agenten stoppen
**Fenster schließen reicht NICHT.** Eigenes PowerShell-Fenster:
```
hc server stop                                   # alle Herdr-Terminals (einzeln: hc ls, hc interrupt <t>)
Get-CimInstance Win32_Process -Filter "Name='claude.exe' OR Name='codex.exe'" | Select-Object ProcessId, Name
Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='bash.exe' OR Name='chrome-headless-shell.exe'" | Select-Object ProcessId, Name, CreationDate
Get-NetTCPConnection -State Listen -LocalPort 3100,3101,3102,3103,3104,3122 -ErrorAction SilentlyContinue | Select-Object LocalPort, OwningProcess
```
**Editor und Desktop-Apps mit Agenten schließen**, Reste mit `taskkill /PID <PID> /T /F` (3100 ist Ihrer). **Am sichersten: Windows neu starten.** Erwartet: Zeile 2 und 4 leer.
**Cloud** (läuft ohne PC): Aufgaben und Sitzungen auf `claude.ai/code/routines` und claude.ai beenden.

## 2. GitHub-Zugang sperren
1. **Auto-Merge aus** (solange angemeldet): `gh pr list -R alperkagan67/soccaz --state open --json number,autoMergeRequest`, je Treffer `gh pr merge <nr> -R alperkagan67/soccaz --disable-auto`; im Repository **Settings → General → Pull Requests → „Allow auto-merge“** abwählen.
2. **Auf github.com**, Profilbild → **Settings**: **Applications** → Reiter **„Authorized OAuth Apps“** („GitHub CLI“, „Git Credential Manager“: **Revoke**) **und** **„Authorized GitHub Apps“** sowie **„Installed GitHub Apps“**; **Developer settings → Personal access tokens**; **SSH and GPG keys**. Unbekanntes widerrufen.
3. **Lokal:** `gh auth logout --hostname github.com` (kann je nach Version nur lokal löschen: Schritt 2 ist der Widerruf). Windows-**Anmeldeinformationsverwaltung → Windows-Anmeldeinformationen**: Einträge zu `github.com` entfernen.
4. **Beleg:** `gh auth status` ohne Anmeldung; `cmdkey /list | findstr /i github` leer; `ssh -T git@github.com` meldet `Permission denied (publickey)` („Hi …“ = Zugang lebt noch); im Projektordner `git push --dry-run origin HEAD:refs/heads/notaus-zugangstest`: **nur** Anmeldeaufforderung (abbrechen) oder Anmeldefehler zählt; „new branch“ = Zugang lebt noch.

## 3. socaz.de zurücksetzen
Auf dem Server; **auf Staging im ganzen Abschnitt** `sh scripts/staging-compose.sh` statt `docker compose`. **Vor JEDEM Deploy** (nur wenn der laufende Stand funktioniert), **noch im alten Stand, vor `git pull`**:
```
cd ~/soccaz && git rev-parse HEAD | tee ~/letzter-guter-stand
docker image tag socaz-app:latest socaz-app:vorher
docker compose exec -T backup sh /backup-loop.sh once </dev/null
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
 Fehlt das Image: Zeile 2 und 3 durch `docker compose up -d --build` ersetzen. Wenn `app` „healthy“ ist, **auf dem eigenen Rechner** (Server hat kein Node): `node scripts/smoke.mjs https://socaz.de --turnier-only --zahlungen-aus`, **mit `--apple`, wenn Apple eingeschaltet ist**. Für die Korrektur später: **erst** die Vorbereitung oben, **dann** `git switch main && git pull && docker compose up -d --build`.
- **Ausgabe nicht leer:** Migrationen laufen **nur vorwärts**. **Nicht** blind zurücksetzen; niemand zum Klären da: `docker compose stop app` (Daten bleiben).
- **Sicherung zurückspielen** nur bei beschädigten Daten oder wenn der alte Code nicht läuft; **alles seit der Sicherung geht verloren**, Entscheidung nur durch Sie. Welche Datei?
```
cd ~/soccaz && cat ~/letzte-gute-sicherung; ls -lt backups | head -5
```
 Andere Datei (neuer: Runbook 13.2; neuer Server: 12.4): `echo backups/<Datei> > ~/letzte-gute-sicherung`. Dann **als ein Block**:
```
cd ~/soccaz && f="$(cat ~/letzte-gute-sicherung)" && test -s "$f" && gunzip -t "$f" \
 && gunzip -c "$f" | tail -n 10 | grep -q "PostgreSQL database dump complete" \
 && cp "$f" ~/restore-quelle.sql.gz \
 && docker compose exec -T backup sh /backup-loop.sh once </dev/null \
 && docker compose stop app \
 && docker compose exec -T db psql -v ON_ERROR_STOP=1 -U socaz -d postgres -c "drop database socaz with (force)" -c "create database socaz owner socaz" </dev/null \
 && gunzip -c ~/restore-quelle.sql.gz | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U socaz -d socaz \
 && echo FERTIG || echo STOPP
```
 `STOPP`: nicht wiederholen. `FERTIG`: weiter wie „Leere Ausgabe“ (neuer Server: `docker compose up -d`). **UNGETESTET auf dem Server.**

## 4. Erreichbarkeits-Check (Handy)
UptimeRobot auf `https://socaz.de/api/health`, mit **Testalarm**: Einrichtung und Vergleich in [`erreichbarkeit-check.md`](erreichbarkeit-check.md).
