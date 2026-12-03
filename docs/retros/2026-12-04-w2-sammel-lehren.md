## Retro w2 Sammellehren (L9 Admin-Look, A7/A7b, A3/A3b, Doku) – 2026-12-04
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

**Prävention (Vorschlag an t2q, nicht umgesetzt):**
1. Aufnahme-Checkliste vor jeder Bildabgabe: Zeit und Status im Bild stimmig, kein „Verbinde …“, kein Link/Port/Token im Seitentext, Behauptung je Bild gegen den Code → Ziel: Notiz in `docs/ux/` (Aufnahmeregeln).
2. Neue Look-Seiten vor dem Push mit den Mess-Tests lokal prüfen (Text, Tippfläche, Klick-Regel) → Ziel: Hinweis in der Task-Vorlage der Look-Aufträge, keine Regeländerung.
