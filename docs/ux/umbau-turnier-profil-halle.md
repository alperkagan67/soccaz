# Umbau im neuen Look, Teil 2: Turnier-Seiten, Profil und Einstellungen, Halle

Status: **Entwurf zur Einordnung, ohne Termine.** Gleiche Form wie Teil 1 (`docs/ux/umbau-start-lobby-suche.md`, dort stehen auch die Regeln für alle Gruppen, die hier nicht wiederholt werden): Befund, Reihenfolge, Erstnutzer-Kriterium, Dateien, grober Aufwand in Task-Tagen eines Writers. Die vier Produktfragen an den Orchestrator sind entschieden (`docs/ux/produktfragen-umbau.md`).

Bezug und Grenzen:
- Stand des Codes: `origin/main` (6babd3c6). Der Befund stützt sich auf `docs/ux/struktur.md` (Browser bei 390 px, Zahlungen aus; der Teil Veranstalter dort **nicht im Browser geprüft**), den Backlog und die Erstnutzer-Tests (Hallen-Kalender #484, Anmelden am Handy #486, Lobby-Pause). Die Seiten habe ich für dieses Dokument **nicht neu im Browser angesehen**.
- Look-Referenz: `DESIGN.md`, `docs/design/musterseite-look.md` und `docs/design/umbau-look-plan.md` (liegen noch im Zweig `feat/turnier-assistent-look`). Die Look-Pakete 0 (Fundament) und 1 (Gerüst) sind Voraussetzung und nicht Teil der Schätzung.
- Der Umbau ändert Darstellung und Reihenfolge, keine Server-Logik. Das Anlegen eines Turniers (`/app/turniere/neu`) ist die Musterseite von w1 und **nicht** Teil dieses Plans.

## 1. Gruppe D: Turnier-Seiten (Liste, Detail, Teilnehmer-Sicht)

### Erster Punkt dieses Plans: Turnier anlegen (Weg zum Assistenten)
Backlog 365 und 366 (Erstnutzer-Test Turnier-Assistent), vor allen anderen Punkten dieses Dokuments:
- **Knopf „Turnier anlegen“ sichtbar im Menü „Turniere“** für freigeschaltete Veranstalter (heute steht dort nur „Nur freigeschaltete Veranstalter … Admin anrufen“ ohne Knopf, der Link „Turnier veranstalten“ erst ganz unten auf `/app`). Der Hinweistext darf freigeschalteten Nutzern nicht widersprechen; Nicht-Freigeschaltete sehen weiter den Hinweis mit Weg zur Kontaktseite.
- **Das Pflicht-Willkommen darf den Weg nicht blockieren:** überspringbar oder danach zurück zum ursprünglichen Ziel (`next` bleibt erhalten), das Geburtsdatum-Feld nennt sein Format. Das Pflicht-Willkommen (fünf Schritte) ist ein Server- und Ablaufthema (Backlog 302, 366); der Plan legt nur das Ziel fest, nicht die Umsetzung.
- **Erstnutzer-Kriterium (Vorschlag, zu bestätigen):** „Turnier anlegen in höchstens **3 Aktionen** bis zum Start des Assistenten“ für einen freigeschalteten, schon eingerichteten Veranstalter (Menü „Turniere“ → „Turnier anlegen“ → erster Schritt sichtbar), und in höchstens **12 Aktionen** für einen frischen Veranstalter von der Startseite (Anmelden, Willkommen mit seinen Schritten, zurück zum Ziel, Assistent). Eine Aktion ist ein Tippen oder eine abgeschlossene Eingabe; Seiten-Ladezeiten und Scrollen zählen nicht, Suchen auf der Seite (zum Beispiel nach einem Link ganz unten) zählt als Fehlschlag des Kriteriums.
- **Dateien:** `src/app/turniere/page.tsx`, `src/app/app/page.tsx` (Link „Turnier veranstalten“), `src/app/willkommen/*` (nur falls der Weg dort geändert wird, Dateiliste vorab), Tests der Turnierliste und des Willkommens.
- **Aufwand:** 1 bis 2 Task-Tage für den Knopf und die Texte; das Willkommen zusätzlich 1 bis 2 Task-Tage nach der Entscheidung zu Backlog 302.

| Punkt | Inhalt |
|---|---|
| Befund Liste `/turniere` | „Turnier veranstalten“ ist der Hauptblickfang auch für Spieler; der Hinweis dazu nennt keinen Link im Satz. Das eigene (private) Turnier ist nach der Anmeldung schwer wiederzufinden: die Liste zeigt nur öffentliche und selbst veranstaltete Turniere (struktur.md, Fund 2). |
| Befund Detail `/turniere/[id]` | Sehr lange Seite (etwa 2000 bis 2800 px); die eigene Handlung steht weit unten, kein Fortschritt für das eigene Team. Zwei Einladungslinks (Turnierlink groß oben, der richtige Team-Link unten). „Dem Turnier-Kader beitreten“ liegt unter Linkbox und Ablauftext; Begriffe Team, Kader, Turnier-Kader, Turnier-Lobby gehen durcheinander (Begriffsverzeichnis). Der Block „Deine Karte“ samt Freigabe steht unter allen Teamkarten, obwohl ohne ihn das Turnier ausfällt (nur mit Zahlungen). Einzelne Texte können inzwischen durch #431 behoben sein; vor dem Start gegen den Code prüfen. |
| Befund Teilnehmer-Sicht | Spieler mit Team sehen die Hauptaktion nicht oben („Für <Team> mitspielen“); Spieler ohne Team bekommen den Hinweis `NoTeamHint`. Gäste sehen nur Zahlen und Initialen (Sichtbarkeitsmatrix, unverändert). |
| Reihenfolge | 1. Texte, Begriffe und Reihenfolge der Bausteine im heutigen Look (eine Hauptaktion je Rolle oben, Einladung als ein Schritt mit einem Link, Veranstalter-Hinweis ans Ende der Liste). 2. Liste im neuen Look („Meine Turniere“ zuerst). 3. Detail im neuen Look, rollenweise (Captain, Spieler, Gast); Bracket-Ansicht zuletzt. 4. Druckansicht nur Tokens. |
| Erstnutzer-Kriterium | Captain: „Ich möchte mein Team zum Turnier anmelden und meine Spieler einladen.“ Spieler: „Ich möchte beim Turnier meines Teams mitspielen.“ Alle: „Ich möchte mein Turnier wiederfinden.“ Bestanden: Ziel erreicht, ohne die Seite abzusuchen; genau ein Einladungslink wird genannt. |
| Dateien | `src/app/turniere/page.tsx`, `src/app/turniere/[id]/page.tsx`, `RegisterForm.tsx`, `NoTeamHint.tsx`, `TournamentCard.tsx`, `TournamentVenuePick.tsx`, `TieBreakForm.tsx`, `BracketView.tsx`, `BoardInfo.tsx`, `BoardClock.tsx`, `LiveBadge.tsx`, `CopyLink.tsx`, `druck/page.tsx`, `druck/DruckKnopf.tsx`. Nicht geändert: `src/server/tournaments.ts`, `src/server/payments/*`. Tests: die E2E zu Turnier-Ablauf und Turnier-Anmeldung (vor dem Start per `git grep` ermitteln; Test-IDs bleiben). |
| Aufwand | 2 bis 3 Task-Tage Schritt 1, 4 bis 5 Schritte 2 bis 4. Teile mit Karte und Freigabe sind Geldpfad: `security-reviewer` und zwei grüne CI-Läufe. |

## 2. Gruppe E: Profil und Einstellungen

| Punkt | Inhalt |
|---|---|
| Befund | `/app/einstellungen` hat über 30 Felder und drei Speichern-Knöpfe auf einer Seite (Profil, Spielerprofil, Farbe, Sichtbarkeit, 12 Häkchen, Konto löschen). Häkchen gibt es auch für gesperrte Bereiche (Backlog 297: im Turnier-Betrieb alle abschaltbaren Mitteilungsarten der Spielsuche). Der Kartenabschnitt („Karte ändern“, Datenexport) steht weit unten; der Export heißt „Alle meine Daten herunterladen (JSON)“, ein Format, das Erstnutzer nicht kennen. „Konto löschen“ ist das Tippen eines Wortes am Seitenende, ohne die Folgen für Team und Turnier vorher zu nennen (Captain). Position ist im Willkommen Pflicht (Backlog 302, Produktfrage). Das Profil `/spieler/[id]` zeigt die Spielerkarte; Namen, Elo und Position nur angemeldete Nutzer. |
| Reihenfolge | 1. **Erst nach dem Merge von w4** (er ändert `einstellungen/page.tsx` und `card-*`, `KARTE_ZAHLUNGEN_AUS`), danach der Satz mit Link zu „Spiel suchen“ im Karten-Hinweis (Auftrag (c)). 2. Aufteilen in Unterseiten ohne neuen Look: Profil, Benachrichtigungen, Zahlung, Meine Daten, Konto löschen (je Seite eine Speichern-Handlung). 3. Unterseiten im neuen Look; Profilseite mit Spielerkarte. 4. „Konto löschen“ als eigener Schritt mit den Folgen (Teams, Turnier, Übergabe der Captain-Rolle). |
| Erstnutzer-Kriterium | „Ich möchte meine Karte ändern.“ „Ich möchte keine Mitteilungen mehr zu <Thema>.“ „Ich möchte mein Konto löschen und weiß, was mit meinem Team passiert.“ Bestanden: Ziel in höchstens vier Handlungen, keine Seite mit mehr als einer Speichern-Handlung, Folgen vor dem Löschen sichtbar. |
| Dateien | `src/app/app/einstellungen/page.tsx`, `ProfileForm.tsx`, `PrefsForm.tsx`, `PushToggle.tsx`, `CardChange.tsx` (neue Unterseiten entstehen unter `src/app/app/einstellungen/`), `src/app/spieler/[id]/page.tsx`, `src/app/spieler/page.tsx`. Nicht geändert: `src/server/payments/card-*`, `src/server/settings.ts`. |
| Aufwand | 3 bis 4 Task-Tage (Teil des Pakets „Team und Profil“ der Look-Planung). Kartenabschnitt: Geldpfad, `security-reviewer`. |

## 3. Gruppe F: Halle (`/halle`, Kalender, Anfragen, Onboarding)

| Punkt | Inhalt |
|---|---|
| Befund `/halle` | Spielanfragen und Turnier-Zusagen; im Turnier-Betrieb sind Spielanfragen und das Onboarding ausgeblendet. Reste der Ihr-Anrede in `halle/page.tsx:40` (Backlog 354). Der Hallenbereich ist nur über den Fußlink „Für Hallenbetreiber“ erreichbar (352), im Konto-Menü fehlt für Konten ohne Halle ein Weg (305, 311). |
| Befund Einstieg (Erstnutzer-Test Halle anmelden, Backlog 383 bis 387) | **Die Startseite hat keinen sichtbaren Hallen-Einstieg**, nur die Fußzeile „Für Hallenbetreiber“; Menü „Halle anmelden“, Fußzeile und Seitentitel „Halle anfragen“ nennen drei Wörter für denselben Weg, der Titel steht auf `/halle/anfragen` doppelt. Im Onboarding steht die Provision erst im letzten Schritt (Bedingungen), „siehe oben“ verweist ins Leere; die Fortschrittsanzeige am Handy nennt nur den aktuellen Schritt; das Beispiel im Fehlertext der 90-Minuten-Miete zeigt 40,00 statt 55,00. In den Plan aufgenommen: ein sichtbarer Einstieg „Halle anmelden“ auf der Startseite (Gruppe A, Paket T4), ein Wort für den Weg (T6), Provision im Preis-Schritt nennen, Beispiel je Feld (T6). Der Hinweis „ENTWURF, rechtlich noch nicht geprüft“ im Bestätigungstext ist eine Rechtsfrage für den Nutzer. |
| Befund Kalender `/halle/kalender` | Öffnungszeiten je Wochentag und Sperrzeiten der eigenen Halle (#484). Vorbelegung 16:00 bis 22:00 prüfen (353); eine Taste, die Montag auf Dienstag bis Freitag übernimmt, fehlt (300). |
| Befund Anfragen/Onboarding `/halle/anfragen` | Sechs Schritte mit Pflichtschritt Öffnungszeiten (Halle, Plätze, Zeiten, Preise, Zusammenfassung, Abschluss); zwei Schritte tragen je vier Eingaben (die Ein-Gedanke-Regel erlaubt höchstens drei). Im Turnier-Betrieb gesperrt. |
| Befund Zugang | Heute ein gemeinsamer Zugang je Halle; Vertrag 011 Version 4 sieht persönliche Zugänge je Mitarbeiter vor (Backlog 340, **Migration, nie parallel**). Die Seite für die Zugänge entsteht erst danach. |
| Reihenfolge | 1. Texte und Wege ohne Look (Du-Anrede 354, Erreichbarkeit 352, 305, 311, Vorbelegung 353, Komfort-Taste 300). 2. Kalender im neuen Look (kleinste Seite, Referenz für die Hallenseiten). 3. `/halle` im neuen Look. 4. Onboarding: Schritte auf höchstens drei Eingaben verteilen, dann Look. 5. Zugänge je Mitarbeiter (Server in 340 zuerst). |
| Erstnutzer-Kriterium | „Ich betreibe eine Halle und möchte Spiele über Soccaz anbieten.“ (Startseite oder Fußzeile bis zur abgeschickten Anfrage). „Ich möchte meine Öffnungszeiten ändern und eine Sperrzeit eintragen.“ „Ich möchte eine Anfrage zusagen oder ablehnen.“ Bestanden: Ziel erreicht, ohne eine Adresse zu kennen; kein Wort der Ihr-Anrede. |
| Dateien | `src/app/halle/page.tsx`, `HalleUebersicht.tsx`, `Antwort.tsx`, `HallDeclineForm.tsx`, `layout.tsx`, `kalender/page.tsx`, `kalender/KalenderForm.tsx`, `kalender/RemoveClosure.tsx`, `anfragen/page.tsx`, `anfragen/HalleOnboarding.tsx`, `anfragen/layout.tsx`; `src/lib/halle-kalender.ts`, `src/lib/venue-onboarding.ts` (nur Anzeige und Schrittzuschnitt). Nicht geändert: `src/server/venue-*` und `src/server/veto.ts` (Rechtecode). Tests: `tests/e2e/halle-kalender.spec.ts`, `halle-onboarding.spec.ts`, `tests/unit/halle-*`. |
| Aufwand | 4 bis 5 Task-Tage; Zugänge je Mitarbeiter (Migration 340, Server und Seite) kommen zusätzlich und haben einen eigenen Plan (`docs/design/plan-011-zugang-persoenlich.md`). |

## 4. Reihenfolge der drei Gruppen und Abhängigkeiten
1. Die Text- und Wegeschritte (jeweils Schritt 1) laufen vor dem Look und können einzeln gehen; sie ändern disjunkte Dateien (Turnier, Einstellungen, Halle), parallel nur nach Dateiliste vorab. Einstellungen erst nach dem Merge von w4.
2. Look-Pakete 0 und 1 vor jeder Umstellung im neuen Look.
3. Dann D (Turnier), danach F (Halle, mit dem Kalender als erster Seite), dann E (Profil, nach den Karten-Änderungen von w4). Die Halle kann vor D laufen, wenn ein Writer frei ist: die Dateien sind disjunkt.
4. Die Zugänge je Mitarbeiter (F, Schritt 5) warten auf die Migration 340, die nie parallel zu anderen Migrationen läuft.

## 5. Offen und nicht enthalten
- Keine Termine, keine Zuordnung zu Personen.
- Nicht geprüft: aktueller Ist-Stand jeder Seite im Browser; die vollständigen E2E-Spec-Listen; ob einzelne Befunde aus struktur.md durch spätere PRs (#431 und andere) inzwischen behoben sind.
- Produktfragen: entschieden, siehe `docs/ux/produktfragen-umbau.md`.
