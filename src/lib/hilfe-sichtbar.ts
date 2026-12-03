// Hilfe in der Betriebsart TURNIER_ONLY: Fragen zu gesperrten Bereichen werden ausgeblendet statt beschrieben (Entwurf 4c Abschnitt 5).
// Eine Quelle für "gesperrt": pfadGesperrt in turnier-only.ts (Navigation, Seitensperre, Live-Kanäle, sitemap lesen dieselbe Liste).
import { pfadGesperrt, turnierOnlyOn } from "./turnier-only";

/** "offen" = allgemeine Frage ohne eigenen Bereich (immer sichtbar), sonst der Pfad des Bereichs, den die Antwort beschreibt. */
export type HilfeBereich = "offen" | `/${string}`;

export function frageSichtbar(bereich: HilfeBereich, env: Record<string, string | undefined> = process.env): boolean {
  if (bereich === "offen") return true;
  return !(turnierOnlyOn(env) && pfadGesperrt(bereich));
}
