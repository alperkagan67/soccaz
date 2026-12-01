# Richtungs-Entwurf: F „Spielerkarte“ mit Schritt-für-Schritt

Status: **ENTWURF; die Punkte unter „Entschieden“ gelten, die offenen Fragen nicht.** Keine Prototypen, keine Referenzbilder. Die Regeln stehen in `DESIGN.md`; hier stehen Begründung, Anwendung auf die Musterseite, die Entscheide und der Mehraufwand.

## Grundlage

- **Richtung F** ist vom Nutzer freigegeben (Vertrag 013 Version 3, G1 2026-11-23): dunkle Grundfläche, eine Leuchtfarbe (Orange), Teamfarbe als zweiter Akzent, Spieler- und Teamkarten, ruhige Bewegung. Farben, Schriften, Stufen und Bewegung bleiben unverändert.
- **R1 Schritt für Schritt** (Nutzerentscheid): jeder Ablauf ein geführter Assistent. **R2 Erstnutzer-Test:** auf jeder Seite ein klarer nächster Schritt.

## Gestaltungsidee für Abläufe

Karten und Teamfarben tragen das Fan-Gefühl auf Ansichten, die man **anschaut** (Start, „Mein Bereich“, Karten, Ergebnisse). Abläufe, in denen man etwas **erledigt**, sind still: keine Kartensilhouette um Eingaben, kein Glow, keine Stufenfarben. Die Leuchtfarbe markiert dort nur den einen Knopf, der weiterführt. **Ausnahme:** Zusammenfassung bzw. Veröffentlichen darf die Anmutung der Spielerkarte zeigen, als Moment, in dem das Ergebnis sichtbar wird.

## Stand im Code

- `DESIGN.md` enthält die Tokens der Richtung F als Entwurf; `src/app/globals.css` hat noch die Werte der Richtung E und bleibt für die laufende App so.
- Vorhanden: `Assistent` (zwei Abläufe nutzen ihn), `Button`, `PageShell`, `StateMessage`, `StatusBadge`, `ConfirmDialog`, `Form`; Karten-Bausteine aus M2c.

## Musterseite „Turnier anlegen“

**Adresse und Schalter (Vorschlag):** dieselbe Adresse `/app/turniere/neu` (Vertrag 013 AC-5, keine neue URL). Schalter `TURNIER_ASSISTENT`: nur der Wert `1` schaltet ein, Standard AUS; ausgeschaltet bleibt das heutige Formular unverändert.

**Neue Reihenfolge (Nutzerentscheid):** Teams, Stadt, Halle, Zeit. Jede Antwort grenzt die nächste Frage ein; gezeigt wird nur, was möglich ist (Grundregel in `DESIGN.md`).

| Schritt | Eingaben (höchstens drei) | Grenzt ein | Gezeigt und berechnet |
|---|---|---|---|
| 1 Teams | Anzahl Teams; Spielzeit und Puffer vorbelegt, änderbar | benötigte Dauer und Plätze | Plandauer, Zahl der Spiele; **nur K.-o.-System**, als Angabe, nicht als Auswahl |
| 2 Wo | Stadt (aus dem Profil vorbelegt) | die Hallen | nur Städte mit mindestens einer passenden Halle |
| 3 Halle | eine Halle aus der Liste | die Zeiten und den Preis | nur aktive, freigegebene Partnerhallen der Stadt mit genug Plätzen und eigenen Preisen; je Halle Preis für 60 und 90 Minuten |
| 4 Wann | Tag, Startzeit, Hallenzeit | den Anmeldeschluss | nur freie Startzeiten für diese Dauer; Ausgebuchtes erscheint nicht. Hallenzeit aus der Plandauer vorbelegt (auf 15 Minuten aufgerundet, 30 bis 720), änderbar; Warnung, wenn kürzer als die Plandauer; Preisfolge direkt am Feld, sobald ein Preis anfällt |
| 5 Prüfen | Name, Anmeldeschluss, öffentlich zeigen | | Anmeldeschluss 4 Tage vor Beginn vorgeschlagen (liegt der Beginn näher, bleibt das Feld leer mit Erklärung); Zusammenfassung mit „Ändern“ je Angabe; Knopf „Turnier anlegen“, danach „Link teilen“ |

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
| Sperrzeiten (011 AC-12) | **fehlt** (keine Tabelle; im Hallen-Plan als H6) |
| Öffnungszeiten | **fehlen und sind nirgends geplant**: ohne sie weiß das System nicht, welche Startzeiten es anbieten darf |
| Buchungen außerhalb von Soccaz | unbekannt; das muss auf der Seite stehen |
| Baustein Assistent | kann keine Serverdaten zwischen Schritten nachladen und keine abhängigen Antworten verwerfen |

## Offene Fragen (mit Empfehlung)

1. **Turnierpreis aus den Hallenpreisen:** Empfehlung: den 60-Minuten-Preis der Halle als Stundenpreis nehmen, Rechnung wie heute (mal Hallenzeit, nicht mal Plätze, denn der Preis gilt je Termin).
2. **Hallen ohne eigenen Preis oder ohne Platzzahl:** Empfehlung: nicht anzeigen, bis die Angabe da ist.
3. **Angebotene Uhrzeiten ohne Öffnungszeiten:** Empfehlung: Öffnungszeiten als eigene Angabe der Halle einführen; bis dahin ein sichtbarer Zwischenstand.
4. **Halle, die nicht bei Soccaz ist:** Empfehlung: im Schritt „Halle“ „Meine Halle ist nicht dabei“ mit Freitext anbieten, sonst kann dort niemand ein Turnier anlegen; ohne Verfügbarkeitsprüfung, mit Hinweis.
5. **Hallenliste bei ausgeschalteter Kartenzahlung:** Empfehlung: ebenfalls zeigen.

## Entschieden

1. **Farben der Musterseite: Richtung F**, nicht E. Die F-Werte gelten nur lokal auf der Musterseite hinter dem Schalter; `globals.css` und damit die laufende App bleiben unverändert. Kopfzeile und Navigation um die Musterseite herum behalten deshalb die Farben der Richtung E.
2. **Kein Glow und keine Kartenform in Abläufen**; Zusammenfassung bzw. Veröffentlichen darf die Spielerkarten-Anmutung zeigen.
3. **Höchstens drei Eingaben je Schritt.**
4. **Zurück im Browser = ein Schritt zurück.**
5. **Anmeldeschluss-Vorschlag auch bei Turnieren mit Preis**; die Regeln des Servers bleiben unverändert.
6. **Hallenzeit:** aus der Plandauer vorbelegt, änderbar; Warnung, wenn sie kürzer als die Plandauer ist; Preisfolge direkt am Feld, sobald ein Preis anfällt.
7. **Reihenfolge der Musterseite:** Teams, Stadt, Halle mit Preisen für 60 und 90 Minuten, dann die Zeit.
8. **Grundregel für alle Abläufe:** jede Antwort grenzt die nächste ein; gezeigt wird nur, was wirklich möglich ist.

## Mehraufwand für F nur auf der Musterseite

Etwa **1,25 Task-Tage** (Schätzung): F-Werte für Dunkel und Hell auf den Seitenbereich begrenzen (die Variablennamen in `globals.css` sind dieselben), Knöpfe, Felder, Status und Fokus darin prüfen (heute nutzen `:focus-visible` und `.field:focus` die Leuchtfarbe; im Seitenbereich gilt `--focus`), Karten-Anmutung der Zusammenfassung, Test gegen die Werte in `DESIGN.md`, Kontrastmessung und Bilder (390 und 1280 px, hell und dunkel).

## Nicht Teil dieses Entwurfs

Neue Farben oder Schriften, Umstellung der laufenden App auf F, Änderungen an Karten und Bewegung, weitere Turniermodi, Umsetzung im Code.
