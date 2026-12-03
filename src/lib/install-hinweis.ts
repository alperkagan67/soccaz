// Wann der Installationshinweis erscheinen darf (Backlog 378, Entscheid Orchestrator): erst beim zweiten Besuch oder nach einer
// sinnvollen Aktion, nie während Anmelden, Willkommen, Einladung oder in einem Assistenten. Alles bleibt im Browser (kein Server, kein Konto).

const ABLAEUFE = [/^\/anmelden(\/|$)/, /^\/willkommen(\/|$)/, /^\/einladung(\/|$)/, /^\/spiel\/[^/]+$/, /^\/app\/(suche|privatspiel|turniere|teams)\/neu(\/|$)/, /^\/halle\/anfragen(\/|$)/, /^\/unter-16(\/|$)/];

/** Ist die Seite Teil eines Ablaufs, der nicht gestört werden darf? */
export const imAblauf = (pfad: string): boolean => ABLAEUFE.some((r) => r.test(pfad));

export const BESUCHE_SCHLUESSEL = "socaz.besuche";
export const BESUCH_SITZUNG = "socaz.besuch";
export const AKTION_SCHLUESSEL = "socaz.aktion";

type Speicher = Pick<Storage, "getItem" | "setItem">;

/**
 * Zählt je Browser-Sitzung (Tab) einmal und merkt eine sinnvolle Aktion (hier: einem Team beigetreten, `?beigetreten=1`).
 * Mehrfach aufrufbar ohne Wirkung. Ohne Speicher: nicht anzeigen.
 */
export function darfZeigen(local: Speicher, sitzung: Speicher, suche: string): boolean {
  try {
    let besuche = Number(local.getItem(BESUCHE_SCHLUESSEL) ?? "0") || 0;
    if (sitzung.getItem(BESUCH_SITZUNG) !== "1") {
      sitzung.setItem(BESUCH_SITZUNG, "1");
      besuche += 1;
      local.setItem(BESUCHE_SCHLUESSEL, String(besuche));
    }
    if (new URLSearchParams(suche).get("beigetreten") === "1") local.setItem(AKTION_SCHLUESSEL, "1");
    return besuche >= 2 || local.getItem(AKTION_SCHLUESSEL) === "1";
  } catch {
    return false;
  }
}
