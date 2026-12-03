// Kennungen (UUID) aus der Eingabe: Die Datenbank vergleicht sie ohne Rücksicht auf Groß- und Kleinschreibung, ein Textvergleich im Code aber nicht.
// Vor jedem Vergleich mit `===`, jeder Sperre und jedem Protokolleintrag darum auf die Schreibweise der Datenbank bringen (klein, ohne Leerzeichen). Keine UUID: null.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function kennung(wert: unknown): string | null {
  if (typeof wert !== "string") return null;
  const t = wert.trim();
  return UUID.test(t) ? t.toLowerCase() : null;
}
