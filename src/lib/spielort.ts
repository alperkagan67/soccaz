import { DEFAULT_LOCALE, translate } from "./i18n";
/**
 * Backlog 569: Ein Spielort steht fest, wenn eine Plattform-Halle hängt ODER ein Ort eingetragen ist. Ohne beides keine Bestätigung und keine Abbuchung.
 * Unsichtbare Zeichen (Formatzeichen Cf: Zero-Width, Bidi, U+2060, U+FEFF, Soft-Hyphen; dazu Braille-Leerzeichen U+2800, Hangul-Füller U+3164, U+115F, U+1160, U+FFA0) zählen nicht als Inhalt, Steuerzeichen werden zu Leerzeichen: ein „leer“ aussehender Ort ist kein Ort.
 */
export const bereinigeOrt = (text: string | null | undefined): string =>
  (text ?? "")
    .replace(/\p{Cc}/gu, " ")
    .replace(/[\p{Cf}⠀ㅤᅟᅠﾠ­]/gu, "")
    .trim();

/** Halle über die Kennung (Server) oder den Namen der verknüpften Halle (Seite); beides heißt „Plattform-Halle“. */
export const hatSpielort = (m: { venueId?: string | null; venueName?: string | null; venueText?: string | null }): boolean =>
  Boolean(m.venueId || m.venueName || bereinigeOrt(m.venueText));

/** Backlog 569 (Nutzerentscheid 2026-12-06): ein Spielort ist nur die Auswahl einer Halle aus der Hallenliste, kein Freitext. */
export const HALLE_WAEHLEN = translate(DEFAULT_LOCALE, "spielort.waehleHalle"); // Fehlertexte des Servers sind wie bei den anderen Aktionen Deutsch (DEFAULT_LOCALE)

/**
 * Haken für D3 (Connect, AC-D3-9/-11): EINE Stelle für "diese Halle darf als Spielort gewählt werden". Heute: aktiv und freigegeben.
 * D3 ergänzt hier genau eine Bedingung (Connect-Konto eingerichtet, sobald der Zahlungsschalter AN ist); sonst ändert sich nichts.
 */
export const hatBuchbareHalle = (v: { active: boolean; approvalStatus: string }): boolean => v.active && v.approvalStatus === "approved";

export const SPIELORT_FEHLT = "Erst muss der Spielort feststehen.";
export const SPIELORT_UNSICHTBAR = "Bitte einen Ort mit sichtbaren Zeichen eintragen.";
export const SPIELORT_NICHT_LEER = "Nach einer Bestätigung kann der Spielort nur geändert, nicht mehr geleert werden.";

/** Backlog 569: Hallenauswahl: Hallen der Spielstadt zuerst, die übrigen Städte danach gruppiert (Städte und Hallen alphabetisch); jede Halle genau einmal. */
export function hallenNachStadt<T extends { name: string; city: string }>(hallen: T[], spielstadt: string | null): { eigene: T[]; andere: { city: string; hallen: T[] }[] } {
  const nachName = (a: T, b: T) => a.name.localeCompare(b.name, "de");
  const eigene = hallen.filter((h) => spielstadt !== null && h.city === spielstadt).sort(nachName);
  const rest = hallen.filter((h) => spielstadt === null || h.city !== spielstadt);
  const staedte = [...new Set(rest.map((h) => h.city))].sort((a, b) => a.localeCompare(b, "de"));
  return { eigene, andere: staedte.map((city) => ({ city, hallen: rest.filter((h) => h.city === city).sort(nachName) })) };
}

/** Backlog 569: sieht der Betrachter das Feld "Halle und Termin" eines Privatspiels? Nur der Veranstalter (Captain des Heim-Teams), nur im Status lobby. Eine Quelle für die Lobby-Seite und den Knopf "Spielort ändern" der Übersicht. */
export const privatspielPanelSichtbar = (m: { kind: string; status: string; homeId: string; adminOf: string[] }): boolean =>
  m.kind === "private" && m.status === "lobby" && m.adminOf.includes(m.homeId);
