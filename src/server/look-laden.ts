import { connection } from "next/server";
import { getSetting } from "./settings";

/**
 * Dunkler Lade-Fallback für den neuen Look (Schalter `look_start_enabled`). Solange eine Seite per Streaming nachkommt, steht in `layout.tsx` der Fallback „Lädt…“ im Dokument; ohne Look-Seite im Dokument
 * wäre der Grund dabei hell (bei heller Systemeinstellung) und blitzte beim Wechsel zwischen Look-Seiten auf. Nur bei Schalter AN rendert das Layout deshalb ein kleines Stil-Element (`LADEN_STIL`);
 * bei AUS (Standard) wird nichts gerendert.
 *
 * Fehlersicher: scheitert das Lesen (Datenbank), gilt AUS; ein Fehler hier darf nie eine Seite kippen. Kurzer Speicher-Cache je Instanz, damit nicht jede Anfrage die Datenbank fragt
 * (der Marker betrifft nur den Fallback; ein veralteter Wert für höchstens {@link TTL_MS} ist harmlos).
 */
export const TTL_MS = 10_000;

/** Nur der Fallback (Element mit `data-laedt`) wird dunkel, samt Grund des Dokuments (Nutzerentscheid 04.12.: kein Browser-Speicher, der Server entscheidet; die Seite ohne Look-Hülle ist nach dem Laden wieder hell); die Look-Seite selbst setzt ihre Haut wie bisher über ihren eigenen Marker. */
export const LADEN_STIL = "html:has([data-laedt]){background:#0f1914;color-scheme:dark}body:has([data-laedt]){--bg:#0f1914;--ink:#eef4f0;--muted:#a3b5ab;color-scheme:dark}";

let stand: { an: boolean; bis: number } | null = null;

export async function lookLadenAn(jetztVorgabe?: number): Promise<boolean> {
  await connection(); // Cache Components: zuerst zur Anfragezeit werden, DANN die Uhr lesen (Date.now() beim Prerender ist ein Fehler im Build, Muster src/app/teams/page.tsx)
  const jetzt = jetztVorgabe ?? Date.now();
  if (stand && stand.bis > jetzt) return stand.an;
  let an = false;
  try {
    an = (await getSetting<boolean>("look_start_enabled", false)) === true;
  } catch {
    an = false;
  }
  stand = { an, bis: jetzt + TTL_MS };
  return an;
}

/** Nur für Tests. */
export function lookLadenZuruecksetzen(): void {
  stand = null;
}
