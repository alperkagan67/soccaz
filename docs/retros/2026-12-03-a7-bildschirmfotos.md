## Retro A7 Bildschirmfotos (Partner-Mappe) – 2026-12-03
Quellen: Prüferbefund zu A7 (nicht bestanden, Fix), Meldungen des Task Managers. Verfasser: worker-2. Nur Notiz, kein Regelentscheid. Die Bilder selbst liegen außerhalb des Repos.

**Was lief gut:** Die Aufnahme lief als ein Skript (Look lokal AN, Dev-Server, ein Chromium, danach AUS); jedes Bild wurde vor der Abgabe angesehen und der Prüfer konnte die Einzelbilder mit einer Bildliste (Datei, Ablauf, behaupteter Inhalt, Vermerk) prüfen.

**Was ging schief** (Symptom / Ursache / Fix, dazu Regressionstest)
| # | Symptom | Ursache | Fix | Regressionstest |
|---|---|---|---|---|
| 1 | Das Bild der Teamseite zeigte den vollen lokalen Einladungslink mit Port und Prüfwert | Das Feld wurde unverändert fotografiert; ich hatte nur auf Namen geprüft, nicht auf Links | Das Skript ersetzt das Feld vor der Aufnahme durch einen Platzhalter und bricht ab, wenn `127.0.0.1` oder ein 22-Zeichen-Prüfwert im Seitentext steht | Prüfung im Aufnahmeskript; zusätzlich ein Byte-Suchlauf im fertigen PDF |
| 2 | Der Prüfer konnte das PDF nicht ansehen (kein PDF-Renderer) | A7 wurde nur als PDF übergeben | Einzelbilder und `a7-liste.md` in einen Prüfordner außerhalb des Repos | Liste wird mit dem PDF aus derselben Quelle erzeugt |
| 3 | Bekannte Befunde im Entwicklungsstand (Push-Hinweis, leere Karte, zwei markierte Reiter, Helligkeitsnaht) standen unkommentiert im Papier | Die Bilder zeigen einen laufenden Entwicklungsstand | Vermerk je Bild im PDF („bekannter Befund“) | Vermerkliste im Generator, in der Bildliste gespiegelt |

**Prävention (Vorschlag an t2q, nicht umgesetzt):**
1. Bilder für Dritte (Kanzlei, Partner) immer aus einem Produktionsbau, nicht aus dem Entwicklungsserver, sobald die Seiten Entwickler-Hinweise zeigen können → Ziel: Notiz in `docs/ux/` (Aufnahmeregeln), keine Regeländerung.
2. Vor der Abgabe von Bildern ein Textsuchlauf auf Links, Ports, Schlüssel und Namen im Seitentext (nicht nur Sichtprüfung) → Ziel: Aufnahmeskript.
