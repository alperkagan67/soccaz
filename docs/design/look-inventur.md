# Look-Inventur: alle Seiten und ihr Stand

Stand: Stapel Paket B (`feat/look-paket-b-v3`) + Paket C (L6b, L7c, L7b), Datum 2026-12-03. Grundlage: jede `page.tsx` unter `src/app/` (nach den Layouts mit `LookHuelle` und den Weichen `lookAn()` in den Seiten). Der Schalter `look_start_enabled` steht auf AUS; alle Angaben gelten für „Schalter AN“, bei AUS ist jede Seite Zeichen für Zeichen die bisherige.

**Stufen:** **K** = Look-Komposition (eigener Aufbau oder Gestaltung per Attribut, gemessen und geprüft) · **H** = nur Hülle (dunkle Haut, kompakte Fußzeile, Seiteninhalt unverändert) · **–** = ausgeschlossen oder bewusst hell (alt).

## K: Look-Komposition (25 Seiten)
| Route | Paket | Anmerkung |
|---|---|---|
| `/` | Start | Hero, Spielarten, Schritte |
| `/anmelden`, `/willkommen`, `/einladung/[token]` | Neuling (4b) | Assistent mit Look-Haut, Marker-Fix gegen Aufblitzen |
| `/app` | App | Meine Spiele, erste Schritte |
| `/turniere`, `/turniere/[id]` | 5b-2 | Liste, Kopf mit Status, Baum (5b-2c, ab 1024 px Gitter) |
| `/teams`, `/spieler`, `/spiele` | L4c | Listen mit Kopf und Zeilen-Karten |
| `/rangliste`, `/mitspieler`, `/ligen` | L7c | Listen nach demselben Muster |
| `/teams/[slug]` | 5b-1 | Teamkopf, Kader, Statistik |
| `/spiele/[id]`, `/spieler/[id]` | L7b | Gestaltung per Attribut, Panels unverändert, Gast-Sicht unverändert |
| `/lobby/[id]` | L3 | Kopf mit Stand, eine Hauptaktion |
| `/app/teams/neu` | L4a | Team gründen |
| `/app/einstellungen` | L4b | Abschnitte als Karten, Formulare unverändert |
| `/halle`, `/halle/kalender`, `/halle/mitarbeiter`, `/halle/anfragen` | L6a, L6b | Halle-Rolle; Zusage/Anfragen unverändert |
| `/app/look-vorschau` | Fundament | nur Admin, Bausteine-Vorschau |
| `/spiel/[token]` | L7d | Einladung zum Privatspiel (Gast-Sicht): Gestaltung per Attribut, Inhalt unverändert, Token in keinem Attribut (Wächter `look-einladung.test`) |

## H: nur Hülle (19 Seiten)
| Route | Hinweis | Priorität der Lücke |
|---|---|---|
| `/matchmaking`, `/suche`, `/suche/[id]` | Kernweg „Spiel suchen“; Entscheid Backlog 422 (Zusammenführung) steht aus | **1 (L7a)** |
| `/app/suche/neu`, `/app/privatspiel/neu` | Spielanfrage-Assistenten (R1), Assistent-Haut vorhanden bzw. zu prüfen | 2 |
| `/app/turniere/neu`, `/app/turniere/neu/fertig/[id]` | Turnier-Assistent mit eigener Look-Haut (`assistent-look.css`) | 3 (Feinschliff) |
| `/app/benachrichtigungen` | Mitteilungen, Einstellungen-Verwandter | 2 |
| `/lobby/offen/[entryId]`, `/lobby/[id]/uebersicht` | Lobby-Nebenseiten | 2 |
| `/ligen/[id]`, `/profitag`, `/profitag/[id]` | Liga-Tabelle, Profi-Tag | 3 |
| `/hilfe`, `/datenschutz`, `/agb`, `/impressum`, `/hausordnung` | Lesetext-Haut (5a-3b); Inhalte sind Rechtstexte: nie ändern | 4 (Hilfe-Feinschliff) |

## –: ausgeschlossen oder hell (28 Seiten)
| Route | Grund |
|---|---|
| `/admin/*` (20 Seiten inkl. Finanzen, Hallen, Moderation, Nutzer, Protokoll, Zahlungsstreit) | Admin-Teil bewusst hell und nüchtern; Look-Umbau nur als eigener Auftrag (w2 L9) |
| `/admin/einstellungen` | enthält den Schalter selbst (Rückfall muss immer funktionieren) |
| `/hallen`, `/hallen/[id]` | Look: Hülle per Layout (Sperre innen), Titel und Zeilen im Look-Aufbau, Wächter `look-hallen.test`; Messung auf die ersten 15 Zeilen begrenzt (keine Paginierung, Backlog) |
| `/turniere/[id]/druck`, `/overlay/[id]` | Druck und Stream-Overlay: eigene Darstellung |
| `/kontakt`, `/unter-16` | Look klein: nur die Hülle per Layout (wie `/hilfe`), Seiten unverändert (Wächter `look-sonderseiten.test`) |
| `/offline` | bleibt hell: statischer Rückfall ohne Schalter-Zugriff |
| `/dev/komponenten` | Entwickleransicht |

## Reihenfolge der Lücken
1. **L7a** Spiel suchen (`/matchmaking`, `/suche`, `/suche/[id]`): nach Entscheid 422; Erstnutzer-Kernweg.
2. Assistenten und Mitteilungen (`/app/suche/neu`, `/app/privatspiel/neu`, `/app/benachrichtigungen`) und Lobby-Nebenseiten (`/lobby/offen/[entryId]`, `/lobby/[id]/uebersicht`; `/spiel/[token]` ist seit L7d im Look).
3. `/ligen/[id]`, `/profitag*`, Turnier-Assistent-Feinschliff.
4. Hilfe-Feinschliff (Aufklapp-Fragen, Suche); Rechtstexte bleiben unverändert.
5. Sonderseiten: `/kontakt` und `/unter-16` im Look (erledigt), `/offline` bleibt bewusst hell; Admin nur als eigener Auftrag.

Wirkung: bis Stufe 1 ist jede Seite, die ein Erstnutzer auf dem Weg Start → Anmelden → Willkommen → App → Team gründen/Spiel suchen → Lobby betritt, in K oder H; Stilbrüche (hell/dunkel) gibt es dank Hülle und Marker nicht.
