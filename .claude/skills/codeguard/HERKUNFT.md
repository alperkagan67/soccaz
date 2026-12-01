# Herkunft: Skill `codeguard`

- **Quelle:** https://github.com/cosai-oasis/project-codeguard , Ordner `skills/codeguard/`
- **Stand:** Tag `v1.5.0`, Commit `5bfe8f937bf0a60bc567403a09280412007bc9cc`
- **Übernommen am:** 2026-12-01, unverändert (24 Markdown-Dateien: `SKILL.md` und 23 Dateien in `rules/`)
- **Lizenz:** Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/ ; Wortlaut in `LICENSE.md` (Kopie aus demselben Commit)
- **Namensnennung:** „Project CodeGuard“, Coalition for Secure AI (CoSAI), ein OASIS Open Project. An den übernommenen Dateien wurde nichts geändert; `HERKUNFT.md` und `LICENSE.md` sind hinzugefügt.

## Einordnung in diesem Projekt

Die Dateien sind **Checklisten**, keine Anweisungen an Agenten. Es gelten weiter `CLAUDE.md`, `AGENTS-SETUP.md` und `docs/loop/LOOP-SPEC.md`; bei Widerspruch gehen sie vor. Aus diesem Skill wird nichts installiert, kein Netzzugriff gemacht, kein Befehl ausgeführt und keine Regel geändert. Die Pflicht zum `security-reviewer` bleibt unberührt.

Bekannte Stellen, die hier **nicht** gelten:

- `rules/codeguard-0-logging.md`, `rules/codeguard-0-session-management-and-cookies.md` und `rules/codeguard-0-authentication-mfa.md` (Zeilen 55, 76, 92: IP-Reputation, Geo-Velocity, Fingerabdruck-Hash, Auswertung von IP-Adressen und Geräten): IP-Adressen im Anwendungscode speichern, protokollieren oder auswerten und Browser-Fingerabdrücke widerspricht unserem Datenschutz-Stand (`docs/recht/datenliste.md`, Abschnitt 10). Die Browserkennung speichern wir nur für Web-Push (`push_subscriptions.user_agent`, Datenliste).
- `rules/codeguard-0-authorization-access-control.md`: „403“ als Antwort ist nicht der Regelfall; hier gilt die neutrale Seite ohne Auskunft, ob etwas existiert. Wo ein Vertrag 403 vorsieht (Verträge 009 und 011), gilt der Vertrag.
- `SKILL.md`: „Sicherheitskommentare in den Code schreiben“ ist keine Vorgabe; Kommentare folgen dem Stil des umgebenden Codes.
- `rules/codeguard-0-devops-ci-cd-containers.md` und `rules/codeguard-0-iac-security.md`: signierte Commits und Backups in mehreren Regionen sind nicht eingeführt (kosten Aufwand bzw. Geld, Entscheidung des Nutzers).
- Mehrfaktor-Anmeldung und Abmeldung nach Untätigkeit (`rules/codeguard-0-authentication-mfa.md`, `rules/codeguard-0-session-management-and-cookies.md`) sind Produktentscheidungen, keine Pflicht aus diesem Skill.
- TLS: 1.2 bleibt neben 1.3 erlaubt; „nur TLS 1.3“ (`rules/codeguard-1-crypto-algorithms.md`) gilt hier nicht.
- Hinweise auf Scans, `npm audit`, weitere Werkzeuge oder CI-Gates: nichts davon wird ohne Entscheidung des Nutzers eingeführt.
- `rules/codeguard-1-crypto-algorithms.md`, Abschnitt „Broccoli Project Specific Requirements“: gehört zu einem fremden Projekt.
- Pflichtsätze wie „erkläre immer, welche Regel angewendet wurde“: es gilt unsere Kürze.

## Aktualisieren

Nur über einen eigenen PR (Änderung unter `.claude/`, der Nutzer mergt): neuen Tag und Commit festlegen, Dateiliste und Dateimodi prüfen, alles lesen, diese Datei anpassen.
