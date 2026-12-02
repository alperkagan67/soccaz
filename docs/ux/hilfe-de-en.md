# Hilfe in Deutsch und Englisch (Konzept)

Status: **Analyse und Empfehlung, nur Doku. Es wird nichts geändert.** Stand `origin/main` 737f7344 (2026-12-02); die Hilfe-Branches von w4 (`feat/hilfe-texte`, Stand b7834bbd) sind einbezogen. Anlass: Backlog 410. Die Texte der Hilfe stehen heute fest auf Deutsch im Quelltext (`src/app/hilfe/page.tsx`), nicht im Wörterbuch (`src/lib/i18n.ts`); wer Englisch gewählt hat, sieht Menü und Meldungen auf Englisch, die Hilfe aber auf Deutsch.

Grenzen: Ich habe Quelltext und Tests gelesen, nichts ausgeführt und die Seite nicht im Browser gesehen. Die Aufwandsangaben sind Schätzungen in Task-Tagen eines Writers, nicht gemessen. Englische Wortwahl entscheidet der Orchestrator; hier nur der Vorschlag.

## 1. Ist
- **Seite:** `src/app/hilfe/page.tsx`, 144 Zeilen, rund 10,7 KB; eine Unterkomponente `Q` (aufklappbare Frage als `<details>`), in w4s Branch ausgelagert in `src/app/hilfe/Q.tsx` mit dem Zusatz `bereich` (Frage nur sichtbar, wenn der beschriebene Bereich offen ist, `src/lib/hilfe-sichtbar.ts`).
- **Wörterbuch:** `src/lib/i18n.ts`, `LOCALES = ["de", "en"]`, Cookie `socaz_locale`; zwei Objekte `de` (Zeile 14 bis 161) und `en` (Zeile 164 bis 310), der Typ `MessageKey` leitet sich aus `de` ab, `en` muss alle Schlüssel haben (`Record<MessageKey, string>`); `translate(locale, key, vars)` setzt `{platzhalter}` ein, `getT()` (`src/server/locale.ts`) liefert die Übersetzung auf dem Server. Test `tests/unit/i18n.test.ts`: alle Sprachen haben alle Schlüssel, keine leeren Texte, gleiche Platzhalter.
- **Rich Text und Dynamik in der Hilfe:** Links (`<Link href="/kontakt">`), Hervorhebungen (`<strong>`), Listen, Beträge (`formatEuro`, Preise 60 und 90 Minuten, Anteil je Spieler) und ein Zweig „Zahlungen AUS“ (`aus`), der Abschnitte zu Preis und Zahlung ausblendet. Das Wörterbuch kennt nur reinen Text mit Platzhaltern.

## 2. Inventar der Fragen (23, nach `page.tsx` auf `origin/main`)
| Gruppe | Fragen | Anmerkung |
|---|---|---|
| Einstieg | Was ist Socaz? · Ich betreibe eine Halle. Wie melde ich sie an? · Wie fange ich an? · Wie lade ich meine Mitspieler ein? | Links auf `/halle/anfragen` und Kontakt |
| Spiel finden und spielen | Wie finde ich einen Gegner? · Wo sehe ich, wer gerade einen Gegner sucht? · Wer legt Termin und Ort fest? · Was ist die Lobby? · Was ist, wenn bei uns jemand fehlt? · Wie wird das Ergebnis eingetragen? | Begriffe „Spiel suchen“, Hallenwahl, „Halle streichen“, Captain, Wartebereich (`docs/design/begriffe.md`); Treffer „euch“/„ihr“ (Backlog 354, etwa 6 Zeilen, nicht je Treffer geprüft) |
| Preis und Zahlung (nur Zahlungen AN) | Was kostet die Teilnahme? · Was kostet das? · Wie viel zahle ich genau? · Wie bezahle ich? · Wann bekomme ich mein Geld zurück? | dynamische Beträge; bei Zahlungen AUS ersetzt durch einen Hinweissatz (`ZAHLUNGEN_AUS_HINWEIS`) |
| Werte | Was ist Elo? · Was bedeuten die Abzeichen und „Spieler des Spiels“? · Was ist die Zuverlässigkeit? | Zahlen und Begriffe |
| Turniere und Profil | Was sind Ligen, Turniere und der Profi-Tag? · Wie komme ich in ein privates Turnier? · Wer sieht mein Profil? · Wie lösche ich mein Konto? · Es funktioniert etwas nicht. Wen frage ich? | die ersten drei sind zugleich Gegenstand der Textentwürfe 4c (`docs/recht/entwuerfe-4c.md`) |

Dazu kommen zwei neue Fragen aus Entwurf 7c (Privatspiel, Einspringen) und Änderungen bei „Ligen, Turniere, Profi-Tag“ (nur K.-o., Bereiche ausblenden) und „Wer sieht mein Profil?“ (Text A und B).

## 3. Optionen
| Option | Beschreibung | Vorteil | Nachteil |
|---|---|---|---|
| **A** | Alle Texte als Schlüssel in `src/lib/i18n.ts` | eine Stelle, Paritätstest gilt sofort | die Datei verdoppelt sich (etwa 150 Zeilen mehr je Sprache), schwer zu lesen; Rich Text fehlt |
| **B (empfohlen)** | **Eigene Datei** `src/lib/hilfe-texte.ts` mit je einem Objekt `de` und `en` (gleiche Schlüssel, Typ erzwingt die Parität), gelesen über `getT()`/`translate`-ähnliche Funktion; Paritätstest wie `i18n.test.ts` | `i18n.ts` bleibt klein; Hilfe-Texte an einer Stelle; Typ und Test sichern die Parität | zweites Wörterbuch (neue Datei, ein Hilfs-Test) |
| C | Markdown- oder MDX-Dateien je Sprache | gut lesbar für Redakteure | Links, Beträge und der „Zahlungen AUS“-Zweig brauchen trotzdem eine Brücke; neue Abhängigkeit oder Build-Schritt (keine Installation ohne den Nutzer) |

**Empfehlung: B.**

## 4. Schlüsselschema (Option B)
- Schlüssel: `hilfe.<gruppe>.<frage>.q` (Frage) und `hilfe.<gruppe>.<frage>.a<n>` (Absätze), zum Beispiel `hilfe.einstieg.wasIstSocaz.q`, `hilfe.einstieg.wasIstSocaz.a1`. Gruppen wie in Abschnitt 2 (`einstieg`, `spiel`, `zahlung`, `werte`, `turniere`).
- Der **Bereich** (`bereich` in w4s `Q.tsx`) bleibt ein Argument der Komponente, nicht Teil des Textes.
- **Platzhalter** für Beträge: `{p60}`, `{p90}`, `{anteil}` (wie `translate`); der Zweig „Zahlungen AUS“ ist ein eigener Schlüssel je betroffener Frage (`...aus`), kein Textbaustein mit Bedingung.
- **Rich Text:** ein kleiner, **sicherer** Auszeichner statt HTML im Text: `**fett**` und `[Linktext](/pfad)` werden in React-Elemente umgesetzt (kein `dangerouslySetInnerHTML`; nur interne Pfade und `mailto`-freie Ziele erlaubt). Listen als mehrere Absatz-Schlüssel. Ein Test prüft, dass `de` und `en` dieselben Pfade und dieselben Auszeichnungen enthalten.
- Reihenfolge der Fragen bleibt im Quelltext (Liste von Schlüsselgruppen), damit Sichtbarkeit (`bereich`) und Reihenfolge zusammen gepflegt werden.

## 5. Aufwand (Schätzung)
| Schritt | Aufwand |
|---|---|
| Datei `hilfe-texte.ts`, Auszeichner, Umbau von `page.tsx` und `Q.tsx` auf Schlüssel | 1 |
| Deutsche Texte in Schlüssel übertragen (rund 45 Absätze, unverändert) | 0,5 |
| Englische Übersetzung (rund 10,7 KB Text) mit Wortwahl nach `docs/design/begriffe.md` Abschnitt 4.2 und Durchsicht durch eine zweite Person | 1 bis 1,5 |
| Tests: Parität, Auszeichner (Links, Fett), Anpassung der Quelltext-Wächter (Abschnitt 6), E2E „Hilfe auf Englisch“ | 0,5 bis 1 |
| **Summe** | **3 bis 4** |

## 6. Folgen für bestehende Tests (Quelltext-Wächter)
Drei Tests lesen den Quelltext der Hilfe und müssen mit dem Umbau auf `src/lib/hilfe-texte.ts` zeigen:
- `tests/unit/begriffe-sichtbar.test.ts` Zeilen 58 bis 63: „3. Hallenwahl:“, „streicht jedes Team eine Halle“, nicht „Hallen-Veto“, „bannt“, „Counter-Strike“, „FACEIT“.
- `tests/unit/m6a-kein-guthaben.test.ts` Zeile 34: die Liste `["src/app/agb/page.tsx", "src/app/hilfe/page.tsx", "src/lib/i18n.ts"]` bekommt `src/lib/hilfe-texte.ts` dazu; die verbotenen Wörter („abgebucht“, „auf die Karte“ …) gelten für beide Sprachen (englische Entsprechungen ergänzen).
- `tests/unit/turnier-token.test.ts` Zeile 89: der Satz zu privaten Turnieren (`satz`) wird in der deutschen Textdatei gesucht und mit `zahlungsWorte` auf Zahlungswörter geprüft; für Englisch ein eigener Test oder Wörterliste.
Dazu der Wächter „Oberfläche sagt Captain, nicht Team-Admin“ (`begriffe-sichtbar.test.ts`): er scannt `src/lib`; die neue Datei wird mit erfasst, der englische Text braucht „Captain“.

## 7. Kollision und Reihenfolge
- **w4-Hilfe-PR (`feat/hilfe-texte`, b7834bbd):** ändert dieselbe Datei `src/app/hilfe/page.tsx` (rund 63 Zeilen), legt `Q.tsx` an (mit `bereich`) und `src/lib/hilfe-sichtbar.ts`, und schreibt Fragen um („Ligen, Turniere, Profi-Tag“ und weitere). **Der Umbau auf Schlüssel muss nach dessen Merge beginnen**, sonst Konflikt in jeder Frage.
- **Textentwürfe 4c** (`docs/recht/entwuerfe-4c.md`, Abschnitte 4, 4b, 5, 7c) ändern Wortlaute (Profil-Text A/B, Turniere, Einspringen). Texte zuerst, dann Übersetzung; sonst wird zweimal übersetzt. Text B und 7c gelten erst nach den Code-PRs (#572, #573); der englische Text kommt mit.
- **Reihenfolge:** (1) w4-PR mergen, (2) Textentwürfe 4c, die nur Hilfe betreffen, einarbeiten, (3) Umbau auf Schlüssel (deutsch unverändert), (4) englische Übersetzung, (5) Tests.
- **Anrede „euch“/„ihr“** (Backlog 354, etwa 6 Treffer in der Hilfe): im Schritt (2) auf „du“ umstellen, soweit es die Anrede ist, bevor übersetzt wird.

## 8. Wortwahl (Vorschlag, nicht entschieden)
Englisch nach `docs/design/begriffe.md` 4.2 (zum Beispiel „Open games“, „Team game“, „Private game“); für die Begriffe aus den neuen Wortpaketen gibt es dort noch keine englische Entsprechung: **Captain** (bleibt „Captain“), **Wartebereich** („waiting area“), **Hallenwahl** („venue vote“ oder „venue selection“), **Halle streichen** („strike out a venue“ oder „remove a venue“), **Spiel suchen** („Find a game“). Der Orchestrator entscheidet die englischen Wörter vor der Übersetzung (eine Zeile je Begriff in `begriffe.md`).

## 9. Offene Fragen
- **An t2q:** Die englischen Begriffe aus Abschnitt 8.
- **An t2s:** Wer baut den Umbau (w4 hat die Hilfe-Texte, w1 das Wörterbuch)? Empfehlung: w4, nach dem Merge des eigenen PR.
- **Prüfung:** Ob der „Zahlungen AUS“-Zweig der Hilfe in beiden Sprachen denselben Satz zeigt, prüft ein Test (`ZAHLUNGEN_AUS_HINWEIS` liegt schon in `src/lib/zahlungen-aus.ts`).
