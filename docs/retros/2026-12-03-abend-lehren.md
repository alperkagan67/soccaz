## Retro Abend – 2026-12-03

Verfasser: worker-2 im Auftrag des Task Managers, nach dessen Meldung. Nur allgemeine Lehren, keine Fundstellen; keine Regeländerung (Kandidaten: `docs/loop/REGELVORSCHLAG.md`, 36 bis 38). Ergänzt `2026-12-03-ablauf-lehren.md`.

**Was ging schief** (Symptom / Ursache / Fix)

| # | Symptom | Ursache | Fix | Regressionstest |
|---|---|---|---|---|
| 1 | Prüfer meldeten „tsc grün“, obwohl der Typecheck rot war | Die Meldung nannte nur ein Urteil, weder Exit-Code noch Ausgabe | Jeder Prüfauftrag verlangt den Befehl, den Exit-Code und die wörtliche Ausgabe des Typechecks | keiner (Ablaufregel) |
| 2 | Das Aufräumen eines Integrationstests löschte die Konten eines gleichzeitig laufenden Erstnutzer-Tests | Beide liefen in derselben Datenbank | Gleichzeitige Läufe bekommen getrennte Datenbanken; sonst nacheinander | keiner (Ablaufregel) |
| 3 | Ein Browser-Test startete gegen den Slot bzw. Port eines anderen | Die Meldung `EADDRINUSE` beim Serverstart wurde übersehen; der Port war nicht vorher geprüft | Vor dem Start den Port prüfen (`netstat -ano`; unter deutschem Windows heißt der Zustand „ABHÖREN“, nicht „LISTENING“) und nach dem Start die Bereit-Zeile im eigenen Serverlog lesen | keiner (Ablaufregel) |
| 4 | Lange Befehlsketten wurden abgelehnt | Eine Kette ist als Ganzes schwer zu prüfen; ein unzulässiger Teil verwirft alles | Einzelne, kurze Befehle; Schreibbefehle und Löschen je für sich | keiner (Ablaufregel) |

Zu 4 braucht es keinen neuen Kandidaten: die Arbeitsweise „kleine Befehle“ gilt bereits.
