// Wohin darf eine Mitteilung (und ein Link zu einem Spiel) führen? Turnierspiele haben ihre Seite unter /spiele/<id>: die Lobby gehört zu Team- und Privatspielen und ist bei TURNIER_ONLY gesperrt.
import { pfadGesperrt, turnierOnlyOn } from "./turnier-only";

export const spielLink = (kind: string, matchId: string): string => (kind === "tournament" ? `/spiele/${matchId}` : `/lobby/${matchId}`);

/** Sicherung beim Speichern: bei TURNIER_ONLY nie ein Link in einen gesperrten Bereich ("Kommt bald"). Lieber kein Link als ein toter. */
export function offenesZiel(url: string | null, env: Record<string, string | undefined> = process.env): string | null {
  if (!url || !turnierOnlyOn(env)) return url;
  return pfadGesperrt(url.split(/[?#]/)[0]) ? null : url;
}
