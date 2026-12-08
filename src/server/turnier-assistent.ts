// Lesende Server-Funktionen der Seite „Turnier anlegen“ als Assistent. Schreibt nichts; tournament-venue.ts und der Hallen-Kalender bleiben unberührt.
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { priceRules, venues } from "@/db/schema-finance";
import { toBerlinInputValue } from "@/lib/time";
import { ordneHallen, type Ausgeblendet, type HalleKarte } from "@/lib/turnier-assistent";
import { getSetting } from "./settings";

/** Schalter der neuen Seite: Einstellung `turnier_assistent_enabled`, Standard AUS (dann bleibt das bisherige Formular). */
export const assistentAn = async (): Promise<boolean> => (await getSetting<boolean>("turnier_assistent_enabled", false)) === true;

/**
 * Aktive, freigegebene Partnerhallen mit ihrem EIGENEN Preis für 60 und 90 Minuten (`price_rules.price_cents` der Halle, ohne Standardpreis).
 * Sichtbar auch ohne Kartenzahlung. Hallen ohne Preis oder Plätze stehen in `ausgeblendet` (nur für Plattform-Admins anzeigen).
 */
export async function hallenFuerAssistent(): Promise<{ hallen: HalleKarte[]; ausgeblendet: Ausgeblendet[] }> {
  const zeilen = await db
    .select({ id: venues.id, name: venues.name, city: venues.city, address: venues.address, courts: venues.courtCount })
    .from(venues)
    .where(and(eq(venues.active, true), eq(venues.approvalStatus, "approved"), eq(venues.isPartner, true)))
    .orderBy(asc(venues.city), asc(venues.name));
  if (zeilen.length === 0) return { hallen: [], ausgeblendet: [] };
  const heute = toBerlinInputValue(new Date()).slice(0, 10); // derselbe Tag wie priceFor: Kalendertag in Europe/Berlin
  const regeln = await db
    .select({ venueId: priceRules.venueId, durationMin: priceRules.durationMin, priceCents: priceRules.priceCents })
    .from(priceRules)
    .where(and(inArray(priceRules.venueId, zeilen.map((z) => z.id)), inArray(priceRules.durationMin, [60, 90]), lte(priceRules.validFrom, heute)))
    .orderBy(desc(priceRules.validFrom), desc(priceRules.createdAt));
  const preis = (venueId: string, dauer: number) => regeln.find((r) => r.venueId === venueId && r.durationMin === dauer)?.priceCents ?? null;
  return ordneHallen(zeilen.map((z) => ({ ...z, price60Cents: preis(z.id, 60), price90Cents: preis(z.id, 90) })));
}

/** Die Halle, wie der Assistent sie anbieten darf, sonst null (nicht Partner, nicht aktiv, nicht freigegeben, ohne Preis oder Plätze, unbekannt). */
export async function halleFuerAssistent(venueId: string): Promise<HalleKarte | null> {
  return (await hallenFuerAssistent()).hallen.find((h) => h.id === venueId) ?? null;
}
