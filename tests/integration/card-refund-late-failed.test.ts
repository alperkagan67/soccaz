import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, matches, notificationPrefs, notifications, paymentCharges, paymentProfiles, paymentRefunds, stripeEvents } from "@/db/schema";
import { ledgerEntries } from "@/db/schema-finance";
import { getRefundAlerts } from "@/server/finance";
import { trialBalance } from "@/server/ledger";
import { runCharges } from "@/server/payments/charge-run";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { adminCancelMatch, applyRefundInTx, retryFailedRefund, writeOffFailedRefund } from "@/server/payments/refund";
import { handleStripeWebhook } from "@/server/payments/webhook";
import { setSetting } from "@/server/settings";
import { addPlayer, cleanup, makeMatch, makeUser, reloadMatch, SHARE_ACCOUNT } from "./helpers";

// 012 M3: Meldet Stripe NACH "erfolgreich" noch refund.failed, ist das Geld nicht beim Zahler. Die Rückbuchung wird per Gegenbuchung aufgehoben,
// die Zeile wird failed (der vorhandene Alarm greift), Admin 1 bekommt sofort eine Mitteilung.

let provider: FakeProvider;
let owner: { id: string };
beforeAll(async () => {
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_lf_%"));
  owner = await makeUser("lfown", "owner");
});
beforeEach(async () => {
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
  await setSetting(null, "card_payments_enabled", true);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_lf_%"));
  await cleanup();
});

let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

/** Kartenspiel, abgebucht und von Admin abgesagt: jede Abbuchung ist erstattet (succeeded). Zurück kommt die erste Erstattungszeile. */
/** `offen`: Stripe hat die Erstattung erst angenommen (pending mit Id, noch nichts zurückgebucht). */
async function erstattet(n = 4, offen = false) {
  const price = n * 1000;
  const m = await makeMatch({ hoursAhead: 72, priceCents: price, costCents: price });
  const all = [m.adminA, m.adminB];
  while (all.length < n) all.push(await addPlayer(m.match.id, all.length % 2 === 0 ? m.home.id : m.away.id));
  for (const p of all) await db.insert(paymentProfiles).values({ userId: p.id, stripeCustomerId: nid("cus_lf"), paymentMethodId: nid("pm_lf") });
  await db.update(matchParticipants).set({ cardStatus: "card_ready" }).where(eq(matchParticipants.matchId, m.match.id));
  await db.update(matches).set({ homeFinalAt: new Date(), awayFinalAt: new Date(), finalShareCents: 1000, status: "confirmed" }).where(eq(matches.id, m.match.id));
  provider.setFee("*", 30);
  if (offen) for (const p of all) provider.setRefundOutcome(p.id, "pending");
  await runCharges(m.match.id);
  const admin = await makeUser("lfadm", "admin");
  expect(await adminCancelMatch(admin.id, m.match.id, "Halle fällt aus")).toEqual({ state: offen ? "pending" : "cancelled" });
  const [row] = await db.select().from(paymentRefunds).where(eq(paymentRefunds.matchId, m.match.id));
  const [charge] = await db.select().from(paymentCharges).where(eq(paymentCharges.id, row.chargeId));
  expect(row.status).toBe(offen ? "pending" : "succeeded");
  return { matchId: m.match.id, row, charge };
}
type E = Awaited<ReturnType<typeof erstattet>>;

async function stripeMeldet(e: E, status: "succeeded" | "failed", o: { refundId?: string; amount?: number; created?: number } = {}) {
  const ev = provider.signEvent({
    id: nid("evt_lf"),
    type: status === "failed" ? "refund.failed" : "refund.updated",
    created: o.created,
    object: { id: o.refundId ?? e.row.refundId, amount: o.amount ?? e.row.amountCents, currency: "eur", status, failure_reason: status === "failed" ? "expired_or_canceled_card" : undefined, payment_intent: e.charge.paymentIntentId, metadata: { matchId: e.matchId, userId: e.row.userId, chargeId: e.row.chargeId } },
  });
  expect((await handleStripeWebhook(ev.rawBody, ev.signature)).status).toBe(200);
}

const zeile = async (e: E) => (await db.select().from(paymentRefunds).where(eq(paymentRefunds.id, e.row.id)))[0];
const buchungen = (e: E) => db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, e.matchId));
/** Saldo eines Kontos aus den Buchungen DIESES Spiels (Haben minus Soll). */
async function saldo(e: E, konto: string) {
  return (await buchungen(e)).reduce((s, b) => s + (b.creditAccount === konto ? b.amountCents : 0) - (b.debitAccount === konto ? b.amountCents : 0), 0);
}
const meldungen = async () => (await db.select().from(notifications).where(and(eq(notifications.userId, owner.id), eq(notifications.title, "Erstattung nachträglich gescheitert")))).length;
const alarm = async (e: E) => (await getRefundAlerts()).failedRefunds.some((x) => x.id === e.row.id);

describe("spätes refund.failed nach erfolgreicher Erstattung", () => {
  it("wird verbucht: Gegenbuchung, Zeile failed, Alarm, Mitteilung an Admin 1; Salden belegen es", async () => {
    const e = await erstattet();
    expect([await saldo(e, SHARE_ACCOUNT), await alarm(e)]).toEqual([0, false]);
    const clearingVorher = await saldo(e, "clearing");
    const vorher = await meldungen();
    const [rueck] = (await buchungen(e)).filter((b) => b.idempotencyKey === `refund:${e.row.refundId}`);

    await stripeMeldet(e, "failed");

    expect(await zeile(e)).toMatchObject({ status: "failed", failureCode: "expired_or_canceled_card", refundId: e.row.refundId });
    const gegen = (await buchungen(e)).filter((b) => b.reversesEntryId === rueck.id);
    expect(gegen).toHaveLength(1);
    expect(gegen[0]).toMatchObject({ kind: "adjustment", amountCents: e.row.amountCents, debitAccount: "clearing", creditAccount: SHARE_ACCOUNT });
    expect(await saldo(e, SHARE_ACCOUNT)).toBe(e.row.amountCents);
    expect(await saldo(e, "clearing")).toBe(clearingVorher - e.row.amountCents);
    expect((await trialBalance()).balanced).toBe(true);
    expect(await alarm(e)).toBe(true);
    expect(await meldungen()).toBe(vorher + 1);
    expect(await db.select().from(auditLog).where(and(eq(auditLog.action, "refund.failed_after_success"), eq(auditLog.entityId, e.matchId)))).toHaveLength(1);
    expect((await reloadMatch(e.matchId)).status).toBe("cancelled"); // die Absage bleibt
  });

  it("Wiederholung und ein verspätetes 'succeeded' derselben Erstattung ändern nichts mehr", async () => {
    const e = await erstattet();
    await stripeMeldet(e, "failed");
    const stand = (await buchungen(e)).length;
    const gemeldet = await meldungen();
    await stripeMeldet(e, "failed");
    await stripeMeldet(e, "succeeded");
    expect((await zeile(e)).status).toBe("failed");
    expect(await buchungen(e)).toHaveLength(stand);
    expect(await meldungen()).toBe(gemeldet);
  });

  it("umgekehrte Reihenfolge: 'failed' kommt VOR dem älteren 'succeeded' derselben Erstattung: es wird nie als erstattet gebucht", async () => {
    const e = await erstattet(4, true);
    const stand = (await buchungen(e)).length;
    await stripeMeldet(e, "failed", { created: 2000 });
    await stripeMeldet(e, "succeeded", { created: 1000 }); // erneute Zustellung behält den alten Ereigniszeitpunkt
    // auch die späte direkte Antwort des eigenen Sendens bucht nicht mehr
    await db.transaction((tx) => applyRefundInTx(tx, { outcome: "succeeded", direct: true, refundId: e.row.refundId, amountCents: e.row.amountCents, currency: "eur", paymentIntentId: e.charge.paymentIntentId, metadata: { matchId: e.matchId, userId: e.row.userId, chargeId: e.row.chargeId }, failureCode: null }));
    expect(await zeile(e)).toMatchObject({ status: "failed", failureCode: "expired_or_canceled_card" });
    expect(await buchungen(e)).toHaveLength(stand);
    expect(await alarm(e)).toBe(true);
  });

  it("die Mitteilung ist nicht abschaltbar und geht nur an Admin 1", async () => {
    const zweiter = await makeUser("lfzwei", "admin");
    for (const userId of [owner.id, zweiter.id]) await db.insert(notificationPrefs).values({ userId, disabledTypes: ["admin.task", "system.critical"] }).onConflictDoUpdate({ target: notificationPrefs.userId, set: { disabledTypes: ["admin.task", "system.critical"] } });
    const e = await erstattet();
    const vorher = await meldungen();
    await stripeMeldet(e, "failed");
    expect(await meldungen()).toBe(vorher + 1);
    expect((await db.select().from(notifications).where(and(eq(notifications.userId, owner.id), eq(notifications.title, "Erstattung nachträglich gescheitert"))))[0].type).toBe("system.critical");
    expect(await db.select().from(notifications).where(and(eq(notifications.userId, zweiter.id), eq(notifications.title, "Erstattung nachträglich gescheitert")))).toHaveLength(0);
    await db.delete(notificationPrefs).where(eq(notificationPrefs.userId, owner.id));
  });

  it("fremde Erstattungs-id oder falscher Betrag: nichts passiert", async () => {
    const e = await erstattet();
    const stand = (await buchungen(e)).length;
    await stripeMeldet(e, "failed", { refundId: "re_fremd_1" });
    await stripeMeldet(e, "failed", { amount: e.row.amountCents + 1 });
    expect((await zeile(e)).status).toBe("succeeded");
    expect(await buchungen(e)).toHaveLength(stand);
  });

  it("Neuversuch durch Admin 1 bucht die Erstattung genau einmal neu; das alte 'succeeded' zählt nicht mehr", async () => {
    const e = await erstattet();
    await stripeMeldet(e, "failed");
    await retryFailedRefund(owner.id, e.row.id);
    const neu = await zeile(e);
    expect(neu.status).toBe("succeeded");
    expect(neu.refundId).not.toBe(e.row.refundId);
    expect(await saldo(e, SHARE_ACCOUNT)).toBe(0);
    await stripeMeldet(e, "succeeded"); // alte Erstattung, spät
    expect(await zeile(e)).toMatchObject({ status: "succeeded", refundId: neu.refundId });
    expect(await saldo(e, SHARE_ACCOUNT)).toBe(0);
    expect((await trialBalance()).balanced).toBe(true);
  });

  it("Abschreiben löst den Alarm auf, die Gegenbuchung bleibt", async () => {
    const e = await erstattet();
    await stripeMeldet(e, "failed");
    await writeOffFailedRefund(owner.id, e.row.id, "außerhalb erstattet");
    expect(await alarm(e)).toBe(false);
    expect(await saldo(e, SHARE_ACCOUNT)).toBe(e.row.amountCents);
  });
});
