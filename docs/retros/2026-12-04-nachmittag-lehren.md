## Retro Backlog-Lauf, Teil 3 – 2026-12-04

Entwurf von worker-2 aus eigenen Läufen, den Aufträgen des Task Managers und einer Meldung von worker-3. Keine Regel ist damit geändert.

Was lief gut: Probemerges mehrerer wartender Zweige haben einen Bruch ohne Textkonflikt vor dem Push gezeigt.

Was ging schief: Symptom / Ursache / Fix

| Nr | Symptom | Ursache | Fix | Regressionstest |
|---|---|---|---|---|
| 1 | Zwei Aufgaben wurden doppelt gebaut (Backlog 469 und 162) | Eintragsstatus nicht gelesen, vorhandene Zweige nicht oder nur zum Teil durchsucht (469: nur die 70 jüngsten, trotzdem „kein offener Zweig“ gemeldet) | jeweils ein Stand verworfen | keiner (Ablauffehler) |
| 2 | Zwei Erstnutzer-Läufe störten sich | es gibt nur einen MCP-Browser | Läufe nacheinander | keiner |
| 3 | Ein Unit-Test eines Zweigs hätte nach dem Merge eines anderen fehlschlagen müssen; `git merge-tree` meldete nichts | der Test verlangte wörtlich eine Klasse, die der andere Zweig ändert | beide Zweige zusammengeführt, doppelte Regel und Testfall entfernt | die Tests auf dem Merge-Stand |
| 4 | Ein „ein Weg“-Umbau entfernte eine Funktion, die ein inzwischen gemergter Auftrag nutzt: typecheck und zwei Unit-Tests rot | lange wartender Zweig, `main` lief weiter; ohne Textkonflikt | Ziel in der gemeinsamen Funktion angeglichen, Test angepasst | `tests/unit/spiel-nicht-gefunden.test.ts` (im Zweig, noch nicht in `main`) |
| 5 | Wartende Stapel hatten nach dem Merge ihres untersten Zweigs Konflikte mit `main` | lange Stapel auf einem Zweig, der per Squash gemergt wird | stufenweise nachgezogen | keiner |
| 6 | Ein geänderter Meldungstext hätte vier Integrationstests rot gemacht; Code- und Security-Review sahen es nicht | nur nach dem ganzen Satz gesucht, nur Unit-Tests gelaufen | Erwartungen angepasst, Integration gelaufen | die Integrationstests selbst |
| 7 | Läufe in einem fremden Worktree nutzten dessen Datenbank; der Teardown löschte den Testbestand eines anderen Workers | ein Worktree bringt seine eigene Umgebung mit | fremde Zweige in den eigenen Worktree holen; Datenbank vorher prüfen (nur Ja/Nein ausgeben) | fehlt; Vorschlag: Läufer bricht bei fremder Datenbank ab |

Prävention (Vorschläge; Entscheid beim Orchestrator):

1. Vor dem Bauen den Eintrag samt Status auf dem neuesten Backlog-Stand lesen und ALLE Zweige prüfen (Nummer und Dateiliste); die Reichweite der Prüfung nennen → AGENTS-SETUP.md (Task-Vorlage).
2. Wartende oder voneinander abhängige Zweige werden auf dem Merge-Stand mit typecheck und Unit-Tests geprüft, nicht nur mit `merge-tree`; bei geänderten Meldungen `tests/` nach Teilstücken durchsuchen und die betroffene Integration fahren → AGENTS-SETUP.md.
3. Browser- und Datenbankläufe nur im eigenen Worktree mit der eigenen Datenbank → CLAUDE.md (Stolperfallen).
