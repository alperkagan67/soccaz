import { and, eq } from "drizzle-orm";
import { matches, paymentCharges } from "@/db/schema";
import { absagegrundFuer, type Zahlungslage } from "@/lib/absagegrund";
import type { db } from "@/db";

type Exec = Pick<typeof db, "select">;

// Gezählt wird nur 'succeeded'; der Status bleibt auch nach Erstattung oder Streit (eigene Tabellen): "jemals abgebucht".
/** Zahlungslage je Person: selbst gezahlte Summe (Zahler = payerUserId, sonst der Spieler) und ob der eigene Platz von jemand anderem bezahlt wurde. Wer nicht vorkommt: nie abgebucht. */
export async function zahlungslagen(exec: Exec, matchId: string): Promise<Map<string, Zahlungslage>> {
  const rows = await exec
    .select({ u: paymentCharges.userId, p: paymentCharges.payerUserId, cents: paymentCharges.amountCents })
    .from(paymentCharges)
    .where(and(eq(paymentCharges.matchId, matchId), eq(paymentCharges.status, "succeeded")));
  const out = new Map<string, Zahlungslage>();
  const lage = (id: string) => out.get(id) ?? out.set(id, { cents: 0, uebernommen: false }).get(id)!;
  for (const r of rows) {
    lage(r.p ?? r.u).cents += r.cents;
    if (r.p && r.p !== r.u) lage(r.u).uebernommen = true;
  }
  return out;
}

/** Der Absagegrund so, wie ihn diese Person liest (Gäste: userId null = nie gezahlt). null, wenn das Spiel keinen Grund hat. */
export async function absagegrundFuerBetrachter(exec: Exec, matchId: string, userId: string | null): Promise<string | null> {
  const [m] = await exec.select({ grund: matches.cancelReason }).from(matches).where(eq(matches.id, matchId));
  if (!m?.grund) return null;
  const lage = userId ? (await zahlungslagen(exec, matchId)).get(userId) : undefined;
  return absagegrundFuer(m.grund, Boolean(lage), lage);
}
