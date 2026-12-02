# Umbau: Gesamtübersicht in einer Reihenfolge

Status: **Entwurf zur Einordnung, ohne Termine und ohne Tagespläne.** Führt alle Pakete aus den drei Teilen des Umbau-Plans und die Look-Pakete von w1 in **eine** Reihenfolge zusammen: mit Abhängigkeiten, Aufwand in Task-Tagen eines Writers, Erstnutzer-Kriterium und dem Merge-Stand. Die Einzelpläne bleiben maßgeblich für Befund und Dateien; hier steht nur, was wann wovon abhängt.

Quellen:
- Teil 1: `docs/ux/umbau-start-lobby-suche.md` (Gruppen A Start/Meine Spiele, B Spiel suchen, C Lobby).
- Teil 2: `docs/ux/umbau-turnier-profil-halle.md` (D Turnier, E Profil, F Halle) und `docs/ux/turnier-anlegen-weg.md`.
- Teil 3: `docs/ux/umbau-suche-assistent.md` (Spiel suchen als Assistent; als PR #505 geöffnet, beim Schreiben noch nicht auf `main`).
- Seitengruppen insgesamt: `docs/design/umbau-plan-seitengruppen.md`.
- Look (w1, Zweige `feat/turnier-assistent-look`, `feat/look-fundament`): `docs/design/musterseite-look.md`, `docs/design/umbau-look-plan.md`, `docs/design/look-fundament.md`.
- Ziele und Kriterien: `docs/ux/erstnutzer-ziele.md`; Entscheide: `docs/ux/produktfragen-umbau.md` (alle vier entschieden).

Grenzen: Der Aufwand ist die Schätzung der Einzelpläne, nicht gemessen und **nicht addiert**, weil sich die Pläne überlappen (die Spannen der Look-Pakete enthalten Teile der Gruppen). Der Merge-Stand ist der von `origin/main` (40173872) und den lokalen Zweigen beim Schreiben; ich habe ihn nicht bei den Workern erfragt.

## 1. Merge-Stand (Voraussetzungen)
| Baustein | Stand | Auswirkung |
|---|---|---|
| Musterseite „Turnier anlegen“ (w1) | **auf `main`** (#503, Look der Musterseite hinter dem Schalter `turnier_assistent_enabled`, Standard AUS) | Voraussetzung im Look-Plan erfüllt; die Erstnutzer-Tests Turnier-Assistent (Erst- und Wiederholungslauf) sind bestanden. |
| Look-Fundament, Paket 1 „Hülle“ (`feat/look-fundament`, w1) | Zweig mit Schalter `look_start_enabled` (Standard AUS), **vor dem Merge** (noch nicht auf `main`) | Voraussetzung für jede Seitengruppe im neuen Look. |
| Look-Start (`feat/look-start`, w1): Startseite und Meine Spiele im Look | Zweig, **vor dem Merge**; der Erstnutzer-Test „Startseite im Look“ (Wiederholung) ist bestanden, Ziel 1 (Einladungslink) bis T4 eingeschränkt | Entspricht Look-Paket 2 und dem Anfang von Paket 3 (L1, L2). |
| Assistenten-Baustein-Ausbau (`src/components/ui/Assistent.tsx`, w1) | Heute ohne bedingte Schritte, Vorbelegung zwischen Schritten, „Ändern“ aus der Zusammenfassung | Voraussetzung für den Such-Assistenten (Teil 3) und das Halle-Onboarding. |
| K5 Zeitwahl nach Hallenverfügbarkeit (w3) | **nicht auf `main`** (PR-Text liegt vor) | Voraussetzung für Schritt 3a des Such-Assistenten (blockierte Zeiten); ohne K5 prüft der Server wie heute erst beim Speichern. |
| H5 (AC-10, AC-15, w3) | Zweig `feat/h5-belege`, **nicht auf `main`** | Berührt `scheduled.ts`, `veto.ts`; keine Dateiüberschneidung mit den Seiten dieses Plans, aber die Lobby-Pause und die Absage hängen am selben Pfad. |
| Karten-Änderungen (w4: `KARTE_ZAHLUNGEN_AUS`, `einstellungen/page.tsx`) | **nicht auf `main`** | Gruppe E (Profil und Einstellungen) wartet darauf. |
| Backlog 340: persönliche Zugänge je Mitarbeiter (Migration) | Plan vorhanden (`docs/design/plan-011-zugang-persoenlich.md`), nicht gebaut; **Migrationen laufen nie parallel** | Gruppe F, Schritt „Zugänge“, wartet darauf. |
| Gemergt (Beleg für die Pakete unten) | `#486` Anmelden am Handy, `#487` Footer-Weg für Hallen, `#495` Turnier-Erstattung, `#496` Guthaben-Seite entfernt, `#490` Dialog | Gruppe A (Anmelden) und F (Weg zur Halle) sind in Teilen schon erledigt. |

## 2. Eine Reihenfolge
Aufwand in Task-Tagen (ein Writer, grob). „Kriterium“ verweist auf `docs/ux/erstnutzer-ziele.md`. Pakete der **Stufe 1** laufen im heutigen Look und brauchen den neuen Look nicht; die **Stufen 2 bis 4** folgen den Look-Paketen von w1.

### Stufe 0: Voraussetzungen (nicht von diesem Plan geschätzt)
| Nr | Paket | Aufwand | Abhängigkeit | Kriterium |
|---|---|---|---|---|
| V1 | Musterseite abnehmen und mergen (w1): **erledigt (#503)** | w1 | – | Erstnutzer-Test Turnier-Assistent bestanden (Erst- und Wiederholungslauf; die Funde 365 bis 374 sind Backlog bzw. behoben) |
| V2 | Look-Fundament (Paket 0 Tokens, Paket 1 Gerüst/Hülle) mergen (w1) | 3 bis 4 plus 3 bis 4 (Look-Plan) | V1; Entscheid „Hell oder nur dunkel“ | Test aus `look-fundament.md` (Schalter AUS = bisher, Kontrast, axe) |
| V3 | Assistenten-Baustein ausbauen (w1) | offen (nicht im Look-Plan geschätzt) | V1 | Bausteintests; danach B1 und F1 |
| V4 | K5 mergen (w3) | – | – | Zeitwahl-Test der Lobby (bestanden laut PR-Text) |
| V5 | Karten-Änderungen w4 mergen | – | – | E1 |

### Stufe 1: Text-, Zustands- und Wegepakete im heutigen Look
Disjunkte Dateien, einzeln mergebar, parallel nach Dateiliste vorab; keine Abhängigkeit von V1 bis V3 (außer wo angegeben).
| Nr | Paket | Aufwand | Abhängigkeit | Erstnutzer-Kriterium |
|---|---|---|---|---|
| T1 | **Turnier anlegen: Weg** (Knopf im Menü Turniere, Zustände, Willkommen blockiert nicht, Backlog 365/366) | 1 bis 2; Willkommen weitere 1 bis 2 nach Entscheid zu Backlog 302 | – | D1 (höchstens 3 Aktionen), D1b (12), D1c (4) |
| T2 | Begriffe und Texte der Suche („Spiel suchen“, „Offene Spiele“, Liste zuerst) | 1 | – | B1 vorbereitend, keine eigene Messung |
| T3 | Lobby, Schritt 1: Zustände und Texte (Knöpfe in der Pause deaktivieren, ein Wortlaut, Meldung sichtbar, Begriffe; Backlog 357 bis 364, 371, 372) | 2 | `fix/lobby-pause-hinweis` gemergt | C1, C3, C3b |
| T4 | Startseite und Meine Spiele: Texte und Reihenfolge der Karten; **das Feld „Einladungslink einfügen“ (Backlog 376, A5) liegt jetzt in w1 Paket 3** (Look-Start), nicht mehr als eigenes Paket hier | 1 bis 2 (ohne das Link-Feld) | – | A2, A3, A4; A5 mit w1 Paket 3 |
| T5 | Turnier-Seiten: Texte, Begriffe, Einladung als ein Schritt, Reihenfolge der Bausteine | 2 bis 3 | – | D2, D3 |
| T6 | Halle: Du-Anrede, Wege (Backlog 352, 305, 311), Vorbelegung 353, Komfort-Taste 300 | 1 bis 2 | – | F1, F2 |
| T7 | Einstellungen in Unterseiten teilen (Profil, Benachrichtigungen, Zahlung, Meine Daten, Konto löschen) | 2 | V5 | E1 bis E3 |

### Stufe 2: Look für Einstieg und den Hauptfluss
| Nr | Paket | Aufwand | Abhängigkeit | Erstnutzer-Kriterium |
|---|---|---|---|---|
| L1 | Einstieg und Start im neuen Look (`/`, `/anmelden`, `/willkommen`, `/einladung`; Look-Paket 2) | 4 bis 5 | V2, T1, T4 | A1, A2 |
| L2 | Meine Spiele im neuen Look (Teil von Look-Paket 3) | 2 bis 3 | V2, T4 | A3, A4 |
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
- **Weiterhin offen, nicht neu:** „Hell oder nur dunkel“ und zweite Schrift (Look-Plan von w1, Voraussetzung für V2); Position im Willkommen Pflicht oder freiwillig (Backlog 302, hängt an T1); Datenschutzfrage zum Absagegrund in der Lobby (Backlog 372, hängt an T3); Zurückstellung oder Umbau der Sonderflächen (L10).

## 5. Nicht enthalten
- Keine Termine, keine Tagespläne, keine Zuordnung von Paketen zu Personen.
- Keine neue Messung des Ist-Stands der Seiten und kein Abgleich mit den Workern; der Merge-Stand kann sich seit dem Schreiben geändert haben.
- Die Summe ist absichtlich nicht angegeben: Die Spannen der Einzelpläne überlappen sich (siehe `docs/design/umbau-plan-seitengruppen.md` und `docs/design/umbau-look-plan.md`).
