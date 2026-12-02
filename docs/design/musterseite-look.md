# Look der Musterseite „Turnier anlegen“ (Assistent), Fassung v2

Status: **Vorschau, nicht abgenommen.** Gilt nur für `/app/turniere/neu` hinter dem Schalter `turnier_assistent_enabled` (Standard AUS). `src/app/globals.css`, `layout.tsx`, Kopfzeile, Fußzeile und Navigation der laufenden App sind unverändert. Der Ablauf (fünf Schritte, Regeln, Preis nur vom Server) ist der von v1.

## Entscheid zum Look (Nutzerrückmeldung #477)

Der Ablauf passt, das Aussehen war nicht abgenommen (nur Farbe geändert, flacher Hintergrund, Standardknöpfe, nacktes Formular). Vorbilder (Ultimate-Team-Spiele, Vero) gelten nur als **Stimmung**: dunkel, hochwertig, Tiefe. Nichts davon wird kopiert (keine Namen, Logos, Kartenformen, Schriften, Marken, Fremdbilder).

**Idee „Flutlicht-Abend im Rasengrün“:** ein Spielabend auf dem Platz. Dunkles Rasengrün wie die ursprüngliche Seite, Mähstreifen, ein warmer Flutlichtschein von oben. Die Leuchtfarbe Orange gehört der einen nächsten Handlung (Entscheid und Messung im Vergleich mit Leuchtgrün: `DESIGN.md`, Abschnitt „Musterseite „Turnier anlegen“: Rasengrün“). Alles Auswählbare ist eine große Karte mit Tiefe.

| Baustein | Umsetzung | Datei |
|---|---|---|
| Hintergrund mit Tiefe | Grundverlauf in Rasengrün, Mähstreifen (waagerechte Bänder), Flutlichtschein von oben; eine feste Ebene, nie animiert, ohne Maske (leicht für das Handy); keine Spielfeld-Grafik mehr (sie lief durch den Text) | `assistent-look.css` |
| Fokussiertes Layout | Kopf, Fuß und Navigation weg per `display: none` (Marker `data-fokus-layout`, Rückfall ohne `:has` über ein Attribut am `body`); „Abbrechen“ oben, „Zurück“ unten | `assistent-look.css`, `Assistent.tsx` |
| Fortschritt | fünf Abschnitte (10 px), erledigt mit Haken, aktueller leuchtet und pulsiert leise; Text „Schritt n von 5 · Name“ | `Assistent.tsx` (nur mit `look`) |
| Schritt 1 | nur die Teamzahl, Karten 4, 6, 8, 12, 16 (Sammelkarte: Eckkerbe, große Zahl, Geisterzahl, ein Punkt je Team) | `TurnierAssistent.tsx` |
| Schritt 2 und 3 | Stadt und Halle als große Karten; Hallenkarte mit Feldsymbol und Preis-Chips | `TurnierAssistent.tsx` |
| Schritt 4 | Hallenzeit als Zähler (±15 Min.); Tag als Tageskarten (14 Tage, am Desktop umgebrochen, am Handy wischbar mit angeschnittener Nachbarkarte) plus „Anderes Datum wählen“: Zähler in Tages- und Wochenschritten, ausgeschrieben und deutsch („Samstag, 12. Dezember 2026“); Startzeit als Pillen plus „Andere Startzeit wählen“: Zähler im 30-Minuten-Raster. **Keine Browserfelder im Ablauf** (kein „dd.mm.yyyy“, keine Browser-Symbole); sie stehen nur als Rückfall hinter einem eigenen Knopf. Regeln und Prüfungen unverändert in `src/lib/turnier-assistent.ts` | `TurnierAssistent.tsx`, `assistent-look.tsx` (`DatumZaehler`, `UhrZaehler`) |
| Schritt 5 | Zusammenfassung als Spielerkarte mit allen Angaben und den Kosten als Zeile in der Karte; **Spielzeit und Puffer stehen als Standard (15 Min., 5 Min.) in der Zusammenfassung und sind dort änderbar**; Anmeldeschluss als ruhige Karte mit „Ändern“ (Tag- und Uhrzeit-Zähler, 15-Minuten-Raster) | `TurnierAssistent.tsx` |
| Desktop ab 900 px | rechts eine Turnierkarte, die mit jeder Antwort wächst (Fortschrittsstreifen, Spielplan, geschätzter Preis pro Spieler, „Als Nächstes“; nur Anzeige, für Screenreader ausgeblendet); Zurück und Weiter sind unten angedockt, der Hintergrund ist kräftiger (Streifen 5 %, Flutlicht 26 %) | `TurnierAssistent.tsx`, `Assistent.tsx`, `assistent-look.css` |
| Abschlussseite | `/app/turniere/neu/fertig/[id]` im selben Look: Pokal-Siegel, Turnier als Sammelkarte (Enthüllung), Einladungslink mit „Link kopieren“ und „WhatsApp“ im Orange-Stil, „Zum Turnier“; am Desktop zweispaltig; Feier-Moment (Siegel, Enthüllung, Konfetti) nur bei `prefers-reduced-motion: no-preference`, sonst ruhig und vollständig sichtbar; nur Veranstalter und Admin des Turniers | `neu/fertig/[id]/` |
| Knöpfe | Hauptknopf mit Verlauf, Lippe, Leuchten (Pseudoelement, nur `opacity`); hover (nur mit Zeiger), press, Fokus (3 px `--focus`, Abstand 3 px), gesperrt (gestrichelt, gedämpft) | `assistent-look.css` |
| Bewegung | Schrittwechsel gleitet von rechts (Zurück von links), Karten staffeln sich ein, Glanz beim Wählen, Haken, Puls der Leiste; nur `transform` und `opacity` | `assistent-look.css` |
| Schrift | Outfit und Plus Jakarta Sans wie bisher, dazu **Barlow Condensed 700/800** für Zahlen und Überschriften (nur Latin-WOFF2 im Repo, `next/font/local`, OFL-Text in `fonts/OFL.txt`, keine Anfrage an Google) | `TurnierAssistent.tsx`, `fonts/` |

## Impeccable-Lauf (jeweils für diese Seite)

| Befehl | Ergebnis |
|---|---|
| shape | Besucher-Modus **Operate** (Aufgabe erledigen); Ausdruck darf stark sein, Muster bleiben bekannt (Karten, Zähler, Fortschritt). Kern: jede Antwort grenzt die nächste ein; Teamzahl ist die erste und einzige Frage von Schritt 1. |
| bolder / colorize | Hintergrund von flach auf Tiefe; Orange nur für Weiter, Auswahl und aktuellen Schritt; kühles Licht und Rasenschimmer als zweite und dritte Quelle. Keine Farbe trägt allein eine Aussage (Zustand immer mit Wort oder Symbol). |
| typeset | zweite Anzeigeschrift nur für Zahlen und Überschriften (kondensiert, Tabellenziffern); Text bleibt in Jakarta; `text-wrap: balance` bei Titeln, `pretty` bei Fließtext; Ersatzschrift mit angepassten Maßen (`adjustFontFallback`). Keine Überschriften in Großbuchstaben (DESIGN.md). |
| delight / animate | ein erzählter Moment: die Teamkarte „leuchtet auf“ (Glanz, Haken, Punkte werden orange); darum ruhige Rückmeldungen. Keine Überschwing-Kurve. Bei `prefers-reduced-motion` entfällt alle Bewegung (globale Regel der App `animation: none`). |
| polish / audit | Messlauf siehe Belegtabelle; mechanischer Detektor (`impeccable detect`): **keine Warnungen**, die Hinweise zu Farben, Schriftgrößen und Radien außerhalb von DESIGN.md sind die bewussten Ergänzungen der Musterseite (Flutlicht-Töne, Zwischengrößen). |

**Bewusste Ergänzungen außerhalb der Tokens von DESIGN.md (nur Musterseite):** Flutlichtkegel `rgba(255, 138, 64)`, `rgba(120, 175, 255)`, Rasenschimmer `rgba(40, 150, 100)`; Kartenverlauf `rgba(31, 44, 76)` bis `rgba(18, 26, 44)`; Zahl auf gewählter Karte `#ffc4a0`; gedämpfte Schrift in der gewählten Karte `#cbd5e8`. Alle sind in `tests/unit/assistent-look.test.ts` gemessen.

**Abweichungen von DESIGN.md (Entwurf F, „Schritt für Schritt“), nur auf der Musterseite:** der Ablauf ist immer dunkel (kein Hell); der Schrittwechsel ist animiert (dort stand „nicht animiert“); Zusammenfassung und Seitenkarte zeigen die Spielerkarten-Anmutung wie vorgesehen, die Eingabeschritte zeigen Leuchten nur an der Auswahl; zweite Schrift. Entscheid darüber trifft die Look-Abnahme.

## Grenzen und Belege

| Grenze | Beleg |
|---|---|
| Kontrast (AC-27) gemessen | Rasengrün-Flächen: Tinte ab 10,2:1; gedämpfte Schrift ab 5,3:1; Schrift auf dem Hauptknopf ab 5,6:1; Rand der Bedienelemente ab 3,04:1 (Ziel 3:1); Fokusring ab 6,8:1; große Zahl auf dem Leuchten 4,7:1 (große Schrift, Ziel 3:1); Tinte auf dem Leuchten 6,5:1; Status-Farben ab 5,0:1. Die Kartenfarben liest der Test aus den CSS-Variablen. Test `tests/unit/assistent-look.test.ts`. |
| Tastatur, Fokus | e2e: Tab landet nie in Kopf, Fuß oder Navigation (versteckt per `display: none`, also keine Tab-Falle); Fokusring am Weiter-Knopf `solid 3px`; Pfeiltasten wählen Teamkarten, Leertaste wählt Hallenkarte. |
| Tippflächen ≥ 44 px | Unit-Test misst die CSS-Werte (Knöpfe, Pillen, Karten, Abbrechen, Schalter); Zähler-Tasten 52 px. |
| `prefers-reduced-motion` | Unit-Test (Keyframes nur `transform`/`opacity`, Bewegung nur in `no-preference`); e2e (Kontext mit `reducedMotion`): keine Bewegung der Bühne und der Karten. |
| axe | e2e im Meldemodus über alle Schritte und Fehlerzustände bei 390 px und Desktop: **keine Verstöße** (13 + 3 Aufrufe). Der bekannte Fund am Konto-Knopf (Backlog 292) entfällt hier, weil Kopf und Navigation im Assistenten fehlen. |
| Leistung am Handy | e2e im Meldemodus, CPU 4-fach gedrosselt, **Dev-Server**: Bildabstand Median 17 ms und 95. Perzentil 17 ms (60 fps), längste Aufgabe 214 ms (React im Dev-Modus beim Schrittwechsel). Effekte: eine feste Ebene ohne Maske, Animation nur `transform`/`opacity`. Messung am Produktionsbau steht aus. |
| Keine Anfrage an Google | e2e: alle Anfragen eines kompletten Durchlaufs, keine an einen Google-Host; Unit-Test: Schrift per `next/font/local`, WOFF2-Dateien und OFL-Text liegen im Repo. |
| Zähler für Datum, Zeit, Anmeldeschluss (Tastatur, Screenreader) | Jeder Zähler ist eine Gruppe mit Beschriftung; Tasten heißen „Anderer Tag: weniger/mehr/eine Woche früher/eine Woche später“, „Startzeit: weniger/mehr“, „Anmeldeschluss: Tag/Uhrzeit: weniger/mehr“; der Wert steht in einer Live-Region (`output`, höflich); gesperrte Grenzen sind `aria-disabled`; bei einem Fehler bekommt die Gruppe den Fokus und die Fehlerzeile (`role=alert`) hängt per `aria-describedby` daran. e2e prüft Wochen- und Tagesschritt, 30-Minuten-Raster und dass kein Browserfeld im Ablauf steht. |
| Ablauf nicht schlechter | alle Funktionstests des Ablaufs (Karten, Fehler am Feld, Zurück im Browser, Ändern, Preis nur vom Server, Admin-Sicht, Zahlungen AUS, Kartenzahlung) laufen in `tests/e2e/turnier-assistent.spec.ts`; Erstnutzer-Test mit frischem Agenten wiederholt der Task Manager. |
| Altes Formular und Onboarding | `Assistent.tsx` hat einen neuen Zweig nur mit `look`; ohne die Option ist die Darstellung unverändert (Tests `assistent.test.ts` und das Hallen-Onboarding unverändert grün). |

## Risiken

- Die Hallenzeit ist ein Zähler in 15-Minuten-Schritten (von 30 Minuten bis 12 Stunden): lange Wege am Handy (z. B. 4 Stunden = 16 Tipper). Wenn der Erstnutzer-Test das bemängelt, kommt eine Schnellwahl (1, 2, 3 Stunden). Dasselbe gilt für den Tageszähler weit in der Zukunft (Woche als großer Schritt vorhanden).
- Der Hintergrund hängt an einer festen Ebene; auf sehr alten Geräten ist `position: fixed` mit Verlauf nicht gratis. Messung am Produktionsbau steht aus.
- `:has()` trägt Auswahl- und Fokuszustände der Karten nur teilweise (Auswahl hängt an einer Klasse, Fokus hat einen Rückfall); ältere Browser (vor 2023) bekommen eine schlichtere, aber benutzbare Darstellung.
