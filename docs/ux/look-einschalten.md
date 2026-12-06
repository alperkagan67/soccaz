# Look einschalten: Checkliste (Konzept)

Status: **Checkliste und Ablauf, nur Doku. Nichts wird eingeschaltet.** Stand 2026-12-02, `origin/main` d98c0d57 (GitHub-Actions-Ausfall: mehrere Pakete sind noch nicht gemergt). Der neue Look (dunkle Rasengrün-Oberfläche) liegt hinter dem Schalter **`look_start_enabled`** (Standard AUS, `src/server/look-schalter.ts`, nur der Wert `true` schaltet ein; AUS = die Seiten bleiben Zeichen für Zeichen wie bisher, `tests/unit/look-schalter.test.ts`). Entscheid: nur dunkel (`docs/ux/offene-entscheide.md` Nr. 4); die Abnahme sind Generisch-Prüfer und Erstnutzer-Test, keine Bilder an den Nutzer.

Grenzen: Ich habe Quelltext und Dokumente gelesen, nichts ausgeführt und nichts im Browser gesehen. Wo der Weg zum Schalten nicht belegt ist, steht es da.

## 1. Voraussetzungen (alle müssen erfüllt sein)
### 1.1 Pakete (Stand siehe `docs/ux/umbau-reihenfolge.md` Abschnitt 1a)
| Voraussetzung | Stand | PR |
|---|---|---|
| Look-Fundament (1), Startseite (2), Meine Spiele (3), Lade-Fallback | gemergt | #526, #527/#532, #546, #560 |
| Paket 4 (Anmelden, Willkommen, Einladung), 4b (Position, Stadt) | gemergt | #551, #561 |
| Paket 4c (Willkommen entlasten, „Dein Start“, Sichtbarkeit) | **offen** (w1) | `feat/willkommen-4c` |
| 5a-1 (Team, Spiel, Spieler), 5a-2 (Turniere, Rangliste, Suche …) | gemergt | #564, #570 |
| 5a-3a (`spiel/[token]`, `/app`-Unterseiten), 5a-3b (Hilfe, Rechtstexte) | **offen** | `feat/look-seiten-5a3a`, `feat/look-seiten-5a3b` |
| 5b-1 (Teamseite im Look) | **offen** | `feat/look-teamseite-5b1` |
| Profil für Gäste, Teil A (Migration 0065) | **offen** (CI) | #572 |
| Team-Pflicht PR 1, PR 4 | gemergt | #569, #577 |
| Team-Pflicht T2 (Einspringer), T3 (Privatspiel nur zwischen Teams) | **offen**, nicht gepusht | – |

**Empfehlung:** Erst einschalten, wenn die Seiten, die ein Neuling auf dem Weg Anmelden, Willkommen, Team, Turnier sieht, alle im Look sind (4c, 5a-3a, 5b-1); ein Look-Zustand, in dem Teile hell und Teile dunkel sind, ist der Kern des Risikos (Abschnitt 5).

### 1.2 Messungen vorher
| Messung | Stand | Quelle |
|---|---|---|
| Kontrast (AC-27), pixelbasiert, im E2E je Look-Seite | im Projekt als Prüfung vorhanden (`AUDIT_MODE = "enforce"`, `src/lib/contrast-audit.ts`); Befund Profilkopf 4,45:1 (Backlog 417, w1) | `tests/e2e/look-*.spec.ts` |
| axe (Barrierefreiheit) | in den Look-Specs enthalten (`look-seiten.spec.ts`); Meldemodus im Projekt seit #467 | – |
| **Look-Marker-Lücke im Produktionsbau** („Backlog Look-Marker-Lücke“): kurze helle Bildaufbauten zwischen zwei Look-Seiten (zum Beispiel Weiterleitung `/app` → `/willkommen`) | **Messung im Produktionsbau steht aus** (`docs/design/look-fundament.md` Zeile 45, `docs/design/look-seiten.md` Zeile 32); im Dev-Lauf gemessen (`look-neuling.spec.ts`, Anmerkung `flackern-weg-start-app`) | **Voraussetzung: bestanden** |
| Erstnutzer-Wege | gemessen: Paket 4 (11/12), 4b (11/12), 4c (10, 10, 10, 12), 5a-1 (ca. 13), Profil A (2), AC-18 (2); Hüllen 84/82/81/83 % (`docs/ux/erstnutzer-belege.md`) | frischer Prüfer |

### 1.3 Texte und Recht
| Voraussetzung | Stand |
|---|---|
| Rechtstexte beschreiben das **tatsächliche Verhalten** (AGB Abmeldefrist 48 Stunden, Hausordnung Sperre, Profil-Text) | **Entwurf offen** (#556, NEEDS-USER, `docs/recht/entwuerfe-4c.md`); die Kanzlei-Antworten fehlen (K5, K7, K8) |
| Marke „Socaz“ in allen sichtbaren Texten | gemergt (#559) |
| Gäste-Profil-Texte (Text B), Einspringer und Privatspiel (Abschnitt 7) | **gelten erst nach den Code-PRs** (#572, T2, T3); bis dahin Text A |
| Kanzlei-Fragen K11 bis K20 | offen; **vor dem Einschalten der Indexierung** (Einstellung `profile_index_enabled`) und vor der Sichtbarkeit für Gäste zu klären; der Look-Schalter selbst hängt nicht daran |
| Hilfe-Texte mit dem Verhalten abgeglichen | Hilfe-PR von w4 offen; Hilfe in Deutsch und Englisch erst später (`docs/ux/hilfe-de-en.md`) |
| Impressum-Hinweis für den Betreiber (Backlog 415) | offen (Kanzlei/Betreiber) |

Der Schalter des Looks ändert nur die Darstellung, nicht die Rechtstexte; die Rechtstexte werden hier trotzdem als Voraussetzung geführt, weil die Seiten (Hilfe, Datenschutz, AGB) nach dem Einschalten neu aussehen (5a-3b) und der Task Manager sie dann zusammen prüft.

## 2. Einschalte-Ablauf
Wer entscheidet: **der Nutzer** (Abschnitt 6); wer schaltet: das technische Team (Admin 1 bzw. der Task Manager im Auftrag). **Staging zuerst, dann Produktion.**
1. **Staging einschalten** (Compose mit Override nur über `sh scripts/staging-compose.sh`, `docs/BETRIEB.md` Abschnitt Staging): Einstellung `look_start_enabled` auf `true`. **Weg zum Schalten: nicht belegt.** Es gibt keinen Eintrag auf der Admin-Seite „Einstellungen“ (in `src/app/admin/einstellungen/page.tsx` nicht gefunden); der Wert steht in der Tabelle der Einstellungen (`setSetting`, `src/server/settings.ts`). Vorschlag: ein Eintrag für Admin 1 mit Protokoll (eigener Code-PR) oder ein dokumentierter Skript-Weg mit Schutz (nur Staging/Produktion nach Freigabe); bis dahin ist der Weg ein Schreibzugriff auf die Datenbank und braucht die Freigabe des Nutzers.
2. **Messplan Staging** (Abschnitt 4) durchführen; Befunde als Backlog.
3. **Freigabe des Nutzers** für die Produktion (Abschnitt 6).
4. **Produktion einschalten** außerhalb der Stoßzeit (kein Turniertag), Task Manager beobachtet die Fehlerprotokolle (`docs/BETRIEB.md`, Überwachung) und meldet.
5. **Messplan Produktion** (Abschnitt 4) nochmals, mindestens Flackern und die Erstnutzer-Wege 1 und 2.
6. **Abschlussmeldung** mit den gemessenen Werten und dem Rückfallplan (Abschnitt 5).

## 3. Reihenfolge der Pakete beim Einschalten
Der Schalter ist **ein** Schalter für alle Look-Seiten; es gibt keine seitenweise Umstellung. Deshalb gilt: alle Seiten, die im Look sein sollen, sind vorher gemergt; Seiten ohne Look-Hülle bleiben hell (zum Beispiel die Admin-Bereiche, Paket L9 steht in `umbau-reihenfolge.md`). Prüfen vor dem Einschalten: eine Liste der Seiten, die dunkel werden, und der Seiten, die hell bleiben; **die Übergänge zwischen beiden** (zum Beispiel Link von der Teamseite in den Admin-Bereich) sind der Messpunkt „Flackern“.

## 4. Messplan nach dem Einschalten
| Messung | Wie | Soll | Wer |
|---|---|---|---|
| **Kontrast** (AC-27) | pixelbasiert, `tests/e2e/look-*.spec.ts` gegen Staging bei 390 px und 1280 px; alle Akzentfarben des Profilkopfs (Backlog 417) | alle Texte mindestens 4,5:1 (Tinte 7:1), Rand und Fokus 3:1; keine Meldung im harten Modus | w1, frischer Prüfer |
| **axe** | in den Look-Specs, alle Look-Seiten, Handy und Desktop | keine ernsten Funde | w1 |
| **Erstnutzer-Wege** | frischer Agent, Methode `docs/ux/erstnutzer-protokoll.md`, Belegtabelle: Weg 1 Neuling (Soll ≤ 12), Weg 2 Einladung (Soll ≤ 12, mit Auto-Beitritt ≤ 11), Weg 3 unter 18, Weg 4 „Ich wurde eingeladen“; **P1 bis P4** (Privatspiel: Captain ≤ 10, Gegner-Captain ≤ 4, Mitspieler ≤ 3, ohne Team zwei Wege) sobald T3 gemergt ist; AC-18 (Halle, 2 Klicks) | Budgets wie in `erstnutzer-ziele.md` | Task Manager startet |
| **Flackern** (Look-Marker-Lücke) | Produktionsbau, Übergänge `/app` → `/willkommen`, Einladung → Willkommen, Anmelden → Willkommen, Team → Turnier, Link in einen hellen Bereich; Aufnahme der ersten Frames (kein Screenshot-Austausch an den Nutzer) | kein heller Bildaufbau länger als ein Frame; wenn doch: Backlog 389 Folge (Rückfallkriterium: Schalter AUS) | w1 |
| **Druckseiten** (Turnierplan, Druckansicht) | Druckvorschau | bleiben hell (`look-seiten.spec.ts`: „Druckseite hell“) | w1 |
| **Ladezeit** | Meldemodus, nicht gating | keine Verschlechterung gegenüber AUS | w4 |
| **Gast-Sicht** | alle öffentlichen Seiten ohne Anmeldung | lesbar, kein Weiterleitungs-Flackern | frischer Prüfer |

## 5. Rollback
- **Schalter AUS: sofort.** Einstellung `look_start_enabled` auf `false` (Weg wie beim Einschalten, Abschnitt 2); die Wirkung ist beim nächsten Seitenaufruf, **keine Migration und kein Neustart**; AUS ist bewiesen „wie bisher“ (`tests/unit/look-schalter.test.ts`).
- **Auslöser** (jeder einzelne genügt): ernster Kontrastfund auf einer Hauptseite, Seite unlesbar oder unbedienbar (Handy), Flackern auf dem Weg Anmelden bis Team, Fehlerhäufung im Protokoll, Meldung eines Nutzers, dass etwas nicht mehr funktioniert.
- **Nach dem Rollback:** Befund als Backlog, Ursache beheben, Einschalten wiederholen (Staging zuerst).
- Rollback und Einschalten betreffen **nur die Darstellung**; Konten, Daten und Rechtstexte bleiben unberührt.

## 6. Was der Nutzer entscheidet
- **Zeitpunkt** des Einschaltens in der Produktion (nach Staging, außerhalb eines Turniertags); kein Termin wird hier genannt.
- **Freigabe** nach den Messwerten (Abschnitt 4); der Nutzer sieht keine Bilder, sondern die Belegtabellen und die Prozentwerte des Design-Prüfers.
- **Rechtstexte** (NEEDS-USER): der Nutzer mergt #556 und die folgenden Entwurf-PRs, nachdem die Kanzlei geantwortet hat; ohne Antwort bleibt der Text A (Ist-Stand).
- **Gäste-Profil und Suchmaschinen** (K11 bis K16, K19, K20): eigene Freigabe, getrennt vom Look; Indexierung (`profile_index_enabled`) bleibt aus.
- **Zahlungen** bleiben AUS; das Einschalten des Looks ändert daran nichts.

## 7. Offen
- Weg zum Schalten von `look_start_enabled` (Abschnitt 2, Schritt 1): Oberfläche für Admin 1 mit Protokoll oder dokumentierter Skript-Weg; Entscheid beim Orchestrator.
- Messung der Look-Marker-Lücke im Produktionsbau (Voraussetzung).
- Pakete 4c, 5a-3a, 5a-3b, 5b-1, Profil A, T2, T3 mit PR-Nummern und Stand nach der Wiederaufnahme der CI.
- Antworten der Kanzlei zu den Rechtstexten (K5 bis K8, K11 bis K20).
