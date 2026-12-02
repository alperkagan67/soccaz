# Konzept: Datums- und Zeitfelder (Backlog 347)

Status: **Entwurf, nur Konzept, kein Code, ohne Termine; die Produktentscheide in Abschnitt 6 sind getroffen (entschieden, Orchestrator).** Quelle: Erstnutzer-Test Willkommen und Turnier-Assistent (Backlog 347: "Natives Datum-Uhrzeit-Feld: Das Kalender-Popup verdeckt Text, Tippen schlägt fehl"; der Tester tippte das Geburtsdatum als `05051995`). Bezug: Umbauplan 013, K15 (`DateTimeField`).

Grenze: Der Stand stammt aus einer Lesung des Codes von `origin/main` (13ec7ce2). Ich habe das Verhalten der nativen Felder auf iOS Safari und Android Chrome nicht selbst geprüft; die Aussagen dazu sind Erfahrungswerte und müssen im Erstnutzer-Test bestätigt werden.

## 1. Wo es native Felder gibt (Verwender)
Gezählt über `type="date"`, `"datetime-local"`, `"time"` und `"month"` in `src/`: **31 Felder in 20 Dateien**.

| Art | Anzahl | Wo |
|---|---|---|
| `date` | 11 | Willkommen (Geburtsdatum), Turnier-Assistent (Datum), Spielsuche-Filter (`suche/page.tsx`), Matchmaking (`QueueForm`), Mitspieler (`PostForm`), Admin: Ausgaben, Hallen (gültig ab), Ligen (2), Sponsoren (2) |
| `datetime-local` | 10 | Privatspiel (`PrivateGameForm`), Spielsuche anlegen (`RequestForm`), Terminwahl (`SchedulingPanel`, gehört w3), Turnier-Formular und Anmeldeschluss im Assistenten, Hallenkalender: Sperrzeiten (2), Admin: Profitag (2) |
| `time` | 7 | Turnier-Assistent (Uhrzeit), Halle-Onboarding (von, bis), Hallenkalender (von, bis), Matchmaking (von, bis) |
| `month` | 3 | Admin: Finanzen, Ausgaben, Rangliste (Monatsfilter) |

`DateTimeField` (`src/components/ui/DateTimeField.tsx`) gibt es als gemeinsame Komponente (volle Breite, 44 px, Hinweis "Uhrzeit in deutscher Zeit", frühester und spätester Zeitpunkt in Worten), aber **sie wird nur in der Showcase benutzt**, in keiner echten Maske. Alle Masken nutzen das native Feld direkt.

## 2. Befund
1. **Geburtsdatum (Willkommen):** `type="date"` mit Hinweiszeile. Auf dem Desktop gelingt das Tippen (`05051995` springt durch Tag, Monat, Jahr); auf manchen Handys öffnet ein Dreh- oder Kalender-Popup, in dem man für 1995 viele Male zurückblättert, und es verdeckt das Feld. Wer im Popup falsch tippt, merkt es oft nicht.
2. **Folge eines Tippfehlers ist hart:** Ein Geburtsdatum, das auf unter 16 Jahre führt, **löscht das Konto** (`/unter-16`). Die Prüfung (`birthDateError`) fängt Zukunft und ungültige Kalenderdaten ab, aber ein vertauschter Tag/Monat oder ein Jahr wie 2005 statt 1995 ist ein gültiges Datum. Hier lohnt sich eine Rückmeldung im Klartext vor dem Abschluss ("Du bist am 5. Mai 2005 geboren, 20 Jahre alt").
3. **Termine (datetime-local, date, time):** Für Termine in der Nähe (nächste Wochen) sind die nativen Wähler auf dem Handy gut (großes Rad, kein Tippen nötig); auf dem Desktop geht Tippen ebenfalls. Probleme: uneinheitliche Hinweise (nur einzelne Masken nennen Format, Zeitzone oder Mindestwert), uneinheitliche Breite und Höhe (`className="field"` gegen `FIELD_CONTROL`), `datetime-local` hat kein Sekundenraster, aber `step={900}` wird nicht überall gesetzt, und die Browser zeigen Platzhalter in der Sprache des Geräts, nicht der Seite.
4. **Tests:** Alle E2E-Specs füllen native Felder mit ISO-Werten (`"2030-01-01"`, `"1995-05-05"`, `futureLocal(...)`): 10 Stellen mit festem Datum und 15 Specs über `futureLocal`. Native Felder behalten diese Tests unverändert; jede Änderung der Feldart verlangt Anpassung (zentral in `tests/e2e/helpers.ts` bei `onboard`, `futureLocal` und einzelnen Specs).

## 3. Anforderungen
- **Tastatur:** Tab-Reihenfolge entspricht der Reihenfolge; Eingabe per Tippen ohne Maus möglich; Enter im letzten Feld schickt ab (bestehendes Verhalten des Assistenten).
- **Barrierefreiheit:** sichtbares Label (`Field`), Format als Hinweiszeile, `aria-describedby`, Fehler am Feld mit `role="alert"`, bei mehreren Teilfeldern ein `fieldset` mit `legend` (Gruppenname), Fehlermeldung nennt, was zu tun ist. 44-px-Ziele und 16 px Schrift (kein Zoom auf iOS).
- **Eingabe per Text:** `05.05.1995` und `05051995` müssen beim Geburtsdatum akzeptiert werden, ohne dass ein Kalender nötig ist.
- **Format-Hinweis:** "Tag.Monat.Jahr, zum Beispiel 15.03.1990" (steht seit PR zu `turnier-anlegen-weg` schon am Feld).
- **Mobil (390 px):** keine seitliche Verschiebung, kein verdeckender Dialog für das Geburtsdatum, Zifferntastatur (`inputmode="numeric"`).
- **Datenschutz:** Das Geburtsdatum bleibt "nie gespeichert" (wird nicht in den Entwurf im Browser geschrieben); der Server prüft unverändert `JJJJ-MM-TT`.
- **Sicherheit gegen Tippfehler:** Rückmeldung im Klartext vor dem Abschluss, solange ein Fehler das Konto löscht (siehe Befund 2).

## 4. Lösungsvorschlag (zweigeteilt)
**A. Geburtsdatum: drei Zifferfelder statt nativem Datum** (Tag, Monat, Jahr in einem `fieldset` mit `legend` "Geburtsdatum").
- Felder `<input inputmode="numeric" autocomplete="bday-day|bday-month|bday-year" maxlength=2|2|4>`; automatischer Sprung zum nächsten Feld bei vollständiger Eingabe (Tastatur bleibt der Weg, Tab funktioniert immer).
- Der Client setzt daraus den ISO-String `JJJJ-MM-TT` zusammen und gibt ihn an die bestehende Prüfung (`validatePlayerStep("alter", w)`); **Server und Validierung bleiben unverändert**.
- Darunter eine Bestätigungszeile in Worten, sobald das Datum gültig ist ("5. Mai 1995"; **entschieden: kein Alter**, siehe Abschnitt 6) und, wenn die Angabe unter 16 Jahre führt, der Unter-16-Hinweis mit den Folgen **vor dem Absenden**: fängt vertauschte Felder und falsche Jahre ab, ohne das Konto zu riskieren.
- Wer `05051995` in ein einzelnes Feld tippt oder einfügt, wird geführt: Einfügen in das Tagfeld teilt auf die drei Felder (Komfort, optional).
- Alternative, einfacher: **ein** Textfeld `TT.MM.JJJJ` mit Maske. Weniger Aufwand, aber Screenreader und Autofill sind schwächer; nicht empfohlen.

**B. Termine: natives Feld behalten, aber über `DateTimeField` (und ein Geschwister `DateField`/`TimeField`) vereinheitlichen.** Native Wähler sind für Termine auf dem Handy gut; der Gewinn ist Einheit: gleiche Breite, gleiche Hinweise (Zeitzone, Mindestwert in Worten, `step=900`), gleiche Fehleranzeige. Das ist ein mechanischer Umbau, der Reihe nach je Maske geschieht (nicht in einem Zug).
- Nicht anfassen ohne Absprache: `SchedulingPanel.tsx` (w3).
- Monatsfelder (`type="month"`) bleiben (Admin, Filter, kein Neuling-Pfad).

## 5. Dateien und Tests
**Phase 1 (Geburtsdatum), Aufwand ca. 1 Task-Tag:**
- `src/app/willkommen/PlayerOnboarding.tsx` (Schritt "Alter": drei Felder, Bestätigungszeile),
- neue Komponente `src/components/ui/DateParts.tsx` (Tag, Monat, Jahr, Teilfelder, setzt ISO), mit Unit-Test,
- `src/lib/player-onboarding.ts` nur wenn die Zusammenführung dort statt im Client geschehen soll (Vorschlag: im Client, Server unverändert),
- Tests: `tests/unit/ui-assistent.test.ts` und `tests/unit/player-onboarding*.test.ts` (Markup, Zusammenführung, Prüfung), `tests/e2e/helpers.ts` (`onboard` füllt Tag, Monat, Jahr), `tests/e2e/willkommen-onboarding.spec.ts` (Eingabe `05051995`, Zukunftsdatum, unter 16, Bestätigungszeile, Tastatur), axe je Schritt.
- Erstnutzer-Test: Ziel "Ich bin neu und möchte mit meinem Team mitspielen" (A2) plus der Willkommen-Weg des Veranstalters (turnier-anlegen); Kriterium: Geburtsdatum ohne Hilfe in höchstens 2 Aktionen (Tippen der 8 Ziffern zählt als eine abgeschlossene Eingabe).

**Phase 2 (Termine), Aufwand ca. 2 bis 3 Task-Tage, je Maske ein Commit:**
- Neu `DateField` und `TimeField` neben `DateTimeField` (`src/components/ui/`), Unit-Tests und Showcase-Einträge,
- Umstellung der Masken in dieser Reihenfolge nach Sichtbarkeit für Neulinge: Turnier-Assistent, Privatspiel, Spielsuche anlegen, Halle-Onboarding und Hallenkalender, Matchmaking, Mitspieler, danach Admin-Masken,
- E2E-Specs bleiben (native Felder, ISO-Werte), nur Locator-Anpassungen falls Labels sich ändern; `ui-form.spec.ts` und `ui-regeln.spec.ts` decken Breite, Höhe und Kontrast der Showcase ab.

## 6. Entscheide (Produkt, entschieden)
1. **Bestätigungszeile zum Geburtsdatum:** Sie zeigt **nur das Datum in Worten** (zum Beispiel „5. Mai 1995“), **kein Alter**. (Der Vorschlag, das Alter zu zeigen, ist damit verworfen.)
2. **Eingabe des Geburtsdatums:** **drei Felder** (Tag, Monat, Jahr), kein Feld mit Maske.
3. **Termin-Felder:** **vereinheitlichen und nativ lassen**, nicht ersetzen.
4. **Unter 16:** Der **Hinweis steht vor dem Absenden** (nicht erst nach der Eingabe oder auf der Folgeseite), mit den Folgen (siehe Seite „Unter 16“).

Umsetzung: Backlog 347, in Arbeit bei w4 (Zweig `feat/geburtsdatum-felder`).

## 7. Risiken
- Zwischen nativem Feld und drei Textfeldern ändert sich die Autofill- und Screenreader-Erfahrung: im Erstnutzer-Test mit Tastatur und Handy prüfen.
- `onboard()` in den Hilfen der E2E-Specs ist die zentrale Stelle für alle Neukonten; eine Änderung dort betrifft viele Specs gleichzeitig und muss in einem Zug geschehen.
- Das Geburtsdatum darf in keiner Phase in den Entwurf im Browser oder in Protokolle gelangen (Test "Geburtsdatum bleibt nirgends stehen" bleibt).
