# Erstnutzer-Gesamtlauf mit Look AN: Plan

Nur Plan (Regel R2, Vorbedingung in `docs/design/look-einschalten.md`). Der Lauf geschieht in einer Testumgebung mit Schalter `look_start_enabled` AN, nie in Produktion; Browser nur nach Freigabe des Task Managers (3101 + 1 Chromium). Gemessen und bebildert wird bei 390 px (Handy) und 1440 px (Desktop); je Szenario Bilder in `abnahme/look-erstnutzer-<szenario>/`.

## Gemeinsame Prüfpunkte (jeder Schritt)
- Kein Hell-Dunkel-Sprung (auch beim harten Aufruf, bei Weiterleitungen, unter CPU-Drosselung 4x); Marker-Fix wirkt.
- Genau eine gefüllte Hauptaktion je Bildschirm; Tippflächen >= 44 px; Kleintexte >= 14 px; Fehlermeldung am Feld mit Fokus.
- Tastaturweg (Tab, Enter) und Zurück-Taste des Browsers führen nie in eine Sackgasse.
- Keine abgeschnittenen Felder; kein seitliches Scrollen; Konsole ohne Fehler.
- Kontrast (AC-27) und axe (Meldemodus) ohne neue Befunde.

## Szenarien
| # | Rolle | Weg | Besonders prüfen |
|---|---|---|---|
| 1 | Gast | `/` → Spielarten → Spiel ansehen (`/spiele`, `/spieler`, `/teams`, `/rangliste`) → Hilfe | Initialen statt Namen, keine Links auf Profile, Sperre „Kommt bald“ dort, wo vorgesehen |
| 2 | Neuer Spieler | `/` → Anmelden → Willkommen (Position, Alter, Zustimmung) → `/app` | Assistent-Schritte, Fehler am Feld, Rückweg per Zurück-Taste, erste Schritte sichtbar |
| 3 | Neuer Captain | Willkommen „Ich werde selbst Captain“ → Team gründen (`/app/teams/neu`) → Teamseite → Einladungslink | Formular unverändert, Rücksprung `?next=`, eine Hauptaktion, Einladungslink kopierbar |
| 4 | Eingeladener Spieler | `/einladung/<Token>` → Anmelden → Willkommen → Team | Einladung bleibt über die Anmeldung erhalten, ungültiger/abgelaufener Link: klare Meldung |
| 5 | Spieler mit Spiel | `/app` → Spiel suchen/anbieten → Lobby (`/lobby/<id>`, offen, Übersicht) | Status, eine Hauptaktion, Bereitmachen, Gast-/Captain-Sicht; Spiel suchen: Einstiege nach w4 Teil B |
| 6 | Veranstalter | Turnier anlegen (Assistent) → Turnierseite → Anmeldung → Baum → Spiel melden | Kopf mit Status, Baum 390 (Runden) und 1440 (Gitter), Spielplan-Kasten, Ergebnis melden |
| 7 | Captain im Turnier | Team anmelden → Zusage/Bezahlung (Testmodus) → Spieltag | Zahlungs-Texte unverändert, keine doppelte Hauptaktion |
| 8 | Halle-Betreiber | Halle anmelden (`/halle/anfragen`) → Kalender → Mitarbeiter → Anfragen/Zusage (`/halle`) | Betreiber-Rolle, Zusage-Dialog, Sperrzeiten, kein Spielername |
| 9 | Admin | `/admin` (L9, eigener Look) → Nutzer → Finanzen → Look-Schalter (`/admin/einstellungen`) | Rückfall: Schalter AUS stellt alle Seiten sofort zurück; Admin-Seiten lesbar |
| 10 | Rollback | Schalter AUS während einer Sitzung | Seiten ohne Neuladen-Fehler, kein halber Look; Marker/Hinweis (K21) wird abgebaut |

## Durchführung und Beleg
1. Daten: Seeds über die vorhandenen Hilfen (`tests/e2e/helpers*.ts`); Konten je Rolle; Halle inaktiv anlegen und danach löschen.
2. Automatisiert, wo es schon Blöcke gibt (`tests/e2e/look-seiten.spec.ts`, `look-neuling.spec.ts`, `tests/e2e/messung/look-flackern-prod.spec.ts`); Lücken: Szenario 4, 7, 10 als neue Specs, Szenario 8/9 nur ansehen (Bilder).
3. Frischer Prüfer (nicht der Ersteller) führt Szenario 2, 3, 5, 6 als echten Erstnutzer ohne Vorwissen durch: Zeit bis zum Ziel, Stolperstellen, in einer Belegtabelle (Schritt, Erwartung, Ergebnis, Bild).
4. Ergebnis: Befunde nach Schwere ins Backlog (Blocker vor dem Einschalten, Politur danach); Freigabe der Look-Abnahme liegt beim Nutzer.
