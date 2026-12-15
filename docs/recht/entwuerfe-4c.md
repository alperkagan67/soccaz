# Entwürfe zu Anwaltspaket 4c: Textänderungen (NEEDS-USER)

Status: **NEEDS-USER, Entwurf, Wortlaut nicht freigegeben; rechtlich nicht geprüft.** Die Rechtstexte (AGB, Datenschutz, Hausordnung) ändert nur der Nutzer; jede Änderung braucht vorher die Antwort der Kanzlei auf die zugehörige Frage (`docs/loop/KANZLEI-FRAGEN.md`, K5 bis K8 und K11 bis K20). Der Hilfe-Text (Abschnitte 4, 4b und 5) ist kein Rechtstext und ein normaler Text-Entwurf für w4. Grundlage: `docs/ux/anwaltspaket-4c-ist-verhalten.md` (Stand `origin/main` baa995ca).

Schreibweise: Marke „Socaz“ (Entscheid des Nutzers); in den Entwürfen ist sie schon so gesetzt. **Markiert** ist jede Änderung des Wortlauts mit „alt“ und „neu“. Nichts hier sagt, etwas sei rechtlich zulässig; wo eine Entscheidung offen ist, steht die Frage.

Umsetzung: Datei, Zeile und Tests stehen je Abschnitt; die Änderung selbst macht ein Entwurf-PR (NEEDS-USER, der Nutzer mergt), nicht dieser Entwurf.

## 1. AGB § 4 „Absage und Abmeldung“ (Befund 4c-1, 4c-2; Fragen K5, K6)
Datei: `src/app/agb/page.tsx` Zeilen 39 bis 48 (zwei Fassungen: Zahlungen AUS und AN).

**Fassung Zahlungen AN (Zeile 47)**
- alt: „Bis 24 Stunden vor Anstoß kann man sich kostenlos abmelden; es wird dann nichts berechnet. Sagt ein Team das Spiel ab oder kommt die Mindestzahl an Spielern nicht zusammen, wird ein bereits gezahlter Betrag vollständig erstattet. Gesetzliche Rechte bleiben unberührt.“
- neu (Entwurf, Korrektur #556): „Bis 48 Stunden vor Anstoß kannst du dich kostenlos abmelden; es wird dann nichts berechnet. Danach ist die Teilnehmerliste gesperrt; das gilt auch für Privatspiele. Sagt ein Team das Spiel ab oder kommen zur Frist nicht genug zahlende Spieler zusammen, findet das Spiel nicht statt und ein bereits gezahlter Betrag wird vollständig erstattet. Gesetzliche Rechte bleiben unberührt.“
- Änderungen: „24“ → „48 Stunden“; Satz „Danach ist die Teilnehmerliste gesperrt; das gilt auch für Privatspiele“ neu; „Mindestzahl an Spielern“ → „nicht genug zahlende Spieler zur Frist“. **„vollständig erstattet“ bleibt unverändert** (Entscheid des Orchestrators; keine Abschwächung).
- Beleg 48 Stunden (Ist-Verhalten, belegt): Frist-Modell `FIX_DEADLINE_HOURS = 48` (`src/lib/deadlines.ts:32`); Austritt gesperrt ab 48 Stunden vor Anstoß, bei kürzerem Vorlauf von Anfang an (`leaveClosedByTime`, `deadlines.ts:76-78`); `leaveClosed` sperrt außerdem nach der Abrechnung und bei Abbuchungszeilen (`src/server/wallet.ts:150-154`). **Privatspiele:** Die Sperre von 48 Stunden gilt für sie immer, auch ohne Zahlungen (`PRIVATE_LIST_LOCK_HOURS = 48`, `privateListLocked`, `wallet.ts:17-21`; im Frist-Modell `deadlineRulesActive`: Privatspiele immer, Teamspiele nur bei eingeschalteten Zahlungen). Austritt: `leaveLobby` (`src/server/lobby.ts:411`) wirft bei gesperrter Liste `LIST_LOCKED`.
- Beleg „vollständig erstattet“ (Ist-Verhalten, belegt): Zu jeder erfolgreichen Abbuchung entsteht genau eine Erstattungszeile über den vollen Betrag der Abbuchung (`amountCents: charge.amountCents`, `src/server/payments/charge.ts:26-34`, Kommentar „einzige, volle Erstattungszeile“); gesendet wird sie vom Erstattungs-Ablauf (`src/server/payments/refund.ts:315-357`). Einzige Ausnahme im Code: Hat die Zahlung einen offenen oder verlorenen Zahlungsstreit, entfällt die Erstattung (`cancelled_dispute`, `charge.ts:32`); die Absage bleibt davon unberührt.
- Frage K5 (Frist und Folge für Spiele mit und ohne Zahlungen) bleibt. **K6 ist durch den Entscheid „vollständig erstattet bleibt“ überholt**; übrig ist nur die enge Frage, ob der Text die Ausnahme „Zahlungsstreit“ nennen muss (K6 in `docs/loop/KANZLEI-FRAGEN.md` entsprechend angepasst).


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

## 3. Datenschutz „Was öffentlich sichtbar ist“ (Befund 4c-5; Korrektur #556: Ist-Stand und Ziel getrennt; Fragen K8, K11 bis K16)
Datei: `src/app/datenschutz/page.tsx` Zeile 51.

**Ist-Stand im Code (Beleg), nicht das Ziel:** „Öffentlich“ heißt heute **für angemeldete Mitglieder sichtbar**. Gäste werden auf die Anmeldung geleitet (`src/app/spieler/[id]/page.tsx:77`; Kommentar AC-17 in Zeile 15: Entscheid vom 24.11.); das Profil ist nie indexierbar (`robots: { index: false, follow: false }`, `page.tsx:19`). Privat: Andere sehen nur den Namen (`src/server/profiles.ts:61`); Plattform-Admins sehen auch private Profile (`isAdmin`, `profiles.ts:58-61`). Der Standard ist öffentlich für alle Konten (`users.profile_public` default true seit Migration 0009, `drizzle/0009_tough_eddie_brock.sql:78`).
**Stand nach #572 (Teil A gemergt, 97f32fa3, 2026-12-02) und Ziel:** Die Gäste-Sichtbarkeit ist **gebaut, aber nur auf ausdrückliche Wahl** (Entscheid „Profil wie bei Social Media“, Variante B, ersetzt den Entscheid vom 24.11.): Es gibt **zwei getrennte Einstellungen** je Konto, `profile_public` (für angemeldete Mitglieder) und `profile_guest_visible` (auch für Gäste ohne Anmeldung, **Standard aus** für alle Konten, nur zusammen mit „für Mitglieder“, CHECK `users_guest_visible_needs_public`; `drizzle/0065_profil_gaeste.sql`). Wer für Gäste einschaltet, bestätigt mit einem Häkchen „mindestens 18“; die Bestätigung wird **nicht gespeichert** (`src/lib/profil-gast.ts`). Gäste sehen bei gast-sichtbaren Profilen **nur** Name, Profilbild, Stadt, Spielstärke, Abzeichen, Teams und Ergebnisse (serverseitig gekürzt: ohne Ort, Tore, Karten, Spieler des Spiels, Elo-Verlauf, Beitrittsdatum; keine Kommentare, keine kommenden Spiele, kein Steckbrief; `docs/BETRIEB.md`). Suchmaschinen: Schalter `profile_index_enabled`, **Standard aus** (`noindex`, `/spieler/` gesperrt, keine Sitemap). Kommentare schreiben nur Angemeldete. Der **Willkommen-Schritt** zur Wahl folgt mit Paket 4c (Backlog 412); bis dahin gibt es die Wahl in den Einstellungen und im Hinweis auf dem eigenen Profil. **Text B gilt damit jetzt, in der Fassung unten** (nicht mehr „öffentlich als Standard“, und „unter 18 Standard privat“ ersetzt das Häkchen „mindestens 18“). **Entscheid K11 (Nutzer, t2q, 2026-12-02): Gäste sehen auf einem gast-sichtbaren Profil Profilbild, Name, Stadt, Position, Statistik (Spiele, Siege, Niederlagen, Tore, Elo), Abzeichen und Teams; NICHT kommende Spiele, Spielverlauf, Hallen, Orte und Uhrzeiten (die sehen nur angemeldete Mitglieder); unter 18 bleibt das Profil privat.** Der gemergte Code (#572) zeigt Gästen noch „Name, Profilbild, Stadt, Spielstärke, Abzeichen, Teams und Ergebnisse“ (`GAST_SICHT_TEXT`, `src/lib/profil-gast.ts`): Position und die Zahlen Spiele, Siege, Niederlagen, Tore fehlen dort, **Ergebnisse** (Spielverlauf) sind dort noch enthalten. Das ist ein Folge-PR (Backlog 418, w3); **Text B gilt in dieser Fassung erst nach diesem Folge-PR.**

- alt: „Dein Profil (Name, Stadt, Position, Statistik, Abzeichen, Teams, Ergebnisse) ist standardmäßig öffentlich. Du kannst es in den Einstellungen auf privat stellen. Deine Zuverlässigkeit …“
- neu A (passt zum heutigen Code, kann sofort): „Dein Profil (Name, Stadt, Position, Statistik, Abzeichen, Teams, Ergebnisse) ist standardmäßig für angemeldete Mitglieder sichtbar. Du kannst es in den Einstellungen auf privat stellen; dann sehen andere nur deinen Namen. Deine Zuverlässigkeit …“
- neu B (gilt nach dem Folge-PR zu K11, Backlog 418): „Dein Profil (Name, Stadt, Position, Statistik, Abzeichen, Teams, Ergebnisse) ist standardmäßig für angemeldete Mitglieder sichtbar. Wenn du es ausdrücklich möchtest, kannst du es auch für Gäste ohne Anmeldung sichtbar machen; Gäste sehen dann Profilbild, Name, Stadt, Position, Statistik (Spiele, Siege, Niederlagen, Tore, Elo), Abzeichen und Teams. Kommende Spiele, Spielverlauf, Hallen, Orte und Uhrzeiten sehen nur angemeldete Mitglieder. Dafür bestätigst du, dass du mindestens 18 Jahre alt bist; diese Bestätigung speichern wir nicht. Für Personen unter 18 Jahren bleibt das Profil privat. Stellst du dein Profil auf privat, sehen andere nur deinen Namen. Suchmaschinen indexieren Profile vorerst nicht. Kommentare schreiben nur angemeldete Mitglieder. Deine Zuverlässigkeit …“
- Felder eines Profils (Beleg `src/app/spieler/[id]/page.tsx`): Profilbild, Name, Spitzname, Stadt, Position, „dabei seit“, Trikotnummer, Lieblingsverein, Elo und Rang in der Stadt, Beschreibung, Statistik (Spiele, Siege, Tore, Karten, Serien u. a.), Kommende Spiele, Spielverlauf, Abzeichen, Teams. **Welche davon Gäste sehen dürfen, ist offen** (Frage K11): Text B nennt nur Profilbild bis Teams; Kommende Spiele und Spielverlauf sind eine eigene Entscheidung. **Umfang für Gäste: entschieden (K11), siehe Stand-Absatz.**
- Nicht ändern ohne Kanzlei: Absatz „Entwurf (nur dieser Absatz, noch nicht rechtlich geprüft)“ in Zeile 52.
- Offene Fragen (Kanzlei, nicht beantwortet): K8 (Name bei privatem Profil, Admin-Einsicht) und K12 bis K16, K19, K20. **K11 (Umfang für Gäste) ist entschieden; K18 (Spielort über das Profil) entfällt, weil Gäste vom Profil aus keine Ergebnisse, Orte und Uhrzeiten mehr sehen.**
- Vor Text B: Test je Stelle, die das Flag beachten muss (Teamseiten, Ranglisten, Spielerlisten, Export, Suche, Titel und Head); sonst bleibt Text A.

## 4. Hilfe „Wer sieht mein Profil?“ (kein Rechtstext)
Datei: `src/app/hilfe/page.tsx` Zeilen 132 bis 133.
- alt: „Standardmäßig ist es öffentlich (Name, Stadt, Position, Statistik, Teams). In den Einstellungen kannst du es auf privat stellen. Dein Geburtsdatum und deine E-Mail sieht niemand.“
- neu A (Ist, sofort): „Standardmäßig ist es für angemeldete Mitglieder sichtbar (Name, Stadt, Position, Statistik, Teams). In den Einstellungen kannst du es auf privat stellen; dann sehen andere nur deinen Namen. Dein Geburtsdatum speichern wir nicht; deine E-Mail sehen andere Nutzer nicht, die Plattform-Admins schon.“
- neu B (gilt nach dem Folge-PR zu K11): „In den Einstellungen kannst du dein Profil auch für Gäste ohne Anmeldung sichtbar machen; dann sehen Gäste Profilbild, Name, Stadt, Position, Statistik (Spiele, Siege, Niederlagen, Tore, Elo), Abzeichen und Teams. Kommende Spiele, Spielverlauf, Hallen, Orte und Uhrzeiten sehen nur angemeldete Mitglieder. Dafür bestätigst du, dass du mindestens 18 bist; unter 18 bleibt das Profil privat. Mit einem privaten Profil sehen andere nur deinen Namen. Dein Geburtsdatum speichern wir nicht; deine E-Mail sehen andere Nutzer nicht, die Plattform-Admins schon.“
- Änderung: „sieht niemand“ → genaue Aussage (Admin-Einsicht in die E-Mail belegt in 4b); Einschub zum privaten Profil.

## 4b. Einstellungen „Öffentliches Profil“ (Nachtrag zu 4c-5; kein Rechtstext, Text-Entwurf für w4; Fragen K8, K11)
Datei: `src/app/app/einstellungen/ProfileForm.tsx` Zeile 85.
- alt: „Andere sehen Name, Statistik, Abzeichen und Teams. Dein Geburtsdatum und deine E-Mail sieht niemand.“
- neu A (Ist): „Angemeldete Mitglieder sehen Name, Statistik, Abzeichen und Teams. Dein Geburtsdatum speichern wir nicht; deine E-Mail sehen andere Nutzer nicht, die Plattform-Admins schon.“
- neu B (gilt nach dem Folge-PR zu K11): „Für angemeldete Mitglieder sichtbar: Name, Statistik, Abzeichen und Teams, dazu kommende Spiele, Spielverlauf, Hallen, Orte und Uhrzeiten. Zusätzlich für Gäste ohne Anmeldung sichtbar (nur wenn du es wählst und mindestens 18 bist): Profilbild, Name, Stadt, Position, Statistik (Spiele, Siege, Niederlagen, Tore, Elo), Abzeichen und Teams. Privat: Andere sehen nur deinen Namen.“ Die Beschriftung „Öffentliches Profil“ bleibt für die Sichtbarkeit für Mitglieder.
- Befund: „sieht niemand“ stimmt nicht. Admins sehen die E-Mail-Adresse in der Nutzerverwaltung (`src/app/admin/nutzer/page.tsx:67`) und private Profile (`src/server/profiles.ts:61`, `isAdmin` lässt die Seite durch). **Geburtsdatum (geprüft):** Es wird nicht gespeichert, es gibt kein Feld in `users`; die Eingabe dient nur der Altersprüfung, gespeichert wird `ageConfirmedAt` (`src/server/actions.ts:37-52`, `docs/recht/datenliste.md:14`). Admins können es daher nicht sehen. Die Datenschutzerklärung nennt es trotzdem unter den Kontoangaben (`src/app/datenschutz/page.tsx:31`, „nur zur Altersprüfung, nicht öffentlich“): ob der Wortlaut so bleiben soll, steht als Zusatz in K8.
- **Kommentare (geprüft):** Es gibt sie (`src/db/schema-content.ts`, Ziele „player“, „team“ und „venue“ als Hallenbewertung). Schreiben können nur angemeldete, eingerichtete und nicht gesperrte Konten (`src/server/content.ts:39-40`; Hallenbewertung nur nach mindestens einem gespielten Spiel, `content.ts:44-46`); Gäste können nicht schreiben. Lesen können Gäste heute die Kommentare auf Hallen- und Teamseiten (Autoren als Initialen ohne Link, `src/components/Comments.tsx`); auf Spielerprofilen sehen Gäste heute nichts, weil sie zur Anmeldung geleitet werden. Mit „Profil für Gäste“ ist zu entscheiden, ob Gäste Kommentare auf öffentlichen Profilen lesen (Frage K11).
- Gleiche Aussage an drei Stellen: Hilfe (Abschnitt 4), Einstellungen (4b) und Datenschutzerklärung (Abschnitt 3; dort steht „nie öffentlich“ für Geburtsdatum und E-Mail, das stimmt). Wortlaut in allen drei Texten gleich halten, jeweils A oder B zusammen.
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
1. Antworten der Kanzlei auf K5, K7, K8, K12 bis K16, K19 und K20 (K11 entschieden, K18 entfällt) abwarten (K6 ist überholt, siehe Abschnitt 1) (Nutzer sammelt und gibt weiter).
2. Entwurf-PR für AGB, Datenschutz und Hausordnung (NEEDS-USER, markierte Wortlaut-Änderungen aus den Abschnitten 1 bis 3).
3. Hilfe-PR für w4 (Abschnitte 4, 4b und 5) kann vorher laufen, soweit sie nur das Beschriebene an den Ist-Stand anpasst (Profil, gesperrte Bereiche); Turniere erst nach P1.

## 7. Team-Pflicht: Einspringer und Privatspiele (Soll-Zustand, **gilt erst nach dem Code-PR „Team-Paket“**; Nachtrag Entscheid t2q Q3; Frage K17)
Diese Texte beschreiben das **künftige** Verhalten. Sie dürfen erst in AGB, Datenschutzerklärung und Hilfe stehen, wenn der Code gebaut und gemergt ist; sonst stimmt der Text nicht mit dem Verhalten überein (siehe 4c).

**Stand nach den Merges #565 und #569 (Beleg):** (a) **Turnier-Anmeldung nur mit vollständigem Team (ab 4 Mitgliedern)** ist gebaut (#569, `src/server/team-pflicht.ts`, Prüfung in `registerTeam`): Für **Turniere** gilt der Satz „Ein Team meldet der Captain erst an, wenn es vollständig ist“ schon heute; für **Privatspiele** und den automatischen Beitritt des Einspringers noch nicht. (b) Die Mindestzahl bereiter Spieler je Team folgt bei Privatspielen dem Spielformat (`mindestJeTeam`, #565, `src/lib/lobby-rules.ts`); die AGB-Aussage zur Abmeldung und Erstattung (Abschnitt 1) ist davon nicht berührt. (c) Marke „Socaz“ ist in den sichtbaren Texten umgestellt (#559); die Entwürfe nutzen sie schon.

**Ist-Stand (Beleg):** Ein Privatspiel legt zwei Wegwerf-Teams „Team Rot“ und „Team Blau“ an (`kind: "private"`, `src/server/privategame.ts:89-90`); Spieler treten per Einladungslink bei. Im Text der AGB, der Datenschutzerklärung und der Hilfe steht dazu heute nichts (`git grep` nach „Privatspiel“ in `src/app/agb`, `src/app/hilfe`, `src/app/datenschutz`: keine Treffer). Im Hilfe-Text zur Lobby steht: „Ist die Lobby öffentlich, können sich fremde Spieler als Ersatz eintragen. Ein Captain weist sie dem Team zu.“ (`src/app/hilfe/page.tsx:76`).

**Soll (Entscheid):** Ohne Team kein Spiel. Privatspiele laufen nur zwischen Teams: Der Captain meldet ein vollständiges Team an. Wer einspringt, wird **dauerhaft** normales Mitglied des Teams (sieht, was Mitglieder sehen); der Beitritt geschieht automatisch, einmal je Person und Spiel; ein Team hat höchstens 20 Mitglieder; der Captain kann Mitglieder entfernen.

### 7a. Datenschutzerklärung (Rechtstext, NEEDS-USER)
Ort: `src/app/datenschutz/page.tsx`, neuer Absatz bei „Was öffentlich sichtbar ist“ oder bei den Teams (Stelle legt der Nutzer mit der Kanzlei fest).
- neu (Entwurf, Soll): „Wenn du bei einem Spiel einspringst, wirst du automatisch Mitglied des Teams. Als Mitglied siehst du, was alle Mitglieder sehen (Teamseite, Kader, Mitteilungen des Teams), und die anderen Mitglieder sehen dich. Du wirst je Spiel nur einmal aufgenommen. Der Captain kann dich jederzeit aus dem Team entfernen; du kannst das Team auch selbst verlassen. Ein Team hat höchstens 20 Mitglieder.“
- Beleg Ist-Stand: nicht vorhanden. Umsetzung: das Team-Paket (Auftrag Teil B); Aufräumen des Altwegs: Backlog 401 und 402.
- Offen (Frage K17): Rechtsgrundlage, Information und Einwilligung beim automatischen Beitritt; Sichtbarkeit der Person für das Team.

### 7b. AGB (Rechtstext, NEEDS-USER)
Ort: `src/app/agb/page.tsx`, neuer Abschnitt (Platz und Nummer legt der Nutzer fest).
- neu (Entwurf, Soll): „Spiele finden zwischen Teams statt. Ein Team meldet der Captain erst an, wenn es vollständig ist. Wer bei einem Spiel einspringt, wird Mitglied des Teams; der Captain kann Mitglieder entfernen. Privatspiele sind Spiele zwischen zwei Teams.“
- Beleg Ist-Stand: nicht vorhanden; Verweis auf die Teilnahme im Abschnitt „Absage und Abmeldung“ (Abschnitt 1 oben): Die Abmeldefrist gilt je Teilnahme.

### 7c. Hilfe (kein Rechtstext, Text-Entwurf für w4)
Ort: `src/app/hilfe/page.tsx`, bei den Fragen zu Lobby und Spiel (nach Zeile 76).
- neu (Entwurf, Soll): Frage „Wie funktioniert ein Privatspiel?“ – „Ein Privatspiel läuft zwischen zwei Teams. Der Captain meldet sein vollständiges Team an und lädt das andere Team ein.“
- neu (Entwurf, Soll): Frage „Ich springe für ein Team ein. Was passiert?“ – „Du wirst automatisch Mitglied des Teams und siehst, was Mitglieder sehen. Der Captain kann dich später wieder entfernen; du kannst auch selbst gehen. Ein Team hat höchstens 20 Mitglieder.“
- alt: „Ist die Lobby öffentlich, können sich fremde Spieler als Ersatz eintragen. Ein Captain weist sie dem Team zu.“ – wird mit dem Code-PR angepasst (kein manuelles Zuweisen mehr, sondern automatischer Beitritt); bis dahin bleibt der alte Satz.

Tests (mit dem Code-PR): je Satz ein Quelltext-Wächter, der nur dann besteht, wenn der Code das Verhalten hat (Teamgröße 20, ein Beitritt je Person und Spiel, Captain entfernt).

