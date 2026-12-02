import { parseBerlinLocal } from "./time";

// Reine Rechnung des Hallen-Kalenders (Vertrag 011 AC-12): aus Öffnungszeiten, Sperrzeiten und Belegungen die freien Zeiten. Ohne Datenbank, ohne Uhr.
// Öffnungszeiten sind Berliner Ortszeit. Ein Zeitraum muss ganz innerhalb der Öffnung EINES Tages liegen (nie über Mitternacht).

export type OpeningHoursLike = { weekday: number; opensMin: number; closesMin: number };
export type Span = { startsAt: Date; endsAt: Date };
export type Occupancy = Span & { courts: number };
export type FreeSlot = Span & { freeCourts: number };
export type SlotReason = "auf-anfrage" | "geschlossen" | "gesperrt" | "belegt";
export type VenueState = { courts: number; hours: OpeningHoursLike[]; closures: Span[]; bookings: Occupancy[] };

const MIN = 60_000;
const overlaps = (a: Span, b: Span) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;
const berlinDay = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(d); // "2027-03-15"
const addDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7; // 1 = Montag, 7 = Sonntag

/** Berliner Ortszeit "Tag + Minuten ab Mitternacht" als Zeitpunkt; 1440 ist Mitternacht am Folgetag. */
export function berlinAt(day: string, minutes: number): Date {
  const d = minutes >= 1440 ? addDay(day) : day;
  const m = minutes % 1440;
  return parseBerlinLocal(`${d}T${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`)!;
}

/** Höchste gleichzeitige Belegung innerhalb des Zeitraums (nicht die Summe: zwei Spiele nacheinander brauchen nur einen Platz). */
export function peakOccupancy(span: Span, bookings: Occupancy[]): number {
  const inside = bookings.filter((b) => overlaps(span, b));
  const points = [span.startsAt, ...inside.map((b) => b.startsAt).filter((s) => s > span.startsAt)];
  return Math.max(0, ...points.map((p) => inside.reduce((n, b) => (b.startsAt <= p && p < b.endsAt ? n + b.courts : n), 0)));
}

/** Eine Halle mit weniger Plätzen als gewünscht (z. B. ein Turnier in einer Ein-Platz-Halle) braucht alle ihre Plätze. */
export const courtsRequired = (wanted: number, courts: number) => Math.min(Math.max(1, wanted), courts);

export function freeAt(state: VenueState, span: Span, courtsNeeded = 1): { free: true; freeCourts: number } | { free: false; reason: SlotReason } {
  if (!state.hours.length) return { free: false, reason: "auf-anfrage" };
  const day = berlinDay(span.startsAt);
  const open = state.hours.find((h) => h.weekday === weekdayOf(day));
  if (!open || span.startsAt < berlinAt(day, open.opensMin) || span.endsAt > berlinAt(day, open.closesMin)) return { free: false, reason: "geschlossen" };
  if (state.closures.some((c) => overlaps(span, c))) return { free: false, reason: "gesperrt" };
  const freeCourts = state.courts - peakOccupancy(span, state.bookings);
  return freeCourts >= courtsRequired(courtsNeeded, state.courts) ? { free: true, freeCourts } : { free: false, reason: "belegt" };
}

/** Freie Zeiten mit Beginn in [from, to), im Raster stepMin ab Öffnung. Ohne eingetragene Öffnungszeiten: keine (Zeiten auf Anfrage). */
export function freeSlots(state: VenueState, q: { from: Date; to: Date; durationMin: number; stepMin?: number; courtsNeeded?: number }): FreeSlot[] {
  const out: FreeSlot[] = [];
  const step = q.stepMin ?? 60;
  if (!state.hours.length || !(q.durationMin > 0) || !(step > 0) || !(q.to > q.from)) return out;
  const last = berlinDay(q.to);
  for (let day = berlinDay(q.from); day <= last; day = addDay(day)) {
    const open = state.hours.find((h) => h.weekday === weekdayOf(day));
    if (!open) continue;
    for (let m = open.opensMin; m + q.durationMin <= open.closesMin; m += step) {
      const startsAt = berlinAt(day, m);
      if (startsAt < q.from || startsAt >= q.to) continue;
      if (out.length && out[out.length - 1].startsAt.getTime() >= startsAt.getTime()) continue; // Zeitumstellung: dieselbe Uhrzeit nur einmal
      const span = { startsAt, endsAt: new Date(startsAt.getTime() + q.durationMin * MIN) };
      const r = freeAt(state, span, q.courtsNeeded);
      if (r.free) out.push({ ...span, freeCourts: r.freeCourts });
    }
  }
  return out;
}
