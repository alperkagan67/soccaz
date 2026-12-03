// Einstieg „Spiel suchen“ (Backlog 422, Schritt 1, docs/ux/umbau-suche-zusammenfuehrung.md): EINE Stelle für Text und Ziel aller Einstiege ins Teamspiel-Suchen.
// Schalter AUS (Standard): wie bisher „Spiel anbieten“ auf /matchmaking. Schalter AN (`suche_assistent_enabled`): „Spiel suchen“ führt in den Assistenten /app/suche/neu;
// Gäste gehen über die Anmeldung und kommen dorthin zurück. Reine Funktion, ohne Datenbank; der Schalter wird vom Aufrufer gelesen (src/server/suche-assistent.ts).
export type SucheEinstieg = { href: string; label: string };

export const EINSTIEG_ALT: SucheEinstieg = { href: "/matchmaking", label: "Spiel anbieten" };
export const SUCHE_ASSISTENT_PFAD = "/app/suche/neu";

export function sucheEinstieg(assistentAn: boolean, angemeldet: boolean = true): SucheEinstieg {
  if (!assistentAn) return EINSTIEG_ALT;
  return { href: angemeldet ? SUCHE_ASSISTENT_PFAD : `/anmelden?next=${encodeURIComponent(SUCHE_ASSISTENT_PFAD)}`, label: "Spiel suchen" };
}

/** Pfad ohne Abfrage, für die Bereichssperre (TURNIER_ONLY prüft den Pfad, nicht den Anmeldeumweg). */
export const einstiegPfad = (e: SucheEinstieg): string => (e.href.startsWith("/anmelden") ? SUCHE_ASSISTENT_PFAD : e.href);
