import { RUECKBUCHUNG_ZUSATZ_DE } from "@/lib/rueckbuchung-zusatz";

// Der Absagegrund wird einmal am Spiel gespeichert und gilt für alle gleich. Gelesen wird er je Person: Wer nie etwas gezahlt hat (Wartende, Nicht-Zahler, Gäste),
// liest nicht "Alle bekommen ihren Anteil zurück", sondern den Satz für sich. DIE Stelle für diesen Satz; Erstattungssatz und Betrag setzen darauf auf.
export const SATZ_ANTEIL_ZURUECK = "Alle bekommen ihren Anteil zurück.";
export const SATZ_NICHTS_ABGEBUCHT = "Bei dir wurde nichts abgebucht.";

/** hatGezahlt: es gab für diese Person je eine erfolgreiche Abbuchung zu diesem Spiel (auch wenn sie inzwischen erstattet oder angefochten ist). */
export function absagegrundFuer(grund: string, hatGezahlt: boolean): string {
  if (hatGezahlt) return grund;
  return grund
    .replace(SATZ_ANTEIL_ZURUECK, SATZ_NICHTS_ABGEBUCHT)
    .replace(` ${RUECKBUCHUNG_ZUSATZ_DE}`, "") // der Zusatz zur Rückbuchung betrifft nur, wer gezahlt hat
    .trim();
}
