# i18n-Paket 1: Konto und Einstellungen (Konzept, Vorrat)

Status: Konzept, **nicht gebaut** (niedrige Priorität, Entscheid t2q; Bau nach dem Plan zum Einschalten des Looks). Mechanismus ist vorhanden: `src/lib/i18n.ts` (`translate`, `translator`, serverseitig `getT`).

## Umfang (Näherung, Textzeilen je Datei)

| Datei | Zeilen |
|---|---|
| `src/app/willkommen/PlayerOnboarding.tsx` | 58 |
| `src/app/app/einstellungen/ProfileForm.tsx` | 56 |
| `src/app/app/einstellungen/PushToggle.tsx` | 39 |
| `src/app/app/einstellungen/EinstellungenLook.tsx` | 28 |
| `src/app/app/einstellungen/zahlung/page.tsx` | 19 |
| `src/app/app/einstellungen/profil/page.tsx` | 18 |
| `src/app/app/einstellungen/PrefsForm.tsx` | 16 |
| `src/app/app/einstellungen/konto-loeschen/KontoFolgenListe.tsx` | 14 |
| `src/app/app/einstellungen/page.tsx` | 13 |
| `src/app/app/einstellungen/konto-loeschen/page.tsx` | 11 |
| `src/app/app/einstellungen/benachrichtigungen/page.tsx` | 8 |
| `src/app/app/einstellungen/daten/page.tsx` | 7 |
| `src/app/app/einstellungen/CardChange.tsx` | 4 |
| `src/app/app/einstellungen/layout.tsx` | 3 |

Zusammen etwa 290 Zeilen in 14 Dateien.

## Vorgehen

1. Textliste je Datei (Schlüssel, DE, EN) in dieser Datei ergänzen; ein Übersetzungs-Prüfer liest EN gegen `docs/design/begriffe.md` (Captain, Team, Position, Stadt wie in der Hilfe).
2. Bau in drei PR-Schnitten: **A** Einstellungen-Seiten (page, profil, daten, benachrichtigungen, layout, EinstellungenLook, zahlung); **B** Formulare (ProfileForm, PrefsForm, PushToggle, CardChange); **C** Willkommen und Konto löschen (PlayerOnboarding, KontoFolgenListe, konto-loeschen/page).
3. Namensräume: `konto.profil.*`, `konto.prefs.*`, `konto.push.*`, `konto.loeschen.*`, `konto.zahlung.*`, `willkommen.*`. Client-Komponenten bekommen `t` per Prop vom Server (kein Client-Provider, wie `GameModes`).
4. Tests: Paritätstest (jeder Schlüssel in de und en), Quelltext-Wächter (keine fest eingetragene deutsche Zeile mehr in den 14 Dateien).

## Grenzen

- Nicht Teil von Paket 1: Rechtstexte (Datenschutz, AGB, Impressum) und die Fehlermeldungen der Server-Actions (`DomainError`-Texte sind deutsch).
- Feste Werte (Position, Stadt) bleiben in der Datenbank deutsch; nur die Beschriftung wird übersetzt.
- Der deutsche Wortlaut bleibt gleich: die E2E-Pins (Labels „Stadt“, „Position“, Willkommen-Hilfsmittel in `tests/e2e/helpers.ts`, geschützt) bleiben grün; Englisch ist nur mit dem Sprach-Cookie sichtbar.
