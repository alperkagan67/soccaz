// Kennungen (UUID) aus der Eingabe: Die Datenbank vergleicht sie ohne Rücksicht auf Groß- und Kleinschreibung, ein Textvergleich im Code aber nicht.
// Vor jedem Vergleich mit `===` darum auf die Schreibweise der Datenbank (klein) bringen. Keine UUID: null.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function kennung(wert: unknown): string | null {
  return typeof wert === "string" && UUID.test(wert) ? wert.toLowerCase() : null;
}
