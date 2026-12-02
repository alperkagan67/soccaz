# Produktfragen an den Orchestrator (Umbau)

Status: **Alle vier Fragen sind vom Orchestrator entschieden** (Stand 2026-12-02, jeweils unter „Entscheid“). Die Fragen hatten Ausgangslage, Optionen und eine Empfehlung; sie bleiben zur Nachvollziehbarkeit stehen. Bezug: `docs/ux/umbau-start-lobby-suche.md`, `docs/ux/umbau-turnier-profil-halle.md`, `docs/design/begriffe.md`, Backlog 344, 305, 311, 352, 358.

## 1. Ein Wort für „Spiel suchen“
- **Ausgangslage:** Die Navigation heißt „Spiel suchen“ (Nutzerentscheid Vertrag 007, Q6). Darunter stehen „Lobby aufmachen“ (`/matchmaking`), „Offene Lobbys“ (`/suche`) und die „Spielsuche mit festem Termin“ (`/app/suche/neu`); im Begriffsverzeichnis ist „Spielsuche“ das Gesuch, „Lobby“ der Ort eines konkreten Spiels (Backlog 344: irreführend).
- **Optionen:** (a) „Spiel suchen“ bleibt der einzige Name für alles Finden; (b) „Gegner suchen“ für das Gesuch, „Spiele in deiner Nähe“ für die Liste; (c) alles beim Alten.
- **Empfehlung: (a).** Die Navigation bleibt wie entschieden. Die Seite heißt „Spiel suchen“, die Liste „Offene Spiele“ statt „Offene Lobbys“, das Formular „Spiel anbieten“ statt „Lobby aufmachen“. „Lobby“ bezeichnet nur noch die Seite eines Spiels, das schon einen Gegner hat. Grund: ein Wort, das schon in der Navigation steht, spart den Erstnutzern ein neues Vokabular.

**Entscheid: JA.** „Spiel suchen“ ist das einzige Wort für das Finden; „Lobby aufmachen“ und „Offene Suchen“ entfallen. Die Umsetzung (Texte, Liste, Formular) richtet sich nach der Empfehlung (a), soweit der Entscheid nichts anderes sagt.

## 2. Suche als Assistent
- **Ausgangslage:** Zwei Wege mit 6 bis 8 Feldern (struktur.md); der zweite ist nur über Revanche und Herausfordern erreichbar (Backlog 350).
- **Optionen:** (a) zu einem Assistenten zusammenlegen („Fester Termin oder flexibel?“ als erster Schritt, Rest vorbelegt); (b) zwei Wege behalten, nur Texte klären; (c) den Weg mit festem Termin streichen.
- **Empfehlung: (a),** nach Frage 1. Regel R1 verlangt einen Assistenten; ein Weg statt zweier löst auch 350. Aufwand etwa 3 bis 4 Task-Tage nach dem Baustein-Ausbau des Assistenten (bedingte Schritte, „Ändern“ aus der Zusammenfassung). Bis dahin (b) mit den Textänderungen aus Frage 1.

**Entscheid: JA.** Die Suche wird ein Assistent (Schritt für Schritt, nur Mögliches).

## 3. Hinweis „wir sagen Bescheid“ bei der Pause der Kartenzahlung
- **Ausgangslage:** Die Lobby sagt bei Pause: „Bezahlung ist gerade nicht möglich …, sobald die Bezahlung läuft.“ Der Erstnutzer-Test fand keinen Zeitpunkt und keinen Kanal (Backlog 358). Nach dem Wiedereinschalten verschickt `notifyResumedGames` (`src/server/pause-notify.ts`) eine Mitteilung mit der neuen Frist, **aber nur** an Spieler und Captains, deren Frist durch die Karenz verschoben wurde (Kartenmodell, nicht abrechnungsgebundenes, nicht kostenloses Spiel).
- **Optionen:** (a) „Wir benachrichtigen dich“ zusagen; (b) neutral lassen („Versuche es später noch einmal“); (c) zusagen und die Mitteilung auf alle Betroffenen ausweiten.
- **Empfehlung: (b) jetzt, (c) nur auf Entscheid.** Die Zusage wäre für Fälle außerhalb der Bedingungen von `notifyResumedGames` falsch (ich habe nicht geprüft, welche Fälle die Pause-Lobby sonst noch trifft). Der Text nennt deshalb nur, was geht („Beitreten kannst du weiter“) und was später wieder geht. Soll die Zusage kommen, muss zuerst klar sein, wer die Mitteilung bekommt; das ist ein Server-Paket mit `security-reviewer`.

**Entscheid: JA.** Der Lobby-Pause-Hinweis bleibt vorerst neutral; „wir sagen Bescheid“ erst, wenn die Benachrichtigung verlässlich ist.

## 4. Hallenbereich im Hauptmenü
- **Ausgangslage:** Der Weg führt nur über den Fußlink „Für Hallenbetreiber“ (Backlog 352); im Konto-Menü steht „Meine Halle“ nur für Betreiber mit Halle, für Konten ohne Halle fehlt ein Eintrag (305, 311). Die Hauptnavigation hat fünf Ziele (Vertrag 007, AC-1, Handy unten).
- **Optionen:** (a) sechstes Ziel „Halle“ in der Hauptnavigation; (b) Eintrag „Halle anmelden“ im Konto-Menü für Konten ohne Halle, „Meine Halle“ für Betreiber, Hauptnavigation unverändert; (c) nur Fußzeile behalten.
- **Empfehlung: (b).** Die fünf Ziele der Navigation sind Nutzerentscheid und tragen den Spielerweg; Hallenbetreiber sind eine kleine Gruppe, die ein Konto-Menü kennt. Ein Eintrag „Halle anmelden“ (nur für Konten ohne Halle) im Konto-Menü macht den Weg auffindbar, ohne die Menülänge der Hauptnavigation zu ändern. (c) ist der heutige Stand und fiel im Erstnutzer-Test durch.

**Entscheid: JA.** Ein Konto-Menü-Eintrag „Halle anmelden“ für Nutzer ohne Halle; „Meine Halle“ bleibt Nav-Ziel nur für Nutzer mit Hallenzugang. Die Hauptnavigation bekommt kein sechstes Ziel.

## Was keine Frage ist
- Hell oder nur dunkel, zweite Schrift: stehen in der Look-Planung (`docs/design/umbau-look-plan.md`, Zweig `feat/turnier-assistent-look`) und werden dort entschieden.
- Position im Willkommen Pflicht oder freiwillig (Backlog 302): Produktfrage, hier nicht aufgenommen, weil der Umbau sie nicht braucht.
