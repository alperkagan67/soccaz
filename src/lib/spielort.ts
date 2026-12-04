/** Backlog 569: Ein Spielort steht fest, wenn eine Plattform-Halle hängt ODER ein Ort eingetragen ist. Ohne beides keine Bestätigung und keine Abbuchung. */
export const hatSpielort = (m: { venueId: string | null; venueText: string | null }): boolean => Boolean(m.venueId || m.venueText?.trim());

export const SPIELORT_FEHLT = "Erst muss der Spielort feststehen.";
export const SPIELORT_FEST = "Der Spielort steht nach der ersten Bestätigung fest und kann nicht mehr geändert werden.";
