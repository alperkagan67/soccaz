import { and, eq, or } from "drizzle-orm";
import { matches, paymentCharges } from "@/db/schema";
import { absagegrundFuer, type Zahlungslage } from "@/lib/absagegrund";
import type { db } from "@/db";

type Exec = Pick<typeof db, "select">;

/**
 * "Hat gezahlt": für dieses Spiel gab es je eine erfolgreiche Abbuchung dieser Person (als Spieler oder als Zahler einer Übernahme).
 * Der Status einer Abbuchung bleibt 'succeeded', auch wenn sie später erstattet oder angefochten wird (Erstattungen und Streit stehen in eigenen Tabellen): "jemals abgebucht".
 */
export async function hatJeGezahlt(exec: Exec, matchId: string, userId: string): Promise<boolean> {
  const [z] = await exec
    .select({ id: paymentCharges.id })
    .from(paymentCharges)
    .where(and(eq(paymentCharges.matchId, matchId), eq(paymentCharges.status, "succeeded"), or(eq(paymentCharges.userId, userId), eq(paymentCharges.payerUserId, userId))))
    .limit(1);
  return Boolean(z);
}

/** Alle, die zu diesem Spiel je gezahlt haben (Spieler und Zahler). */
export async function jeGezahltIds(exec: Exec, matchId: string): Promise<Set<string>> {
  const rows = await exec.select({ u: paymentCharges.userId, p: paymentCharges.payerUserId }).from(paymentCharges).where(and(eq(paymentCharges.matchId, matchId), eq(paymentCharges.status, "succeeded")));
  const out = new Set<string>();
  for (const r of rows) {
    out.add(r.u);
    if (r.p) out.add(r.p);
  }
  return out;
}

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
