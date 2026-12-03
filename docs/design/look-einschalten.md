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

## Einschalten (durch den Nutzer)
1. Zeitpunkt wählen, an dem kein Release und keine Migration läuft.
2. Schalter `look_start_enabled` im Admin auf AN stellen.
3. Sofort-Stichprobe (5 Minuten): `/`, `/anmelden`, `/app`, `/teams`, `/turniere`, `/lobby/<Spiel>`, `/halle` (Halle-Konto), `/app/einstellungen`; Browser-Konsole ohne Fehler.
4. Bei Auffälligkeit: Schalter AUS (Rollback), Befund an den Task Manager.

## Nach dem Einschalten
- Beobachtung 24 Stunden (Fehlerlog, Meldungen von Nutzern); Befunde ins Backlog.
- `docs/design/look-inventur.md` mit dem tatsächlichen Stand fortschreiben.
