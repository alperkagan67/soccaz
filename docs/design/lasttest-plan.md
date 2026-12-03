# Lasttest: Plan und Entwurfsskript

Ziel: vor großem Andrang wissen, ob die Seiten, die viele gleichzeitig öffnen, schnell genug bleiben. **Nur auf der Testumgebung oder lokal, nie gegen die echte Domain im Betrieb.** Es wird nichts installiert: Bordmittel sind `curl`, `xargs` und `awk`.

## Szenarien (nur Lesen, ohne Anmeldung)

| Nr | Was | Pfad | Stufen (gleichzeitig / Abrufe) | Beobachten |
|---|---|---|---|---|
| S1 | Zustandsabfrage (Grundlast) | `/api/health` | 5 / 100 | Zeiten als Vergleichswert |
| S2 | Startseite | `/` | 5 / 100, 10 / 200, 20 / 400 | 95-%-Wert, Fehler |
| S3 | Turnierseite eines Probeturniers | `/turniere/<id>` | wie S2 | dito, Datenbank-Last |
| S4 | Turnierliste | `/turniere` | 10 / 200 | dito |

Auf der Testumgebung steht ein Zugangsschutz davor: ohne Zugangsdaten misst man nur die Ablehnung (401). Für S2 bis S4 deshalb **lokal** gegen einen Produktions-Build messen, oder der Betreiber hinterlegt die Zugangsdaten selbst in `~/.netrc` auf seinem Rechner (das Skript kennt sie nie).

## Nicht abgedeckt

Angemeldete Seiten, Schreibvorgänge, Live-Kanäle (dauerhafte Verbindungen) und Zahlungen. Dafür bräuchte es Testkonten und ein eigenes Werkzeug; das ist ein eigener Auftrag.

## Grenzwerte (Vorschlag, vom Betreiber zu bestätigen)

Keine Fehlerantworten; 95-%-Wert unter 1,5 Sekunden bei 10 gleichzeitigen Abrufen. Darüber: erst messen, wo die Zeit liegt (Server, Datenbank, Netz), nicht raten.

## Ablauf

1. Vorher: Sicherung, keine echten Nutzer zur selben Zeit.
2. Je Szenario von der kleinsten Stufe an; bei Fehlern abbrechen.
3. Nebenher auf dem Server `docker stats --no-stream` mehrmals ansehen.
4. Ergebnis mit Stand (Commit), Servergröße und Uhrzeit notieren.

Skript: `scripts/entwurf/lasttest.sh.entwurf` (Trockenlauf als Standard, höchstens 20 gleichzeitig und 500 Abrufe). Noch nicht gegen eine echte Anwendung gelaufen.
