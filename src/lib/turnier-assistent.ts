// Reine Logik der Seite „Turnier anlegen“ als Assistent (docs/design/richtung-entwurf.md): jede Antwort grenzt die nächste ein.
// Keine Datenbank, kein React: Oberfläche, Server-Aktion und Tests rechnen mit denselben Funktionen.
import { anmeldeschlussVorschlag } from "@/lib/anmeldeschluss";
import { fixDeadline, FIX_DEADLINE_HOURS, hasLongLead } from "@/lib/deadlines";
import { parseBerlinLocal } from "@/lib/time";
import { planMinutesForTeams, tournamentTotalCents } from "@/lib/tournament";
import { GAP_MAX_MINUTEN, GAP_MIN_MINUTEN, GAP_STANDARD_MINUTEN } from "@/lib/turnier-grenzen";

export const TEAMS_MIN = 4;
export const TEAMS_MAX = 16;
/** Teamzahlen, die der Assistent als Karten anbietet (der Server nimmt weiterhin 4 bis 16 an). */
export const TEAMS_WAHL = [4, 6, 8, 12, 16] as const;
export const SPIELZEIT_STANDARD = 15;
export const HALLENZEIT_MIN = 30;
export const HALLENZEIT_MAX = 720;
export const HALLENZEIT_SCHRITT = 15;
/** Der Spielplan rechnet mit zwei Plätzen (src/lib/tournament.ts, COURTS): eine Halle mit weniger kann ihn nicht ausrichten. */
export const PLAETZE_NOETIG = 2;
/** Wert der Hallenauswahl für „Meine Halle ist nicht dabei“. */
export const EIGENE_HALLE = "eigen";

export type HalleKarte = { id: string; name: string; city: string; address: string | null; courts: number; price60Cents: number; price90Cents: number | null };
export type Ausgeblendet = { name: string; city: string; grund: string };
export type HallenZeile = { id: string; name: string; city: string; address: string | null; courts: number | null; price60Cents: number | null; price90Cents: number | null };

/** Welche Partnerhallen kann der Assistent anbieten? Ohne eigenen 60-Minuten-Preis oder ohne genügend bekannte Plätze erscheint eine Halle nicht; der Grund geht nur an Plattform-Admins. */
export function ordneHallen(zeilen: readonly HallenZeile[]): { hallen: HalleKarte[]; ausgeblendet: Ausgeblendet[] } {
  const hallen: HalleKarte[] = [];
  const ausgeblendet: Ausgeblendet[] = [];
  for (const z of zeilen) {
    const gruende: string[] = [];
    if (z.price60Cents === null) gruende.push("kein eigener Preis für 60 Minuten");
    if (z.courts === null) gruende.push("Platzzahl fehlt");
    else if (z.courts < PLAETZE_NOETIG) gruende.push(`nur ${z.courts} Platz, der Spielplan braucht ${PLAETZE_NOETIG}`);
    if (gruende.length > 0) ausgeblendet.push({ name: z.name, city: z.city, grund: gruende.join("; ") });
    else hallen.push({ id: z.id, name: z.name, city: z.city, address: z.address, courts: z.courts!, price60Cents: z.price60Cents!, price90Cents: z.price90Cents });
  }
  return { hallen, ausgeblendet };
}

const ganz = (text: string | undefined, ersatz: number, min: number, max: number): number => {
  const n = Number(text);
  return text !== undefined && text !== "" && Number.isInteger(n) && n >= min && n <= max ? n : ersatz;
};

/** Plandauer in Minuten aus den Werten des ersten Schritts; ungültige oder leere Angaben zählen als Vorgabe. */
export function planDauer(werte: Readonly<Record<string, string>>): number {
  const teams = ganz(werte.maxTeams, 8, TEAMS_MIN, TEAMS_MAX);
  return planMinutesForTeams(teams, ganz(werte.matchMinutes, SPIELZEIT_STANDARD, 5, 90), ganz(werte.gapMinutes, GAP_STANDARD_MINUTEN, GAP_MIN_MINUTEN, GAP_MAX_MINUTEN)) ?? HALLENZEIT_MIN;
}

/** Vorschlag für die Hallenzeit: Plandauer auf 15 Minuten aufgerundet, mindestens 30, höchstens 720. */
export const hallenzeitVorschlag = (planMin: number): number => Math.min(HALLENZEIT_MAX, Math.max(HALLENZEIT_MIN, Math.ceil(planMin / HALLENZEIT_SCHRITT) * HALLENZEIT_SCHRITT));

export const hallenzeit = (werte: Readonly<Record<string, string>>): number => ganz(werte.dauer, hallenzeitVorschlag(planDauer(werte)), HALLENZEIT_MIN, HALLENZEIT_MAX);

export const HALLENZEITEN: readonly number[] = Array.from({ length: (HALLENZEIT_MAX - HALLENZEIT_MIN) / HALLENZEIT_SCHRITT + 1 }, (_, i) => HALLENZEIT_MIN + i * HALLENZEIT_SCHRITT);

export function dauerText(minuten: number): string {
  const h = Math.floor(minuten / 60);
  const m = minuten % 60;
  return [h > 0 ? `${h} Std.` : "", m > 0 ? `${m} Min.` : ""].filter(Boolean).join(" ");
}

/** Hallenmiete laut 60-Minuten-Preis mal Hallenzeit: dieselbe Rechnung wie der Server (tournamentTotalCents). Nur Anzeige. */
export const hallenKostenCents = (price60Cents: number, minuten: number): number => tournamentTotalCents(price60Cents, minuten);

/**
 * Eigene Halle (Freitext): Mit Kartenzahlung verlangt der Server für Hallenkosten eine Partnerhalle, ohne Standardpreis gibt es keinen Betrag. Dann geht mit eigener Halle nur ein Turnier ohne Hallenkosten;
 * das steht bei der Option, BEVOR jemand abschickt (keine Sackgasse am Ende).
 */
export const eigeneHalleOhneKosten = (kartenzahlung: boolean, standardCents: number | null): boolean => kartenzahlung || standardCents === null;

export const beginn = (werte: Readonly<Record<string, string>>): string => (werte.datum && werte.uhrzeit ? `${werte.datum}T${werte.uhrzeit}` : "");

/** Anmeldeschluss: Angabe des Veranstalters, sonst Vorschlag 4 Tage vor Beginn; leer, wenn der Beginn dafür zu nah ist. */
export const anmeldeschluss = (werte: Readonly<Record<string, string>>, min: string): string => werte.registrationDeadline || anmeldeschlussVorschlag(beginn(werte), min) || "";

/** Ein gewählter Zeitpunkt „JJJJ-MM-TTTHH:MM“ nie vor `min` (der nächsten Viertelstunde): was davor liegt, wird auf `min` gehoben. Keine Regel, nur die Bedienung; geprüft wird weiter in `pruefeZeit`. */
export const nichtVorMin = (zeitpunkt: string, min: string): string => (zeitpunkt < min ? min : zeitpunkt);

// Prüfungen je Schritt: Fehlertext je Feldname. Der Server prüft beim Anlegen alles erneut.
export function pruefeTeams(werte: Readonly<Record<string, string>>): Record<string, string> {
  const f: Record<string, string> = {};
  const teams = Number(werte.maxTeams);
  const spiel = Number(werte.matchMinutes);
  const puffer = Number(werte.gapMinutes);
  if (!(TEAMS_WAHL as readonly number[]).includes(teams)) f.maxTeams = "Bitte tippe eine Karte an: wie viele Teams?";
  if (!Number.isInteger(spiel) || spiel < 5 || spiel > 90) f.matchMinutes = "Ein Spiel dauert 5 bis 90 Minuten.";
  if (werte.gapMinutes === "" || !Number.isInteger(puffer) || puffer < GAP_MIN_MINUTEN || puffer > GAP_MAX_MINUTEN) f.gapMinutes = `${GAP_MIN_MINUTEN} bis ${GAP_MAX_MINUTEN} Minuten.`;
  if (Object.keys(f).length === 0 && planDauer(werte) > HALLENZEIT_MAX) f.maxTeams = "Der Spielplan dauert länger als 12 Stunden: weniger Teams oder kürzere Spiele.";
  return f;
}

export function pruefeHalle(werte: Readonly<Record<string, string>>, hallen: readonly HalleKarte[]): Record<string, string> {
  if (werte.venueId === EIGENE_HALLE) return werte.venueText?.trim() ? {} : { venueText: "Bitte gib Name und Adresse deiner Halle an." };
  return hallen.some((h) => h.id === werte.venueId && h.city === werte.city) ? {} : { venueId: "Bitte wähle eine Halle." };
}

export function pruefeZeit(werte: Readonly<Record<string, string>>, min: string): Record<string, string> {
  const f: Record<string, string> = {};
  if (!werte.datum) f.datum = "Bitte wähle den Tag.";
  if (!werte.uhrzeit) f.uhrzeit = "Bitte wähle die Startzeit.";
  const start = beginn(werte);
  if (start && start < min) f.datum = "Der Beginn muss in der Zukunft liegen.";
  if (start && !f.datum && !parseBerlinLocal(start)) f.datum = "Dieses Datum gibt es nicht.";
  return f;
}

export function pruefeAbschluss(werte: Readonly<Record<string, string>>, min: string, jetzt: Date = new Date()): Record<string, string> {
  const f: Record<string, string> = {};
  const name = (werte.name ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 80) f.name = "Der Name braucht 3 bis 80 Zeichen.";
  const schluss = parseBerlinLocal(anmeldeschluss(werte, min));
  const start = parseBerlinLocal(beginn(werte));
  if (!schluss) f.registrationDeadline = "Bitte gib den Anmeldeschluss an.";
  else if (schluss.getTime() <= jetzt.getTime()) f.registrationDeadline = "Der Anmeldeschluss muss in der Zukunft liegen.";
  else if (start && schluss.getTime() >= start.getTime()) f.registrationDeadline = "Der Anmeldeschluss muss vor dem Beginn liegen.";
  else if (start && hasLongLead(start, jetzt) && schluss.getTime() > fixDeadline(start).getTime()) f.registrationDeadline = `Der Anmeldeschluss muss mindestens ${FIX_DEADLINE_HOURS} Stunden vor dem Beginn liegen.`;
  return f;
}
