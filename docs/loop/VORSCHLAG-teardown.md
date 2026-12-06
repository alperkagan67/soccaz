# Vorschlag: verwaiste Browser-Prozesse verhindern (Teardown, Wrapper, Hook)

Status: **Vorschlag mit Begründung, nur Doku. Es wird nichts geändert, nichts gelockert.** Stand 2026-12-02. Anlass: Speicherabsturz (`chrome-headless-shell`, Fehler 0xe0000008 = zu wenig Speicher), auf dem Rechner liefen 8 und später 23 `chrome-headless-shell`-Prozesse ohne laufenden Test (Zählung mit `tasklist`, 2026-12-02; ob sie zu laufenden Tests gehörten, habe ich nicht geklärt). Regel: `CLAUDE.md` Browser-Regel (Regel-PR `regel/browser-aufraeumen`, NEEDS-USER) und Prüfschritt in `docs/loop/HERZSCHLAG.md`.

**Schutzdateien (NEEDS-USER, nichts davon wird hier geändert oder gelockert):** `tests/e2e/global-teardown.ts`, `tests/e2e/helpers.ts`, `tests/integration/db-guard.ts`, `scripts/ci-gate.mjs`, `.claude/`, `.github/`. Jede Änderung dort ist ein eigener Ausnahme-PR, den der Nutzer mergt, mit frischem Prüfer.

## 1. Befund: Woher kommen verwaiste Prozesse?
Belegt (Quelltext gelesen, nichts ausgeführt):
- `playwright.config.ts`: **kein `webServer`**; die Tests laufen gegen einen bereits laufenden Dev-Server (`E2E_BASE_URL`, Standard 3100); `workers: 1`; `globalTeardown` ist `tests/e2e/global-teardown.ts` und **räumt nur Testdaten in der Datenbank auf** (`cleanupTestData`), keine Prozesse. Den Server startet und beendet der Worker selbst, außerhalb von Playwright.
Allgemein bekannt, hier nicht nachgeprüft:
- Playwright schließt die Browser, die es selbst startet, am Ende eines Laufs; das gilt nicht, wenn der Läufer hart beendet wird (Zeitlimit des Befehls, abgebrochener Aufruf, Absturz): dann bleiben `chrome-headless-shell`-Prozesse als Waisen.

Vermutet (nicht belegt): Die übrigen Waisen stammen von Browser-Werkzeugen der Agenten (Playwright-MCP, Chromium-Subagenten), die nach einem Fehler oder einem Abbruch nie geschlossen werden. Ob das hier der Hauptanteil ist, lässt sich nur klären, wenn man die Prozesse einem Aufrufer zuordnet (Elternprozess, Startzeit).

## 2. Optionen
| Nr | Maßnahme | Schützt gegen | Preis und Risiko | Einordnung |
|---|---|---|---|---|
| A | **Regel und Herzschlag** (bereits vorgeschlagen): schließen, Beleg `tasklist`, Prüfschritt, höchstens 2 Browser-Tests | Vergessen | kostet nichts, wirkt nur bei Befolgung | **jetzt** |
| B | **Wrapper-Skript** `scripts/e2e-lauf.mjs` (neue Datei, keine Schutzdatei): startet den Dev-Server, ruft `playwright test` auf, beendet im `finally` den **eigenen** Prozessbaum (`taskkill /T` auf die eigene Prozess-ID, nie nach Namen), prüft am Ende per `tasklist`, ob eigene `chrome-headless-shell`-Prozesse übrig sind, druckt den Beleg und gibt einen Fehlercode, wenn ja | harter Abbruch **im** Wrapper, Fehlschlag, vergessenes Aufräumen | normaler Code-PR mit Test; ein hartes Beenden des Wrappers selbst fängt er nicht | **empfohlen** |
| C | **Zusatz im `globalTeardown`**: nach dem Datenbank-Aufräumen Browser-Prozesse zählen und warnen | Sichtbarkeit am Ende eines normalen Laufs | die Datei ist eine **Schutzdatei** (NEEDS-USER, Ausnahme-PR); läuft nicht, wenn der Läufer hart beendet wird (gerade dann entstehen Waisen); automatisches Beenden aller `chrome-headless-shell`-Prozesse würde fremde, laufende Tests anderer Worker töten | **nicht empfohlen** |
| D | **Hook unter `.claude/`** (zum Beispiel beim Stop einer Sitzung oder vor dem nächsten Browser-Aufruf): zählt `chrome-headless-shell`-Prozesse und **warnt** (keine Beendigung) | Sichtbarkeit über Sitzungen hinweg | `.claude/` ist NEEDS-USER (Ausnahme-PR mit frischem Prüfer); es gibt dort schon einen Stop-Hook und den Hook gegen blockierendes `sleep` (`.claude/hooks/sleep.mjs`), eine Warnung wäre ein weiterer; ein automatisches Beenden darf der Hook nicht, sonst Fremdschaden | nur wenn A und B nicht reichen; nur **Warnung** |
| E | **Prozesse einem Aufrufer zuordnen** (Elternprozess und Startzeit in der Herzschlag-Prüfung) statt „alle Waisen töten“ | falsche Beendigung | etwas Aufwand beim Herzschlag; schafft Evidenz zur Ursache (Abschnitt 1) | **ja, zur Klärung** |

## 3. Empfehlung
1. **Jetzt:** A (Regel, Herzschlag) und E: Bei jeder Herzschlag-Prüfung `tasklist` mit Elternprozess lesen, eindeutig verwaiste Prozesse (Elternprozess beendet) beenden und melden, alle anderen nur melden.
2. **Nächster Code-PR:** B (Wrapper). Er löst das Problem dort, wo es entsteht (Läufe durch Worker), ohne eine Schutzdatei zu berühren. Der Wrapper beendet nur den eigenen Prozessbaum; Namenssuche über alle Prozesse (`taskkill /IM chrome-headless-shell.exe`) ist verboten, weil sie fremde Tests trifft.
3. **Nur bei Bedarf:** D als reine Warnung (Ausnahme-PR NEEDS-USER). C nicht.

## 4. Grenzen
- Die Ursache der heutigen Waisen ist nicht geklärt; ich habe nichts beendet und nichts gemessen außer der Zahl (23 Prozesse beim Schreiben).
- Ein Hook oder Teardown kann einen hart beendeten Läufer nicht auffangen; nur der Herzschlag-Schritt und der Wrapper tun das teilweise.
- Windows: Der Prozessbaum wird mit `taskkill /PID <pid> /T /F` beendet; ob das bei jeder Playwright-Version alle Kindprozesse erfasst, ist zu testen (Test mit einem absichtlich abgebrochenen Lauf).

## 5. Offene Fragen
- **An den Task Manager:** Welche der heutigen 23 Prozesse gehören zu laufenden Tests (w4 T3-E2E auf 3102, w1 Erstnutzer auf 3101)? Ohne diese Klärung beende ich nichts.
- **An den Nutzer:** Soll B als Code-PR (Worker w4, da E2E) beauftragt werden?
