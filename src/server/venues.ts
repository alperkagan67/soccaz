import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { matches, teams, users } from "@/db/schema";
import { priceRules, venues } from "@/db/schema-finance";
import { DEFAULT_LOCALE, translate, type Locale } from "@/lib/i18n";
import { hatBuchbareHalle } from "@/lib/spielort";
import { audit } from "./audit";
import { defaultCommissionPercent } from "./commission";
import { DomainError } from "./teams";
import { inviteVenueManager, revokeVenueAccess } from "./venue-access";
import { isVenueManager as hasAnyVenueAccess } from "./venue-access-rules";

export type VenueInput = {
  name: string;
  city: string;
  address?: string | null;
  contact?: string | null;
  surface?: string | null;
  hasShowers?: boolean;
  hasParking?: boolean;
  isPartner?: boolean;
};

export function cleanVenueInput(input: VenueInput): VenueInput {
  const name = input.name.trim();
  const city = input.city.trim();
  if (name.length < 2 || name.length > 80) throw new DomainError("Der Name braucht 2 bis 80 Zeichen.");
  if (city.length < 2 || city.length > 60) throw new DomainError("Bitte eine Stadt angeben.");
  return { ...input, name, city, address: input.address?.trim() || null, contact: input.contact?.trim() || null, surface: input.surface?.trim() || null };
}

export async function listVenues(includeInactive = true) {
  await connection();
  return db.select().from(venues).where(includeInactive ? undefined : and(eq(venues.active, true), eq(venues.approvalStatus, "approved"))).orderBy(asc(venues.city), asc(venues.name));
}

/**
 * Ordnet einer Halle einen Betreiber-Zugang zu (E-Mail) oder entzieht ihn (leer). Vertrag 011 M1: Die Adresse wird nur freigegeben (keine Mail-Zustellung); der Zugang wird beim ersten
 * verifizierten Google-Login aktiv (Einlösepfad für alle). Entzug und neue Einladung wirken sofort und sind protokolliert (nur IDs und Grund). Nur Admin 1 (der Aufrufer prüft `owner`).
 */
export async function setVenueManager(actorId: string, venueId: string, email: string, reason: string) {
  if (!email.trim()) {
    await revokeVenueAccess(actorId, venueId, reason);
    return;
  }
  await inviteVenueManager(actorId, venueId, email, reason);
}

export async function createVenue(actorId: string, input: VenueInput) {
  const v = cleanVenueInput(input);
  const [row] = await db
    .insert(venues)
    .values({ commissionPercent: (await defaultCommissionPercent()).toFixed(2), name: v.name, city: v.city, address: v.address, contact: v.contact, surface: v.surface, hasShowers: v.hasShowers ?? false, hasParking: v.hasParking ?? false, isPartner: v.isPartner ?? false })
    .returning();
  await audit(actorId, "venue.create", "venue", row.id, { after: row });
  return row;
}

export async function updateVenue(actorId: string, id: string, input: VenueInput & { active?: boolean }) {
  const v = cleanVenueInput(input);
  // In einer Transaktion mit Zeilensperre (wie die Freischaltung): sonst koennte eine Freischaltung dazwischen ein veraltetes active = false zurueckschreiben (approved, aber unsichtbar)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(venues).where(eq(venues.id, id)).for("update");
    if (!before) throw new DomainError("Halle nicht gefunden.");
    if (input.active === true && before.approvalStatus !== "approved") throw new DomainError("Diese Halle ist noch nicht freigeschaltet (Anfrage offen oder abgelehnt)."); // active nur durch die Freischaltung
    const [row] = await tx
      .update(venues)
      .set({ name: v.name, city: v.city, address: v.address, contact: v.contact, surface: v.surface, hasShowers: v.hasShowers ?? false, hasParking: v.hasParking ?? false, isPartner: v.isPartner ?? false, active: input.active ?? before.active })
      .where(eq(venues.id, id))
      .returning();
    await audit(actorId, "venue.update", "venue", id, { before, after: row }, tx);
    return row;
  });
}

/** Admin hat die Angaben einer Halle (Buchbarkeit, Adresse, Preis) geprüft. Ungeprüfte Hallen kommen im Veto nach den geprüften. */
export async function setVenueVerified(actorId: string, id: string, verified: boolean) {
  const [row] = await db.update(venues).set({ verified }).where(eq(venues.id, id)).returning({ id: venues.id });
  if (!row) throw new DomainError("Halle nicht gefunden.");
  await audit(actorId, verified ? "venue.verify" : "venue.unverify", "venue", id, {});
}

/** Aktuelle Preisregeln: je Dauer die jüngste gültige. venueId null = Standardpreise. */
export async function listPriceRules(venueId: string | null) {
  await connection();
  const rows = await db
    .select()
    .from(priceRules)
    .where(venueId ? eq(priceRules.venueId, venueId) : isNull(priceRules.venueId))
    .orderBy(asc(priceRules.durationMin), desc(priceRules.validFrom));
  return rows;
}

export async function addPriceRule(actorId: string, input: { venueId: string | null; durationMin: number; priceCents: number; costCents: number; validFrom?: string }) {
  if (input.durationMin !== 60 && input.durationMin !== 90) throw new DomainError("Die Dauer ist 60 oder 90 Minuten.");
  for (const [label, cents] of [["Preis", input.priceCents], ["Kosten", input.costCents]] as const) {
    if (!Number.isInteger(cents) || cents <= 0 || cents > 100_000) throw new DomainError(`${label}: bitte einen Betrag zwischen 0,01 und 1.000,00 Euro angeben.`);
  }
  const validFrom = input.validFrom && /^\d{4}-\d{2}-\d{2}$/.test(input.validFrom) ? input.validFrom : new Date().toISOString().slice(0, 10);
  if (input.venueId) {
    const [v] = await db.select({ id: venues.id }).from(venues).where(eq(venues.id, input.venueId));
    if (!v) throw new DomainError("Halle nicht gefunden.");
  }
  const [row] = await db.insert(priceRules).values({ venueId: input.venueId, durationMin: input.durationMin, priceCents: input.priceCents, costCents: input.costCents, validFrom }).returning();
  await audit(actorId, "price.add", input.venueId ? "venue" : "price_default", input.venueId ?? "default", { after: row });
  return row;
}

/** Seitenweise öffentliche Hallenliste (Backlog 442). */
export const HALLEN_PRO_SEITE = 25;
export const HALLEN_SEITE_MAX = 1000;

/** Seitenzahl aus der Adresse: nur ein bis vier Ziffern, begrenzt auf 1 bis HALLEN_SEITE_MAX; alles andere ist Seite 1. */
export function hallenSeite(wert: unknown): number {
  const n = typeof wert === "string" && /^\d{1,4}$/.test(wert) ? Number(wert) : 1;
  return Math.min(Math.max(n, 1), HALLEN_SEITE_MAX);
}

/** Öffentliche Hallenliste mit Durchschnittsbewertung (nur sichtbare Bewertungen). Mit `seite`: höchstens eine Zeile mehr als eine Seite (zeigt, ob es weitergeht); ohne: alle (Auswahlfelder). */
export async function listPublicVenues(city?: string, seite?: number) {
  await connection();
  const ausschnitt = seite === undefined ? sql`` : sql`limit ${HALLEN_PRO_SEITE + 1} offset ${(hallenSeite(String(seite)) - 1) * HALLEN_PRO_SEITE}`;
  const rows = await db.execute<{ id: string; name: string; city: string; address: string | null; surface: string | null; has_showers: boolean; has_parking: boolean; is_partner: boolean; avg: string | null; n: number }>(
    sql`select v.id, v.name, v.city, v.address, v.surface, v.has_showers, v.has_parking, v.is_partner,
          (select round(avg(c.rating)::numeric, 1)::text from comments c where c.target_type = 'venue' and c.target_id = v.id and c.status = 'visible') as avg,
          (select count(*)::int from comments c where c.target_type = 'venue' and c.target_id = v.id and c.status = 'visible') as n
        from venues v where v.active and v.approval_status = 'approved' ${city ? sql`and v.city = ${city}` : sql``} order by v.is_partner desc, v.city, v.name, v.id ${ausschnitt}`,
  );
  return rows.rows;
}

/**
 * Die wählbaren Hallen für einen Spielort (569): alle, die `hatBuchbareHalle` besteht, optional nur einer Stadt. EINE Funktion für alle Formulare; D3 füllt den Haken in spielort.ts.
 */
export async function hallenFuerAuswahl(city?: string) {
  const rows = await db.select({ id: venues.id, name: venues.name, city: venues.city, active: venues.active, approvalStatus: venues.approvalStatus }).from(venues).where(and(eq(venues.active, true), eq(venues.approvalStatus, "approved"), city ? eq(venues.city, city) : undefined)).orderBy(asc(venues.city), asc(venues.name));
  return rows.filter(hatBuchbareHalle).map(({ id, name, city: stadt }) => ({ id, name, city: stadt }));
}

/** Spielstadt für die Hallenauswahl: Stadt der gewählten Halle, sonst Stadt des Heim-Teams; null, wenn unbekannt. */
export async function spielstadtVon(matchId: string): Promise<string | null> {
  const [m] = await db.select({ venueCity: venues.city, teamCity: teams.city }).from(matches).leftJoin(venues, eq(venues.id, matches.venueId)).leftJoin(teams, eq(teams.id, matches.homeTeamId)).where(eq(matches.id, matchId));
  return m?.venueCity ?? m?.teamCity ?? null;
}

/** Löst die gewählte Halle auf (Name für den Spielort) oder wirft "Wähle eine Halle.": ungültige Kennung, unbekannte oder nicht wählbare Halle. */
export async function waehleHalle(venueId: string | null | undefined, locale: Locale = DEFAULT_LOCALE): Promise<{ id: string; name: string }> {
  const fehler = translate(locale, "spielort.waehleHalle");
  if (!venueId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(venueId)) throw new DomainError(fehler);
  const [v] = await db.select({ id: venues.id, name: venues.name, active: venues.active, approvalStatus: venues.approvalStatus }).from(venues).where(eq(venues.id, venueId));
  if (!v || !hatBuchbareHalle(v)) throw new DomainError(fehler);
  return { id: v.id, name: v.name };
}

export async function getPublicVenue(id: string) {
  await connection();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [v] = await db.select().from(venues).where(and(eq(venues.id, id), eq(venues.active, true), eq(venues.approvalStatus, "approved")));
  if (!v) return null;
  const [r] = (await db.execute<{ avg: string | null; n: number }>(sql`select round(avg(rating)::numeric, 1)::text as avg, count(*)::int as n from comments where target_type = 'venue' and target_id = ${id} and status = 'visible'`)).rows;
  return { venue: { id: v.id, name: v.name, city: v.city, address: v.address, surface: v.surface, hasShowers: v.hasShowers, hasParking: v.hasParking, isPartner: v.isPartner }, avg: r.avg, n: r.n };
}

/** Hat der Nutzer Zugang zu mindestens einer Halle? (Eintrag „Meine Halle“ im Konto-Menü; eine Quelle: venue_access, siehe venue-access-rules.ts) */
export async function isVenueManager(userId: string): Promise<boolean> {
  return hasAnyVenueAccess(userId);
}
