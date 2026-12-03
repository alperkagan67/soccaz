# Entscheide (Produktfragen) mit Empfehlung und Stand

Status: **drei Fragen entschieden (Orchestrator, über den Task Manager), eine wartet auf den Nutzer (Marke).** Stand 2026-12-02, `origin/main` 5200cc27. Je Frage stehen Ausgangslage, Optionen, Empfehlung und Entscheid. Die vier Fragen in `docs/ux/produktfragen-umbau.md` sind bereits entschieden und stehen hier nicht.

Grenzen: Ich habe den Code gelesen, aber nichts im Browser angesehen. **Rechts- und Steuerfragen beantworte ich nicht**; wo eine Frage eine rechtliche Seite hat, steht sie als Frage an die Kanzlei da, nicht als Auskunft.

## 1. Markenschreibweise „Socaz“ oder „Soccaz“ (Backlog 296): **wartet auf den Nutzer**
**Entscheid:** Der Nutzer entscheidet; bis dahin wird **nichts umgestellt** (weder Texte noch Wächter noch die Partner-Mappe).

- **Ausgangslage:** Logo, Wortmarke, Seitentitel, PWA-Name, Push, Karten, Beleg und AGB schreiben „Socaz“; „Soccaz“ steht in später geschriebenen Fließtexten (Zahlungen, Halle, Hilfe), im Repo-Namen, in Datenbanknamen und im Mandats- und Datenschutztext. Zählung und Fundstellen: `docs/ux/markenschreibweise.md`. Die Partner-Mappe nennt den Namen „offen“ (Anlagenverzeichnis).
- **Optionen:** (A) „Socaz“ überall sichtbar; (B) „Soccaz“ überall sichtbar (Logo-Bild und Domain-Standard müssten sich ändern); (C) zwei Schreibweisen (nicht sinnvoll).
- **Empfehlung: (A).** Es ändert nur Texte, kein Bild und keine Domain. „Soccaz“ bleibt als Entwicklungsname unsichtbar (Repo, Datenbanken, Schlüssel). Ein Quelltext-Wächter hält die Schreibweise danach fest. Aufwand 1 bis 2 Task-Tage ohne die Rechtstexte.
- **Rechtsseite (nur Frage):** Mandatstext, Datenschutz-Punkt und AGB-Text bei „Zahlungen AUS“ tragen teils „Soccaz“. Ob und wann sie angeglichen werden, ist eine Frage an die Kanzlei, nicht an die Agenten; bis dahin bleiben sie unverändert.
- **Folge der Entscheidung:** Backlog 296 erledigen, Satz im Anlagenverzeichnis der Partner-Mappe anpassen (dort Marke: „Socaz“, wenn (A)).

## 2. Position im Willkommen: Pflicht oder freiwillig (Backlog 302): **entschieden**
**Entscheid (Nutzer, ersetzt den früheren Entscheid „freiwillig, vorbelegt Flexibel“): KEINE Vorbelegung.** Die Position im Willkommen ist eine **Knopfgruppe Tor, Abwehr, Mittelfeld, Sturm, Flexibel**, **nichts vorausgewählt**, ein Klick, **Pflichtfeld**. Die Stadt ist ein **Auswahlfeld mit Suche**. Umsetzung: **w1 nach #551** (`PlayerOnboarding.tsx` liegt bei w1; die frühere Zuweisung an w4 entfällt).

- **Ausgangslage:** Im Willkommen (`PlayerOnboarding.tsx`) ist „Position“ ein Pflichtfeld (`required`) ohne Überspringen; zwei Erstnutzer-Tests (484, 486) haben das als Hürde gemeldet. Das Konto gilt erst nach dem Willkommen als eingerichtet. Die Seeds legen Test-Konten mit der Position „Flexibel“ an; „Flexibel“ ist also schon ein gültiger Wert.
- **Optionen:** (a) Pflicht bleibt; (b) freiwillig, vorbelegt mit „Flexibel“ (der Schritt bleibt sichtbar, ein Tippen auf „Weiter“ reicht); (c) Schritt entfällt, Position später im Profil.
- **Frühere Empfehlung (überholt):** (b) freiwillig und vorbelegt. Der Nutzer hat anders entschieden: Pflichtfeld ohne Vorbelegung, aber als Knopfgruppe mit einem Klick statt Auswahlliste.
- **Folge:** Die Spielerkarte und die Statistik bekommen weiter eine echte Position (auch „Flexibel“ ist eine Wahl); die Hürde der Erstnutzer-Tests (Auswahlliste, Überspringen unklar) wird durch die Knopfgruppe gelöst, nicht durch Wegfall der Pflicht. Ob die Knopfgruppe die Hürde wirklich löst, prüft der Erstnutzer-Test nach der Umsetzung.

## 3. Absagegrund in der Lobby und Datenschutz (Backlog 372): **entschieden**
**Entscheid: JA, (b).** Feste Gründe in der Lobby; der Freitext bleibt nur für Captain und Admin sichtbar. Die Datenschutzfrage zu Freitexten wird **gesammelt** in `docs/loop/KANZLEI-FRAGEN.md` (die Agenten beantworten sie nicht). Umsetzung: w3 (Lobby).

- **Ausgangslage:** Wird ein Spiel abgesagt, steht der Grund (`matches.cancel_reason`, Freitext von Captain oder Admin) in der Mitteilung und im Admin-Bereich; die Lobby zeigt nach der Absage nur „Dieses Spiel wurde abgesagt“ (`lobby/[id]/page.tsx:404`). Der Freitext kann Personenbezug enthalten (Name, Krankheit, Streit).
- **Optionen:** (a) so lassen; (b) in der Lobby eine **feste Auswahl** von Gründen zeigen (zum Beispiel „Halle nicht verfügbar“, „Zu wenig Spieler“, „Wetter/Höhere Gewalt“, „Sonstiges“); Freitext bleibt nur für Captain und Admin sichtbar; (c) den Freitext für alle Teilnehmer zeigen.
- **Empfehlung: (b).** Nutzer erfahren den Grund, ohne dass freier Text mit Personenbezug an alle Teilnehmer geht. Technisch ein Feld mehr (Kategorie) und eine Auswahl im Absagedialog; die Migration ist additiv, bestehende Absagen zeigen „Sonstiges“ oder nichts.
- **Rechtsseite (nur Frage):** Ob die Anzeige eines Grundes an Teilnehmer datenschutzrechtlich unbedenklich ist und was in die Datenschutzerklärung gehört, ist eine Frage an die Kanzlei. Ich schlage (b) vor, weil es die Menge an Freitext verringert, **nicht** weil ich die Rechtslage beurteile. Bis zur Antwort bleibt (a).

## 4. Hell oder nur dunkel (nach dem Look): **entschieden**
**Entscheid: nur dunkel, bestätigt.** Der Vorbehalt „Look-Abnahme durch den Nutzer“ entfällt: Die Abnahme sind Generisch-Prüfer und Erstnutzer-Test; es gehen keine Bilder an den Nutzer.

- **Ausgangslage:** Musterseite, Look-Fundament (#526), Startseite und Meine Spiele (#527, #532, #546) sind im dunklen Rasengrün und laufen hinter dem Schalter (AUS), auch bei hellem System dunkel. Die übrigen Seiten haben noch beide Themen. `docs/design/umbau-look-plan.md` rechnet: Bleibt Hell, braucht jedes Paket eine zweite Messreihe (Kontrast, axe) und zweite Bilder; das macht etwa ein Viertel mehr Aufwand je Paket.
- **Optionen:** (a) nur dunkel (das Look-Paket ersetzt die helle Variante); (b) beides, helle Variante pflegen; (c) dunkel als Standard, hell nur auf Wunsch (Einstellung).
- **Empfehlung: (a).** Das Produkt ist abendlicher Hallenfußball auf dem Handy; die Musterseite wurde im Erstnutzer-Test bestanden, das Fundament ist schon „dunkel auch bei hellem System“. Eine Variante spart etwa ein Viertel des Aufwands je Paket und halbiert die Kontrastmessung. Hell wäre nachrüstbar, weil die Farben als Variablen liegen (`look-fundament.md`).
- **Hinweis:** Lesbarkeit im hellen Tageslicht (Handy im Freien) habe ich nicht gemessen; der Erstnutzer-Test am Handy deckt sie ab.
- **Folge:** V2 in `umbau-reihenfolge.md` ist entschieden; der Schalter bleibt AUS bis Paket 4.

## Stand
| Frage | Stand | Umsetzung |
|---|---|---|
| 1 Marke (296) | wartet auf den Nutzer; nichts umstellen | – |
| 2 Position (302) | entschieden (Nutzer): Pflicht, keine Vorbelegung, Knopfgruppe Tor/Abwehr/Mittelfeld/Sturm/Flexibel; Stadt als Auswahlfeld mit Suche | w1, nach #551 |
| 3 Absagegrund (372) | entschieden: feste Gründe, Freitext nur Captain/Admin; Datenschutzfrage in `KANZLEI-FRAGEN.md` | w3 (Lobby) |
| 4 Hell/dunkel | entschieden: nur dunkel | w1 (Look) |
