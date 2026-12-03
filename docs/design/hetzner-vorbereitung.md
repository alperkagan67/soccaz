# Betrieb auf einem eigenen Server: Vorbereitung (Entwürfe)

Dieses Papier ersetzt keine Anleitung. Die Schritte stehen im [Einseiter für den Betreiber](go-live-runbook.md); hier steht nur, wo was liegt und welche Handschritte als Skript **entworfen** sind. Nichts davon ist eingebunden, installiert oder auf einem Server gelaufen.

## Wo was steht

| Thema | Stelle |
|---|---|
| Server einrichten, Netz (nur 22, 80, 443), Kostenübersicht | Runbook, Abschnitte 1 und 12 |
| Domain, DNS und HTTPS | Runbook, Abschnitt 2 |
| Code, Einstellungen, Geheimnisse je Server neu | Runbook, Abschnitte 3 bis 3d |
| Start, Migration, Smoke-Test, Admin 1 | Runbook, Abschnitte 4 bis 6 |
| Sicherung, zweite Kopie, Wiederherstellungsprobe | Runbook, Abschnitte 7, 12.3, 12.4 |
| Verschlüsselung und Löschregel der zweiten Kopie (Entwurf) | [backup-verschluesselung.md](backup-verschluesselung.md) |
| Testumgebung (Staging) aufbauen und prüfen | [pilot-staging-checkliste.md](pilot-staging-checkliste.md), Runbook Abschnitte 3a, 10, 10a |
| Rückweg und Update | Runbook, Abschnitte 8 und 9, [notaus.md](notaus.md) |
| Server-Protokolle | Runbook, Abschnitt 14 |

## Entwürfe unter `scripts/entwurf/`

Alle haben den Trockenlauf als Standard (`DRY_RUN=1`) und enthalten keine Adressen, Zugangsdaten oder Schlüssel.

- `server-vorpruefung.sh.entwurf`: liest nur (Docker, Compose, Dateien vorhanden, freier Platz, Datenbank- und App-Port nicht nach außen offen, Bindungen nur auf den Rechner selbst zählen nicht).
- `env-vollstaendig.sh.entwurf`: vergleicht die Namen der Vorlage mit der Konfiguration (fehlt, leer, Beispielwert). Gibt nie Werte aus; im Trockenlauf wird die Konfiguration nicht gelesen. Erkannt werden nur Zeilen der Form `NAME=…` am Zeilenanfang: `export NAME=…` wird nicht erkannt und als fehlend gemeldet.
- `staging-pruefung.sh.entwurf`: prüft von außen, ohne Zugangsdaten, nur die Testumgebung: Startseite und Anmeldung gesperrt (401), Zustandsabfrage offen, Webhook ohne gültige Signatur abgewiesen (400, eine leere Testanfrage), alter Webhook-Pfad geschützt, Suchmaschinen ausgesperrt. Die Anmeldung mit Zugang und die Google-Rückleitung bleiben Handarbeit; die Umgebungsmarke prüft Runbook 3a.
- `update-mit-pruefung.sh.entwurf`: die Update-Reihenfolge aus Abschnitt 9 mit Abbruch bei lokalen Änderungen oder falschem Zweig, Pull nur vorwärts, Gesundheitsprüfung.

## Was vor einer Verwendung noch fehlt

- Prüfung durch den Betreiber auf einem Testserver (die Entwürfe sind nur durch Textprüfungen und einen Probelauf mit erfundenen Dateien belegt).
- Umbenennen ohne `.entwurf` und Einbinden in das Runbook wären ein eigener Schritt mit Prüfung.
- Die Namen, die leer bleiben dürfen, kennt das Vergleichsskript nicht: es meldet sie, der Betreiber entscheidet nach dem Runbook.
