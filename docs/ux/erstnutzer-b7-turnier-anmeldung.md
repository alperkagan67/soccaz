# Erstnutzer B7: „Turnier-Anmeldung als Captain“ (Plan)

Status: Plan, nur Doku. **Korrektur nach dem Lauf (2026-12-03):** Der Seed legt die Turniere **privat** an (Standard von `createTournament`; öffentlich nur mit dem Haken „öffentlich“ im Assistenten, `tournament-actions.ts`); private Turniere stehen nicht in `/turniere`. Der Start ist der Einladungslink des Veranstalters, den der Seed ausgibt (Link A und Link B); die Ziele „von der Turnierliste“ unten lesen sich als „vom geöffneten Link“. Lauf nach dem Push von T5 (Texte der Turnier-Seiten) und der Server-Meldungen; Protokollvorlage: `docs/ux/erstnutzer-protokoll.md`.

## Ziel in Nutzersprache (das bekommt der Test-Agent)

„Ich bin Captain eines Teams und möchte mein Team bei einem Turnier anmelden.“ Der Agent bekommt nur dieses Ziel, die Startadresse (der Einladungslink des Veranstalters) und ein Testkonto, nicht die Soll-Zahl.

## Soll (X, vom Task Manager gehalten)

Höchstens **4 Aktionen vom geöffneten Einladungslink bis „Euer Team ist angemeldet“**, ohne Hilfe und ohne Sackgasse:
1. Den Einladungslink öffnen und anmelden (Dev-Login; zählt mit).
2. Das eigene Team wählen (entfällt bei genau einem Team, dann vorbelegt).
3. „Team anmelden“ bestätigen.
4. Reserve (z. B. Hinweis „Anmeldung läuft“ lesen, kein Klick nötig).

Zusatzkriterien (Begriffe T5, `docs/design/begriffe.md`): sichtbar sind „Angemeldete Teams (n von N)“, „Anmeldung läuft“, „Für <Team> mitspielen“ (Mitglied) und „Team ist komplett (mind. 4 Spieler)“ (Captain); nirgends „Kader“ oder „vollzählig“ als Aktion, auch nicht in Fehlermeldungen (Server-Meldungen der T5-Folge).

## Szenarien

| Nr. | Wer | Ablauf | Erwartung |
|---|---|---|---|
| B7a | Captain mit einem vollständigen Team (mind. 4 Mitglieder) | Einladungslink → anmelden | angemeldet in ≤ 4 Aktionen; „Angemeldete Teams (1 von N)“ nennt das Team |
| B7b | Captain mit zwei Teams | wie B7a, Teamwahl nötig | die Wahl ist verständlich (Team-Namen, keine IDs) |
| B7c | Captain, Team mit nur 3 Mitgliedern | Anmeldung versucht | verständliche Meldung (Team-Pflicht: mind. 4), mit nächstem Schritt „Mitglieder einladen“, keine Sackgasse |
| B7d | Mitglied (kein Captain) desselben Turniers | Turnierseite öffnen | „Für <Team> mitspielen“ statt Team-Anmeldung; sonst nur Hinweis, dass der Captain anmeldet |
| B7e | Captain nach der Anmeldung | „Team ist komplett“ melden | Knopf nennt „mind. 4 Spieler“; Meldung bei zu wenigen Spielern sagt „Komplett geht mit 4 bis 6 angemeldeten Spielern.“ |

## Seeds (neu, lokal, nur Worker-DB; Schutz wie `scripts/lib/seed-guard`)

Neues Skript `scripts/seed-turnier-anmeldung.mts` nach dem Muster von `seed-veranstalter.mts` und `seed-tournament.mts` (jeder Lauf entfernt zuerst die eigenen Konten `anmeldung-*@test.local` und legt sie neu an):
- `anmeldung-captain@test.local` (Captain von „Test-Team Eins“ mit 4 Mitgliedern, Willkommen abgeschlossen) → B7a.
- `anmeldung-captain2@test.local` (Captain von zwei vollständigen Teams) → B7b.
- `anmeldung-klein@test.local` (Captain von „Test-Team Klein“ mit 3 Mitgliedern) → B7c.
- `anmeldung-mitglied@test.local` (Mitglied von „Test-Team Eins“, kein Captain) → B7d.
- **Zwei** Turniere, beide privat und nur per Einladungslink erreichbar, im Status Anmeldung (Veranstalterkonto `anmeldung-veranstalter@test.local`, Anmeldeschluss in der Zukunft, 8 Plätze, Gratis-Turnier damit die Zahlung nicht stört): „Anmeldung Hallenturnier Essen“ (Link A) und „Anmeldung Link-Turnier Essen“ (Link B).
- Ausgabe des Skripts: die zwei Einladungslinks (Link A, Link B) und das Testkonto je Szenario.

## Umgebung

Port 3102, Worker-DB, `TURNIER_ONLY=0` (damit Team-Wege offen sind), Zahlungen AUS oder `PAYMENTS_FAKE=1`; Handy 390 × 844 und Desktop 1280 × 800; ein Chromium zur Zeit; Server danach beenden (Regeln wie `erstnutzer-protokoll.md`). Schalter: keine nötig; Look-Schalter AUS und AN je einmal (B7a).

## Dateien

Nur Doku und Seed: `docs/ux/erstnutzer-b7-turnier-anmeldung.md` (dieses Papier), `scripts/seed-turnier-anmeldung.mts` (neu, mit dem Lauf), Eintrag in `docs/ux/erstnutzer-ziele.md` (Ziel B7 mit X = 4, vom Task Manager).

## Belege

**B7 Lauf 1 (2026-12-03, Stand `69fcd487`, frischer Erstnutzer-Agent):** a, b und d bestanden; c (Team zu klein) nicht bestanden: nur ein Fehlertext nach dem Klick („erst 3 von 4 Mitgliedern … Einladungslink teilen“), ohne zweiten Weg und ohne Link. Behoben mit #643 (Karte „Team zu klein“ mit zwei Wegen, Dropdown mit Spielerzahl, Wortlaut „Spieler“).

**B7c Wiederholung (2026-12-03, Stand `1a44e3b5`, Port 3102, Worker-DB `soccaz_w4`, Seed `seed-turnier-anmeldung.mts`, Konto `anmeldung-klein@test.local`, Start Einladungslink A, frischer Erstnutzer-Agent): Kern BESTANDEN.**

- Karte „Dein Team hat erst 3 von 4 Spielern.“ mit zwei Wegen, keine Sackgasse, kein Fehlertext nach einem Klick, kein seitliches Scrollen bei 390 und 1280 px.
- Aktionen bis „Einladungslink erstellen“ sichtbar: 5 (Anmelden-Knopf, E-Mail, Name, Anmeldung absenden, „Einladungslink deines Teams teilen“), ohne die Felder des Dev-Logins 3. Soll „höchstens 4“: nur ohne die Dev-Login-Felder erfüllt (produktiv meldet ein Klick auf Google/Apple an).

Befunde (Backlog-Kandidaten, nicht Teil des Solls):

1. Wort für die Spieler eines Teams uneinheitlich: Turnierseite „Spieler“, Teamseite „3 Mitglieder“, „Spieler einladen“, „Kader (3)“.
2. „Einladungslink deines Teams teilen“ führt auf die ganze Teamseite; die Einladungsbox steht in der Mitte, erst „Einladungslink erstellen“ ist nötig (der Knopftext verspricht mehr). Vorschlag: direkt zur Box springen (Anker/Fokus) oder Knopf „Spieler einladen“.
3. Kein Rückweg von der Teamseite zum Turnier („danach zurück zur Anmeldung“).
4. „Mitspieler finden“ führt auf die Seite für Einzelspieler („Ich suche ein Spiel“) und passt nicht für einen Captain, dem ein Spieler fehlt.
5. Unklare Sätze in der Anmeldebox des Turniers: „Du wirst Captain dieses Teams im Turnier“ (er ist es schon), „Danach laden die Spieler sich über die Teamfunktion ein“.
6. Statusnamen unter „Angemeldete Teams“ doppelt („Angemeldet“/„angemeldet“, „Team komplett“/„Team komplett“).
7. Tippflächen unter 44 px: „Logo hochladen“ (36 px), ein unbeschrifteter Knopf 111 × 36 in „Team verwalten“; Links der Fußzeile eng.
8. Der Kontoknopf zeigt „Anmeldung“ (Name aus dem Seed): Verwechslung mit der Turnier-Anmeldung (Testdaten).
9. Erster Tipp auf den Einladungsknopf etwa 1 s ohne sichtbare Rückmeldung.

Seiteneffekt des Laufs: ein Einladungslink für das Team „Anmeldung Klein“ in der Worker-DB (Testdaten, der nächste Seed räumt ihn auf). Befunde 1 und 5 (nur Wortlaut) gehen in den Wortlaut-Branch von w4 (Backlog 452), die übrigen als Backlog-Vorschläge an w2.
