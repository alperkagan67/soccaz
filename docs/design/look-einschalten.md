# Einschalte-Checkliste: neuer Look (`look_start_enabled`)

Nur Doku. Der Schalter bleibt AUS, bis alle Punkte erfüllt und vom Nutzer freigegeben sind. Einschalten ist eine Nutzerentscheidung (Look-Abnahme), nie eine Agentenhandlung.

## Vorbedingungen
- [ ] **Pakete gemergt:** Look-Pakete A (#625), B, C und alle weiteren aus `docs/design/look-inventur.md` bis Stufe 1 (L7a) liegen in `main`; CI von `main` grün.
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

## Stand der Vorbedingungen (2026-12-03, nach #633 und #638)
| Vorbedingung | Stand | Fehlt noch |
|---|---|---|
| Pakete gemergt | Marker-Fix (#622), A (#625), B (#628), C (#633: Halle, Listen, Spiel-Detail/Spielerprofil, Mitteilungen/Lobby, Liga/Profi-Tag), Admin L9 Teil 1 und 2 (#627 und Folge) gemergt; Politur 1 bis 3 (#638) gepusht, CI | Merge #638; **L7a** Spiel suchen (Schritt 2 von w4 gemergt, #631; Einstiege Teil B und Look-Komposition von `/suche` offen); Look für `/hallen` (Entscheid: Look); Sonderseiten `/kontakt`, `/unter-16`, `/offline` (klein, nicht blockierend); Assistenten `/app/suche/neu`, `/app/privatspiel/neu` (w4-Gebiet) |
| K21 (sessionStorage) | offen (Kanzlei-Frage, w2) | Antwort; bei „einwilligungspflichtig“ Umbau des Hinweises vor dem Einschalten |
| Erstnutzer-Gesamtlauf | Plan konkretisiert (`look-erstnutzer-plan.md`); Specs für Liga/Profi-Tag-Detail, Gast-Spielerprofil, Szenario 7 und 10 gebaut und im Trockenlauf grün (`tests/e2e/erstnutzer/`, `E2E_ERSTNUTZER=1`); Szenario 4 läuft in der CI | **Frischer Prüfer** führt Szenario 2, 3, 5, 6 ohne Vorwissen durch (Belegtabelle); Szenario 8 und 9 (Halle, Admin) nur ansehen und Bilder; Wiederholung nach L7a |
| Design-Stichprobe | A+B: Gesamt 80,5 (alle Seiten JA, „knapp“); Paket C + Politur: Gesamt 80,9, Recheck v3: Gesamt 81, alle 8 geprüften Seiten JA | ein gesammelter Prüferlauf für L7a, /hallen und Politur 4; Wochenlimit beachten |
| Messung | Kontrast je Look-Block 0 durchgefallen; Kleintexte, Tippflächen, „höchstens eine gefüllte Fläche je Bildschirm“ im Browser gemessen (Messhelfer in `look-seiten.spec.ts`); Aufblitzen im Produktionsbau gemessen (Weg 3: 0 helle Einträge) | Wiederholung der Aufblitz-Messung auf dem Endstand (Produktionsbau, `tests/e2e/messung/`); Leistungsmessung (Meldemodus, CI-Runner) auswerten |
| Sicherheit/Datenschutz | security-Review A, B, C (L6b/L7c/L7b), L8 (Delta) OK; Politur nur CSS und Tests | Review L10 (Liga/Profi-Tag, Gast-Sicht) bestätigen, falls noch nicht gelaufen; Review L7a und /hallen |
| Rollback | Wächter „AUS-DOM wortgleich“ je Paket; e2e „Schalter AUS“; Szenario 10 (Rollback in laufender Sitzung) grün; Übergang bis 4 s gemischt akzeptiert (Entscheid Task Manager) | nichts (beim Einschalten die Sofort-Stichprobe machen) |
| Folge von #630 (Hilfe DE/EN) | Fußzeile angepasst (Politur 1 und 2), zwei Varianten bewusst: volle Fußzeile (Start, Hilfe) dreigruppig, kompakte (App) einzeilig | `/hilfe` im Look mit beiden Sprachen im Erstnutzer-Lauf ansehen |
| Einstellungen-Unterseiten (T7, #632) | Look-Block „Einstellungen im Look“ läuft grün auf der Übersicht, Recheck JA (Übersicht 84, Profil 80, Konto löschen 82) | Unterseiten Benachrichtigungen/Karte (w3) im Look prüfen, sobald sie Formulare haben |

**Aussage zum Einschalten:** Blocker vor dem Einschalten sind K21, der frische Erstnutzer-Prüfer und L7a (Kernweg „Spiel suchen“). Alles andere (Politur 4, Sonderseiten, Hilfe-Feinschliff) darf danach folgen.
