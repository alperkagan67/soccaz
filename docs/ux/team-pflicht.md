# Team-Pflicht: Ist-Stand und Soll (eine Quelle)

Status: **Übersicht, nur Doku.** Stand 2026-12-02, `origin/main` c2962a70 (GitHub-Actions-Ausfall: seit 17:08 keine Läufe, die offenen Branches sind nicht gemergt). Zweck: Hilfe-Texte (`docs/recht/entwuerfe-4c.md` Abschnitt 7c), Mappe (A3, A4) und die Unterlagen für die Kanzlei sollen **eine** Quelle für das Verhalten haben. Entscheid (t2q): **Ohne Team kein Spiel**; ein Captain meldet sein Team erst an, wenn es vollständig ist; wer einspringt, wird Mitglied des Teams; Privatspiele laufen nur zwischen Teams.

Grenzen: Beschrieben ist das Verhalten laut Quelltext und Kommentaren der Branches (gelesen, nicht ausgeführt, nicht im Browser gesehen). T2 und T3 sind noch nicht gepusht und haben keine PR-Nummer; PR 4 ist #577 (nicht mehr #573); die Kontolöschung (405) ist ebenfalls noch nicht gepusht. Die Kriterien P1 bis P4 (Privatspiel) stammen aus dem Konzept von w4 und stehen in Abschnitt 5.

## 1. Status je Teil
| Teil | Inhalt | Branch | Stand |
|---|---|---|---|
| Team-Pflicht 1 | Turnier-Anmeldung nur mit vollständigem Team (ab 4 Mitgliedern) | `feat/team-pflicht-1` | **gemergt** (#569, 737f7344) |
| PR 4 (#577) | Einladung mit Absicht: Absichts-Cookie, Auto-Beitritt per Server-Aktion, Cookie-Pfad „/“ | `feat/einladung-absicht` | offen (CI) |
| Cookie-Abmelden | Abmelden löscht das Absichts-Cookie (Backlog 406) | `fix/einladung-cookie-abmelden` | offen |
| T2 | Einspringer wird dauerhaft Mitglied (Grenzen 3 je 24 Stunden, 5 gleichzeitig aktiv, höchstens 20 je Team) | `feat/team-pflicht-2` | offen, noch nicht gepusht (keine PR-Nummer) |
| T3 | Privatspiel nur zwischen Teams, Platzhalter-Team für den Gegner, Gegner-Captain nimmt per Link an | `feat/privatspiel-teams-a` | offen, noch nicht gepusht (keine PR-Nummer) |
| Konto löschen | Teamsperre bei der Kontolöschung (Backlog 405, 413, 414) | `fix/konto-loeschen-team-sperre` | offen, noch nicht gepusht |
| 4c Willkommen | Einstiegsweiche, Schritt „Dein Start“, Sichtbarkeit; Konzept `docs/ux/willkommen-entlasten.md` | `feat/willkommen-4c` | offen (w1) |
| Profil A (#572) | Profil für Gäste, Migration 0065 | `feat/profil-gaeste` | offen (CI) |
| Bestandsnutzer ohne Team | Hinweis auf der Startseite, keine Sperre | – | im Auftrag („Hinweis auf der Startseite, keine Sperre“); **nicht geprüft** |
| Apple-Login | Spielen nur mit Google oder Apple; Apple hinter `APPLE_LOGIN_ENABLED` | – | Stand nicht geprüft |

## 2. Ablauf alt und neu
| Stelle | Alt (`origin/main` vor #569) | Neu | Teil |
|---|---|---|---|
| **Turnier-Anmeldung** | Ein Captain konnte jedes seiner Teams anmelden, auch mit einem Mitglied | Erst ab **4 Mitgliedern** (`MIN_PLAYERS_PER_TEAM`, `src/server/team-pflicht.ts`, Prüfung in `registerTeam`, nur für neue Anmeldungen); statt eines blanken Fehlers zeigt die Stelle eine Karte mit zwei Wegen; Sperrreihenfolge Turnier `FOR UPDATE`, Team `FOR SHARE` | #569 (gemergt) |
| **Einladungslink** | Link öffnen, dann Knopf „Team beitreten“ (zweiter Klick); ohne Konto: Anmeldung, Willkommen, zurück zum Link | Knopf **„Anmelden und beitreten“**: der Klick setzt selbst die Absicht, **diesem** Team beizutreten (Cookie `socaz_einladung`, signiert, `httpOnly`, 30 Minuten, einmal verbraucht, Pfad „/“); nach Anmeldung und Willkommen tritt eine Server-Aktion (POST) bei, **ohne zweiten Klick**; ein Link im Willkommen einfügen setzt dieselbe Absicht; ein fremder Aufruf des Links (GET) hat kein Cookie und behält den Knopf (kein Beitritt im GET, kein Beitritt ohne eigene Absicht); Teamgröße höchstens 20 auch unter Last | PR 4 (#577) |
| **Abmelden** | Das Absichts-Cookie gab es nicht | Abmelden löscht das Cookie; die Abmeldung läuft auch bei einem Fehler (`try/finally`) | Cookie-Abmelden |
| **Einspringer in der öffentlichen Lobby** | Wer in keinem der beiden Teams war, kam auf die **Warteliste**; ein Captain wies zu (`assignSubstitute`) | **Automatischer Beitritt**, dauerhaft normales Mitglied des Teams mit freiem Platz (zuerst das kleinere, bei Gleichstand das Heimteam), der Captain kann entfernen. Bedingungen: Spiel nicht fixiert oder abgerechnet und kein Captain hat bestätigt (sonst Warteliste); Team mit mindestens 2 und höchstens 20 Mitgliedern; je Konto höchstens **3 automatische Beitritte in 24 Stunden** (verlassene oder entfernte zählen mit) und höchstens **5 gleichzeitig aktive** Einspringer-Mitgliedschaften (verlassene oder entfernte zählen nicht); ein Beitritt je Person und Spiel. Sonst bleibt es bei der Warteliste. Teamzeile mit `FOR UPDATE NOWAIT`, nach drei kurzen Wiederholungen die Meldung „bitte gleich noch einmal“. Mitteilungen: „Dein Team ist vollständig“ (an die Captains, genau beim Überschreiten der Mindestzahl), „Neuer Einspringer im Team“, „Aus dem Spiel entfernt“ | T2 |
| **Privatspiel anlegen** | Zwei Wegwerf-Teams „Team Rot“ und „Team Blau“ (`kind: "private"`), Einzelspieler traten per Link bei, der Veranstalter teilte ein | Der **Captain legt für sein echtes, vollständiges Team** an (Mindestzahl nach Spielformat, `mindestJeTeam`, #565); bei mehreren Teams mit Captain-Rolle wählt er; ohne Captain-Team erscheint die Meldung mit den zwei Wegen. Für den Gegner entsteht ein **Platzhalter-Team** (ohne Mitglieder, ohne Statistik, nie in Listen, Suche, Ranglisten, Sitemap oder Export; nur als „Gegner offen“ zu sehen). **Der Einladungslink geht an den Captain des Gegners**, nicht an Einzelspieler | T3 |
| **Privatspiel annehmen** | Jeder mit dem Link trat dem Spiel bei | Nur ein **Captain eines anderen echten, vollständigen Teams** nimmt an (`acceptPrivateInvite`): prüft Link (eine Meldung für ungültig, abgelaufen, benutzt, aufgelöst), Rolle, anderes Team, Vollständigkeit; setzt `awayTeamId` auf das echte Team, löscht das Platzhalter-Team und verbraucht alle Links; das eigene Spiel nie mit einem zweiten eigenen Team; Geld, Miete und Hallen-Anfrage bleiben unberührt | T3 |
| **Altspiele** | – | Spiele, die vor der Team-Pflicht angelegt wurden (Heim-Team ist ein Wegwerf-Team), bleiben wie bisher (Einzelspieler per Link, Einteilen, ein Veranstalter bestätigt für beide Seiten) | T3 |
| **Kontolöschung** | löschte `team_members` ohne Teamsperre; ein gleichzeitig zusammengeführtes Team behielt das gelöschte Konto als Mitglied | sperrt die Team-Zeilen vor der Nutzerzeile (`NOWAIT` unter der Turniersperre); bei Sperrkonflikt freundliche Meldung, Konto unverändert; weitere Pfade Spiel → Team in Backlog 413 | Konto löschen |
| **Willkommen** | fünf Schritte (Du, Position, Alter, Zusammenfassung, Los geht's) | Einstiegsweiche „Ich wurde eingeladen“, „Ich werde selbst Captain“, „Erst mal umschauen“; Schritt „Dein Start“ (Position, Sichtbarkeit ab 18, Rolle ohne Einladungslink); Zusammenfassung entfällt; Satz „Spiele nur mit Team“ | 4c |

## 3. Zahlen, die für Hilfe, Mappe und Kanzlei gelten
| Größe | Wert | Quelle |
|---|---|---|
| Mitglieder für die Turnier-Anmeldung | mindestens 4 | #569 |
| Teamgröße | höchstens 20 | `MAX_TEAM_MEMBERS` (`src/server/teams.ts`), T2 |
| Automatische Beitritte je Konto | 3 je 24 Stunden | T2 |
| Gleichzeitig aktive Einspringer-Mitgliedschaften je Konto | 5 | T2 |
| Mindestmitglieder im Team für den Beitritt eines Einspringers | 2 | T2 |
| Gültigkeit des Absichts-Cookies | 30 Minuten, einmal verbraucht | PR 4 |
| Mindestzahl bereiter Spieler je Team bei Privatspielen | kleinere Zahl aus 4 und den Plätzen je Team | #565 |

## 4. Folgen für die Texte
- **Hilfe** (`docs/recht/entwuerfe-4c.md` 7c): Fragen „Wie funktioniert ein Privatspiel?“ und „Ich springe für ein Team ein“ erst mit T2 und T3; der Satz „Ein Captain weist sie dem Team zu“ (`hilfe/page.tsx:76`) gilt nur für die Warteliste bei fixierten Spielen.
- **AGB und Datenschutz** (Entwürfe 7a, 7b): „GILT ERST NACH CODE-PR“; die Zahlen aus Abschnitt 3 müssen mit dem gemergten Stand übereinstimmen, besonders „höchstens 20“ und „je Spiel nur einmal aufgenommen“.
- **Kanzlei** (K17, K18, K20): automatischer Beitritt und dauerhafte Mitgliedschaft; Sichtbarkeit der Person für das Team; Einwilligung.
- **Mappe** (A1, A3, A4): „KOMMT MIT CODE-PR“ bei Einspringer und Privatspiel nur zwischen Teams bleibt, bis T2 und T3 gemergt sind; Turnier-Anmeldung ab 4 ist Ist (#569).
- **Begriffe** (`docs/design/begriffe.md` Abschnitt 9): „Einspringer“ für den automatisch beitretenden Ersatz; „Nachrücker“ und „Ersatzspieler“ nur für die alte Warteliste.

## 5. Erstnutzer-Kriterien und Weg-Zahlen
Gemessene Läufe (Übersicht `docs/ux/erstnutzer-belege.md`):
| Weg | Klicks (gemessen) | Zielwert nach 4c | Quelle |
|---|---|---|---|
| Neuling, Start bis `/app` | 11 | 12 (Captain) mit Sichtbarkeit und Rolle | Reihe 4b, `docs/ux/willkommen-entlasten.md` |
| Einladung bis Team beitreten | 12 | 12 ohne, **11 mit Auto-Beitritt** (kein Klick „Team beitreten“) | Reihe 4b, w1 4c-Konzept |
| Einladung bis Teamseite | ca. 13 | – | Reihe 5a-1 |
| Unter 18 | – | 10 und 11 | Konzept (gerechnet, nicht gemessen) |

**Kriterien Privatspiel P1 bis P4** (Quelle: Konzept von w4, vom Task Manager übermittelt; noch nicht gemessen):
| Nr | Weg | Kriterium |
|---|---|---|
| P1 | Captain legt ein Privatspiel an | höchstens **10 Aktionen**; bei unvollständigem Team steht der Stand „n von N“ statt eines Fehlers |
| P2 | Gegner-Captain nimmt an | höchstens **4 Aktionen** nach der Anmeldung (Link → Team wählen → annehmen) |
| P3 | Mitspieler | höchstens **3 Klicks** (Beitritt über die Lobby wie im Teamspiel) |
| P4 | Nutzer ohne Team | weiche Sperre mit **zwei Wegen** (Team gründen / Einladungslink), nie ein blanker Fehler |

## 6. Offen
- PR-Nummern von T2, T3 und 405 (noch nicht gepusht) und der Merge-Stand nach dem Actions-Ausfall.
- Hinweis für Bestandsnutzer ohne Team und Apple-Login: nicht im Code geprüft.
- Messung der Kriterien P1 bis P4 im Erstnutzer-Test nach dem Merge von T3.
