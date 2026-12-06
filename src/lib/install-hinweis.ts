// Wann der Installationshinweis erscheinen darf (Backlog 378, Entscheid Orchestrator): erst beim zweiten Besuch oder nach einer
// sinnvollen Aktion, nie während Anmelden, Willkommen, Einladung oder in einem Assistenten. Alles bleibt im Browser (kein Server, kein Konto).

const ABLAEUFE = [/^\/app\/einstellungen\/konto-loeschen(\/|$)/, /^\/anmelden(\/|$)/, /^\/willkommen(\/|$)/, /^\/einladung(\/|$)/, /^\/spiel\/[^/]+$/, /^\/app\/(suche|privatspiel|turniere|teams)\/neu(\/|$)/, /^\/halle\/anfragen(\/|$)/, /^\/unter-16(\/|$)/];

/** Ist die Seite Teil eines Ablaufs, der nicht gestört werden darf? */
export const imAblauf = (pfad: string): boolean => ABLAEUFE.some((r) => r.test(pfad));

// Datensparsam: nur diese drei Merker im Browser, der Besuchszähler endet bei 2 (mehr wird nicht gebraucht).
export const BESUCHE_SCHLUESSEL = "installHinweis.besuche";
export const BESUCH_SITZUNG = "installHinweis.besuch";
export const AKTION_SCHLUESSEL = "installHinweis.aktion";

type Speicher = Pick<Storage, "getItem" | "setItem">;

/** Sinnvolle Aktion merken (hier: einem Team beigetreten), im Erfolgszweig des Beitritts aufrufen. Ohne Speicher: nichts. */
export function merkeAktion(local: Speicher): void {
  try {
    local.setItem(AKTION_SCHLUESSEL, "1");
  } catch {
    /* ohne Speicher bleibt es beim Besuchszähler */
  }
}

/**
 * Zählt je Browser-Sitzung (Tab) einmal, höchstens bis 2.
 * Mehrfach aufrufbar ohne Wirkung. Ohne Speicher: nicht anzeigen.
 */
export function darfZeigen(local: Speicher, sitzung: Speicher): boolean {
  try {
    let besuche = Number(local.getItem(BESUCHE_SCHLUESSEL) ?? "0") || 0;
    if (sitzung.getItem(BESUCH_SITZUNG) !== "1") {
      sitzung.setItem(BESUCH_SITZUNG, "1");
      besuche = Math.min(besuche + 1, 2);
      local.setItem(BESUCHE_SCHLUESSEL, String(besuche));
    }
    return besuche >= 2 || local.getItem(AKTION_SCHLUESSEL) === "1";
  } catch {
    return false;
  }
}
