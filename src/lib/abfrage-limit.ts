// Einfache Begrenzung für Lese-Aktionen: höchstens `max` Abfragen je Schlüssel (Konto) und Fenster. Im Speicher dieses Prozesses; die Prüfung beim Speichern bleibt die maßgebliche.
export function begrenzer(max: number, fensterMs: number) {
  const abfragen = new Map<string, number[]>();
  return (schluessel: string, jetzt = Date.now()): boolean => {
    const neu = (abfragen.get(schluessel) ?? []).filter((t) => jetzt - t < fensterMs);
    const zuViel = neu.length >= max;
    if (!zuViel) neu.push(jetzt);
    abfragen.set(schluessel, neu);
    if (abfragen.size > 5000) for (const [k, v] of abfragen) if (!v.some((t) => jetzt - t < fensterMs)) abfragen.delete(k);
    return zuViel;
  };
}
