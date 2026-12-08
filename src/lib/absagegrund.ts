import { formatEuro } from "@/lib/money";
import { RUECKBUCHUNG_ZUSATZ_DE } from "@/lib/rueckbuchung-zusatz";

// Der Absagegrund wird einmal am Spiel gespeichert und gilt für alle gleich. Gelesen wird er je Person: Wer nie etwas gezahlt hat (Wartende, Nicht-Zahler, Gäste),
// liest nicht "Alle bekommen ihren Anteil zurück", sondern den Satz für sich. DIE Stelle für diesen Satz; Erstattungssatz und Betrag setzen darauf auf.
export const SATZ_ANTEIL_ZURUECK = "Alle bekommen ihren Anteil zurück.";
export const SATZ_NICHTS_ABGEBUCHT = "Bei dir wurde nichts abgebucht.";

export const SATZ_DIESELBE_KARTE = "Das Geld geht auf dieselbe Karte zurück."; // keine Erstattungsdauer nennen
export const SATZ_UEBERNOMMEN = "Dein Anteil wurde übernommen. Der Betrag geht an die Person zurück, die ihn bezahlt hat."; // ohne Namen (Vertrag 012)

/** cents: selbst gezahlte Summe (als Zahler, auch für übernommene Plätze); uebernommen: der eigene Platz wurde von einer anderen Person bezahlt. */
export type Zahlungslage = { cents: number; uebernommen: boolean };

// ohne die Sätze, die nur für Zahler gelten
const ohneZahlerSaetze = (grund: string, ersatz: string) =>
  grund
    .replace(SATZ_ANTEIL_ZURUECK, ersatz)
    .replace(` ${RUECKBUCHUNG_ZUSATZ_DE}`, "") // der Zusatz zur Rückbuchung betrifft nur, wer gezahlt hat
    .trim();

// Admin-Gründe sind frei eingegeben: vor dem angehängten Satz steht immer eine Satzgrenze
const alsSatz = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** hatGezahlt: es gab für diese Person je eine erfolgreiche Abbuchung zu diesem Spiel (auch wenn sie inzwischen erstattet oder angefochten ist). lage: für Betrag und Übernahme. */
export function absagegrundFuer(grund: string, hatGezahlt: boolean, lage?: Zahlungslage): string {
  if (lage && lage.cents > 0) return `${alsSatz(grund.replace(` ${RUECKBUCHUNG_ZUSATZ_DE}`, ""))} Du hast ${formatEuro(lage.cents)} gezahlt. ${SATZ_DIESELBE_KARTE} ${RUECKBUCHUNG_ZUSATZ_DE}`; // Zusatz genau einmal, direkt beim Erstattungsversprechen (Geldregel 06.12.)
  if (lage?.uebernommen) return grund.includes(SATZ_ANTEIL_ZURUECK) ? ohneZahlerSaetze(grund, SATZ_UEBERNOMMEN) : `${alsSatz(grund)} ${SATZ_UEBERNOMMEN}`;
  if (hatGezahlt) return grund;
  return ohneZahlerSaetze(grund, SATZ_NICHTS_ABGEBUCHT);
}
