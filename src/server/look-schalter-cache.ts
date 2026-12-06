import { cacheLife, cacheTag } from "next/cache";
import { getSetting } from "./settings";

/** Cache-Tag des Look-Schalters; beim Umschalten wird er sofort erneuert (look-schalter-actions.ts). */
export const LOOK_SCHALTER_TAG = "look-schalter";

/**
 * Look-Schalter für das ERSTE HTML (Backlog 518, Nutzerentscheid 04.12.: kein Browser-Speicher): das Root-Layout setzt `data-look-hinweis` am <html>, damit der erste Frame dunkel ist.
 * Das Layout liegt in der statischen Hülle; deshalb ein kurzer Cache mit Tag statt einer Anfrage-Lesung:
 * - `revalidate` 15 s: eine geänderte Einstellung (anderer Prozess, direkt in der Datenbank) wirkt nach höchstens etwa 15 Sekunden;
 * - `expire` 60 s: ein beim Build eingebackener Wert (dort ist die Datenbank oft nicht erreichbar, dann AUS) ist beim Start längst abgelaufen und wird nie ausgeliefert, sondern neu gelesen;
 * - Umschalten über die Admin-Aktion erneuert den Tag sofort (`updateTag`), im eigenen Prozess ohne Wartezeit.
 * Fehlersicher: scheitert das Lesen (Datenbank), gilt AUS; ein Fehler hier darf nie eine Seite kippen.
 */
export async function lookHinweisAn(): Promise<boolean> {
  "use cache";
  cacheTag(LOOK_SCHALTER_TAG);
  cacheLife({ stale: 15, revalidate: 15, expire: 60 });
  try {
    return (await getSetting<boolean>("look_start_enabled", false)) === true;
  } catch {
    return false;
  }
}
