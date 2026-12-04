## Retro Ablauf des Tages – 2026-12-03

Verfasser: worker-2 im Auftrag des Task Managers. Nur allgemeine Lehren, keine Fundstellen; keine Regeländerung (Kandidaten: `docs/loop/REGELVORSCHLAG.md`, 33 bis 35). Ergänzt `2026-12-03-w2-sammel-lehren.md`.

Was lief gut: Mehrere Rollen haben Fehler selbst vor dem Push oder vor dem Löschen bemerkt; die Prüfung durch frische Prüfer fand Mängel an Papieren und Bildern, die der Ersteller als erledigt gemeldet hatte.

**Was ging schief** (Symptom / Ursache / Fix)

| # | Symptom | Ursache | Fix |
|---|---|---|---|
| 1 | Eine Rolle nahm keine Nachrichten mehr an | Warte-Befehl im Vordergrund; der damalige Hook erkannte nur `sleep` | Hook erweitert (#653); er ist textbasiert und kein Ersatz für die Regel „Warten nur im Hintergrund oder als Einzelabfrage“ |
| 2 | Speicherabsturz des Rechners | Ein Dev-Server blieb nach dem Lauf übrig | Server und Browser schließen auch bei Fehlschlag; Ende-Beleg über Prozessliste und Port (Browser-Regel in `CLAUDE.md`) |
| 3 | Eine Löschliste für Branches enthielt neue Arbeit | Liste aus einer älteren Momentaufnahme; „Vorfahr von `main`“ trifft auch frisch angelegte, noch leere Branches | Liste unmittelbar vor dem Löschen neu berechnen: Inhalt in `main`, in keinem Worktree, Spitzen-Commit älter als heute |
| 4 | Ein Text zu einem Sicherheits-PR beschrieb den Zustand vor der Änderung | PR-Texte folgen dem Muster „Anlass“, das zu Zustandsbeschreibungen einlädt; das Repo ist öffentlich | „Anlass“ neutral, „Änderung“ nur so weit, wie der öffentliche Diff reicht; Prüfung vor dem Push |
| 5 | Die Tages-Doku wäre fast mit Angaben zu offenen Sicherheitsfunden veröffentlicht worden | Volltexte lagen in Commits desselben Branches, der später gepusht werden sollte | Vor dem Push neu aufgebaut (ein Commit nur mit der öffentlichen Fassung); Volltexte bleiben außerhalb des Repos, der alte Branch wird nie gepusht |

**Prävention (höchstens 3, Kandidaten):**
1. Sicherheits-PR-Texte vor dem Push auf Zustandsbeschreibungen prüfen → Ziel: `AGENTS-SETUP.md` (Kandidat 33).
2. Angaben zu offenen Funden nie in einen Commit eines Branches, der gepusht werden kann → Ziel: `CLAUDE.md` (Kandidat 34).
3. Löschlisten immer frisch berechnen → Ziel: `AGENTS-SETUP.md` (Kandidat 35).
