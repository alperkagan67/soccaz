import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, paymentCharges, paymentDisputes, paymentProfiles, paymentRefunds } from "@/db/schema";
import { cardAlertsFrom, getRefundAlerts, matchMoneyOf } from "@/server/finance";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { handleStripeWebhook } from "@/server/payments/webhook";
import { addPlayer, cleanup, makeMatch, makeUser } from "./helpers";

// Backlog 250 Nachlauf (3) und (4): ein ignorierter ERFOLG einer Erstattung wird als Alarm sichtbar (nur Refund-ID, keine Personendaten); refund-stuck zaehlt keine Turnier-Zeile ohne Stripe-id
// (die deckt tournamentRefundsOpen) und keine Zeile, deren Abbuchung einen Zahlungsstreit hat. Die Buchungslogik bleibt unveraendert (nichts gebucht bei ignorierten Meldungen).
let provider: FakeProvider;
beforeEach(() => {
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
});
afterEach(async () => {
  setPaymentProviderForTests(null);
  await cleanup();
});
afterAll(cleanup);

let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
type Game = Awaited<ReturnType<typeof makeMatch>>;

async function paidCharge(m: Game, seat: { id: string }) {
  await db.insert(paymentProfiles).values({ userId: seat.id, stripeCustomerId: nid("cus_ra"), paymentMethodId: nid("pm_ra") }).onConflictDoNothing();
  const [profile] = await db.select().from(paymentProfiles).where(eq(paymentProfiles.userId, seat.id));
  await db.update(matchParticipants).set({ cardStatus: "charge_pending" }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, seat.id)));
  const piId = nid("pi_ra");
  const [row] = await db.insert(paymentCharges).values({ matchId: m.match.id, userId: seat.id, payerUserId: null, amountCents: 800, idempotencyKey: `charge:${m.match.id}:${seat.id}`, paymentIntentId: piId }).returning();
  const e = provider.signEvent({ id: nid("evt_ra"), type: "payment_intent.succeeded", object: { id: piId, amount: 800, currency: "eur", customer: profile.stripeCustomerId, metadata: { matchId: m.match.id, userId: seat.id } } });
  expect((await handleStripeWebhook(e.rawBody, e.signature)).status).toBe(200);
  return row;
}
const refundEvent = (m: Game, u: { id: string }, charge: { id: string; paymentIntentId: string | null }, refundId: string, status: "succeeded" | "pending" | "failed", amount = 800) =>
  provider.signEvent({ id: nid("evt_ra"), type: "refund.updated", object: { id: refundId, amount, currency: "eur", status, payment_intent: charge.paymentIntentId, metadata: { matchId: m.match.id, userId: u.id, chargeId: charge.id } } });
const revenue = async (m: Game) => (await matchMoneyOf([m.match.id])).get(m.match.id)!.revenueCents;
const alarmCodes = async () => cardAlertsFrom(await getRefundAlerts()).map((a) => a.code);
const OLD = new Date(Date.now() - 25 * 3_600_000);

/** Spiel mit bezahltem Platz und einer offenen Erstattungszeile, die schon eine Stripe-id hat (pending). */
async function pendingSetup(tag: string) {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000, legacy: true });
  const u = await addPlayer(m.match.id, m.home.id, tag);
  const charge = await paidCharge(m, u);
  const [row] = await db.insert(paymentRefunds).values({ chargeId: charge.id, matchId: m.match.id, userId: u.id, amountCents: 800, status: "pending", idempotencyKey: `refund:${charge.id}`, refundId: nid("re_ra_eigen") }).returning();
  return { m, u, charge, row };
}

describe("(3) ignorierter Erfolg wird zum Alarm", () => {
  it("succeeded mit fremder Stripe-id (other_refund): nichts gebucht, Audit mit outcome, Alarm card:refund-ignored-success, nur die Refund-ID im Datensatz", async () => {
    const { m, u, charge, row } = await pendingSetup("ra1");
    const revenueVorher = await revenue(m);
    const fremd = nid("re_ra_fremd");
    const ev = refundEvent(m, u, charge, fremd, "succeeded");
    expect((await handleStripeWebhook(ev.rawBody, ev.signature)).status).toBe(200);
    expect((await db.select().from(paymentRefunds).where(eq(paymentRefunds.id, row.id)))[0]).toMatchObject({ status: "pending", refundId: row.refundId }); // Zeile unveraendert
    expect(await revenue(m)).toBe(revenueVorher); // nichts gebucht
    const [eintrag] = await db.select().from(auditLog).where(and(eq(auditLog.action, "refund.ignored"), eq(auditLog.entityId, fremd)));
    expect(eintrag.after).toEqual({ reason: "other_refund", outcome: "succeeded" });
    const ra = await getRefundAlerts();
    expect(ra.refundIgnoredSuccess.map((x) => x.refundId)).toContain(fremd);
    expect(await alarmCodes()).toContain("card:refund-ignored-success");
    expect(JSON.stringify(cardAlertsFrom(ra))).not.toContain(fremd); // der Alarm nennt nur Zaehler, keine IDs
  });

  it("kein Alarm bei ignoriertem pending oder failed, und nicht bei unknown_refund (z. B. Erstattung von Hand im Stripe-Dashboard)", async () => {
    const { m, u, charge } = await pendingSetup("ra2");
    const ids: string[] = [];
    for (const status of ["pending", "failed"] as const) {
      const id = nid("re_ra_x");
      ids.push(id);
      const ev = refundEvent(m, u, charge, id, status);
      await handleStripeWebhook(ev.rawBody, ev.signature);
    }
    const dash = nid("re_ra_dash");
    ids.push(dash);
    const unbekannt = provider.signEvent({ id: nid("evt_ra"), type: "refund.updated", object: { id: dash, amount: 800, currency: "eur", status: "succeeded", payment_intent: nid("pi_unbekannt"), metadata: {} } });
    await handleStripeWebhook(unbekannt.rawBody, unbekannt.signature);
    expect((await getRefundAlerts()).refundIgnoredSuccess.filter((x) => ids.includes(x.refundId))).toHaveLength(0); // (Eintraege anderer Tests im Audit bleiben stehen)
  });

  it("ein Eintrag aelter als 30 Tage zaehlt nicht mehr", async () => {
    const { m, u, charge } = await pendingSetup("ra3");
    const fremd = nid("re_ra_alt");
    const ev = refundEvent(m, u, charge, fremd, "succeeded");
    await handleStripeWebhook(ev.rawBody, ev.signature);
    await db.update(auditLog).set({ at: new Date(Date.now() - 31 * 86_400_000) }).where(and(eq(auditLog.action, "refund.ignored"), eq(auditLog.entityId, fremd)));
    expect((await getRefundAlerts()).refundIgnoredSuccess.filter((x) => x.refundId === fremd)).toHaveLength(0);
  });
});

describe("(4) refund-stuck ohne Doppelmeldung", () => {
  it("normale Spiel-Zeile seit ueber 24 h pending: Alarm; Zeile mit OFFENEM Zahlungsstreit an der Abbuchung: kein Stuck-Eintrag", async () => {
    const a = await pendingSetup("rs1");
    const b = await pendingSetup("rs2");
    await db.update(paymentRefunds).set({ createdAt: OLD }).where(eq(paymentRefunds.id, a.row.id));
    await db.update(paymentRefunds).set({ createdAt: OLD }).where(eq(paymentRefunds.id, b.row.id));
    await db.insert(paymentDisputes).values({ disputeId: nid("dp_ra"), chargeId: b.charge.id, matchId: b.m.match.id, payerUserId: b.u.id, amountCents: 800, currency: "eur", status: "needs_response" });
    const ids = (await getRefundAlerts()).refundsStuck.map((x) => x.id);
    expect(ids).toContain(a.row.id);
    expect(ids).not.toContain(b.row.id);
    expect(await alarmCodes()).toContain("card:refund-stuck");
  });

  it.each([["needs_response", false], ["under_review", false], ["warning_under_review", false], ["ratlos_unbekannt", false], ["won", true], ["lost", true], ["warning_closed", true], ["prevented", true]] as const)("Streitstatus %s: nur ein OFFENER Streit nimmt die haengende Erstattung aus dem Stuck-Alarm (zaehlt: %s)", async (status, zaehlt) => {
    const x = await pendingSetup("rs_" + status.slice(0, 4));
    await db.update(paymentRefunds).set({ createdAt: OLD }).where(eq(paymentRefunds.id, x.row.id));
    await db.insert(paymentDisputes).values({ disputeId: nid("dp_ra"), chargeId: x.charge.id, matchId: x.m.match.id, payerUserId: x.u.id, amountCents: 800, currency: "eur", status });
    const ids = (await getRefundAlerts()).refundsStuck.map((r) => r.id);
    expect(ids.includes(x.row.id)).toBe(zaehlt);
  });

  it("Turnier-Zeile pending seit ueber 24 h: ohne Stripe-id kein Stuck-Eintrag (tournamentRefundsOpen deckt sie), mit Stripe-id schon", async () => {
    const orga = await makeUser("rs_orga");
    const spieler = [await makeUser("rs_pl"), await makeUser("rs_p2")];
    const [t] = (
      await db.execute(sql`insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private, price_round, venue_access_required_snapshot, commission_percent_snapshot, final_share_cents)
        values (${orga.id}, 'Stuck-Cup', 'Essen', (now() + interval '5 days')::date, 'knockout', 2, 16000, 8000, 120, 'cancelled', now() + interval '3 days', now() + interval '5 days', false, 1, false, 10.00, 1000) returning id`)
    ).rows as { id: string }[];
    const mk = async (refundId: string | null, spieler: { id: string }) => {
      const [c] = await db.insert(paymentCharges).values({ tournamentId: t.id, userId: spieler.id, amountCents: 1000, status: "succeeded", paymentIntentId: nid("pi_rs"), idempotencyKey: nid(`charge:t:${t.id}`) }).returning();
      const [r] = await db.insert(paymentRefunds).values({ chargeId: c.id, tournamentId: t.id, userId: spieler.id, amountCents: 1000, status: "pending", idempotencyKey: nid(`refund:${c.id}`), refundId, createdAt: OLD }).returning();
      return r;
    };
    const ohne = await mk(null, spieler[0]);
    const mit = await mk(nid("re_rs_t"), spieler[1]);
    const ids = (await getRefundAlerts()).refundsStuck.map((x) => x.id);
    expect(ids).not.toContain(ohne.id);
    expect(ids).toContain(mit.id);
  });
});
