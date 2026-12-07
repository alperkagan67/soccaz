import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, paymentCharges, paymentProfiles, stripeEvents, teamMembers } from "@/db/schema";
import { ledgerEntries } from "@/db/schema-finance";
import { retryChargesInWindow } from "@/server/payments/charge-retry";
import { runCardCharges } from "@/server/payments/charge-trigger";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { handleStripeWebhook } from "@/server/payments/webhook";
import { cardPaymentsEnabled, paymentsEnabled, setSetting } from "@/server/settings";
import { createInvite, joinWithInvite } from "@/server/teams";
import { addPlayer, cleanup, makeMatch, makeUser } from "./helpers";

// Erstnutzer B1 (07.12.), Auflage Orchestrator: Geldpfad NACH der Abbuchung.
// (a) Team-Beitritt per Einladungslink nach der Abbuchung ändert das Spiel nicht (Team-Mitgliedschaft ist nicht die Spielerliste).
// (b) Nachzahlen/Retry bucht nie doppelt: zwei Retries, Kartenwechsel nach Erfolg + Retry, Webhook-Nachzügler.

let provider: FakeProvider;
let vorher = { zahlungen: false, karte: false };
beforeAll(async () => {
  vorher = { zahlungen: await paymentsEnabled(), karte: await cardPaymentsEnabled() };
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_ng_%"));
  await setSetting(null, "payments_enabled", true);
});
beforeEach(async () => {
  await setSetting(null, "card_payments_enabled", true);
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_ng_%"));
  await setSetting(null, "card_payments_enabled", vorher.karte); // Stand vor dem Lauf
  await setSetting(null, "payments_enabled", vorher.zahlungen);
  await cleanup();
});

let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

/** Spiel mit einem Spieler, dessen Abbuchung per Webhook abgelehnt wurde (Fenster läuft). */
async function gescheitert() {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
  const u = await addPlayer(m.match.id, m.home.id, "ng");
  const customerId = nid("cus_ng");
  await db.insert(paymentProfiles).values({ userId: u.id, stripeCustomerId: customerId, paymentMethodId: nid("pm_old") });
  const piId = nid("pi_ng");
  const [row] = await db.insert(paymentCharges).values({ matchId: m.match.id, userId: u.id, amountCents: 800, idempotencyKey: `charge:${m.match.id}:${u.id}`, paymentIntentId: piId }).returning();
  await db.update(matchParticipants).set({ cardStatus: "charge_pending" }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, u.id)));
  const g = { ...m, u, customerId, piId, row };
  await senden(g, piId, "payment_intent.payment_failed", "card_declined");
  return g;
}
type G = Awaited<ReturnType<typeof gescheitert>>;

function senden(g: Pick<G, "match" | "u" | "customerId">, piId: string, type: string, code: string | null) {
  const object = { id: piId, amount: 800, currency: "eur", customer: g.customerId, metadata: { matchId: g.match.id, userId: g.u.id }, last_payment_error: code ? { code } : undefined };
  const e = provider.signEvent({ id: nid("evt_ng"), type, object });
  return handleStripeWebhook(e.rawBody, e.signature);
}
async function karteAendern(g: G) {
  await db.update(paymentProfiles).set({ paymentMethodId: nid("pm_new") }).where(eq(paymentProfiles.userId, g.u.id));
  // wie im Produkt (stored-card.ts, webhook.ts): nur ein gescheiterter Platz wird wieder card_ready, ein bezahlter (charged) bleibt
  await db.update(matchParticipants).set({ cardStatus: "card_ready" }).where(and(eq(matchParticipants.matchId, g.match.id), eq(matchParticipants.userId, g.u.id), eq(matchParticipants.cardStatus, "failed")));
}
const zeilen = (g: G) => db.select().from(paymentCharges).where(eq(paymentCharges.matchId, g.match.id));
const buchungen = (g: G) => db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, g.match.id));
const anlegen = () => provider.calls.filter((c) => c.method === "createPaymentIntent");

describe("(a) Team-Beitritt per Einladungslink nach der Abbuchung", () => {
  it("Mitgliedschaft entsteht, aber kein Platz im Spiel, keine Abbuchungszeile, Spiel unverändert", async () => {
    const g = await gescheitert();
    const vorher = { zeilen: (await zeilen(g)).length, plaetze: (await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, g.match.id))).length, spiel: (await db.select().from(matches).where(eq(matches.id, g.match.id)))[0] };
    const gast = await makeUser("ngw");
    const { token } = await createInvite((await db.select().from(teamMembers).where(and(eq(teamMembers.teamId, g.home.id), eq(teamMembers.role, "admin"))))[0].userId, g.home.id);
    const r = await joinWithInvite(gast.id, token);
    expect(r.alreadyMember).toBe(false);
    expect((await db.select().from(teamMembers).where(and(eq(teamMembers.teamId, g.home.id), eq(teamMembers.userId, gast.id)))).length).toBe(1);
    expect((await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, g.match.id), eq(matchParticipants.userId, gast.id)))).length).toBe(0);
    expect((await zeilen(g)).length).toBe(vorher.zeilen);
    expect((await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, g.match.id))).length).toBe(vorher.plaetze);
    const nachher = (await db.select().from(matches).where(eq(matches.id, g.match.id)))[0];
    expect({ status: nachher.status, homeTeamId: nachher.homeTeamId, awayTeamId: nachher.awayTeamId, priceCents: nachher.priceCents }).toEqual({ status: vorher.spiel.status, homeTeamId: vorher.spiel.homeTeamId, awayTeamId: vorher.spiel.awayTeamId, priceCents: vorher.spiel.priceCents });
    expect(anlegen()).toHaveLength(0);
  });
});

describe("(b) Nachzahlen bucht nie doppelt", () => {
  it("zwei Retries hintereinander nach Kartenwechsel: genau ein neuer PaymentIntent, genau eine Buchung", async () => {
    const g = await gescheitert();
    await karteAendern(g);
    expect(await retryChargesInWindow({ userId: g.u.id })).toBe(1);
    expect(await retryChargesInWindow({ userId: g.u.id })).toBe(0);
    expect(await runCardCharges()).toBeGreaterThanOrEqual(0);
    expect(anlegen()).toHaveLength(1);
    expect((await zeilen(g)).filter((z) => z.status === "succeeded")).toHaveLength(1);
    expect(await buchungen(g)).toHaveLength(1);
  });

  it("Kartenwechsel NACH dem Erfolg und noch ein Retry und der Job: kein weiterer Versuch, keine zweite Buchung", async () => {
    const g = await gescheitert();
    await karteAendern(g);
    await retryChargesInWindow({ userId: g.u.id });
    await karteAendern(g); // zweiter Kartenwechsel: neue Karte, der Platz bleibt charged, die Zeile ist schon bezahlt
    expect(await retryChargesInWindow({ userId: g.u.id })).toBe(0);
    await runCardCharges();
    expect(anlegen()).toHaveLength(1);
    expect((await zeilen(g))[0]).toMatchObject({ status: "succeeded", currentAttempt: 2 });
    expect(await buchungen(g)).toHaveLength(1);
  });

  it("Webhook-Nachzügler: das Erfolgs-Ereignis des neuen PaymentIntents nach dem Retry wird nicht noch einmal verbucht", async () => {
    const g = await gescheitert();
    await karteAendern(g);
    await retryChargesInWindow({ userId: g.u.id });
    const neu = (await zeilen(g))[0].paymentIntentId as string;
    await senden(g, neu, "payment_intent.succeeded", null);
    await senden(g, neu, "payment_intent.succeeded", null); // erneute Zustellung
    expect(await buchungen(g)).toHaveLength(1);
    expect((await zeilen(g)).filter((z) => z.status === "succeeded")).toHaveLength(1);
    expect(anlegen()).toHaveLength(1);
  });
});
