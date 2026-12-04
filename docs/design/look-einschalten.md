# Einschalte-Checkliste: neuer Look (`look_start_enabled`)

Nur Doku. Der Schalter bleibt AUS, bis alle Punkte erfüllt und vom Nutzer freigegeben sind. Einschalten ist eine Nutzerentscheidung (Look-Abnahme), nie eine Agentenhandlung.

## Vorbedingungen
- [ ] **Pakete gemergt:** Look-Pakete A (#625), B, C und alle weiteren aus `docs/design/look-inventur.md` bis Stufe 1 (L7a) liegen in `main`; CI von `main` grün.
- [ ] **Backlog 546, Hauptknopf der Lobby am Handy** behoben und in `main`: im Zustand „final“ (390 × 844, lange Namen) liegt der Hauptknopf in der ersten Ansicht und wird nicht von der unteren Leiste verdeckt; `tests/e2e/lobby-stand.spec.ts` prüft beides.
- [ ] **Kanzlei-Frage K21** (sessionStorage-Hinweis, TDDDG § 25) beantwortet; bei „einwilligungspflichtig“ vorher Umbau des Marker-Fixes (kein Look-Einschalten vor Klärung).
- [ ] **Erstnutzer-Gesamtlauf** (Regel R2): Start → Anmelden → Willkommen → App → Team gründen oder Spiel suchen → Lobby, je als Gast, neuer Spieler und Captain; bei 390 px (Handy) und 1440 px; keine Hell-Dunkel-Sprünge, keine abgeschnittenen Felder.
- [ ] **Design-Stichprobe:** je Bereich eine Seite im Look gegen das Zielbild (Bilder in `abnahme/`), ein gesammelter Prüferlauf; Kleintexte >= 14 px, Tippflächen >= 44 px, genau eine gefüllte Hauptaktion je Bildschirm.
- [ ] **Messung:** Kontrast (AC-27) 0 durchgefallen in den Look-Blöcken von `look-seiten.spec.ts`; Aufblitzen (Produktionsbau, `tests/e2e/messung/look-flackern-prod.spec.ts`): Weg 3 unter CPU-Drosselung 0 helle Einträge; axe-Meldemodus ohne neue Verstöße; Leistungsmessung im Meldemodus.
- [ ] **Sicherheit und Datenschutz:** security-Review der Gast-sichtbaren Look-Seiten (Listen, Rangliste, Spielerprofil) REVIEW-OK; Wächter `gast-sicht-routen` grün.
- [ ] **Rollback geprüft:** Schalter AUS im Admin (`/admin/einstellungen`) stellt jede Seite sofort auf das bisherige Aussehen zurück (Wächter „AUS-DOM wortgleich“, e2e „Schalter AUS“); Rückfall getestet, bevor eingeschaltet wird.

## Bekannter Übergang beim Ausschalten (Rollback)
- **Rollback-Hinweis Tab:** Nach dem Ausschalten kann ein schon geöffneter Tab bis zu 4 Sekunden gemischt aussehen (dunkler Grund mit hellen Alt-Karten): wer im Tab vorher eine Look-Seite gesehen hat, trägt im Tab ein Merkbit, das erst nach der Gnadenfrist abgebaut wird. **Seite neu laden behebt es.** Entscheid des Task Managers: als kurzer, bekannter Übergang akzeptiert, kein Umbau des Root-Layouts (Szenario 10, Bild `s10-rollback-2-befund-gnadenfrist`). Neue Tabs und Nutzer ohne gesehene Look-Seite sehen sofort das bisherige Aussehen.

## Einschalten (durch den Nutzer)
1. Zeitpunkt wählen, an dem kein Release und keine Migration läuft.
2. Schalter `look_start_enabled` im Admin auf AN stellen.
3. Sofort-Stichprobe (5 Minuten): `/`, `/anmelden`, `/app`, `/teams`, `/turniere`, `/lobby/<Spiel>`, `/halle` (Halle-Konto), `/app/einstellungen`; Browser-Konsole ohne Fehler.
4. Bei Auffälligkeit: Schalter AUS (Rollback), Befund an den Task Manager.

## Nach dem Einschalten
- Beobachtung 24 Stunden (Fehlerlog, Meldungen von Nutzern); Befunde ins Backlog.
- `docs/design/look-inventur.md` mit dem tatsächlichen Stand fortschreiben.

## Stand der Vorbedingungen (2026-12-03, nach #642 und #649)
Zahlen je Paket: `look-mess-belege.md`; Kriterien für den Erstnutzer-Lauf: `look-erstnutzer-kriterien.md`.
| Vorbedingung | Stand | Fehlt noch |
|---|---|---|
| Pakete gemergt | Marker-Fix (#622), A (#625), B (#628), C (#633), Admin L9 (#627 und Folge), Politur 1 bis 3 (#638), Einstellungen-Bündel (#639), **L7a** Spiel suchen (#642) | Look-Bündel `feat/look-sonstiges` (Hallen `/hallen` mit Paginierung 442, `/kontakt`, `/unter-16`, **L7d** Einladung `/spiel/[token]`, Politur 4, Stream-Karte 431, Datumsfeld 419; ungepusht, CI und Merge offen); Hilfe-Feinschliff (`feat/look-hilfe-feinschliff`, folgt dem Bündel). `/offline` bleibt bewusst hell; Assistenten `/app/suche/neu`, `/app/privatspiel/neu` (w4-Gebiet, nur Hülle) |
| K21 (sessionStorage) | offen (Kanzlei-Frage, w2) | Antwort; bei „einwilligungspflichtig“ Umbau des Hinweises vor dem Einschalten |
| Erstnutzer-Gesamtlauf | Plan (`look-erstnutzer-plan.md`), Anleitung (`look-erstnutzer-anleitung.md`), Kriterien je Paket (`look-erstnutzer-kriterien.md`); Specs für Liga/Profi-Tag-Detail, Gast-Spielerprofil, Szenario 7 und 10 im Trockenlauf grün (`tests/e2e/erstnutzer/`, `E2E_ERSTNUTZER=1`); Szenario 4 läuft in der CI | **Frischer Prüfer** führt die Szenarien ohne Vorwissen durch (Belegtabelle); 15 Ziele A bis G sind nie gelaufen (`l11-abnahme-vorbereitung.md`); Szenario 8 und 9 (Halle, Admin) nur ansehen; Wiederholung nach dem Bündel |
| Design-Stichprobe | A+B: Gesamt 80,5; Paket C + Politur: Gesamt 80,9, Recheck v3: Gesamt 81, alle 8 geprüften Seiten JA; Einstellungen: 84/80/82 | ein gesammelter Prüferlauf für L7a, Hallen, Einladung, Hilfe und Sonderseiten (Wochenlimit beachten) |
| Messung | Kontrast je Look-Block 0 durchgefallen, axe ohne Verstöße, Kleintexte ≥ 14 px, Tippflächen ≥ 44 px, höchstens eine gefüllte Fläche, kein Seitscroll: Blöcke in `look-seiten.spec.ts` (Zahlen: `look-mess-belege.md`); Aufblitzen im Produktionsbau (Weg 3: 0 helle Einträge) | Wiederholung der Aufblitz-Messung auf dem Endstand (`tests/e2e/messung/`); Leistungsmessung (Meldemodus, CI-Runner) auswerten; Safari/iOS nie gemessen |
| Sicherheit/Datenschutz | security-Review A, B, C, L8, L10, L7a OK; L7d (Einladung, Token) und Hallenliste 442: REVIEW-OK; Politur und Hilfe nur CSS und Tests | Review des Gesamtbündels nach Merge nicht nötig (je Teil geprüft); Hilfe-Feinschliff nur CSS |
| Rollback | Wächter „AUS-DOM wortgleich“ je Paket; e2e „Schalter AUS“; Szenario 10 grün; Übergang bis 4 s gemischt akzeptiert (Entscheid Task Manager) | nichts (beim Einschalten die Sofort-Stichprobe machen) |
| Hilfe DE/EN (#630) | Fußzeile angepasst (zwei Varianten bewusst); Hilfe im Look auf Deutsch und Englisch gemessen (axe 0, Kontrast 232 Punkte, 0 durchgefallen), Aufklapp-Fragen und Leiste für Gäste: Hilfe-Feinschliff | Merge nach dem Bündel |
| Einstellungen-Unterseiten (T7, #632) | Look-Block „Einstellungen im Look“ grün, Recheck JA | Unterseiten Benachrichtigungen/Karte (w3) im Look prüfen, sobald sie Formulare haben |

**Aussage zum Einschalten:** Blocker vor dem Einschalten sind K21, der frische Erstnutzer-Prüfer (mit Wiederholung nach dem Look-Bündel) und der Merge des Look-Bündels samt CI. Alles andere (Design-Prüferlauf für die neuen Seiten, Hilfe-Feinschliff, Aufblitz-Wiederholung, Leistungsmessung) soll vor dem Einschalten laufen, blockiert aber nicht allein.
