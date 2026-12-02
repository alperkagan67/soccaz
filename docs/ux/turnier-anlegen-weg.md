# Konzept: Der Weg zum „Turnier anlegen“

Status: **Entwurf, nur Konzept, kein Code.** Ergänzt den ersten Punkt in `docs/ux/umbau-turnier-profil-halle.md` (Gruppe D) um Schritte, Dateien und das Erstnutzer-Kriterium. Quelle: Erstnutzer-Test Turnier-Assistent (Backlog 365 und 366). Ohne Termine.

Grenze: Der Befund stützt sich auf den Code von `origin/main` (3ed7b590); ich habe den Weg für dieses Dokument nicht neu im Browser durchgespielt.

## 1. Wer darf was
- Turniere anlegen dürfen **freigeschaltete Veranstalter** (`users.isOrganizer`) und Plattform-Admins (`src/app/app/turniere/neu/page.tsx`, Zeile `allowed`). Wer nicht freigeschaltet ist, sieht dort einen Hinweis mit Kontaktseite (und, falls hinterlegt, der Notfallnummer).
- Wer das Willkommen noch nicht abgeschlossen hat (`onboardedAt` leer), wird von `requireUser` auf `/willkommen?next=<Ziel>` geleitet; nach dem Abschluss führt `next` zum Ziel zurück (`src/server/session.ts`, `src/app/willkommen/page.tsx`).

## 2. Heute (Code und Befund)
| Schritt | Wo | Was der Nutzer sieht |
|---|---|---|
| 1 | Menü „Turniere“ (`/turniere`) | Überschrift, Filter nach Stadt, **Knopf „Turnier veranstalten“ nur wenn das Willkommen abgeschlossen ist** (`user?.onboardedAt`), flach (Zweitknopf), darunter der Satz „Nur freigeschaltete Veranstalter legen Turniere an …“ für alle. |
| 2 | `/app/turniere/neu` | Für Berechtigte der Assistent (hinter dem Schalter) bzw. das Formular; für alle anderen der Hinweis. |
| Befund 365 | Der Test fand im Menü keinen Knopf, der Link stand erst ganz unten auf `/app`; der Satz „Nur freigeschaltete Veranstalter …“ widerspricht dem Knopf bei freigeschalteten Nutzern. |
| Befund 366 | Wer frisch kommt, muss zuerst das Willkommen (fünf Schritte, darunter ein Geburtsdatum-Feld ohne Formatangabe) durchlaufen, bevor irgendein Weg frei ist; der Menüpunkt „Turniere“ bietet bis dahin keinen Knopf. |

## 3. Ziel
| Schritt | Nutzer | Wo | Soll |
|---|---|---|---|
| 1 | freigeschalteter Veranstalter, eingerichtet | `/turniere` | **Hauptknopf „Turnier anlegen“ ganz oben** (vor dem Filter), kein Hinweissatz. |
| 2 | derselbe | `/app/turniere/neu` | Erster Schritt des Assistenten sichtbar. |
| 1 | nicht freigeschaltet | `/turniere` | **Kein Knopf**; der Hinweis steht am Ende der Seite mit Link zur Kontaktseite („So wirst du Veranstalter“). |
| 1 | freigeschaltet, Willkommen **nicht** abgeschlossen | `/turniere` | Der Knopf ist sichtbar und führt über `/willkommen?next=/app/turniere/neu`; nach dem Abschluss landet er im Assistenten (nicht auf `/app`). |
| Willkommen | alle mit `next` | `/willkommen` | Geburtsdatum nennt sein Format (Hinweiszeile besteht seit #486 zum Neuladen); Rückkehr zum Ziel ohne weiteren Umweg. Ob einzelne Schritte entfallen dürfen (zum Beispiel Position, Backlog 302), ist eine Produktfrage. |

**Konzeptfrage ohne Produktentscheid:** Das Willkommen enthält Pflichtangaben (Alter, Zustimmung). Der Plan verkürzt es nicht, sondern sorgt nur dafür, dass der Weg zum Ziel erhalten bleibt (`next`) und der Knopf auch vorher erreichbar ist.

## 4. Erstnutzer-Kriterium
Ziel in Nutzersprache: **„Ich möchte ein Turnier anlegen.“** (Startadresse `/`, Handy 390 × 667 und 390 × 844.)

| Fall | Testkonto | Höchstens X Aktionen bis zum ersten Schritt des Assistenten |
|---|---|---|
| Eingerichteter Veranstalter | freigeschaltet (`isOrganizer`), Willkommen abgeschlossen | **3** (Menü „Turniere“, „Turnier anlegen“, erster Schritt sichtbar) |
| Frischer Veranstalter | freigeschaltet, noch nie angemeldet | **12** (Anmelden, Willkommen mit seinen Schritten, Rückkehr, Assistent) |
| Nicht freigeschalteter Nutzer | ohne `isOrganizer` | Ziel „Ich möchte wissen, wie ich Veranstalter werde“: **4** (Menü „Turniere“, Hinweis, Kontaktseite, Weg zur E-Mail) |

Eine Aktion ist ein Tippen oder eine abgeschlossene Eingabe; Seiten-Ladezeiten und Scrollen zählen nicht. Sackgasse = kein erkennbarer nächster Schritt oder ein Fehler ohne Ausweg. Der Tester bekommt X nicht. Die Werte sind ein **Vorschlag** des Task Managers zur Bestätigung.

## 5. Dateien und Aufwand
- `src/app/turniere/page.tsx` (Knopf, Hinweis ans Ende, Zustandsunterscheidung), `src/app/app/page.tsx` (Link „Turnier veranstalten“ nur noch als zweiter Zugang), `src/app/willkommen/page.tsx` und `src/app/willkommen/PlayerOnboarding.tsx` (nur falls das Willkommen angefasst wird, Dateiliste vorab), `tests/e2e/` zur Turnierliste und zum Willkommen (Test-IDs bleiben).
- Nicht angefasst: `src/server/session.ts` (die Rückkehr über `next` besteht), `src/server/tournaments.ts`, Zahlungsdateien.
- Aufwand: 1 bis 2 Task-Tage für Knopf, Hinweis und Zustände; das Willkommen zusätzlich nach der Produktentscheidung zu Backlog 302.
- Erstnutzer-Tests: drei Läufe (siehe oben); der erste braucht einen Veranstalter-Seed (`isOrganizer`, Willkommen abgeschlossen), der zweite einen frischen Dev-Login (freigeschaltet über den Seed oder die Admin-Seite „Nutzer“).

## 6. Offen
- Ob der Knopf bei nicht freigeschalteten Nutzern ganz entfällt oder ein „Veranstalter werden“-Weg ihn ersetzt (Vorschlag: ersetzt, mit Link zur Kontaktseite).
- Ob die Notfallnummer auf der Hinweisseite (`emergency_phone`) im neuen Look bleibt.
