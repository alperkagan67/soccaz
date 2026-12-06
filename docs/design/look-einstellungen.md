# Einstellungen im neuen Look (Paket L4b)

Schalter `look_start_enabled` (Standard AUS): bei AUS bleibt `/app/einstellungen` Zeichen für Zeichen die bisherige Seite.

- **Aufbau:** Kopf („Einstellungen“) und vier Abschnitte als Karten (Profil, Zahlungskarte nur bei Kartenmodell, Benachrichtigungen, Deine Daten). Eine Spalte, höchstens 2xl breit.
- **Unverändert:** Formulare (`ProfileForm`, `PrefsForm`, `PushToggle`, `CardChange`, `DeleteAccountForm`), alle Texte und Server-Aktionen. Sie werden in `page.tsx` einmal als Konstanten gebildet und in BEIDEN Darstellungen benutzt (Eigenschaften identisch, Wächter `look-einstellungen.test.ts`). Profil- und Gäste-Logik (w3) nicht angefasst.
- **Knöpfe:** mehrere Formulare mit eigenem Speichern-Knopf: im Look als Umriss (keine EINE Hauptaktion auf dieser Seite). „Konto löschen“ bleibt zugeklappt mit Hinweis „Aufklappen“, 44 px.
- **Umsetzung:** `src/app/app/einstellungen/EinstellungenLook.tsx` (reine Darstellung), frühe Weiche `lookAn()` in `page.tsx`, Block L4b in `src/components/look/look.css`.
- **Belege:** Wächter `tests/unit/look-einstellungen.test.ts`, e2e-Block „Einstellungen im Look“ in `tests/e2e/look-seiten.spec.ts` (390 und 1440 px, Kontrast AC-27, axe, Tippflächen 44 px).
