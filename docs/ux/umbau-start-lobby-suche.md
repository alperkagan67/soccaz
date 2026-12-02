# Umbau im neuen Look: Startseite und Meine Spiele, Lobby, Spiel suchen

Status: **Entwurf zur Einordnung, ohne Termine.** Nur Befund, Reihenfolge, Erstnutzer-Kriterium und Dateien je Seite; der Aufwand ist grob in Task-Tagen eines Writers.

Bezug und Grenzen:
- Stand des Codes: `origin/main` (6babd3c6). Der Befund stützt sich auf `docs/ux/struktur.md` (Browser bei 390 px, Zahlungen aus, **nicht** im Turnier-Betrieb), den Backlog und die Erstnutzer-Tests zu `#486` (Anmelden am Handy) und zur Lobby-Pause. Ich habe die Seiten für dieses Dokument **nicht neu im Browser angesehen**.
- Look-Referenz: `DESIGN.md` und die Musterseite „Turnier anlegen“ (`docs/design/musterseite-look.md`, `docs/design/umbau-look-plan.md`). Beide Dateien liegen noch im Zweig `feat/turnier-assistent-look` und sind nicht auf `main`; dieses Dokument wiederholt sie nicht und ändert sie nicht. Die dortigen Pakete 0 (Fundament) und 1 (Gerüst) sind Voraussetzung, sie sind hier **nicht** Teil der Schätzung. Die Look-Entscheidungen (hell oder nur dunkel, zweite Schrift) stehen dort und sind offen.
- Zahlungs- und Lobby-Regeln aus 012/013 bleiben unverändert; der Umbau ändert Darstellung und Reihenfolge, keine Server-Logik.

## 1. Was für alle drei Gruppen gilt
- **Reihenfolge je Seite:** erst Befund beheben, der nur Text oder Reihenfolge betrifft (kleine PRs, im heutigen Look), dann die Seite im neuen Look. So bleibt jede Abnahme einzeln lesbar und der Look-PR trägt keine Funktionsänderung.
- **Erstnutzer-Kriterium** (Regel R2): ein frischer Tester mit einem Ziel in Nutzersprache, Handy 390 × 667 und 390 × 844, ohne Hilfe. Bestanden heißt: Ziel erreicht, keine Sackgasse, kein Knopf, der nur in eine Fehlermeldung führt. Jede Seitengruppe bekommt einen eigenen Lauf nach dem Umbau.
- **Reihenfolge der Gruppen:** Startseite und Meine Spiele zuerst (Einstieg jedes Nutzers), dann Spiel suchen (führt in die Lobby), dann die Lobby (größte Seite, Geldpfade, `security-reviewer` Pflicht).
- **Gemeinsame Dateien** (`globals.css`, `layout.tsx`, `Header.tsx`, `BottomNav.tsx`, `Footer.tsx`) fasst dieses Paket **nicht** an; sie gehören zu Paket 0 und 1 der Look-Planung.
- **Begriffe** richten sich nach `docs/design/begriffe.md`; offene Begriffsfragen stehen im Backlog (344, 359).

## 2. Gruppe A: Startseite `/` und Meine Spiele `/app`

| Punkt | Inhalt |
|---|---|
| Befund `/` | Hauptaktion je nach Zustand (Turnier-Betrieb: Turniere; angemeldet: Mein Bereich; sonst Anmelden), daneben „Team gründen“ und „Anfragen ansehen“. Der Weg für Hallenbetreiber führt über die Fußzeile (Backlog 352). |
| Befund Hallen-Einstieg `/` (Erstnutzer-Test Halle anmelden, Backlog 387) | Die Startseite zeigt keinen Weg für Hallenbetreiber; er steht nur in der Fußzeile („Für Hallenbetreiber“). Mit dem Entscheid zum Konto-Menü (`Halle anmelden` für Nutzer ohne Halle) bekommt auch die Startseite einen sichtbaren, ruhigen Einstieg „Halle anmelden“ (zweitrangig gegenüber der Hauptaktion; Gruppe F, Paket T6). |
| Befund `/app` | Für neue Spieler im vollen Betrieb: „Du hast gerade kein Spiel“ auch für Turnierteilnehmer, „Spiel suchen“ mehrfach, drei Spielarten zur Wahl, Turniertext mit „Eintritt pro Spieler“ (struktur.md, teils durch #429 behoben). Das Profil „null“ am Handy ist mit #486 behoben. Kein Hinweis auf Hallen im Konto-Menü (Backlog 311). |
| Befund `/app` ohne Team (Erstnutzer-Test Startseite, Backlog 376) | Wer ohne Team auf `/app` landet, hat nur den Text „Gründe eins oder öffne einen Einladungslink, den dir ein Team-Admin schickt“ und die Hauptaktion „Team gründen“. Einen Weg „Ich habe einen Einladungslink“ gibt es nicht: Wer den Link nicht gerade geöffnet hat (Nachricht verloren, in einer anderen App geöffnet), findet keinen Weg zurück. |
| Reihenfolge | 1. Texte und Reihenfolge der Karten auf `/app` (eine Hauptaktion je Zustand: Neuling, mit Team, im Turnier). 2. Startseite im neuen Look, 3. `/app` im neuen Look (Spielerkarte oben, „Dein Stand“ zuerst, danach Spiele nach Modus). |
| Erstnutzer-Kriterium | **Ziel 1: „Ich habe einen Einladungslink und möchte meinem Team beitreten.“** (frischer Spieler ohne Team, Start `/app` nach Anmeldung; Vorschlag höchstens 4 Aktionen: Weg „Ich habe einen Einladungslink“, Link einfügen, bestätigen, Team beitreten). Ziel 2: „Ich bin neu und möchte mit meinem Team mitspielen.“ (Startseite → Anmelden → Willkommen → Mein Bereich → nächster Schritt ohne Suchen). Ziel 3: „Ich möchte mein Turnier wiederfinden.“ |
| Konzept Einladungslink (Ziel 1) | Auf `/app` ohne Team stehen **zwei gleichwertige Wege** nebeneinander: „Team gründen“ und „Ich habe einen Einladungslink“. Der zweite öffnet eine Karte mit einem Feld „Einladungslink einfügen“ und dem Satz „Den Link schickt dir der Team-Admin, zum Beispiel per WhatsApp.“ Das Feld liest nur die Adresse und leitet auf `/einladung/<Token>` weiter; **der Server prüft das Token wie heute** (neutrale Meldung bei falschem oder abgelaufenem Link, kein Hinweis, ob es ihn gibt), nichts wird gespeichert. Hat der Nutzer den Link schon geöffnet, bleibt der bisherige Weg (Anmeldung mit Rückkehr, `next`) unverändert. Zustände: Feld leer (Knopf gesperrt), keine gültige Adresse (Hinweis am Feld, Beispiel nennen), Team voll oder Link abgelaufen (Seite der Einladung erklärt es mit Ausweg „Team gründen“). Dateien: `src/app/app/page.tsx`, neu `src/app/app/EinladungslinkFeld.tsx`, neu `src/lib/einladungslink.ts` (Adresse zu Pfad, reine Funktion mit Unit-Test), Tests unter `tests/unit` und ein E2E zu Ziel 1. Aufwand: 1 Task-Tag; gehört zu Paket T4 der Reihenfolge (`docs/ux/umbau-reihenfolge.md`). |
| Dateien | `src/app/page.tsx`, `src/app/app/page.tsx`, `src/app/app/TurnierDashboard.tsx`, Bausteine unter `src/components/ui/` (nur Abholen, nicht ändern: Änderungen daran gehören zu Paket 0). Tests: `tests/e2e/basics.spec.ts` und die Tests zu Start und Mein Bereich (Test-IDs bleiben). |
| Aufwand | 2 bis 3 Task-Tage Start, 2 bis 3 Task-Tage `/app`. |

## 3. Gruppe B: Spiel suchen (`/suche`, `/matchmaking`, `/app/suche/neu`)

| Punkt | Inhalt |
|---|---|
| Befund | Zwei Wege neben- und durcheinander: „Lobby aufmachen“ (`/matchmaking`) und „Spielsuche mit festem Termin“ (`/app/suche/neu`, 8 Felder auf einmal, nur über Revanche oder Herausfordern erreichbar: Backlog 350). Die Liste „Offene Lobbys“ (`/suche`) zeigt vor der Liste Spielarten und sechs Filterfelder. Begriffe „Lobby aufmachen“, „Offene Suchen“, „Spiel suchen“ irreführend (Backlog 344). Alles im Turnier-Betrieb gesperrt, also nur im vollen Betrieb prüfbar. |
| Reihenfolge | 1. Begriffe entscheiden (Produktfrage an den Orchestrator: ein Wort für die Suche), 2. Liste zuerst, Filter eingeklappt, Stadt vorbelegt (klein, `/suche`), 3. Zusammenlegung zu **einem** Assistenten („fester Termin oder flexibel?“ als erster Schritt, Rest vorbelegt; struktur.md), 4. neuer Look. Schritt 3 ist ein Ablauf-PR mit Server-Aktion; er hängt an der Produktentscheidung und am Assistenten-Baustein (heute ohne bedingte Schritte und ohne „Ändern“ aus der Zusammenfassung). |
| Erstnutzer-Kriterium | „Ich suche einen Gegner für mein Team am Samstagabend.“ Dann: „Ich möchte ein offenes Gesuch annehmen.“ Ziel erreicht, wenn die Lobby des Spiels erscheint und der nächste Schritt dort genannt ist. |
| Dateien | `src/app/suche/page.tsx`, `src/app/suche/[id]/page.tsx`, `src/app/suche/[id]/AcceptForm.tsx`, `src/app/suche/[id]/CancelButton.tsx`, `src/app/suche/layout.tsx`, `src/app/matchmaking/page.tsx`, `src/app/matchmaking/QueueForm.tsx`, `src/app/matchmaking/layout.tsx`, `src/app/app/suche/neu/page.tsx`, `src/app/app/suche/neu/RequestForm.tsx`, `src/app/app/suche/layout.tsx`. Tests: die E2E zu Matchmaking und Spielsuche (vor dem Start per `git grep` prüfen). |
| Aufwand | 3 bis 4 Task-Tage ohne Zusammenlegung, plus 3 bis 4 für den Assistenten (nach der Produktentscheidung). |

## 4. Gruppe C: Lobby `/lobby/[id]`

| Punkt | Inhalt |
|---|---|
| Befund | Eine Seite mit vielen Bausteinen (Herausforderung, Uhrzeit, Hallen-Veto, Bereit, Kader, Einladen, Karte, Freigabe, Anteil übernehmen, Absage); „Dein Stand“ steht seit 013 oben. Aus der Lobby-Pause (Erstnutzer-Test Captain, Handy): Hinweis gut sichtbar und verständlich; offen sind „Ich bin bereit“ und „Spiel bestätigen“ bleiben aktiv und führen nur in die Fehlermeldung (357, 363), Antwort unter der unteren Navigation verdeckt (362), widersprüchliche Texte bei „Spiel bestätigen“ (364), doppelte Meldung zur Bezahlung (361), unerklärte Begriffe Captain, Team-Admin, Pool (359), „Verbinde …“ verschwindet nicht (360). Die Absage nennt ihre Folgen nicht vor dem Absenden (struktur.md). |
| Reihenfolge | 1. Zustände und Texte ohne Look: Knöpfe bei Pause deaktivieren mit Grund (357, 363), einen Wortlaut für die Pause (361), Widerspruch bei „Spiel bestätigen“ (364), Begriffe erklären (359), Meldung bei „Ich bin bereit“ sichtbar halten (362). 2. Je Zustand genau ein Baustein offen, Erledigtes eingeklappt (über die vorhandene Schrittanzeige `Steps.tsx`). 3. Seite im neuen Look. 4. Karte, Freigabe, Anteil übernehmen als geführter Ablauf „Bereit machen“ (nur mit Zahlungen und Karte AN prüfbar). |
| Erstnutzer-Kriterium | „Ich möchte in meiner Lobby bezahlen und bereit sein.“ (als Captain und als Mitspieler, mit Zahlungen AN, einmal mit Karte AN, einmal mit Karte AUS). Zweites Ziel: „Ich möchte mein Spiel absagen und weiß, was dann passiert.“ |
| Dateien | `src/app/lobby/[id]/page.tsx`, `LobbyClient.tsx`, `LobbyCaptainBar.tsx`, `LobbyRoster.tsx`, `Steps.tsx`, `FinalConfirm.tsx`, `ChallengePanel.tsx`, `SchedulingPanel.tsx`, `VenueBox.tsx`, `VetoPanel.tsx`, `PrivateTools.tsx`, `CardForm.tsx`, `AuthorizeButton.tsx`, `CoverShare.tsx`, `AbsageNachAbbuchung.tsx`; dazu `src/lib/lobby-pause.ts` (nach dem Merge von `fix/lobby-pause-hinweis`), `src/lib/lobby-stand.ts`, `src/lib/lobby-fehler.ts`. Die Server-Dateien (`src/server/lobby.ts`, `src/server/payments/*`) werden **nicht** geändert; was dort fehlt (zum Beispiel ein Grund für das Deaktivieren), kommt als Anzeige aus den vorhandenen Werten. Tests: `tests/e2e` zur Lobby (Test-IDs bleiben), Unit-Tests zu Lobby-Stand und Lobby-Pause. |
| Aufwand | 2 Task-Tage für Schritt 1, 4 bis 5 für Schritte 2 und 3, 2 bis 3 für Schritt 4. Jeder PR im Geld- und Rechtepfad mit `security-reviewer` und zwei grünen CI-Läufen. |

## 5. Reihenfolge der drei Gruppen und Abhängigkeiten
1. Schritt 1 der Lobby (Zustände und Texte) und die kleinen Text-PRs der Gruppen A und B laufen **vor** dem Look und können einzeln gehen; sie ändern disjunkte Dateien (Lobby, `/app`, Suche), parallel nur nach Dateiliste vorab.
2. Look-Pakete 0 und 1 (Fundament, Gerüst) müssen stehen, bevor eine Gruppe im neuen Look umgebaut wird.
3. Dann A (Start, Meine Spiele), dann B (Suche), dann C (Lobby Schritte 2 bis 4).
4. Die Zusammenlegung der Suche (B, Schritt 3) wartet auf die Produktentscheidung zu den Begriffen und auf die Bedingungen des Assistenten-Bausteins (`Assistent.tsx`, bei w1 im Look-Zweig).

## 6. Offen und nicht enthalten
- Keine Termine, keine Zuordnung zu Personen.
- Nicht geprüft: aktueller Ist-Stand jeder Seite im Browser; die vollständige Liste der betroffenen E2E-Specs.
- Offene Produktfragen: ein Wort für „Spiel suchen“ (344), ob „Spiel suchen“ und „Lobby aufmachen“ zu einem Weg werden (struktur.md), Hell oder nur dunkel (Look-Planung).
