# Look: Mess-Belege je Paket

Status: **Doku, Stand 2026-12-03**, Quelltext `d041da0c` plus das noch ungemergte Look-Bündel (`feat/look-sonstiges`) und den Hilfe-Feinschliff (`feat/look-hilfe-feinschliff`). Verfasser: worker-1. Zweck: Zulieferung für den Einschalte-Entwurf (`look-einschalten-vorschlag.md`, w2) und die Checkliste (`look-einschalten.md`). Alle Zahlen stammen aus den PR-Texten und Messläufen der Pakete (Quelle je Zeile); hier wurde nichts neu gemessen. Zeilen, deren Zahl mir nicht vorliegt, sind als „nicht erhoben“ markiert, nicht geschätzt.

**Messweg (gilt für alle Zeilen):** Playwright-Messblöcke in `tests/e2e/look-seiten.spec.ts` (ein Dev-Server, ein Chromium, ein Worker), Schalter `look_start_enabled` per `setPlatformSetting`. Je Block: Fenster 390 × 844 und 1440 × 900; Kontrast AC-27 über `kontrastMessen` (Meldemodus, „Messpunkte“ = geprüfte Text-/Grund-Paare, „durchgefallen“ = unter der Grenze); axe im Meldemodus (`axeMelden`); Kleintexte ab 14 px; Tippflächen ab 44 px; „höchstens eine gefüllte Fläche je Bildschirm“ (Messhelfer `gefuellteFlaechen`); kein seitliches Scrollen. In der CI läuft `look-seiten.spec.ts` im Teil 4.

## 1. Pakete mit Browser-Messung
| Paket (Seiten) | PR / Stand | Kontrast: Messpunkte, durchgefallen | axe | Weitere Messungen | Design-Prüfer |
|---|---|---|---|---|---|
| **B: Einstellungen** (`/app/einstellungen`) | #628 | 224, 0 | Meldemodus, ohne Verstöße | 390/1440 px | A+B gesammelt: Gesamt 80,5, alle Seiten JA („knapp“) |
| **B: Listen** (Paket-B-Stand der Listen) | #628 | 514, 0 | ohne Verstöße | 390/1440 px | siehe oben |
| **B: Halle Kalender** (`/halle/kalender`) | #628 | 134, 0 | ohne Verstöße | 390/1440 px | siehe oben |
| **B: Turnier-Baum** (`/turniere/[id]`) | #628 | 555, 0 | ohne Verstöße | 390 (Runden) und 1440 (Gitter) | siehe oben |
| **B: Team gründen** (`/app/teams/neu`) | #628 | 98, 0 | ohne Verstöße | 390/1440 px | siehe oben |
| **C: Halle-Seiten** (`/halle`, `/halle/mitarbeiter`, `/halle/anfragen`; L6b) | #633 | 336, 0 | ohne Verstöße | Tippflächen (Fließtext-Links ausgenommen, WCAG 2.5.8) | C gesammelt: Gesamt 80,9 (6 NEIN); Recheck v2 81; v3 81, alle 8 geprüften Seiten JA |
| **C: Listen** (7 Seiten: `/spieler`, `/teams`, `/spiele`, `/rangliste`, `/mitspieler`, `/ligen`, `/profitag`; L4c, L7c, L10) | #633 | 912, 0 | ohne Verstöße | Tabellenzellen mit Abstand, Titel, Zeilen | siehe oben |
| **C: Spiel-Detail, Spielerprofil** (`/spiele/[id]`, `/spieler/[id]`; L7b) | #633 | 388, 0 | ohne Verstöße | Gelb/Rot ≥ 44 px; höchstens eine gefüllte Fläche | siehe oben |
| **C: Mitteilungen, Lobby-Nebenseiten** (`/app/benachrichtigungen`, `/lobby/offen/[entryId]`, `/lobby/[id]/uebersicht`; L8) | #633 | 361, 0 | ohne Verstöße | höchstens eine gefüllte Fläche; Füllungs-Prüfung vor dem Bild | siehe oben |
| **Politur 1 bis 3** (Fußzeile, Schrittanzeiger Halle, Lobby-Übersicht, Radios, Tabellenkopf) | #638 | Spiel-Detail/Spielerprofil 358; Mitteilungen/Lobby 363; Einstellungen 168; Listen 862 (alle 0 durchgefallen) | ohne Verstöße | je Bildschirm eine gefüllte Fläche; Erstnutzer-Lauf 4 Tests grün | Recheck v3: Gesamt 81, alle 8 Seiten JA |
| **Einstellungen-Bündel** (`/app/einstellungen` und Unterseiten, T7) | #639 (w3) | Übersicht im Block „Einstellungen im Look“ grün | — | — | Recheck: Übersicht 84, Profil 80, Konto löschen 82 (alle JA) |
| **L7a: Spiel suchen** (`/suche`, `/suche/[id]`) | #642 | 678, 0 (Gast und Captain) | Meldemodus | eine gefüllte Fläche je Bildschirm; Bilder `abnahme/look-suche-l7a-v1` | nicht erhoben |
| **Politur 4** (Spiel-Detail Captain 390 px) | Bündel | 358, 0 | ohne Verstöße (4 Seiten) | Beschriftungen und Felder bündig (Sichtprobe) | nicht erhoben |
| **Sonderseiten** (`/kontakt`, `/unter-16`; `/offline` bleibt hell) | Bündel | 128, 0 | ohne Verstöße (390/1440) | Kleintexte, kein Seitscroll, `/offline` hell | nicht erhoben |
| **Hallen** (`/hallen`, `/hallen/[id]`) | Bündel | 328, 0 | ohne Verstöße | Kleintexte, Tippflächen, eine gefüllte Fläche, kein Seitscroll; Messung auf die ersten 15 Zeilen begrenzt (Worker-DB mit 1835 OSM-Hallen; mit Paginierung 442 hinfällig) | nicht erhoben |
| **L7d: Einladung zum Privatspiel** (`/spiel/[token]`) | Bündel | 194, 0 (Gast neues Spiel, Gast Altspiel, angemeldet ohne Team; je 390/1440) | ohne Verstöße | höchstens eine gefüllte Fläche; Token in keinem Attribut; Bilder `abnahme/look-einladung-v2` | nicht erhoben |
| **Hilfe-Feinschliff** (`/hilfe`, Deutsch und Englisch) | Hilfe-Branch | 232, 0 | ohne Verstöße (de/en × 390/1440) | Lesebreite ≤ 760 px, Kleintexte, Fußzeile ragt nicht heraus, eine gefüllte Fläche für Gäste (Befund behoben: untere Leiste als Umriss) | nicht erhoben |
| **Datumsfeld 390 px** (Backlog 419; `/app/privatspiel/neu`, `/app/suche/neu`) | Bündel | — | — | Feld vorher 156 px (Uhrzeit abgeschnitten), nachher 324 px; `datetime-390.spec.ts` grün | — |

## 2. Pakete und Weichen ohne eigene Browser-Zahl in diesem Dokument
| Paket | Wo belegt | Anmerkung |
|---|---|---|
| **A** (Start, Neuling, App: `/`, `/anmelden`, `/willkommen`, `/einladung/[token]`, `/app`; #625) | PR-Text #625, `look-start.spec.ts`, `look-app.spec.ts`, `look-neuling.spec.ts` (CI, Teil 2) | Zahlen hier nicht erhoben; in A+B gesammelt vom Design-Prüfer mit Gesamt 80,5 bewertet |
| **Marker-Fix** (Aufblitzen, `HinweisAbbau`, #622) | `tests/e2e/messung/look-flackern-prod.spec.ts` (nicht in der CI) | Produktionsbau, Weg 3: 0 helle Einträge; Wiederholung auf dem Endstand offen (`look-einschalten.md`) |
| **Liga, Profi-Tag** (`/ligen/[id]`, `/profitag/[id]`; L10) | Wächter `look-listen.test.ts`; Erstnutzer-Spec `look-erstnutzer.spec.ts` (Gast, `E2E_ERSTNUTZER=1`, nicht in der CI) | in Paket C „nur per Wächter (kein Seed)“; Seeds `seeds-look.ts` später gebaut; Security-Review OK |
| **Rollback** (Schalter AUS) | `look-schalter.spec.ts`, `look-seiten.spec.ts` „Schalter AUS“; Szenario 10 in `look-erstnutzer.spec.ts` | Übergang bis 4 s gemischt akzeptiert (Entscheid Task Manager) |
| **AUS-DOM unverändert** (alle Pakete) | je Paket ein Wächter (`look-*.test.ts`) pinnt den bisherigen Text | ohne Browser, in jedem Unit-Lauf |

## 3. Was fehlt für „Einschalten“ (aus Sicht der Messung)
1. **Aufblitz-Messung** auf dem Endstand wiederholen (Produktionsbau, `look-flackern-prod.spec.ts`).
2. **Leistungsmessung** im Meldemodus auswerten (CI-Runner, Zeit/fps, `AUDIT_MODE`).
3. **Frischer Erstnutzer-Prüfer**: Gesamtlauf (Szenarien 2, 3, 5, 6; Plan `look-erstnutzer-plan.md`, Anleitung `look-erstnutzer-anleitung.md`, Kriterien `look-erstnutzer-kriterien.md` auf Branch `docs/look-erstnutzer-kriterien`). Das ist keine Messung dieses Dokuments.
4. **Design-Prüfer** (Wochenlimit, ein gesammelter Lauf) für L7a, Hallen, Einladung, Hilfe, Sonderseiten: nicht erhoben.
5. **Safari/iOS** und echte Geräte: nie gemessen (alle Zahlen Chromium).
6. **K21** (sessionStorage-Hinweis, Kanzlei-Frage, w2): offen.

## 4. Grenzen
- Alle Messungen: Chromium, lokale Worker-Datenbank, Dev-Server, Seeds der Messblöcke. Kontrast im Meldemodus (nicht gating).
- „Messpunkte“ sind je Block verschieden (Seitenzahl, Zustände, Breiten); sie lassen sich nicht über Zeilen vergleichen oder addieren.
- Die Design-Prüfer-Werte sind Stichproben einzelner Seiten, kein Gütesiegel für das Paket.
