# Startseite im neuen Look (Paket 2)

Status: **Vorschau hinter dem Schalter `look_start_enabled` (Standard AUS).** Baut auf dem Fundament (`docs/design/look-fundament.md`) auf. Ohne Termine.

## Kriterium (docs/ux/umbau-start-lobby-suche.md, Gruppe A)

- Ziel 1: „Ich bin neu und möchte mit meinem Team mitspielen.“ Die Startseite sagt in einem Satz, was Socaz ist, und bietet **eine** Hauptaktion (Gast: Jetzt starten, danach Anmelden und Willkommen). Daneben stehen nur ruhige Wege. Für Teams, die es schon gibt, steht unter den Knöpfen eine ruhige Zeile: „Dein Team gibt es schon? Öffne den Einladungslink, den dir dein Team-Admin geschickt hat.“ (Ablauf wie in der Hilfe: der Team-Admin erstellt den Link, schickt ihn per WhatsApp, er gilt 7 Tage; nur Text, keine neue Logik).
- Ziel 2: „Ich möchte mein Turnier wiederfinden.“ Angemeldete mit laufenden oder kommenden Turnieren sehen bis zu zwei davon als oberste Karte **vor** dem Kopf (volle Breite, oranger Rand, Name größer, Status als Pille; nur Anzeige, gleiche Lesefunktion wie „Meine Turniere“ im Turnier-Betrieb). Die Hauptaktion bleibt im Kopf. Der Test prüft, dass die Karte vor dem Kopf steht und am Handy über der festen Tab-Leiste liegt.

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

## Ergebnis des Erstnutzer-Tests (Stand 1311af91) und was daraus folgt

Gast-Hauptaktion eindeutig, Look eigenständig; Funde: kein Weg für bestehende Teams (jetzt die Einladungszeile), Meine Turniere zu weit unten (jetzt oberste Karte). Der Stilbruch nach der Anmeldung (`/app` ist noch im bisherigen Aussehen) ist erwartet und gehört zu Paket 3.

## Risiken

- Die offenen Lobbys erscheinen noch in der bisherigen Darstellung (dunkel über die Haut); Feinschliff mit Gruppe B.
- Leistung am Handy wird am Produktionsbau gemessen; der Hintergrund ist eine feste Ebene, die Hero-Fläche ein Verlauf ohne Bild.
