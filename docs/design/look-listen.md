# Listen im neuen Look (Paket L4c)

Schalter `look_start_enabled` (Standard AUS): bei AUS bleiben `/spieler`, `/teams` und `/spiele` (Livescore) Zeichen für Zeichen die bisherigen Seiten (das Attribut `data-liste` steht nur im Look).

- **Aufbau:** Kopf (`ListenKopf`, bei Teams mit Einleitung, bei Livescore mit Live-Anzeige), Suche unverändert als Zeile, Zeilen als Karten (`ListenZeile`, ganze Zeile tippbar, mindestens 56 px), Abschnitte bei Livescore unverändert gegliedert.
- **Unverändert:** Suche, Filter, Pager, Zeileninhalt (inklusive Gast-Sicht: Initialen statt Namen, kein Link), Sperre „Kommt bald“, alle Daten und Abfragen.
- **Kleintexte** mindestens 14 px, Textfarbe 86 % Ink, „Profi“/„Verifiziert“ als Umriss-Chip. Eine gefüllte Aktion je Seite („Suchen“).
- **Umsetzung:** `src/components/look/ListenLook.tsx`, Weichen in den drei Seiten, Block L4c in `look.css`; Wächter `tests/unit/look-listen.test.ts`, e2e-Block „Listen im Look“.

## Rangliste, Mitspieler, Ligen (L7c)

Dasselbe Muster: nur der Kopf wird getauscht (`ListenKopf`, bei Rangliste nur der Titel `ListenTitel`, weil der Kopf noch den Filter enthält), Attribut `data-liste` nur im Look, Ligen-Zeilen als Karten. Tabelle, Personen-Darstellung (Gast: Initialen), Formulare und alle Daten unverändert. `/ligen` ist als statisch geführt: der Eintrag in `gast-sicht-routen.test.ts` erlaubt dort nur `look-schalter` (kein Personenbezug).
