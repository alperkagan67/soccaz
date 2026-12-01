# Richtungs-Entwurf: F „Spielerkarte“ mit Schritt-für-Schritt

Status: **ENTWURF; die sechs Punkte unten sind entschieden.** Keine Prototypen, keine Referenzbilder. Die Regeln stehen in `DESIGN.md`; hier stehen Begründung, Anwendung auf die Musterseite, die Entscheide und der Mehraufwand.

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

| Schritt | Eingaben (höchstens drei) | Vorbelegt oder berechnet | Hinweis |
|---|---|---|---|
| 1 Wann | Name, Beginn, Anmeldeschluss | Anmeldeschluss 4 Tage vor Beginn, änderbar | Beginnt das Turnier in weniger als 4 Tagen, bleibt das Feld leer; dann steht darunter, was gilt. Regeln prüft der Server |
| 2 Wo | Stadt, Partnerhalle, Spielort | Stadt aus dem Profil; Spielort bei gewählter Partnerhalle leer lassen (der Server übernimmt Name und Adresse) | Partnerhalle nur bei eingeschalteter Kartenzahlung, dann Pflicht, sobald das Turnier etwas kostet. **Zwischenstand, sichtbar ausgewiesen:** freie Plätze werden nicht geprüft |
| 3 Teams und Spiele | Anzahl Teams, Spielzeit, Puffer | 8 Teams, 15 Minuten, Standardpuffer; Plandauer wird angezeigt | **Nur K.-o.-System**, als Angabe gezeigt, nicht als Auswahl |
| 4 Hallenzeit | Hallenzeit, Hallenpreis pro Stunde (nur Turnier mit Preis) | Hallenzeit aus der Plandauer vorbelegt, auf 15 Minuten aufgerundet, mindestens 30 Minuten, änderbar. Sobald ein Preis anfällt, steht die Preisfolge direkt am Feld (Stundenpreis mal Hallenzeit = Hallenkosten) | Ist die Hallenzeit kürzer als die Plandauer, warnt die bestehende Fensterwarnung (kein Sperrgrund). Server: 30 bis 720 Minuten in 15-Minuten-Schritten |
| 5 Prüfen | Öffentlich zeigen (ja oder nein) | Zusammenfassung mit „Ändern“ je Angabe; privat vorausgewählt | Knopf „Turnier anlegen“, danach „Link teilen“ |

Ein kostenloses Turnier hat in Schritt 4 nur die Hallenzeit.

**Hinweise für den Bau:**
- Der Vorschlag für die Hallenzeit hat auch eine Obergrenze von 720 Minuten; ist der Plan länger, wird 720 vorgeschlagen und die Warnung gezeigt.
- Der Serverfehler „Bitte wähle eine Partnerhalle.“ trägt heute kein Feld. Er muss dem Feld `venueId` zugeordnet werden, damit der Assistent zu Schritt 2 springt.

## Entschieden

1. **Farben der Musterseite: Richtung F**, nicht E. Die F-Werte gelten nur lokal auf der Musterseite hinter dem Schalter; `globals.css` und damit die laufende App bleiben unverändert. Kopfzeile und Navigation um die Musterseite herum behalten deshalb die Farben der Richtung E.
2. **Kein Glow und keine Kartenform in Abläufen**; Zusammenfassung bzw. Veröffentlichen darf die Spielerkarten-Anmutung zeigen.
3. **Höchstens drei Eingaben je Schritt.**
4. **Zurück im Browser = ein Schritt zurück.**
5. **Anmeldeschluss-Vorschlag auch bei Turnieren mit Preis**; die Regeln des Servers bleiben unverändert.
6. **Hallenzeit:** aus der Plandauer vorbelegt, änderbar; Warnung, wenn sie kürzer als die Plandauer ist; Preisfolge direkt am Feld, sobald ein Preis anfällt.

## Mehraufwand für F nur auf der Musterseite

Etwa **1,25 Task-Tage** (Schätzung): F-Werte für Dunkel und Hell auf den Seitenbereich begrenzen (die Variablennamen in `globals.css` sind dieselben), Knöpfe, Felder, Status und Fokus darin prüfen (heute nutzen `:focus-visible` und `.field:focus` die Leuchtfarbe; im Seitenbereich gilt `--focus`), Karten-Anmutung der Zusammenfassung, Test gegen die Werte in `DESIGN.md`, Kontrastmessung und Bilder (390 und 1280 px, hell und dunkel).

## Nicht Teil dieses Entwurfs

Neue Farben oder Schriften, Umstellung der laufenden App auf F, Änderungen an Karten und Bewegung, weitere Turniermodi, Anzeige freier Plätze, Umsetzung im Code.
