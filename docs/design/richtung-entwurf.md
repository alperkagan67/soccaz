# Richtungs-Entwurf: F „Spielerkarte“ mit Schritt-für-Schritt

Status: **ENTWURF.** Die Musterseite wird gebaut (der Bauauftrag ersetzt die vorherige Struktur-Abnahme); offen ist, was unter „Offen“ steht. Keine Prototypen, keine Referenzbilder. Die Regeln stehen in `DESIGN.md`; hier stehen Begründung, Anwendung auf die Musterseite, was am Code fehlt und die Entscheide.

## Grundlage

- **Richtung F** ist vom Nutzer freigegeben (Vertrag 013 Version 3, G1 2026-11-23): dunkle Grundfläche, eine Leuchtfarbe (Orange), Teamfarbe als zweiter Akzent, Spieler- und Teamkarten, ruhige Bewegung. Farben, Schriften, Stufen und Bewegung bleiben unverändert.
- **R1 Schritt für Schritt** (Nutzerentscheid): jeder Ablauf ein geführter Assistent. **R2 Erstnutzer-Test:** auf jeder Seite ein klarer nächster Schritt.

## Gestaltungsidee für Abläufe

Karten und Teamfarben tragen das Fan-Gefühl auf Ansichten, die man **anschaut** (Start, „Mein Bereich“, Karten, Ergebnisse). Abläufe, in denen man etwas **erledigt**, sind still: keine Kartensilhouette um Eingaben, kein Glow, keine Stufenfarben. Die Leuchtfarbe markiert dort nur den einen Knopf, der weiterführt. **Ausnahme:** Zusammenfassung bzw. Veröffentlichen darf die Anmutung der Spielerkarte zeigen, als Moment, in dem das Ergebnis sichtbar wird.

## Stand im Code

- `DESIGN.md` enthält die Tokens der Richtung F als Entwurf; `src/app/globals.css` hat die Werte der Richtung E. Die Musterseite nutzt zunächst diese vorhandenen Farben und Bausteine.
- Vorhanden: `Assistent` (zwei Abläufe nutzen ihn), `Button`, `PageShell`, `StateMessage`, `StatusBadge`, `ConfirmDialog`, `Form`; Karten-Bausteine aus M2c.

## Musterseite „Turnier anlegen“

**Adresse und Schalter (Vorschlag):** dieselbe Adresse `/app/turniere/neu` (Vertrag 013 AC-5, keine neue URL). Schalter `TURNIER_ASSISTENT`: nur der Wert `1` schaltet ein, Standard AUS; ausgeschaltet bleibt das heutige Formular unverändert.

**Neue Reihenfolge (Nutzerentscheid):** Teams, Stadt, Halle, Zeit. Jede Antwort grenzt die nächste Frage ein; gezeigt wird nur, was möglich ist (Grundregel in `DESIGN.md`).

| Schritt | Eingaben (höchstens drei) | Grenzt ein | Gezeigt und berechnet |
|---|---|---|---|
| 1 Teams | Anzahl Teams; Spielzeit und Puffer vorbelegt, änderbar | benötigte Dauer und Plätze | Plandauer, Zahl der Spiele; **nur K.-o.-System**, als Angabe, nicht als Auswahl |
| 2 Wo | Stadt (aus dem Profil vorbelegt) | die Hallen | **alle** Städte wählbar, weil mit eigener Halle jede möglich ist |
| 3 Halle | eine Halle aus der Liste oder „Meine Halle ist nicht dabei“ mit Freitext | die Zeiten und den Preis | aktive, freigegebene Partnerhallen der Stadt mit eigenem Preis und mindestens zwei Plätzen; je Halle der Preis für 60 und 90 Minuten (`price_rules.price_cents`). Gibt es in der Stadt keine, steht das da und es bleibt die eigene Halle |
| 4 Wann | **Hallenzeit zuerst**, dann Tag und Startzeit | den Anmeldeschluss | Hallenzeit aus der Plandauer vorbelegt (auf 15 Minuten aufgerundet, 30 bis 720), änderbar; Warnung, wenn kürzer als die Plandauer. Startzeiten gelten für diese Dauer; bis Kalender und Öffnungszeiten da sind, ungefiltert und als Zwischenstand ausgewiesen |
| 5 Prüfen | Name, Anmeldeschluss, öffentlich zeigen | | Anmeldeschluss 4 Tage vor Beginn vorgeschlagen (liegt der Beginn näher, bleibt das Feld leer mit Erklärung); Zusammenfassung mit „Ändern“ je Angabe; Knopf „Turnier anlegen“, danach „Link teilen“ |

**Preis.** Angezeigt wird: 60-Minuten-Preis der Halle mal Hallenzeit. Eingetippt wird nichts. Der Browser sendet nur die Kennung der Halle; der **Server** liest den 60-Minuten-Preis selbst und gibt ihn an die bestehende Rechnung. Die Regeln des Servers bleiben unverändert. Das heutige Formular mit selbst eingetipptem Preis bleibt unverändert.

| Zahlungen | Halle | Preis des Turniers |
|---|---|---|
| AUS | jede | kostenlos (0), keine Preise sichtbar |
| AN | Partnerhalle aus der Liste | 60-Minuten-Preis der Halle mal Hallenzeit; **ein kostenloses Turnier ist mit einer Partnerhalle nicht möglich**, das steht schon bei der Hallenauswahl |
| AN, ohne Kartenzahlung | eigene Halle | Standardpreis mal Hallenzeit |
| AN, mit Kartenzahlung | eigene Halle | **0**: die Aktion des Assistenten setzt ihn selbst, sonst lehnte der Server mit „Bitte wähle eine Partnerhalle“ ab |

**Eigene Halle.** Bei eingeschalteter Kartenzahlung verlangt der Server für ein Turnier mit Hallenkosten eine Partnerhalle (Freitext nur ohne Kosten). Der Assistent lässt darum keine Sackgasse am Ende entstehen: Die Option „Meine Halle ist nicht dabei“ sagt schon in der Hallenauswahl, dass dann nur ein Turnier ohne Hallenkosten möglich ist, die Zusammenfassung nennt es noch einmal, und die Aktion setzt den Preis dann auf 0. Wer die Halle über die App bezahlen will, wählt eine Halle aus der Liste.

**Ausgeblendete Hallen.** Hallen ohne eigenen Preis oder ohne Platzzahl (oder mit nur einem Platz, weil der Spielplan zwei braucht) erscheinen nicht; ein Plattform-Admin sieht, welche und warum. Die Hallenliste erscheint auch bei ausgeschalteter Kartenzahlung.

Ändert jemand eine frühere Antwort, werden Halle und Zeit verworfen, soweit sie nicht mehr passen, und der Schritt sagt das. Beim Anlegen prüft der Server die Halle und die Zeit erneut.

**Hinweise für den Bau:**
- Der Vorschlag für die Hallenzeit hat eine Obergrenze von 720 Minuten; ist der Plan länger, wird 720 vorgeschlagen und die Warnung gezeigt.
- Der Serverfehler „Bitte wähle eine Partnerhalle.“ trägt heute kein Feld. Er muss dem Feld `venueId` zugeordnet werden, damit der Assistent zum Schritt „Halle“ springt.

## Was es dafür heute gibt und was fehlt

Am Code geprüft (Stand `origin/main` beim Schreiben):

| Baustein | Stand |
|---|---|
| Plandauer aus Teams, Spielzeit, Puffer | vorhanden (`src/lib/tournament.ts`, `planMinutesForTeams`); die Plätze sind dort fest zwei (`COURTS`) |
| Platzzahl der Halle | Spalte `venues.court_count`, bei Altbestand und Import leer |
| Hallen einer Stadt | `venues.city`, aktiv, freigegeben, Partner; die vorhandene Liste liefert nur bei eingeschalteter Kartenzahlung (`listPartnerVenueOptions`) |
| Preise 60 und 90 Minuten | `price_rules` je Halle und Dauer (Hallen-Anfrage und Admin schreiben sie). **Nicht je Platz.** Hallen ohne eigene Regel fallen auf den Standardpreis zurück |
| Preis eines Turniers | der Server rechnet Stundenpreis mal Hallenzeit (`createTournament`), **nicht** aus den 60/90-Preisen |
| Belegung durch Soccaz | ableitbar aus Spielen (`matches.venue_id`, Beginn, Dauer), Turnieren und offenen Hallen-Anfragen; **keine Abfrage dafür vorhanden** |
| Sperrzeiten (Vertrag 011, AC-12: Kalender, Meilenstein M4) | **fehlt** (keine Tabelle) |
| Öffnungszeiten | **fehlen und sind nirgends geplant**: ohne sie weiß das System nicht, welche Startzeiten es anbieten darf |
| Buchungen außerhalb von Soccaz | unbekannt; das muss auf der Seite stehen |
| Baustein Assistent | kann keine Serverdaten zwischen Schritten nachladen und keine abhängigen Antworten verwerfen |

## Offen

- **Öffnungszeiten:** ohne sie lassen sich keine Startzeiten vorfiltern. Empfehlung: als eigene Angabe der Halle einführen. Bis dahin Zwischenstand.
- **Verfügbarkeit:** die lesende Abfrage kommt aus dem Hallenbereich; bis dahin ist die Zeit ungefiltert.

## Entschieden

1. **Farben:** zunächst die vorhandenen Farben und Bausteine; die Farben der Richtung F kommen später (der frühere Entscheid, sie nur auf der Musterseite zu verwenden, ist aufgehoben).
2. **Kein Glow und keine Kartenform in Abläufen**; die Spielerkarten-Anmutung der Zusammenfassung kommt mit dem Look.
3. **Höchstens drei Eingaben je Schritt.**
4. **Zurück im Browser = ein Schritt zurück.**
5. **Anmeldeschluss-Vorschlag auch bei Turnieren mit Preis**; die Regeln des Servers bleiben unverändert.
6. **Hallenzeit:** aus der Plandauer vorbelegt, änderbar; Warnung, wenn sie kürzer als die Plandauer ist; Preisfolge direkt am Feld, sobald ein Preis anfällt.
7. **Reihenfolge der Musterseite:** Teams, Stadt, Halle mit Preisen für 60 und 90 Minuten, dann die Zeit.
8. **Grundregel für alle Abläufe:** jede Antwort grenzt die nächste ein; gezeigt wird nur, was wirklich möglich ist.
9. **Turnierpreis:** 60-Minuten-Preis der Halle mal Hallenzeit, vom Server gelesen.
10. **Hallen ohne Preis oder Platzzahl** werden ausgeblendet; der Admin sieht, welche.
11. **„Meine Halle ist nicht dabei“** wird angeboten.
12. **Hallenliste auch ohne Kartenzahlung.**

## Nicht Teil dieses Entwurfs

Neue Farben oder Schriften, Umstellung der laufenden App auf F, Änderungen an Karten und Bewegung, weitere Turniermodi, Umsetzung im Code.
