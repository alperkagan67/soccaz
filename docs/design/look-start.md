# Startseite im neuen Look (Paket 2)

Status: **Vorschau hinter dem Schalter `look_start_enabled` (Standard AUS).** Baut auf dem Fundament (`docs/design/look-fundament.md`) auf. Ohne Termine.

## Kriterium (docs/ux/umbau-start-lobby-suche.md, Gruppe A)

- Ziel 1: „Ich bin neu und möchte mit meinem Team mitspielen.“ Die Startseite sagt in einem Satz, was Socaz ist, und bietet **eine** Hauptaktion (Gast: Jetzt starten, danach Anmelden und Willkommen). Daneben stehen nur ruhige Wege.
- Ziel 2: „Ich möchte mein Turnier wiederfinden.“ Angemeldete sehen bis zu zwei laufende oder kommende Turniere als Zeile direkt unter dem Kopf (nur Anzeige, gleiche Lesefunktion wie „Meine Turniere“ im Turnier-Betrieb).

## Was gebaut ist

| Baustein | Datei |
|---|---|
| Weiche (eine Zeile, der bisherige JSX bleibt darunter unverändert) | `src/app/page.tsx` |
| Seite im Look | `src/app/StartLook.tsx` |
| Kopf (Rasen per CSS, Logo, Titel, eine Hauptaktion) | `src/components/look/LookHero.tsx` |
| Spielarten als Karten (Wortlaut und Test-IDs wie `GameModes`) | `src/components/look/LookSpielarten.tsx` |
| Vier Schritte, Zähler, Preis (Daten wie `HowItWorks`) | `src/components/look/LookSchritte.tsx` |
| Klassen `lk-btn`, `lk-karte`, `lk-hero` … | `src/components/look/look.css` |

Unverändert: `MyGames` (leuchtende Karte für das aktuelle Spiel, im Look über die Haut dunkel), `BoardSection` mit den offenen Lobbys (Umbau gehört zu Gruppe B), `globals.css`, `layout.tsx`, Kopf, Navigation, Fußzeile.

## Belege

| Grenze | Beleg |
|---|---|
| Schalter AUS = bisher | `tests/unit/look-start.test.ts`: `Home()` liefert bei AUS den bisherigen Baum, bei AN `LookSeite` mit `StartLook`; der bisherige JSX und die Wächter in `seiten-stil-start-turniere.test.ts` bleiben unverändert grün |
| Test-IDs, Wortlaut, eine Hauptaktion, kein Foto, Zweige | derselbe Test (Quelltext der neuen Dateien) |
| Dunkel bei hellem System, eine Hauptaktion, Tippflächen ab 44 px, Fokus, axe, Handy und Desktop, Ziel 1 und 2 als Weg, reduzierte Bewegung, AUS | `tests/e2e/look-start.spec.ts` |
| Bewegung nur ohne reduzierte Bewegung, nur Übergänge von `transform` und Farben | `tests/unit/look-fundament.test.ts` |

## Risiken

- Die offenen Lobbys erscheinen noch in der bisherigen Darstellung (dunkel über die Haut); Feinschliff mit Gruppe B.
- Leistung am Handy wird am Produktionsbau gemessen; der Hintergrund ist eine feste Ebene, die Hero-Fläche ein Verlauf ohne Bild.
