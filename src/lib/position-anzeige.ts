// EINE Quelle für die Anzeige der Position (Entscheid Task Manager, Erstnutzer B7c/452): gespeichert bleiben die Werte aus POSITIONS (src/lib/validation.ts),
// angezeigt wird überall dasselbe Wort: „Sturm“ statt „Angriff“, „Torwart“ (nicht „Tor“: das ist auch der Treffer). Kurzcodes für Karten und Zeilen ebenso hier.
export const POSITION_WORT: Record<string, string> = { Torwart: "Torwart", Abwehr: "Abwehr", Mittelfeld: "Mittelfeld", Angriff: "Sturm", Flexibel: "Flexibel" };
export const POSITION_KURZCODE: Record<string, string> = { Torwart: "TW", Abwehr: "AB", Mittelfeld: "MF", Angriff: "ST", Flexibel: "FX" };

import type { MessageKey, Translator } from "@/lib/i18n";

/** Anzeigewort zum gespeicherten Wert; unbekannte Werte bleiben, wie sie sind. */
export const positionAnzeige = (wert: string | null | undefined): string => (wert ? (POSITION_WORT[wert] ?? wert) : "");

/** Wort in der Sprache der Seite (Schlüssel position.*); Deutsch wie positionAnzeige, unbekannte Werte bleiben, wie sie sind. */
export const positionText = (wert: string | null | undefined, t: Translator): string => (wert && wert in POSITION_WORT ? t(`position.${wert}` as MessageKey) : wert ? wert : "");
