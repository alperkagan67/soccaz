# Look: Restpunkte, nächste Seiten und Sonderseiten

Stand 2026-12-03, nach Paket A bis C und L8. Ordnet die offenen Punkte; die Reihenfolge der Seiten steht in `docs/design/look-inventur.md`, die Einschalte-Bedingungen in `docs/design/look-einschalten.md`. Quellen: Rückmeldungen der Design-Prüfer-Läufe (so, wie sie der Task Manager weitergegeben hat: Gesamt 80,5; Lobby 80, Baum 81, Team gründen 81, Einstellungen 80, „knapp“), eigene Messungen in `tests/e2e/look-seiten.spec.ts` und Sichtung der Bilder. Der Rohbericht der Prüfer liegt mir nicht vor: fehlende Details bitte beim Task Manager ergänzen.

## 1. Nächste Seiten: Liga und Profi-Tag (Konzept L10, Stufe 3 der Inventur): ERLEDIGT mit Paket C (#633)
- Seiten: `/ligen/[id]` (95 Zeilen: Tabelle, Beitrittsschaltfläche für Team-Admins), `/profitag` (42), `/profitag/[id]` (77, `ApplyForm.tsx`: Bewerbung eines Teams). Beide haben die Hülle (5a-2), sonst Altaufbau.
- Muster wie L4c/L7b (kein neuer Aufbau): je EINE Weiche `lookAn()`, bedingtes Attribut am Seitenrahmen (`data-liste`), Kopf-Tausch (`ListenKopf`), Tabelle und Formular unverändert; CSS-Block, Wächter `look-liga.test.ts`, e2e-Block, Doku.
- Dateiliste: geändert `src/app/ligen/[id]/page.tsx`, `src/app/profitag/page.tsx`, `src/app/profitag/[id]/page.tsx`, `look.css`, `look-seiten.spec.ts`; neu `tests/unit/look-liga.test.ts`, `docs/design/look-liga.md`; ggf. `gast-sicht-routen.test` (ERLAUBT `look-schalter` für statisch geführte Routen `/ligen/[id]`, `/profitag`: nur dieser Import, Personen-Prüfungen unverändert). Nicht angefasst: `ApplyForm.tsx`, `src/server/*`.
- Risiko gering (öffentliche Listen, Gast-sichtbar: security-Kurzreview); Aufwand ca. 0,5 Tag.

## 2. Sonderseiten: Empfehlung
| Seite | Empfehlung | Begründung |
|---|---|---|
| `/turniere/[id]/druck` | **bewusst hell/ausgeschlossen** | Druckseite (Papier): dunkle Haut wäre falsch; Wächter pinnt „ohne Hülle“ |
| `/overlay/[id]` | **ausgeschlossen** | Stream-Overlay (OBS), eigene Darstellung, transparent |
| `/hallen`, `/hallen/[id]` | **Look** (nach Entscheid) | öffentliche Hallenliste, Erstnutzer-sichtbar; ausgeschlossen war sie nur wegen des Hallen-Gates, mit L6a ist das Muster da (Kopf-Tausch, 0,5 Tag); Scope-Änderung im Wächter `look-seiten.test` nötig |
| `/kontakt`, `/unter-16`, `/offline` | **Look, klein** (Stufe 5) | kurze Textseiten ohne Logik; Hülle + Lesetext-Haut genügt (Layout fehlt: je ein 7-Zeilen-Layout) |
| `/admin/*` (20 Seiten) | **bewusst hell/nüchtern** | Werkzeug für wenige Personen; Look-Umbau nur als eigener Auftrag (w2 L9 läuft) |
| `/admin/einstellungen` | **ausgeschlossen** | enthält den Look-Schalter selbst; Rückfall muss immer funktionieren |
| `/dev/komponenten` | **ausgeschlossen** | Entwickleransicht |

## 3. Politur-Backlog (nach Nutzen geordnet; für w2/docs und spätere Pakete)
Erledigt und gemessen (nur zur Information): Fußzeilen-Titel und Status-Chip 14 px, abgeschnittene Felder in den Einstellungen (390 px), Gefahrenstil „Konto endgültig löschen“, Kleintexte in Einstellungen/Lobby/Baum/Listen/Halle, Label-Schriften, jeweils eine gefüllte Hauptaktion (Spiel-Detail, offene Lobby, Halle-Kalender).

Offen:
1. **K21** (sessionStorage-Hinweis): Kanzlei-Antwort fehlt; kein Einschalten vor Klärung (Marker-Fix).
2. **Zwei gefüllte Hauptaktionen bei Schalter AUS** (Spiel-Detail: „Ergebnis eintragen“ + „Ergebnis melden“; offene Lobby: „Der Lobby beitreten“ + „Einladungslink erstellen“): im Look gelöst, bei AUS unverändert. Produktfrage für den Orchestrator: auch im Altaufbau angleichen?
3. **Rechtliches in der Look-Fußzeile**: vier Links untereinander (je 52 px) belegen auf dem Handy etwa 200 px unter jeder Seite; zwei Spalten ab 390 px prüfen.
4. **Einstellungen**: Gäste-Sichtbarkeit (langer Fließtext, zwei Radios) und „Dein Spielerprofil“ als aufklappbare Gruppe; Prüfer wertete „knapp“ (80): Text kürzen ist Text-/Produktänderung (w3/Orchestrator), nicht Darstellung.
5. **Datumsfelder** (`datetime-local`, Halle/Sperrzeit): Platzhalter „dd.mm.yyyy --:--“ je nach Browser-Sprache englisch; deutsches Format oder eigenes Feld (Formular-Änderung, nicht nur Look).
6. **Rangliste**: Tabelle auf dem Handy dicht (Team + Stadt in einer Zelle); Karten statt Tabelle ab Handybreite wäre ruhiger (größerer Umbau).
7. **Spielerprofil**: Stat-Karten („Siege / 0 Remis · 0 Niederlagen“) brechen auf 390 px unruhig; kürzere Beschriftung (Text).
8. **Hilfe-Feinschliff** (Stufe 4): Aufklapp-Fragen mit Pfeil, Suche; Rechtstexte nie ändern.
9. **Lint-Altlasten** (nicht Look): Warnungen `soccaz/min-font-size` (`text-[11px]` in einer Datei außerhalb der Look-Pakete) und `assignedCount` ungenutzt in `lobby/[id]/page.tsx`.
10. **Leistungsmessung** im Meldemodus (Look-Seiten auf dem CI-Runner) auswerten, bevor eingeschaltet wird.
11. **Assistenten** `/app/suche/neu`, `/app/privatspiel/neu` (w4-Gebiet, S1/422): Look danach in Abstimmung mit w4.

## 4. Politur 4 (klein, später; Stand 2026-12-03 nach Politur 1 bis 3)
Erledigt in Politur 1 bis 3 (#638): je Bildschirm eine gefüllte Fläche, Fußzeile, Lobby-Übersicht, Kleintexte, Schrittanzeiger Halle, Radios, Tabellenkopf. Entscheid: volle und kompakte Fußzeile bleiben bewusst zwei Varianten.
Offen (nach Nutzen):
1. **Spiel-Detail 390 px:** Beschriftungen und Felder bündig (Gelb/Rot sind seit Politur 3 gemessen >= 44 px).
2. **Bild-Setup:** lesbare Demo-Namen auch in den übrigen Seeds (zum Beispiel „LKSEI-Gast“, „Look-Liga ge“, „Spieler lkgastprofil“), damit Prüfer keine Testnamen sehen.
3. **Einstellungen:** Text der Sichtbarkeits-Haken sitzt auf der Trennlinie (Abstand); Gruppierung der 11 Haken (Markup `PrefsForm`, w3).
4. **Konto löschen:** „Deine Teams“ in drei zerrissenen Zeilen (T7-Markup, w3).
5. **Spiel-Detail:** Live-Stream-Karte leer (Markup `StreamForm`): Zustand erklären oder bei leer einklappen.
6. **Lobby:** Phase „Lobby“ mit vergangenem Termin zeigt im Kopf „Wartet auf Spieler“, in „Dein Stand“ „Spiel ist vorbei“ (zwei Quellen; Backlog für w2/w4).
7. **Seiten:** `/hallen`, `/hallen/[id]` (Look, Scope-Änderung im Wächter), `/kontakt`, `/unter-16`, `/offline` (Look klein), Hilfe-Feinschliff.
