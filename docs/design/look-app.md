# Meine Spiele (/app) im neuen Look (Paket 3)

Status: **Vorschau hinter dem Schalter `look_start_enabled` (Standard AUS, derselbe wie für die Startseite).** Baut auf dem Fundament (`docs/design/look-fundament.md`) und der Startseite (`docs/design/look-start.md`) auf. Ohne Termine.

## Kriterium

- Ziel 1: „Ich bin neu und möchte mit meinem Team mitspielen.“ Wer in keinem Team und keinem Spiel ist, sieht direkt unter dem Titel **zwei gleichwertige Wege**: „Team gründen“ (orange Hauptaktion) und „Ich habe einen Einladungslink“ (Feld einfügen, „Zur Einladung“). Der Link führt bis `/einladung/<Token>`; ob er gilt, prüft wie bisher die Einladungsseite auf dem Server.
- Ziel 2: „Ich möchte mein Turnier wiederfinden.“ Angemeldete mit laufenden oder kommenden Turnieren sehen bis zu zwei davon als Zeile „Meine Turniere“ (Name, Tag, Status) direkt unter dem Titel; im Turnier-Betrieb steht dort die ganze Liste.
- Mit Team: eine Stand-Karte „Dein Stand“ mit der **einen** Hauptaktion (Eselsohr nur an dieser Karte), darunter Meine Spiele, Meine Teams, die drei Spielarten und der Schnellzugriff. Ist die Hauptaktion schon „Spiel suchen“, wiederholt die leere Spiele-Karte sie nicht.

## Was gebaut ist

| Baustein | Datei |
|---|---|
| Weiche (der bisherige JSX bleibt darunter unverändert) | `src/app/app/page.tsx` |
| Meine Spiele im Look | `src/app/app/MeineSpieleLook.tsx` |
| Turnier-Betrieb (nur Meine Turniere und Meine Teams) | `src/app/app/TurnierDashboardLook.tsx` |
| Einladungslink-Feld (liest nur die Adresse, leitet nur auf `/einladung/<Token>`) | `src/app/app/EinladungslinkFeld.tsx`, `src/lib/einladungslink.ts` |
| Seitenkopf, Stand-Karte, Zeile, Meldung (leer: große Null, Fehler: Symbol und Rahmen), Kachel | `src/components/look/LookBausteine.tsx` |
| Klassen `lk-stand`, `lk-wegkarte`, `lk-leer-meldung` … | `src/components/look/look.css` (Abschnitte „Paket 3“) |
| Fußzeile in Gruppen (wie die Startseite) | `src/components/look/LookFuss.tsx` |

## Regeln

- **Eine Hauptaktion je Zustand.** Neuling: „Team gründen“ (die Stand-Karte entfällt). Mit Team und im Turnier-Betrieb: die Aktion in der Stand-Karte. Der Einladungslink-Knopf ist immer leise.
- **Keine Wiederholungen.** Der Neuling bekommt keinen Banner, der sagt, was die Wege sagen; leere Abschnitte (Meine Spiele, Meine Teams) entfallen, solange es nichts zu zeigen gibt; kein dritter „Team gründen“-Knopf.
- **Eselsohr** nur an der Stand-Karte mit Hauptaktion; an den Auswahlkarten der Spielarten nur bei Hover und Fokus (Tastatur).
- **Fehler des Einladungsfeldes:** ein Satz, normal gewichtet, ohne Beispiel-URL, `role="alert"`, am Feld verknüpft; Fehler und Knopf rücken am Handy in den sichtbaren Bereich (`scrollIntoView` nearest, Rand über der unteren Navigation).
- **Herkunft des Links:** genau die Adresse der aktuellen Seite (`window.location.origin`) oder die von `APP_URL`; kein anderer Host, Port oder anderes Schema (`localhost` und `127.0.0.1` sind verschiedene Herkünfte).
- Dieselben Daten, Zweige und Test-IDs wie die bisherige Seite (Zahlungen AUS ohne Abbuchungsmeldung, Turnier-Betrieb ohne Spiele, kein Guthaben).

## Belege

| Grenze | Beleg |
|---|---|
| Schalter AUS = bisher, AN = Look, Turnier-Betrieb | `tests/unit/look-app.test.ts` (Weiche, Quelltext der neuen Dateien) |
| Link-Prüfung (Herkunft, Token-Muster, Open-Redirect-Fälle) | `tests/unit/einladungslink.test.ts` |
| Dunkel bei hellem System, zwei Wege, Link bis `/einladung/<Token>`, Fehler sichtbar, Tippflächen ab 44 px, axe, Fußzeile nicht hinter der unteren Navigation, Schalter AUS | `tests/e2e/look-app.spec.ts` (390 und 1440 px) |
| Bewegung nur ohne reduzierte Bewegung | `tests/unit/look-fundament.test.ts` |

## Risiken

- Teamseite, Turnierseiten und andere Seiten nach dem Klick sind noch im bisherigen hellen Aussehen (Paket 4 und folgende): der Stilbruch bleibt bis dahin sichtbar. Darum bleibt der Schalter AUS.
- Die drei Spielarten-Karten und der Schnellzugriff sind dieselben Bausteine wie auf der Startseite.
