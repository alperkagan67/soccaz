## Retro Backlog-Lauf, Teil 4 – 2026-12-04

Entwurf von worker-2. Keine Regel ist damit geändert.

Was lief gut: Der Fehler wurde mit einem eigenen kurzen Browserlauf nachgestellt, dann wurde genau eine Sache geändert und erneut gemessen.

Was ging schief: Symptom / Ursache / Fix

| Symptom | Ursache | Fix |
|---|---|---|
| Ein Erstnutzer-Nachtest war blockiert: Der Testserver lud jede Seite in Dauerschleife neu (rund 140-mal in 12 Sekunden), `/anmelden` blieb unbenutzbar; `curl` meldete trotzdem 200. | Veralteter Build-Zwischenspeicher (`.next`) im Worktree nach vielen Zweigwechseln. Der Worktree selbst war sauber und seit dem Serverstart unverändert. | Server gestoppt, `.next` beiseitegelegt, neu gestartet; danach im Browser stabil. |
| Ein Erstnutzer-Lauf fiel durch: Im neuen Look war „Speichern“ nur ein Umriss. | Die Regel, die den Knopf füllt, lag in einem noch nicht gemergten Zweig; der Teststand enthielt ihn nicht. | Zweig in den Teststand gezogen, Lauf bestanden; Merge erst nach diesem Zweig. Eine zweite, doppelte Regel wurde nicht gebaut. |

Prävention (Vorschlag; Entscheid beim Orchestrator): Vor einem Erstnutzer-Server nach Zweigwechseln mit frischem `.next` starten und die Seite einmal im Browser ansehen; ein `curl` mit 200 reicht als Beleg nicht → `AGENTS-SETUP.md` (Rolle Server-Worker).

Zweite Prävention (Vorschlag): Vor einem Erstnutzer-Test prüfen, ob das Aussehen eines Zweigs von Regeln eines anderen, noch nicht gemergten Zweigs abhängt; wenn ja, diesen in den Teststand ziehen und die Merge-Reihenfolge im Fahrplan festhalten → `AGENTS-SETUP.md` (Erstnutzer-Vorbereitung).
