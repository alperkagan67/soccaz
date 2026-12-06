import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { settings } from "@/db/schema-finance";
import { isOwner } from "@/lib/roles";
import { audit } from "./audit";
import { SchonImStandError } from "./look-schalter-fehler";
import { DomainError } from "./teams";

export const LOOK_SCHALTER = "look_start_enabled";

/**
 * Schaltet den neuen Look ein oder aus (Entscheid t2q A). Nur Admin 1: die Funktion prüft das selbst in der Transaktion, nicht nur die Server-Aktion. Eine Transaktion unter Sperre (genau ein Gewinner bei
 * gleichzeitigen Klicks); das Protokoll nennt Akteur, Zeit und alt/neu (nur Schlüssel und Ja/Nein). Rückfall: AUS wirkt wie EIN ab dem nächsten Seitenaufruf, der dunkle Lade-Fallback innerhalb von 10 Sekunden
 * (Speicher-Cache je Instanz in look-laden.ts).
 */
export async function setLookSchalter(actorId: string, an: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    const [a] = await tx.select({ role: users.role, isOwner: users.isOwner, bannedAt: users.bannedAt }).from(users).where(eq(users.id, actorId));
    if (!a || a.bannedAt || !isOwner(a)) throw new DomainError("Das darf nur Admin 1.");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"look-switch"}))`); // die Zeile kann fehlen: Sperre unabhängig davon
    const [row] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, LOOK_SCHALTER));
    const vorher = row?.value === true;
    if (vorher === an) throw new SchonImStandError(an ? "Das neue Aussehen ist schon eingeschaltet." : "Das neue Aussehen ist schon ausgeschaltet.");
    await tx
      .insert(settings)
      .values({ key: LOOK_SCHALTER, value: an, updatedBy: actorId })
      .onConflictDoUpdate({ target: settings.key, set: { value: an, updatedBy: actorId, updatedAt: sql`now()` } });
    await audit(actorId, an ? "look.on" : "look.off", "setting", LOOK_SCHALTER, { before: { value: vorher }, after: { value: an } }, tx);
  });
}
