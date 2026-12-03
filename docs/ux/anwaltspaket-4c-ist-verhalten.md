# Anwaltspaket 4c: Text gegenüber tatsächlichem Verhalten (Ist-Analyse)

Status: **Analyse, nur Lesen. Es wurde kein Code und kein Rechtstext geändert.** Stand `origin/main` 5200cc27, 2026-12-02. Aufgabe: Was tun die AGB-Abmeldefrist, die Hilfe (K.-o.-Turnier, gesperrte Bereiche), die Profil-Sichtbarkeit und die Hausordnung (Sperre) im Code **tatsächlich**, verglichen mit dem Text.

Grenzen: Ich habe den Quelltext gelesen, nichts ausgeführt und nichts im Browser angesehen; die Zeilen sind die auf `origin/main`. **Rechts- und Steuerfragen beantworte ich nicht**: Die Änderungsvorschläge sind Entwürfe für den Nutzer und die Kanzlei (NEEDS-USER), keine rechtliche Bewertung. Die Rechtsfragen stehen unten als Fragen und gehören in `docs/loop/KANZLEI-FRAGEN.md`.

## 1. Ergebnis auf einen Blick
| Nr | Text | Aussage im Text | Tatsächliches Verhalten | Abweichung |
|---|---|---|---|---|
| 4c-1 | AGB § 4 (Abmeldung) | Abmelden bis 24 Stunden vor Anstoß, kostenlos | Austritt ist ab **48 Stunden** vor Anstoß gesperrt (Frist-Modell), bei Anlage unter 48 Stunden von Anfang an, und nach Abrechnung oder Abbuchung | **Ja, deutlich** |
| 4c-2 | AGB § 4 (Absage, Mindestzahl) | Bei Mindestzahl-Verfehlung vollständige Erstattung | Frist-Modell kennt die Frist 48 h bzw. 1-h-Abbruch; eine feste Mindestzahl 8 gilt dort nicht mehr (Backlog 55) | **Zu klären** (nicht abschließend gelesen) |
| 4c-3 | Hilfe „Ligen, Turniere, Profi-Tag“ | Turniere im Liga-, K.-o.- oder Gruppenmodus; Ligen, Profi-Tag, Stadt-Challenge | Neue Turniere werden nur als **K.-o.** angelegt; im Turnier-Betrieb sind Ligen, Profi-Tag, Overlay u. a. **gesperrt** | **Ja** |
| 4c-4 | Hilfe zu gesperrten Bereichen | Hilfe beschreibt Bereiche (Spiel suchen, Lobby, Ligen, Profi-Tag) als vorhanden | Im Turnier-Betrieb (`TURNIER_ONLY`) sind sie gesperrt („Kommt bald“) | **Ja, je nach Betriebsart** |
| 4c-5 | Datenschutz / Hilfe „Wer sieht mein Profil?“ | Profil standardmäßig öffentlich; privat in den Einstellungen; Geburtsdatum und E-Mail nie sichtbar | Entspricht dem Code; Details unten (Teile fehlen im Text) | **Gering** |
| 4c-6 | Hausordnung „Folgen“ | Bei Sperre werden offene Zahlungen und Reservierungen ordnungsgemäß abgewickelt | Sperre setzt nur `bannedAt` und meldet das Konto ab; **keine Abwicklung** von Zahlungen, Reservierungen oder Spielteilnahmen im Code gefunden | **Ja** |

## 2. Je Text

### 4c-1 AGB § 4, Abmeldefrist
- **Text** (`src/app/agb/page.tsx:39-48`): „Bis 24 Stunden vor Anstoß kann man sich kostenlos abmelden; es wird dann nichts berechnet.“ In der Fassung „Zahlungen AUS“ als `[ENTWURF, vom Betreiber zu bestätigen]` mit derselben 24-Stunden-Aussage.
- **Code:**
  - `leaveLobby` (`src/server/lobby.ts:409-423`) ruft `leaveClosed` auf und wirft bei gesperrter Liste `LIST_LOCKED`.
  - `leaveClosed` (`src/server/wallet.ts:150-154`): gesperrt, wenn Abbuchungszeilen existieren; im Frist-Modell (Privatspiele immer, Teamspiele nur bei eingeschalteten Zahlungen) gesperrt, wenn das Spiel abgerechnet ist **oder** Zahlen und Bereit möglich sind **und** `leaveClosedByTime` gilt; sonst `privateListLocked` (nur Privatspiele, 48 Stunden `PRIVATE_LIST_LOCK_HOURS`, `wallet.ts:17-21`).
  - `leaveClosedByTime` (`src/lib/deadlines.ts:76-78`): gesperrt, wenn weniger als `FIX_DEADLINE_HOURS` = **48** Stunden (`deadlines.ts:32`) bis zum Anstoß.
  - Die „24 Stunden“ kommen im Code nur im Altpfad vor: Wertung bei kurzfristigem Austritt (`lobby.ts:~416-418`, nur Teamspiel ohne Zahlungen oder Altspiel, nur wenn „bereit“) und in der Lobby-Bestätigungsfrist (`deadlines.ts:1`, `LOBBY_MIN_LEAD_HOURS`).
- **Ist:** Mit Zahlungen AN gilt die Sperre ab 48 Stunden (nicht 24); danach ist **kein** Austritt möglich, auch nicht gegen Gebühr. Bei Teamspielen mit Zahlungen AUS gibt es keine Austrittssperre (nur die Zuverlässigkeits-Wertung unter 24 Stunden). Ein „Abmelden bis 24 Stunden“ stimmt für keinen der Fälle genau.
- **Entwurf der Änderung (NEEDS-USER, Kanzlei prüft):** „Bis 48 Stunden vor Anstoß kannst du dich abmelden; es wird dann nichts berechnet. Danach ist die Teilnehmerliste gesperrt.“ Für „Zahlungen AUS“: Der Satz bleibt `[ENTWURF]`; ob ohne Zahlungen überhaupt eine Frist genannt wird, ist offen (Frage F1).
- **Gegenprobe zur Absage:** Das Frist-Modell sagt ein Spiel ab, wenn zur Frist nicht genug zahlende Spieler da sind; der Text „Mindestzahl an Spielern“ (4c-2) ist damit im Frist-Modell nicht mehr die feste Zahl 8 (Vertrag 008 Nr. 6, Backlog 55). Wortlaut „Mindestzahl“ entweder streichen oder durch „wenn nicht genug Spieler zur Frist bereit sind“ ersetzen. Das ist ein Textvorschlag, kein Befund über die Rechtslage.

### 4c-2 AGB § 4, Absage und Erstattung
- **Text** (`agb/page.tsx:47`): „Sagt ein Team das Spiel ab oder kommt die Mindestzahl an Spielern nicht zusammen, wird ein bereits gezahlter Betrag vollständig erstattet.“
- **Code:** Abbuchungen laufen im Kartenmodell nur zur Frist (Verträge 012); Erstattung auf die Karte (`src/server/payments/refund.ts`). Ob „vollständig“ in **allen** Absagefällen gilt (zum Beispiel Absage durch Admin 1, gescheiterte Abbuchung, Streit), habe ich nicht fallweise geprüft.
- **Ist:** nur teilweise belegt; als „zu klären“ markiert. Vorschlag: nicht ändern, bis ein Fallkatalog aus `refund.ts` und den Verträgen 012 vorliegt (Auftrag: ein Test je Fall).

### 4c-3 Hilfe „Was sind Ligen, Turniere und der Profi-Tag?“
- **Text** (`src/app/hilfe/page.tsx:122-123`): Turniere „von Veranstaltern, mit Startgeld, im Liga-, K.-o.- oder Gruppenmodus“; Ligen, Profi-Tag, Stadt-Challenge als Funktionen.
- **Code:** `createTournament` legt `format: "knockout"` fest (`src/server/tournaments.ts:131`); `entryFeeCents: 0` (`:133`), das Startgeld ist also im Anlegen nicht vorgesehen. `groups_ko` kommt im Lesecode noch vor (`:1108`), aber nicht beim Anlegen.
- **Ist:** Das Anlegen kennt nur K.-o. ohne Startgeld; „Liga-“ und „Gruppenmodus“ und „Startgeld“ sind im Text nicht (mehr) belegt.
- **Entwurf (Hilfe ist kein Rechtstext, aber Teil des Pakets):** „Turniere: von Veranstaltern, im K.-o.-Modus.“ Ligen, Profi-Tag und Stadt-Challenge streichen oder als „kommt später“ kennzeichnen, solange sie gesperrt sind (siehe 4c-4). Ob „Startgeld“ entfallen soll, ist eine Produktfrage (P1).

### 4c-4 Hilfe und gesperrte Bereiche (Turnier-Betrieb)
- **Code:** `src/lib/turnier-only.ts:17` sperrt im Turnier-Betrieb `/matchmaking`, `/suche`, `/hallen`, `/halle` (Ausnahme: Hallenzugang), `/rangliste`, `/mitspieler`, `/ligen`, `/overlay`, `/profitag`, `/lobby`, `/spiel`, `/app/privatspiel`, `/app/suche`, `/api/lobby`, `/api/spiele`. Server-Aktionen prüfen unabhängig (`assertBereichOffen`, `src/server/turnier-only.ts`). Offen bleiben Turniere, Teams, Profil, Anmeldung, Hilfe.
- **Text:** Die Hilfe (`hilfe/page.tsx:41-76`, „Spiel suchen“, „Lobby“, „Ersatz eintragen“, „Mitspieler gesucht“) beschreibt diese Bereiche ohne Hinweis.
- **Ist:** In der Betriebsart Turnier-Betrieb führen diese Beschreibungen zu gesperrten Seiten („Kommt bald“). Ob der Betrieb beim Versand der Mappe im Turnier-Betrieb ist, entscheidet nicht die Dokumentation; die Hilfe sollte je Betriebsart nur Offenes zeigen.
- **Entwurf:** Die Hilfe liest dieselbe Liste wie die Navigation (`pfadGesperrt`) und blendet Abschnitte aus gesperrten Bereichen aus; Text für Fragen, die nur dort gelten, entfällt im Turnier-Betrieb. Umsetzung als Code-PR (nicht Teil dieser Analyse).

### 4c-5 Profil-Sichtbarkeit
- **Text:** Datenschutz (`src/app/datenschutz/page.tsx:50-52`): Profil (Name, Stadt, Position, Statistik, Abzeichen, Teams, Ergebnisse) standardmäßig öffentlich, privat in den Einstellungen; Zuverlässigkeit sehen nur du, deine Team-Admins und die Plattform; Geburtsdatum und E-Mail nie öffentlich; Teamwertung ab vier Mitgliedern (Entwurf); Bilder nur für angemeldete Nutzer (Entwurf). Hilfe `:132-133`: Name, Stadt, Position, Statistik, Teams; „Dein Geburtsdatum und deine E-Mail sieht niemand.“
- **Code:**
  - Standard öffentlich: `profilePublic` default `true` (`src/db/schema.ts:41`); Schalter in den Einstellungen (`ProfileForm.tsx:82`, gespeichert `account.ts:46`).
  - Privat: Nur Besitzer und Admin sehen die Seite; für alle anderen kommt „hidden“ mit dem Namen (`src/server/profiles.ts:61`). **Der Name bleibt also sichtbar**, auch bei privatem Profil.
  - Gelöschte oder gesperrte Konten: kein Profil (`profiles.ts:58`); gelöschte Konten werden auf `profilePublic: false` gesetzt (`account.ts:288`).
  - Weitere Sichtbarkeit: „Mitspieler gesucht“ zeigt nur öffentliche Profile (`src/server/freeplayers.ts:43`).
  - Ob Spielerkarte, Ranglisten, Teamseiten und Spieler in Spielen das Flag **ebenfalls** beachten, habe ich nicht gelesen.
- **Ist:** Der Text stimmt im Kern. Abweichungen: (a) Bei privatem Profil bleibt der **Name** sichtbar; der Text sagt nur „auf privat stellen“. (b) Die Sichtbarkeit in Teams, Ranglisten und Spielen ist nicht belegt. (c) „Dein Geburtsdatum … sieht niemand“ ist zu prüfen gegen Admin- und Export-Sichten (nicht gelesen).
- **Entwurf (NEEDS-USER):** „Wenn du dein Profil auf privat stellst, sehen andere nur deinen Namen.“ Danach Gegenprüfung (Test) der Stellen aus (b), bevor „nur du“ zugesagt wird.

### 4c-6 Hausordnung „Folgen“ (Sperre)
- **Text** (`src/app/hausordnung/page.tsx:27`): „Verwarnung, Entfernen von Inhalten, zeitweise oder dauerhafte Sperre. Bei einer Sperre werden offene {Zahlungen und }Reservierungen ordnungsgemäß abgewickelt.“ Und Zeile 17: „Wer Ergebnisse fälscht, wird gesperrt.“
- **Code:** `setBanned` (`src/server/admin.ts:160-171`) setzt nur `bannedAt` (Grund mit mindestens 3 Zeichen im Protokoll), Admin-Konten sind ausgenommen, kein Selbstsperren. Wirkung: `getUser` liefert `null` (`src/server/session.ts:20`), die Anmeldeseite zeigt den Sperrtext (`anmelden/page.tsx:16-29`), Kartenhinterlegung wird verweigert (`card-setup.ts:40`, `stored-card.ts:39`), Mitteilungen gehen nicht mehr an gesperrte Admins/Spieler (`charge-notify.ts:16`). **Nicht gefunden:** automatisches Entfernen aus Lobbys, Stornieren oder Erstatten offener Reservierungen oder Abbuchungen, Beenden des Teamplatzes.
- **Ist:** „Ordnungsgemäß abgewickelt“ ist im Code **keine** Funktion der Sperre; es geschieht, wenn überhaupt, durch Frist-Job und Admin von Hand. Zeitweise Sperre: Es gibt nur Sperren/Entsperren, **keine Dauer**.
- **Entwurf (NEEDS-USER):** (a) Text ehrlich fassen: „Gesperrte Konten können sich nicht mehr anmelden. Bestehende Teilnahmen und Zahlungen bearbeiten wir im Einzelfall.“ oder (b) Funktion bauen (eigene Aufgabe, Geldnähe: security-reviewer, zwei CI-Läufe). Empfehlung (a) bis (b) entschieden und umgesetzt ist. „Zeitweise“ nur nennen, wenn es eine Dauer gibt (Produktfrage P2).
- **Prüfhinweis:** Ob eine Sperre laufende Abbuchungen anhält, habe ich nicht belegt; die gelesenen Zahlungsdateien prüfen `bannedAt` nur bei Neuhinterlegung der Karte.

## 3. Offene Fragen
**Fragen an die Kanzlei (nur gesammelt, nicht beantwortet; nach `docs/loop/KANZLEI-FRAGEN.md` übertragen):**
- F1 (AGB § 4): Welche Abmeldefrist und welche Folge (kostenfrei / Sperre) darf der Text für Spiele **mit** und **ohne** Zahlungen nennen, wenn der Code ab 48 Stunden sperrt?
- F2 (AGB § 4): Ist „vollständig erstattet“ für alle Absagefälle zutreffend formuliert, oder braucht der Text Fallunterscheidungen?
- F3 (Hausordnung): Darf „Sperre“ ohne Abwicklung offener Zahlungen im Text stehen, und welche Aussage zu offenen Zahlungen und Reservierungen ist zulässig?
- F4 (Datenschutz/Hilfe): Genügt „Dein Profil ist öffentlich oder privat“, wenn bei privatem Profil der Name sichtbar bleibt?

**Produktfragen an den Orchestrator:**
- P1: Startgeld und die Modi Liga und Gruppen bei Turnieren: nicht mehr anbieten (Text streichen) oder später bauen?
- P2: „Zeitweise Sperre“: eine Dauer bauen (Feld, Ablauf, Entsperren durch Job) oder das Wort streichen?

## 4. Nicht belegt
- Fallkatalog der Erstattungen (4c-2) und die Teamspiele ohne Zahlungen im Detail.
- Sichtbarkeit privater Profile in Teamseiten, Ranglisten, Spielerlisten und Export.
- Wirkung einer Sperre auf laufende Abbuchungen und Teamplätze.
- Betriebsart des Servers beim Versand der Mappe.

## 5. Weiterer Weg
Je Text ein eigener Entwurf-PR (Rechtstexte NEEDS-USER, Wortlaut-Änderungen markiert). Reihenfolge nach dem Auftrag: 4a (Socaz), 4b (Turnier-Formular), 4c (diese Texte), 4d, 4e; das Anwaltspaket A1–A7 danach mit neuem Stand.
