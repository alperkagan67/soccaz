import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { venueClosures, venueOpeningHours, venues } from "@/db/schema-finance";
import { freeAt,freeSlots, type FreeSlot, type Occupancy, type SlotReason, type VenueState } from "@/lib/venue-slots";
import type { Tx } from "./tx";

// Verfügbarkeit der Hallen (Vertrag 011 AC-12). NUR LESEND, keine Server-Aktion, ohne Personendaten: nach außen gehen Halle, Stadt, Platzzahl und freie Zeiten.
// Belegung: Spiele mit gewählter Halle, offene bzw. schon bestätigte Hallenanfragen laufender Hallenwahlen, Turniere. Sperrzeiten gelten für die ganze Halle.
// Für Buchungen außerhalb von Soccaz gelten NUR eingetragene Sperrzeiten.

export type { FreeSlot, SlotReason } from "@/lib/venue-slots";
/** aufAnfrage: keine Öffnungszeiten eingetragen, dann gibt es KEINE wählbaren Zeiten (sichtbar eigene Auswahl "Zeiten auf Anfrage"). */
export type VenueAvailability = { venueId: string; name: string; city: string; courts: number; aufAnfrage: boolean; slots: FreeSlot[] };
export type AvailabilityQuery = { city?: string; venueIds?: string[]; from: Date; to: Date; durationMin: number; stepMin?: 30 | 60; courtsNeeded?: number; /** Eigene Buchung ausnehmen (z. B. das Spiel, dessen Termin gerade gewählt wird). */ ohne?: Ausnahme };

/** Ein Turnier spielt auf zwei Plätzen (Spielplan); eine Halle mit nur einem Platz ist dann ganz belegt. */
export const TURNIER_PLAETZE = 2;
export const MAX_TAGE = 31;
export const MAX_HALLEN = 50;

type Reader = Pick<Tx, "select" | "execute">;
type Halle = { id: string; name: string; city: string; courtCount: number | null };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idList = (ids: string[]) => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);

/** Eigene Buchung ausnehmen (sonst blockiert sich ein Turnier oder Spiel beim erneuten Prüfen selbst). */
export type Ausnahme = { turnierId?: string; spielId?: string };

async function belegungen(ids: string[], from: Date, to: Date, exec: Reader, ohne: Ausnahme = {}): Promise<(Occupancy & { venueId: string })[]> {
  const a = from.toISOString();
  const b = to.toISOString();
  const ohneSpiel = ohne.spielId ? sql`and m.id <> ${ohne.spielId}::uuid` : sql``;
  const ohneTurnier = ohne.turnierId ? sql`and t.id <> ${ohne.turnierId}::uuid` : sql``;
  const res = await exec.execute(sql`
    select m.venue_id as "venueId", m.starts_at as "startsAt", m.starts_at + make_interval(mins => m.duration_min) as "endsAt", 1 as courts
      from matches m
      where m.venue_id in (${idList(ids)}) and m.kind <> 'tournament' and m.status <> 'cancelled' ${ohneSpiel}
        and not exists (select 1 from match_hall_requests d where d.match_id = m.id and d.venue_id = m.venue_id and d.status = 'declined')
        and m.starts_at < ${b}::timestamptz and m.starts_at + make_interval(mins => m.duration_min) > ${a}::timestamptz
    union all
    select r.venue_id, m.starts_at, m.starts_at + make_interval(mins => m.duration_min), 1
      from match_hall_requests r join matches m on m.id = r.match_id
      where r.venue_id in (${idList(ids)}) and m.venue_id is null and m.status = 'lobby' and m.veto_status in ('halls', 'running') ${ohneSpiel}
        and (r.status = 'confirmed' or (r.status = 'pending' and (m.veto_turn_deadline is null or m.veto_turn_deadline >= transaction_timestamp())))
        and m.starts_at < ${b}::timestamptz and m.starts_at + make_interval(mins => m.duration_min) > ${a}::timestamptz
    union all
    select x.venue_id, x.s, x.e, ${TURNIER_PLAETZE}
      from (
        -- ohne Uhrzeit: der ganze Berliner Tag; ohne Dauer: bis Tagesende
        select t.venue_id,
          coalesce(t.starts_at, t.starts_on::timestamp at time zone 'Europe/Berlin') as s,
          case when t.starts_at is not null and t.duration_min is not null then t.starts_at + make_interval(mins => t.duration_min)
               else (coalesce((t.starts_at at time zone 'Europe/Berlin')::date, t.starts_on) + 1)::timestamp at time zone 'Europe/Berlin' end as e
        from tournaments t
        where t.venue_id in (${idList(ids)}) and t.status <> 'cancelled' and t.venue_declined_at is null ${ohneTurnier}
      ) x
      where x.s < ${b}::timestamptz and x.e > ${a}::timestamptz
  `);
  const rows = (res as unknown as { rows?: unknown[] }).rows ?? (res as unknown as unknown[]);
  return (rows as { venueId: string; startsAt: string | Date; endsAt: string | Date; courts: number }[]).map((r) => ({
    venueId: r.venueId,
    startsAt: new Date(r.startsAt),
    endsAt: new Date(r.endsAt),
    courts: Number(r.courts),
  }));
}

/** Gibt es in diesem Zeitraum schon eine Buchung oder offene Anfrage in der Halle? (Sperren darauf werden abgelehnt.) */
export async function venueHasBookings(venueId: string, from: Date, to: Date, exec: Reader = db): Promise<boolean> {
  return (await belegungen([venueId], from, to, exec)).length > 0;
}

/** Nur freigeschaltete, aktive Hallen. */
async function hallen(filter: { city?: string; venueIds?: string[] }, exec: Reader): Promise<Halle[]> {
  const ids = filter.venueIds?.filter((id) => typeof id === "string" && UUID.test(id)).slice(0, MAX_HALLEN);
  if (ids && !ids.length) return [];
  return exec
    .select({ id: venues.id, name: venues.name, city: venues.city, courtCount: venues.courtCount })
    .from(venues)
    .where(
      and(
        eq(venues.active, true),
        eq(venues.approvalStatus, "approved"),
        ids ? inArray(venues.id, ids) : undefined,
        filter.city ? sql`lower(${venues.city}) = lower(${filter.city.trim()})` : undefined,
      ),
    )
    .orderBy(venues.name, venues.id)
    .limit(MAX_HALLEN);
}

async function zustaende(liste: Halle[], from: Date, to: Date, exec: Reader, ohne: Ausnahme = {}): Promise<Map<string, VenueState>> {
  const out = new Map<string, VenueState>(liste.map((h) => [h.id, { courts: h.courtCount ?? 1, hours: [], closures: [], bookings: [] }]));
  if (!liste.length) return out;
  const ids = liste.map((h) => h.id);
  for (const h of await exec.select().from(venueOpeningHours).where(inArray(venueOpeningHours.venueId, ids))) out.get(h.venueId)!.hours.push(h);
  for (const c of await exec
    .select()
    .from(venueClosures)
    .where(and(inArray(venueClosures.venueId, ids), lt(venueClosures.startsAt, to), gt(venueClosures.endsAt, from)))) out.get(c.venueId)!.closures.push(c);
  for (const b of await belegungen(ids, from, to, exec, ohne)) out.get(b.venueId)!.bookings.push(b);
  return out;
}

const gueltigePlaetze = (n: number | undefined) => (Number.isInteger(n) && n! >= 1 && n! <= 10 ? n! : 1);

export async function venueAvailability(q: AvailabilityQuery, exec: Reader = db): Promise<VenueAvailability[]> {
  const span = q.to.getTime() - q.from.getTime();
  if (!(span > 0) || span > MAX_TAGE * 86_400_000) throw new RangeError(`Zeitraum: höchstens ${MAX_TAGE} Tage`);
  if (!Number.isInteger(q.durationMin) || q.durationMin < 15 || q.durationMin > 1440) throw new RangeError("Dauer: 15 bis 1440 Minuten");
  const q2 = { ...q, stepMin: q.stepMin === 30 ? 30 : 60, courtsNeeded: gueltigePlaetze(q.courtsNeeded) }; // Laufzeitwerte: nur 30 oder 60
  const liste = await hallen(q, exec);
  const staende = await zustaende(liste, q.from, new Date(q.to.getTime() + q.durationMin * 60_000), exec, q.ohne); // der letzte Beginn reicht über `to` hinaus
  return liste.map((h) => {
    const s = staende.get(h.id)!;
    return { venueId: h.id, name: h.name, city: h.city, courts: s.courts, aufAnfrage: !s.hours.length, slots: freeSlots(s, q2) };
  });
}

export type FreeAt = { free: true } | { free: false; reason: SlotReason };

/** Mehrere Hallen in einer Abfrage prüfen (Hallenwahl). Eine nicht freigeschaltete oder unbekannte Halle gilt als geschlossen. */
export async function venuesFreeAt(venueIds: string[], startsAt: Date, durationMin: number, courtsNeeded = 1, exec: Reader = db, ohne: Ausnahme = {}): Promise<Map<string, FreeAt>> {
  const out = new Map<string, FreeAt>(venueIds.map((id) => [id, { free: false, reason: "geschlossen" }]));
  // ungueltige Angaben sind nie frei (kein Wurf, keine Abfrage)
  if (!(startsAt instanceof Date) || Number.isNaN(startsAt.getTime()) || !Number.isInteger(durationMin) || durationMin < 15 || durationMin > 1440 || !Number.isInteger(courtsNeeded) || courtsNeeded < 1 || courtsNeeded > 10) return out;
  const span = { startsAt, endsAt: new Date(startsAt.getTime() + durationMin * 60_000) };
  for (let i = 0; i < venueIds.length; i += MAX_HALLEN) { // in Gruppen: jede Abfrage ist auf MAX_HALLEN Hallen begrenzt, die Hallenwahl prüft trotzdem alle
    const liste = await hallen({ venueIds: venueIds.slice(i, i + MAX_HALLEN) }, exec);
    const staende = await zustaende(liste, span.startsAt, span.endsAt, exec, ohne);
    for (const h of liste) {
      const r = freeAt(staende.get(h.id)!, span, courtsNeeded);
      out.set(h.id, r.free ? { free: true } : r);
    }
  }
  return out;
}

/** art: "frei" (mindestens eine Halle der Stadt ist frei), "auf-anfrage" (keine frei, aber Hallen ohne Öffnungszeiten: wählbar, nicht zugesichert), "keine-halle-frei" (alle Hallen der Stadt haben Zeiten und keine ist frei: NICHT wählbar), "keine-hallen" (nichts bekannt: wie bisher). */
export type ZeitInStadt = { art: "frei" | "auf-anfrage" | "keine-halle-frei" | "keine-hallen"; naechste: Date | null };
export const NAECHSTE_TAGE = 14;

/**
 * Zeitwahl der Spieler (Vertrag 011 AC-12, Option A): Ist die Zeit in dieser STADT wählbar? Es zählen nur freigeschaltete, aktive Hallen mit genau diesem Stadtnamen (nicht die nahen Hallen anderer Städte aus dem Veto-Pool).
 * Bei "keine-halle-frei" steht die nächste freie Zeit der folgenden 14 Tage dabei (frühestens `ab`), sonst null. Nur lesend, ohne Personendaten.
 */
export const MAX_KANDIDATEN = 200;

export async function zeitInStadt(city: string, startsAt: Date, durationMin: number, opts: { ab?: Date; exec?: Reader; ohne?: Ausnahme; kandidaten?: Date[] } = {}): Promise<ZeitInStadt> {
  const exec = opts.exec ?? db;
  if (typeof city !== "string" || !city.trim() || !(startsAt instanceof Date) || Number.isNaN(startsAt.getTime()) || !Number.isInteger(durationMin) || durationMin < 15 || durationMin > 1440) return { art: "keine-hallen", naechste: null }; // ungültige Eingaben fängt der Aufrufer ab
  const liste = await hallen({ city }, exec);
  if (!liste.length) return { art: "keine-hallen", naechste: null };
  const ids = liste.map((h) => h.id);
  const erg = [...(await venuesFreeAt(ids, startsAt, durationMin, 1, exec, opts.ohne)).values()];
  if (erg.some((r) => r.free)) return { art: "frei", naechste: null };
  if (erg.some((r) => !r.free && r.reason === "auf-anfrage")) return { art: "auf-anfrage", naechste: null };
  const von = opts.ab && opts.ab > startsAt ? opts.ab : startsAt;
  if (opts.kandidaten) {
    // Nur diese Zeiten sind überhaupt wählbar (z. B. die Uhrzeiten im vereinbarten Zeitfenster der Lobby): die nächste freie davon, sonst keine
    const kand = opts.kandidaten.filter((k) => k instanceof Date && !Number.isNaN(k.getTime()) && k.getTime() > startsAt.getTime() && k >= von).sort((a, b) => a.getTime() - b.getTime()).slice(0, MAX_KANDIDATEN);
    if (!kand.length) return { art: "keine-halle-frei", naechste: null };
    const staende = await zustaende(liste, kand[0], new Date(kand[kand.length - 1].getTime() + durationMin * 60_000), exec, opts.ohne);
    for (const k of kand) {
      const span = { startsAt: k, endsAt: new Date(k.getTime() + durationMin * 60_000) };
      if ([...staende.values()].some((s) => freeAt(s, span, 1).free)) return { art: "keine-halle-frei", naechste: k };
    }
    return { art: "keine-halle-frei", naechste: null };
  }
  const hallenSlots = await venueAvailability({ venueIds: ids, from: von, to: new Date(von.getTime() + NAECHSTE_TAGE * 86_400_000), durationMin, stepMin: 30, ohne: opts.ohne }, exec);
  const zeiten = hallenSlots.flatMap((h) => h.slots.map((s) => s.startsAt.getTime())).filter((t) => t > startsAt.getTime());
  return { art: "keine-halle-frei", naechste: zeiten.length ? new Date(Math.min(...zeiten)) : null };
}

export async function venueFreeAt(venueId: string, startsAt: Date, durationMin: number, courtsNeeded = 1, exec: Reader = db, ohne: Ausnahme = {}): Promise<FreeAt> {
  return (await venuesFreeAt([venueId], startsAt, durationMin, courtsNeeded, exec, ohne)).get(venueId)!;
}
