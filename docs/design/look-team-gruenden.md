# Team gründen im neuen Look (Paket L4a)

Schalter `look_start_enabled` (Standard AUS): bei AUS bleibt `/app/teams/neu` Zeichen für Zeichen die bisherige Seite.

- **Kopf:** Titel, ein Satz zum Weiterweg („Danach lädst du deine Spieler per Link ein.“), Textlink „Zurück, ohne ein Team zu gründen“ nur mit geprüftem Rücksprungziel (`next`, gemeinsame Regel `safeInternalPath`).
- **Karte:** die bestehende `TeamForm` (Felder, Prüfung, `createTeamAction`) unverändert, eingebettet in eine ruhige Karte; der Knopf „Team gründen“ ist die EINE gefüllte Hauptaktion.
- **Nicht angefasst:** `TeamForm.tsx`, `src/server/teams.ts` (Team-Pflicht, Besitz w4).
- **Umsetzung:** `src/app/app/teams/neu/TeamLook.tsx` (reine Darstellung), Weiche `lookAn()` als früher Rückgabezweig in `page.tsx`, Block L4a in `src/components/look/look.css`.
- **Belege:** `tests/unit/look-team-gruenden.test.ts`, e2e-Block „Team gründen im Look“ in `tests/e2e/look-seiten.spec.ts` (390 und 1440 px, Kontrast AC-27, axe, Tippflächen 44 px, echte Gründung).
