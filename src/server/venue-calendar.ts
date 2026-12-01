import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { venueClosures, venueOpeningHours, venues } from "@/db/schema-finance";
import { audit } from "./audit";
import { DomainError } from "./teams";
import type { Tx } from "./tx";
import { hasVenueAccess, venueIdsOf } from "./venue-access-rules";
import { UUID, venueHasBookings } from "./venue-availability";

// Pflege des Hallen-Kalenders (Vertrag 011 AC-12): Öffnungszeiten und Sperrzeiten. Jede Funktion prüft den Zugang aus der Datenbank innerhalb derselben Transaktion;
// eine fremde und eine nicht vorhandene Halle geben dieselbe Meldung.

export type OpeningHours = { weekday: number; opensMin: number; closesMin: number };
export type Closure = { id: string; startsAt: Date; endsAt: Date };

export const KEIN_ZUGANG = "Für diese Halle hast du keinen Zugang.";
const MAX_SPERREN = 200;
const MAX_DAUER_MS = 366 * 86_400_000;

/** Sperrt die Hallenzeile (gleichzeitige Änderungen und spätere Buchungsprüfungen laufen nacheinander) und prüft dann den Zugang. */
async function eigeneHalle(tx: Tx, venueId: string, userId: string) {
  if (!UUID.test(venueId)) throw new DomainError(KEIN_ZUGANG);
  await tx.execute(sql`select 1 from venues where id = ${venueId} for no key update`);
  if (!(await hasVenueAccess(venueId, userId, tx))) throw new DomainError(KEIN_ZUGANG);
}

export function pruefeZeiten(zeiten: OpeningHours[]) {
  const tage = new Set<number>();
  for (const z of zeiten) {
    if (![z.weekday, z.opensMin, z.closesMin].every(Number.isInteger) || z.weekday < 1 || z.weekday > 7) throw new DomainError("Ungültige Öffnungszeiten.");
    if (tage.has(z.weekday)) throw new DomainError("Je Wochentag ist nur ein Zeitraum möglich.");
    if (z.opensMin < 0 || z.closesMin > 1440 || z.opensMin >= z.closesMin) throw new DomainError("Die Halle muss nach dem Öffnen schließen (spätestens um 24:00 Uhr).");
    tage.add(z.weekday);
  }
}

/** Ersetzt die Öffnungszeiten in der Transaktion des Aufrufers (prüft selbst): Hallen-Anfrage und Pflege nutzen dieselbe Stelle. */
export async function ersetzeOeffnungszeiten(tx: Tx, venueId: string, zeiten: OpeningHours[]): Promise<void> {
  pruefeZeiten(zeiten);
  await tx.delete(venueOpeningHours).where(eq(venueOpeningHours.venueId, venueId));
  if (zeiten.length) await tx.insert(venueOpeningHours).values(zeiten.map((z) => ({ venueId, weekday: z.weekday, opensMin: z.opensMin, closesMin: z.closesMin })));
}

/** Ersetzt alle Öffnungszeiten der Halle. Eine leere Liste heißt wieder "Zeiten auf Anfrage". */
export async function setOpeningHours(userId: string, venueId: string, zeiten: OpeningHours[]): Promise<void> {
  pruefeZeiten(zeiten);
  const neu = zeiten.map((z) => ({ weekday: z.weekday, opensMin: z.opensMin, closesMin: z.closesMin })).sort((a, b) => a.weekday - b.weekday);
  await db.transaction(async (tx) => {
    await eigeneHalle(tx, venueId, userId);
    const alt = await oeffnungszeiten(venueId, tx);
    await tx.delete(venueOpeningHours).where(eq(venueOpeningHours.venueId, venueId));
    if (neu.length) await tx.insert(venueOpeningHours).values(neu.map((z) => ({ venueId, ...z })));
    await audit(userId, "venue.calendar.hours", "venue", venueId, { before: { hours: alt }, after: { hours: neu } }, tx);
  });
}

export async function addClosure(userId: string, venueId: string, startsAt: Date, endsAt: Date, now = new Date()): Promise<string> {
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) throw new DomainError("Bitte gib Beginn und Ende an.");
  if (endsAt <= startsAt) throw new DomainError("Das Ende muss nach dem Beginn liegen.");
  if (endsAt <= now) throw new DomainError("Die Sperrzeit liegt in der Vergangenheit.");
  if (endsAt.getTime() - startsAt.getTime() > MAX_DAUER_MS) throw new DomainError("Eine Sperrzeit dauert höchstens ein Jahr.");
  return db.transaction(async (tx) => {
    await eigeneHalle(tx, venueId, userId);
    // AC-12: auf eine schon gebuchte oder angefragte Zeit gibt es keine Sperre (bereits vergangene Zeit zählt nicht)
    if (await venueHasBookings(venueId, startsAt > now ? startsAt : now, endsAt, tx)) throw new DomainError("In dieser Zeit gibt es schon eine Buchung oder Anfrage. Bitte klärt sie zuerst mit den Teams.");
    const offen = await tx.select({ id: venueClosures.id }).from(venueClosures).where(and(eq(venueClosures.venueId, venueId), gt(venueClosures.endsAt, now)));
    if (offen.length >= MAX_SPERREN) throw new DomainError("Es sind schon sehr viele Sperrzeiten eingetragen. Bitte entferne zuerst alte Einträge.");
    const [row] = await tx.insert(venueClosures).values({ venueId, startsAt, endsAt }).returning({ id: venueClosures.id });
    await audit(userId, "venue.calendar.closure.add", "venue", venueId, { after: { closureId: row.id, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() } }, tx);
    return row.id;
  });
}

/** Entfernt eine Sperrzeit der eigenen Halle; eine fremde oder schon entfernte ändert nichts. */
export async function removeClosure(userId: string, venueId: string, closureId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await eigeneHalle(tx, venueId, userId);
    if (!UUID.test(closureId)) return;
    const [alt] = await tx.delete(venueClosures).where(and(eq(venueClosures.id, closureId), eq(venueClosures.venueId, venueId))).returning();
    if (alt) await audit(userId, "venue.calendar.closure.remove", "venue", venueId, { before: { closureId, startsAt: alt.startsAt.toISOString(), endsAt: alt.endsAt.toISOString() } }, tx);
  });
}

const oeffnungszeiten = (venueId: string, exec: Pick<Tx, "select">): Promise<OpeningHours[]> =>
  exec
    .select({ weekday: venueOpeningHours.weekday, opensMin: venueOpeningHours.opensMin, closesMin: venueOpeningHours.closesMin })
    .from(venueOpeningHours)
    .where(eq(venueOpeningHours.venueId, venueId))
    .orderBy(asc(venueOpeningHours.weekday));

/** Für die Admin-Übersicht (nur lesend, ohne Personenbezug): je Halle die Zahl der Tage mit Öffnungszeiten; Hallen ohne Eintrag fehlen in der Karte (= Zeiten auf Anfrage). */
export async function hallenMitOeffnungszeiten(exec: Pick<Tx, "select"> = db): Promise<Map<string, number>> {
  const rows = await exec.select({ id: venueOpeningHours.venueId, tage: sql<number>`count(*)::int` }).from(venueOpeningHours).groupBy(venueOpeningHours.venueId);
  return new Map(rows.map((r) => [r.id, r.tage]));
}

/** Die eigenen Hallen mit Namen und der Angabe, ob Öffnungszeiten eingetragen sind (Hinweis "Zeiten auf Anfrage" auf der Hallenseite). */
export async function meineHallenKalender(userId: string): Promise<{ id: string; name: string; aufAnfrage: boolean }[]> {
  const ids = await venueIdsOf(userId);
  if (!ids.length) return [];
  const [hallen, mitZeiten] = await Promise.all([
    db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, ids)).orderBy(asc(venues.name), asc(venues.id)),
    db.selectDistinct({ id: venueOpeningHours.venueId }).from(venueOpeningHours).where(inArray(venueOpeningHours.venueId, ids)),
  ]);
  const hat = new Set(mitZeiten.map((r) => r.id));
  return hallen.map((h) => ({ ...h, aufAnfrage: !hat.has(h.id) }));
}

/** Kalender der eigenen Halle für die Hallenseite (laufende und künftige Sperrzeiten). */
export async function venueCalendar(userId: string, venueId: string, now = new Date()): Promise<{ hours: OpeningHours[]; closures: Closure[] }> {
  if (!UUID.test(venueId) || !(await hasVenueAccess(venueId, userId))) throw new DomainError(KEIN_ZUGANG);
  const [hours, closures] = await Promise.all([
    oeffnungszeiten(venueId, db),
    db
      .select({ id: venueClosures.id, startsAt: venueClosures.startsAt, endsAt: venueClosures.endsAt })
      .from(venueClosures)
      .where(and(eq(venueClosures.venueId, venueId), gt(venueClosures.endsAt, now)))
      .orderBy(asc(venueClosures.startsAt)),
  ]);
  return { hours, closures };
}
