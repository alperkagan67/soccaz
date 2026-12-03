# Lasttest: Plan und Entwurfsskript

Ziel: vor großem Andrang wissen, ob die Seiten, die viele gleichzeitig öffnen, schnell genug bleiben. **Nur auf der Testumgebung oder lokal, nie gegen die echte Domain im Betrieb.** Es wird nichts installiert: Bordmittel sind `curl`, `xargs` und `awk`.

## Szenarien (nur Lesen, ohne Anmeldung)

| Nr | Was | Pfad | Stufen (gleichzeitig / Abrufe) | Beobachten |
|---|---|---|---|---|
| S1 | Zustandsabfrage (Grundlast) | `/api/health` | 5 / 100 | Zeiten als Vergleichswert |
| S2 | Startseite | `/` | 5 / 100, 10 / 200, 20 / 400 | 95-%-Wert, Fehler |
| S3 | Turnierseite eines Probeturniers | `/turniere/<id>` | wie S2 | dito, Datenbank-Last |
| S4 | Turnierliste | `/turniere` | 10 / 200 | dito |

Auf der Testumgebung steht ein Zugangsschutz davor: ohne Zugangsdaten misst man nur die Ablehnung (401). Das Skript kennt und liest **keine** Zugangsdaten; S2 bis S4 werden deshalb **lokal** gegen einen Produktions-Build gemessen, auf der Testumgebung nur S1.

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

## Probelauf gegen eine Attrappe (2026-12-03, Windows, Git Bash)

Ein kleiner lokaler Testserver stand an der Stelle der Anwendung. Trockenlauf ohne Abruf; 100 und 500 Abrufe kamen vollständig an, nur als GET; Fehlerantworten und ein nicht erreichbares Ziel enden mit Exit 1; zu große Zahl, Klammern im Pfad und fremdes Ziel ohne Bestätigung brechen mit Exit 2 ab, ohne Abruf.

**Grenze der Messung:** Das Skript startet je Abruf ein eigenes `curl`. Antwortet der Server schnell, sind deshalb weniger Anfragen gleichzeitig offen als eingestellt: bei 60 ms Antwortzeit höchstens 6 bis 7 von 20, erst bei 1 s und mehr die vollen 20. Die Stufe in der Tabelle ist also eine Obergrenze, keine Zusage. Unter Linux ist der Start schneller; gemessen ist das hier nicht.
