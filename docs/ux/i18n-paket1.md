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

Zusammen etwa 290 Zeilen Quelltext in 14 Dateien; die Rohliste unten zählt nach dem Entfernen von Code-Resten **75 verschiedene Texte** (Stand `origin/main` 2026-12-03; `CardChange.tsx` und `layout.tsx` ohne eigene Texte). Der Wert ist die Untergrenze: Fehlermeldungen in Actions und Texte aus Unterkomponenten sind nicht darin.

## Vorgehen

1. Textliste je Datei (Schlüssel, DE, EN) in dieser Datei ergänzen; ein Übersetzungs-Prüfer liest EN gegen `docs/design/begriffe.md` (Captain, Team, Position, Stadt wie in der Hilfe).
2. Bau in drei PR-Schnitten: **A** Einstellungen-Seiten (page, profil, daten, benachrichtigungen, layout, EinstellungenLook, zahlung); **B** Formulare (ProfileForm, PrefsForm, PushToggle, CardChange); **C** Willkommen und Konto löschen (PlayerOnboarding, KontoFolgenListe, konto-loeschen/page).
3. Namensräume: `konto.profil.*`, `konto.prefs.*`, `konto.push.*`, `konto.loeschen.*`, `konto.zahlung.*`, `willkommen.*`. Client-Komponenten bekommen `t` per Prop vom Server (kein Client-Provider, wie `GameModes`).
4. Tests: Paritätstest (jeder Schlüssel in de und en), Quelltext-Wächter (keine fest eingetragene deutsche Zeile mehr in den 14 Dateien).

## Grenzen

- Nicht Teil von Paket 1: Rechtstexte (Datenschutz, AGB, Impressum) und die Fehlermeldungen der Server-Actions (`DomainError`-Texte sind deutsch).
- Feste Werte (Position, Stadt) bleiben in der Datenbank deutsch; nur die Beschriftung wird übersetzt.
- Der deutsche Wortlaut bleibt gleich: die E2E-Pins (Labels „Stadt“, „Position“, Willkommen-Hilfsmittel in `tests/e2e/helpers.ts`, geschützt) bleiben grün; Englisch ist nur mit dem Sprach-Cookie sichtbar.

## Rohliste der Texte (Entwurf, maschinell gezogen)

Spalte „Schlüssel-Vorschlag“ ist ein Entwurf (Namensraum + erste Wörter); Platzhalter in Texten (`{name}` o. Ä.) werden beim Bau gesetzt. „Englisch“: Entwurf von w4 (2026-12-03), noch nicht von einem Prüfer gelesen; der Übersetzungs-Prüfer prüft und trägt ein (Wortwahl nach `docs/design/begriffe.md`: Captain, Team, Position, Stadt).

### willkommen/PlayerOnboarding.tsx (12)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 23 | Socaz ist ab 16. Mit diesem Datum kannst du kein Konto anlegen. Bitte prüfe, ob Tag, Monat und Jahr stimmen. | `willkommen.socaz-ist-ab-16` | Socaz is for ages 16 and up. You cannot create an account with this date. Please check the day, month and year. |
| 70 | Wie sollen wir dich nennen, und wo spielst du? | `willkommen.wie-sollen-wir-dich` | What should we call you, and where do you play? |
| 82 | Bitte wählen | `willkommen.bitte-waehlen` | Please choose |
| 97 | Socaz ist ab 16. | `willkommen.socaz-ist-ab-16-2` | Socaz is for ages 16 and up. |
| 110 | Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990. Das Datum wird nur zur Prüfung verwendet und nicht gespeichert. Lädst du die Seite neu, gibst du es noch einmal ein; deine übrigen Angaben bleiben. | `willkommen.format-tag-monat-jahr` | Format: day.month.year, for example 15.03.1990. The date is only used for the check and is not stored. If you reload the page, you enter it again; your other details stay. |
| 116 | Dein Start | `willkommen.dein-start` | Your start |
| 117 | Auf welcher Position spielst du am liebsten? | `willkommen.auf-welcher-position-spielst` | Which position do you like to play? |
| 117 | Auf welcher Position spielst du am liebsten, und wie möchtest du starten? | `willkommen.auf-welcher-position-spielst-2` | Which position do you like to play, and how would you like to start? |
| 150 | Los geht's | `willkommen.los-geht-s` | Let’s go |
| 151 | Noch eine Bestätigung, dann kannst du loslegen. | `willkommen.noch-eine-bestaetigung-dann` | One more confirmation, then you can get started. |
| 156 | Ich akzeptiere die Datenschutzerklärung und die Hausordnung. | `willkommen.ich-akzeptiere-die-datenschutzerklaerung` | I accept the privacy policy and the house rules. |
| 182 | Willkommen bei Socaz! Du wirst weitergeleitet. | `willkommen.willkommen-bei-socaz-du` | Welcome to Socaz! You are being redirected. |

### app/einstellungen/ProfileForm.tsx (18)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 22 | Name | `konto.profil.name` | Name |
| 27 | Stadt | `konto.profil.stadt` | City |
| 35 | Position | `konto.profil.position` | Position |
| 44 | Dein Spielerprofil | `konto.profil.dein-spielerprofil` | Your player profile |
| 47 | Spitzname | `konto.profil.spitzname` | Nickname |
| 51 | Rückennummer | `konto.profil.rueckennummer` | Shirt number |
| 55 | Starker Fuß | `konto.profil.starker-fuss` | Stronger foot |
| 57 | keine Angabe | `konto.profil.keine-angabe` | not specified |
| 64 | Lieblingsverein | `konto.profil.lieblingsverein` | Favourite club |
| 69 | Profilfarbe | `konto.profil.profilfarbe` | Profile colour |
| 82 | Steckbrief (optional) | `konto.profil.steckbrief-optional` | About you (optional) |
| 89 | Andere angemeldete Mitglieder sehen Name, Statistik, Abzeichen und Teams. Dein Geburtsdatum und deine E-Mail sieht niemand. Gäste sehen dein Profil nur, wenn du es unten ausdrücklich erlaubst. | `konto.profil.andere-angemeldete-mitglieder-sehen` | Other signed-in members see your name, statistics, badges and teams. Nobody sees your date of birth or your email. Guests only see your profile if you explicitly allow it below. |
| 93 | Auch für Gäste sichtbar? | `konto.profil.auch-fuer-gaeste-sichtbar` | Visible to guests too? |
| 95 | Möchtest du dein Profil auch für Gäste sichtbar machen? | `konto.profil.moechtest-du-dein-profil` | Do you want to make your profile visible to guests too? |
| 109 | Das Häkchen wird nicht gespeichert. Es ist nötig, damit dein Profil für Gäste sichtbar werden kann. | `konto.profil.das-haekchen-wird-nicht` | The checkbox is not saved. It is required for your profile to become visible to guests. |
| 114 | Profil speichern | `konto.profil.profil-speichern` | Save profile |
| 116 | Gespeichert. | `konto.profil.gespeichert` | Saved. |
| 129 | Tippe LÖSCHEN zur Bestätigung | `konto.profil.tippe-loeschen-zur-bestaetigung` | Type DELETE to confirm (siehe Offene Punkte) |

### app/einstellungen/PushToggle.tsx (11)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 56 | Push konnte nicht aktiviert werden. | `konto.push.push-konnte-nicht-aktiviert` | Push notifications could not be turned on. |
| 74 | Push konnte nicht deaktiviert werden. | `konto.push.push-konnte-nicht-deaktiviert` | Push notifications could not be turned off. |
| 81 | Prüfe dein Gerät… | `konto.push.pruefe-dein-geraet` | Checking your device… |
| 82 | Dieses Gerät oder dieser Browser unterstützt keine Push-Nachrichten. Auf dem iPhone musst du Socaz zuerst zum Home-Bildschirm hinzufügen. | `konto.push.dieses-geraet-oder-dieser` | This device or browser does not support push notifications. On an iPhone you first have to add Socaz to your home screen. |
| 83 | Push ist auf diesem Server noch nicht eingerichtet. | `konto.push.push-ist-auf-diesem` | Push is not set up on this server yet. |
| 84 | Du hast Benachrichtigungen im Browser blockiert. Erlaube sie in den Browser-Einstellungen für diese Seite. | `konto.push.du-hast-benachrichtigungen-im` | You have blocked notifications in your browser. Allow them for this site in the browser settings. |
| 85 | Auf diesem Gerät sind Push-Nachrichten aus. | `konto.push.auf-diesem-geraet-sind` | Push notifications are off on this device. |
| 86 | Auf diesem Gerät sind Push-Nachrichten an. | `konto.push.auf-diesem-geraet-sind-2` | Push notifications are on on this device. |
| 91 | Dieses Gerät | `konto.push.dieses-geraet` | This device |
| 93 | Push aktivieren | `konto.push.push-aktivieren` | Turn on push notifications |
| 94 | Push ausschalten | `konto.push.push-ausschalten` | Turn off push notifications |

### app/einstellungen/EinstellungenLook.tsx (3)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 10 | Einstellungen | `konto.look.einstellungen` | Settings |
| 11 | Profil, Benachrichtigungen und deine Daten. | `konto.look.profil-benachrichtigungen-und-deine` | Profile, notifications and your data. |
| 75 | Mein Profil ansehen | `konto.look.mein-profil-ansehen` | View my profile |

### app/einstellungen/zahlung/page.tsx (4)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 15 | Einstellungen: Zahlungskarte | `konto.zahlung.einstellungen-zahlungskarte` | Settings: payment card |
| 28 | Gespeicherte Karte: | `konto.zahlung.gespeicherte-karte` | Saved card: |
| 32 | Mit „Karte ändern“ ersetzt du die gespeicherte Karte. Die alte wird gelöscht. Es wird nichts abgebucht. | `konto.zahlung.mit-karte-aendern-ersetzt` | “Change card” replaces the saved card. The old one is deleted. Nothing is charged. |
| 40 | Offene Freigaben | `konto.zahlung.offene-freigaben` | Open authorisations |

### app/einstellungen/profil/page.tsx (3)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 10 | Einstellungen: Profil | `konto.profilseite.einstellungen-profil` | Settings: profile |
| 17 | Dein Profilbild | `konto.profilseite.dein-profilbild` | Your profile picture |
| 23 | Profilbild ändern | `konto.profilseite.profilbild-aendern` | Change profile picture |

### app/einstellungen/PrefsForm.tsx (6)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 10 | Spielsuche und Anfragen | `konto.prefs.spielsuche-und-anfragen` | Game search and requests |
| 26 | Kanäle | `konto.prefs.kanaele` | Channels |
| 28 | Push-Nachrichten auf meinen Geräten | `konto.prefs.push-nachrichten-auf-meinen` | Push notifications on my devices |
| 33 | E-Mail bei wichtigen Ereignissen | `konto.prefs.e-mail-bei-wichtigen` | Email for important events |
| 36 | Das möchte ich erfahren | `konto.prefs.das-moechte-ich-erfahren` | What I want to be told about |
| 51 | Gespeichert. | `konto.prefs.gespeichert` | Saved. |

### app/einstellungen/konto-loeschen/KontoFolgenListe.tsx (5)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 6 | wird aufgelöst, weil du das einzige Mitglied bist | `konto.loeschen.folgen.wird-aufgeloest-weil-du` | will be dissolved because you are the only member |
| 7 | du verlässt das Team, es bleibt bestehen | `konto.loeschen.folgen.du-verlaesst-das-team` | you leave the team, it stays |
| 8 | mache zuerst jemanden zum Admin | `konto.loeschen.folgen.mache-zuerst-jemanden-zum` | first make someone else an admin |
| 24 | Vorher noch zu erledigen | `konto.loeschen.folgen.vorher-noch-zu-erledigen` | To do first |
| 41 | Deine Teams | `konto.loeschen.folgen.deine-teams` | Your teams |

### app/einstellungen/page.tsx (7)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 14 | Name, Stadt, Position, Profilbild und Sichtbarkeit. | `konto.start.name-stadt-position-profilbild` | Name, city, position, profile picture and visibility. |
| 15 | Gespeicherte Karte und offene Freigaben. | `konto.start.gespeicherte-karte-und-offene` | Saved card and open authorisations. |
| 16 | Worüber du per Push und E-Mail informiert wirst. | `konto.start.worueber-du-per-push` | What you are told about by push and email. |
| 17 | Meine Daten | `konto.start.meine-daten` | My data |
| 17 | Alle deine Daten herunterladen. | `konto.start.alle-deine-daten-herunterladen` | Download all your data. |
| 18 | Konto löschen | `konto.start.konto-loeschen` | Delete account |
| 18 | Dein Konto und deine persönlichen Daten entfernen. | `konto.start.dein-konto-und-deine` | Remove your account and your personal data. |

### app/einstellungen/konto-loeschen/page.tsx (3)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 10 | Einstellungen: Konto löschen | `konto.loeschen.einstellungen-konto-loeschen` | Settings: delete account |
| 20 | konto-folgen: Vorschau nicht verfügbar | `konto.loeschen.konto-folgen-vorschau-nicht` | (no user text: log/debug string, not translated) |
| 23 | Konto löschen | `konto.loeschen.konto-loeschen` | Delete account |

### app/einstellungen/benachrichtigungen/page.tsx (1)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 12 | Einstellungen: Benachrichtigungen | `konto.benachr.einstellungen-benachrichtigungen` | Settings: notifications |

### app/einstellungen/daten/page.tsx (2)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 6 | Einstellungen: Meine Daten | `konto.daten.einstellungen-meine-daten` | Settings: my data |
| 11 | Meine Daten | `konto.daten.meine-daten` | My data |

### app/einstellungen/CardChange.tsx (0)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|


### app/einstellungen/layout.tsx (0)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|

## Offene Punkte aus dem Übersetzungsentwurf

- **Bestätigungswort „LÖSCHEN“** (ProfileForm, Zeile 129): Der Platzhalter nennt das Wort, das der Nutzer tippt; die Prüfung (Client und Server) vergleicht mit „LÖSCHEN“. Eine englische Beschriftung „Type DELETE“ braucht eine Prüfung, die beide Wörter akzeptiert (oder das Wort kommt aus derselben Übersetzungsdatei). Vor dem Bau klären.
- **Doppelte Schlüssel:** gleiche Kurzform bei verschiedenen Texten (z. B. „Socaz ist ab 16.“ und der längere Satz) bekommen im Bau eigene Schlüssel; im Entwurf steht ein Zähler (`-2`).
- **Kein Nutzertext:** „konto-folgen: Vorschau nicht verfügbar“ ist eine Protokoll-/Debug-Zeichenkette und bleibt unübersetzt.
- **Wortwahl:** „Starker Fuß“ → „Stronger foot“, „Steckbrief“ → „About you“, „Freigaben“ → „authorisations“ (britisch, wie die übrige englische Oberfläche; vor dem Bau gegen `src/lib/i18n.ts` abgleichen: dort ggf. „authorizations“).
