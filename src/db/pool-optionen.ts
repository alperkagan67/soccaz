// Grenzen des Haupt-Pools (Backlog 35). Rein: die Umgebung kommt von außen.
// Ohne Zeitlimit wartet eine Anfrage unbegrenzt auf eine Verbindung; `max` bleibt beim bisherigen Standard von pg.
export const POOL_MAX_STANDARD = 10;
export const POOL_MAX_OBERGRENZE = 100;
export const POOL_TIMEOUT_STANDARD_MS = 10_000;
/** Kürzer kommt keine Verbindung zustande: ein Tippfehler wie 1 würde die App lahmlegen. */
export const POOL_TIMEOUT_UNTERGRENZE_MS = 100;
export const POOL_TIMEOUT_OBERGRENZE_MS = 600_000;

/** Nur eine ganze Zahl von `untergrenze` (mindestens 1) bis `obergrenze`; alles andere (leer, 0, negativ, Text, Komma, außerhalb) gibt den Standard. 0 hieße bei pg „unbegrenzt“. */
function zahl(wert: string | undefined, standard: number, untergrenze: number, obergrenze: number): number {
  const t = wert?.trim() ?? "";
  if (!/^[0-9]+$/.test(t)) return standard;
  const n = Number(t);
  return n >= untergrenze && n <= obergrenze ? n : standard;
}

export function poolOptionen(env: { DB_POOL_MAX?: string; DB_POOL_TIMEOUT_MS?: string }): { max: number; connectionTimeoutMillis: number } {
  return {
    max: zahl(env.DB_POOL_MAX, POOL_MAX_STANDARD, 1, POOL_MAX_OBERGRENZE),
    connectionTimeoutMillis: zahl(env.DB_POOL_TIMEOUT_MS, POOL_TIMEOUT_STANDARD_MS, POOL_TIMEOUT_UNTERGRENZE_MS, POOL_TIMEOUT_OBERGRENZE_MS),
  };
}
