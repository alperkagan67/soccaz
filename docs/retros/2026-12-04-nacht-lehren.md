## Retro Backlog-Lauf – 2026-12-04

Entwurf von worker-2 aus dem eigenen Lauf; wo nicht selbst gesehen, steht „Meldung“. Keine Regel ist damit geändert.

Was lief gut: Gegenproben je neuem Test und frische Prüfer haben Lücken vor dem Merge gezeigt (zum Beispiel, welche Grenze eines Tests von außen gar nicht prüfbar ist).

Was ging schief: Symptom / Ursache / Fix

| Nr | Symptom | Ursache | Fix | Regressionstest |
|---|---|---|---|---|
| 1 | CI von #682 rot | #682 benennt eine Beschriftung um; der inzwischen gemergte Browser-Test aus #680 nutzte die alte | Beschriftung im Test nachgezogen, mit #682 gemergt | `tests/e2e/l11-spieler.spec.ts` (E2) |
| 2 | Browser-Tests störten sich gegenseitig | zwei Specs nutzten denselben Testnutzer-Schlüssel | eigene Schlüssel mit #680 | Wächter `tests/unit/e2e-testnutzer-eindeutig.test.ts` (#686, beim Schreiben noch offen) |
| 3 | Port galt als frei, obwohl belegt | Filter auf das Zustandswort „LISTENING“, das deutsche Windows schreibt es anders | Muster `0.0.0.0:0` und `[::]:0` | keiner (Handgriff); Regelkandidat 41 |
| 4 | Dev-Server startete nicht, der Browser-Lauf traf den Server eines anderen Workers und danach keinen mehr (14 Fehlschläge ohne Aussage) | Start ohne Slot-Zuteilung für diesen Lauf; Port nur kurz vorher geprüft | auf Zuteilung gewartet, Start nur bei freiem Port, Wiederholung 14 von 14 | keiner (Ablauf) |
| 5 | Prüferlauf gefährdet (Meldung) | ein Prüfer verschob `node_modules` mit `mv` zwischen Kopien, während ein anderer die Quelle nutzte | je Prüfer eine eigene Kopie | keiner (Ablauf) |
| 6 | Auf dem Handy (390 px) mit langen Namen stand ein Knopf erst bei 846 px (Meldung) | Layout-Änderung im Lobby-Stapel zu 357; erst beim Browser-Lauf eines darüberliegenden Zweigs bemerkt | im Stapel behoben | `tests/e2e/lobby-stand.spec.ts` („Handy 390 mit langen Namen“) |
| 7 | Erstnutzer-Läufe brauchten Sonderzustände (Veranstalter-Freischaltung, Bezahlpause, Hallenpreis) | Zustände erst während des Laufs hergestellt (Meldung) | Seeds und Zugänge vorab, zum Beispiel `scripts/seed-veranstalter.mts` | keiner (Vorbereitung) |

Prävention (Vorschläge, höchstens 3; Entscheid beim Orchestrator):

1. Nach jedem Merge, der Browser-Tests oder sichtbare Wörter ändert, die offenen PRs sofort mit `gh pr update-branch` nachziehen und ihre Wörter gegen die neuen Tests suchen → AGENTS-SETUP.md (Task Manager).
2. Prüfer-Kopien gehören genau einem Prüfer: nichts daraus verschieben, solange der Lauf läuft; neue Kopie mit eigenem `npm ci` → AGENTS-SETUP.md (ergänzt die Regel zu Prüfer-Kopien in CLAUDE.md).
3. Layout-Änderungen in der Lobby werden mit `tests/e2e/lobby-stand.spec.ts` belegt, bevor ein Zweig darauf gestapelt wird → AGENTS-SETUP.md (Task-Vorlage).
