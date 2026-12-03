# Erstnutzer-Kriterien je Look-Paket (Liste)

Status: **Entwurf, nur Doku, ohne Termine.** Stand 2026-12-03, Quelltext `0c1d3191` plus Bündel `feat/look-sonstiges` (019c75eb, noch nicht gemergt). Verfasser: worker-1. Nichts hier ist neu gemessen; die Liste ordnet jedem Look-Paket von worker-1 die Erstnutzer-Ziele (`docs/ux/erstnutzer-ziele.md`, A bis G) zu, nennt das Look-Kriterium, das ein frischer Prüfer zusätzlich beobachtet, und sagt, was schon gemessen ist und was fehlt. Die Aktionszahl X je Ziel steht in `erstnutzer-ziele.md` und wird hier nicht wiederholt. Quelle der Lücken: `docs/ux/l11-abnahme-vorbereitung.md` (Abgleich A bis G, Abschnitt 1 und 3). Szenarien des Gesamtlaufs: `look-erstnutzer-plan.md`, Durchführung: `look-erstnutzer-anleitung.md`.

## Gemeinsames Look-Kriterium (jedes Paket, jeder Schritt)
Der Prüfer bekommt nur das Ziel, die Startadresse und das Testkonto. Zusätzlich zur Aktionszahl gilt im Look:
1. **Genau eine Hauptaktion** je Bildschirm erkennbar (nur eine gefüllte Fläche; Kopf „Anmelden“ und Mitte der unteren Leiste sind dann ein Umriss).
2. **Lesbar:** Kleintexte ab 14 px, Tippflächen ab 44 px, kein seitliches Scrollen bei 390 px, Kontrast bestanden (Meldemodus AC-27).
3. **Kein halber Look:** Schalter AUS stellt die Seite ohne Neuladen-Fehler zurück (Szenario 10).
4. **Gast-Sicht unverändert:** Initialen statt Namen, keine Links auf Profile (Szenario 1).

## Zuordnung je Paket
| Paket (Seiten) | Ziele | Look-Kriterium, das der Prüfer beobachtet | Schon gemessen (Messweg) | Lücke |
|---|---|---|---|---|
| **Start, Neuling** (`/`, `/anmelden`, `/willkommen`, `/einladung/[token]`; Paket 4b/4c, Marker-Fix) | A1, A2, A5 | Anmelden in den ersten zwei Blicken sichtbar; Assistent-Schritte mit Fehler am Feld; Einladung bleibt über die Anmeldung erhalten, ungültiger Link: klare Meldung | `look-neuling.spec.ts` (Szenario 4, läuft in der CI); A1, A2 bestanden | A1 neu messen (Look AN, Apple-Schalter); A5: Weg seit T4 neu messen |
| **Halle** (`/halle`, `/halle/kalender`, `/halle/mitarbeiter`, `/halle/anfragen`; L6a, L6b) | F1, F1b, F2, F3, F4 | Anfragen und Zusage ohne Suchen auffindbar (Schrittanzeige, Zusage-Dialog); Sperrzeit setzen; kein Spielername sichtbar | Messblöcke Halle Kalender/Seiten in `look-seiten.spec.ts` (Kontrast, Tippflächen, eine Fläche) | F1, F2, F4 neu messen nach L6; F1b und F3 fehlen (Seed `seed-halle-anfrage.mts` vorhanden, `seed-halle-anmelden.mts` bei w4) |
| **Listen** (`/spieler`, `/teams`, `/spiele`, `/rangliste`, `/mitspieler`, `/ligen`; L4c, L7c) | A3 (Turnier wiederfinden über Listen/Teams), Gast-Szenario 1 | Zeile ist ganz tippbar; Suche am Handy ohne Scrollen erreichbar; Tabellenzellen kleben nicht | Messblock Listen (7 Seiten) in `look-seiten.spec.ts` | A3 fehlt (Seed `seed-tournament.mts`) |
| **Liga, Profi-Tag** (`/ligen/[id]`, `/profitag`, `/profitag/[id]`; L10) | kein eigenes Ziel A bis G (nur Szenario 1/Gast) | Tabelle bzw. Bewerbung lesbar bei 390 px; Gast sieht keine Namen | `erstnutzer/look-erstnutzer.spec.ts` (Liga/Profi-Tag als Gast, `E2E_ERSTNUTZER=1`) | **Vorschlag:** Ziel „Ich möchte wissen, wie mein Team in der Liga steht“ (Gast, `/ligen`, X 3) in `erstnutzer-ziele.md` aufnehmen |
| **Spiel-Detail, Spielerprofil** (`/spiele/[id]`, `/spieler/[id]`; L7b, Politur 4) | D4 (Ergebnis melden), A4 (nächster Schritt) | Captain findet „Ergebnis melden“ ohne Suchen; Gelb/Rot ≥ 44 px; Beschriftungen und Felder bündig; Gast sieht Initialen | Messblock Spiel-Detail (Captain/Gast, 390/1440), Sichtprobe Politur 4 | D4 fehlt (Seed `seed-turnier-ergebnis.mts`); A4 fehlt |
| **Mitteilungen, Lobby-Nebenseiten** (`/app/benachrichtigungen`, `/lobby/offen/[entryId]`, `/lobby/[id]/uebersicht`; L8) | E2 (Mitteilungen abstellen), C2 (Termin vorschlagen), C1 | Von der Glocke zu den Einstellungen in wenigen Tippern; Lobby-Übersicht: Kopf und „Dein Stand“ widersprechen sich nicht; ein Hauptknopf | Messblöcke L8 (Mitteilungen, Lobby-Übersicht) | E2 fehlt; C2 neu messen (Look); C1 nur mit Zahlungen AN; Backlog: Phase „Lobby“ mit vergangenem Termin (zwei Quellen) |
| **Einstellungen** (`/app/einstellungen`; L4b, Politur 4) | E2, E3, E4 | Sichtbarkeits-Haken lesbar und einzeln tippbar (Abstand); Konto löschen zeigt die Folgen | Messblock Einstellungen | E3 neu messen (#632); E4 Position ändern fehlt; Gruppierung der 11 Haken ist Markup von w3 |
| **Spiel suchen** (`/suche`, `/suche/[id]`; L7a) | B1, B2, B6 (Umbau-Kriterium) | Offene Spiele anderer Teams mit Live-Hinweis; „Anmelden“ im Kopf als Umriss, eine Fläche | Messblock „Spiel suchen im Look“; B1 bestanden (B4 Lauf 2 auf `d0bf8590`) | B2 fehlt (Seed `seed-suche-offen.mts`) |
| **Einladung zum Privatspiel** (`/spiel/[token]`; L7d, im Bündel) | C4 | Gast sieht Spielzeit und Ort sofort, ein Hauptknopf „Anmelden und Spiel annehmen“; angemeldet ohne Team: zwei Wege, einer gefüllt, der andere Umriss | Messblock Einladung (drei Zustände, 390/1440): axe 0, Kontrast 194 Punkte | C4 als Lauf fehlt (Seed `seed-spiel-link.mts`) |
| **Hallenliste** (`/hallen`, `/hallen/[id]`; im Bündel) | kein eigenes Ziel A bis G | Halle in der Liste finden und öffnen; „Halle anmelden“ für Betreiber erkennbar, aber nicht die Hauptfläche | Messblock Hallen (axe 0, Kontrast 328 Punkte, erste 15 Zeilen); Seitenweise (442) | **Vorschlag:** Ziel „Ich suche eine Halle in meiner Stadt“ (Gast, `/hallen`, X 3: Stadt wählen, Anzeigen, Halle öffnen) |
| **Sonderseiten** (`/kontakt`, `/unter-16`; im Bündel) | kein Ziel | Kontakt aus der Fußzeile in zwei Tippern erreichbar; Seite dunkel und lesbar | Messblock Sonderseiten (axe 0, Kontrast 128 Punkte) | **Vorschlag:** Ziel „Ich möchte dem Betreiber schreiben“ (Gast, `/`, X 2) |
| **Politur, Fußzeile** (`LookFuss`-Rest, Fußzeile voll/kompakt, `/hilfe` DE/EN) | Gast-Szenario 1 | Fußzeile ohne Scrollen am Handy erreichbar; Sprachumschalter sichtbar | Messung Fußzeile in Politur 1 bis 3 | `/hilfe` mit beiden Sprachen im Look ansehen (Prüf-Skizze liegt lokal auf `feat/look-hilfe-en`, ungemessen) |

## Reihenfolge für den frischen Prüfer (Vorschlag)
1. **Gast und neuer Spieler** (A1, A2, A5, E2, E4, Szenario 1): deckt Start, Neuling, Listen, Hallen, Sonderseiten, Fußzeile ab.
2. **Captain** (A3, A4, D4, E3, C2): Listen, Spiel-Detail, Mitteilungen, Einstellungen, Lobby.
3. **Spiel suchen und Einladung** (B2, C4, B1-Wiederholung): `/suche`, `/spiel/[token]`.
4. **Halle** (F1 bis F4): Halle-Seiten.
5. **Rollback** (Szenario 10) nach jedem Block.
Slot und Browserzeit regelt der Task Manager (`l11-abnahme-vorbereitung.md`, Abschnitt 2).

## Grenzen
- Die Spalte „Schon gemessen“ meint Messblöcke im Look (Kontrast, Tippflächen, eine gefüllte Fläche, Kleintexte), keine Erstnutzer-Läufe mit frischem Prüfer; ein solcher Lauf fehlt für jede Zeile mit „fehlt“.
- Die drei Vorschläge für neue Ziele (Liga-Stand, Halle suchen, Kontakt) sind nicht mit dem Task Manager abgestimmt und ändern `erstnutzer-ziele.md` nicht.
