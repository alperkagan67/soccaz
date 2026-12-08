// Einstieg „Spiel suchen“ (Backlog 422, Schritt 1, docs/ux/umbau-suche-zusammenfuehrung.md): EINE Stelle für Text und Ziel aller Einstiege ins Teamspiel-Suchen.
// Schalter AUS (Standard): wie bisher „Spiel anbieten“ auf /matchmaking. Schalter AN (`suche_assistent_enabled`): „Spiel suchen“ führt in den Assistenten /app/suche/neu;
// Gäste gehen über die Anmeldung und kommen dorthin zurück. Reine Funktion, ohne Datenbank; der Schalter wird vom Aufrufer gelesen (src/server/suche-assistent.ts).
import type { Translator } from "./i18n";

export type SucheEinstieg = { href: string; label: string };

export const EINSTIEG_ALT: SucheEinstieg = { href: "/matchmaking", label: "Spiel anbieten" };
export const SUCHE_ASSISTENT_PFAD = "/app/suche/neu";

/** Text des Einstiegs in der Sprache des Betrachters: „Spiel anbieten“ (Schalter AUS) bzw. „Spiel suchen“ (Schalter AN). Eine Stelle, damit Seiten das Wort nicht selbst wählen. */
export const einstiegText = (e: SucheEinstieg, t: Translator): string => (e.label === EINSTIEG_ALT.label ? t("footer.matchmaking") : t("nav.findGame"));

export function sucheEinstieg(assistentAn: boolean, angemeldet: boolean = true): SucheEinstieg {
  if (!assistentAn) return EINSTIEG_ALT;
  return { href: angemeldet ? SUCHE_ASSISTENT_PFAD : `/anmelden?next=${encodeURIComponent(SUCHE_ASSISTENT_PFAD)}`, label: "Spiel suchen" };
}

/**
 * Ziel des Mittelknopfs „Spiel suchen“ der unteren Leiste (Erstnutzer B4, Entscheid Task Manager): Schalter AUS wie bisher die Liste `/suche`; AN der Assistent (Gäste über die Anmeldung).
 * Die Liste bleibt als „Offene Spiele“ erreichbar (Kopfleiste, Seite `/suche`).
 */
export const findGameHref = (assistentAn: boolean, angemeldet: boolean): string => (assistentAn ? sucheEinstieg(true, angemeldet).href : "/suche");

/** Pfad ohne Abfrage, für die Bereichssperre (TURNIER_ONLY prüft den Pfad, nicht den Anmeldeumweg). */
export const einstiegPfad = (e: SucheEinstieg): string => (e.href.startsWith("/anmelden") ? SUCHE_ASSISTENT_PFAD : e.href);

/**
 * Backlog 422 Schritt 2: wohin `/matchmaking` führt, solange der Assistent AN ist. Ohne Filter in den Assistenten; mit Filter (`city`, `dauer`) auf die Liste „Offene Spiele“
 * (`/suche`, nur Gegnersuchen), Parameter übersetzt (`dauer` heißt dort `durationMin`). Nur bekannte Werte kommen mit (Stadt aus der Liste, Dauer 60 oder 90); nie ein frei gewähltes Ziel.
 * Der Anker `#offen` ist im Server nicht zu sehen; die Links im Produkt zeigen darum schon selbst auf `/suche#offen`.
 */
export function matchmakingZiel(sp: Record<string, string | string[] | undefined>, staedte: readonly string[]): string {
  const eins = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const city = eins(sp.city);
  const dauer = eins(sp.dauer);
  const q = new URLSearchParams();
  if (city && staedte.includes(city)) q.set("city", city);
  if (dauer === "60" || dauer === "90") q.set("durationMin", dauer);
  if (q.size === 0) return SUCHE_ASSISTENT_PFAD;
  q.set("art", "suche");
  return `/suche?${q.toString()}`;
}

/** Hauptlink der Seite „Spiel nicht gefunden“ (Backlog 529): wie die untere Leiste. Turnier-Menü: kein „Spiel suchen“, sondern die Turniere. */
export const nichtGefundenZiel = (nurTurnier: boolean, assistentAn: boolean, angemeldet: boolean): SucheEinstieg =>
  nurTurnier ? { href: "/turniere", label: "Zu den Turnieren" } : { href: findGameHref(assistentAn, angemeldet), label: "Spiel suchen" };
