# Richtungs-Entwurf: F „Spielerkarte“ mit Schritt-für-Schritt

Status: **ENTWURF zur Entscheidung durch den Orchestrator.** Keine Prototypen, keine Referenzbilder. Die Regeln stehen in `DESIGN.md`; hier stehen Begründung, Anwendung auf die Musterseite und die offenen Entscheidungen.

## Grundlage

- **Richtung F** ist vom Nutzer freigegeben (Vertrag 013 Version 3, G1 2026-11-23): dunkle Grundfläche, eine Leuchtfarbe (Orange), Teamfarbe als zweiter Akzent, Spieler- und Teamkarten, ruhige Bewegung. Farben, Schriften, Stufen und Bewegung bleiben unverändert.
- **R1 Schritt für Schritt** (Nutzerentscheid): jeder Ablauf ein geführter Assistent. **R2 Erstnutzer-Test:** auf jeder Seite ein klarer nächster Schritt.

## Gestaltungsidee für Abläufe

Karten und Teamfarben tragen das Fan-Gefühl auf Ansichten, die man **anschaut** (Start, „Mein Bereich“, Karten, Ergebnisse). Abläufe, in denen man etwas **erledigt**, sind still: keine Kartensilhouette um Formulare, kein Glow, keine Stufenfarben. Die Leuchtfarbe markiert dort nur den einen Knopf, der weiterführt.

## Stand im Code

- `DESIGN.md` enthält die Tokens der Richtung F als Entwurf; `src/app/globals.css` hat noch die Werte der Richtung E.
- Vorhanden: `Assistent` (zwei Abläufe nutzen ihn), `Button`, `PageShell`, `StateMessage`, `StatusBadge`, `ConfirmDialog`, `Form`; Karten-Bausteine aus M2c.

## Musterseite „Turnier anlegen“

| Schritt | Frage | Vorbelegt oder berechnet | Hinweis |
|---|---|---|---|
| 1 Wann | Wann beginnt das Turnier? | Anmeldeschluss 4 Tage vorher, änderbar | Regeln prüft weiter der Server |
| 2 Wo | Wo wird gespielt? | Stadt aus dem Profil | **Zwischenstand, sichtbar ausgewiesen:** freie Plätze werden nicht geprüft |
| 3 Teams | Wie viele Teams? | 8 Teams, Spielzeit 15 Minuten, Standardpuffer; Plandauer und Hallenzeit berechnet | **Nur K.-o.-System**, als Angabe gezeigt, nicht als Auswahl |
| 4 Prüfen | Stimmt alles? | Zusammenfassung, privat vorausgewählt | Knopf „Turnier anlegen“, danach „Link teilen“ |

Name des Turniers: im ersten Schritt zusammen mit dem Termin (höchstens drei Eingaben je Schritt). Ein Turnier mit Preis braucht zusätzlich den Hallenpreis in Schritt 2.

## Offene Entscheidungen (Orchestrator)

1. **Farben der Musterseite:** Bis `globals.css` auf F umgestellt ist, erscheint die Musterseite in den Farben der Richtung E. Empfehlung: so bauen (Anordnung und Verhalten zuerst, Farben kommen später über die Tokens), nichts doppelt einfärben. Die Umstellung auf F ist eigene Arbeit (M2c) und in den bisherigen Paketen der Musterseite **nicht** enthalten.
2. **Kein Glow und keine Kartenform in Abläufen** (oben „Gestaltungsidee“). Empfehlung: ja.
3. **Höchstens drei Eingaben je Schritt.** Empfehlung: ja; Ausnahmen begründen.
4. **Zurück-Taste des Browsers:** geht einen Schritt zurück (Vertrag 013 erlaubt Zustand oder `?schritt=`). Empfehlung: ja, als Teil der Baustein-Erweiterung.
5. **Anmeldeschluss vorschlagen** auch bei Turnieren mit Preis, passend zu den Server-Regeln. Empfehlung: ja.

## Nicht Teil dieses Entwurfs

Neue Farben oder Schriften, Änderungen an Karten und Bewegung, weitere Turniermodi, Anzeige freier Plätze, Umsetzung im Code.
