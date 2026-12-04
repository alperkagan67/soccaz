// Grenzen des Haupt-Pools (Backlog 35). Rein: die Umgebung kommt von außen.
// Ohne Zeitlimit wartet eine Anfrage unbegrenzt auf eine Verbindung; `max` bleibt beim bisherigen Standard von pg.
export const POOL_MAX_STANDARD = 10;
export const POOL_MAX_OBERGRENZE = 100;
export const POOL_TIMEOUT_STANDARD_MS = 10_000;
export const POOL_TIMEOUT_OBERGRENZE_MS = 600_000;

/** Nur eine ganze Zahl von 1 bis `obergrenze`; alles andere (leer, 0, negativ, Text, Komma, zu groß) gibt den Standard. 0 hieße bei pg „unbegrenzt“. */
function zahl(wert: string | undefined, standard: number, obergrenze: number): number {
  const t = wert?.trim() ?? "";
  if (!/^[0-9]+$/.test(t)) return standard;
  const n = Number(t);
  return n >= 1 && n <= obergrenze ? n : standard;
}

export function poolOptionen(env: { DB_POOL_MAX?: string; DB_POOL_TIMEOUT_MS?: string }): { max: number; connectionTimeoutMillis: number } {
  return {
    max: zahl(env.DB_POOL_MAX, POOL_MAX_STANDARD, POOL_MAX_OBERGRENZE),
    connectionTimeoutMillis: zahl(env.DB_POOL_TIMEOUT_MS, POOL_TIMEOUT_STANDARD_MS, POOL_TIMEOUT_OBERGRENZE_MS),
  };
}
