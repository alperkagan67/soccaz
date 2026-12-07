# PAUSE-STAND

Stand: 2026-12-07 (Abend), `origin/main` bei `f8d259fa`. Es ist keine Pause im Gang. Der laufende Stand steht in `docs/loop/HANDOFF.md`, die offenen Punkte in `docs/loop/BACKLOG.md`. Der letzte ausführliche Pausenstand (2026-11-23) ist überholt und bleibt in der Git-Historie dieser Datei nachlesbar.

## Wenn pausiert wird
1. Jede Rolle sichert ihren Stand lokal: Zweige mit SHA, uncommittete Änderungen, laufende Läufe mit Log, nächster Schritt, offene Auflagen aus Reviews.
2. Dev-Server und Browser beenden und belegen (Ports 3101 bis 3104 frei).
3. Der Task Manager trägt hier ein: Datum, `main`-SHA, offene PRs, Reihenfolge nach der Pause, Punkte beim Nutzer.

## Nach der Pause
Zuerst `docs/loop/HANDOFF.md`, dann `CLAUDE.md`, `AGENTS-SETUP.md` und die eigene Rolle. Merge-Meldungen nur mit Beleg (`gh pr view --json state,mergedAt,mergeCommit`).
