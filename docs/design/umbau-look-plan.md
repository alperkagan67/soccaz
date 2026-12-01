# Paket-Plan: die übrigen App-Seiten im Look der Musterseite

Status: **Entwurf zur Einordnung, ohne Termine.** Nur Reihenfolge und Aufwand in Task-Tagen (ein Writer, grob). Grundlage: `DESIGN.md` (Abschnitt „Musterseite „Turnier anlegen“: Rasengrün“), `docs/design/musterseite-look.md`, `docs/design/umbauplan-013.md` (Seitengruppen M3 bis M8) und `docs/ux/struktur.md`. Voraussetzung für jeden Schritt unten: die Musterseite ist abgenommen (frischer Generisch-Prüfer mit Impeccable) und gemergt; der Look der Musterseite bleibt bis dahin auf sie begrenzt (Schalter AUS).

## Was gilt für alle Seitengruppen

- **Ein Look, zwei Gerüste.** *Fokussiert* (Assistenten, Formulare mit mehr als einer Entscheidung: kein Kopf, keine Fußzeile, Fortschritt, Abbrechen) und *Standard* (Kopfzeile und Navigation bleiben; Hintergrund, Karten, Knöpfe und Schrift wie in der Musterseite). Lesende Seiten (Ranglisten, Listen) brauchen nur den Standard.
- **Tokens zuerst.** Die Werte stehen heute nur unter `.assistent-look`. Der erste Schritt ist, sie als Tokens und Bausteine in die gemeinsame Ebene zu heben (siehe Paket 0); danach holen die Seitengruppen nur noch Bausteine ab.
- **Bausteine aus der Musterseite**, die wiederverwendet werden: Hintergrund (Mähstreifen, Flutlicht, Platzmarkierung), `Karten` (Auswahl als große Karten), `Kachel` (Eingabe), `Zaehler`, `Schalter`, `Pillen`, Hauptknopf und leiser Knopf mit allen Zuständen, Infotext ohne Kasten, Spielerkarte (Zusammenfassung).
- **Pro Seitengruppe ein PR mit** allen sechs Impeccable-Befehlen einzeln, Kontrastmessung (AC-27), Tastatur- und Fokusprüfung, Tippflächen mindestens 44 px, `prefers-reduced-motion`, axe, Leistungsmessung am Handy und Erstnutzer-Test. Die Look-Entscheidung selbst ist mit der Musterseite getroffen und wird nicht je Gruppe neu verhandelt.
- **Gemeinsame Dateien** (`globals.css`, `layout.tsx`, Kopfzeile, Navigation) nur seriell und nur in Paket 0 und 1; zwei Writer parallel nur bei disjunkten Dateien.

## Reihenfolge und Aufwand

| Paket | Inhalt | Seitengruppen (Bestand) | Aufwand (Task-Tage) | Abhängigkeit |
|---|---|---|---|---|
| 0 Fundament | Tokens und Bausteine aus der Musterseite in die gemeinsame Ebene heben; Hintergrund als Seitenhülle (`PageShell`-Variante); Logo-Baustein; Hell-Fassung entscheiden (die Musterseite ist immer dunkel); Tests (Tokens, Kontrast, Selektoren) | `globals.css`, `ui/*` | 3 bis 4 | Musterseite gemergt; Entscheid zu Hell |
| 1 Gerüst | Kopfzeile und Navigation im neuen Look, Fußzeile ruhig; fokussiertes Layout als Layout-Option statt Selektor-Trick | Layout, Header, BottomNav, Footer | 3 bis 4 | Paket 0 |
| 2 Einstieg und Start | Startseite, Anmelden, Willkommen (Onboarding-Assistent), Einladung | `/`, `/anmelden`, `/willkommen`, `/einladung` | 4 bis 5 | Paket 1 |
| 3 Spielfluss | Spiel suchen, Meine Spiele, Lobby (Ampel bleibt Form plus Wort), Privatspiel, Bestätigung | `/app`, `/suche`, `/lobby`, `/app/privatspiel`, `/matchmaking` | 8 bis 10 | Paket 1; Zahlungs- und Lobby-Regeln aus 012/013 unverändert |
| 4 Turnier | Turnierliste, Turnierseite, Anmeldung, Kader, Bracket-Ansicht, Turnier-Betrieb des Veranstalters | `/turniere`, `/app/turniere/*` | 6 bis 8 | Paket 1; Musterseite „Turnier anlegen“ ist der Vorläufer |
| 5 Team und Profil | Teams, Teamseite (Teamkarte), Profil, Spielersuche, Ranglisten, Benachrichtigungen, Einstellungen | `/teams`, `/spieler`, `/rangliste`, `/app/teams`, `/app/benachrichtigungen`, `/app/einstellungen` | 5 bis 7 | Paket 1 |
| 6 Halle | Hallenbereich, Hallen-Onboarding (zwei Schritte mit vier Eingaben werden dabei auf höchstens drei verteilt), Anfragen, Kalender | `/halle`, `/hallen` | 4 bis 5 | Paket 1; Kalender-Schnittstelle aus K2 |
| 7 Recht und Hilfe | Hilfe, Kontakt, Impressum, Datenschutz, AGB, Hausordnung, Fehlerseiten (nicht gefunden, Fehler, offline), unter 16 | `/hilfe`, `/kontakt`, Rechtsseiten, `error.tsx`, `not-found.tsx`, `/offline`, `/unter-16` | 3 bis 4 | Paket 1; Rechtstexte inhaltlich unverändert |
| 8 Admin | Admin-Bereich (Desktop, Tabellen und Finanzen): nur Tokens und Knöpfe, kein Spielfeld-Hintergrund | `/admin` | 4 bis 6 | Paket 0; läuft unabhängig von 2 bis 7 |
| 9 Sonderflächen | Stream-Overlay, Profi-Tag, Ligen, Stadt-Challenge, Spielseiten außerhalb des Hauptflusses | `/overlay`, `/profitag`, `/ligen`, `/spiel`, `/spiele`, `/mitspieler` | 4 bis 6 | Paket 1 |

Summe grob 44 bis 59 Task-Tage; Pakete 2 bis 9 sind nach Paket 1 weitgehend unabhängig und können nacheinander oder, bei disjunkten Dateien, zu zweit laufen.

## Risiken und offene Entscheide

- **Hell oder nur dunkel:** Die Musterseite ist immer dunkel. Für die übrigen Seiten ist zu entscheiden, ob Hell bleibt (dann braucht jedes Paket eine zweite Messung und Bilder) oder ob die App dunkel wird. Das ändert den Aufwand von Paket 0 und aller folgenden um etwa ein Viertel.
- **Zweite Schrift:** Barlow Condensed ist nur für Zahlen und Überschriften der Musterseite eingebunden (selbst gehostet, OFL). Für die App ist die Ausweitung eine Entscheidung (Ladegewicht: zwei Dateien zu je rund 15 KB).
- **Hintergrund und Leistung:** zwei feste Ebenen ohne Animation; am Handy gemessen, auf der Hülle in Paket 0 gemeinsam zu halten (keine Seite baut eigene Verläufe).
- **Bestehende Tests:** Seiten, die heute Klassen wie `.card`, `.btn`, `.field` benutzen, werden nicht umgeschrieben, sondern über die Bausteine umgestellt; die Test-IDs bleiben (Wächter `ac5-urls-testids`).
- **Daten und Datenschutz:** der Look ändert keine Sichtbarkeit; Gestaltung deutet nichts an, was die Datenschutzregeln verbergen (PRODUCT.md, Sichtbarkeit).
