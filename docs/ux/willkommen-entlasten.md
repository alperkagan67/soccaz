# Willkommen entlasten (Konzept)

Status: **Konzept und Empfehlung, nur Doku. Es wird nichts geändert.** Stand `origin/main` 5b1a3221 (2026-12-02). Auftrag des Task Managers (Hinweis t2q): Das Willkommen soll leichter werden, obwohl zwei Dinge dazukommen: die Sichtbarkeit des Profils (Profil für Gäste) und die Rollenfrage (Team-Pflicht). Dieses Dokument zeigt, was heute drin ist, was entfallen oder zusammengelegt werden kann, und was das in Aktionen bringt.

Quellen: `src/app/willkommen/PlayerOnboarding.tsx` (die fünf Schritte), `src/app/willkommen/page.tsx` (Vorbelegung), `docs/ux/erstnutzer-ziele.md` (Ziel A2, Budget), `docs/ux/erstnutzer-protokoll.md` (Zählweise), Screenshots der Erstnutzer-Tests 4b und 5a-1 (außerhalb des Repos: `abnahme/look-neuling-4b-erstnutzer`, `abnahme/look-seiten-5a1-erstnutzer`), `docs/ux/offene-entscheide.md` (302), `docs/recht/entwuerfe-4c.md` (Profil, Team-Pflicht).

## 1. Evidenz und Zählweise
- **Gezählt werden echte Klicks** (Zählweise der Erstnutzer-Berichte; Tippen wird getrennt geführt: E-Mail, Stadt tippen, Datum in drei Feldern; das Abhaken per Leertaste zählt 0). Die Zahlen sind die **gemessenen Werte** der Belegtabellen, die der Task Manager aus den Berichten übermittelt hat (kein Dateiexport); die Bilder liegen außerhalb des Repos in `abnahme/look-neuling-4b-erstnutzer` (32 Dateien) und `abnahme/look-seiten-5a1-erstnutzer`.
- **Reihe 4b, Ziel 1 (Neuling, Start bis `/app`): 11 Klicks.** Jetzt starten 1, Dev-Login 2, Stadt-Feld 3, Stadt-Option 4, Weiter 5, Position 6, Weiter 7, Weiter (Alter) 8, Weiter (Zusammenfassung) 9, Haken 10, Los geht's 11.
- **Reihe 4b, Ziel 2 (Einladung bis Team beitreten): 12 Klicks.** Anmelden und beitreten 1, Dev-Login 1, Willkommen 9 (Stadt-Feld, Option, Weiter, Position, Weiter, Weiter, Weiter, Haken, Los geht's), Team beitreten 1.
- **Reihe 5a-1** (Einladung bis Teamseite): etwa 13 Klicks (Willkommen 2+2+1+1+2).
- Die Angabe „11/12, mit Gäste-Profil 12/13“ des Task Managers entspricht Ziel 1 und Ziel 2: heute 11 und 12, mit dem Profil für Gäste je ein Klick mehr.
- Das **Budget** in `docs/ux/erstnutzer-ziele.md` ist für Ziel A2 („neu, mit dem Team mitspielen“) 12 Aktionen (Klicks); für den Weg über den Einladungslink (A5) steht dort 4 ab `/app` nach der Anmeldung, nicht vergleichbar mit den 12 der Reihe 4b, die Anmeldung und Willkommen einschließen.
- Gesehen habe ich die Screenshots `q03-willkommen1.png` (Schritt 1) und `q08-zusammenfassung.png` (Schritt 4) der Reihe 5a-1; die übrigen Schritte kenne ich aus dem Code und den Berichten. Es lief kein neuer Test.

## 2. Ist: fünf Schritte (Beleg `PlayerOnboarding.tsx:57-141`)
| Schritt | Inhalt | Vorbelegt? | Klicks (gemessen, 4b) |
|---|---|---|---|
| 1 Du | Anzeigename, Stadt (Auswahlfeld mit Suche) | **Name ja** (aus dem Google-Konto, `page.tsx:20`; bei Apple mit Platzhalternamen leer); Stadt nein | Stadt-Feld 1, Option 1, Weiter 1 → **3** |
| 2 Position | Knopfgruppe Tor, Abwehr, Mittelfeld, Sturm, Flexibel, nichts vorgewählt (Entscheid 302) | nein | Knopf 1, Weiter 1 → **2** |
| 3 Alter | Geburtsdatum in drei Feldern (Tag, Monat, Jahr); unter 16 stoppt hier | nein | Weiter 1 → **1** (das Datum wird getippt: 3 Felder, nicht als Klick gezählt) |
| 4 Zusammenfassung | Name, Stadt, Position, „Geburtsdatum eingegeben“; „Zurück“ zum Ändern | – | Weiter → **1** |
| 5 Los geht's | Kästchen „Ich akzeptiere die Datenschutzerklärung und die Hausordnung“ | nein | Haken 1, „Los geht's“ 1 → **2** |
| **Summe Willkommen** | | | **9** (Ziel 1: dazu „Jetzt starten“ und Dev-Login = 11) |


## 3. Grundsatz: vorbefüllen nur, wo die Daten stimmen
| Feld | Vorbelegen? | Begründung |
|---|---|---|
| Anzeigename | **ja, schon heute** (aus Google); bei Apple mit Platzhalter leer lassen | Die Angabe stammt von der Person selbst und stimmt fast immer; eine Korrektur bleibt möglich (Beleg `page.tsx:20`). |
| Stadt | **nein** | Es gibt keine verlässliche Quelle; Standort oder Netzadresse zu raten wäre falsch (Spielort-Filter) und braucht zusätzliche Datenverarbeitung (Frage an die Kanzlei, nicht Teil dieses Konzepts). |
| Position | **nein** (Entscheid des Nutzers 302: keine Vorbelegung, Pflicht, ein Klick) | |
| Sichtbarkeit des Profils (öffentlich oder privat) | **nein**, nur bewusst wählen; **unter 18: nicht fragen, Standard privat** | Entscheid „Profil wie bei Social Media“, `docs/recht/entwuerfe-4c.md` Abschnitt 3. |
| Geburtsdatum | nein, nie gespeichert | Es wird nur zur Prüfung „mindestens 16“ verwendet (`src/server/actions.ts:37-52`). |
| Zustimmung (Datenschutz, Hausordnung) | nein, nie vorab angekreuzt | Eine Einwilligung wird ausdrücklich gegeben (Frage K15 an die Kanzlei). |
| Rolle (eingeladen oder Captain) | **ableiten, wo bekannt** (Einladungslink vorhanden = eingeladen), sonst fragen | Eine bekannte Antwort wird nicht noch einmal abgefragt. |

## 4. Kandidaten: was entfallen oder zusammengelegt werden kann
| Nr | Vorschlag | Klicks | Schritte | Risiko | Empfehlung |
|---|---|---|---|---|---|
| E1 | **Zusammenfassung streichen**; im letzten Schritt steht eine eingeklappte Kurzzeile (Name · Stadt · Position · „Geburtsdatum eingegeben“) mit „Ändern“ | **−1** | **−1** | Das fehlende Geburtsdatum nach einem Neuladen (nicht im Entwurf gespeichert) muss im letzten Schritt auffallen: der Hinweis aus Schritt 4 zieht um (`PlayerOnboarding.tsx:47-51`) | **Ja** |
| E2 | **Alter vor die Auswahl von Position, Sichtbarkeit und Rolle ziehen**, damit „unter 18“ die Sichtbarkeitsfrage ausblendet | 0 | 0 | Reihenfolge ändert sich: Du → Alter → Dein Spiel → Los geht's | **Ja** (Voraussetzung für E3) |
| E3 | **Ein Schritt „Dein Spiel“** für Position, Sichtbarkeit (nur ab 18) und Rolle (nur ohne Einladungslink): drei Knopfgruppen auf einem Bildschirm, ein „Weiter“ | Sichtbarkeit **+1**, Rolle **+1** (nur ohne Einladung); „Weiter“ bleibt 1 | 0 gegenüber heute (kein Zusatzschritt) | Ein Bildschirm mit drei Gruppen ist voller; am Handy prüfen (390 px) | **Ja**, statt einer eigenen Seite je Frage |
| E4 | **Zustimmung als Knopf statt Kästchen** („Zustimmen und loslegen“, Text mit Links) | **−1** | 0 | Rechtsfrage (Form der Einwilligung): nur nach der Antwort zu K15 | **Offen** (Frage, keine Empfehlung) |
| E5 | **Datum: Fokus springt automatisch** von Tag zu Monat zu Jahr nach der vollständigen Eingabe | 0 Klicks (entlastet das Tippen, nicht die Klicks) | 0 | Fehleingaben bei automatischem Springen; Test mit Screenreader | Ja, wenn die Zählweise es honoriert |
| E6 | **Position als Weiter-Knopf** (Klick auf die Position geht sofort zum nächsten Schritt) | −1 | 0 | Entfällt mit E3, weil dort mehrere Gruppen stehen; sonst nicht empfohlen (unbeabsichtigter Weiterschritt) | **Nein** |
| E7 | **Stadt**: Tippen und Enter wählt den ersten Treffer | 0 Klicks (Tastatur; am Handy keine Änderung) | 0 | Falscher erster Treffer | Prüfen, nicht festlegen (der Screenshot `p06-atlantis-enter.png` zeigt, dass Enter heute schon wählt) |
| E8 | Schritt „Alter“ **streichen** | – | – | Mindestalter 16 ist Pflicht (Server prüft); darf nicht entfallen | **Nein** |

## 5. Wirkung in Klicks
Basis sind die **gemessenen** Werte (Abschnitt 1); die Änderungen sind Rechnung (Delta je Vorschlag), nicht gemessen.
- E1 Zusammenfassung streichen: **−1**.
- Sichtbarkeit (ab 18, in Schritt „Dein Spiel“ E3): **+1**. Unter 18 entfällt die Frage (Standard privat): **0**.
- Rolle (E3, nur ohne Einladungslink): **+1**. Mit Einladungslink ist die Rolle bekannt: **0**.
- E4 Zustimmung als Knopf: **−1** (nur nach K15).
- E5, E7 ändern die Zahl der **Klicks** nicht (Tippen und Tastatur zählen nicht); sie entlasten das Tippen.

| Fall | Heute (gemessen) | Mit Profil für Gäste und Rolle, ohne Entlastung | Mit E1 bis E3 | Mit E1 bis E3 und E4 |
|---|---|---|---|---|
| Ziel 1: Neuling ohne Einladung (Start bis `/app`) | 11 | **13** (Sichtbarkeit +1, Rolle +1) | **12** | 11 |
| Ziel 2: Einladung bis Team beitreten | 12 | **13** (Sichtbarkeit +1, Rolle bekannt 0) | **12** | 11 |
| Unter 18 (Sichtbarkeit entfällt), Ziel 1 | 11 | 12 (Rolle +1) | **11** | 10 |
| Unter 18, Ziel 2 | 12 | 12 | **11** | 10 |

Gegen das Budget von Ziel A2 (12): Ohne Entlastung liegt Ziel 1 mit Rolle und Sichtbarkeit mit **13 über dem Budget**; mit E1 bis E3 liegt es bei **12, an der Grenze**; Ziel 2 liegt bei 12 und damit auf dem heutigen Wert. Mit dem Wert „12/13“ des Task Managers (nur Sichtbarkeit, ohne Rolle) gilt: Ziel 1 12, Ziel 2 13; mit E1 beide wieder um einen Klick niedriger (11 und 12). **Empfehlung:** E1 bis E3 umsetzen, das Budget 12 für A2 beibehalten; E4 nach der Antwort der Kanzlei auf K15 neu bewerten.


## 6. Rollenfrage in den vorhandenen Schritten
- **Keine zusätzliche Seite.** Die Rolle sitzt im Schritt „Dein Spiel“ (E3) als Knopfgruppe „Ich werde von einem Captain eingeladen“ oder „Ich gründe selbst ein Team (Captain)“, **nur wenn kein Einladungslink vorliegt**.
- Jede Antwort grenzt die nächste ein: „Eingeladen“ zeigt am Ende „Öffne den Einladungslink deines Captains“ mit dem Feld „Einladungslink einfügen“ (Backlog 376, #546); „Captain“ führt nach dem Willkommen zu „Team gründen“ (Team-Paket). Mit Einladungslink ist die Rolle „eingeladen“ und die Frage fällt weg.
- Turnier-Anmeldung ohne Team (Team-Paket): dort wird das Team direkt gegründet, mit Rückkehr zur Anmeldung; das liegt außerhalb des Willkommens und ändert die Zahlen hier nicht.
- Bestandsnutzer ohne Team sehen den Hinweis auf der Startseite (keine Sperre); sie durchlaufen das Willkommen nicht erneut.

## 7. Was nicht entlastet werden darf
- **Alter (16)**: Pflicht, nicht wegzulassen (E8).
- **Zustimmung**: ausdrücklich, nie vorab angekreuzt; Form offen (E4, K15).
- **Position**: Pflicht ohne Vorbelegung (Nutzerentscheid 302).
- **Stadt**: Pflicht, nicht geraten.

## 8. Umsetzung (nicht Teil dieses Konzepts)
- Dateien (w1, nach Look-Paket und vor dem Team-Paket): `src/app/willkommen/PlayerOnboarding.tsx`, `src/lib/player-onboarding.ts`, `src/app/willkommen/page.tsx`, Tests `tests/unit/willkommen-onboarding-ui.test.ts`, `tests/e2e/willkommen-onboarding.spec.ts`.
- Abnahme: Erstnutzer-Test Ziel A2 (Budget 12) mit und ohne Einladungslink, unter 18, am Handy (390 px) und am Desktop; Belegtabelle mit gezählten Aktionen je Schritt.
- Reihenfolge: E1 und E2 zuerst (ohne Abhängigkeit); E3 mit dem Profil für Gäste und dem Team-Paket; E4 nach K15.

## 9. Offene Fragen
- **Produkt (an t2q):** Darf die Zusammenfassung (E1) entfallen, oder ist sie als Kontrolle gewollt? Empfehlung: entfallen, Kurzzeile im letzten Schritt.
- **Kanzlei (K15):** Form und Zeitpunkt der Einwilligung bei der Anmeldung (Kästchen oder Knopf).
- **Messung nach der Umsetzung:** Erstnutzer-Test Ziel 1 und Ziel 2 mit gezählten Klicks (Zählweise wie in Abschnitt 1) bestätigt die gerechneten Werte.
