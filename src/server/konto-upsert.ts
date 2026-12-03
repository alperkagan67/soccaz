import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/**
 * Konto zur E-Mail holen oder anlegen (Google; lokal auch der Dev-Login). NICHT für Apple: dort entscheidet nur der sub (apple-account.ts).
 * Ein bestehendes Konto wird unverändert geliefert. Backlog 429: Zwei gleichzeitige erste Anmeldungen dürfen nicht an der Eindeutigkeit der E-Mail scheitern.
 */
export async function upsertUser(input: { email: string; name: string; googleId?: string; avatarUrl?: string }) {
  const email = input.email.toLowerCase();
  const [existing] = await db.select().from(users).where(eq(users.email, email));
  if (existing) return existing;
  const [created] = await db
    .insert(users)
    .values({ email, name: input.name, googleId: input.googleId, avatarUrl: input.avatarUrl })
    .onConflictDoNothing({ target: users.email })
    .returning();
  if (created) return created;
  // Eine gleichzeitige Anmeldung war schneller: ihr Konto liefern
  const [jetzt] = await db.select().from(users).where(eq(users.email, email));
  if (!jetzt) throw new Error("Konto konnte nicht angelegt werden");
  return jetzt;
}
