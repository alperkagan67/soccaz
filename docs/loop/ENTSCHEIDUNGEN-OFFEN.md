# Offene Entscheidungen für den Nutzer

Stand: 2026-12-03, `origin/main` `0c1d3191`. Zweck: jede offene Frage in einem Satz, mit zwei bis drei Optionen, einer Empfehlung und dem, was sie blockiert. Nur Belegtes, mit Fundstelle. Die Empfehlungen sind Vorschläge für die Produktentscheidung (verfasst von w2) und **keine Rechts-, Steuer- oder Sicherheitsbewertung**; Rechtstexte ändert kein Agent (NEEDS-USER), Rechtsfragen beantwortet die Kanzlei. Wer entscheidet: der Nutzer (Rechts-, Geld-, Look-Fragen), sonst der Orchestrator oder der Task Manager; die Spalte „Entscheidet“ nennt das, soweit belegt.

## Übersicht
| Nr | Frage | Entscheidet | Stand (2026-12-03) | Blockiert |
|---|---|---|---|---|
| 1 | K20: Einwilligung bei Aktivierung der Gäste-Sichtbarkeit | Kanzlei, dann Nutzer | offen (Kanzlei) |Datenschutz-Satz zur Gäste-Sicht (Text B) |
| 2 | K21: `sessionStorage` (Look-Bit, Assistenten-Entwürfe) | Kanzlei, dann Nutzer | offen (Kanzlei) |Einschalten des Looks |
| 3 | Abmeldefrist 24 gegen 48 Stunden | Nutzer (mit Kanzlei) | **entschieden** (Nutzer): 48 h Privatspiele → 453 |AGB § 4 und Hilfe zur Erstattung (bei Zahlungen AN) |
| 4 | Hausordnung: Sperre ohne Abwicklung | Nutzer (mit Kanzlei) | **entschieden** (Nutzer): tatsächliches Verhalten → 454 |Hausordnung „Folgen“ |
| 5 | Haken „Halle“ ohne Spielort (436) | Orchestrator | **entschieden** (b) → 436 |nichts Hartes (Lobby-Anzeige) |
| 6 | „Teamspiel“ gegen „Spiel suchen“ und Wortfeld (438, 439) | Orchestrator | **entschieden** (c) → 451 |Navigationsstruktur, Hilfe- und Englisch-Wortlaut |
| 7 | Abgebuchten Betrag auf der Turnierseite nennen (Backlog 43 a) | Nutzer (Geld) | **entschieden**: mit Zahlungsstart → 43 |Zahlungen AN bei Turnieren |
| 8 | Vergangene Spiele ohne Ergebnis (432) | Orchestrator (t2q), Nutzer bei Geld | **entschieden** (b), dann (c) → 432 |Server-Job „nicht gespielt“ |
| 9 | `MANDATE_TEXT` (Backlog 43 b) | Nutzer (Rechts-/Zahlungstext) | **entschieden**: mit Zahlungsstart → 43 |Zahlungen AN |
| 10 | PR #556: Rechtstext-Entwürfe 4c | Nutzer (NEEDS-USER) | offen (Nutzer) |Änderung von AGB, Hausordnung, Datenschutz, Hilfe-Text |
| 11 | Remote-Branch-Reste | Nutzer bzw. Task Manager | **entschieden** (c), dann (a); Löschen nur auf Nutzer-Anweisung |nichts (Hygiene) |
| 12 | Gäste-Sicht: Stadt-Rang und Profi-Kennzeichen (Backlog 446) | Nutzer (Datenschutz-Wortlaut), mit Kanzlei (K11) | **entschieden**: bleibt sichtbar, Text genauer → 452 |Datenschutz-Satz zur Gäste-Sicht (Text B), `GAST_SICHT_TEXT` |

## Die Fragen im Einzelnen

### 1. K20: Braucht die Gäste-Sichtbarkeit des Profils eine eigene Einwilligung bei der Aktivierung?
- **Entscheid:** Kanzlei (offen, Antwort abwarten).
- **Stand:** Frage an die Kanzlei, „offen“ (`docs/loop/KANZLEI-FRAGEN.md`, K20). Technisch gebaut: Gäste sehen ein Profil nur, wenn die Person es ausdrücklich erlaubt (Schema `profile_guest_visible`, Standard aus, nur zusammen mit „für Mitglieder sichtbar“, CHECK in der Migration; Häkchen „ab 18“ im Willkommen und in den Einstellungen).
- **Optionen:** (a) Kanzlei-Antwort abwarten, Funktion bleibt wie gebaut (Standard aus); (b) Gäste-Sichtbarkeit bis zur Antwort im Willkommen und in den Einstellungen ausblenden; (c) Einwilligungstext mit Umfang, Suchmaschinen und Widerruf vorab entwerfen (Entwurf, Wortlaut offen).
- **Empfehlung:** (a), die Frage im gebündelten Paket an die Kanzlei schicken; (c) nur als Entwurf in #556 mitführen.
- **Blockiert:** den Datenschutz-Satz zur Gäste-Sicht (Text B in #556, Backlog 421, im Datenschutz-PDF der Anlage A3 fehlt er, Prüfliste B-7).

### 2. K21: Darf das Darstellungs-Bit und der Assistenten-Entwurf im `sessionStorage` bleiben (TDDDG § 25)?
- **Entscheid:** Kanzlei (offen, Antwort abwarten); Look bleibt bis dahin AUS.
- **Stand:** Frage an die Kanzlei, „offen“ (K21); `docs/design/look-einschalten.md` führt sie als Vorbedingung: „bei ‚einwilligungspflichtig‘ vorher Umbau des Marker-Fixes“. Inhalt: ein Bit „Darstellung Look an“ im Tab (kein Personenbezug, nie an den Server) und Entwürfe der Assistenten-Felder (Passwort, Zahlungsdaten, Zustimmungen ausgenommen).
- **Optionen:** (a) Antwort der Kanzlei abwarten, Look bis dahin AUS; (b) vorsorglich einen Hinweis in der Datenschutzerklärung ergänzen (Rechtstext, Entwurf, NEEDS-USER); (c) das Bit ohne Browser-Speicher lösen (Umbau des Marker-Fixes; Aufwand und Wirkung auf das Aufblitzen nicht geschätzt).
- **Empfehlung:** (a) und (b) als Entwurf vorbereiten, damit nach der Antwort nichts liegen bleibt.
- **Blockiert:** das Einschalten des Looks (`look-einschalten.md`, `look-einschalten-vorschlag.md`).

### 3. Abmeldefrist: 24 oder 48 Stunden vor Anstoß?
- **Entschieden (Nutzer, über den Task Manager 2026-12-03):** AGB: 48 Stunden für Privatspiele (Option a, auf Privatspiele bezogen). Umsetzung: Backlog 453 (Rechtstext, NEEDS-USER).
- **Stand:** AGB-Entwurf und Hilfe (Zahlungen AN) nennen 24 Stunden; der Code sperrt den Austritt bei Privatspielen ab 48 Stunden (`src/lib/deadlines.ts`, `src/server/wallet.ts`), im Turnier gibt es keine Stundenfrist (Backlog 283; `docs/recht/abweichungen-hilfe-hausordnung.md` A1; Entwurf in PR #556, Abschnitt 1: 48 statt 24).
- **Optionen:** (a) Text auf 48 Stunden ändern; (b) Code auf 24 Stunden ändern (Fachlogik, Tests, Geld); (c) im Text keine Stundenzahl nennen, sondern auf die Anzeige in der Lobby verweisen.
- **Empfehlung:** (a), weil der Code das Verhalten bereits festlegt und der Entwurf vorliegt; die Kanzlei prüft den Wortlaut.
- **Blockiert:** AGB § 4 und die Hilfe-Frage „Rückerstattung“ (nur bei Zahlungen AN), also den Zahlungsstart.

### 4. Hausordnung: Eine Sperre wickelt nichts ab
- **Entschieden (Nutzer, 2026-12-03):** die Hausordnung nennt das tatsächliche Verhalten (Option a). Umsetzung: Backlog 454 (Rechtstext, NEEDS-USER).
- **Stand:** Die Hausordnung sagt, bei einer Sperre würden offene Zahlungen und Reservierungen abgewickelt; `setBanned` (`src/server/admin.ts`) setzt nur die Sperre. Dazu „zeitweise“: es gibt keine Dauer (Backlog 282; Abweichungsliste A2, A3; Entwurf #556 Abschnitt 2).
- **Optionen:** (a) Text anpassen: Sperre ohne Zusage einer Abwicklung, „zeitweise“ streichen; (b) die Abwicklung bauen (Zahlungen, Reservierungen; Geld, Migration möglich); (c) nur „zeitweise“ bauen (Dauer, automatisches Aufheben), die Abwicklung weglassen.
- **Empfehlung:** (a) für den Start (Zahlungen aus, keine Online-Reservierungen); (b) erst gemeinsam mit dem Zahlungsstart entscheiden.
- **Blockiert:** den Hausordnung-Text („Folgen“); der Hilfe-Teil von 282 ist erledigt (#626).

### 5. Haken „Halle“ in der Lobby ohne Spielort (Backlog 436)
- **Entschieden (Orchestrator, 2026-12-03):** Option (b), der Haken „Halle“ erst mit Spielort. Umsetzung: Backlog 436.
- **Stand:** `src/app/lobby/[id]/Steps.tsx` markiert „Halle“ als erledigt, sobald Schritt 3 aktiv ist (`src/app/lobby/[id]/page.tsx`), auch bei leerem Spielort (A7b-Bild 14d).
- **Optionen:** (a) Haken bedeutet „Hallenwahl erledigt“ (so gewollt), den Schritt entsprechend benennen; (b) Haken erst, wenn ein Spielort eingetragen ist; (c) Spielort vor „Bereit“ verlangen.
- **Empfehlung:** (b), weil die Anzeige sonst etwas Erledigtes zeigt, das leer ist; kleine Änderung nur in der Anzeige.
- **Blockiert:** nichts Hartes (niedrig), nur Klarheit im Erstnutzer-Lauf C1 bis C4.

### 6. „Teamspiel“ und „Spiel suchen“: ein Ziel, zwei Namen; Wortfeld „Spiel suchen“ (438, 439)
- **Entschieden (Orchestrator, 2026-12-03):** Option (c), „Spiel ausschreiben“ fürs Anlegen, „Spiel suchen“ nur für die Liste. Umsetzung: Backlog 451.
- **Stand:** Beide Einträge der unteren Leiste führen zum selben Formular; „Spiel suchen“ klingt nach Liste, legt aber eine Ausschreibung an; daneben „Lobby öffnen“, „ausschreiben“, „Gegnersuche“, „Offene Spiele“ (Backlog 438, 439; Erstnutzer B4 Lauf 2, `docs/ux/umbau-suche-zusammenfuehrung.md` Abschnitt 6a; Begriffe: `docs/design/begriffe.md`, „Spielsuche“).
- **Optionen:** (a) ein Wort „Spiel suchen“ für beides, ein Eintrag in der Leiste; (b) zwei getrennte Ziele: „Teamspiel“ legt an, „Spiel suchen“ öffnet die Liste; (c) „Spiel ausschreiben“ für das Anlegen, „Spiel suchen“ nur für die Liste „Offene Spiele“.
- **Empfehlung:** (c), es trennt Anlegen und Suchen und löst auch den Satzbruch „Sei die Erste“ gegen „lade deine Jungs ein“.
- **Blockiert:** die Navigationsstruktur (Schritt 3 von Backlog 422), Hilfe-Wortlaut und den englischen Wortlaut (Begriffe).

### 7. Abgebuchten Betrag auf der Turnierseite nennen (Backlog 43, Teil a)
- **Entschieden (Orchestrator, 2026-12-03):** erst mit dem Zahlungsstart (Option c, dann b). Umsetzung: Backlog 43.
- **Stand:** Die Turnierseite zeigt bei „Preis pro Spieler“ den rechnerischen Anteil, nicht den auf 0,50 EUR angehobenen Betrag (Backlog 43; Prüfung w3 auf `main` `f5a1ca2d`); zahlungsnah, nicht gebaut.
- **Optionen:** (a) den abgebuchten (angehobenen) Betrag zeigen; (b) den Anteil lassen und den Mindestbetrag als Hinweis nennen (wie `cardMinHint` am Kartenformular); (c) bis zum Zahlungsstart nichts ändern (Turniere am Start kostenlos).
- **Empfehlung:** (c) jetzt, (b) mit dem Zahlungsstart; (a) nur, wenn die Anzeige rechtlich als Preisangabe gilt (Frage an die Kanzlei).
- **Blockiert:** die Zahlungen bei Turnieren (Zahlungen AN).

### 8. Vergangene Spiele ohne Ergebnis (Backlog 432)
- **Entschieden (Orchestrator, 2026-12-03):** Option (b) bis zum Zahlungsstart, dann (c) mit Frist und Erstattungsregel. Umsetzung: Backlog 432 (kein Bau bis dahin).
- **Stand:** Ein Spiel in Lobby oder „bestätigt“ mit lange vergangenem Termin und ohne Ergebnis bleibt offen (Admin-Aufgabe „Ohne Ergebnis“, Backlog 430); „kein Bau ohne Entscheid“ (Produktentscheid t2q); vorher zu klären: Erstattung, Anteile, Treuhand, Frist.
- **Optionen:** (a) Server-Job setzt nach einer Frist auf „abgesagt/nicht gespielt“ (Frist offen); (b) bei der Admin-Aufgabe bleiben (Stand heute); (c) zuerst Erinnerung an die Captains, danach der Job.
- **Empfehlung:** (b) bis zum Zahlungsstart, dann (c) mit einer festgelegten Frist und der Erstattungsregel.
- **Blockiert:** den Server-Job; im Start (Zahlungen aus) entsteht kein Geldschaden durch das Offenbleiben.

### 9. `MANDATE_TEXT` (Backlog 43, Teil b)
- **Entschieden (Orchestrator, 2026-12-03):** erst mit dem Zahlungsstart (Option c, dann a); Rechtstext, NEEDS-USER. Umsetzung: Backlog 43.
- **Stand:** `src/server/payments/card-setup.ts` nennt den Mindestbetrag nicht und schreibt „Soccaz“ statt „Socaz“ (Backlog 43, 296); Wortlaut braucht Freigabe (Rechts- und Zahlungstext).
- **Optionen:** (a) Mindestbetrag ergänzen und die Marke auf „Socaz“ setzen, Wortlaut von der Kanzlei prüfen lassen; (b) nur die Marke ändern; (c) bis zum Zahlungsstart lassen.
- **Empfehlung:** (a) vor dem Zahlungsstart; bis dahin (c).
- **Blockiert:** die Zahlungen (Mandat ist Teil der Kartenhinterlegung); NEEDS-USER (Rechtstext).

### 10. PR #556: Entwürfe der Rechtstext-Änderungen 4c
- **Entscheid:** Nutzer (NEEDS-USER), offen.
- **Stand:** offen, sauber, „NEEDS-USER, Entwurf, Wortlaut nicht freigegeben, rechtlich nicht geprüft“; Inhalt: AGB § 4 (48 statt 24), Hausordnung (Sperre), Profil für Gäste (Text A Ist-Stand, Text B Ziel nach dem Code-PR), Hilfe-Text (Datei `docs/recht/entwuerfe-4c.md`).
- **Optionen:** (a) nach den Antworten der Kanzlei (K11, K20, K21) in einem Schritt prüfen und mergen; (b) in Teilen: AGB und Hausordnung zuerst, Profil-Texte nach dem Code-PR „Profil für Gäste“; (c) nicht mergen, die Texte bleiben Entwurf.
- **Empfehlung:** (b), weil Text A (Ist-Stand) unabhängig von Text B (Ziel) ist.
- **Blockiert:** jede Änderung der Rechtstexte im Quelltext (AGB, Hausordnung, Datenschutz); die A3-Prüfliste führt die Gäste-Sicht im Datenschutz als bekannte Lücke (B-7).

### 11. Remote-Branch-Reste (nichts gelöscht)
- **Entschieden (Orchestrator, 2026-12-03):** Option (c), danach (a): Inhaltsvergleich gegen `main`, Liste der sicher enthaltenen Branches an den Orchestrator; **gelöscht wird nur auf Anweisung des Nutzers.** Liste: siehe unten „Stand Nr. 11“.
- **Stand:** 17 Branches auf `origin`; 9 mit offenem PR (behalten); 7 mit geschlossenem, ersetztem PR sind Lösch-Kandidaten: `docs/008-v5` (#66), `feat/card-ui-m1b` (#74), `test/shards-s5` (#311), `exp/expect-5s` (#347), `feat/012-m6b-code` (#198), `feat/turnier-assistent` (#477), `feat/look-seiten-5a3a` (#617); `fix/finanz-monate-berlin` (#461) bleibt (Rechnungsmonat offen, Audit G33-009). Dazu rund 366 lokale Branches, davon 142 ohne PR unter ihrem Namen (meist Reste von Squash-Merges), siehe `docs/loop/HANDOFF.md`.
- **Optionen:** (a) die 7 Kandidaten löschen, nachdem ihr Inhalt gegen `main` geprüft ist; (b) alle behalten; (c) nur Branches löschen, deren PR gemergt und deren Inhalt in `main` nachweisbar ist.
- **Empfehlung:** (c), danach (a) für die Kandidaten, die ein Inhaltsvergleich als enthalten ausweist.
- **Blockiert:** nichts (Aufräumen); Löschen macht der Task Manager oder der Nutzer, nie ein Worker (`CLAUDE.md`, Merge-Regel).
- **Stand Nr. 11 (Inhaltsvergleich gegen `origin/main`, 2026-12-03):** 403 Branches (lokal und `origin`) verglichen. **A) sicher enthalten: 45** (Vorfahr von `main` oder alle vom Branch geänderten Dateien byte-gleich in `main`); **B) wahrscheinlich enthalten: 192** (PR gemergt, Dateien seitdem verändert, kein Byte-Vergleich möglich); **C) PR offen: 10** (behalten); **D) weder gemergter noch offener PR und abweichend: 156** (nicht sicher enthalten, Inhalt prüfen, **nicht löschen**). Die Namensliste ging an den Orchestrator; gelöscht wird nur auf Anweisung des Nutzers.

### 12. Gäste-Sicht: Stadt-Rang und Profi-Kennzeichen (Backlog 446)
- **Entschieden (Orchestrator, 2026-12-03):** Stadt-Rang und Profi-Kennzeichen bleiben für Gäste sichtbar (Option b mit Ergänzung): `GAST_SICHT_TEXT` genauer fassen, der Datenschutz-Satz Text B in #556 gleichlautend. Umsetzung: Backlog 452.
- **Stand:** Auf `/spieler/[id]` sehen Gäste bei einem gast-sichtbaren Profil auch „Platz N in <Stadt>“ (`p.cityRank`, `src/app/spieler/[id]/page.tsx` um Zeile 136; `src/server/profiles.ts` um Zeile 281) und gegebenenfalls das Kennzeichen „Profi“ (`user.isVerifiedPro`, Zeile 118); `GAST_SICHT_TEXT` (`src/lib/profil-gast.ts`) nennt beides nicht. Am Code gelesen, im Browser nicht gesehen. Bezug: K11 (entschieden: Umfang ohne Rang und Kennzeichen genannt), Backlog 421, Entwurf Text B in #556.
- **Optionen:** (a) Stadt-Rang und Profi-Kennzeichen für Gäste ausblenden (Code, kleine Änderung, Umfang bleibt wie entschieden); (b) beides in `GAST_SICHT_TEXT` und im Datenschutz-Satz nennen (Wortlaut, NEEDS-USER, Kanzlei bestätigt K11 mit dem erweiterten Umfang); (c) nur den Rang zeigen, das Kennzeichen ausblenden.
- **Empfehlung:** (a), weil der entschiedene Umfang (K11) beides nicht nennt und der Datenschutz-Satz dann stimmt, ohne die Kanzlei-Prüfung zu erweitern; (b) nur, wenn der Nutzer Rang und Kennzeichen für Gäste ausdrücklich will.
- **Blockiert:** den Datenschutz-Satz zur Gäste-Sicht (Text B in #556) und die Hilfe-Antwort „Wer sieht mein Profil?“, weil beide `GAST_SICHT_TEXT` übernehmen.

## Grenzen
- Alle Aussagen stammen aus den genannten Dateien, PR-Texten und Meldungen; nichts wurde neu gemessen oder im Browser gesehen.
- Die Empfehlungen sind Produktvorschläge; bei Recht, Geld und Sicherheit gilt die Entscheidung des Nutzers beziehungsweise die Antwort der Kanzlei.
