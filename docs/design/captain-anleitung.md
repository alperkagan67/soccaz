# Anleitung für Captains: Team anmelden und Spieler dazuholen

Für das Turnier am Sa 12.12. Stand: `main` `0cac02a` (2026-12-01). Zeilenangaben unten gelten für diesen Stand.

## Zuerst
- **Link in WhatsApp antippen oder in Safari/Chrome öffnen, nicht in Instagram** (auch nicht aus Story oder Direktnachricht). Meldet die Anmeldung einen Fehler: im Menü „Im Browser öffnen“.
- **Jeder braucht ein eigenes Google-Konto** (kostenlos). Ist „Mit Apple anmelden“ auf der Anmeldeseite zu sehen, geht auch ein Apple-Konto. Danach **immer dieselbe Anmeldeart** nehmen.
- **Mindestalter 16.** Beim ersten Anmelden: Name, Stadt, Position, Geburtsdatum, Zustimmung.
- **Anmeldeschluss** steht oben auf der Turnierseite. Danach kann niemand mehr ein Team anmelden oder in den Kader.
- **Benachrichtigungen erscheinen nur in der App** (keine Mail, kein Push). Spielzeiten und Aufrufe laufen über **WhatsApp** und den **Aushang** (Druckseite „Spielplan drucken“).

## Du als Captain
1. Turnier-Link öffnen, **„Anmelden und mitmachen“**.
2. Noch kein Team: **„Team gründen“**. Dann auf der Turnierseite **„Team anmelden“**. Du bist damit Captain und stehst schon im Kader.
3. **Teamlink erst kurz vorher erzeugen:** **„Einladungslink erstellen“** (Turnierseite bei deinem Team oder Teamseite), dann „WhatsApp“ oder „Link kopieren“. Der Link **läuft nach 7 Tagen ab**; dann einfach einen neuen erzeugen.
4. Schicke deinen Spielern **zwei Links**: den **Teamlink** und den **Link zum Turnier** (bei privatem Turnier „Einladungslink zum Turnier“ auf der Turnierseite, sonst die Adresse der Turnierseite).
5. Sind alle im Kader (**4 bis 6**, dich eingerechnet): **„Team ist vollzählig“** drücken. **Erst drücken, wenn wirklich alle im Kader sind:** Steht der Spielplan, kommt niemand mehr dazu. Kommt vorher noch jemand in den Kader oder nimmst du (oder der Veranstalter) jemanden **auf der Turnierseite** mit „Entfernen“ heraus, drücke erneut (geht nur mit mindestens 4).
6. **Jemand soll raus oder ist im falschen Team:** Du (oder der Veranstalter) nimmst die Person **auf der Turnierseite** mit **„Entfernen“** aus dem Kader. Austritt oder Entfernen auf der Teamseite reicht **nicht**. Das geht, bis der Spielplan steht; in ein anderes Team kommt die Person aber nur **bis zum Anmeldeschluss**.
   - **Achtung, unter 4:** Nach dem Anmeldeschluss kann niemand nachrücken. Fällt dein Team durch das Entfernen unter 4, ist es nicht dabei. **Vorher den Veranstalter fragen.**
   - Bist du als Captain selbst falsch: **„Team abmelden“**. **Achtung:** Damit ist das **ganze Team mit allen Spielern** raus. Nach dem Anmeldeschluss ist keine neue Anmeldung möglich: **zuerst den Veranstalter fragen.**

**Wichtig** (gilt für ein kostenloses Turnier; auf der Turnierseite muss „kostenlos“ stehen): Ohne „Team ist vollzählig“ ist dein Team nicht dabei, wenn der Veranstalter die Anmeldung schließt. Das kann er auch **vor** dem Anmeldeschluss tun. Sind alle Plätze belegt und alle Teams vollzählig, erscheint der Spielplan sofort.

## Nachricht an deine Spieler (zum Kopieren)
> Bitte in WhatsApp oder Safari/Chrome öffnen, nicht in Instagram. Du brauchst ein Google-Konto und musst mindestens 16 sein.
> 1. Teamlink öffnen: „Anmelden und beitreten“, Angaben ausfüllen, „Team beitreten“.
> 2. **Du bist dann noch nicht im Turnier.** Turnier-Link öffnen und bei unserem Team **„Dem Turnier-Kader beitreten“** drücken.
> Bitte bis spätestens [Datum, Uhrzeit des Anmeldeschlusses].
> [Teamlink] [Turnier-Link]

Bei aktivem Apple-Login: „Google- oder Apple-Konto“ schreiben.

## Wenn etwas nicht geht
| Meldung / Problem | Was tun |
|---|---|
| „Link abgelaufen“, nach einem Widerruf „Link ungültig“ | Captain erzeugt einen neuen Teamlink. |
| Kein Knopf „Dem Turnier-Kader beitreten“ | Erst dem Team beitreten und angemeldet sein. Der Captain muss das Team angemeldet haben; Anmeldeschluss nicht vorbei, Spielplan steht noch nicht. Wer schon im Kader eines Teams ist, sieht ihn nicht. |
| „Du bist schon in einem anderen Team dieses Turniers“ | Ein Konto spielt je Turnier nur in einem Team. |
| „Der Kader ist voll“ | Höchstens 6 je Team im Turnier. |
| Teamlink in falschen Händen | Teamseite: „Alle Einladungslinks widerrufen“. |

## Belege (für die Prüfung, nicht zum Weiterschicken)
| Aussage | Fundstelle |
|---|---|
| Google; Apple nur bei eingeschaltetem Schalter samt Zugangsdaten | `src/auth.ts:34-48`, `src/lib/apple-login.ts:8`, `src/app/anmelden/page.tsx:19-20,44-70` |
| Eigenes Konto je Spieler, Hinweistext | `src/components/KontoHinweis.tsx:16`, `src/lib/i18n.ts:81-83` |
| Apple mit der E-Mail eines bestehenden Kontos wird abgewiesen | `src/auth.ts:75-81`, `src/server/apple-account.ts:31-32`, `src/lib/i18n.ts:91` |
| Alter 16, Angaben beim ersten Anmelden | `src/lib/age.ts:1`, `src/app/einladung/[token]/page.tsx:37`, `src/app/willkommen/PlayerOnboarding.tsx:116`, `src/server/actions.ts:41` |
| Anmeldeschluss: Anzeige; sperrt Team anmelden und Kader-Beitritt | `src/app/turniere/[id]/page.tsx:102`, `src/server/tournaments.ts:168-171,183,204` |
| „Anmelden und mitmachen“, „Team gründen“ mit Rücksprung | `src/app/turniere/[id]/page.tsx:126,148-151` |
| Captain ist Team-Admin und automatisch im Kader | `src/server/tournaments.ts:184,194-195` |
| Teamlink: nur Team-Admins, 7 Tage, Ablaufmeldung, Widerruf | `src/server/teams.ts:13,85-88,116`, `src/app/teams/[slug]/TeamManage.tsx:87` |
| Teamlink-Knopf auf Turnierseite und Teamseite | `src/app/turniere/[id]/page.tsx:323`, `src/app/teams/[slug]/page.tsx:162` |
| Turnier-Link bei privatem Turnier | `src/app/turniere/[id]/page.tsx:85,129`, `src/server/tournaments.ts:1058` |
| Nach dem Teambeitritt landet man auf der Teamseite, nicht im Turnier-Kader | `src/server/actions.ts:111`, `src/server/teams.ts:128` |
| Kader-Beitritt: nur Teammitglieder, ein Team je Turnier, höchstens 6 | `src/server/tournaments.ts:207-212`, `src/lib/lobby-rules.ts:3` |
| „Entfernen“ nur für Captain und Veranstalter, bis der Spielplan steht (auch nach dem Anmeldeschluss); Captain selbst nur über „Team abmelden“ | `src/app/turniere/[id]/page.tsx:309,335`, `src/server/tournaments.ts:234-247` |
| Unter 4: „vollzählig“ geht nicht, nach dem Anmeldeschluss rückt niemand nach; „Team abmelden“ löscht den ganzen Kader, neue Anmeldung nach dem Anmeldeschluss gesperrt | `src/server/tournaments.ts:247,304-305,204,407-414,386-387,183` |
| Austritt oder Entfernen im Team lässt den Turnier-Kader unberührt | `src/server/team-admin.ts:109,129` |
| Vollzählig ab 4 bis 6; Änderung am Kader hebt es auf | `src/server/tournaments.ts:253-261,304-305,214`, `src/lib/lobby-rules.ts:4` |
| Schließen durch den Veranstalter: nicht vollzählige Teams fallen raus (Gratis-Turnier, auch vor dem Anmeldeschluss) | `src/server/tournaments.ts:404-416` |

**Nicht am Code belegbar:** „nicht in Instagram“. Die App erkennt In-App-Browser nicht (keine Prüfung in `src/`). Grundlage ist Googles Regel, die Anmeldung in eingebetteten Browsern zu sperren ([Google Developers Blog](https://developers.googleblog.com/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/)). **Nicht auf echten Geräten getestet**, auch nicht das Öffnen aus WhatsApp.
