# Plan 011: Persönliche Zugänge für Mitarbeiter der Halle

Stand: 2026-12-02 · Code-Stand `origin/main` 5aafa1d7 · Verfasser: worker-3 (Plan und Doku, kein Code, keine Migration) · Status: Entwurf zur Freigabe

Anlass: Entscheid des Orchestrators vom 2026-12-02 (Nutzervorgabe): **Jeder Mitarbeiter einer Halle bekommt einen eigenen, persönlichen Zugang; es gibt keinen gemeinsamen Zugang.** Das ersetzt die Entscheidung vom 2026-11-10 aus Vertrag 011 („ein Zugang pro Halle, den die Halle mit ihren Mitarbeitern teilt“). Der Vertrag 011 ist dafür auf Version 4 gebracht (AC-17, AC-18, Meilenstein M6). Dieser Plan beschreibt nur, **was im Code schon so ist, was fehlt, und was die Umsetzung kostet**. Produktentscheidungen trifft dieser Plan nicht; offene Fragen stehen am Ende.

## 1. Was im Code schon persönlich ist (nach Code-Lage, Stand oben)

| Aussage | Beleg im Code |
|---|---|
| Ein Zugang gehört zu **einem Konto**, nicht zur Halle als Ganzes. | `venue_access.user_id` (Migration `0049_venue_access`); `venueIdsOf(userId)`, `hasVenueAccess(venueId, userId)` prüfen je Konto in der Datenbank (`src/server/venue-access-rules.ts`). |
| Ein Konto kann **mehrere Hallen** haben. | Index `venue_access_user_idx` ist nicht eindeutig; `redeemVenueInvites` löst eine Mehr-Hallen-Einladung mit einem Statement ein; `/halle` und die Berichte arbeiten über `venueIdsOf`. |
| Die Einladung ist **an eine E-Mail-Adresse** gebunden und wird erst beim ersten Login mit Google und verifizierter E-Mail zum Zugang des **eingeloggten Kontos** (14 Tage gültig). | `inviteVenueManager`, `redeemVenueInvites`, `expireVenueInvites` (`src/server/venue-access.ts`). |
| Der **Entscheider ist persönlich im Beweisprotokoll** erkennbar (Name und E-Mail des Kontos außerhalb des Hashes, Löschen löst den Bezug). | `evidence_actor` (Plan 011 M2, t9 P2); `answered_by` in `match_hall_requests`. |
| Entzug, Konto-Löschung und Sperre wirken **je Konto** sofort; Admin- und gesperrte Konten haben nie Zugang. | `revokeVenueAccess`, `revokeAccessOfUser`, `activeAccessWhere` (eine Quelle). |
| Die Antwort einer Halle ist durch eine **Zeilensperre** gegen gleichzeitige Entscheidungen zweier Zugangsinhaber gesichert (ein Gewinner). | `answerHallRequest` (`src/server/veto.ts`), Plan 011 M2 Randfall 6. |
| Mitteilungen an „die Halle“ gehen an **alle** aktiven Zugangsinhaber. | `venueAccessHolderIds` (Liste); verwendet bei Turnier-Zusage und Absage. |

## 2. Was fehlt (und widerspricht dem Ziel)

1. **Nur ein offener Zugang je Halle.** Der partielle Unique-Index `venue_access_one_open_per_venue` (Migration `0049`, `UNIQUE (venue_id) WHERE status <> 'revoked'`) erlaubt je Halle genau eine Zeile im Status `invited` oder `active`. Eine neue Einladung **ersetzt** den bisherigen Zugang sofort (`inviteVenueManager` ruft `revokeOpen`). Mehrere Mitarbeiter derselben Halle sind damit **nicht möglich**: Migrations- und Code-Aufgabe (Abschnitt 3).
2. **Nur Admin 1 lädt ein und entzieht** (`assertOwner`, Admin-Seite `/admin/hallen`). Es gibt keinen Weg für die Halle selbst, Mitarbeiter einzuladen oder zu entfernen; auch keine Oberfläche dafür in `/halle`.
3. **`accessHolders()` liefert eine Karte Halle → ein Konto** (`Map<venueId, userId>`, `src/server/venue-access-rules.ts`). Sie wird in `startHallCheck` (`src/server/veto.ts`: „Neue Spielanfrage für eure Halle“ geht nur an dieses eine Konto) und für den Link-Schutz der Mitteilungen (`src/server/notifications.ts`) benutzt. Bei mehreren Zugängen je Halle würde nur einer benachrichtigt bzw. gezählt.
4. **Entzug eines Zugangs gibt offene Anfragen der Halle frei** (`revokeOpen` und `revokeAccessOfUser` rufen `releasePendingRequests`, die offene Anfragen auf „unmanaged“ setzt), auch wenn Kollegen mit Zugang bleiben. Mit mehreren Zugängen darf das erst geschehen, wenn **kein** aktiver Zugang mehr bleibt.
5. **Die Admin-Seite zeigt je Halle genau einen Zugang** (`listVenueAccess` wird in eine Karte Halle → Zeile gelegt) und kennt nur „einladen“ (ersetzt) und „entziehen“ (die eine Zeile).
6. **`venues.manager_user_id`** (Altfeld, eine Person) wird weiter mitgeschrieben (Rückfall von 011 M1). Es kann nur eine Person halten; mit mehreren Zugängen ist es nur noch Altbestand und muss entfallen oder bewusst „erste Person“ bleiben.
7. **Erstnutzer-Weg „Mitarbeiter einladen“ gibt es nicht** (Vertrag 011 AC-18, Regel Erstnutzer-Test seit PR 474).

Nicht betroffen (geprüft): Rechteprüfung je Konto (`hasVenueAccess`), Berichte und Buchungsansicht (`venueIdsOf`), Beweisprotokoll (Entscheider je Eintrag), Turnier-Zusage (`venueHasActiveAccess` fragt „irgendein aktiver Zugang“), Konto-Löschung (je Konto).

## 3. Migrations- und Code-Aufgaben

**Migration (eine, Migrationswarteschlange, nie parallel zu anderen Migrationen):**
- `venue_access_one_open_per_venue` entfernen und ersetzen durch zwei Regeln: höchstens **eine offene Zeile je Halle und Konto** (`UNIQUE (venue_id, user_id) WHERE status <> 'revoked' AND user_id IS NOT NULL`) und höchstens **eine offene Einladung je Halle und E-Mail** (`UNIQUE (venue_id, lower(invited_email)) WHERE status = 'invited'`). Die vorhandenen CHECK-Regeln (`venue_access_invited_chk`, `venue_access_active_chk`) bleiben.
- Rückfall-Skript (`drizzle/down/`): bricht ab, solange eine Halle mehr als einen offenen Zugang hat (sonst ginge Zugang verloren); danach alter Index. Test wie bei den bisherigen Rückfällen (Wegwerf-Datenbank).
- Keine Datenübernahme nötig: jede bestehende Halle hat höchstens eine offene Zeile; sie bleibt gültig.

**Code (Reihenfolge nach Abhängigkeit):**
1. `accessHolders()` zu **Karte Halle → Liste von Konten** machen; `startHallCheck` benachrichtigt alle aktiven Zugangsinhaber der Halle; `notifications.ts` zählt jeden Inhaber (Link-Ausnahme je Empfänger bleibt).
2. `releasePendingRequests` nur auslösen, wenn nach dem Entzug **kein** aktiver Zugang mehr bleibt (`revokeOpen`, `revokeAccessOfUser`); Test: Entzug mit verbleibendem Kollegen lässt die Anfrage beim Kollegen.
3. `inviteVenueManager` ersetzt nicht mehr, sondern **fügt hinzu**; Obergrenze je Halle (Vorschlag in Abschnitt 4), doppelte Einladung derselben Adresse wird abgewiesen, ein Konto mit bestehendem Zugang bekommt keinen zweiten. Admin-Seite: Liste der Zugänge je Halle, gezielter Entzug einzelner Zugänge.
4. **Einladen und Entfernen durch die Halle** (neue Seite in `/halle`, neue Aktionen mit Rechteprüfung in der Transaktion, Zeilensperre der Halle wie bisher, Audit nur mit IDs und Grund, nie die Adresse im Protokoll, Rate-Limit). Wer das darf, ist Produktfrage F1.
5. Schutz „die Halle steht nicht ohne Zugang da“ (Vorschlag: die letzte Person kann sich nicht selbst entfernen; Admin 1 kann es). Produktfrage F3.
6. `venues.manager_user_id`: Entscheid, ob es entfällt (eigene kleine Migration später) oder bleibt (F6).
7. Tests: Integration (mehrere Zugänge, Benachrichtigung an alle, Entzug eines von zwei, Rechte je Konto, fremde Halle, doppelte Einladung, Obergrenze), E2E Erstnutzer-Weg (AC-18), Rückfall der Migration, security-reviewer (Rechtecode).

## 4. Aufwand (Task-Tage inklusive Tests, Review-Runden und CI, ohne Termin)

| Paket | Inhalt | Tage |
|---|---|---|
| Z1 | Migration mit Rückfall und Tests | 0,75 |
| Z2 | Server: mehrere Zugänge, Einladen und Entfernen durch die Halle, Obergrenze, Schutz der letzten Person, Audit | 1,25 |
| Z3 | `accessHolders` als Liste, Benachrichtigung an alle, `releasePendingRequests` nur bei fehlendem Rest | 0,75 |
| Z4 | Oberfläche `/halle`: Mitarbeiter (Liste, einladen, entfernen), Admin-Seite mit mehreren Zugängen | 1,25 |
| Z5 | Tests (Integration, E2E, Mutationen), Erstnutzer-Test, security-Review | 1,0 |
| **Summe** | | **5,0** |

Voraussetzung: Migrationswarteschlange (eine Migration, nie parallel). Die Pakete Z2 bis Z4 hängen an Z1; Z3 kann parallel zu Z2 laufen (andere Dateien).

## 5. Erstnutzer-Kriterium (Vertrag 011 AC-18)

„Ein neuer Nutzer schafft: **Mitarbeiter meiner Halle einladen** in höchstens **X Schritten**, ohne Hilfe und ohne Sackgasse; der eingeladene Mitarbeiter kommt nach der Google-Anmeldung direkt auf „Meine Halle“.“ **X** entscheidet der Orchestrator; Vorschlag: **4** (Meine Halle öffnen, „Mitarbeiter“ wählen, E-Mail eintragen, „Einladen“). Der Test läuft mit einem frischen Agenten im Browser auf 390 und 1440 Pixel (Regel Erstnutzer-Test), mit Seed für eine Halle mit einem Zugang.

## 6. Offene Produktfragen (entscheidet der Orchestrator oder der Nutzer, nicht dieser Plan)

- **F1 Wer darf einladen und entfernen?** Nur Admin 1 (wie heute), jedes Mitglied der Halle, oder nur eine bestimmte Person je Halle (zum Beispiel die, die die Halle angefragt hat)?
- **F2 Rollen und Rechte je Mitarbeiter:** Haben alle Mitarbeiter dieselben Rechte (Anfragen beantworten, Buchungen und Durchlaufgeld sehen, Bewertungen beantworten, Kalender pflegen), oder gibt es Stufen (nur lesen)? Der heutige Code kennt nur „aktiver Zugang = alle Rechte“.
- **F3 Schutz der letzten Person:** Darf sich die letzte Person selbst entfernen? Wer kümmert sich dann (Admin 1)?
- **F4 Obergrenze** der Zugänge je Halle (Vorschlag 10) und der offenen Einladungen je Halle.
- **F5 Benachrichtigung:** Gehen Push und Mail an alle Mitarbeiter oder an einen „Ansprechpartner“? Heute: Push an den einen Zugang; Mail (AC-11) ist nicht gebaut.
- **F6 Altfeld `venues.manager_user_id`:** entfällt es mit dieser Umstellung?
- **F7 Beweisprotokoll:** Der Entscheider steht schon persönlich im Protokoll (`evidence_actor`); Rechtsfrage R3 (Anwalt) zur Speicherung gilt unverändert, jetzt für mehr Personen je Halle.
- **F8 Datenschutz der Einladungsadresse:** Bei Einladung durch die Halle steht die E-Mail eines Dritten im System, bevor er zugestimmt hat. Aufbewahrung wie bisher (Adresse wird beim Entzug, Ablauf und bei Konto-Löschung geleert); der Anwalt sollte den Ablauf kennen.
- **F9 Partner-Mappe:** Die Vertragsentwürfe für Hallen (`partner-mappe`, außerhalb des Repositorys) nennen den geteilten Zugang; der Text muss nach der Entscheidung angepasst werden (Rechtsfrage, nicht in diesem PR).
