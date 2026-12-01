// Wohin darf eine Mitteilung (und ein Link zu einem Spiel) führen? Turnierspiele haben ihre Seite unter /spiele/<id>: die Lobby gehört zu Team- und Privatspielen und ist bei TURNIER_ONLY gesperrt.
import { pfadGesperrt, turnierOnlyOn } from "./turnier-only";

export const spielLink = (kind: string, matchId: string): string => (kind === "tournament" ? `/spiele/${matchId}` : `/lobby/${matchId}`);

const pfad = (url: string) => url.split(/[?#]/)[0].replace(/(.)\/+$/, "$1");

/** Die EINE Ausnahme von der Sperrliste: die Seite /halle selbst ist für Konten mit Hallenzugang offen (halleGesperrt); Unterseiten wie /halle/anfragen bleiben gesperrt. */
export const istHallenSeite = (url: string | null): boolean => Boolean(url) && pfad(url!) === "/halle";

/** Sicherung beim Speichern: bei TURNIER_ONLY nie ein Link in einen gesperrten Bereich ("Kommt bald"). Lieber kein Link als ein toter. `hallenzugang` gilt für DIESEN Empfänger. */
export function offenesZiel(url: string | null, env: Record<string, string | undefined> = process.env, opts: { hallenzugang?: boolean } = {}): string | null {
  if (!url || !turnierOnlyOn(env)) return url;
  if (opts.hallenzugang && istHallenSeite(url)) return url;
  return pfadGesperrt(pfad(url)) ? null : url;
}
