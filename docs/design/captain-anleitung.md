# Anleitung für Captains: Team anmelden und Spieler dazuholen

Für das Turnier am Sa 12.12. Stand: `main` `0cac02a` (2026-12-01). Zeilenangaben unten gelten für diesen Stand.

## Zuerst
- **Link in WhatsApp antippen oder in Safari/Chrome öffnen, nicht in Instagram** (auch nicht aus Story oder Direktnachricht). Meldet die Anmeldung einen Fehler: im Menü „Im Browser öffnen“.
- **Jeder braucht ein eigenes Google-Konto** (kostenlos). Ist „Mit Apple anmelden“ auf der Anmeldeseite zu sehen, geht auch ein Apple-Konto. Danach **immer dieselbe Anmeldeart** nehmen.
- **Mindestalter 16.** Beim ersten Anmelden: Name, Stadt, Position, Geburtsdatum, Zustimmung.
- **Anmeldeschluss** steht oben auf der Turnierseite. Danach kann niemand mehr ein Team anmelden oder in den Kader.

## Du als Captain
1. Turnier-Link öffnen, **„Anmelden und mitmachen“**.
2. Noch kein Team: **„Team gründen“**. Dann auf der Turnierseite **„Team anmelden“**. Du bist damit Captain und stehst schon im Kader.
3. **Teamlink erst kurz vorher erzeugen:** **„Einladungslink erstellen“** (Turnierseite bei deinem Team oder Teamseite), dann „WhatsApp“ oder „Link kopieren“. Der Link **läuft nach 7 Tagen ab**; dann einfach einen neuen erzeugen.
4. Schicke deinen Spielern **zwei Links**: den **Teamlink** und den **Link zum Turnier** (bei privatem Turnier „Einladungslink zum Turnier“ auf der Turnierseite, sonst die Adresse der Turnierseite).
5. Sind alle im Kader (**4 bis 6**, dich eingerechnet): **„Team ist vollzählig“** drücken. Kommt danach jemand dazu oder geht, musst du **erneut** drücken.

**Wichtig:** Ohne „Team ist vollzählig“ ist dein Team nicht dabei, wenn der Veranstalter die Anmeldung schließt. Das kann er auch **vor** dem Anmeldeschluss tun. Sind alle Plätze belegt und alle Teams vollzählig, erscheint der Spielplan sofort.

## Nachricht an deine Spieler (zum Kopieren)
> Bitte in WhatsApp oder Safari/Chrome öffnen, nicht in Instagram. Du brauchst ein Google-Konto und musst mindestens 16 sein.
> 1. Teamlink öffnen: „Anmelden und beitreten“, Angaben ausfüllen, „Team beitreten“.
> 2. **Du bist dann noch nicht im Turnier.** Turnier-Link öffnen und bei unserem Team **„Dem Turnier-Kader beitreten“** drücken.
> Bitte vor dem Anmeldeschluss.
> [Teamlink] [Turnier-Link]

Bei aktivem Apple-Login: „Google- oder Apple-Konto“ schreiben.

## Wenn etwas nicht geht
| Meldung / Problem | Was tun |
|---|---|
| „Link abgelaufen“ | Captain erzeugt einen neuen Teamlink. |
| Kein Knopf „Dem Turnier-Kader beitreten“ | Erst dem Team beitreten, angemeldet sein, Anmeldeschluss prüfen. Wer schon im Kader eines Teams ist, sieht ihn nicht. |
| „Du bist schon in einem anderen Team dieses Turniers“ | Ein Konto spielt je Turnier nur in einem Team. |
| „Der Kader ist voll“ | Höchstens 6 je Team im Turnier. |
| Teamlink in falschen Händen | Teamseite: „Alle Einladungslinks widerrufen“. |

## Belege (für die Prüfung, nicht zum Weiterschicken)
| Aussage | Fundstelle |
|---|---|
| Google; Apple nur bei eingeschaltetem Schalter samt Zugangsdaten | `src/auth.ts:34-48`, `src/lib/apple-login.ts:8`, `src/app/anmelden/page.tsx:19-20,44-70` |
| Eigenes Konto je Spieler, Hinweistext | `src/components/KontoHinweis.tsx:16`, `src/lib/i18n.ts:81-82` |
| Apple mit der E-Mail eines bestehenden Kontos wird abgewiesen | `src/auth.ts:75-81`, `src/lib/apple-login.ts:164` |
| Alter 16, Angaben beim ersten Anmelden | `src/lib/age.ts:1`, `src/app/einladung/[token]/page.tsx:37`, `src/app/willkommen/PlayerOnboarding.tsx:116`, `src/server/actions.ts:41` |
| Anmeldeschluss: Anzeige; sperrt Team anmelden und Kader-Beitritt | `src/app/turniere/[id]/page.tsx:102`, `src/server/tournaments.ts:168-171,183,204` |
| „Anmelden und mitmachen“, „Team gründen“ mit Rücksprung | `src/app/turniere/[id]/page.tsx:126,148-151` |
| Captain ist Team-Admin und automatisch im Kader | `src/server/tournaments.ts:184,194-195` |
| Teamlink: nur Team-Admins, 7 Tage, Ablaufmeldung, Widerruf | `src/server/teams.ts:13,85-88,116`, `src/app/teams/[slug]/TeamManage.tsx:87` |
| Teamlink-Knopf auf Turnierseite und Teamseite | `src/app/turniere/[id]/page.tsx:323`, `src/app/teams/[slug]/page.tsx:162` |
| Turnier-Link bei privatem Turnier | `src/app/turniere/[id]/page.tsx:85,129`, `src/server/tournaments.ts:1058` |
| Nach dem Teambeitritt landet man auf der Teamseite, nicht im Turnier-Kader | `src/server/actions.ts:111`, `src/server/teams.ts:128` |
| Kader-Beitritt: nur Teammitglieder, ein Team je Turnier, höchstens 6 | `src/server/tournaments.ts:207-212`, `src/lib/lobby-rules.ts:3` |
| Vollzählig ab 4 bis 6; Änderung am Kader hebt es auf | `src/server/tournaments.ts:253-261,304-305,214`, `src/lib/lobby-rules.ts:4` |
| Schließen durch den Veranstalter: nicht vollzählige Teams fallen raus (Gratis-Turnier, auch vor dem Anmeldeschluss) | `src/server/tournaments.ts:404-416` |

**Nicht am Code belegbar:** „nicht in Instagram“. Die App erkennt In-App-Browser nicht (keine Prüfung in `src/`). Grundlage ist Googles Regel, die Anmeldung in eingebetteten Browsern zu sperren ([Google Developers Blog](https://developers.googleblog.com/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/)). **Nicht auf echten Geräten getestet**, auch nicht das Öffnen aus WhatsApp.
