# T5: Turnier-Seiten, Texte und Begriffe (Vorbereitung)

Status: **Vorbereitung, kein Code, ohne Termine.** Bau erst **nach dem Merge von Paket B** (der Baum ändert `src/app/turniere/[id]/page.tsx`, dieselbe Datei). Bezug: `docs/ux/umbau-turnier-profil-halle.md` Gruppe D (Schritt 1: Texte, Begriffe, Reihenfolge der Bausteine im heutigen Look), `docs/design/begriffe.md` (Zeile „Fachwörter ohne Erklärung“, Abschnitt Kader/Team).

Entscheide (Task Manager, Best Practice): **„Turnier-Lobby (n von N Teams)“ → „Angemeldete Teams (n von N)“**, **„Dem Turnier-Kader beitreten“ → „Für <Team> mitspielen“**, **Status „Kader füllen“ → „Anmeldung läuft“**, **„Team ist vollzählig“ → „Team ist komplett (mind. 4 Spieler)“**.

Grenzen: Stand `origin/main` (9827e029). Seiten nicht neu im Browser angesehen; Zeilen aus dem Quelltext.

## 1. Textstellen (alt → neu)
| Stelle | Datei:Zeile | alt | neu |
|---|---|---|---|
| Abschnitt der Teamkarten | `src/app/turniere/[id]/page.tsx:326` | „Turnier-Lobby (n von N Teams)“ | „Angemeldete Teams (n von N)“ |
| Knopf für Spieler | `page.tsx:382` | „Dem Turnier-Kader beitreten“ | „Für <Team> mitspielen“ (Teamname im Knopf; Test-ID bleibt) |
| Status (Detail) | `page.tsx:55` (`STATUS_BASIS.registration`) | „Kader füllen“ | „Anmeldung läuft“ |
| Captain-Knopf | `page.tsx:393` | „Team ist vollzählig“ | „Team ist komplett“ |
| Hinweis darunter | `page.tsx:395` | „Drücke das erst, wenn alle Spieler in eurem Kader sind (4 bis 6). …“ | „Drücke das erst, wenn euer Team komplett ist (mindestens 4 Spieler). …“ |
| Ablauftext | `page.tsx:145`, `:146` | „Alle Teams füllen ihren Kader. Der Captain meldet: ‚Team ist vollzählig‘.“ / „Sobald alle Teams vollzählig sind …“ | „Jedes Team meldet seine Spieler an. Der Captain meldet: ‚Team ist komplett‘.“ / „Sobald alle Teams komplett sind …“ |
| Fortschritt | `page.tsx:408` | „n von N Teams haben ‚vollzählig‘ gemeldet.“ und „… alle Teams vollzählig sind …“ | „n von N Teams sind komplett.“ und „… alle Teams komplett sind …“ |
| Legende | `page.tsx:332`, `:333` | „im Kader“, „Team vollzählig“ | „angemeldet“, „Team komplett“ |
| Spielplan-Hinweis | `page.tsx:428`, `druck/page.tsx:53` | „… alle Teams vollzählig …“ | „… alle Teams komplett …“ |
| Preisspanne | `page.tsx:158` | „Je nach Kadergröße …“ | „Je nach Zahl der Spieler …“ |
| Kader öffnen/schließen | `page.tsx:260`, `:266` | „Kader wieder öffnen“ | „Anmeldung der Spieler wieder öffnen“ (Veranstalter/Captain, Text mit Erklärung bleibt) |
| „So funktioniert es“ (Start) | `src/lib/i18n.ts` `how.t3.title`/`how.t3.text` (de und en) | „Kader vollzählig melden“ / „… ‚Team ist vollzählig‘“ | „Team komplett melden“ / „… ‚Team ist komplett‘“ |
| Begriffe | `docs/design/begriffe.md` Zeilen „Team“, „Preis steht fest“, „Fachwörter ohne Erklärung“ | „Kader“, „vollzählig“ | Zeile „Komplett (Team im Turnier)“ neu, „Turnier-Kader“ und „Turnier-Lobby“ als nicht mehr zu verwenden |

**Status, entschieden (Task Manager):** überall „Anmeldung läuft“. Die Liste `/turniere` (`src/app/turniere/page.tsx:15`) nannte denselben Zustand „Anmeldung offen“ und zieht mit (eine Zeile plus Test); sonst gäbe es zwei Wörter für einen Zustand.

**Nicht Teil von T5:** Server-Meldungen (`src/server/tournaments.ts`: „Du bist schon im Turnier-Kader.“, Zeilen 210 bis 267) gehören dem Rechte-/Server-Bereich und haben einen eigenen Wächter (`begriffe-server.test.ts`); sie werden mit demselben Wort nachgezogen, **aber nur wenn** die Test-Pins (3) angepasst sind. Keine Änderung von Logik, Preis, Zahlung (Geldpfad bleibt unberührt).

## 2. Dateiliste (Schätzung)
- Quelltext (4): `src/app/turniere/[id]/page.tsx`, `src/app/turniere/page.tsx` (Status), `src/app/turniere/[id]/druck/page.tsx`, `src/lib/i18n.ts` (de und en).
- Bei Server-Meldungen (optional, eigener Schritt): `src/server/tournaments.ts` (nur Zeichenketten).
- Doku: `docs/design/begriffe.md`.
- Tests: siehe 3. Zusammen ca. 12 Dateien; **TurnierLook.tsx wird nicht angefasst** (w1), die Texte dort kommen aus derselben Seite; falls TurnierLook eigene Texte trägt, mit w1 abstimmen (vor dem Bau `git grep` nach den alten Wörtern).

## 3. Test-Pins (müssen mit)
| Test | Stelle | Pin | Änderung |
|---|---|---|---|
| E2E `phase4.spec.ts` | `:218` | Knopf „Dem Turnier-Kader beitreten“ | neuer Name „Für <Team> mitspielen“ (Team aus dem Test) |
| E2E `phase4.spec.ts` | `:239` | Knopf „Team ist vollzählig“ | „Team ist komplett“ |
| E2E `turnier-ablauf.spec.ts` | `:141`, `:161` | beide Knöpfe | wie oben |
| E2E `team-invite.spec.ts` | `:78` | „Dem Turnier-Kader beitreten“ | wie oben |
| E2E `turnier-tag.spec.ts` | `:71` | nur Kommentar „Team ist vollzählig“ | Kommentar anpassen |
| E2E `turnier-karte.spec.ts` | `:7`, `:134` | Test-ID `tournament-lobby` (Kommentar „Turnier-Lobby“) | Test-ID bleibt; Kommentar anpassen |
| Unit `smoke-script.test.ts` | `:71` | Antwort „Kader füllen. Bereit melden.“ (Attrappe) | Attrappe anpassen (kein Pin auf echten Text; `scripts/smoke.mjs` prüft nur Zahlungswörter) |
| Unit `begriffe-sichtbar.test.ts` | Wächter über sichtbaren Text | verbietet „Team-Admin“ | **neuer Wächter** (in dieser Datei): keine sichtbaren „Turnier-Lobby“, „Turnier-Kader“, „vollzählig“ in `src/app/turniere/**` und `i18n.ts` (außer Kommentaren) |
| Unit `hilfe-bereiche`/Hilfe | Hilfe nennt „Team ist vollzählig“? | **vorher `git grep` auf `src/app/hilfe`**: Texte der Hilfe zu Turnieren gleich mitziehen | im gleichen PR |

Test-IDs ändern sich nicht (`tournament-team`, `tournament-lobby`, `roster-progress`, `bracket-hidden` bleiben).

## 4. Erstnutzer-Kriterium (aus Gruppe D)
Captain: „Ich möchte mein Team zum Turnier anmelden und meine Spieler einladen.“ Spieler: „Ich möchte beim Turnier meines Teams mitspielen.“ Alle: „Ich möchte mein Turnier wiederfinden.“ **Bestanden:** Ziel erreicht, ohne die Seite abzusuchen; **kein Fachwort ohne Erklärung** (Kader, vollzählig, Turnier-Lobby tauchen nicht mehr auf); genau ein Einladungslink wird genannt (Schritt 1 hier: nur Wortlaut; die Reihenfolge der Bausteine folgt mit dem Baum).

## 5. Reihenfolge und Risiko
1. Merge Paket B (Baum) abwarten, dann auf `origin/main` bauen.
2. Texte und Test-Pins in einem PR (ca. 12 Dateien), Browser: `phase4`, `turnier-ablauf`, `team-invite`, `turnier-karte`.
3. Risiko gering (nur Zeichenketten); der Teile-Hinweis „Geldpfad: Karte/Freigabe“ gilt nur für die spätere Umordnung der Bausteine, nicht für diese Texte. `security-reviewer` nicht nötig, solange keine Datei unter `src/server/payments/` berührt wird.
## 6. Offen
- Keine Entscheidung offen.
- Englisch: `how.t3.*` hat eine en-Fassung; die übrigen Turnier-Texte sind nicht in i18n (Hilfe de/en kommt separat, `docs/ux/hilfe-de-en.md`).
