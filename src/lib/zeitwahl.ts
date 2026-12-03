import { formatDateTime } from "./time";

// Zeitwahl und Hallen (Vertrag 011 AC-12, Option A): Texte für die Ablehnung und den Hinweis. Reine Funktionen, ohne Datenbank.

/** "Zu dieser Zeit ist in Essen keine Halle frei. Nächste freie Zeit: Sa., 05.12., 19:00 Uhr." Mit `wann` (Wochen-Serie): "Am Sa., 12.12., 19:00 Uhr ist in Essen keine Halle frei." */
export function keineHalleMeldung(city: string, naechste: Date | null, wann?: Date): string {
  const kopf = wann ? `Am ${formatDateTime(wann)} Uhr ist in ${city} keine Halle frei.` : `Zu dieser Zeit ist in ${city} keine Halle frei.`;
  return naechste ? `${kopf} Nächste freie Zeit: ${formatDateTime(naechste)} Uhr.` : `${kopf} Bitte wähle einen anderen Tag.`;
}

/** Hinweis bei einer Zeit, zu der nur Hallen ohne eingetragene Öffnungszeiten in der Stadt liegen: wählbar, aber nicht zugesichert. */
export const AUF_ANFRAGE_HINWEIS = "Für diese Zeit fragen wir die Hallen an. Ob eine Halle frei ist, bestätigt sie später.";

/** Nach dem Eintragen der vorgeschlagenen Zeit: gespeichert ist noch nichts, der nächste Schritt wird genannt. */
export const zeitUebernommen = (zeit: string, danach: string): string => `Zeit eingetragen: ${zeit}. Noch nicht gespeichert: Jetzt „${danach}“ wählen.`;

/** Ein Wert für das Feld datetime-local (Berliner Zeit) aus einem Zeitpunkt: für den Knopf "Diese Zeit nehmen". */
export { toBerlinInputValue as alsEingabewert } from "./time";
