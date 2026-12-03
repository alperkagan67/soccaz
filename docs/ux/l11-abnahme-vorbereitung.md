# L11 Abnahme: Vorbereitung (Abgleich, Prüfplan, Lücken)

Status: **Entwurf, nur Doku, ohne Termine.** Stand 2026-12-03, Quelltext `d0bf8590`. Verfasser: worker-2. Nichts davon ist neu gemessen; der Abgleich stützt sich auf die Ziele (`docs/ux/erstnutzer-ziele.md`), die Belege (`docs/ux/erstnutzer-belege.md`, Stand 2026-12-02, liegt nur auf dem Branch `docs/ux-erstnutzer-belege`, nicht auf `main`) und die Meldungen im `docs/loop/GO-LIVE-AUDIT.md` (Reviews nach der Meldung des Task Managers). Die Szenarien des Look-Gesamtlaufs stehen schon in `docs/design/look-erstnutzer-plan.md`; dieser Plan ergänzt sie je Rolle um Fenster, Reihenfolge und Slot-Bedarf und ersetzt sie nicht.

## 1. Abgleich Ziele A bis G
Legende: **bestanden** = Bericht eines frischen Prüfers liegt vor; **neu messen** = bestanden vor dem Look-Umbau oder vor einer späteren Änderung der Seite, die Zahl gilt nicht mehr sicher; **fehlt** = nie gelaufen; **?** = Zuordnung zu den B-Läufen des Task Managers nicht eindeutig, t3j bestätigt.
| Nr | Ziel (kurz) | Stand laut Belegen | Einordnung für L11 |
|---|---|---|---|
| A1 | Anmelden | bestanden (Startseite im Look, Wiederholung) | neu messen (Anmeldeseite, Look AN, Apple-Schalter) |
| A2 | Neu, mit Team mitspielen | bestanden; Willkommen 4c: 10 Klicks, Einladung 10 | bestanden, nur neu messen, wenn Willkommen sich ändert |
| A3 | Turnier wiederfinden | fehlt | fehlt (Seed `seed-tournament.mts`) |
| A4 | Nächster Schritt in „Meine Spiele“ | fehlt | fehlt (Meine Spiele im Look seit #606 und Paket B) |
| A5 | Einladungslink, Team beitreten | eingeschränkt (Backlog 376); Willkommen-Weiche „Ich wurde eingeladen“ 12 Klicks (4c) | neu messen: Weg auf `/app` seit T4 |
| B1 | Gegner suchen | bestanden (6 Klicks, S1); Erstnutzer B4 = Ziel B1: Lauf 2 (2026-12-03, `d0bf8590`) Soll erfüllt, Funde Backlog 437 bis 441 | gültig für `d0bf8590` (nach L7a); nur bei Änderung der Suche neu messen |
| B2 | Offenes Spiel annehmen | fehlt (B4 gehört zu B1, nicht zu B2, laut Task Manager) | fehlt, Seed `seed-suche-offen.mts` |
| C1 | Lobby: bezahlen und bereit | Pause (Captain) bestanden; Karte AN und Mitspieler fehlen | fehlt (Zahlungen AN, nicht am Start) |
| C2 | Termin vorschlagen | bestanden (frische Agenten) | neu messen (Lobby-Kleintexte, Look) |
| C3, C3b | Absage vor/nach Abbuchung | fehlt | fehlt (nur mit Zahlungen AN) |
| C4 | Spiel per Link beitreten | fehlt; AC-19 (Neuwahl, 4 Aktionen) bestanden | fehlt |
| D1 | Turnier anlegen | bestanden (Assistent, Wiederholung) | neu messen: Weg „Turnier anlegen“ über Menü/Willkommen |
| D1b, D1c | frischer Veranstalter; wie werde ich Veranstalter | fehlt | fehlt |
| D2 | Team zum Turnier anmelden | Erstnutzer B7 = D2 und D3: B7 a, b bestanden; c (kleines Team) folgt mit #643 | c nach #643 messen |
| D3 | Als Spieler mitspielen | B7 d bestanden (Mitglied) | bestanden und gültig |
| D4 | Ergebnis melden | fehlt (A7 hat nur Bilder 09a, 09b) | fehlt (Seed `seed-turnier-ergebnis.mts` vorhanden) |
| E1 | Karte ändern | nur bei Zahlungen AN bestanden | fehlt (Zahlungen AN) |
| E2 | Mitteilungen abstellen | fehlt | fehlt; Einstellungen seit #632/#639 in Unterseiten |
| E3 | Konto löschen mit Folgen | „Konto-Satz“ bestanden (vor T7) | neu messen (#632 Folgenliste) |
| E4 | Profil, Position ändern | Profil A (Gäste-Sichtbarkeit) 2 bis 3 Klicks bestanden | Teil fehlt (Position ändern) |
| F1 | Halle anbieten | Kalender bestanden, Menü bestanden | neu messen nach L6 (Halle im Look) |
| F1b | Anfrage abgeschickt, Bestätigung | fehlt | fehlt |
| F2 | Öffnungszeiten, Sperrzeit | bestanden (Ziel B, Komfort-Taste) | neu messen nach L6 |
| F3 | Anfrage zusagen/ablehnen | fehlt (Seed `seed-halle-anfrage.mts` vorhanden) | fehlt |
| F4 | Mitarbeiter einladen | bestanden (AC-18, 2 Klicks) | neu messen nach L6 |
| G1 | Spiel mit Abbuchungen absagen, erstatten | bestanden (P-B) | neu messen nach L9 (Admin im Look), Zahlungen AN |
| G2 | Gescheiterte Turnier-Erstattung | bestanden (zwei Läufe) | neu messen nach L9, Zahlungen AN |

Zählung: 29 Ziele; **bestanden und noch gültig** 3 (A2, B1, D3), **neu zu messen** 11 (A1, A5, C2, D1, D2 Teil c, E3, F1, F2, F4, G1, G2), **fehlt** 15 (A3, A4, B2, C1, C3, C3b, C4, D1b, D1c, D4, E1, E2, E4, F1b, F3). Die Einordnung ist mein Vorschlag; die Tabelle ist maßgeblich.

## 1a. Fehlende Ziele: je ein Erstnutzer-Kriterium dem Bau-Paket zugeordnet
Entscheid des Orchestrators: Die 15 nie gelaufenen Ziele (Abschnitt 1, Spalte „fehlt“) gehören **je als Erstnutzer-Kriterium zu den Bau-Paketen** (Pakete und Nummern nach `docs/ux/umbau-reihenfolge.md`: T = Text/Weg im heutigen Look, L = Look, S = Spiel suchen). Das Kriterium ist der Nutzersatz aus `docs/ux/erstnutzer-ziele.md` mit seiner Höchstzahl X (Vorschlag, nicht gemessen); es wird bei der Abnahme des Pakets gelaufen, nicht erst bei L11. Stand der Pakete laut Audit; wo ich ihn nicht belegen kann, steht „prüfen“.
| Ziel | Kriterium (Nutzersatz, X, Fenster, Betrieb) | Bau-Paket | Stand des Pakets | Seed | Prüfplan-Reihe |
|---|---|---|---|---|---|
| A3 | „Ich möchte mein Turnier wiederfinden.“ (X 3, Start `/app`, Captain mit privatem Turnier, Handy, T und V) | T4, L2 | gemergt (#546), Look AN offen | `seed-tournament` | 2 |
| A4 | „Ich möchte sehen, was ich als Nächstes tun kann.“ (X 2, `/app`, Spieler mit einem Spiel, V) | T4, L2 | gemergt (#546) | `seed-frontend` oder `seed-lobby` | 4 |
| B2 | „Ich möchte ein offenes Spiel annehmen.“ (X 5, `/suche`, Captain eines zweiten Teams, V, Zahlungen aus) | S1 | gemergt (#608, #631, #640, #642); Funde 437 bis 441 | `seed-suche-offen` | 4 |
| C1 | „Ich möchte in meiner Lobby bezahlen und bereit sein.“ (X 4, Captain, danach Mitspieler, V, Zahlungen an, Karte aus und an) | T3, L3 | T3 größtenteils gemergt; Karte an und Mitspieler nie gelaufen | `seed-lobby-pause`, `seed-stripe-test` | 7 |
| C3 | „Ich möchte mein Spiel absagen und weiß, was dann passiert.“ (vor der Abbuchung; X 4, Captain, V, Zahlungen an) | T3 (Backlog 371, 372), L3 | Absagegrund offen (372); prüfen | `seed-lobby-absage` | 7 |
| C3b | „Ich habe schon bezahlt und möchte das Spiel absagen.“ (X 4, Captain, V, Zahlungen an) | T3, L3 | wie C3 | `seed-admin-erstattung` als Vorlage | 7 |
| C4 | „Ich möchte dem Spiel meines Teams per Link beitreten.“ (X 3, neuer Spieler mit Link, V) | L3 (Nebenseite `/spiel/[token]`) | Hülle gemergt (Paket C, #633) | `seed-spiel-link` | 4 |
| D1b | „Dasselbe als frischer Veranstalter.“ (Turnier anlegen, X 12, T und V) | T1 | Weg gemergt (#537); Willkommen-Kürzung nach Entscheid zu Backlog 302 offen (siehe 366, 444) | `seed-veranstalter` (Konto „frisch“) | 3 |
| D1c | „Ich möchte wissen, wie ich Veranstalter werde.“ (X 4, `/turniere`, angemeldeter Spieler ohne Freischaltung) | T1 | gemergt (#537, Hinweis am Seitenende) | `seed-veranstalter` (Konto „Spieler“) | 3 |
| D4 | „Ich möchte das Ergebnis meines Turnierspiels melden.“ (X 5, Captain, `/app`, T und V) | T5, L4 | T5 teilweise (#641, #643 offen); L4 Turnier-Seiten im Look: prüfen | `seed-turnier-ergebnis` (Zeiten stimmig setzen) | 2 |
| E1 | „Ich möchte meine Karte ändern.“ (X 4, Spieler mit Karte, V, Zahlungen an) | T7, L5 | Unterseiten gemergt (#632, #639) | `seed-stripe-test` | 7 |
| E2 | „Ich möchte keine Mitteilungen mehr zu <Thema>.“ (X 4, beliebiger Spieler, T und V) | T7, L5 | Unterseiten gemergt (#632, #639) | keiner | 1 |
| E4 | „Ich möchte mein Profil ansehen und meine Position ändern.“ (X 3, Spieler, T und V) | L5 | Einstellungen im Look gemergt (Politur, #638, #639) | keiner | 1 |
| F1b | „Ich habe die Anfrage abgeschickt und verstehe, was jetzt passiert.“ (X 3, letzter Schritt von `/halle/anfragen`, V) | T6, L6 | gemergt (Wortwahl #548); Bestätigungstext prüfen | `seed-halle-anmelden` (w4) | 5 |
| F3 | „Ich möchte eine Anfrage zusagen oder ablehnen.“ (X 4, Hallenbetreiber, V) | L6 | gemergt (Paket C, #633); Statushinweis nach der Antwort offen (Backlog 154, 156) | `seed-halle-anfrage` | 5 |
**Regel für die Pakete:** Wer ein Paket baut, trägt das Kriterium in den PR-Text unter „Beleg“ ein (Nutzersatz, X, Ergebnis des frischen Prüfers); fehlt der Lauf, steht „Erstnutzer-Lauf offen“ im PR und das Ziel bleibt in dieser Liste. **E3** und **F4** (Konto löschen mit Folgen, Mitarbeiter einladen) sind nicht in der Liste, weil sie als „neu zu messen“ bzw. bestanden geführt werden (Abschnitt 1).

## 2. Prüfplan Gesamtstrecke je Rolle
Gemeinsam: Look AN (Schalter `look_start_enabled`), Fenster **390 × 844** und **1280 × 800** (Handy und Desktop; Admin und Halle zusätzlich 390), Betrieb zuerst „nur Turniere“ (Start, `TURNIER_ONLY=1`, Zahlungen AUS), danach einmal „voll“ (`TURNIER_ONLY=0`) für Halle, Spiel suchen, Lobby, Privatspiel. Pro Lauf **ein Dev-Server und ein Chromium** (ein Slot beim Task Manager), danach beenden; Seeds zwischen den Läufen neu; ein frischer Prüfer pro Rolle (nur der Task Manager startet ihn), Belegtabelle nach `docs/ux/erstnutzer-protokoll.md`.
| Reihenfolge | Rolle | Ziele | Betrieb | Seeds | Läufe (Fenster) | Slot-Bedarf (Richtwert) |
|---|---|---|---|---|---|---|
| 1 | Gast, Spieler (neu) | A1, A2, A5, E2, E4, Gast-Sicht | nur Turniere | keiner | 2 (390, 1280) | 1 Slot, ca. 1 Stunde |
| 2 | Captain | A3, A4, D2 (a bis c), D3, D4, E3 | nur Turniere | `seed-turnier-anmeldung`, `seed-turnier-ergebnis` (Zeiten stimmig, siehe Lauf B) | 2 | 1 Slot, ca. 1,5 Stunden |
| 3 | Veranstalter | D1, D1b, D1c | nur Turniere | `seed-veranstalter` (eingerichtet, frisch, Spieler) | 2 | 1 Slot, ca. 1 Stunde |
| 4 | Captain (voll) | B2, C2, C4 (B1 gilt nach B4 Lauf 2) | voll, Zahlungen AUS | `seed-suche-offen`, `seed-lobby`, `seed-spiel-link` (C4) | 2 | 1 Slot, ca. 1,5 Stunden |
| 5 | Halle | F1, F1b, F2, F3, F4 | voll | `seed-halle-anfrage` | 3 (390, 1280, 1280 Anfrage) | 1 Slot, ca. 1,5 Stunden |
| 6 | Admin 1 und Admin 2 | G1, G2 (Admin 1), Übersicht, Nutzer, Moderation, Protokoll (Admin 2, geringere Rechte) | voll, Zahlungen AN (Fake-Anbieter) | `seed-admin-erstattung` | 3 (Admin 1: 390, 1280; Admin 2: 1280) | 1 Slot, ca. 1,5 Stunden |
| 7 | Zahlungen AN (Captain und Mitspieler) | C1, C3, C3b, E1 | voll, Zahlungen AN, `PAYMENTS_FAKE=1` | `seed-lobby-pause`, `seed-lobby-absage`, `seed-stripe-test` | 3 | 1 Slot, ca. 2 Stunden; nur nötig, wenn Zahlungen eingeschaltet werden sollen |
| 8 | Rollback | Schalter AUS in einer Sitzung (Szenario 10 des Gesamtplans) | beliebig | wie Lauf 1 | 1 | 1 Slot, ca. 0,5 Stunden |
Summe: ca. **18 Läufe in 8 Reihen**, rund 10 Stunden Browserzeit bei einem Slot; ohne Reihe 7 (Zahlungen) etwa 8,5 Stunden. Reihenfolge nach Risiko: erst die Wege, die am Start (nur Turniere, Zahlungen aus) gelten (1 bis 3), dann die geöffneten Bereiche (4, 5), zuletzt Admin und Zahlungen (6, 7), Rollback (8) nach jedem Block, nicht nur am Ende. Voraussetzung: #643 (Karte „Team zu klein“) und die Neuaufnahme A7/A7b sind durch; die Backlog-Funde 434 bis 441 sind entweder behoben oder als bekannt vermerkt.

## 3. Lückenliste (Vorrat-Vorschlag an t3j)
| Nr | Lücke | Vorschlag | Aufwand | Abhängigkeit |
|---|---|---|---|---|
| 1 | ~~Neue Seeds für C4, D1b, F1b~~ **nicht nötig** (geprüft 2026-12-03): C4 = `scripts/seed-spiel-link.mts` (Privatspiel mit Link `/spiel/<token>`, neuer Spieler öffnet ihn), D1b und D1c = `scripts/seed-veranstalter.mts` (`veranstalter-frisch`, `veranstalter-spieler`), F1b = neuer Seed `scripts/seed-halle-anmelden.mts` von w4 (Präfix `halleneu-`, Konto `halleneu-wirt` ohne Halle, keine Anfrage angelegt; liegt lokal auf `feat/b4-nachlauf`, Stand `11642998`, noch nicht auf `main`) | Tabelle „Ziel → Seed“ in `erstnutzer-ziele.md` nachziehen (dort steht noch „neuer Seed nötig“ für C4, D4, F2, F3, F1b); die Seeds C4, D1b, F1b liegen bei w4 | Doku, klein | keine |
| 2 | Reihe 7 (Zahlungen) ohne Plan für das Einschalten | Prüfplan an die Einschalte-Checkliste hängen; Zahlungen bleiben bis dahin AUS | Doku | Entscheid Nutzer (Geld) |
| 3 | `erstnutzer-belege.md` liegt nur auf einem Branch und endet am 2026-12-02 | Datei auf `main` bringen und mit den B1 bis B7-Läufen sowie A7/A7b fortschreiben | Doku | keine |
| 4 | Nummernsystem: B-Läufe des Task Managers sind den Zielen A bis G nicht zugeordnet; belegt: B4 = B1, B7 = D2 und D3 (Task Manager); B1, B5, B6 bei w4 erfragt | Tabelle „B-Lauf → Ziel“ in `erstnutzer-ziele.md`, nur Belegtes | Doku, klein | Antwort w4 |
| 5 | Ziele E2, E4 (Position ändern), D1c, A3, A4 nie gelaufen | als Sammel-Lauf Reihe 1 und 2 vorsehen | Läufe | Slot |
| 6 | Offene Produktfragen aus A7b/B4 (Backlog 436, 438, 439) beeinflussen Messwerte (Wortfeld, Wege) | vor Reihe 4 entscheiden | Entscheid | Orchestrator |
| 7 | Messung Kontrast AC-27 und Mess-Tests für Halle und Spiel suchen im Look | vor Reihe 4 und 5 die vorhandenen E2E-Mess-Tests lokal laufen lassen (nicht in der CI-Reihe ersetzen) | Läufe | Slot |

## 4. Grenzen
- Keine Zahl ist von mir gemessen. Die Einordnung „neu messen“ folgt der Regel: die Seite hat sich seit dem Bestehen durch ein Look-Paket oder einen T-Umbau geändert.
- Zeitangaben sind Richtwerte ohne Termin.
- B-Läufe (Zuordnung vom Orchestrator bestätigt, nur Belegtes): B1, B4, B5 und B6 sind Läufe zum Umbau „Spiel suchen“; Ziel B1 (Gegner suchen, Captain, Start `/app`, Handy, Soll höchstens 10 Aktionen) ist durch B1 und B4 Lauf 2 belegt, B5 (altes Lesezeichen `/matchmaking`) und B6 (offene Suche zurückziehen, höchstens 3 Aktionen) sind Kriterien des Umbaus, kein eigenes Ziel in A bis G. B7 = Ziele D2 und D3.
