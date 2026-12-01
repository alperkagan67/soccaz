# Richtungs-Entwurf: F „Spielerkarte“ mit Schritt-für-Schritt

Status: **ENTWURF; die fünf Punkte unten sind entschieden.** Keine Prototypen, keine Referenzbilder. Die Regeln stehen in `DESIGN.md`; hier stehen Begründung, Anwendung auf die Musterseite, die Entscheide und der Mehraufwand.

## Grundlage

- **Richtung F** ist vom Nutzer freigegeben (Vertrag 013 Version 3, G1 2026-11-23): dunkle Grundfläche, eine Leuchtfarbe (Orange), Teamfarbe als zweiter Akzent, Spieler- und Teamkarten, ruhige Bewegung. Farben, Schriften, Stufen und Bewegung bleiben unverändert.
- **R1 Schritt für Schritt** (Nutzerentscheid): jeder Ablauf ein geführter Assistent. **R2 Erstnutzer-Test:** auf jeder Seite ein klarer nächster Schritt.

## Gestaltungsidee für Abläufe

Karten und Teamfarben tragen das Fan-Gefühl auf Ansichten, die man **anschaut** (Start, „Mein Bereich“, Karten, Ergebnisse). Abläufe, in denen man etwas **erledigt**, sind still: keine Kartensilhouette um Eingaben, kein Glow, keine Stufenfarben. Die Leuchtfarbe markiert dort nur den einen Knopf, der weiterführt. **Ausnahme:** Zusammenfassung bzw. Veröffentlichen darf die Anmutung der Spielerkarte zeigen, als Moment, in dem das Ergebnis sichtbar wird.

## Stand im Code

- `DESIGN.md` enthält die Tokens der Richtung F als Entwurf; `src/app/globals.css` hat noch die Werte der Richtung E und bleibt für die laufende App so.
- Vorhanden: `Assistent` (zwei Abläufe nutzen ihn), `Button`, `PageShell`, `StateMessage`, `StatusBadge`, `ConfirmDialog`, `Form`; Karten-Bausteine aus M2c.

## Musterseite „Turnier anlegen“

| Schritt | Frage | Vorbelegt oder berechnet | Hinweis |
|---|---|---|---|
| 1 Wann | Wann beginnt das Turnier? | Anmeldeschluss 4 Tage vorher, änderbar | Regeln prüft weiter der Server |
| 2 Wo | Wo wird gespielt? | Stadt aus dem Profil | **Zwischenstand, sichtbar ausgewiesen:** freie Plätze werden nicht geprüft |
| 3 Teams | Wie viele Teams? | 8 Teams, Spielzeit 15 Minuten, Standardpuffer; Plandauer und Hallenzeit berechnet | **Nur K.-o.-System**, als Angabe gezeigt, nicht als Auswahl |
| 4 Prüfen | Stimmt alles? | Zusammenfassung, privat vorausgewählt | Knopf „Turnier anlegen“, danach „Link teilen“ |

Name des Turniers: im ersten Schritt zusammen mit dem Termin (höchstens drei Eingaben je Schritt). Ein Turnier mit Preis braucht zusätzlich den Hallenpreis in Schritt 2.

## Entschieden

1. **Farben der Musterseite: Richtung F**, nicht E. Die F-Werte gelten nur lokal auf der Musterseite hinter dem Schalter; `globals.css` und damit die laufende App bleiben unverändert. Kopfzeile und Navigation um die Musterseite herum behalten deshalb die Farben der Richtung E.
2. **Kein Glow und keine Kartenform in Abläufen**; Zusammenfassung bzw. Veröffentlichen darf die Spielerkarten-Anmutung zeigen.
3. **Höchstens drei Eingaben je Schritt.**
4. **Zurück im Browser = ein Schritt zurück.**
5. **Anmeldeschluss-Vorschlag auch bei Turnieren mit Preis**; die Regeln des Servers bleiben unverändert.

## Mehraufwand für F nur auf der Musterseite

Etwa **1,25 Task-Tage** (Schätzung): F-Werte für Dunkel und Hell auf den Seitenbereich begrenzen (die Variablennamen in `globals.css` sind dieselben), Knöpfe, Felder, Status und Fokus darin prüfen, Karten-Anmutung der Zusammenfassung, Test gegen die Werte in `DESIGN.md`, Kontrastmessung und Bilder (390 und 1280 px, hell und dunkel).

## Nicht Teil dieses Entwurfs

Neue Farben oder Schriften, Umstellung der laufenden App auf F, Änderungen an Karten und Bewegung, weitere Turniermodi, Anzeige freier Plätze, Umsetzung im Code.
