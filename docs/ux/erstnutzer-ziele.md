# Erstnutzer-Ziele je Seitengruppe

Status: **Entwurf, ohne Termine.** Liste der Ziele in Nutzersprache für die nächsten Umbau-Seiten, damit die Erstnutzer-Tests sofort startbar sind (Regel: `docs/loop/LOOP-SPEC.md`, „Erstnutzer-Test (Pflicht je Ablauf)“). Bezug: `docs/ux/umbau-start-lobby-suche.md`, `docs/ux/umbau-turnier-profil-halle.md`, `docs/ux/turnier-anlegen-weg.md`.

## So wird gelesen
- **Ziel:** genau der Satz, den ein frischer Tester bekommt. Er bekommt nur das Ziel, die Startadresse und ein Testkonto (Dev-Login mit der genannten E-Mail), nie X, Code oder Diff.
- **X (Vorschlag):** höchste Zahl an Aktionen, die als bestanden gilt. Eine Aktion ist ein Tippen oder eine abgeschlossene Eingabe; Laden und Scrollen zählen nicht. Die Werte sind ein **Vorschlag** und werden vom Task Manager festgelegt; sie sind nicht gemessen.
- **Bestanden:** Ziel erreicht in höchstens X Aktionen, ohne Hilfe und ohne Sackgasse (Sackgasse = kein erkennbarer nächster Schritt oder ein Fehler ohne Ausweg).
- **Fenster:** Handy 390 × 667 und 390 × 844; bei Seiten, die auch am Desktop wichtig sind (Halle, Admin), zusätzlich 1280 × 800. Ein Chromium zur Zeit, höchstens zwei Dev-Server, Server danach beenden.
- **Betrieb:** „V“ = voller Betrieb (`TURNIER_ONLY=0`), „T“ = Turnier-Betrieb (`TURNIER_ONLY=1`; Spielsuche, Lobby und Halle-Anfragen gesperrt). „Z an/aus“ = Zahlungen, „K an/aus“ = Kartenschalter.
- **Seed:** vorhandene Skripte in `scripts/` mit `assertSeedAllowed` (nur lokale Test-DB). Skripte, die noch nicht auf `main` sind, sind markiert; fehlende Seeds stehen unter „Neuer Seed nötig“.
- **Stand:** nur was ich aus den Meldungen des Task Managers kenne; sonst „offen“.

## Gruppe A: Startseite und Meine Spiele
| Nr | Ziel (Nutzersprache) | Rolle / Testkonto | Start | Betrieb | Seed | X | Stand |
|---|---|---|---|---|---|---|---|
| A1 | Ich möchte mich bei Soccaz anmelden. | Gast | `/` oder `/anmelden` | V und T | keiner | 4 | bestanden (Startseite im Look, Wiederholung bestanden; vorher Test zu #486) |
| A2 | Ich bin neu und möchte mit meinem Team mitspielen. | frischer Spieler | `/` | V | keiner | 12 | bestanden (Startseite im Look, Wiederholung) |
| A3 | Ich möchte mein Turnier wiederfinden. | Captain mit privatem Turnier | `/app` | V und T | `seed-tournament.mts` | 3 | offen |
| A4 | Ich möchte sehen, was ich als Nächstes tun kann. | Spieler mit einem Spiel | `/app` | V | `seed-frontend.mts` oder `seed-lobby.mts` | 2 | offen |
| A5 | Ich habe einen Einladungslink und möchte meinem Team beitreten. | frischer Spieler ohne Team | `/app` nach der Anmeldung | V | Seed mit Team und Einladungslink (neuer Seed nötig) | 4 | eingeschränkt bis T4: es gibt auf `/app` noch keinen Weg „Ich habe einen Einladungslink“ (Backlog 376, Konzept in `umbau-start-lobby-suche.md` Gruppe A) |

## Gruppe B: Spiel suchen
| Nr | Ziel | Rolle / Testkonto | Start | Betrieb | Seed | X | Stand |
|---|---|---|---|---|---|---|---|
| B1 | Ich suche einen Gegner für mein Team am Samstagabend. | Captain mit Team | `/app` | V, Z aus | `seed-frontend.mts` (Team prüfen) | 8 | offen; erst nach der Wortentscheidung („Spiel suchen“, entschieden) |
| B2 | Ich möchte ein offenes Spiel annehmen. | Captain eines zweiten Teams | `/suche` | V, Z aus | Seed mit offenem Gesuch (neuer Seed nötig, wenn keiner vorhanden) | 5 | offen |

## Gruppe C: Lobby
| Nr | Ziel | Rolle / Testkonto | Start | Betrieb | Seed | X | Stand |
|---|---|---|---|---|---|---|---|
| C1 | Ich möchte in meiner Lobby bezahlen und bereit sein. | Captain, danach Mitspieler | `/lobby/<id>` | V, Z an; einmal K aus (Pause), einmal K an | `seed-lobby-pause.mts` (mit `fix/lobby-pause-hinweis`), K an: `seed-stripe-test.mjs` | 4 | Pause (Captain): bestanden; K an und Mitspieler: offen |
| C2 | Ich möchte einen Termin für mein Spiel vorschlagen. | Captain | `/lobby/<id>` | V | `seed-zeitwahl.mts` (Zweig von w3, nicht auf `main`) | 5 | laut PR-Text bestanden (frische Agenten) |
| C3 | Ich möchte mein Spiel absagen und weiß, was dann passiert. (Absage **vor** der Abbuchung) | Captain, Z an, K an | `/lobby/<id>` | V | `seed-lobby-absage.mts` (mit `feat/seeds-erstnutzer`): Karten „bereit“, nichts abgebucht; Server mit `PAYMENTS_FAKE=1` | 4 | offen; Erwartung: der Captain kann absagen, nichts wird abgebucht |
| C3b | Ich habe schon bezahlt und möchte das Spiel absagen. (Absage **nach** der Abbuchung) | Captain, Z an, K an | `/lobby/<id>` | V | `seed-admin-erstattung.mts` als Vorlage (bezahlte Anteile) | 4 | offen; Erwartung: der Captain versteht, dass er nicht selbst absagen kann, nur Admin 1, und wen er fragen muss |
| C4 | Ich möchte dem Spiel meines Teams per Link beitreten. | Spieler mit Link | Einladungslink | V | Seed mit Spiel und Link | 3 | offen |

## Gruppe D: Turnier-Seiten
| Nr | Ziel | Rolle / Testkonto | Start | Betrieb | Seed | X | Stand |
|---|---|---|---|---|---|---|---|
| D1 | Ich möchte ein Turnier anlegen. | eingerichteter Veranstalter (`isOrganizer`) | `/` | V und T | Veranstalter-Seed (`seed-tournament.mts` prüfen) | 3 bis zum Assistenten | Turnier-Assistent bestanden (Erstnutzer und Wiederholung); der Weg „Turnier anlegen“ (Menü, Willkommen) folgt, siehe `turnier-anlegen-weg.md` |
| D1b | Dasselbe als frischer Veranstalter. | freigeschaltet, nie angemeldet | `/` | V und T | wie oben, ohne Willkommen | 12 | offen |
| D1c | Ich möchte wissen, wie ich Veranstalter werde. | angemeldeter Spieler ohne Freischaltung | `/turniere` | V und T | keiner | 4 | offen |
| D2 | Ich möchte mein Team zum Turnier anmelden und meine Spieler einladen. | Captain | `/turniere` | V und T | `seed-tournament.mts` | 8 | offen |
| D3 | Ich möchte beim Turnier meines Teams mitspielen. | Spieler mit Team | `/app` | V und T | wie D2 | 4 | offen |
| D4 | Ich möchte das Ergebnis meines Turnierspiels melden. | Captain | `/app` | V und T | Seed mit laufendem Turnier | 5 | offen |

## Gruppe E: Profil und Einstellungen
| Nr | Ziel | Rolle / Testkonto | Start | Betrieb | Seed | X | Stand |
|---|---|---|---|---|---|---|---|
| E1 | Ich möchte meine Karte ändern. | Spieler mit Karte, Z an, K an | `/app/einstellungen` | V | `seed-stripe-test.mjs` | 4 | Karte nur bei Zahlungen AN (Backlog 257): bestanden; „Karte ändern“ insgesamt offen, erst nach den Änderungen von w4 |
| E2 | Ich möchte keine Mitteilungen mehr zu <Thema>. | beliebiger Spieler | `/app/einstellungen` | V und T | keiner | 4 | offen |
| E3 | Ich möchte mein Konto löschen und weiß, was mit meinem Team passiert. | Captain | `/app/einstellungen` | V | Captain mit Team | 5 | offen |
| E4 | Ich möchte mein Profil ansehen und meine Position ändern. | Spieler | `/app` | V und T | keiner | 3 | offen |

## Gruppe F: Halle
| Nr | Ziel | Rolle / Testkonto | Start | Betrieb | Seed | X | Stand |
|---|---|---|---|---|---|---|---|
| F1 | Ich betreibe eine Halle und möchte Spiele über Soccaz anbieten. | Nutzer ohne Halle | `/` (Fußzeile) | V | keiner | 10 | Hallen-Kalender (Ziel A) nach #487 bestanden; Menü „Halle anmelden“ bestanden; Absenden und Bestätigung siehe F1b (offen); das Onboarding ist im Turnier-Betrieb gesperrt |
| F1b | Ich habe die Anfrage abgeschickt und verstehe, was jetzt passiert. (Fortsetzung von F1: „Anfrage senden“ und die Bestätigung) | Nutzer ohne Halle, Anfrage ausgefüllt | letzter Schritt von `/halle/anfragen` | V | wie F1, Zustand vor dem Absenden (bei Bedarf neuer Seed) | 3 | offen; im Erstnutzer-Test Halle anmelden noch nicht geprüft; Erwartung: die Bestätigung nennt, wer prüft, wann Bescheid kommt und wo man den Stand sieht |
| F2 | Ich möchte meine Öffnungszeiten ändern und eine Sperrzeit eintragen. | Hallenbetreiber | `/halle` | V und T (mit Zugang) | Seed mit Halle und Zugang (neuer Seed nötig) | 6 | Ziel B (Hallen-Kalender) bestanden; Komfort-Taste Hallenzeiten bestanden |
| F3 | Ich möchte eine Anfrage zusagen oder ablehnen. | Hallenbetreiber | `/halle` | V | Seed mit Anfrage (neuer Seed nötig) | 4 | offen |
| F4 | Ich möchte einen Mitarbeiter in meine Halle einladen. | Hallenbetreiber | `/halle` | V | nach Backlog 340 (Migration) | 5 | offen, Seite entsteht erst danach |

## Gruppe G: Admin (Auswahl für den Umbau)
| Nr | Ziel | Rolle / Testkonto | Start | Betrieb | Seed | X | Stand |
|---|---|---|---|---|---|---|---|
| G1 | Ich möchte ein Spiel mit Abbuchungen absagen und erstatten. | Admin 1 | `/admin/finanzen` | V, Z an | `seed-admin-erstattung.mts` (Fake-Anbieter) | 6 | bestanden (P-B) |
| G2 | Ich möchte eine gescheiterte Turnier-Erstattung neu versuchen oder abschließen. | Admin 1 | `/admin/finanzen` | V, Z an | `seed-admin-erstattung.mts` | 6 | bestanden (zwei Läufe) |

## Neuer Seed nötig
Für B2, C3, C4, D4, F2, F3 gibt es keinen fertigen Seed. Jeder neue Seed gehört in eine Datei unter `scripts/` mit `assertSeedAllowed`, räumt nur seine eigenen Konten (Präfix `…@test.local`) und gehört mit in den PR, der den Ablauf ändert. Für C1 liefert `fix/lobby-pause-hinweis` das Muster (Captain mit Platz im Team, zweiter Spieler im Gegner-Team).

## Grenzen
- Die X-Werte, Startadressen und Seeds sind Vorschläge aus dem Code und den Meldungen; ich habe keinen der Läufe selbst gemacht.
- Seeds, die ich nur vom Namen kenne (`seed-frontend.mts`, `seed-tournament.mts`, `seed-stripe-test.mjs`), habe ich nicht auf Eignung für das jeweilige Ziel geprüft.
- Nicht enthalten: Rechtstexte, Hilfe und Fehlerseiten (Gruppe 7 der Look-Planung), Overlay, Ligen, Profitag.
