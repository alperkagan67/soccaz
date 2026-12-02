import { matches } from "@/db/schema";
import type { Tx } from "./tx";
import { isChargeBound, legacyMoney } from "./wallet";

/**
 * Ist beim Spiel schon Geld gebunden? Dann dürfen "Bereit", Bestätigungen, Halle und Termin nicht mehr zurückgesetzt oder geändert werden. Die EINE Auslegung (Vertrag 011 AC-15, AC-16):
 * Die Abrechnung hat begonnen (isChargeBound: Abbuchungs- oder Erstattungszeilen, Platz mit charge_pending/charged, fixierter Anteil über 0), Altgeld (paid_cents > 0)
 * oder irgendein fixierter privater Anteil: auch 0 (kostenlos fixiert) zählt hier bewusst als gebunden, weil fixShare danach nicht neu fixieren kann (wie revalidateFinal). Konservativ.
 */
export async function geldGebunden(tx: Pick<Tx, "select">, match: Pick<typeof matches.$inferSelect, "id" | "finalShareCents">): Promise<boolean> {
  return (await isChargeBound(tx, match.id)) || (await legacyMoney(tx, match.id)).rows > 0 || match.finalShareCents !== null;
}
