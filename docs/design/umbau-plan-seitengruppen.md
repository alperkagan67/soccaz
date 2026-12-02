# Umbau: Reihenfolge und Aufwand je Seitengruppe

Grundlage: `DESIGN.md` (Richtung F „Spielerkarte“ mit den Regeln „Schritt für Schritt“, Ein-Gedanke-Regel und Nur-Mögliches-Regel), `docs/design/umbauplan-013.md` (Meilensteine M2 bis M8, Aufwand in Task-Tagen eines Writers) und `docs/ux/struktur.md` (Funde je Rolle). Der Plan nennt **keine Termine**: nur Reihenfolge, grober Aufwand und Abhängigkeiten. Die Look-Entscheidungen selbst (Musterseite, Look-Plan) stehen in den Dokumenten von w1 und werden hier nicht wiederholt.

**Grenzen dieses Entwurfs.** Der Umsetzungsstand je Seite (welche Gruppe schon im neuen Look ist) ist hier **nicht geprüft**; die Spalte „Zustand“ stützt sich auf `umbauplan-013.md` und `struktur.md`. Der Aufwand ist die Schätzung aus 013 (Task-Tage), nicht neu gemessen. Vor dem Start einer Gruppe den Ist-Stand je Seite im Browser prüfen.

## 1. Regeln für jede Gruppe
- Reihenfolge der Arbeit je Seite: erst Ablauf und Texte (R1, R2, Nur-Mögliches-Regel), dann Look nach `DESIGN.md`.
- Abnahme je Gruppe: Erstnutzer-Test (Regel R2) in Nutzersprache, Handy 390 px und Desktop 1280 px, hell und dunkel; Kontrasttest bleibt grün.
- Gemeinsame Dateien (`globals.css`, Layout, Header, Navigation, `src/components/ui/*`) nur **seriell**, nie von zwei Writern gleichzeitig. Zwei Gruppen laufen nur parallel, wenn ihre Dateilisten disjunkt sind (Dateiliste vorab an den Task Manager).
- Neue Seiten ohne Guthaben (Altmodell ist entfernt, siehe `docs/BETRIEB.md`).
- Pro Gruppe ein kleiner PR je Teilstrecke, nicht ein Sammel-PR.

## 2. Seitengruppen
| Nr | Gruppe | Routen (`src/app/…`) | Rolle | Zustand und bekannte Funde | Aufwand (Tage) |
|---|---|---|---|---|---|
| G0 | Grundlage | `globals.css`, `src/components/ui/*` (`Button`, `PageShell`, `PageHeader`, `StateMessage`, `StatusBadge`, `ConfirmDialog`, `Form`, `DateTimeField`, `Assistent`), Navigation | alle | Bausteine vorhanden; Tokens der Richtung F sind laut `DESIGN.md` Entwurf; Assistent kann noch keine bedingten Schritte, Vorbelegung zwischen Schritten, „Ändern“ aus der Zusammenfassung | 4–6 |
| G1 | Einstieg und Anmeldung | `page.tsx` (Start), `anmelden`, `willkommen`, `einladung`, `unter-16`, `offline`, Dateien `not-found.tsx` und `error.tsx` (keine Routen-Ordner) | Gast, Neuling | Erstnutzer-Test „Ich möchte mich anmelden“ ist bestanden (#486); offen u. a. Backlog 302 bis 304 | 3–4 |
| G2 | Meine Spiele und Spiel suchen | `app` (Übersicht), `app/suche`, `app/privatspiel`, `suche`, `matchmaking`, `spiele`, `spiel` | Spieler, Captain | Hauptweg der Spieler; Begriffe „Lobby aufmachen“, „Offene Suchen“, „Spiel suchen“ irreführend (Backlog-Vermerk) | 5–6 |
| G3 | Lobby | `lobby/[id]`, `lobby/offen` | Spieler, Captain | Zahlungsnahe Abläufe (Bereit, Freigabe, Zurücknehmen): nur mit `security-reviewer`; Texte und Zustände ändern, Logik nicht | 4–5 |
| G4 | Team, Profil, Mitspieler, Ranglisten | `app/teams`, `teams`, `spieler`, `mitspieler`, `rangliste`, `app/einstellungen`, `app/benachrichtigungen` | Spieler | Karten (`PlayerCard`, `TeamCard`), Listen als einfache Zeilen; Sichtbarkeitsmatrix für Gäste beachten. `app/guthaben` gehört nicht zum Umbau: `src/app/app/guthaben/page.tsx` ist nur noch eine Weiterleitung auf `/app` (012 M6a); Entfernen der Datei ist ein eigener kleiner Backlog-Punkt | 5–7 |
| G5 | Turniere (Spieler, Captain, Veranstalter) | `turniere`, `turniere/[id]`, `app/turniere` | Spieler, Captain, Veranstalter | Veranstalter-Teil laut `struktur.md` nicht im Browser geprüft; „Turnier anlegen“ als Assistent (siehe dort); Wiederfinden nach der Anmeldung | 5–6 |
| G6 | Hallen (öffentlich und Betreiber) | `hallen`, `halle`, `halle/anfragen`, `halle/kalender` | Gast, Hallenbetreiber | Du-Anrede in `/halle` im Gange; Kalender (#484); Hallenbetreiber finden den Weg nur über Fußzeile, Hallenliste, Hilfe und Kontakt (Backlog 305, 311) | 3–4 |
| G7 | Hilfe, Rechtliches, Fußzeile, Overlay | `hilfe`, `kontakt`, `agb`, `datenschutz`, `impressum`, `hausordnung`, `overlay`, Fußzeile | alle | Texte öffentlich, kein Konto nötig; Kontaktseite zeigt noch den Variablennamen (Backlog 304); Rechtstexte werden nicht inhaltlich geändert, nur Layout | 2–3 |
| G8 | Admin | `admin/*` (20 Seiten) | Admin | Desktop zuerst; Handy nur Übersicht, Moderation, Nutzer sperren, Protokoll lesen (Entscheid 013) | 5–7 |
| G9 | Zurückgestellt | `ligen`, `profitag`, Stadt-Challenge auf `rangliste`, `dev` | – | Ausgeblendet, nicht gelöscht (Backlog 59); kein Umbau | 0 |
| G10 | Abnahme | alle Gruppen | alle | Impeccable polish und audit über alles; Gesamtstrecke je Rolle bei 390 und 1280 px | 3–4 |

Summe grob **39 bis 52 Tage** (ohne G9). Die Summe weicht von der 013-Schätzung (36 bis 48) ab, weil G0 und G1 neu geschnitten sind; nicht neu gemessen.

## 3. Reihenfolge
1. **G0 Grundlage** zuerst und allein (gemeinsame Dateien). Danach ist jede andere Gruppe möglich.
2. **G1 Einstieg**, dann **G2 Meine Spiele**, dann **G3 Lobby**: der Weg, den jeder Erstnutzer geht. G3 nach G2, weil die Lobby aus „Meine Spiele“ erreicht wird.
3. **G4 Team und Profil** und **G5 Turniere** danach; sie haben getrennte Dateien und können nach Absprache parallel laufen.
4. **G6 Hallen** und **G7 Hilfe und Rechtliches** parallel zu G4/G5 möglich (kleine, disjunkte Dateien); G7 berührt die Fußzeile, die auch G1 und G6 betrifft: dort seriell.
5. **G8 Admin** zuletzt unter den Seiten: größter Umfang, niedrigster Einfluss auf Erstnutzer.
6. **G10 Abnahme** am Ende; zwischendurch läuft die Look-Abnahme je Gruppe wie in `docs/design/umbauplan-013.md` (Gate M2b).

## 4. Abhängigkeiten und Risiken
- **Musterseite noch nicht auf `main`:** `feat/turnier-assistent-look` ist nicht gemergt; G4 bis G8 warten darauf.
- **Look-Abnahme vor der Breite:** Erst wenn der Nutzer den Look an Start und Lobby abgenommen hat (Gate M2b), geht der Umbau in die Breite (G4 bis G8).
- **Geldpfade:** G3 und der Bezahlteil von G5 fassen Zahlungs-Oberflächen an; jeder PR dort mit `security-reviewer` und zwei grünen CI-Läufen.
- **Migrationen:** Der Umbau ist laut Plan reine Oberfläche; kommt eine Migration dazu, läuft sie in der Warteschlange und nie parallel.
- **Assistent-Baustein** (`src/components/ui/Assistent.tsx`) ist Engpass für G1, G5, G6: Änderungen daran gehören zu G0 und werden vorher abgestimmt (w1 ändert ihn im Look-Zweig).
- **Playwright-Last:** Browser-Tests je Gruppe nur für die betroffenen Specs, höchstens zwei Worker.
- **Offene Produktfragen** aus dem Backlog (302 Position Pflicht, 305 Menüeintrag „Halle anmelden“) vor G1 bzw. G6 entscheiden lassen.

## 5. Was dieser Plan nicht enthält
Keine Termine, keine Zuordnung zu Personen, keine Look-Entscheidungen (liegen bei w1), keine Prüfung des Ist-Standes je Seite.
