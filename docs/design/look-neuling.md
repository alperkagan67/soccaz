# Weg des Neulings im neuen Look (Paket 4)

Status: **Vorschau hinter dem Schalter `look_start_enabled` (Standard AUS).** Baut auf Fundament, Startseite und Meine Spiele auf (`look-fundament.md`, `look-start.md`, `look-app.md`). Ohne Termine.

## Kriterium

Start → Anmelden → Willkommen → `/app` ohne Stilbruch in höchstens **7 Klicks** (1 „Jetzt starten“, 2 „Mit Google anmelden“, 3 bis 7 je ein Weiter im Assistenten, der letzte ist „Los geht's“; Eingaben zählen nicht). Als Neuling über eine Einladung: Link → „Anmelden und beitreten“ → Anmeldung → Willkommen → zurück zur Einladung → „Team beitreten“ in höchstens **8 Klicks**. Jeder Bildschirm ist dunkel; der Hintergrund wird bei jedem Bildaufbau gemessen (kein helles Aufblitzen beim Seitenwechsel).

## Was gebaut ist

| Seite | Weiche | Look |
|---|---|---|
| `/anmelden` | `src/app/anmelden/page.tsx` (Aktionen mit `signIn` bleiben dort, der bisherige JSX darunter unverändert) | `AnmeldenLook.tsx`: Titel, ein Satz, **eine** Hauptaktion „Mit Google anmelden“, Apple und Dev-Login ruhig, Hinweis zum Konto (gemeinsame Komponente), Sperre und Apple-Fehler als Meldung (`role="alert"`), Look-Fußzeile |
| `/willkommen` | `src/app/willkommen/page.tsx` reicht nur `look` und die Schriftklasse durch | der vorhandene Look-Modus des Assistenten (Fokus-Layout: dunkel, ohne Kopf, Navigation und Fußzeile, Fortschrittsleiste); Schritte, Felder, Prüfung, Aktion und `DateParts` unverändert, keine Seitenfläche, kein „Abbrechen“ |
| `/einladung/<Token>` | `src/app/einladung/[token]/page.tsx` nach der Weiterleitung zur Einrichtung | `EinladungLook.tsx`: Karte „Du wurdest eingeladen zu …“, Gast: **eine** Hauptaktion „Anmelden und beitreten“ plus Schrittzeile; angemeldet: „Team beitreten“ (`JoinForm` bekommt Klassen von außen); ungültig und abgelaufen als Meldung mit Weg zur Startseite |

Nicht angefasst: Rechtetexte, Server und Auth-Logik, `DateParts` und `date-parts`, `player-onboarding`, `KontoHinweis`, Texte in `i18n`.

## Belege

| Grenze | Beleg |
|---|---|
| Weichen, bisheriger JSX unverändert, keine Auth-Logik in der Oberfläche, Apple nur über `hasApple` | `tests/unit/look-neuling.test.ts`, `tests/unit/apple-verdrahtung.test.ts` |
| Wortlaut, Test-IDs, Wächter (Einladung, Willkommen) | `tests/unit/seiten-stil-suche-einladung.test.ts`, `tests/unit/willkommen-onboarding-ui.test.ts` |
| Dunkel bei hellem System, Tippflächen, axe, Klicks gezählt, Hintergrund im Verlauf, alle Zustände der Einladung, Schalter AUS | `tests/e2e/look-neuling.spec.ts` |

## Risiken

- Willkommen läuft im Fokus-Layout (Grund `#0b130f`), Anmelden und Einladung in der Look-Hülle (Grund `#0f1914`): beide dunkel, der Übergang tauscht Kopf und Navigation aus (gewollt: fokussierter Ablauf).
- Nach dem Beitritt ist die Teamseite noch im bisherigen hellen Aussehen (nächste Pakete): der Stilbruch dort bleibt bis dahin sichtbar; darum bleibt der Schalter AUS.
- Die Wächter `apple-verdrahtung` (Zählung des Wortes Apple in `page.tsx`) nimmt den Look-Zweig aus und prüft ihn eigens.
