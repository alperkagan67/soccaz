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

## Konkretisierung

### Seed-Konten (je Lauf frisch, Schlüssel mit Lauf-Kennung; alle über `seedUser`/`devLogin`, nie echte Konten)
| Konto | Zustand | Zweck |
|---|---|---|
| `gast` | kein Konto | Szenario 1 |
| `neu1` | angelegt, nicht eingerichtet (`onboarded_at` leer) | Szenario 2, 3 (Weg über `newUserLook`/`onboardLook`) |
| `capA`, `capB` | eingerichtet, je Captain eines Teams mit 4 Spielern | Szenario 3, 5, 7 |
| `eingeladen1` | angelegt, nicht eingerichtet | Szenario 4 (Link aus Teamseite von `capA`) |
| `orga` | eingerichtet, `is_organizer` | Szenario 6 |
| `halle1` | eingerichtet, Hallenzugang aktiv auf einer **inaktiven** Test-Halle | Szenario 8 (Halle am Ende samt Zugang löschen) |
| `admin1` | eingerichtet, Plattform-Admin | Szenario 9, 10 |
Daten: ein laufendes Spiel mit Lobby, ein gespieltes Spiel, ein Turnier mit Baum (8 Teams, `baumTurnier`), eine offene Warteschlange (Seed wie in `look-seiten.spec.ts`), eine Liga und ein Profi-Tag (für `/ligen/[id]`, `/profitag/[id]`, bisher ohne Seed: Seed ergänzen). Aufräumen: alles am Ende löschen (Spec-Teardown), Schalter am Ende AUS.

### Ablauf je Szenario (Schalter `look_start_enabled` = AN per `setPlatformSetting`)
1. **Gast** (`/` → `/spiele`, `/teams`, `/spieler`, `/rangliste`, `/hilfe`): Kopf und Karten sichtbar, Zeilen ohne Links auf Personen, Fußzeile; 390/1440.
2. **Neuer Spieler** (`/` → „Anmelden“ → `/willkommen` → `/app`): Weg wie `look-neuling.spec.ts`; zusätzlich Zurück-Taste nach jedem Schritt und absichtlich falsche Eingaben (Alter, fehlende Zustimmung).
3. **Neuer Captain** (Willkommen „selbst Captain“ → `/app/teams/neu` → Teamseite → Einladungslink kopieren): Zeit bis zum Link <= 3 Minuten, Team erscheint in „Meine Spiele/Teams“.
4. **Eingeladener** (Link in neuem Browser-Kontext → Anmelden → Willkommen → Team): Rücksprung auf die Einladung; zweiter Aufruf mit benutztem Link: Meldung ohne Orakel.
5. **Lobby** (`capA` bietet Spiel an, `capB` nimmt an, Bereitmachen, offene Lobby, Übersicht): jeder Zustand zeigt genau eine Hauptaktion; Spiel-Detail danach (`/spiele/[id]`).
6. **Veranstalter** (`orga`: Turnier-Assistent → Turnierseite → Anmeldung öffnen → Baum nach Start → Ergebnis melden): Assistent-Look, Baum 390 (Runden) und 1440 (Gitter).
7. **Turnier-Captain** (`capA` meldet Team an → Zusage/Bezahlung im Testmodus): Zahlungs-Texte unverändert (Wächter), keine zweite gefüllte Aktion.
8. **Halle** (`halle1`: `/halle/anfragen` Onboarding bis Ende, `/halle/kalender`, `/halle/mitarbeiter`, `/halle` mit Anfrage und Turnier-Zusage): nur ansehen und Bilder, Zusage-Dialog öffnen und abbrechen.
9. **Admin** (`admin1`: `/admin`, `/admin/nutzer`, `/admin/finanzen`, `/admin/einstellungen`): lesbar, Schalter sichtbar.
10. **Rollback** (`admin1` setzt Schalter AUS; `capA` lädt neu und navigiert weiter): alle Seiten wie bisher, kein halber Look, `sessionStorage`-Hinweis wird abgebaut. **Bekannter Befund (akzeptiert, Entscheid Task Manager):** ein schon geöffneter Tab kann nach dem Ausschalten bis zu 4 Sekunden gemischt aussehen (dunkler Grund, helle Alt-Karten), Neuladen behebt es; kein Umbau des Root-Layouts. Der Prüfer vermerkt es, bewertet es aber nicht als Blocker.

### Zeitplan (Richtwerte, ohne Termin; Qualität vor Tempo)
| Schritt | Aufwand | Bedingung |
|---|---|---|
| Seeds und neue Specs (Szenario 4, 7, 10, Liga/Profi-Tag-Seed) | 1 Tag | Pakete A bis C gemergt |
| Automatischer Lauf (Szenario 1 bis 10), Bilder | 0,5 Tag | Browser-Freigabe |
| Frischer Prüfer (Szenario 2, 3, 5, 6, Belegtabelle) | 0,5 Tag | Wochenlimit der Prüfer beachten: ein gesammelter Lauf |
| Befunde beheben (Blocker) und Wiederholung betroffener Szenarien | 1 Tag | je nach Befund |
| Freigabe-Vorlage an den Nutzer (Bilder, Tabelle, Messung) | 0,25 Tag | alle Blocker behoben |
