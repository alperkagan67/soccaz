# Weg des Neulings im neuen Look (Paket 4)

Status: **Vorschau hinter dem Schalter `look_start_enabled` (Standard AUS).** Baut auf Fundament, Startseite und Meine Spiele auf (`look-fundament.md`, `look-start.md`, `look-app.md`). Ohne Termine.

## Kriterium

Start → Anmelden → Willkommen → `/app` ohne Stilbruch in **8 gemessenen Klicks** (Jetzt starten, Mit Google anmelden, 4 x Weiter, Häkchen der Zustimmung, Los geht's; Tippen und Auswählen zählen nicht). Als Neuling über eine Einladung: Link → „Anmelden und beitreten“ → Anmeldung → Willkommen → zurück zur Einladung → „Team beitreten“ in **9 gemessenen Klicks**. Jeder Bildschirm ist dunkel; der Hintergrund wird bei jedem Bildaufbau gemessen (kein helles Aufblitzen beim Seitenwechsel).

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

## Paket 4b: Position, Stadt und Teamkontext (Nutzerentscheid 302)

Nur im Look (Schalter `look_start_enabled`); bei AUS bleibt Willkommen mit Auswahlfeldern wie bisher.

- **Position:** fünf Knöpfe Tor, Abwehr, Mittelfeld, Sturm, Flexibel (`PositionGruppe.tsx`): nichts vorausgewählt, ein Klick, Pflichtfeld. Technisch Radio-Eingaben (Pfeiltasten, Screenreader). Gespeichert werden die vorhandenen Werte `Torwart`, `Abwehr`, `Mittelfeld`, `Angriff`, `Flexibel` (`POSITIONS` unverändert, keine Migration); „Tor“ und „Sturm“ sind nur die Beschriftung.
- **Stadt:** Auswahlfeld mit Suche beim Tippen (`StadtCombobox.tsx`, ARIA-1.2-Combobox mit Listbox): Pfeile, Enter, Esc, Tab; Suche ohne Unterschied bei Groß-/Kleinschreibung und Umlauten (`src/lib/stadt-suche.ts`); **kein Freitext**: nur ein Eintrag aus `CITIES` wird gespeichert, Eingabe ohne Treffer ergibt den Fehler „Bitte wähle eine Stadt aus der Liste.“ Die Server-Prüfung gegen die Liste ist unverändert.
- **Bestandsnutzer** mit leerer Position werden nicht blockiert: die Pflicht gilt nur im Willkommen-Ablauf neuer Nutzer.
- **Teamkontext auf Anmelden:** bei `?next=/einladung/<Token>` zeigt die Seite „Du wurdest zu <Team> (<Stadt>) eingeladen“ mit Wappen. `src/server/einladung-kontext.ts` liefert NUR Teamname und Stadt eines gültigen Tokens; unbekannt, abgelaufen und Datenbankfehler sind identisch leer (eine Abfrage, kein Protokoll des Tokens, kein users-Import); nur das Muster eines echten Tokens löst eine Abfrage aus.
- **Rest-Punkte:** Willkommen am Desktop zentriert, „Pflichtfeld“ klein und gedämpft, Aktionsleiste ohne Rechteck-Verlauf, Header-Knopf „Anmelden“ auf der Look-Anmeldeseite neutral (CSS unter dem Look-Marker, `Header.tsx` unberührt).
- **Kriterium:** Position + Stadt in höchstens 3 Klicks (Feld öffnen, Eintrag, Knopf; per Tastatur Tippen und Enter). Gemessen werden echte Klicks inklusive der Auswahlfelder: Start bis `/app` 11 (vorher 12), Einladung bis ins Team 12. Die Zählung von 8/9 in Paket 4 ließ die Klicks in nativen Auswahlfeldern aus.
- **Tests:** `tests/unit/look-willkommen-4b.test.ts`, `tests/e2e/look-neuling.spec.ts`; der geteilte Helfer `onboard` (helpers.ts, Schutzdatei) bleibt für Schalter AUS, die Look-Specs nutzen `tests/e2e/helpers-look.ts`.

## Paket 4c: Willkommen entlasten, Einstiegsweiche, Profil für Gäste

- **Vier Schritte statt fünf:** Du (Name, Stadt), Alter, Dein Start (Position, Profil für Gäste, Einstiegsweiche), Los geht's (Kurzzeile, Zustimmung). Die Zusammenfassung entfällt; die Kurzzeile nennt Name, Stadt, Position und „Geburtsdatum eingegeben“, „Ändern“ springt zum ersten Schritt. Alter steht VOR „Dein Start“, damit unter 18 die Profilfrage entfällt. Eine Schrittliste für beide Oberflächen (Schalter AUS und AN), die Komponenten je Oberfläche. Entwurfsschlüssel `spieler-onboarding-v2` (Entwürfe des alten Ablaufs werden verworfen).
- **Profil für Gäste (ab 18):** Pflichtwahl „Ja, auch ohne Anmeldung sichtbar“ / „Nein, nur für angemeldete Mitglieder“, nichts vorausgewählt. Unter 18 keine Wahl, nur ein Hinweis ohne Altersangabe; gespeichert wird „nicht sichtbar“. Logik und Migration 0065 stammen aus `feat/profil-gaeste-logik`.
- **Einstiegsweiche (nur ohne Einladung als Ziel):** „Ich wurde eingeladen“ (Link einfügen und prüfen, danach zur Einladung; der Beitritt ist ein bewusster Klick, weil nur „Anmelden und beitreten“ die Absicht setzt), „Ich werde selbst Captain“ (danach Team gründen mit Rückkehr zum Ziel), „Erst mal umschauen“ (nichts wird erzwungen; Hinweis: ohne Team keine Spiele). Die Rolle wird NICHT am Nutzer und nicht im Entwurf gespeichert, sie steuert nur den Folgeweg.
- **Einladung im Look:** der Gast-Knopf „Anmelden und beitreten“ ist die Server-Aktion `anmeldenMitEinladungAction` (Absicht, danach Auto-Beitritt).
- **Klickbudget (gemessen, Dev-Server):** Weg Start → `/app` höchstens **12** (vorher 11: Profil-Wahl und Weiche je +1, Zusammenfassung −1); Einladung bis ins Team mit Auto-Beitritt höchstens **11** (vorher 12; die Weiche entfällt, „Team beitreten“ entfällt). Unter 18 entfällt die Profil-Wahl (−1). Tastatur (E5 Datumsfokus, E7 Enter wählt den ersten Treffer) war schon vorhanden und ist per Test belegt. Zustimmung bleibt ein Kästchen (E4 nein bis Kanzlei K15).
- **Tests:** `tests/unit/willkommen-onboarding-ui.test.ts`, `player-onboarding.test.ts`, `look-willkommen-4b.test.ts`; e2e `willkommen-onboarding.spec.ts`, `look-neuling.spec.ts`, `anmelden-handy`, `team-invite`; der Helfer `onboard` geht nach Schrittkennung und wählt die Weiche „Erst mal umschauen“.
