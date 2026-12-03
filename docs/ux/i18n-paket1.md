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

Spalte „Schlüssel-Vorschlag“ ist ein Entwurf (Namensraum + erste Wörter); Platzhalter in Texten (`{name}` o. Ä.) werden beim Bau gesetzt. „Englisch“: ein Übersetzungs-Prüfer trägt ein (Wortwahl nach `docs/design/begriffe.md`: Captain, Team, Position, Stadt).

### willkommen/PlayerOnboarding.tsx (12)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 23 | Socaz ist ab 16. Mit diesem Datum kannst du kein Konto anlegen. Bitte prüfe, ob Tag, Monat und Jahr stimmen. | `willkommen.socaz-ist-ab-16` | offen (Prüfer) |
| 70 | Wie sollen wir dich nennen, und wo spielst du? | `willkommen.wie-sollen-wir-dich` | offen (Prüfer) |
| 82 | Bitte wählen | `willkommen.bitte-waehlen` | offen (Prüfer) |
| 97 | Socaz ist ab 16. | `willkommen.socaz-ist-ab-16` | offen (Prüfer) |
| 110 | Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990. Das Datum wird nur zur Prüfung verwendet und nicht gespeichert. Lädst du die Seite neu, gibst du es noch einmal ein; deine übrigen Angaben bleiben. | `willkommen.format-tag-monat-jahr` | offen (Prüfer) |
| 116 | Dein Start | `willkommen.dein-start` | offen (Prüfer) |
| 117 | Auf welcher Position spielst du am liebsten? | `willkommen.auf-welcher-position-spielst` | offen (Prüfer) |
| 117 | Auf welcher Position spielst du am liebsten, und wie möchtest du starten? | `willkommen.auf-welcher-position-spielst` | offen (Prüfer) |
| 150 | Los geht's | `willkommen.los-geht-s` | offen (Prüfer) |
| 151 | Noch eine Bestätigung, dann kannst du loslegen. | `willkommen.noch-eine-bestaetigung-dann` | offen (Prüfer) |
| 156 | Ich akzeptiere die Datenschutzerklärung und die Hausordnung. | `willkommen.ich-akzeptiere-die-datenschutzerklaerung` | offen (Prüfer) |
| 182 | Willkommen bei Socaz! Du wirst weitergeleitet. | `willkommen.willkommen-bei-socaz-du` | offen (Prüfer) |

### app/einstellungen/ProfileForm.tsx (18)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 22 | Name | `konto.profil.name` | offen (Prüfer) |
| 27 | Stadt | `konto.profil.stadt` | offen (Prüfer) |
| 35 | Position | `konto.profil.position` | offen (Prüfer) |
| 44 | Dein Spielerprofil | `konto.profil.dein-spielerprofil` | offen (Prüfer) |
| 47 | Spitzname | `konto.profil.spitzname` | offen (Prüfer) |
| 51 | Rückennummer | `konto.profil.rueckennummer` | offen (Prüfer) |
| 55 | Starker Fuß | `konto.profil.starker-fuss` | offen (Prüfer) |
| 57 | keine Angabe | `konto.profil.keine-angabe` | offen (Prüfer) |
| 64 | Lieblingsverein | `konto.profil.lieblingsverein` | offen (Prüfer) |
| 69 | Profilfarbe | `konto.profil.profilfarbe` | offen (Prüfer) |
| 82 | Steckbrief (optional) | `konto.profil.steckbrief-optional` | offen (Prüfer) |
| 89 | Andere angemeldete Mitglieder sehen Name, Statistik, Abzeichen und Teams. Dein Geburtsdatum und deine E-Mail sieht niemand. Gäste sehen dein Profil nur, wenn du es unten ausdrücklich erlaubst. | `konto.profil.andere-angemeldete-mitglieder-sehen` | offen (Prüfer) |
| 93 | Auch für Gäste sichtbar? | `konto.profil.auch-fuer-gaeste-sichtbar` | offen (Prüfer) |
| 95 | Möchtest du dein Profil auch für Gäste sichtbar machen? | `konto.profil.moechtest-du-dein-profil` | offen (Prüfer) |
| 109 | Das Häkchen wird nicht gespeichert. Es ist nötig, damit dein Profil für Gäste sichtbar werden kann. | `konto.profil.das-haekchen-wird-nicht` | offen (Prüfer) |
| 114 | Profil speichern | `konto.profil.profil-speichern` | offen (Prüfer) |
| 116 | Gespeichert. | `konto.profil.gespeichert` | offen (Prüfer) |
| 129 | Tippe LÖSCHEN zur Bestätigung | `konto.profil.tippe-loeschen-zur-bestaetigung` | offen (Prüfer) |

### app/einstellungen/PushToggle.tsx (11)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 56 | Push konnte nicht aktiviert werden. | `konto.push.push-konnte-nicht-aktiviert` | offen (Prüfer) |
| 74 | Push konnte nicht deaktiviert werden. | `konto.push.push-konnte-nicht-deaktiviert` | offen (Prüfer) |
| 81 | Prüfe dein Gerät… | `konto.push.pruefe-dein-geraet` | offen (Prüfer) |
| 82 | Dieses Gerät oder dieser Browser unterstützt keine Push-Nachrichten. Auf dem iPhone musst du Socaz zuerst zum Home-Bildschirm hinzufügen. | `konto.push.dieses-geraet-oder-dieser` | offen (Prüfer) |
| 83 | Push ist auf diesem Server noch nicht eingerichtet. | `konto.push.push-ist-auf-diesem` | offen (Prüfer) |
| 84 | Du hast Benachrichtigungen im Browser blockiert. Erlaube sie in den Browser-Einstellungen für diese Seite. | `konto.push.du-hast-benachrichtigungen-im` | offen (Prüfer) |
| 85 | Auf diesem Gerät sind Push-Nachrichten aus. | `konto.push.auf-diesem-geraet-sind` | offen (Prüfer) |
| 86 | Auf diesem Gerät sind Push-Nachrichten an. | `konto.push.auf-diesem-geraet-sind` | offen (Prüfer) |
| 91 | Dieses Gerät | `konto.push.dieses-geraet` | offen (Prüfer) |
| 93 | Push aktivieren | `konto.push.push-aktivieren` | offen (Prüfer) |
| 94 | Push ausschalten | `konto.push.push-ausschalten` | offen (Prüfer) |

### app/einstellungen/EinstellungenLook.tsx (3)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 10 | Einstellungen | `konto.look.einstellungen` | offen (Prüfer) |
| 11 | Profil, Benachrichtigungen und deine Daten. | `konto.look.profil-benachrichtigungen-und-deine` | offen (Prüfer) |
| 75 | Mein Profil ansehen | `konto.look.mein-profil-ansehen` | offen (Prüfer) |

### app/einstellungen/zahlung/page.tsx (4)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 15 | Einstellungen: Zahlungskarte | `konto.zahlung.einstellungen-zahlungskarte` | offen (Prüfer) |
| 28 | Gespeicherte Karte: | `konto.zahlung.gespeicherte-karte` | offen (Prüfer) |
| 32 | Mit „Karte ändern“ ersetzt du die gespeicherte Karte. Die alte wird gelöscht. Es wird nichts abgebucht. | `konto.zahlung.mit-karte-aendern-ersetzt` | offen (Prüfer) |
| 40 | Offene Freigaben | `konto.zahlung.offene-freigaben` | offen (Prüfer) |

### app/einstellungen/profil/page.tsx (3)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 10 | Einstellungen: Profil | `konto.profilseite.einstellungen-profil` | offen (Prüfer) |
| 17 | Dein Profilbild | `konto.profilseite.dein-profilbild` | offen (Prüfer) |
| 23 | Profilbild ändern | `konto.profilseite.profilbild-aendern` | offen (Prüfer) |

### app/einstellungen/PrefsForm.tsx (6)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 10 | Spielsuche und Anfragen | `konto.prefs.spielsuche-und-anfragen` | offen (Prüfer) |
| 26 | Kanäle | `konto.prefs.kanaele` | offen (Prüfer) |
| 28 | Push-Nachrichten auf meinen Geräten | `konto.prefs.push-nachrichten-auf-meinen` | offen (Prüfer) |
| 33 | E-Mail bei wichtigen Ereignissen | `konto.prefs.e-mail-bei-wichtigen` | offen (Prüfer) |
| 36 | Das möchte ich erfahren | `konto.prefs.das-moechte-ich-erfahren` | offen (Prüfer) |
| 51 | Gespeichert. | `konto.prefs.gespeichert` | offen (Prüfer) |

### app/einstellungen/konto-loeschen/KontoFolgenListe.tsx (5)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 6 | wird aufgelöst, weil du das einzige Mitglied bist | `konto.loeschen.folgen.wird-aufgeloest-weil-du` | offen (Prüfer) |
| 7 | du verlässt das Team, es bleibt bestehen | `konto.loeschen.folgen.du-verlaesst-das-team` | offen (Prüfer) |
| 8 | mache zuerst jemanden zum Admin | `konto.loeschen.folgen.mache-zuerst-jemanden-zum` | offen (Prüfer) |
| 24 | Vorher noch zu erledigen | `konto.loeschen.folgen.vorher-noch-zu-erledigen` | offen (Prüfer) |
| 41 | Deine Teams | `konto.loeschen.folgen.deine-teams` | offen (Prüfer) |

### app/einstellungen/page.tsx (7)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 14 | Name, Stadt, Position, Profilbild und Sichtbarkeit. | `konto.start.name-stadt-position-profilbild` | offen (Prüfer) |
| 15 | Gespeicherte Karte und offene Freigaben. | `konto.start.gespeicherte-karte-und-offene` | offen (Prüfer) |
| 16 | Worüber du per Push und E-Mail informiert wirst. | `konto.start.worueber-du-per-push` | offen (Prüfer) |
| 17 | Meine Daten | `konto.start.meine-daten` | offen (Prüfer) |
| 17 | Alle deine Daten herunterladen. | `konto.start.alle-deine-daten-herunterladen` | offen (Prüfer) |
| 18 | Konto löschen | `konto.start.konto-loeschen` | offen (Prüfer) |
| 18 | Dein Konto und deine persönlichen Daten entfernen. | `konto.start.dein-konto-und-deine` | offen (Prüfer) |

### app/einstellungen/konto-loeschen/page.tsx (3)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 10 | Einstellungen: Konto löschen | `konto.loeschen.einstellungen-konto-loeschen` | offen (Prüfer) |
| 20 | konto-folgen: Vorschau nicht verfügbar | `konto.loeschen.konto-folgen-vorschau-nicht` | offen (Prüfer) |
| 23 | Konto löschen | `konto.loeschen.konto-loeschen` | offen (Prüfer) |

### app/einstellungen/benachrichtigungen/page.tsx (1)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 12 | Einstellungen: Benachrichtigungen | `konto.benachr.einstellungen-benachrichtigungen` | offen (Prüfer) |

### app/einstellungen/daten/page.tsx (2)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|
| 6 | Einstellungen: Meine Daten | `konto.daten.einstellungen-meine-daten` | offen (Prüfer) |
| 11 | Meine Daten | `konto.daten.meine-daten` | offen (Prüfer) |

### app/einstellungen/CardChange.tsx (0)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|


### app/einstellungen/layout.tsx (0)

| Zeile | Deutsch (heute) | Schlüssel-Vorschlag | Englisch |
|---|---|---|---|

