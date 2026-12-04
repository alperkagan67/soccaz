## Retro Backlog-Lauf, Teil 2 – 2026-12-04

Entwurf von worker-2 aus den Notizen des Task Managers (ab etwa 07:00) und den Review-Ergebnissen. Keine Regel ist damit geändert.

Was lief gut: Frische Prüfer mit Gegenproben haben fehlerhafte Testmuster vor dem Merge gefunden.

Was ging schief: Symptom / Ursache / Fix

| Nr | Symptom | Ursache | Fix | Regressionstest |
|---|---|---|---|---|
| 1 | Review lehnt zweimal ab: ein Testmuster ohne Backslash (`4ac96c69`, `tests/e2e/karte-lobby.spec.ts`) und ein Steuerzeichen 0x08 statt `\b` in einem Unit-Test (`d02842f7`) | Backslashes gingen verloren bzw. wurden umgedeutet; beim ersten Fall beim Schreiben über die Shell (laut Notiz), beim zweiten passt das Zeichen zum selben Weg (Vermutung) | `24d4ce7a` bzw. `baf88a99` | fehlt; Vorschlag: Wächter, der Steuerzeichen (außer Tab und Zeilenende) in `src` und `tests` ablehnt. Ein verlorener Backslash wird nur durch eine Gegenprobe sichtbar |
| 2 | Zwei Zweige, je für sich geprüft, widersprachen sich zusammengeführt (Lobby-Pause zu 361/363 gegen die Schritte zu 542: Fall `bereit-pause`) | beide ändern dieselben Lobby-Dateien; zusammen liefen sie erst spät | Entscheidung „Spielort hat Vorrang“, Stand von 542 in den anderen Zweig gemergt, Testlobby mit Spielort | `tests/e2e/bereit-pause.spec.ts` (im Zweig, noch nicht in `main`) |
| 3 | Fix-Zweige ließen die „bekannt rot“-Markierung (`test.fail`) stehen (473, 483, L11-Sammelzweig); die CI wäre mit „unerwartet bestanden“ rot geworden | die Zweige sind älter als die Prüf-Specs oder ändern keine Spec; vor der Push-Planung bemerkt | Marker je in einem eigenen Commit entfernt, Reihenfolge festgelegt | die Specs selbst melden es, aber erst im Browser-Lauf |

Prävention (Vorschläge; Entscheid beim Orchestrator):

1. Code und Tests mit Backslashes werden mit dem Edit-/Write-Werkzeug geschrieben, nicht über Shell-Befehle (`sed`, Heredoc); jedes neue Muster bekommt eine Gegenprobe, die rot wird → CLAUDE.md (Stolperfallen), dazu der Wächter aus Nr. 1 als Test.
2. Ändern wartende Stapel dieselbe Datei, wird früh ein Wegwerf-Merge gebildet und die betroffenen Specs darauf gefahren, bevor weiter gestapelt wird → AGENTS-SETUP.md (Task Manager).
3. Wer einen Fund behebt, sucht im selben Zweig nach `test.fail` und Ausnahmen mit der Backlog-Nummer (`git grep -n "<Nummer>" tests/e2e`) und entfernt sie vor der Fertig-Meldung → AGENTS-SETUP.md (Task-Vorlage).
