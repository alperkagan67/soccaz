# Look einschalten: Vorschlag (Entwurf für die Entscheidung des Nutzers)

Status: **Entwurf, nur Doku, ohne Termine.** Stand 2026-12-03, `origin/main` bei `0c1d3191` (Merge von #643). Verfasser: worker-2. Einschalten ist eine Entscheidung des Nutzers (Look-Abnahme); dieser Entwurf bereitet sie vor und ersetzt `docs/design/look-einschalten.md` (Checkliste) nicht. Der Schalter `look_start_enabled` steht auf AUS und bleibt es, bis der Nutzer entscheidet.

## 1. Empfehlung in einem Satz
Erst die offenen Punkte schließen (K21, Erstnutzer-Reihen 1 bis 3 mit frischem Prüfer, Look-Gesamtprüfer, Aufblitz-Messung auf dem Endstand, die beiden noch lokalen Look-Pakete mergen), dann **in zwei Stufen** einschalten: zuerst im Betrieb „nur Turniere“ (Start); der Look der Bereiche Halle, Spiel suchen und Lobby wird erst mit deren Freigabe sichtbar, solange sie gesperrt sind.

## 2. Stand der Vorbedingungen (gegen `look-einschalten.md`), je Bedingung erfüllt oder offen
| Bedingung | Stand | Beleg |
|---|---|---|
| **Pakete gemergt** | **teilweise.** Gemergt: Marker-Fix (#622), A (#625), B (#628), C (#633), Admin L9 (#627, #629), Politur 1 bis 3 (#638, #639), Spiel suchen Einstiege und Hilfe (#640), T5-Texte (#641), **L7a `/suche` (#642)**, Karte „Team zu klein“ (#643), Testfix (#644), Doku und Server-Entwürfe (#645, #646). **Offen, lokal und ungepusht:** `feat/look-sonstiges` (Spitze `2162f105`: `/hallen` und `/hallen/[id]` im Look mit Seiten von 25 Hallen (Backlog 442), `/kontakt` und `/unter-16` mit Hülle, `/offline` bleibt hell, Politur 4, Stream-Karte „Noch kein Live-Stream“ (Backlog 431), Doku-Inventur) und `feat/look-spiel-token` (Spitze `e727d1fb`: L7d, Einladung zum Privatspiel `/spiel/[token]`, Zweitweg im Zustand „angemeldet ohne Team“ als Umriss, Messblock) | `git log origin/main..<Branch>`; Audit #627 bis #643; TASKS „AKTUELLER VORRAT“ (w1, Punkt 1) |
| **K21** (`sessionStorage`, TDDDG § 25) | **offen.** Keine Antwort der Kanzlei; Vorbedingung laut Checkliste (bei „einwilligungspflichtig“ Umbau des Hinweises vor dem Einschalten) | `docs/loop/KANZLEI-FRAGEN.md` K21 „offen“; `docs/loop/ENTSCHEIDUNGEN-OFFEN.md` Nr. 2 |
| **Erstnutzer-Gesamtlauf** (frischer Prüfer) | **offen.** Teilläufe bestanden: B1/B4 (Spiel suchen, Soll erfüllt), B5, B6, B7 a, b, d. **B7 c steht aus** (Karte aus #643; Wiederholung mit dem Seed von w4 vorbereitet). Die Reihen 1 bis 3 des Prüfplans (Gast/Spieler, Captain, Veranstalter bei 390 und 1280 px) sind nicht gelaufen | `docs/ux/erstnutzer-belege.md` Abschnitt 3a; `docs/ux/l11-abnahme-vorbereitung.md` Abschnitt 2; Audit #641 und #643 |
| **Design-Stichprobe** | **offen.** A+B 80,5; C+Politur 81 (alle geprüften Seiten JA); L7a ohne eigenen Design-Prüfer (Wochenlimit); `/hallen`, Politur 4 und L7d noch nicht geprüft | `look-einschalten.md` (Stand 2026-12-03); Audit #642 |
| **Messung: Kontrast, Kleintexte, Tippflächen** | **erfüllt für die gemergten Pakete.** Kontrast 0 Befunde (L7a: 678 Messpunkte); die Pakete in `feat/look-sonstiges` und `feat/look-spiel-token` bringen eigene Messblöcke mit (Test `8362f156`, `a1ba71c2`, `e727d1fb`), noch nicht in `main` | Audit #642; `git log` der beiden Branches |
| **Messung: Aufblitzen** (Produktionsbau, `tests/e2e/messung/look-flackern-prod.spec.ts`) | **offen auf dem Endstand.** Letzte Messung: Weg 3 unter CPU-Drosselung 0 helle Einträge (vor den letzten Paketen); Wiederholung nach dem Merge der beiden Branches nötig. Leistungsmessung nur im Meldemodus | `look-einschalten.md` Stand 2026-12-03 |
| **Sicherheit und Datenschutz** | **teilweise.** security-Review OK: A, B, C, L7a (Gast-Sicht), #643 (vor dem Merge) und `feat/look-sonstiges` (bis `b8e060b3`, inklusive Hallenliste 442; danach nur Wortlaut der Stream-Karte). **Offen:** Review L10 (Liga/Profi-Tag, Gast-Sicht) bestätigen, Review `feat/look-spiel-token` (L7d, Einladung mit Token) | Audit #642, #643; TASKS „AKTUELLER VORRAT“ (security REVIEW-OK inkl. 442) |
| **Rollback** | **erfüllt für die gemergten Pakete.** Wächter „AUS-DOM wortgleich“ je Paket, e2e „Schalter AUS“, Szenario 10 grün, Übergang bis 4 s im geöffneten Tab akzeptiert. Für die beiden offenen Branches muss der Wächter mit dem Merge dazukommen (Checkliste je Paket) | `look-einschalten.md` Abschnitt „Rollback“ |
| **Bilder und Papiere (Mappe)** | **offen.** A7/A7b neu aufgenommen; Prüfer: 08b und 09a in Ordnung, Bildpaar 09b mit Zeiten-Versatz wird neu aufgenommen (Slot); Hilfe-PDFs behoben, Prüfer offen | Meldungen des Task Managers 2026-12-03; `partner-mappe/_bauen/a7b-neuaufnahme-pruefliste.md` |
| **L11 (Abnahme Gesamtstrecke)** | **offen, erst nach dem letzten Look-Paket** (Entscheid Orchestrator) | `docs/ux/l11-abnahme-vorbereitung.md` Abschnitt 1a |

## 3. Bekannte Funde, die den ersten Eindruck betreffen
Keiner ist ein Blocker (nur Anzeige oder Wortlaut). Im Betrieb „nur Turniere“ sind die meisten nicht sichtbar, weil die betroffenen Bereiche gesperrt sind; sie gehören vor die **Freigabe der Bereiche**, nicht vor das Einschalten des Looks am Start.
- **Behoben oder in Arbeit:** 431 (Stream-Karte, in `feat/look-sonstiges`), 442 (`/hallen` Paginierung, ebenda), 434 und 435 (Zahlungstexte bei Zahlungen AUS, #647 gemergt), 443 (E2E-Flake Konto-Menü, Fix bei w3), 444 (Rücksprung über `/willkommen`, Fix bei w3).
- **Offen:** 436 (Haken „Halle“ ohne Spielort), 437 (Offene Spiele am Handy nicht erreichbar vom `/app`), 438 und 439 (Wortfeld „Spiel suchen“), 440 (`/suche` leer), 441 (Privatspiel-Wortwahl), 445 (zwei Wege zum Ergebnis schon in Minute 5), 446 (Gäste-Sicht zeigt Stadt-Rang und Profi-Kennzeichen). Entscheidungen dazu: `docs/loop/ENTSCHEIDUNGEN-OFFEN.md`.

## 4. Vorschlag: Ablauf
1. **Vor dem Einschalten (Agenten, ohne Nutzer):** K21 an die Kanzlei (liegt in `KANZLEI-FRAGEN.md`); `feat/look-sonstiges` und `feat/look-spiel-token` pushen und mergen (je Paket Review, CI); Reihen 1 bis 3 des Prüfplans mit frischem Prüfer; Look-Gesamtprüfer einmal (L7a, `/hallen`, Politur 4, L7d); Aufblitz-Messung im Produktionsbau auf dem Endstand; Bilder der Mappe abschließen. Ergebnisse als Tabelle für den Nutzer (Bilder außerhalb des Repos).
2. **Entscheidung des Nutzers:** Freigabe-Vorlage mit Bildern 390 und 1280 je Rolle, Messzahlen, offenen Funden. Fragen an den Nutzer: (a) Look für alle oder zuerst zum Test? (b) Zeitpunkt ohne Release und ohne Migration.
3. **Einschalten (Nutzer, Admin):** `look_start_enabled` AN; Sofort-Stichprobe 5 Minuten (Liste in `look-einschalten.md`); Browser-Konsole ohne Fehler.
4. **Beobachtung 24 Stunden:** Fehlerlog, Meldungen; Befunde ins Backlog. Bei Auffälligkeit sofort AUS; ein geöffneter Tab kann bis zu 4 Sekunden gemischt aussehen, Neuladen behebt es.
5. **Stufe 2 (später, eigene Entscheidung):** Freigabe der Bereiche Halle, Spiel suchen/Lobby, Privatspiel; vorher die offenen Funde aus Abschnitt 3 entscheiden und Prüfplan-Reihen 4 und 5 laufen lassen.

## 5. Risiko und Rückfall
- Risiko: nur Darstellung (Schalter AUS = bisheriges Aussehen Zeichen für Zeichen, durch Tests gesichert); keine Daten-, Rechte- oder Zahlungsänderung.
- Rückfall: Schalter AUS im Admin (`/admin/einstellungen`), wirkt sofort auf jede Seite.
- Nicht Teil dieses Vorschlags: Rechtstexte, Zahlungen, Freigabe der gesperrten Bereiche.

## 6. Grenzen
- Die Tabelle stützt sich auf `look-einschalten.md` (Stand 2026-12-03), das Audit bis #644, die Commit-Listen der beiden lokalen Branches und die Meldungen des Task Managers; ich habe nichts neu gemessen und die beiden Branches nicht gebaut oder geprüft.
- Ob K21 beantwortet ist, steht in `KANZLEI-FRAGEN.md` als „offen“; eine mündliche Antwort kenne ich nicht.
- Der Stand der Reviews zu `feat/look-spiel-token` ist mir nicht bekannt (offen).
