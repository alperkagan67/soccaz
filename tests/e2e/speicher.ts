import type { Page } from "@playwright/test";
import { BESUCHE_SCHLUESSEL, BESUCH_SITZUNG } from "@/lib/install-hinweis";

// Prüfung "nichts im Browser-Speicher" (Nutzerentscheid 04.12.). EINE Ausnahme, exakte Namen, kein Präfix und kein Muster:
// die zwei Merker des Installhinweises aus #723 (Besuchszähler im localStorage, Besuchsmarke im sessionStorage). Jeder andere Eintrag ist ein Fehler.
// Ausnahme fällt mit A2 Teil 3 weg (Nutzerentscheid 04.12.: Installhinweis ins Konto); dann gilt wieder "gar keiner" und diese Liste wird leer.
export const AUSNAHME_INSTALLHINWEIS = { local: [BESUCHE_SCHLUESSEL], session: [BESUCH_SITZUNG] } as const;

/** Reine Auswertung (ohne Browser testbar): alle Schlüssel, die nicht auf der Ausnahmeliste stehen, als "local:<name>" bzw. "session:<name>". */
export function fremdeSpeicherEintraege(speicher: { local: string[]; session: string[] }): string[] {
  const fremd = (art: "local" | "session") => speicher[art].filter((k) => !(AUSNAHME_INSTALLHINWEIS[art] as readonly string[]).includes(k)).map((k) => `${art}:${k}`);
  return [...fremd("local"), ...fremd("session")];
}

/** Liest alle Schlüssel beider Speicher der Seite und liefert die fremden (Erwartung: leere Liste). */
export async function fremderBrowserSpeicher(page: Page): Promise<string[]> {
  const speicher = await page.evaluate(() => ({ local: Object.keys(window.localStorage), session: Object.keys(window.sessionStorage) }));
  return fremdeSpeicherEintraege(speicher);
}
