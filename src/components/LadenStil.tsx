import { LADEN_STIL, lookLadenAn } from "@/server/look-laden";

/**
 * Macht den Lade-Fallback der Seite dunkel, solange der neue Look (Schalter look_start_enabled) eingeschaltet ist (Erklärung und Fehlerverhalten: src/server/look-laden.ts).
 * Steht in `layout.tsx` in einer eigenen Suspense-Grenze (Lesen zur Anfragezeit, wie alle dynamischen Teile des Layouts); bei AUS wird nichts gerendert.
 */
export async function LadenStil() {
  if (!(await lookLadenAn())) return null;
  return <style>{LADEN_STIL}</style>;
}
