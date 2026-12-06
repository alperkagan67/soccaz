# Markenschreibweise: „Socaz“ oder „Soccaz“

Status: **Fundstellenliste und Entscheidungsvorschlag. Produktfrage für den Orchestrator; es wird nichts geändert.** Anlass: Backlog 296 (Logo „SOCAZ“, Seitentitel „Socaz“, andere Texte „Soccaz“) und die Frage in `docs/design/begriffe.md` und im Anlagenverzeichnis der Partner-Mappe („der verbindliche Name ist offen“).

Stand der Zählung: `origin/main` (0d3f8cc5), `git grep` auf Groß- und Kleinschreibung; ohne `package-lock.json`. Die Zeilenzahlen sind Treffer, keine Seiten. Ich habe nichts im Browser angesehen; ob ein Text auf einer Seite wirklich erscheint, folgt aus dem Code.

## 1. Zusammenfassung
| Bereich | „Socaz“ / „SOCAZ“ | „Soccaz“ |
|---|---|---|
| Quellcode `src/` | 46 Treffer in 30 Dateien | 33 Treffer in 20 Dateien |
| Tests | 26 in 11 Dateien | 29 in 12 Dateien |
| Skripte | 0 | 6 in 3 Dateien |
| Doku (`docs/`) | 125 in 16 Dateien | 115 in 34 Dateien |
| gesamt (ohne Lockfile) | rund 190 (170 + 22) | 202 |

Beide Schreibweisen sind etwa gleich häufig. Entscheidend ist **wer wo steht** (Abschnitt 2), nicht die Zahl.

## 2. Fundstellen nach Bereich
### 2.1 Gestaltung und Erscheinung: durchweg „Socaz“
| Stelle | Datei |
|---|---|
| **Logo-Bild** zeigt „SOCAZ“ (Schild mit Ball) | `public/brand/socaz-logo.jpg` (Dateiname ebenfalls „socaz“) |
| Kopfzeile: Wortmarke „SOCAZ“, Label „Socaz Startseite“ | `src/components/Header.tsx:22, 24` |
| Seitentitel `%s · Socaz`, `applicationName`, Apple-Web-App-Titel | `src/app/layout.tsx:25, 27, 32` |
| PWA-Name „Socaz – Hallenfußball“, Kurzname „Socaz“ | `src/app/manifest.ts:9, 10` |
| Meta-Titel „Socaz – Hallenfußball. Gegner finden. Spielen.“ | `src/lib/seiten-meta.ts:6` |
| Service Worker: Titel „Socaz“ der Push-Nachricht | `public/sw.js:62, 64` |
| Team-Karte und Share-Bilder: „SOCAZ“, „Team auf Socaz“, „Fordere uns auf Socaz heraus.“ | `src/server/cards.tsx:20, 27, 82`, `src/app/teams/[slug]/opengraph-image.tsx:3` |
| Zahlungsbeleg-PDF: „SOCAZ“, Autor „Socaz“ | `src/server/receipt-pdf.tsx:28, 30` |
| Offline-Seite, Unter-16-Seite, Willkommen, Installationshinweis, Abzeichen | `src/app/offline/page.tsx:9`, `unter-16/page.tsx:9`, `willkommen/page.tsx:19`, `willkommen/PlayerOnboarding.tsx:96, 133`, `src/components/InstallHint.tsx:58, 63`, `src/lib/badges.ts:19` |
| **Look-Dateien (w1, Zweige `feat/turnier-assistent-look`, `feat/look-fundament`)**: `alt="Socaz"`, Wortmarke „SOCAZ“, WhatsApp-Text „Turnier … auf Socaz“, Musterseiten-Dokumentation | `src/app/app/turniere/neu/*` (Zweig), `docs/design/musterseite-look.md` |

### 2.2 Rechts- und Vertragstexte: gemischt
| Stelle | Schreibweise |
|---|---|
| AGB (`src/app/agb/page.tsx:17, 53, 57`) | „Socaz“ |
| Karten-Mandat: `MANDATE_TEXT` in `src/server/payments/card-setup.ts:11`, Entwurf `cover.mandate.v1.entwurf` in `src/lib/i18n.ts:152, 294` | „Soccaz“ (**rechtlich relevant:** Einwilligungstext, versioniert) |
| Datenschutz-Punkt und AGB-Text bei „Zahlungen AUS“ (`src/lib/zahlungen-aus.ts:6, 8, 10, 11`) | „Soccaz“ |
| Hallen-Onboarding und Hallen-Seiten (`halle/anfragen/page.tsx:30`, `HalleOnboarding.tsx:183`, `halle/kalender/page.tsx:50`, `i18n` `hallen.onboarding.terms.entwurf`) | „Soccaz“ |
| Absage nach Abbuchung (`src/server/lobby.ts:589`, `AbsageNachAbbuchung.tsx:11, 15`) | „Soccaz“ |
| Hilfe (`src/app/hilfe/page.tsx:87` „Soccaz“, ein weiterer Treffer „Socaz“) | gemischt auf einer Seite |
| Impressum und Datenschutz (Seiten) | kein Treffer; die Betreiberangaben sind Platzhalter |

### 2.3 Weitere Texte „Soccaz“ (sichtbar)
`src/lib/i18n.ts:120, 149, 152, 239, 262, 291, 294` (Anmeldung Apple, Hallen-Zustimmung, Mandat, „how.fee.text“), `src/lib/apple-login.ts:13`, `src/lib/privatspiel-kostenlos.ts:3`, `src/lib/turnier-only.ts:14` („Im Moment gibt es auf Soccaz Turniere.“), `src/lib/zahlungspflicht-texte.ts:19, 20`, `src/app/admin/finanzen/spiel/[id]/page.tsx:106`, `CancelWithRefund.tsx:14`, `src/server/payments/dispute.ts:30`.

### 2.4 Nicht sichtbar (Kommentare, technische Namen)
- Kommentare: `src/db/schema.ts:391, 474`, `src/server/payments/refund.ts:9`, `tournament-refund.ts:2`, `src/server/venue-availability.ts:9`, `src/lib/zahlungen-aus.ts:1`.
- Technische Namen, **kein Teil der Marke** und nicht zu ändern: Repo und Ordner „SoccaV2“, Datenbanken `soccav2` und `soccaz_w1` bis `soccaz_w4`, Schlüssel im Browser `socaz.installHint.dismissed` (`InstallHint.tsx:8`) und `soccaz.maxTier` (`src/lib/reveal-motion.ts:5`), `Symbol.for("soccaz.logfilter")` (`src/lib/log-filter.ts:162`). Eine Umbenennung würde Nutzereinstellungen zurücksetzen oder Daten betreffen.
- **Domain und Absender:** Standardwerte `Socaz <noreply@socaz.de>` (`src/server/providers/email.ts:14`) und `mailto:admin@socaz.de` (`src/server/providers/push.ts:12`). Ob die Domain `socaz.de` dem Betreiber gehört oder gehören soll, weiß ich nicht; sie steht nur als Standard im Code.

### 2.5 Doku, Mappe, Tests
- Doku: „Soccaz“ in 34 Dateien (115 Treffer), „Socaz“ in 16 Dateien (125 Treffer). `CLAUDE.md` und `AGENTS-SETUP.md` verwenden überwiegend „Soccaz“ (Projektname).
- Partner-Mappe (außerhalb des Repos): einheitlich „Socaz“; die Entscheidung „überall Socaz (Name der App)“ stammt aus der Prüfrunde der Mappe, das Anlagenverzeichnis nennt den verbindlichen Namen trotzdem „offen“.
- Tests: einzelne Tests prüfen Texte mit „Soccaz“ oder „Socaz“ (zum Beispiel zu `zahlungen-aus`, Hilfe, Mandat); eine Umstellung ändert sie mit.

## 3. Beobachtung
- **Alles, was eine Marke ausmacht** (Logo, Wortmarke, Titel, PWA-Name, Push, Karten, Beleg, E-Mail-Absender, Domain im Code) schreibt „Socaz“; das Logo-Bild selbst zeigt „SOCAZ“.
- „Soccaz“ steht vor allem in **später geschriebenen Fließtexten** (Zahlungen, Halle, Hilfe) und im Namen des Repos; es ist der Projektname der Entwicklung, nicht der des Logos.
- Rechtlich relevante Texte (Mandat, Datenschutz-Punkt, AGB bei Zahlungen AUS) tragen „Soccaz“; die AGB selbst „Socaz“: Ein Nutzer liest beide Schreibweisen in den Rechtstexten.

## 4. Entscheidungsvorschlag (Produktfrage)
**Optionen:** (A) „Socaz“ als Marke überall; (B) „Soccaz“ überall; (C) bewusst zwei Schreibweisen (nicht empfohlen).

**Empfehlung: (A) „Socaz“,** Wortmarke „SOCAZ“.
- Das Logo, der Domain-Standard im Code, der PWA-Name, der Seitentitel, die AGB, die Karten und die Partner-Mappe stehen schon auf „Socaz“. Nur die Texte müssen angepasst werden, kein Bild und keine Domain.
- „Soccaz“ ist der Name der Entwicklung (Repo, Datenbanken, Schlüssel); er bleibt dort **unverändert**, weil er unsichtbar ist und eine Umbenennung Nutzerdaten oder Einstellungen berührt.

**Folgen, wenn (A) entschieden wird** (nur Umfang, keine Ausführung):
1. **Sichtbare Texte** „Soccaz“ → „Socaz“: die 20 Dateien in `src/` (Abschnitte 2.2 und 2.3) und die zugehörigen Tests (12 Dateien).
2. **Rechtstexte gesondert:** Das Karten-Mandat (`MANDATE_TEXT`, `cover.mandate.v1.entwurf`), der Datenschutz-Punkt und der AGB-Text bei „Zahlungen AUS“ sind Einwilligungs- bzw. Vertragstexte (Entwurf, anwaltlich zu prüfen): Änderung nur zusammen mit der Prüfung durch Kanzlei und mit neuer Textversion, wo der Text versioniert ist.
3. **Doku:** `docs/` und `CLAUDE.md` bleiben beim Projektnamen „Soccaz“, wo er das Repo meint; Texte, die die App meinen, werden bei Gelegenheit angeglichen (kein eigener PR nötig).
4. **Partner-Mappe:** Anlagenverzeichnis ändert den Satz „verbindlicher Name offen“ auf den Entscheid.
5. **Look-Dateien (w1):** keine Änderung nötig, sie nutzen schon „Socaz“.
6. **Backlog 296** wird mit dem Entscheid erledigt.
7. Ein Test (Unit, Quelltext) kann künftig „Soccaz“ in `src/app`, `src/components`, `src/lib` und `src/server` als Fehler melden (Ausnahme: technische Schlüssel), damit die Schreibweise nicht zurückkehrt.

**Aufwand (A):** 1 bis 2 Task-Tage für Texte und Tests, ohne die Rechtstexte; die Rechtstexte hängen an der Kanzlei.

## 5. Nicht enthalten
- Keine Änderung am Code, an Texten oder an der Partner-Mappe.
- Keine Prüfung, ob „Socaz“ oder „Soccaz“ rechtlich als Marke frei ist; das ist keine Frage dieses Dokuments.
- Nicht geprüft: Schreibweisen in Bildern außer dem Logo (`public/brand/socca-logo.jpeg`, die Reel-Bilder).
