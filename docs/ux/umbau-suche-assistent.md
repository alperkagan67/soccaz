# Umbau Teil 3: Spiel suchen als Assistent

Status: **Entwurf, nur Konzept, kein Code, ohne Termine.** Setzt zwei Entscheide des Orchestrators um (`docs/ux/produktfragen-umbau.md`): **„Spiel suchen“ ist das einzige Wort** für das Finden (Lobby aufmachen und Offene Suchen entfallen), und die **Suche wird ein Assistent** (Schritt für Schritt, nur Mögliches). Bezug: `docs/ux/umbau-start-lobby-suche.md` (Gruppe B), `DESIGN.md` (Ein-Gedanke-Regel, Nur-Mögliches-Regel), Backlog 344, 350, 359.

Grenzen: Stand des Codes `origin/main` (f3d5ebe9). Ich habe die Seiten für dieses Dokument nicht neu im Browser angesehen. Die Zeitwahl nach Hallenverfügbarkeit (K5) war beim Schreiben noch nicht auf `main`; sie ist unten als Abhängigkeit geführt.

## 1. Ausgangslage (Code)
| Weg | Seite | Eingaben heute |
|---|---|---|
| Fester Termin | `/app/suche/neu` (`RequestForm.tsx`, `createRequest`) | Team, Anstoß, Dauer, Stadt, gesuchte Stärke, Wiederholen (Wochen), Sichtbarkeit, Hinweis: acht Felder auf einer Seite. Nur über Revanche oder Herausfordern erreichbar (Backlog 350). |
| Flexibel | `/matchmaking` (`QueueForm.tsx`, `joinQueue`) | Team, Stadt, Dauer, Stärke von/bis, Hinweis, bis zu drei Zeitfenster (Tag, von, bis); davor eine vierstufige Erklärung. Titel „Lobby aufmachen“. |
| Liste | `/suche` | Vor der Liste stehen die Spielarten und sechs Filterfelder; Titel „Offene Lobbys“. |
| Annehmen | `/suche/[id]` (`AcceptForm.tsx`) | kurzes Formular ohne Vorschau. |

Beide Wege enden mit einem Eintrag, den andere Teams sehen und annehmen; danach entsteht das Spiel (die Lobby). Regeln im Server, die bleiben: nur Team-Admins, mindestens 24 Stunden Vorlauf, höchstens fünf offene Suchen je Team, keine Überschneidung mit eigenem Spiel oder eigener Suche (90 Minuten), Herausforderung nur an ein bestimmtes Team.

## 2. Ziel: ein Assistent, ein Wort
Der Assistent heißt „Spiel suchen“ und ersetzt beide Formulare. Je Bildschirm eine Frage mit höchstens drei Eingaben; vorbelegt ist alles, was das System kennt (Team, Stadt, Stärke, Dauer 60). Der Knopf auf der letzten Seite nennt die Wirkung. Die Liste heißt „Offene Spiele“ (Entscheid zu den Begriffen).

### Schritte
| Nr | Frage | Eingaben | Hinweise |
|---|---|---|---|
| 1 | Für welches Team suchst du? | Auswahl der eigenen Teams (nur Captain-Teams) | **Entfällt** bei einem Team. Hat die Person kein Team: Schritt zeigt „Du brauchst ein Team als Captain“ mit Knopf „Team gründen“. |
| 2 | Fester Termin oder flexibel? | zwei Karten | **Entfällt** bei Herausforderung und Revanche (immer fester Termin, privat). |
| 3a | **Fester Termin:** Wann? | Tag und Anstoß (Zähler und Tageskarten wie in der Musterseite); Dauer 60 oder 90 | Nur Zeiten, in denen in der Stadt eine Halle frei ist; blockierte Zeiten erscheinen nicht, der Schritt bietet die nächste freie Zeit an (Zeitwahl K5). |
| 3b | **Flexibel:** Wann hast du Zeit? | ein bis drei Zeitfenster (Tag, von, bis) | Danach einigen sich die Captains in der Lobby auf die Uhrzeit (wie heute). |
| 4 | Gegen wen? | gesuchte Stärke (Vorgabe: „egal“ bzw. die des eigenen Teams); beim festen Termin zusätzlich Wiederholen (Wochen, höchstens 4) | Erklärt in einem Satz, was Stärke heißt. |
| 5 | Wer darf es sehen? | „Alle sehen es in der Liste“ oder „Nur wer den Link bekommt“; Hinweis (optional) | Entfällt bei Herausforderung (immer privat, Ziel steht fest). |
| 6 | Zusammenfassung | alle Angaben, jede mit „Ändern“ | Knopf „Spiel suchen“ (nennt die Wirkung). |
| Danach | Bestätigung | – | Genau ein nächster Schritt: „Deine Suche steht in der Liste“ mit Knopf „Meine Spiele“ und, bei privater Suche, dem Link zum Teilen. |

### Zustände und Ausnahmen (Nur-Mögliches-Regel)
| Zustand | Verhalten |
|---|---|
| Gast | Der Assistent beginnt nach der Anmeldung (`next` bleibt erhalten). |
| Kein Team oder nur Spieler im Team | Schritt 1 sagt warum und führt zu „Team gründen“ oder zum Captain. |
| Fünf offene Suchen | Schritt 1 sagt es und führt zu den offenen Suchen („Eine absagen oder abwarten“). |
| Überschneidung mit eigenem Spiel oder eigener Suche | Schritt 3 nennt die Zeit und lässt eine andere wählen; nichts wird verworfen. |
| Keine Halle frei (K5) | die Zeit ist nicht wählbar, nächste freie Zeit mit Knopf „Diese Zeit eintragen“. Städte ohne Hallen: alles wie bisher. |
| Spätere Änderung der Antworten | Abhängige Antworten werden verworfen und der Schritt sagt es. |
| Server lehnt beim Absenden ab | Der Assistent springt zum betroffenen Schritt und erklärt es (die Auswahl in der Oberfläche ist kein Schutz). |
| Turnier-Betrieb | Die Seite bleibt gesperrt („Kommt bald“), wie heute. |
| Zahlungen | Die Suche bewegt kein Geld; kein Zahlungstext im Assistenten. |

## 3. Erstnutzer-Kriterium
- **B1 (neu gefasst):** „Ich suche einen Gegner für mein Team am Samstagabend.“ Captain mit einem Team, Start `/app`, Handy 390 × 667 und 390 × 844. Vorschlag **höchstens 10 Aktionen** (Spiel suchen, fester Termin, Tag, Zeit, Weiter, Weiter, Weiter, „Spiel suchen“ und die Bestätigungsseite als Ziel erreicht; Vorbelegungen sparen Aktionen). Der alte Wert 8 galt für ein Formular; wird beim Test gemessen und angepasst.
- **B2:** „Ich möchte ein offenes Spiel annehmen.“ (Vorschlag höchstens 5; Annahme mit Vorschau, was danach passiert.)
- **B3 (neu):** „Ich möchte ein anderes Team herausfordern (Revanche).“ Vorschlag höchstens 6 Aktionen, ohne den Schritt „fest oder flexibel“.
- Bestanden: Ziel erreicht, ohne Hilfe, ohne Sackgasse; die Bestätigungsseite nennt genau einen nächsten Schritt. Seeds: `seed-suche-offen.mts` (B2); für B1 und B3 genügt ein Team (neuer Seed nötig, falls keiner vorhanden).

## 4. Dateien und Aufwand
- **Neu:** `src/app/app/suche/neu/SucheAssistent.tsx` (Client-Baustein), `src/lib/suche-assistent.ts` (Schritte, Prüfungen und Texte als eine Quelle, reine Funktionen wie `venue-onboarding.ts`), Tests `tests/unit/suche-assistent.test.ts` und ein E2E `tests/e2e/suche-assistent.spec.ts`.
- **Geändert:** `src/app/app/suche/neu/page.tsx` (lädt den Assistenten, Rückfall auf das alte Formular hinter einem Schalter wie beim Turnier-Assistenten), `src/app/matchmaking/page.tsx` und `QueueForm.tsx` (Weiterleitung bzw. Rückfall), `src/app/suche/page.tsx` (Liste zuerst, Filter eingeklappt, Titel „Offene Spiele“), `src/app/suche/[id]/AcceptForm.tsx` (Vorschau), Texte in `src/lib/i18n.ts`, Link „Spiel suchen“ im Menü.
- **Nicht geändert:** `src/server/requests.ts`, `src/server/matchmaking.ts` (die bestehenden Aktionen `createRequestAction` und `joinQueueAction` bleiben; der Assistent wählt je nach Schritt 2 die eine oder andere und der Server prüft erneut).
- **Aufwand:** 3 bis 4 Task-Tage für den Assistenten, 1 für die Liste und die Annahme, zusätzlich der Ausbau des Assistenten-Bausteins (siehe unten).

## 5. Abhängigkeiten
1. **Assistenten-Baustein** (`src/components/ui/Assistent.tsx`, bei w1): bedingte Schritte (Schritt 1 und 2 entfallen), Vorbelegung zwischen Schritten, „Ändern“ aus der Zusammenfassung und Zurück im Browser sind heute nicht vorhanden. Ohne sie ist der Assistent nicht baubar; sie gehören vor diesen Plan.
2. **K5, Zeitwahl nach Hallenverfügbarkeit** (`zeitInStadt`, `zeitHinweisAction`): Schritt 3a hängt daran. Ohne K5 wird die Zeit wie heute erst beim Speichern geprüft; der Assistent funktioniert, zeigt aber keine blockierten Zeiten.
3. **Look-Pakete 0 und 1** (Fundament, Gerüst): Der Assistent folgt dem Look der Musterseite „Turnier anlegen“.
4. **Begriffe** (Backlog 344, 359): „Spiel suchen“, „Offene Spiele“, „Stärke“ und „Captain“ vor dem Bau festlegen und erklären.
5. **Backlog 350** (Maske nur über Revanche erreichbar) erledigt sich mit dem Assistenten.

## 6. Reihenfolge
1. Begriffe und Texte (klein, im heutigen Look): Titel „Spiel suchen“ und „Offene Spiele“, Liste zuerst.
2. Assistenten-Baustein ausbauen (siehe 5.1).
3. Assistent hinter einem Schalter (Standard AUS), Erstnutzer-Test B1 bis B3.
4. Schalter ein, altes Formular und `/matchmaking` entfernen.
5. Look (nach den Paketen 0 und 1).

## 7. Offen
- Keine Produktfrage offen: Beide Wege (fest und flexibel) bleiben als Wahl im zweiten Schritt, wie im Entscheid „Suche als Assistent“ gedacht; wer sie lieber zu einem Weg verschmelzen will, entscheidet der Orchestrator.
- Nicht geprüft: die vorhandenen E2E-Specs zur Suche (`tests/e2e/matchmaking.spec.ts`, `suche-auswahl.spec.ts`) und deren Test-IDs; sie bleiben im Rückfall gültig und werden mit dem Assistenten ergänzt.
