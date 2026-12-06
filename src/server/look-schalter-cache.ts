import { cacheLife, cacheTag } from "next/cache";
import { getSetting } from "./settings";

/** Cache-Tag des Look-Schalters; beim Umschalten wird er sofort erneuert (look-schalter-actions.ts). */
export const LOOK_SCHALTER_TAG = "look-schalter";

/**
 * Look-Schalter für das ERSTE HTML (Backlog 518, Nutzerentscheid 04.12.: kein Browser-Speicher): das Root-Layout setzt `data-look-hinweis` am <html>, damit der erste Frame dunkel ist.
 * Das Layout liegt in der statischen Hülle. Ein Cache mit `revalidate` oder `expire` unter 5 Minuten ist laut Cache-Components-Doku ein „dynamisches Loch“ AUSSERHALB von Suspense und bricht das
 * Vorrendern vieler Routen (Build: „Unexpected cache miss after cache warming phase during prerendering“, weniger teilweise vorgerenderte Routen). Deshalb mindestens 5 Minuten:
 * - Umschalten über die Admin-Aktion erneuert den Tag sofort (`updateTag`, look-schalter-actions.ts), im eigenen Prozess ohne Wartezeit;
 * - eine Änderung direkt in der Datenbank oder in einem anderen Prozess wirkt nach höchstens etwa 5 Minuten (Betrieb: danach den Schalter einmal im Admin umschalten);
 * - ein beim Build eingebackener Wert (dort ist die Datenbank oft nicht erreichbar, dann AUS) kann nach einem Deploy bis zu etwa 5 Minuten stehen bleiben.
 * Folge im Fehlerfall ist nur ein heller erster Frame, keine Funktionsstörung. Fehlersicher: scheitert das Lesen (Datenbank), gilt AUS; ein Fehler hier darf nie eine Seite kippen.
 */
export async function lookHinweisAn(): Promise<boolean> {
  "use cache";
  cacheTag(LOOK_SCHALTER_TAG);
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  try {
    return (await getSetting<boolean>("look_start_enabled", false)) === true;
  } catch {
    return false;
  }
}
