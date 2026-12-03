# Spiel-Detail und Spielerprofil im neuen Look (Paket L7b)

Schalter `look_start_enabled` (Standard AUS): bei AUS bleiben `/spiele/[id]` und `/spieler/[id]` Zeichen für Zeichen die bisherigen Seiten.

- **Umsetzung:** nur ein bedingtes Attribut am Seitenrahmen (`data-spielseite`, `data-spielerseite`) und der Block L7b in `look.css`; kein neuer Aufbau, kein Austausch von Inhalten. Die Seiten fragen den Schalter (`lookAn()`).
- **Gestaltung:** Spalte höchstens 42 rem, Karten mit 16 px Radius, Spielstand groß, Kleintexte mindestens 14 px (Textfarbe 86 % Ink), Textlinks mindestens 44 px, Spielerkarte behält die Profilfarbe des Spielers.
- **Unverändert:** Panels (Ergebnis melden, Bestätigen, MVP, Fotos, Stream), `MatchClient`, Aktionen, Echtzeit, Gast-Sicht (Initialen, kein Link, Gast-Profil nur bei Zustimmung), `notFound`/Anmelde-Weiterleitung. Wächter `look-detail.test.ts`; der Wächter in `look-seiten.test.ts` erlaubt auf diesen beiden Seiten den Schalter, verbietet weiter Look-Komponenten und `data-look`.
