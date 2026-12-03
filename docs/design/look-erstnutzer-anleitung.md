# Anleitung: Erstnutzer-Prüfer mit Look AN (Szenarien 2, 3, 5, 6)

Für den frischen Prüfer (nicht der Ersteller, nur lesend, schreibt keinen Code). Ziel: vier Wege so durchgehen, wie es ein Erstnutzer täte, und in einer Belegtabelle festhalten, wo er stockt. Plan und Prüfpunkte: `docs/design/look-erstnutzer-plan.md`; Einschalte-Bedingungen: `docs/design/look-einschalten.md`.

## 1. Vorbereitung (macht der Task Manager oder der freigegebene Worker, vor dem Lauf)
1. Frischer Worktree auf `main` mit allen Look-Paketen (inklusive L7a und Politur): `node scripts/worktree.mjs create <branch> <worker> --base origin/main`. Prüfen mit `pwd` und `git branch --show-current`.
2. Server: `npm run dev -- -p 310X` des Workers (nicht 3100: gehört dem Nutzer). Höchstens 2 Dev-Server gleichzeitig, 1 Chromium.
3. **Schalter `look_start_enabled` AN** in der Worker-DB (`soccaz_wN`, nie `soccav2`): im Admin unter `/admin/einstellungen` (Plattform-Admin, mit Rückfrage). Danach Seite neu laden und prüfen: Startseite ist dunkel (Look).
4. Browser: ein Chromium, zuerst Handy (390 x 844), danach Desktop (1440 x 900). Bildschirmfotos (ganze Seite) in `abnahme/look-erstnutzer-<Szenario>/`.
5. `.env*` weder lesen noch ausgeben. Alle Konten sind Dev-Konten (Dev-Login: „Als Dev-Nutzer anmelden“, beliebige Test-Adresse `name@test.local`).

## 2. Konten und Seeds
| Konto | Anlage | Für |
|---|---|---|
| `neu1@test.local` | Dev-Login, NICHT einrichten (Willkommen offen lassen) | Szenario 2 |
| `neu2@test.local` | Dev-Login, nicht einrichten | Szenario 3 |
| `demo-a@soccav2.local`, `demo-b@soccav2.local` | `node --env-file=.env.local scripts/seed-demo.mjs` (zwei Teams mit je 5 Spielern; Aufräumen `--clean`) | Szenario 5 |
| `orga1@test.local` | Dev-Login, dann der Task Manager setzt `is_organizer` (Veranstalter) oder nutzt die Admin-Maske | Szenario 6 |
Danach, falls ein Turnier gefüllt werden soll: `npx tsx --env-file=.env.local scripts/seed-tournament.mts fill <turnierId>`; eine Lobby füllen: `npx tsx --env-file=.env.local scripts/seed-lobby.mts <matchId>` (nur lokal, Schutz auf `soccaz_w1` bis `soccaz_w4`).
**Trockentest der Seeds (2026-12-03, Worker-DB `soccaz_w1`, ohne Browser):** `seed-demo.mjs` läuft in Sekunden und legt „Demo Alpha“/„Demo Bravo“ (je 5 Spieler, Admins `demo-a@soccav2.local`, `demo-b@soccav2.local`) an; `--clean` entfernt Spiele, Teams und Nutzer der Demo-Daten. **Achtung:** `seed-demo.mjs` schaltet dabei `payments_enabled` und `card_payments_enabled` EIN (lokales Kartenmodell), und `--clean` stellt sie NICHT zurück. Für den Erstnutzer-Lauf, der Produktion nachbilden soll (Zahlungen AUS), danach die beiden Schalter im Admin wieder ausschalten oder den Lauf bewusst im Kartenmodell fahren und das im Beleg vermerken. `seed-lobby.mts` braucht eine bestehende Lobby (erst S5 bis zur Lobby, dann füllen), `seed-tournament.mts fill` ein bestehendes Turnier (erst S6 bis zur Anmeldung). Beide haben denselben Datenbank-Schutz (nur `soccaz_w1` bis `soccaz_w4`, `soccav2`).
Reihenfolge: Seeds und Schalter VOR dem Lauf; Szenario 2, dann 3 (neues Konto jeweils), dann 5, dann 6. Zwischen den Szenarien ausloggen (neuer Browser-Kontext).

## 3. Szenarien
**S2 Neuer Spieler (`neu1`, ca. 10 Min):** `/` → „Anmelden“ → Dev-Login → Willkommen (Position, Stadt, Alter, Zustimmung; absichtlich einmal falsch/leer lassen: Fehler am Feld? Fokus?) → `/app`. Prüfen: kein Hell-Dunkel-Sprung, Zurück-Taste, erste Schritte sichtbar, Klicks bis zur App zählen.
**S3 Neuer Captain (`neu2`, ca. 10 Min):** Willkommen „Ich werde selbst Captain“ → „Team gründen“ → Teamname/Stadt → Teamseite → Einladungslink erstellen und kopieren. Prüfen: Rücksprung, eine Hauptaktion je Bildschirm, versteht man, was nach dem Gründen kommt; Zeit bis zum Link (Ziel <= 3 Minuten).
**S5 Spiel und Lobby (`demo-a`, `demo-b`, ca. 15 Min):** als `demo-a` „Spiel suchen“ (je nach Stand der Einstiege Assistent oder `/suche`) → Termin anbieten; als `demo-b` annehmen; beide in der Lobby: Bereitmachen, Status, Einladungslink, „Zur Spielseite“. Prüfen: genau eine Hauptaktion je Bildschirm (auch der Mittelknopf der Navigation zählt), Kleintexte lesbar, Gast-Sicht: dieselbe Lobby ohne Anmeldung (neuer Kontext) zeigt Initialen.
**S6 Veranstalter (`orga1`, ca. 15 Min):** „Turnier anlegen“ (Assistent) → Turnierseite → Anmeldung öffnen → (nach Füllen per Seed) Baum, 390 px (Runden) und 1440 px (Gitter) → Ergebnis melden. Prüfen: Assistent-Schritte, Baum lesbar, Spielplan-Kasten, keine Zahlungswörter, wo nicht vorgesehen.

## 4. Belegtabelle (je Schritt eine Zeile)
| Szenario | Schritt | Erwartung | Ergebnis (OK / Stolpern / Blocker) | Bild | Anmerkung |
|---|---|---|---|---|---|
Schwere: **Blocker** = Weg nicht fortsetzbar oder Hell-Dunkel-Bruch, **Stolpern** = Verzögerung, Missverständnis oder Fehlbedienung, **Politur** = kosmetisch. Bekannt und nicht zu werten: Rollback-Übergang (bis 4 s gemischt nach dem Ausschalten, Neuladen behebt es), Next-Dev-Overlay (Kreis „N“), Testnamen aus Seeds.

## 5. Nach dem Lauf (Pflicht)
1. Server beenden; Port-Beleg (`netstat -ano`, Listener des Ports = 0) und `tasklist | grep -ci headless` = 0.
2. Schalter `look_start_enabled` wieder AUS (Worker-DB), Seeds aufräumen (`seed-demo.mjs --clean`) UND die Zahlungsschalter `payments_enabled` und `card_payments_enabled` wieder AUS (nur Worker-DB, im Admin oder per `setPlatformSetting`): `seed-demo.mjs` schaltet sie EIN, `--clean` stellt sie nicht zurück (Backlog-Zeile an w2). Stand 2026-12-03: nach dem Trockentest von w1 in `soccaz_w1` wieder AUS gestellt (vorher beide EIN, nachher beide AUS).
3. Ergebnis (Belegtabelle, Bilder, Befunde nach Schwere) an den Task Manager; Blocker gehen vor dem Einschalten ins Backlog.
