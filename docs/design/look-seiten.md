# Team-, Turnier- und Spielseiten im neuen Look (Paket 5a: Hülle)

Status: **Vorschau hinter dem Schalter `look_start_enabled` (Standard AUS, bleibt AUS).** Baut auf Fundament, Startseite, Meine Spiele und dem Weg des Neulings auf (`look-fundament.md`, `look-start.md`, `look-app.md`, `look-neuling.md`). Ohne Termine.

## Idee

Die App ist dunkel-first, die Look-Haut färbt die globalen Klassen (`card`, `btn`, `field`, `text-muted` …) über Variablen um. Darum genügt für 5a eine **Hülle**: die bestehenden Seiten werden unverändert in `LookHuelle` gestellt und sind dann auch bei heller Systemeinstellung dunkel; die bisherige Fußzeile wird durch die kompakte Look-Fußzeile ersetzt. Eigene Look-Kompositionen (Teamseite als Spielerkarte, Turnierseite mit Baum) folgen in 5b.

## Was gebaut ist

| Baustein | Datei |
|---|---|
| Hülle (Schalter AUS = Kinder unverändert, AN = `LookSeite` + `LookFuss kompakt`) | `src/components/look/LookHuelle.tsx` |
| Segment-Layouts Teams, Spiele, Spieler (5a-1) | `src/app/teams/layout.tsx`, `spiele/layout.tsx`, `spieler/layout.tsx` |
| Hülle außen um die Sperre (`BereichGate` bleibt wörtlich): Rangliste, Ligen, Lobby, Suche, Mitspieler, Matchmaking, Profitag (5a-2) | `src/app/<bereich>/layout.tsx` |
| Turnierliste und Turnierseite (je die Haupt-Rückgabe in der Hülle; die neutrale Seite bei ungültigem Link bleibt vorerst hell: der Wächter turnier-token pinnt ihre Zeile wörtlich) (5a-2) | `src/app/turniere/page.tsx`, `src/app/turniere/[id]/page.tsx` |
| Anpassungen für die dunkle Haut (alle unter `.look`): Kreide-Chip, Form-Chips, Captain-Pille, Tippflächen 44 px, Suchfeld, Titel der Team-Karte, Melden, Kaderzeile | `src/components/look/look.css` (Abschnitt „Paket 5a“) |

Nicht in der Hülle: `halle/**`, `hallen/**` (eigenes Paket), die Druckseite `turniere/[id]/druck` (bleibt hell), `admin`, das Wurzel-Layout, `app/**` und `spiel/[token]` (5a-3).

## Belege

| Grenze | Beleg |
|---|---|
| Hülle AUS = bisher, AN = Look; Layouts, Rückgaben, ausgeschlossene Bereiche | `tests/unit/look-seiten.test.ts` |
| Dunkel bei hellem System, Look-Fußzeile sichtbar und bisherige ausgeblendet, kein seitliches Scrollen, axe, Kontrast pixelbasiert (hart), Gast/Captain/Veranstalter/Spieler, Beitritt führt auf dunkle Teamseite, Druckseite hell, Schalter AUS hell | `tests/e2e/look-seiten.spec.ts` |
| Selektoren nur unter `.look` (auch in `@layer utilities`), keine Bewegung | `tests/unit/look-fundament.test.ts`, `look-seiten.test.ts` |

## Risiken

- Die Hülle färbt nur über Variablen: Komponenten mit eigenen Farben könnten im Dunklen schlecht lesbar sein. Darum misst der e2e den Kontrast pixelbasiert (Messung des Projekts, AC-27, auch Text über dem Rasenverlauf) und lässt den Lauf bei jedem Verstoß scheitern.
- Die Look-Marker-Lücke (kurze helle Bildaufbauten zwischen zwei Look-Seiten) bleibt; Messung im Produktionsbau steht aus.
- Die BottomNav markiert auf einigen Seiten einen Tab (z. B. „Profil“ auf `/spieler`): gemeinsame Datei, Backlog.
