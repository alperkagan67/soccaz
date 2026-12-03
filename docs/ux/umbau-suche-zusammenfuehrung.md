# Umbau: „Spiel suchen“ zusammenführen (Backlog 422)

Status: **Konzept, kein Code, ohne Termine, nichts davon ist beschlossen.** Folge von S1 (PR #608, Assistent `/app/suche/neu` hinter dem Schalter `suche_assistent_enabled`, Standard AUS). Der Schalter bleibt AUS, bis der Orchestrator über dieses Konzept entschieden hat. Bezug: `docs/ux/umbau-suche-assistent.md` (Abschnitt 6, Schritte 1 und 4), Backlog 422 und 423.

Grenzen: Stand `origin/main` (f2cd4605). Die Seiten habe ich für dieses Dokument nicht neu im Browser angesehen; alle Angaben stehen mit Datei und Zeile im Quelltext. Zahlen und Zeilen können sich bis zum Bau verschieben.

## 1. Ausgangslage: zwei Wege, viele Einstiege
Es gibt heute zwei Abläufe für dieselbe Absicht („ich suche einen Gegner“):

| Weg | Seite | Was sie tut |
|---|---|---|
| Flexibel („Spiel anbieten“) | `/matchmaking` (`page.tsx`, `QueueForm.tsx`) | Formular für Zeitfenster **und** die Liste „Offene Spiele (n)“ mit Filter und „tritt an“ (`OpenSearches`), dazu „Eure Lobby ist offen“ je Team (`my-queue`), Anker `#offen` |
| Fester Termin | `/app/suche/neu` (`RequestForm.tsx`, bei Schalter AN der Assistent) | Formular mit acht Feldern bzw. der Assistent; nur über Revanche (`?gegner=`, leitet zur Teamseite um) erreichbar |
| Liste | `/suche` | „Offene Spiele anderer Teams“, Auswahlschritt „Was möchtest du spielen?“ (Teamspiel: **Spiel anbieten**, Privatspiel, Turnier), Filter, Herausforderungen |

Der Assistent (S1) ersetzt beide Formulare, aber **niemand führt zu ihm**: Alle Einstiege zeigen weiter „Spiel anbieten“ auf `/matchmaking`.

### Einstiege auf `/matchmaking` (alle müssen umziehen)
| Stelle | Datei:Zeile | Text und Ziel heute |
|---|---|---|
| Startseite (Look) | `src/app/StartLook.tsx:90` | „Spiel anbieten“ → `/matchmaking` |
| Spielarten-Karte | `src/components/GameModes.tsx:21` | „Spiel anbieten“ → `/matchmaking` (Teamspiel) |
| Liste „Offene Spiele“ | `src/app/suche/page.tsx:38` | „Spiel anbieten“ → `/matchmaking` (Hauptaktion der Teamspiel-Karte) |
| Teamseite | `src/app/teams/[slug]/page.tsx:108`, `:168` | „Spiel anbieten“ → `/matchmaking` (Hauptaktion und Leerzustand) |
| Untere Leiste (Handy) | `src/components/BottomNav.tsx:20` | „Teamspiel“ → `/matchmaking` (aktiv auch für `/lobby`, `/teams`) |
| Fußzeile | `src/components/Footer.tsx:27` | „Spiel anbieten“ → `/matchmaking` |
| App-Verknüpfung (PWA) | `src/app/manifest.ts:32` | Kürzel „Spiel anbieten“ → `/matchmaking` |
| Sitemap | `src/app/sitemap.ts:14` | `/matchmaking` als feste Adresse |
| Teilen-Ziel offener Lobbys | `src/components/LobbyBoard.tsx:121` | `…/matchmaking#offen` für Einträge der Warteschlange |
| Meine Spiele (Anleitung) | `src/app/app/page.tsx:84` | Schritt „3. Spiel anbieten“ |
| Hilfe | `src/app/hilfe/page.tsx:60`, `:64` | Text „Spiel anbieten: …“, Verweis auf „Offene Spiele (oben)“ |
| Gast-Anmeldung | `src/app/matchmaking/page.tsx:95` | `/anmelden?next=/matchmaking` |

Dazu `src/app/matchmaking/layout.tsx` (Bereichssperre TURNIER_ONLY und Look-Hülle) und die Seite `lobby/offen/[entryId]` (eigene offene Lobby, erreicht über `joinQueueAction`).

## 2. Ziel
Ein Wort, ein Weg: **„Spiel suchen“** führt immer in den Assistenten (`/app/suche/neu`); **„Offene Spiele“** bleibt die Liste (`/suche`). `/matchmaking` verschwindet als eigene Seite (Weiterleitung), die alten Formulare entfallen. Der Entscheid („Spiel suchen ist das einzige Wort“) steht in `docs/ux/produktfragen-umbau.md`; dieses Konzept setzt nur die Zusammenführung um.

## 3. Vorschlag in vier Schritten (jeder für sich auslieferbar, Schalter bleibt der Schutz)
1. **Einstiege umhängen (bei Schalter AN).** Alle Stellen aus 1 zeigen „Spiel suchen“ → `/app/suche/neu` statt „Spiel anbieten“ → `/matchmaking`, solange `suche_assistent_enabled` AN ist (Weiche an einer Stelle: ein kleiner Helfer `sucheEinstieg()` mit Text und Pfad, damit die zwölf Stellen nicht je ihre Bedingung tragen). Gäste: `/anmelden?next=/app/suche/neu`. Schalter AUS: alles wie heute.
2. **`/matchmaking` teilen.** Die Liste „Offene Spiele“ mit Filter und „tritt an“ steht heute doppelt (auf `/suche` und `/matchmaking#offen`, beide über `listOpenSearches`). Die Liste lebt künftig nur auf `/suche`; „Eure Lobby ist offen“ (`my-queue`) zieht nach „Meine Spiele“ (`/app`) und in die Bestätigungsseite des Assistenten. `/matchmaking` leitet danach dauerhaft weiter (308) auf `/app/suche/neu` (Parameter `city`/`dauer` auf `/suche?city=…`; `#offen` auf `/suche`).
3. **Entfernen.** `QueueForm.tsx`, `RequestForm.tsx` (Rückfall) und die Seite `matchmaking/page.tsx` entfallen; Aktionen `createRequestAction` und `joinQueueAction` bleiben (der Assistent ruft sie auf). Revanche und Herausfordern (`?gegner=`) bleiben auf der Teamseite („Herausfordern mit einem Klick“).
4. **Rundung (eigene Pakete, nicht Teil der Zusammenführung):** „Offene Spiele“ mit eingeklappten Filtern, Vorschau beim Annehmen (`AcceptForm`), Zeitwahl nach Hallenverfügbarkeit (K5), Look, Rückkehr nach „Ändern“ in die Zusammenfassung (Backlog 423, Baustein bei w1).

## 4. Dateiliste (Schätzung je Schritt)
- **Schritt 1 (ca. 14 Dateien):** neu `src/lib/suche-einstieg.ts` (Text und Pfad aus einer Quelle, Unit-Test), geändert die zwölf Stellen aus 1 (StartLook, GameModes, `suche/page.tsx`, `teams/[slug]/page.tsx`, BottomNav, Footer, manifest, `app/page.tsx`, Hilfe; Sitemap und LobbyBoard erst in Schritt 2), Tests (`tests/unit/suche-einstieg.test.ts`, E2E-Anpassung der Specs unten). **Achtung:** StartLook, BottomNav, GameModes und Look-Dateien gehören zum Umfeld von w1; vorher abstimmen (Kollision mit den Look-Paketen).
- **Schritt 2 (ca. 8 Dateien):** `next.config` oder `src/app/matchmaking/page.tsx` (Weiterleitung), `suche/page.tsx`, `app/page.tsx` (+ ggf. `MeineSpieleLook.tsx`), Bestätigungsseite im Assistenten, `sitemap.ts`, `LobbyBoard.tsx`, Tests.
- **Schritt 3 (ca. 10 Dateien, davon die meisten gelöscht):** `matchmaking/QueueForm.tsx`, `matchmaking/page.tsx`, `matchmaking/layout.tsx`, `app/suche/neu/RequestForm.tsx`, Rückfallzweig in `app/suche/neu/page.tsx`, Schalter `suche_assistent_enabled` (wird zur festen Seite), Tests und Seiten-Registry `tests/e2e/gast-sicht-routen.ts`, Hilfe.
- **E2E-Specs, die den alten Weg anfassen (anzupassen, Ziel jeweils der Assistent):** `matchmaking.spec.ts`, `request.spec.ts`, `suche-auswahl.spec.ts`, `basics.spec.ts`, `board.spec.ts`, `community2.spec.ts`, `teamspiel-ablauf.spec.ts`, `termin-felder.spec.ts`, `zeitwahl-hallen.spec.ts`, `notifications.spec.ts`, `namen-listen.spec.ts`, `gast-sicht-gesamt.spec.ts`, `zahlungen-aus-gesamt.spec.ts`; Hilfsdatei `tests/e2e/flows.ts`. Integration: `challenge.test.ts`, `deadlines.test.ts` (nur Aufrufer, keine Logik).
- **Nicht angefasst:** `src/server/requests.ts`, `src/server/matchmaking.ts`, die Server-Aktionen (Berechtigungen, Vorlauf, Obergrenzen bleiben im Server).

## 5. Risiken und Gegenmittel
| Risiko | Gegenmittel |
|---|---|
| **Gespeicherte Adressen und Links** (Lesezeichen, geteilte Links `…/matchmaking#offen`, PWA-Kürzel, Google-Index) laufen ins Leere. | Dauerhafte Weiterleitung 308 mit Parametern; Kürzel im `manifest` ersetzen; Sitemap aktualisieren; Weiterleitung mindestens ein halbes Jahr belassen. |
| **Die Liste verliert eine Heimat.** Wer „Offene Spiele“ auf `/matchmaking` kannte, findet sie jetzt auf `/suche`. | Eine Liste, ein Name („Offene Spiele“); die Weiterleitung führt auf `/suche`, nicht auf den Assistenten, wenn nur `#offen`/Filter gesetzt sind. |
| **„Eure Lobby ist offen“ (`my-queue`) verschwindet** und damit „Suche abbrechen“. | Vor Schritt 3 in „Meine Spiele“ und auf die Bestätigungsseite verlegen (Test: Abbrechen bleibt erreichbar, auch bei fünf offenen Suchen). |
| **Geld und Rechte:** keine. Der Assistent bewegt kein Geld; Captain-Recht, 24-Stunden-Vorlauf, fünf offene Suchen, Überschneidungen und TURNIER_ONLY prüft der Server weiter (Auflage der Prüfung von S1). | Nur-Weiterleitung und Umhängen von Einstiegen; keine neue Server-Logik. |
| **TURNIER_ONLY:** `/matchmaking` und `/app/suche/neu` sind gesperrt („Kommt bald“). Die Weiterleitung darf den Zustand nicht umgehen. | Weiterleitung nur innerhalb der Sperre (Ziel ist selbst gesperrt); Test `turnier-only-wachter`. |
| **Gäste:** Gast-Sicht-Registry (`gast-sicht-routen.ts`) kennt `/matchmaking` als Seite. | Eintrag auf Weiterleitung umstellen; Test `gast-sicht-gesamt`. |
| **Kollision mit Look-Paketen (w1):** StartLook, GameModes und BottomNav sind Look-Dateien. | Schritt 1 erst nach Abstimmung mit w1; die Texte kommen aus `suche-einstieg.ts`, die Look-Dateien ändern nur die Zeile. |
| **Assistent „Ändern“ (Backlog 423)** ist offen und kostet beim Prüfen Klicks. | Vor dem Einschalten für alle erledigen oder bewusst hinnehmen (B1 lag mit 6 Klicks unter dem Soll 10). |

## 6. Erstnutzer-Kriterien (zusätzlich zu B1 bis B3 aus `umbau-suche-assistent.md`)
- **B4 „Ich will mein Team spielen lassen“ vom Start `/` (Gast, dann angemeldet) und vom Start `/app`:** höchstens 3 Aktionen bis zum ersten Bildschirm des Assistenten (Gast: Anmelden gehört dazu); der Knopf heißt auf jeder Seite „Spiel suchen“.
- **B5 „Mein altes Lesezeichen funktioniert“:** `/matchmaking` und `/matchmaking#offen` führen mit einer Weiterleitung ohne Fehlerseite an ein sinnvolles Ziel.
- **B6 „Ich will meine offene Suche zurückziehen“:** vom Start `/app` höchstens 3 Aktionen bis „Suche abbrechen“ (das war auf `/matchmaking` ein Klick).
- Bestanden: Ziel erreicht, ohne Hilfe, ohne Sackgasse; getestet mit den Konten aus `seed-spiel-link` (Captain mit Team, Gegner, ohne Team) und einem Konto mit offener Suche (neuer Seed nötig).

## 6a. Belege Erstnutzer (B4)

**B4, Lauf 2 (2026-12-03, Stand `d0bf8590`, Port 3102, Worker-DB `soccaz_w4`, Schalter `suche_assistent_enabled` und `look_start_enabled` AN, Zahlungen AUS, frischer Erstnutzer-Agent): Soll in allen Läufen erfüllt.**

| Lauf | Weg | Aktionen | Ziel |
|---|---|---|---|
| B4a Gast, 1280 px | `/` → Karte Teamspiel „Spiel suchen“ → `/anmelden?next=/app/suche/neu` → E-Mail, Name, „Als Dev-Nutzer anmelden“ → `/app/suche/neu` | 2 Klicks + 2 Dev-Felder (Dev-Artefakt; produktiv 1 Klick) | ja |
| B4b angemeldet, 1280 px | `/app` → „Spiel suchen“ → `/app/suche/neu` | 1 | ja |
| B4c Handy 390 px, Mittelknopf der Leiste | `/app` → „Spiel suchen“ → `/app/suche/neu` | 1 | ja |
| B4c Handy 390 px, „Teamspiel“ | `/app` → „Teamspiel“ (`/matchmaking`) → `/app/suche/neu` (Weiterleitung, Schritt 2) | 1 | ja |

Lauf 1 (Stand vor dem Teil-B-Merge): (a) und (b) bestanden, (c) Handy nicht bestanden (Mittelknopf „Spiel suchen“ führte in die Liste); behoben durch den Mittelknopf-Fix in Teil B (`findGameHref`, PR #640) und im Lauf 2 bestätigt.

Befunde aus Lauf 2 (nicht Teil des Solls, als Backlog-Vorschläge an w2):
1. 390 px, `/app`: kein sichtbarer Link „Offene Spiele“ (Kopf, Leiste, Konto-Menü, Fußzeile); nur über Logo → `/` → „Offene Spiele ansehen“.
2. „Teamspiel“ und „Spiel suchen“ in der Leiste führen zum selben Formular (zwei Namen, ein Ziel).
3. „Spiel suchen“ klingt nach Liste, legt aber eine Ausschreibung an; daneben „Lobby öffnen“, „ausschreiben“, „Gegnersuchen“, „Offene Spiele“; „Sei die Erste“ passt nicht zu „lade deine Jungs ein“.
4. Eigene Privatspiele stehen auf `/app` als „gegen Gegner offen“ und auf `/suche` unter „Meine aktuellen Spiele“. Am Code geprüft: **kein Leck**, Fremde und Gäste sehen sie nicht (`privategame.ts` setzt `visibility: "private"`; `listBoard` in `src/server/board.ts` nimmt nur `visibility = 'public'`; `myCurrent` in `src/server/mygame.ts` nur eigene Spiele). Offen bleibt die Wortwahl „gegen Gegner offen“ (Platzhalter-Gegner).
5. `/suche` leer: Spielarten, eigene Spiele und sechs Filter vor der leeren Liste; kein Knopf am Leertext; „Verbinde…“ nach 8 s noch sichtbar.

Nicht geprüft: Captain ohne Team, echter Google-Login, ab Schritt 2 mit gefüllter Liste.

## 7. Reihenfolge und Entscheid
1. Entscheid des Orchestrators: Zusammenführung ja/nein, Weiterleitung statt Löschen, Rückbau der alten Formulare erst nach einer Beobachtungszeit mit eingeschaltetem Schalter.
2. Abstimmung mit w1 (Look-Dateien, Backlog 423).
3. Schritt 1, dann 2, dann 3; je Schritt ein PR, Erstnutzer B1 bis B6 vor dem Einschalten des Schalters für alle.

## 8. Offen
- **Texte:** „Spiel anbieten“ steht in Hilfe, Anleitung (`app/page.tsx`) und Manifest als Name der Handlung; Umbenennen oder als Begriff „anbieten“ behalten? (`docs/design/begriffe.md`, Eintrag „Spiel suchen“.)
- **Offene Lobby (`lobby/offen/[entryId]`):** bleibt als Seite bestehen (Ziel nach dem flexiblen Absenden), wird aber ein „Meine Spiele“-Eintrag; Schnitt in Schritt 2 oder später?
- **Revanche und Herausfordern** bleiben auf der Teamseite; ob der Assistent sie aufnimmt (Schritt „Gegen wen“ mit Zielteam), ist nicht Teil dieses Konzepts.
- Nicht geprüft: die Auswirkung auf den Suchmaschinen-Index (`/matchmaking` ist in der Sitemap, aber nicht als Indexseite entschieden), und wie oft die geteilten `#offen`-Links tatsächlich genutzt werden.
