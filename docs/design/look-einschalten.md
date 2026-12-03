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

## Stand der Vorbedingungen (2026-12-03)
| Vorbedingung | Stand | Fehlt noch |
|---|---|---|
| Pakete gemergt | A (#625), B (#628), Marker-Fix (#622), L9 Admin Teil 1 gemergt; **Paket C** (L6b, L7c, L7b, L8, L10) gepusht, wartet auf CI/Merge; Politur 1 ungepusht | Merge Paket C; L7a (Spiel suchen) nach 422 Schritt 2 und w4 Teil B; Hallen-Seiten (Entscheid: Look), Stufe 2 bis 5 laut Inventur (nicht alle blockierend) |
| K21 (sessionStorage) | offen (Kanzlei-Frage, w2) | Antwort; bei „einwilligungspflichtig“ Umbau des Hinweises vor dem Einschalten |
| Erstnutzer-Gesamtlauf | Plan konkretisiert (`look-erstnutzer-plan.md`), nicht ausgeführt | Seeds/Specs (Szenario 4, 7, 10, Liga/Profi-Tag), Lauf, frischer Prüfer |
| Design-Stichprobe | A+B geprüft (Gesamt 80,5, je Seite JA, „knapp“); Befunde behoben | EIN gesammelter Prüferlauf für Paket C, L8, L10, Politur 1 (Wochenlimit) |
| Messung | Kontrast je Block 0 Befunde; Aufblitzen im Produktionsbau gemessen (Weg 3: 0 helle Einträge) | Wiederholung der Aufblitz-Messung auf dem Endstand; Leistungsmessung (Meldemodus) auswerten |
| Sicherheit/Datenschutz | security-Review A, B, C (L6b/L7c/L7b), L8 (Delta) OK | Review L10 (Liga/Profi-Tag, Gast-Sicht) und Politur (nur CSS: kein Review nötig); K11-Wächter grün |
| Rollback | Wächter „AUS-DOM wortgleich“ je Paket, e2e „Schalter AUS“ vorhanden | Szenario 10 im Gesamtlauf (Sitzung während des Umschaltens) |
| Folge von #630 (Hilfe DE/EN, Sprachumschalter nur auf `/hilfe`) | Fußzeilen-Regel angepasst (Politur 1) | Prüfen, dass `/hilfe` im Look beide Sprachen sauber zeigt (Lesetext-Haut) |
