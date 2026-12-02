import { matches } from "@/db/schema";
import type { Tx } from "./tx";
import { hasChargeRows, legacyMoney } from "./wallet";

/**
 * Ist beim Spiel schon Geld gebunden? Dann dürfen "Bereit", Bestätigungen, Halle und Termin nicht mehr zurückgesetzt oder geändert werden. Die EINE Auslegung (Vertrag 011 AC-15, AC-16):
 * Abbuchungszeilen, Altgeld (paid_cents > 0) oder ein fixierter privater Anteil (wie revalidateFinal; fixShare kann nicht neu fixieren).
 */
export async function geldGebunden(tx: Pick<Tx, "select">, match: Pick<typeof matches.$inferSelect, "id" | "finalShareCents">): Promise<boolean> {
  return (await hasChargeRows(tx, match.id)) || (await legacyMoney(tx, match.id)).rows > 0 || match.finalShareCents !== null;
}
