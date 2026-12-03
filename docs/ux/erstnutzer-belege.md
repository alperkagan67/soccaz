# Erstnutzer-Belegtabellen: gemessene Klickpfade (Übersicht)

Status: **Übersicht aus den Meldungen des Task Managers, nur Doku.** Stand 2026-12-02, fortgeschrieben am 2026-12-04 (Abschnitt 3a). Die Belegtabellen der Erstnutzer-Tests liegen nicht als Dateien vor; die Zahlen stammen aus den Berichten der frischen Prüfer, die der Task Manager übermittelt hat (kein Dateiexport). Die Bilder liegen **außerhalb des Repos** im Ordner `Soccaz/abnahme/<Lauf>/` (öffentliches Repo: keine Bilder, keine lokalen Pfade; hier nur Ordnernamen).

Zählweise (`docs/ux/erstnutzer-protokoll.md`): **echte Klicks**; Tippen wird getrennt geführt (E-Mail, Stadt, Datum in drei Feldern); Abhaken per Leertaste zählt 0. Ziel „bestanden“ = Ziel erreicht in höchstens X Aktionen, ohne Hilfe und ohne Sackgasse.

## 1. Gemessene Läufe
| Lauf | Ziel und Weg | Klicks (gemessen) | Datum | Ordner der Bilder (`Soccaz/abnahme/…`) | Quelle der Zahl |
|---|---|---|---|---|---|
| Paket 4 | Anmelden, Willkommen, Einladung im neuen Look: Neuling 11, Einladung 12 | 11 und 12 | 2026-12-02 (Bilder 13:48 bis 13:50) | `look-neuling-erstnutzer` (21 Dateien) | Task Manager (Ordnerzuordnung vom Task Manager bestätigt) |
| 4b | Ziel 1: Neuling, Start bis `/app` | 11 | 2026-12-02 (14:29 bis 14:33) | `look-neuling-4b-erstnutzer` (32 Dateien) | Task Manager (Belegtabelle: Jetzt starten 1, Dev-Login 2, Stadt-Feld 3, Stadt-Option 4, Weiter 5, Position 6, Weiter 7, Weiter (Alter) 8, Weiter (Zusammenfassung) 9, Haken 10, Los geht's 11) |
| 4b | Ziel 2: Einladung bis Team beitreten | 12 | 2026-12-02 (14:29 bis 14:33) | `look-neuling-4b-erstnutzer` | Task Manager (Anmelden und beitreten 1, Dev-Login 1, Willkommen 9, Team beitreten 1) |
| 5a-1 | Einladung bis Teamseite (Team-, Spiel- und Spielerseiten in der Hülle) | ca. 13 | 2026-12-02 (15:51 bis 15:53) | `look-seiten-5a1-erstnutzer` (21 Dateien) | Task Manager (Willkommen 2+2+1+1+2) |
| Profil A | Profil für Gäste, Bestandskonto (`erstnutzer-bestand`): Profil öffnen (Direktaufruf), Häkchen „18 oder älter“ (1), „Ja, auch für Gäste sichtbar“ (2); **vom `/app` über den Profil-Tab 3** | 2 (Direktaufruf) und 3 (vom `/app`) | 2026-12-02 (17:05 bis 17:06) | `profil-gaeste-erstnutzer` (10 Dateien, r01 bis r10) | Task Manager |
| AC-18 Halle | Halle: Mitarbeiter einladen (persönliche Zugänge) bis zur Einladung | 2 | 2026-12-02 (13:58 bis 13:59) | `halle-mitarbeiter-erstnutzer` (8 Dateien) | Task Manager |
| 4c Willkommen | **Weg 1** (Neuling): Willkommen mit Einstiegsweiche, Schritt „Dein Start“, ohne Zusammenfassung | **10** | 2026-12-02 (18:49 bis 18:54) | `willkommen-4c-erstnutzer` (33 Dateien) | Task Manager (die Zuordnung der Zahlen auf die vier Wege nach seiner Meldung: Weg 1 10, Einladung 10, unter 18 10, „Ich wurde eingeladen“ 12) |
| 4c Willkommen | **Einladung** (Einladungslink, Auto-Beitritt) | **10** | 2026-12-02 (18:49 bis 18:54) | `willkommen-4c-erstnutzer` | Task Manager |
| 4c Willkommen | **Unter 18** (Sichtbarkeitsfrage entfällt) | **10** | 2026-12-02 (18:49 bis 18:54) | `willkommen-4c-erstnutzer` | Task Manager |
| 4c Willkommen | Weiche **„Ich wurde eingeladen“** (Einladungslink im Willkommen einfügen) | **12** | 2026-12-02 (18:49 bis 18:54) | `willkommen-4c-erstnutzer` | Task Manager |
| 4c Willkommen, Wiederholung | Nacharbeit nach den Funden (Fassung v2) | Zahlen nicht übermittelt | 2026-12-02 (19:12 bis 19:16) | `willkommen-4c-erstnutzer-v2` (24 Dateien) | Bilder liegen vor |

Die Datumsspalte nennt das Datum und die Uhrzeit der Bilddateien (Änderungszeit auf der Platte), nicht den Beginn des Berichts.

## 1a. Hüllen (Look-Pakete 5a): Bewertung des Design-Prüfers
Die Hüllen sind keine Klickwege; der Design-Prüfer bewertet sie in Prozent „als Hülle“ (Zahlen vom Task Manager übermittelt; Maßstab und Zuordnung der Prozentwerte zu den Paketen in der Reihenfolge 5a-1, 5a-2, 5a-3a, 5a-3b: **84, 82, 81, 83**).
| Paket | Inhalt | PR | Design-Prüfer (Hülle) | Ordner der Bilder (`Soccaz/abnahme/…`) | Bilder (Zeit) |
|---|---|---|---|---|---|
| 5a-1 | Team-, Spiel- und Spielerseiten in der dunklen Hülle | #564 (5b1a3221, gemergt) | 84 % | `look-seiten-5a1-v1` bis `-v3`, `look-seiten-5a1-erstnutzer` (Weg ca. 13 Klicks, oben) | 15:51 bis 15:53 (Erstnutzer) |
| 5a-2 | Turniere, Rangliste, Ligen, Suche, Mitspieler, Matchmaking, Profitag | #570 (d2a5520e, gemergt) | 82 % | `look-seiten-5a2-v1`, `-v2` (je 33 Dateien) | 16:38 bis 16:52 |
| 5a-3a | Hülle für `spiel/[token]` und die `/app`-Unterseiten (Benachrichtigungen, Einstellungen, Privatspiel, Suche, Teams, Turniere), Branch `feat/look-seiten-5a3a` | noch nicht auf `origin/main`; PR-Nummer nicht übermittelt | 81 % | `look-seiten-5a3a-v1` (41 Dateien), `-v2` (8 Dateien) | 19:21 bis 19:27 |
| 5a-3b | Hülle für Hilfe und Rechtstexte (Lesetext-Haut, Inhalt unverändert), Branch `feat/look-seiten-5a3b` | noch nicht auf `origin/main`; PR-Nummer nicht übermittelt | 83 % | `look-seiten-5a3b-v1` bis `-v3` (je 34 Dateien) | 19:31 bis 19:40 |

## 2. Zielwerte des Willkommen-Konzepts und Messung 4c
Aus `docs/ux/willkommen-entlasten.md`, Abschnitt 5 (Rechnung) und die Messung des Erstnutzer-Tests 4c (Abschnitt 1, Zeilen „4c Willkommen“):
| Fall | Zielwert laut Task Manager | Rechnung im Konzept (E1 bis E3) | **Gemessen (4c)** | Anmerkung |
|---|---|---|---|---|
| Einladung | **12 ohne Auto-Beitritt, 11 mit Auto-Beitritt** (Zielwert des Task Managers: 11) | 12 (ohne Auto-Beitritt) | **10** | Die 11 stammen aus dem 4c-Konzept von w1 (Einladungsweg **mit** Auto-Beitritt, PR 4 #573): 12 heute −1 (kein Klick „Team beitreten“) −1 (Zusammenfassung entfällt) +1 (Profil-Schritt) = 11; die Weiche entfällt bei Einladung. Das Willkommen-Konzept rechnet den Auto-Beitritt nicht ein und kommt auf 12 |
| Captain (Neuling ohne Einladung) | 12 | 12 | **10** (Weg 1; weniger als der Zielwert) | stimmt überein |
| Unter 18 | 10 und 11 | 11 und 11 | **10** | nach Konzept entfällt die Sichtbarkeitsfrage; 10 gilt nur mit E4 (Zustimmung als Knopf, nach K15) |

Wie die Zielwerte entstehen und was sie voraussetzen, steht im Konzept. Der Erstnutzer-Test 4c hat sie gemessen: Weg 1 (Neuling) **10** gegen den Zielwert 12, Einladung **10** gegen 11, unter 18 **10**; die Weiche „Ich wurde eingeladen“ braucht **12**. Die gemessenen Werte liegen damit an oder unter den Zielwerten und unter dem Budget von Ziel A2 (12). Die Zuordnung der vier Zahlen auf die Wege habe ich so übernommen, wie sie gemeldet wurde; die Klickfolgen je Weg (Belegtabelle 4c) liegen mir nicht vor.

## 3. Weitere Läufe mit Bildern (Zahlen nicht übermittelt)
Die Ordner `look-app-erstnutzer` und `look-app-erstnutzer2` (Meine Spiele, 11:25 bis 11:49), `look-start-erstnutzer` (Startseite im Look, 05:40 bis 05:42), die Reihen der Halle (`erstnutzer-halle`, `erstnutzer-halle2`, `erstnutzer-halle3`, `erstnutzer-halle-final`) liegen vor; ihre Klickzahlen wurden mir nicht übermittelt und stehen hier nicht. Wer sie braucht, bittet den Task Manager um die Belegtabelle.

## 3a. Läufe ab 2026-12-03 (aus Audit und Meldungen, nur Belegtes)
Zuordnung zu den Zielen in `docs/ux/erstnutzer-ziele.md` (Orchestrator bestätigt): B1, B4, B5, B6 gehören zum Umbau „Spiel suchen“; B7 zu den Zielen D2 und D3. Die Zahl „höchstens X“ steht in den Plänen (`umbau-suche-assistent.md`, `umbau-suche-zusammenfuehrung.md`, `erstnutzer-b7-turnier-anmeldung.md`).
| Lauf | Ziel / Satz des Prüfers | Ergebnis | Datum | Stand / Quelle |
|---|---|---|---|---|
| B1 | „Ich suche einen Gegner für mein Team am Samstagabend.“ (Captain mit Team, Start `/app`, Handy; Ziel B1, Soll höchstens 10 Aktionen) | bestanden, 6 Klicks für Spiel suchen (S1) | Anfang Dezember 2026 (genaues Datum im Protokoll des Task Managers) | Audit #608; Meldung w4 |
| B4 Lauf 1 | Spiel suchen, Einstiege (a, b, c) | a und b bestanden, c (Mittelknopf) mit Fix in #640 und E2E | 2026-12-03 | Audit #640 |
| B4 Lauf 2 | wie B4 | Soll erfüllt (Ziel B1); Funde als Backlog 437 bis 441 | 2026-12-03 | Stand `d0bf8590`; Meldung Task Manager, `umbau-suche-zusammenfuehrung.md` Abschnitt 6a |
| B5 | „Mein altes Lesezeichen funktioniert“ (`/matchmaking` und `/matchmaking#offen` führen ohne Fehlerseite weiter) | bestanden | 2026-12-02/03 | Schritt 2 mit Schalter AN; Meldung w4 |
| B6 | „Ich will meine offene Suche zurückziehen“ (vom Start `/app` höchstens 3 Aktionen bis „Suche abbrechen“) | bestanden; Auflage: nach „Lobby schließen“ zurück auf `/app` mit Hinweis (umgesetzt in #631) | 2026-12-02/03 | Meldung w4 |
| B7 a, b, d | Turnier-Anmeldung als Captain / Mitglied (D2, D3) | a, b, d bestanden | 2026-12-03 | Audit #641; Plan `erstnutzer-b7-turnier-anmeldung.md` |
| B7 c | Captain mit kleinem Team (Karte „Team zu klein“) | folgt mit #643 | offen | Audit #641 |

## 4. Grenzen
- Die Zahlen der Zeilen „4c Willkommen“ und die Prozentwerte der Hüllen stammen aus den Meldungen des Task Managers; die Klickfolgen und die Beurteilung je Hülle habe ich nicht gesehen.
- Die Inhalte von 5a-3a und 5a-3b stehen nach den Commit-Texten und den geänderten Dateien der lokalen Branches; die Branches sind nicht auf `origin/main`.
- Keine Zahl ist von mir gemessen oder nachgezählt; ich habe nur die Bilder `q03` und `q08` (5a-1) angesehen.
- Die Zuordnung „Paket 4“ zu `look-neuling-erstnutzer` und „4b“ zu `look-neuling-4b-erstnutzer` hat der Task Manager bestätigt.
- „11 und 12“ bei Paket 4 und 4b: zwei Ziele (Neuling 11, Einladung 12) im selben Bericht.
- Die Tabelle ist eine Übersicht, kein Ersatz der Belegtabellen (Schritt, was er sah, was er tat, Klicks, Sackgasse, Bild).
