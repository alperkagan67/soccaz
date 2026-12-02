# Entwürfe zu Anwaltspaket 4c: Textänderungen (NEEDS-USER)

Status: **NEEDS-USER, Entwurf, Wortlaut nicht freigegeben; rechtlich nicht geprüft.** Die Rechtstexte (AGB, Datenschutz, Hausordnung) ändert nur der Nutzer; jede Änderung braucht vorher die Antwort der Kanzlei auf die zugehörige Frage (`docs/loop/KANZLEI-FRAGEN.md`, K5 bis K8). Der Hilfe-Text (Abschnitt 5) ist kein Rechtstext und ein normaler Text-Entwurf für w4. Grundlage: `docs/ux/anwaltspaket-4c-ist-verhalten.md` (Stand `origin/main` baa995ca).

Schreibweise: Marke „Socaz“ (Entscheid des Nutzers); in den Entwürfen ist sie schon so gesetzt. **Markiert** ist jede Änderung des Wortlauts mit „alt“ und „neu“. Nichts hier sagt, etwas sei rechtlich zulässig; wo eine Entscheidung offen ist, steht die Frage.

Umsetzung: Datei, Zeile und Tests stehen je Abschnitt; die Änderung selbst macht ein Entwurf-PR (NEEDS-USER, der Nutzer mergt), nicht dieser Entwurf.

## 1. AGB § 4 „Absage und Abmeldung“ (Befund 4c-1, 4c-2; Fragen K5, K6)
Datei: `src/app/agb/page.tsx` Zeilen 39 bis 48 (zwei Fassungen: Zahlungen AUS und AN).

**Fassung Zahlungen AN (Zeile 47)**
- alt: „Bis 24 Stunden vor Anstoß kann man sich kostenlos abmelden; es wird dann nichts berechnet. Sagt ein Team das Spiel ab oder kommt die Mindestzahl an Spielern nicht zusammen, wird ein bereits gezahlter Betrag vollständig erstattet. Gesetzliche Rechte bleiben unberührt.“
- neu (Entwurf): „Bis 48 Stunden vor Anstoß kannst du dich kostenlos abmelden; es wird dann nichts berechnet. Danach ist die Teilnehmerliste gesperrt. Sagt ein Team das Spiel ab oder kommen zur Frist nicht genug zahlende Spieler zusammen, findet das Spiel nicht statt und ein bereits gezahlter Betrag wird erstattet. Gesetzliche Rechte bleiben unberührt.“
- Änderungen: „24“ → „48 Stunden“ (Code: `src/lib/deadlines.ts:32`, `:76-78`); Satz „Danach ist die Teilnehmerliste gesperrt“ neu; „Mindestzahl an Spielern“ → „nicht genug zahlende Spieler zur Frist“; „vollständig erstattet“ → „erstattet“ (nur bis K6 beantwortet ist; danach der von der Kanzlei gewählte Wortlaut).
- Offen (Frage): K5 (Frist und Folge für Spiele mit und ohne Zahlungen), K6 (Erstattung in allen Absagefällen).

**Fassung Zahlungen AUS (Zeile 41, bisher als `[ENTWURF, vom Betreiber zu bestätigen]`)**
- alt: „[ENTWURF …: Bis 24 Stunden vor Anstoß kann man sich abmelden. Sagt ein Team das Spiel ab oder kommt die Mindestzahl an Spielern nicht zusammen, findet das Spiel nicht statt.] Gesetzliche Rechte bleiben unberührt.“
- neu (Entwurf): „[ENTWURF, vom Betreiber zu bestätigen: Ohne Zahlungen gibt es für Teamspiele keine feste Abmeldefrist; bitte melde dich rechtzeitig ab, damit dein Team Ersatz findet. Sagt ein Team das Spiel ab, findet es nicht statt.] Gesetzliche Rechte bleiben unberührt.“
- Hinweis: Im Code gibt es ohne Zahlungen für Teamspiele keine Austrittssperre (`src/server/wallet.ts:150-154`); für Privatspiele gilt die 48-Stunden-Sperre (`wallet.ts:17-21`). Ob ohne Zahlungen überhaupt eine Frist im Text stehen soll, ist Frage K5.

Tests: keiner prüft den AGB-Wortlaut; Quelltext-Wächter für „24 Stunden“ ergänzen (`tests/unit`), sobald der Wortlaut entschieden ist.

## 2. Hausordnung „Folgen“ (Befund 4c-6; Frage K7)
Datei: `src/app/hausordnung/page.tsx` Zeile 27.
- alt: „Verwarnung, Entfernen von Inhalten, zeitweise oder dauerhafte Sperre. Bei einer Sperre werden offene {Zahlungen und }Reservierungen ordnungsgemäß abgewickelt.“
- neu (Entwurf, Variante a): „Verwarnung, Entfernen von Inhalten, Sperre des Kontos. Gesperrte Konten können sich nicht mehr anmelden. Bestehende Teilnahmen und {Zahlungen und }Reservierungen bearbeiten wir im Einzelfall.“
- Änderungen: „zeitweise oder dauerhafte Sperre“ → „Sperre des Kontos“ (es gibt keine Sperrdauer im Code, `src/server/admin.ts:160-171`; hängt an Produktfrage P2); „ordnungsgemäß abgewickelt“ → „bearbeiten wir im Einzelfall“; neuer Satz „Gesperrte Konten können sich nicht mehr anmelden“ (Code: `src/server/session.ts:20`, `src/app/anmelden/page.tsx:16-29`).
- Variante b (nur wenn das Verhalten gebaut wird): Der alte Satz bleibt und die Funktion „Sperre wickelt offene Zahlungen und Reservierungen ab“ wird umgesetzt (eigene Aufgabe, Geldnähe: Security-Review, zwei CI-Läufe).
- Offen (Frage): K7 (darf „Sperre“ ohne Abwicklung so stehen, und welche Aussage zu offenen Zahlungen ist zulässig). Zeile 17 („Wer Ergebnisse fälscht, wird gesperrt“) bleibt.

## 3. Datenschutz „Was öffentlich sichtbar ist“ (Befund 4c-5; Frage K8)
Datei: `src/app/datenschutz/page.tsx` Zeile 51.
- alt: „Dein Profil (Name, Stadt, Position, Statistik, Abzeichen, Teams, Ergebnisse) ist standardmäßig öffentlich. Du kannst es in den Einstellungen auf privat stellen. Deine Zuverlässigkeit …“
- neu (Entwurf): „Dein Profil (Name, Stadt, Position, Statistik, Abzeichen, Teams, Ergebnisse) ist standardmäßig öffentlich. Du kannst es in den Einstellungen auf privat stellen; dann sehen andere nur deinen Namen. Deine Zuverlässigkeit …“
- Änderung: Einschub „dann sehen andere nur deinen Namen“ (Code: `src/server/profiles.ts:61`, der Name bleibt sichtbar).
- Offen (Frage): K8. Vor der Zusage „nur Du“ für andere Stellen (Teamseiten, Ranglisten, Spielerlisten, Export) braucht es einen Test, der das Flag dort prüft; bis dahin bleibt der Satz bei „Profil“.
- Nicht ändern ohne Kanzlei: Absatz „Entwurf (nur dieser Absatz, noch nicht rechtlich geprüft)“ in Zeile 52.

## 4. Hilfe „Wer sieht mein Profil?“ (kein Rechtstext)
Datei: `src/app/hilfe/page.tsx` Zeilen 132 bis 133.
- alt: „Standardmäßig ist es öffentlich (Name, Stadt, Position, Statistik, Teams). In den Einstellungen kannst du es auf privat stellen. dein Geburtsdatum und deine E-Mail sieht niemand.“
- neu (Entwurf): „Standardmäßig ist es öffentlich (Name, Stadt, Position, Statistik, Teams). In den Einstellungen kannst du es auf privat stellen; dann sehen andere nur deinen Namen. dein Geburtsdatum und deine E-Mail sehen andere nicht.“
- Änderung: „sieht niemand“ → „sehen andere nicht“ (Admin- und Export-Sichten sind nicht geprüft, 4c-5 (c)); Einschub zum privaten Profil.

## 4b. Einstellungen „Öffentliches Profil“ (Nachtrag zu 4c-5; kein Rechtstext, Text-Entwurf für w4; Frage K8)
Datei: `src/app/app/einstellungen/ProfileForm.tsx` Zeile 85.
- alt: „Andere sehen Name, Statistik, Abzeichen und Teams. Dein Geburtsdatum und deine E-Mail sieht niemand.“
- neu (Entwurf): „Andere sehen Name, Statistik, Abzeichen und Teams. Dein Geburtsdatum speichern wir nicht; deine E-Mail sehen andere Nutzer nicht, die Plattform-Admins schon.“
- Befund: „sieht niemand“ stimmt nicht. Admins sehen die E-Mail-Adresse in der Nutzerverwaltung (`src/app/admin/nutzer/page.tsx:67`) und private Profile (`src/server/profiles.ts:61`, `isAdmin` lässt die Seite durch). **Geburtsdatum (geprüft):** Es wird nicht gespeichert, es gibt kein Feld in `users`; die Eingabe dient nur der Altersprüfung, gespeichert wird `ageConfirmedAt` (`src/server/actions.ts:37-52`, `docs/recht/datenliste.md:14`). Admins können es daher nicht sehen. Die Datenschutzerklärung nennt es trotzdem unter den Kontoangaben (`src/app/datenschutz/page.tsx:31`, „nur zur Altersprüfung, nicht öffentlich“): ob der Wortlaut so bleiben soll, steht als Zusatz in K8.
- Gleiche Aussage an drei Stellen: Hilfe (Abschnitt 4), Einstellungen (4b) und Datenschutzerklärung (Abschnitt 3; dort steht „nie öffentlich“, das stimmt). Wortlaut in allen drei Texten gleich halten.
- Zusatz zur Frage **K8** (an die Kanzlei, nicht beantwortet): Dürfen Plattform-Admins E-Mail-Adresse und private Profile einsehen, und was muss die Datenschutzerklärung dazu sagen (wer, zu welchem Zweck, mit Protokoll)? Der Zusatz steht in `docs/loop/KANZLEI-FRAGEN.md` Zeile K8 (Doku-PR `docs/w2-audit-554`).

## 5. Hilfe „Ligen, Turniere und Profi-Tag“ und gesperrte Bereiche (Befund 4c-3, 4c-4; Text-Entwurf für w4)
Datei: `src/app/hilfe/page.tsx` Zeilen 122 bis 123 (und die Abschnitte der gesperrten Bereiche, Zeilen 41 bis 76).

**Turniere (hängt an Produktfrage P1: Startgeld und Modi)**
- alt (Zeile 123): „Ligen: Alle Spiele zwischen den Teams einer Liga zählen automatisch für die Tabelle. Turniere: von Veranstaltern, mit Startgeld, im Liga-, K.-o.- oder Gruppenmodus. Profi-Tag: …“
- neu (Entwurf, wenn P1 „nicht mehr anbieten“ ergibt): „Turniere: von Veranstaltern, im K.-o.-System: Wer verliert, scheidet aus. Ein Startgeld erhebt Socaz nicht.“ Ligen, Profi-Tag und Stadt-Challenge entfallen aus dieser Frage oder bekommen den Zusatz „kommt später“, solange die Seiten gesperrt sind.
- Code: `src/server/tournaments.ts:131` (nur K.-o.), `:133` (Startgeld 0).

**Gesperrte Bereiche**
- Entwurf: Die Hilfe blendet Fragen aus, deren Bereich im Turnier-Betrieb gesperrt ist (Liste: `src/lib/turnier-only.ts:17`, Funktion `pfadGesperrt`), statt sie zu beschreiben. Beispiel: „Wie fordere ich ein Team heraus?“ erscheint nicht, solange `/matchmaking`, `/suche` und `/lobby` gesperrt sind.
- Umsetzung: Code-PR bei w4 (Text und Bedingung), kein Rechtstext. Test: Quelltext-Wächter, der jede Hilfe-Frage einem Pfad zuordnet.

## 6. Reihenfolge der Umsetzung
1. Antworten der Kanzlei auf K5 bis K8 abwarten (Nutzer sammelt und gibt weiter).
2. Entwurf-PR für AGB, Datenschutz und Hausordnung (NEEDS-USER, markierte Wortlaut-Änderungen aus den Abschnitten 1 bis 3).
3. Hilfe-PR für w4 (Abschnitte 4, 4b und 5) kann vorher laufen, soweit sie nur das Beschriebene an den Ist-Stand anpasst (Profil, gesperrte Bereiche); Turniere erst nach P1.
