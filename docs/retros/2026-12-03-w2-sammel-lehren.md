## Retro w2 Sammellehren (L9 Admin-Look, A7/A7b, A3/A3b, Doku) – 2026-12-03
Quellen: CI-Rot von #627, Prüferbefunde zu A7/A7b, Meldungen des Task Managers. Verfasser: worker-2. Nur Notiz, kein Regelentscheid; Vorschläge gehen gesammelt an den Orchestrator.

**Was lief gut:** Doku-Pflege als ein Sammelbranch pro Tag (Audit, Backlog, Retros) ohne Einzel-PRs; Prüfer bekommen Einzelbilder mit Bildliste und Texte als `.txt`, dadurch war jeder Befund klar zuordenbar.

**Was ging schief** (Symptom / Ursache / Fix, dazu Regressionstest)
| # | Symptom | Ursache | Fix | Regressionstest |
|---|---|---|---|---|
| 1 | #627 rot: rohe `.click()` im E2E, Kleintext 13 px, Select 41 px hoch | Messregeln (e2e-click-guard, Text ≥14 px, Tippfläche ≥44 px) nicht vor dem Push lokal gegen die neuen Seiten gelaufen | `clickReady`, Schriftgröße im Admin-Look, `height: 2.75rem` (Tailwind-Layer schlägt `min-height`) | Mess-Test in `tests/e2e/look-admin.spec.ts` |
| 2 | A7b-Prüfer: Status „Läuft“ bei Start in 4 Tagen, Spiel mit anderem Datum | Seed-Zeiten passten nicht zum Status | Zeiten per temporärem Skript stimmig gesetzt, vor der Aufnahme Zeit und Status gegenlesen | Aufnahme-Checkliste (unten) |
| 3 | Bilder mit mitten im Bild stehender Leiste und Leerstreifen | `position: fixed` wurde für das Ganzseiten-Bild auf `static` gesetzt | Fenster so hoch wie die Seite, ohne Umbau der Seite | Aufnahmeskript |
| 4 | Bild mit „Verbinde …“ (Live-Verbindung) | zu früh fotografiert | Aufnahmeskript wartet darauf und meldet sonst einen Fehler | Aufnahmeskript |
| 5 | Drei Seiten zeigen Zahlungstexte bei ausgeschalteten Zahlungen (Backlog 434, 435) | Anzeigetexte prüfen den Zahlungsschalter nicht einzeln | Backlog-Einträge; Bilder im Papier mit Vermerk | Vorschlag: Test „Zahlungen AUS: kein Zahlungstext“ je Seite |
| 6 | Falsche Behauptung in der Bildliste („neuer Look“ bei Seiten nur mit dunkler Haut) und falsches Bild 11c (Anmeldeseite statt privatem Profil) | Behauptung aus der Planung statt aus dem Code übernommen | Beschriftung je Bild gegen den Code geprüft, Bild als angemeldetes Mitglied | Bildliste mit Spalte „Aussehen“ |
| 7 | Die Löschliste für Branches enthielt einen frisch angelegten Branch mit neuer Arbeit (`feat/suche-schalter` eines anderen Workers) | Die Liste stammte aus einer **veralteten Momentaufnahme**, und „Vorfahr von `main`“ schließt neu angelegte, noch leere Branches ein, die gleich Arbeit bekommen | Der Task Manager nahm den Branch aus; Liste frisch gegen `origin/main` neu berechnet, mit der Regel: Inhalt in `main` **und** in keinem Worktree ausgecheckt **und** Spitzen-Commit **älter als heute**; Ergebnis danach 0 | Regel im Vergleichsskript (Klasse A streng), Liste direkt vor dem Löschen neu erzeugen |

**Prävention (Vorschlag an t2q, nicht umgesetzt):**
00. **Löschlisten für Branches** immer direkt vor dem Löschen frisch berechnen; nur Branches mit Inhalt in `main`, ohne Worktree und mit Spitzen-Commit älter als heute; frisch angelegte oder heute bewegte Branches nie → Ziel: Hinweis an Task Manager und Worker, keine Regeländerung.
0. **Ende-Beleg nach jedem schweren Lauf** (Dev-Server, Browser, Build, Vitest): die Prozessliste (`tasklist`: eigene `node`- und `chrome-headless-shell`-Prozesse) und die Port-Prüfung (`netstat`, Ports 3101 bis 3104 frei, Antwort von `curl` leer), nicht nur das Beenden des Auftrags (TaskStop); beides steht in der Meldung (Anlass: Server mit abgekoppelten Kindprozessen, der Port blieb belegt) → Ziel: Hinweis an die Worker, keine Regeländerung.
1. Aufnahme-Checkliste vor jeder Bildabgabe: Zeit und Status im Bild stimmig, kein „Verbinde …“, kein Link/Port/Token im Seitentext, Behauptung je Bild gegen den Code → Ziel: Notiz in `docs/ux/` (Aufnahmeregeln).
2. Neue Look-Seiten vor dem Push mit den Mess-Tests lokal prüfen (Text, Tippfläche, Klick-Regel) → Ziel: Hinweis in der Task-Vorlage der Look-Aufträge, keine Regeländerung.
