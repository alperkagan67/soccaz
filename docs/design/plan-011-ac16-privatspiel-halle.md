# Plan 011 AC-16: Privatspiel an einer Halle mit Zugang

Code-Stand `origin/main` 40173872 · Verfasser: worker-3 (Plan, kein Code, keine Migration) · Status: Entwurf zur Freigabe

Anlass: Vertrag 011 verlangt für das **Privatspiel an einer Halle mit Zugang** einen Mindestvorlauf von 2 Stunden (AC-16) und eine Antwortfrist „Vorlauf minus 1 Stunde“ (AC-14). Beim Beleg von AC-14 hat sich gezeigt: Der Code kennt für das Privatspiel **keine Halle**. AC-14 ist deshalb nur auf der Ebene `startHallCheck` belegt, AC-16 ist nicht gebaut (Backlog-Vermerk, Vertrag 011 AC-14).

## 1. Befund (Code-Lage)

| Aussage | Beleg im Code |
|---|---|
| Das Privatspiel trägt die Halle als **Freitext**, nicht als Halle der Plattform. | `createPrivateGame` (`src/server/privategame.ts`): `venueText` (Pflichtfeld „Halle und Adresse“), `matches.venue_id` bleibt leer; Formular `PrivateGameForm.tsx` hat nur dieses Textfeld. |
| Es gibt für das Privatspiel **keine Hallenanfrage**. | `startHallCheck` wird nur aus der Terminwahl (`scheduling.ts`) gerufen, also nur für Teamspiele. Das Privatspiel legt `scheduling_open = false`, `veto_status = none` an. |
| Der Mindestvorlauf ist **eine Stunde für alle**. | `assertMinLead` (`min-lead.ts`), aus `createPrivateGame`. Die 2-Stunden-Regel für Hallen mit Zugang gibt es nirgends. |
| Zahlung und Bereit-Sperre kennen den Hallen-Zustand schon. | `payAndReadyPossible` (`wallet.ts`): bei `veto_status = halls` oder `running` ist Zahlen und Bereit gesperrt. Der Frist-Job (`closeLobbiesAtDeadline`) sagt seit H5 Spiele mit offener Hallenanfrage ohne Zusage ab. |
| Zusage, Ablehnung, Ablauf und Beweisprotokoll sind fertig und gelten je Spiel. | `answerHallRequest`, `settleHallCheck`, `booking_evidence`. Beim Ablauf ohne freie Halle setzt `settleHallCheck` die **Terminwahl** wieder auf (`scheduling_open = true`); das Privatspiel hat diesen Weg nicht. |

Folge: AC-14 (Frist bei kurzem Vorlauf) und AC-16 sind für das Privatspiel erst prüfbar, wenn das Privatspiel eine Halle der Plattform wählen kann und eine Hallenanfrage bekommt. Teamspiele haben mindestens 24 Stunden Vorlauf (Vertrag 008) und erreichen den Bereich unter 13 Stunden nie.

## 2. Vorschlag

**Hallenwahl im Formular „Privatspiel anlegen“ (freiwillig).** Der Veranstalter kann statt Freitext eine freigegebene Halle der Plattform in seiner Stadt wählen (Auswahl mit Suche, nur `active` und `approval_status = approved`). Freitext bleibt möglich (Hallen ohne Plattform-Eintrag, wie bisher; dann gilt weiter 1 Stunde Vorlauf und keine Anfrage).

| Fall | Verhalten |
|---|---|
| Halle der Plattform **ohne** Zugang (`unmanaged`) | Wie bisher: Mindestvorlauf 1 Stunde, keine Antwort nötig; die Halle wird als Ort eingetragen (`venue_id`). |
| Halle **mit** Zugang | **AC-16:** Mindestvorlauf 2 Stunden, sonst Fehlermeldung mit dem Grund. Nach dem Anlegen entsteht **eine Anfrage nur an diese Halle** (`startHallCheck` mit eingeschränktem Pool), Frist nach AC-14 (`hallReplyDeadline`), `veto_status = halls`. |
| Zusage | `venue_id` und Ort stehen, der Pool fällt weg (kein Veto bei nur einer Halle), Zahlen und Bereit werden frei (bestehender Weg `payAndReadyPossible`). |
| Absage oder Ablauf | Das Privatspiel bleibt offen, **kein Terminwahl-Verfahren** wie beim Teamspiel: Der Veranstalter bekommt die Mitteilung „Halle nicht frei“ und ändert **Halle oder Termin** in einer Aktion (siehe Offene Fragen 1). „Bereit“ und Bestätigungen werden wie bei AC-15 zurückgesetzt, solange kein Geld gebunden ist. |

AC-14 selbst (Frist = Vorlauf minus 1 Stunde, mindestens 1 Stunde, spätestens 1 Stunde vor Anstoß) ist in `hallReplyDeadline` schon umgesetzt und mit Tests belegt; neu ist nur die Anbindung für das Privatspiel. Bei genau 2 Stunden Vorlauf bleibt 1 Stunde Antwortfenster.

## 3. Rechte und Zahlungsnähe

- **Rechte:** Nur der Veranstalter (Admin des Heim-Teams) wählt Halle und Termin und ändert sie; die Antwort der Halle bleibt Sache der Zugangsinhaber (`hasVenueAccess`, unverändert). Der Veranstalter sieht, welche Halle angefragt ist und ob geantwortet wurde, aber nie die Namen der Zugangsinhaber.
- **Zahlungsnähe:** Die Änderung sitzt an `createPrivateGame` und an der Umstellung nach Absage. Nach einer Absage darf nichts umgestellt werden, wenn schon Geld gebunden ist (Abbuchungszeilen, Altgeld, fixierter Anteil); dann bleibt es bei der heutigen Sperre. Der Preis wird erst nach der Zusage wieder angezeigt (kein Anteil vor der Zusage, wie bei AC-15). Bestehende Zweige von `scheduled.ts` und `wallet.ts` bleiben unverändert (nur additiv). Pflicht: security-reviewer, frische Abnahme, zwei grüne CI-Läufe auf verschiedenen SHAs, Audit-Eintrag.
- **Datenschutz:** Die gewählte Halle ist ein öffentlicher Plattform-Eintrag; es werden keine neuen personenbezogenen Daten gespeichert. Freitext bleibt wie bisher.

## 4. Dateien (Code-Phase, nach Freigabe; keine Migration, `matches.venue_id` gibt es schon)

| Datei | Änderung |
|---|---|
| `src/server/privategame.ts` | Eingabe `venueId` (optional); Prüfung Halle aktiv und freigegeben; Mindestvorlauf 2 Stunden bei Zugang; nach dem Anlegen `startHallCheck` (eingeschränkter Pool) |
| `src/server/veto.ts` | `startHallCheck` mit optionalem Pool (nur die gewählte Halle); `settleHallCheck`: Zweig „keine Halle frei“ für das Privatspiel (keine Terminwahl, Mitteilung an den Veranstalter) |
| `src/server/privategame-actions.ts` | Formularwert `venueId` lesen und prüfen (`isUuid`) |
| `src/app/app/privatspiel/neu/PrivateGameForm.tsx` | Hallenauswahl neben dem Freitext, Hinweis „Diese Halle muss zusagen, plane mindestens 2 Stunden ein“ |
| `src/app/lobby/[id]/` (Anzeige) | Status „Halle angefragt / zugesagt / nicht frei“ mit nächstem Schritt (nach dem Merge der Lobby-Pause, Backlog 348) |
| `src/server/min-lead.ts` | Hilfsfunktion für den Mindestvorlauf je Halle (eine Quelle) |
| `docs/contracts/011-hallen-dashboard.md` | Check-Spalte AC-14 und AC-16, Vermerk entfällt |
| Tests | s. Abschnitt 5 |

## 5. Tests

- **Integration (`hallen-dashboard.test.ts`, neuer Block AC-16):** Halle mit Zugang und 90 Minuten Vorlauf: abgelehnt mit klarer Meldung; genau 2 Stunden: angenommen, Anfrage nur an die gewählte Halle, Frist = 1 Stunde; 5 Stunden: Frist = 4 Stunden; 13 und mehr Stunden: 12 Stunden. Halle ohne Zugang und Freitext: weiter ab 1 Stunde, keine Anfrage. Teamspiel unverändert (24 Stunden).
- **Gesamtweg AC-14 mit Privatspiel:** Anlegen, Zusage → Bereit/Zahlen frei; Ablauf ohne Antwort → Veranstalter benachrichtigt, Beweisprotokoll „nicht reagiert“, keine Geldbewegung; danach Antwort abgelehnt (`late`).
- **Frist-Job:** Privatspiel mit offener Anfrage ohne Zusage zur Frist abgesagt, Karte unbelastet (bestehender Zweig aus H5, Test für das Privatspiel).
- **Neuwahl:** Halle oder Termin ändern nach Absage: neue Anfrage, „Bereit“ zurückgesetzt; mit Geld gebunden: keine Umstellung.
- **Rechte:** Fremder Nutzer kann Halle und Termin eines fremden Privatspiels nicht ändern; Eingabe mit nicht freigegebener oder inaktiver Halle wird abgewiesen.
- **E2E:** Formular mit Hallenauswahl (390 und 1440 Pixel), Meldung bei zu kurzem Vorlauf.
- **Mutationen** für die neue Vorlauf-Bedingung, die Pool-Einschränkung und den Sperrzweig bei gebundenem Geld.

## 6. Aufwand (Task-Tage, ohne Termine)

| Teil | Tage |
|---|---|
| Server: Hallenwahl, 2-Stunden-Regel, Anfrage, Neuwahl | 1,5 |
| Formular und Lobby-Anzeige | 1,0 |
| Tests (Integration, E2E, Mutationen) | 1,0 |
| Reviews, Erstnutzer-Test, Audit-Eintrag | 0,5 |
| **Summe** | **4,0** |

## 7. Erstnutzer-Kriterium (Vertrag 011, neue Zeile AC-19)

Ein neuer Veranstalter schafft: **Privatspiel an einer Halle mit Zugang anlegen, die Antwort der Halle abwarten und nach einer Absage Halle oder Termin neu wählen** in höchstens 6 Aktionen ab „Privatspiel anlegen“, ohne Hilfe und ohne Sackgasse. Er versteht an jeder Stelle, ob die Halle noch antworten muss, und weiß nach einer Absage, was der nächste Schritt ist. Prüfung: Erstnutzer-Test (frischer Agent, 390 und 1440 Pixel).

## 8. Offene Fragen (Orchestrator)

1. **Neuwahl nach Absage beim Privatspiel:** Ein eigener Ablauf „Halle oder Termin ändern“ (Vorschlag, eine Aktion für den Veranstalter, kein Abstimmen) oder die Terminwahl der Teamspiele wiederverwenden? Die Wiederverwendung wäre größer, weil das Privatspiel keine zwei echten Teams hat (Rot und Blau haben denselben Admin).
2. **Hallenwahl Pflicht oder freiwillig?** Vorschlag: freiwillig, damit Hallen ohne Plattform-Eintrag weiter gehen. Pflicht würde den Freitext abschaffen und Privatspiele an unbekannten Hallen ausschließen.
3. **Freie Spiele (Zahlungen AUS):** Soll die Zusage der Halle auch dann nötig sein? Vorschlag: ja, weil sonst die Halle nicht erfährt, dass jemand sie nutzen will; der Frist-Job bleibt für kostenlose Spiele unverändert.
4. **Mindestvorlauf 2 Stunden:** Gilt er auch, wenn die Halle zwar Zugang hat, aber zur Uhrzeit laut Hallen-Kalender (K5) ohnehin offen und frei ist? Vorschlag: ja, die Zusage bleibt Pflicht (der Kalender ersetzt keine Zusage).
