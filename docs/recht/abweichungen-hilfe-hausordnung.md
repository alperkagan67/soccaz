# Hilfe und Hausordnung gegen den Code (Backlog 282)

Status: **Liste, nur Doku. Kein Code und kein Rechtstext geändert.** Stand `main` f5a1ca2d (2026-12-03). Nur Quelltext gelesen, nichts ausgeführt, nichts im Browser angesehen. Keine rechtliche Bewertung: Änderungen an Rechtstexten sind **NEEDS-USER**.

Diese Liste ersetzt nicht die Analyse [anwaltspaket-4c-ist-verhalten.md](../ux/anwaltspaket-4c-ist-verhalten.md) und die Wortlaut-Entwürfe (PR #556). Sie zeigt, was nach dem Umbau der Hilfe (Texte jetzt in `src/lib/hilfe-texte.ts`, Deutsch und Englisch) noch abweicht. Englisch hat dieselbe Struktur; jede Änderung gilt für beide Sprachen.

## Abweichungen

| Nr | Wo | Text sagt | Code tut | Art |
|---|---|---|---|---|
| A1 | Hilfe `rueckerstattung` (nur Zahlungen AN) | „Bis 24 Stunden vor Anstoß abmelden: Es wird nichts berechnet.“ | Im Frist-Modell ist der Austritt ab **48** Stunden vor Anstoß gesperrt (`FIX_DEADLINE_HOURS`, `src/lib/deadlines.ts`; `PRIVATE_LIST_LOCK_HOURS`, `src/server/wallet.ts`). Gleicher Befund wie AGB § 4 (4c-1). | Frist falsch; zusammen mit den AGB entscheiden |
| A2 | Hausordnung „Folgen“ | Bei einer Sperre werden offene Zahlungen und Reservierungen ordnungsgemäß abgewickelt. | `setBanned` (`src/server/admin.ts`) setzt nur die Sperre und protokolliert; keine Abwicklung gefunden (4c-6). | Zusage ohne Funktion; Rechtstext |
| A3 | Hausordnung „Folgen“ | „zeitweise oder dauerhafte Sperre“ | Es gibt Sperren und Aufheben, **keine Dauer** und kein automatisches Aufheben. | „zeitweise“ nur von Hand |
| A4 | Hilfe `kontoLoeschen` (Zahlungen AUS) | Voraussetzungen: kein kommendes Spiel, kein Team allein verwalten. | `deleteAccount` (`src/server/account.ts`) prüft unabhängig vom Zahlungsschalter auch Restbetrag, laufende Abbuchung oder Erstattung und Zahlungsstreit; Konten mit Admin-Rolle werden abgewiesen. | Nur bei Altbestand bzw. Admins sichtbar; die Seite „Konto löschen“ nennt Hindernisse vorab |
| A5 | Hilfe `ligen` und `wasIstSocaz` | Ligen, Profi-Tag, Stadt-Challenge; „Gegner … finden, … Rangliste“ | In der Betriebsart nur Turniere sind Ligen, Profi-Tag, Spielsuche und Rangliste gesperrt (`src/lib/turnier-only.ts`). Die Bereichsfragen blendet die Hilfe dort aus (#626); `wasIstSocaz` ist als „offen“ markiert und beschreibt weiter die Gegnersuche. | Nur Betriebsart nur Turniere |

## Geprüft und passend

- Anmeldung ab 16 (`MIN_AGE`), Einladungslink 7 Tage (`INVITE_TTL_DAYS`), höchstens 20 Mitglieder (`MAX_TEAM_MEMBERS`).
- Bis zu 7 Hallen, je Zug 2 Stunden (`VETO_POOL_SIZE`, `VETO_TURN_MS`).
- 5 Spieler plus 1 Ersatz (`MAX_PER_TEAM` = 6).
- Ergebnis gilt nach 48 Stunden (`CONFIRM_WINDOW_HOURS`), Spieler-des-Spiels-Wahl 24 Stunden (`MVP_WINDOW_HOURS`).
- Hausordnung „Inhalte, die von mehreren Personen gemeldet werden, blenden wir vorläufig aus“: ab 3 Meldenden (`AUTO_HIDE_REPORTERS`); „Verwarnung“ und „Entfernen von Inhalten“ gibt es in der Moderation.
- Turniere im K.-o.-System (4c-3 erledigt mit #626).

## Nicht geprüft

- Hilfe `lobby` (AN): „Der Preis steht fest, sobald beide Captains bestätigt haben“: Die Bestätigung fixiert den Anteil (`fixShare`); alle weiteren Wege zur Fixierung habe ich nicht durchgespielt.
- Hilfe `rueckerstattung`, zweiter Punkt (Erstattung bei Absage): kein Fallkatalog (4c-2).
- Hilfe `profil`: Sichtbarkeit privater Profile in Teamseiten, Ranglisten und Spielerlisten.
- Hilfe `bezahlen`, `halleAnmelden`, `einspringen`, `jemandFehlt`, `terminOrt` (Termin-Abstimmung): nicht Satz für Satz gegen den Code gelesen.

## Vorschlag

1. A1 und A2 mit den Entwürfen aus PR #556 dem Betreiber bzw. der Kanzlei vorlegen (Wortlaut-Entscheid).
2. A3 ist eine Produktfrage: Dauer bauen oder Wort streichen.
3. A4 und A5 sind Hilfetexte ohne Rechtsaussage und können nach Freigabe des Wortlauts als kleiner Code-PR folgen.
