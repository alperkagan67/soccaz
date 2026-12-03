# Look einschalten: Vorschlag (Entwurf für die Entscheidung des Nutzers)

Status: **Entwurf, nur Doku, ohne Termine.** Stand 2026-12-04, Quelltext `d0bf8590`. Verfasser: worker-2. Einschalten ist eine Entscheidung des Nutzers (Look-Abnahme); dieser Entwurf bereitet sie vor und ersetzt `docs/design/look-einschalten.md` (Checkliste) nicht. Der Schalter `look_start_enabled` steht auf AUS und bleibt es, bis der Nutzer entscheidet.

## 1. Empfehlung in einem Satz
Erst die drei offenen Blocker schließen (K21, Gesamtlauf mit frischem Prüfer, Look-Gesamtprüfer), dann **in zwei Stufen** einschalten: zuerst im Betrieb „nur Turniere“ (Start); der Look der Bereiche Halle, Spiel suchen und Lobby wird erst mit deren Freigabe sichtbar, solange sie gesperrt sind.

## 2. Stand der Vorbedingungen (gegen `look-einschalten.md`)
| Vorbedingung | Stand 2026-12-04 | Offen |
|---|---|---|
| Pakete gemergt | A, B, C, Admin L9 (#627, #629), Politur 1 bis 3 (#638, #639), **L7a Spiel suchen (#642)**, Hilfe-Anmeldewege (#640), T5-Texte (#641) gemergt | #643 (Karte „Team zu klein“) offen; Politur 4 (Backlog 427, w1) |
| K21 (`sessionStorage`) | offen (Kanzlei-Frage K21) | Antwort der Kanzlei; bei „einwilligungspflichtig“ Umbau des Hinweises vor dem Einschalten |
| Erstnutzer-Gesamtlauf | Plan (`look-erstnutzer-plan.md`), Prüfplan je Rolle (`docs/ux/l11-abnahme-vorbereitung.md`); Teilläufe B4 (Soll erfüllt), B7 a, b, d bestanden | Reihen 1 bis 3 mit frischem Prüfer bei 390 und 1280; Reihen 4 bis 6 nach Freigabe der Bereiche |
| Design-Stichprobe | A+B 80,5; C+Politur 81; L7a-Bilder ohne eigenen Design-Prüfer (Wochenlimit) | ein gesammelter Look-Gesamtprüfer für L7a, `/hallen`, Politur 4 |
| Messung | Kontrast 0 Befunde (L7a: 678 Messpunkte), Mess-Tests in den Look-Blöcken | Aufblitz-Messung auf dem Endstand (Produktionsbau) |
| Sicherheit und Datenschutz | security-Reviews A, B, C, L7a (Gast-Sicht) REVIEW-OK | Review L10 (Liga/Profi-Tag) bestätigen, falls nicht gelaufen |
| Rollback | Wächter „AUS-DOM wortgleich“, e2e „Schalter AUS“, Szenario 10 grün | nichts; Sofort-Stichprobe beim Einschalten |
| Bilder für die Mappe | A7/A7b gebaut, Prüfer für die Neuaufnahme offen | Neuaufnahme nach #643 (ein Lauf mit 08e) |

## 3. Bekannte Funde, die den ersten Eindruck betreffen
Keiner ist ein Blocker (nur Anzeige): Backlog 437 (Offene Spiele auf dem Handy nicht erreichbar vom `/app`), 440 (`/suche` leer: viel vor der leeren Liste, „Verbinde …“), 434 und 435 (Zahlungstexte bei Zahlungen AUS in Halle-Übersicht und Hinweisen), 436 (Haken „Halle“ ohne Spielort), 438/439/441 (Wortfeld, nach Entscheid der Begriffe). Im Betrieb „nur Turniere“ sind 434 bis 441 größtenteils nicht sichtbar, weil die betroffenen Bereiche gesperrt sind; sie gehören vor die **Freigabe der Bereiche**, nicht vor das Einschalten des Looks am Start.

## 4. Vorschlag: Ablauf
1. **Vor dem Einschalten (Agenten, ohne Nutzer):** K21 an die Kanzlei (liegt in `KANZLEI-FRAGEN.md`); Reihen 1 bis 3 des Prüfplans (Gast/Spieler, Captain, Veranstalter) mit frischem Prüfer; Look-Gesamtprüfer einmal; Aufblitz-Messung im Produktionsbau; Neuaufnahme der Bilder. Ergebnisse als Tabelle für den Nutzer (Bilder liegen außerhalb des Repos).
2. **Entscheidung des Nutzers:** Freigabe-Vorlage mit Bildern 390 und 1280 je Rolle, Messzahlen, offenen Funden. Fragen an den Nutzer: (a) Look für alle oder zuerst nur zum Test? (b) Zeitpunkt ohne Release und ohne Migration.
3. **Einschalten (Nutzer, Admin):** `look_start_enabled` AN; Sofort-Stichprobe 5 Minuten (Liste in `look-einschalten.md`); Browser-Konsole ohne Fehler.
4. **Beobachtung 24 Stunden:** Fehlerlog, Meldungen; Befunde ins Backlog. Bei Auffälligkeit sofort AUS; ein geöffneter Tab kann bis zu 4 Sekunden gemischt aussehen, Neuladen behebt es.
5. **Stufe 2 (später, eigene Entscheidung):** Freigabe der Bereiche Halle, Spiel suchen/Lobby, Privatspiel; vorher Backlog 434 bis 441 entscheiden und Prüfplan-Reihen 4 und 5 laufen lassen.

## 5. Risiko und Rückfall
- Risiko: nur Darstellung (Schalter AUS = bisheriges Aussehen Zeichen für Zeichen, durch Tests gesichert); keine Daten-, Rechte- oder Zahlungsänderung.
- Rückfall: Schalter AUS im Admin (`/admin/einstellungen`), wirkt sofort auf jede Seite.
- Nicht Teil dieses Vorschlags: Rechtstexte, Zahlungen, Freigabe der gesperrten Bereiche.

## 6. Grenzen
- Die Tabelle stützt sich auf `look-einschalten.md` (Stand 2026-12-03), das Audit und die Meldungen des Task Managers; ich habe nichts neu gemessen.
- Ob K21 inzwischen beantwortet ist, weiß ich nicht (kein Eintrag dazu in `KANZLEI-FRAGEN.md`).
