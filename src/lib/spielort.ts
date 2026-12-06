/**
 * Backlog 569: Ein Spielort steht fest, wenn eine Plattform-Halle hängt ODER ein Ort eingetragen ist. Ohne beides keine Bestätigung und keine Abbuchung.
 * Unsichtbare Zeichen (Zero-Width U+200B bis U+200D, U+2060, U+FEFF) zählen nicht als Inhalt, Steuerzeichen werden zu Leerzeichen: ein „leer“ aussehender Ort ist kein Ort.
 */
export const bereinigeOrt = (text: string | null | undefined): string =>
  (text ?? "")
    .replace(/[​-‍⁠﻿]/g, "")
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .trim();

/** Halle über die Kennung (Server) oder den Namen der verknüpften Halle (Seite); beides heißt „Plattform-Halle“. */
export const hatSpielort = (m: { venueId?: string | null; venueName?: string | null; venueText?: string | null }): boolean =>
  Boolean(m.venueId || m.venueName || bereinigeOrt(m.venueText));

export const SPIELORT_FEHLT = "Erst muss der Spielort feststehen.";
export const SPIELORT_NICHT_LEER = "Nach einer Bestätigung kann der Spielort nur geändert, nicht mehr geleert werden.";
