# Umbau: Gesamtübersicht in einer Reihenfolge

Status: **Entwurf zur Einordnung, ohne Termine und ohne Tagespläne; Stand 2026-12-02 nach den Merges bis #546; Nachtrag Abschnitt 1a: Stand der Pakete bis `origin/main` c2962a70.** Führt alle Pakete aus den drei Teilen des Umbau-Plans und die Look-Pakete von w1 in **eine** Reihenfolge zusammen: mit Abhängigkeiten, Aufwand in Task-Tagen eines Writers, Erstnutzer-Kriterium und dem Merge-Stand. Die Einzelpläne bleiben maßgeblich für Befund und Dateien; hier steht nur, was wann wovon abhängt.

Quellen:
- Teil 1: `docs/ux/umbau-start-lobby-suche.md` (Gruppen A Start/Meine Spiele, B Spiel suchen, C Lobby).
- Teil 2: `docs/ux/umbau-turnier-profil-halle.md` (D Turnier, E Profil, F Halle) und `docs/ux/turnier-anlegen-weg.md`.
- Teil 3: `docs/ux/umbau-suche-assistent.md` (Spiel suchen als Assistent; Konzept gemergt, #505).
- Seitengruppen insgesamt: `docs/design/umbau-plan-seitengruppen.md`.
- Look (w1): `docs/design/musterseite-look.md`, `docs/design/umbau-look-plan.md`, `docs/design/look-fundament.md`, `docs/design/look-start.md`.
- Ziele und Kriterien: `docs/ux/erstnutzer-ziele.md`; Entscheide: `docs/ux/produktfragen-umbau.md` (alle vier entschieden).

Grenzen: Der Aufwand ist die Schätzung der Einzelpläne, nicht gemessen und **nicht addiert**, weil sich die Pläne überlappen (die Spannen der Look-Pakete enthalten Teile der Gruppen). Der Merge-Stand ist der von `origin/main` (5200cc27, 2026-12-02) nach den Meldungen des Task Managers; ich habe ihn nicht bei den Workern erfragt und die Seiten nicht im Browser angesehen.

## 1. Merge-Stand (Voraussetzungen)
| Baustein | Stand | Auswirkung |
|---|---|---|
| Musterseite „Turnier anlegen“ (w1) | **auf `main`** (#503, Look der Musterseite hinter dem Schalter `turnier_assistent_enabled`, Standard AUS) | Voraussetzung im Look-Plan erfüllt; die Erstnutzer-Tests Turnier-Assistent (Erst- und Wiederholungslauf) sind bestanden. |
| Look-Fundament, Paket 1 „Hülle“ (w1) | **auf `main`** (#526), Schalter `look_start_enabled`, Standard **AUS** bis Paket 4 | Voraussetzung für jede Seitengruppe im neuen Look erfüllt. |
| Look-Start (w1): Startseite (Paket 2) und Meine Spiele `/app` (Paket 3) im Look | **auf `main`**: Startseite #527 und Politur #532, Meine Spiele samt Feld „Einladungslink einfügen“ #546 (Backlog 376); alle hinter dem Schalter, Standard AUS. **Paket 4 liegt bei w1** (nach Angabe des Task Managers in Arbeit). | Entspricht Look-Paket 2 und 3 (L1, L2 im Teil; Einladungslink A5 erledigt). Der Schalter bleibt AUS bis Paket 4. |
| Assistent (`src/components/ui/Assistent.tsx`, w1) | **auf `main`** (zuletzt mit der Musterseite #503); laut Task Manager gemergt. Ob die bedingten Schritte, die Vorbelegung zwischen Schritten und „Ändern“ aus der Zusammenfassung fertig sind, habe ich nicht am Code geprüft. | Voraussetzung für den Such-Assistenten (Teil 3) und das Halle-Onboarding. |
| K5 Zeitwahl nach Hallenverfügbarkeit (w3) | **auf `main`** (#542, a239851c) | Schritt 3a des Such-Assistenten (blockierte Zeiten) hat seine Voraussetzung. |
| H5 (AC-9, AC-10, AC-14, AC-15, w3) und AC-16 | **auf `main`** (H5 #502, AC-16 Privatspiel an der Halle #529) | Die Lobby-Pause und die Absage hängen am selben Pfad; der Stand der Belege steht in Backlog 355. |
| Karten-Änderungen (w4: `KARTE_ZAHLUNGEN_AUS`, Karte nur bei Zahlungen AN) | **auf `main`** (#511, Backlog 257); Zahlungen bleiben AUS | V5 erfüllt; Gruppe E (Profil und Einstellungen) kann beginnen. |
| Backlog 340: persönliche Zugänge je Mitarbeiter (Migration) | Plan vorhanden (`docs/design/plan-011-zugang-persoenlich.md`), nicht gebaut; **Migrationen laufen nie parallel** | Gruppe F, Schritt „Zugänge“, wartet darauf. |
| Gemergt (Beleg für die Pakete unten) | `#486` Anmelden am Handy, `#487` Footer-Weg für Hallen, `#495` Turnier-Erstattung, `#496` Guthaben-Seite entfernt, `#490` Dialog; neu: Wortpakete 1 bis 3 (#530, #531, #541, #544), Geburtsdatum in drei Feldern (#533), Termin-Felder (#538), Konto-Menü „Halle anmelden“ (#534), Turnier-Knopf im Menü (#537), Komfort-Taste Montagszeiten (#540), Stripe-Pakete (#543; Zahlungen bleiben AUS) | Gruppe A (Anmelden), F (Weg zur Halle) und die Textpakete T2 und T3 sind in Teilen erledigt. |

### 1a. Stand der Pakete (Nachtrag 2026-12-02, `origin/main` c2962a70)
Ergänzt die Tabelle oben um die Pakete der letzten Stunden. **Gemergt** = auf `origin/main`; **offen** = lokaler Branch, noch nicht gemergt (GitHub-Actions-Ausfall seit 17:08, die offenen Branches sind teils noch nicht gepusht und haben keine PR-Nummer; Stand nach den Meldungen des Task Managers und `git log`, nicht bei den Workern erfragt).
| Paket | Inhalt | PR und Branch | Stand |
|---|---|---|---|
| Look Fundament (1) | Standard-Gerüst im dunklen Rasengrün hinter dem Schalter | #526 | gemergt (Schalter AUS) |
| Look Start (2) | Startseite im neuen Look, Politur | #527, #532 | gemergt (Schalter AUS) |
| Look Meine Spiele (3) | `/app` mit Feld „Einladungslink einfügen“ | #546 | gemergt (Schalter AUS) |
| Look Lade-Fallback | dunkler Fallback bei eingeschaltetem Schalter | #560 | gemergt |
| **Paket 4** | Anmelden, Willkommen und Einladung im neuen Look | #551 | gemergt (Schalter AUS) |
| **Paket 4b** | Position als Knopfgruppe, Stadt als Auswahlfeld mit Suche, Teamkontext auf Anmelden | #561 | gemergt |
| **Paket 4c** | Willkommen entlasten: Einstiegsweiche, Schritt „Dein Start“, Sichtbarkeit; ohne Zusammenfassung; Konzept `docs/ux/willkommen-entlasten.md` | `feat/willkommen-4c`, `feat/willkommen-4c-clean` (w1) | offen (Erstnutzer-Test gemessen: Weg 1 10, Einladung 10, unter 18 10, „Ich wurde eingeladen“ 12; `docs/ux/erstnutzer-belege.md`) |
| **5a-1** | Team-, Spiel- und Spielerseiten in der dunklen Hülle | #564 | gemergt (Schalter AUS; Design-Prüfer 84 %) |
| **5a-2** | Turniere, Rangliste, Ligen, Suche, Mitspieler, Matchmaking, Profitag | #570 | gemergt (82 %) |
| **5a-3a** | Hülle für `spiel/[token]` und die `/app`-Unterseiten (Benachrichtigungen, Einstellungen, Privatspiel, Suche, Teams, Turniere), Auflagen des Design-Prüfers | `feat/look-seiten-5a3a` | offen (81 %) |
| **5a-3b** | Hülle für Hilfe und Rechtstexte (Lesetext-Haut, Inhalt unverändert) | `feat/look-seiten-5a3b` | offen (83 %) |
| **5b-1** | Teamseite im Look (Kopf mit Rolle, eine Hauptaktion je Rolle, Teamfarbe als Randakzent, Beitritts-Banner; Kader ansehen als ruhige Aktion) | `feat/look-teamseite-5b1` (16 Commits; die gemergte Hülle 5a-1 trägt den Commit 5b1a3221, nicht dieses Paket) | offen |
| **Profil (A)** | Profil für Gäste, Migration 0065 (Backlog 411) | #572, `feat/profil-gaeste` | offen (CI) |
| **Profil (B)** | Willkommen-Schritt mit Sichtbarkeit (Backlog 412) | in `feat/willkommen-4c` (w1) | offen (nach Teil A) |
| **Team-Pflicht PR 1** | Turnier-Anmeldung nur mit vollständigem Team (ab 4 Mitgliedern) | #569 | gemergt |
| **Team-Pflicht PR 4** | Einladung mit Absicht: Absichts-Cookie (Pfad „/“), Auto-Beitritt per Server-Aktion | #577, `feat/einladung-absicht` | offen (CI) |
| Team-Pflicht Cookie | Abmelden löscht das Absichts-Cookie (Backlog 406) | `fix/einladung-cookie-abmelden` | offen |
| **Team-Pflicht T2** | Einspringer wird dauerhaft Mitglied (3 je 24 Stunden, 5 gleichzeitig aktiv, höchstens 20) | `feat/team-pflicht-2` | offen, nicht gepusht, keine PR-Nummer |
| **Team-Pflicht T3** | Privatspiel nur zwischen Teams, Platzhalter-Team, Gegner-Captain nimmt per Link an | `feat/privatspiel-teams-a` | offen, nicht gepusht, keine PR-Nummer |
| **Backlog 405** | Kontolöschung sperrt die Teams (Zyklus `mergeTeams`/`deleteAccount`) | `fix/konto-loeschen-team-sperre` | offen, nicht gepusht |
| **Backlog 413** | weitere Pfade Spiel → Team (Belegtests `mergeTeams`, `leaveTeam`, `removeMember` gegen `joinLobby`) | `test/team-lobby-413`, `fix/lobby-team-sperre` | offen (Belegtest rot, Fix im Branch) |
| Backlog 409 | BottomNav: genau eine Markierung je Pfad | `feat/bottomnav-markierung` | offen |
| Anwaltspaket 4a bis 4e | 4a Socaz #559; 4b Treuhandkonto #553; 4c Textentwürfe `docs/recht/entwuerfe-4c.md` (#556, NEEDS-USER); 4d Sicherungen (w3); 4e private Turnierspiele #554 | siehe Spalte | 4a, 4b, 4e gemergt; 4c Entwurf offen (#556); 4d: Stand nicht geprüft |

Quelle der Spalten „Stand“: `git log origin/main` (gemergt) und `git branch` (offen). Details zur Team-Pflicht: `docs/ux/team-pflicht.md`; gemessene Klickwege: `docs/ux/erstnutzer-belege.md`.

## 2. Eine Reihenfolge
Aufwand in Task-Tagen (ein Writer, grob). „Kriterium“ verweist auf `docs/ux/erstnutzer-ziele.md`. Pakete der **Stufe 1** laufen im heutigen Look und brauchen den neuen Look nicht; die **Stufen 2 bis 4** folgen den Look-Paketen von w1.

### Stufe 0: Voraussetzungen (nicht von diesem Plan geschätzt)
| Nr | Paket | Aufwand | Abhängigkeit | Kriterium |
|---|---|---|---|---|
| V1 | Musterseite abnehmen und mergen (w1): **erledigt (#503)** | w1 | – | Erstnutzer-Test Turnier-Assistent bestanden (Erst- und Wiederholungslauf; die Funde 365 bis 374 sind Backlog bzw. behoben) |
| V2 | Look-Fundament (Paket 0 Tokens, Paket 1 Gerüst/Hülle) mergen (w1): **erledigt (#526)**, Schalter AUS | 3 bis 4 plus 3 bis 4 (Look-Plan) | V1; Entscheid „Hell oder nur dunkel“ (offen, siehe `offene-entscheide.md`) | Test aus `look-fundament.md` (Schalter AUS = bisher, Kontrast, axe) |
| V3 | Assistenten-Baustein ausbauen (w1): laut Task Manager **gemergt**; Umfang nicht am Code geprüft | offen (nicht im Look-Plan geschätzt) | V1 | Bausteintests; danach B1 und F1 |
| V4 | K5 mergen (w3): **erledigt (#542)** | – | – | Zeitwahl-Test der Lobby (bestanden laut PR-Text) |
| V5 | Karten-Änderungen w4 mergen: **erledigt (#511)** | – | – | E1 |

### Stufe 1: Text-, Zustands- und Wegepakete im heutigen Look
Disjunkte Dateien, einzeln mergebar, parallel nach Dateiliste vorab; keine Abhängigkeit von V1 bis V3 (außer wo angegeben).
| Nr | Paket | Aufwand | Abhängigkeit | Erstnutzer-Kriterium |
|---|---|---|---|---|
| T1 | **Turnier anlegen: Weg**: Knopf im Menü Turniere **erledigt (#537)**; offen: Zustände und Willkommen nach Entscheid zu Backlog 302 | 1 bis 2; Willkommen weitere 1 bis 2 nach Entscheid zu Backlog 302 | – | D1 (höchstens 3 Aktionen), D1b (12), D1c (4) |
| T2 | Begriffe und Texte der Suche (**erledigt: „Spiel suchen“ als einziges Wort, #544**; Liste zuerst offen) | 1 | – | B1 vorbereitend, keine eigene Messung |
| T3 | Lobby, Schritt 1: Zustände und Texte (Lobby-Pause #520 gemergt; **Wortwahl Captain, Wartebereich, Hallenwahl, „Halle streichen“, Lobby-Kurzsatz erledigt #530, #531, #541**; Knöpfe in der Pause, Absagegrund Backlog 372 offen) | 2 | – | C1, C3, C3b |
| T4 | Startseite und Meine Spiele: Texte und Reihenfolge der Karten; **Feld „Einladungslink einfügen“ (Backlog 376, A5) erledigt mit Look-Paket 3 (#546)** | 1 bis 2 (ohne das Link-Feld) | – | A2, A3, A4; A5 mit w1 Paket 3 |
| T5 | Turnier-Seiten: Texte, Begriffe, Einladung als ein Schritt, Reihenfolge der Bausteine | 2 bis 3 | – | D2, D3 |
| T6 | Halle: Du-Anrede (erledigt #528), Weg „Halle anmelden“ im Konto-Menü (**#534**), Komfort-Taste 300 (**#540**); offen: Wege 352/305/311 Rest, Vorbelegung 353 | 1 bis 2 | – | F1, F2 |
| T7 | Einstellungen in Unterseiten teilen (Profil, Benachrichtigungen, Zahlung, Meine Daten, Konto löschen) | 2 | V5 | E1 bis E3 |

### Stufe 2: Look für Einstieg und den Hauptfluss
| Nr | Paket | Aufwand | Abhängigkeit | Erstnutzer-Kriterium |
|---|---|---|---|---|
| L1 | Einstieg und Start im neuen Look (`/`, `/anmelden`, `/willkommen`, `/einladung`; Look-Paket 2): **Startseite gemergt (#527, #532), Schalter AUS**; Rest offen | 4 bis 5 | V2, T1, T4 | A1, A2 |
| L2 | Meine Spiele im neuen Look (Teil von Look-Paket 3): **gemergt (#546), Schalter AUS** | 2 bis 3 | V2, T4 | A3, A4 |
| S1 | **Spiel suchen als Assistent** (Teil 3): Assistent hinter Schalter, danach Formulare und `/matchmaking` entfernen | 3 bis 4 plus 1 (Liste, Annehmen) | V3, T2; K5 (V4) für blockierte Zeiten; V2 für den Look | B1 (höchstens 10), B2 (5), B3 (6) |
| L3 | Lobby im neuen Look: je Zustand ein Baustein offen, Karte/Freigabe/Anteil übernehmen als Ablauf „Bereit machen“ | 4 bis 5 plus 2 bis 3 | V2, T3, S1 (die Lobby wird aus der Suche erreicht) | C1 bis C4 |

### Stufe 3: Look für die übrigen Spielerseiten
| Nr | Paket | Aufwand | Abhängigkeit | Erstnutzer-Kriterium |
|---|---|---|---|---|
| L4 | Turnier-Seiten im neuen Look (Liste, Detail rollenweise, Bracket, Druck) | 4 bis 5 | V2, T1, T5 | D1 bis D4 |
| L5 | Profil und Einstellungen im neuen Look (Konto löschen als Schritt mit Folgen) | 3 bis 4 | V2, T7 | E1 bis E4 |
| L6 | Halle im neuen Look (Kalender zuerst, `/halle`, Onboarding mit höchstens drei Eingaben je Schritt) | 4 bis 5 | V2, V3 (Onboarding), T6 | F1 bis F3 |
| L7 | Zugänge je Mitarbeiter (Server und Seite) | eigener Plan | Backlog 340 (Migration, nie parallel), L6 | F4 |
| L8 | Recht, Hilfe, Fehlerseiten, Fußzeile (Rechtstexte inhaltlich unverändert) | 3 bis 4 | V2 | neues Ziel (noch nicht in der Zielliste): „Ich möchte den Betreiber erreichen“ (ohne Konto) |

### Stufe 4: Rest und Abnahme
| Nr | Paket | Aufwand | Abhängigkeit | Erstnutzer-Kriterium |
|---|---|---|---|---|
| L9 | Admin (Desktop zuerst, Handy nur Übersicht, Moderation, Nutzer sperren, Protokoll lesen) | 4 bis 6 | V2 (nur Tokens und Knöpfe); unabhängig von L1 bis L8 | G1, G2 |
| L10 | Sonderflächen (Overlay, Profi-Tag, Ligen, Stadt-Challenge): zurückgestellt und ausgeblendet, kein Umbau bis zur Entscheidung | 0 (nach Entscheid 4 bis 6) | – | – |
| L11 | Abnahme: Impeccable polish und audit über alles, Gesamtstrecke je Rolle bei 390 und 1280 px | 3 bis 4 | alle | alle Ziele noch einmal, hell und dunkel |

## 3. Abhängigkeiten auf einen Blick
- **Seriell (gemeinsame Dateien):** V2 (Tokens, `globals.css`, Layout, Kopf, Navigation) vor allem im neuen Look. Nie zwei Writer in `globals.css`, `layout.tsx`, `Header.tsx`, `BottomNav.tsx`, `Footer.tsx`.
- **Migrationen:** Backlog 340 allein in der Warteschlange, nie parallel zu anderen Migrationen.
- **Geld- und Rechtepfade:** L3 (Karte, Freigabe, Absage), Teile von L4 und L5 (Karte), L6/L7 (Zugänge): `security-reviewer` und bei Geld zwei grüne CI-Läufe.
- **Parallel möglich** (disjunkte Dateien, Dateiliste vorab): T1 bis T7 untereinander; L4, L5, L6 untereinander nach V2.
- **Kette:** V3 → S1 → L3; V2 → L1 → (L2, S1, L3) → L4 bis L6 → L11.

## 4. Offene Produktfragen
- **Neue Produktfragen: keine.** Die vier Fragen (Wort „Spiel suchen“, Suche als Assistent, Hinweis bei Pause neutral, Konto-Menü-Eintrag „Halle anmelden“) sind entschieden (`docs/ux/produktfragen-umbau.md`).
- **Weiterhin offen:** vier Fragen mit Empfehlung in `docs/ux/offene-entscheide.md`: Markenschreibweise „Socaz“ oder „Soccaz“ (Backlog 296), Position im Willkommen Pflicht oder freiwillig (Backlog 302), Absagegrund in der Lobby und Datenschutz (Backlog 372), „Hell oder nur dunkel“ nach dem Look (Voraussetzung für die Look-Pakete danach). Ebenfalls offen: Zurückstellung oder Umbau der Sonderflächen (L10).

## 5. Nicht enthalten
- Keine Termine, keine Tagespläne, keine Zuordnung von Paketen zu Personen.
- Keine neue Messung des Ist-Stands der Seiten und kein Abgleich mit den Workern; der Merge-Stand kann sich seit dem Schreiben geändert haben.
- Die Summe ist absichtlich nicht angegeben: Die Spannen der Einzelpläne überlappen sich (siehe `docs/design/umbau-plan-seitengruppen.md` und `docs/design/umbau-look-plan.md`).
