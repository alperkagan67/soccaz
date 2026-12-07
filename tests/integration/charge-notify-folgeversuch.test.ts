import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, notifications, paymentCharges, paymentProfiles, stripeEvents } from "@/db/schema";
import { retryChargesInWindow } from "@/server/payments/charge-retry";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { handleStripeWebhook } from "@/server/payments/webhook";
import { setSetting } from "@/server/settings";
import { notifyChargeProblem } from "@/server/payments/charge-notify";
import { hatJeGezahlt, jeGezahltIds } from "@/server/payments/hat-gezahlt";
import { addPlayer, cleanup, makeMatch } from "./helpers";

// Lobby abgesagt ruhig: (1) ein neuer Versuch nach Kartenwechsel meldet wieder, mit eigenem Text (kein Dedupe), (2) "hat gezahlt" = je erfolgreich abgebucht.
let provider: FakeProvider;
beforeAll(async () => {
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_fv_%"));
  await setSetting(null, "payments_enabled", true);
});
beforeEach(async () => {
  await setSetting(null, "card_payments_enabled", true);
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_fv_%"));
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

const anzahl = (userId: string, matchId: string) =>
  db.select({ id: notifications.id }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "payment"), eq(notifications.url, `/lobby/${matchId}`))).then((r) => r.length);

describe("notifyChargeProblem: neuer Versuch nach Kartenwechsel", () => {
  it("derselbe Grund mit gleicher Frist im NEUEN Versuch meldet wieder, mit eigenem Text (Auch der neue Versuch), für Spieler und Captain", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    const spieler = await addPlayer(m.match.id, m.home.id);
    const frist = new Date(Date.now() + 2 * 3600_000);
    const lauf = (versuch: number) => db.transaction((tx) => notifyChargeProblem(tx, { matchId: m.match.id, userId: spieler.id, amountCents: 800, currentAttempt: versuch }, "card_declined", frist));
    const texte = async (userId: string) =>
      (await db.select({ body: notifications.body }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "payment"), eq(notifications.url, `/lobby/${m.match.id}`)))).map((r) => r.body);

    await lauf(1);
    expect(await texte(spieler.id)).toHaveLength(1);
    expect(await texte(m.adminA.id)).toHaveLength(1);
    await lauf(2); // neue Karte, neuer Versuch, gleicher Grund, gleiche Frist
    const s = await texte(spieler.id);
    const c = await texte(m.adminA.id);
    expect(s).toHaveLength(2);
    expect(c).toHaveLength(2);
    expect(s.filter((t) => t.includes("Auch der neue Versuch hat nicht geklappt:"))).toHaveLength(1);
    expect(c.filter((t) => t.includes("Auch der neue Versuch bei"))).toHaveLength(1);
    expect(s.find((t) => t.includes("neue Versuch"))).toContain("Du hast weiter");
  });
});

describe("echter Ablauf: Abbuchung scheitert, Kartenwechsel, neuer Versuch scheitert mit gleichem Code", () => {
  it("genau eine Erst- und eine Folge-Mitteilung (Spieler und Captain); die Folge-Mitteilung enthält Auch der neue Versuch", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    const u = await addPlayer(m.match.id, m.home.id, "fv");
    const customerId = nid("cus_fv");
    await db.insert(paymentProfiles).values({ userId: u.id, stripeCustomerId: customerId, paymentMethodId: nid("pm_old") });
    const piId = nid("pi_fv");
    const [row] = await db.insert(paymentCharges).values({ matchId: m.match.id, userId: u.id, amountCents: 800, idempotencyKey: `charge:${m.match.id}:${u.id}`, paymentIntentId: piId }).returning();
    await db.update(matchParticipants).set({ cardStatus: "charge_pending" }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, u.id)));
    const texte = async (userId: string) =>
      (await db.select({ body: notifications.body }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "payment"), eq(notifications.url, `/lobby/${m.match.id}`)))).map((r) => r.body);

    // 1) Erst-Fehlschlag per Webhook
    const e = provider.signEvent({ id: nid("evt_fv"), type: "payment_intent.payment_failed", object: { id: piId, amount: 800, currency: "eur", customer: customerId, metadata: { matchId: m.match.id, userId: u.id }, last_payment_error: { code: "card_declined" } } });
    await handleStripeWebhook(e.rawBody, e.signature);
    expect((await db.select().from(paymentCharges).where(eq(paymentCharges.id, row.id)))[0].status).toBe("failed");
    expect(await texte(u.id)).toHaveLength(1);
    expect(await texte(m.adminA.id)).toHaveLength(1);

    // 2) Kartenwechsel, neuer Versuch scheitert mit demselben Code (gleiche Frist)
    await db.update(paymentProfiles).set({ paymentMethodId: nid("pm_new") }).where(eq(paymentProfiles.userId, u.id));
    await db.update(matchParticipants).set({ cardStatus: "card_ready" }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, u.id)));
    provider.setChargeOutcome(u.id, "declined");
    expect(await retryChargesInWindow({ userId: u.id })).toBe(1);
    expect((await db.select().from(paymentCharges).where(eq(paymentCharges.id, row.id)))[0]).toMatchObject({ status: "failed", currentAttempt: 2 });

    const s = await texte(u.id);
    const c = await texte(m.adminA.id);
    expect(s, "Spieler: eine Erst- und eine Folge-Mitteilung").toHaveLength(2);
    expect(c, "Captain: eine Erst- und eine Folge-Mitteilung").toHaveLength(2);
    expect(s.filter((t) => t.includes("Auch der neue Versuch hat nicht geklappt:"))).toHaveLength(1);
    expect(c.filter((t) => t.includes("Auch der neue Versuch bei"))).toHaveLength(1);
    expect(s.filter((t) => !t.includes("Auch der neue Versuch"))).toHaveLength(1);
  });
});

describe("hat gezahlt", () => {
  it("jemals erfolgreich abgebucht (Spieler oder Zahler), auch wenn später erstattet; offene, fehlgeschlagene und fremde nicht", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    const zahler = await addPlayer(m.match.id, m.home.id);
    const offen = await addPlayer(m.match.id, m.home.id);
    const fehl = await addPlayer(m.match.id, m.away.id);
    const nichts = await addPlayer(m.match.id, m.away.id);
    const zeile = (userId: string, status: "succeeded" | "pending" | "failed", n: string) => ({ matchId: m.match.id, userId, amountCents: 800, status, idempotencyKey: `hg-${m.match.id}-${n}` });
    await db.insert(paymentCharges).values([zeile(zahler.id, "succeeded", "a"), zeile(offen.id, "pending", "b"), zeile(fehl.id, "failed", "c")]);
    expect(await hatJeGezahlt(db, m.match.id, zahler.id)).toBe(true);
    expect(await hatJeGezahlt(db, m.match.id, offen.id)).toBe(false);
    expect(await hatJeGezahlt(db, m.match.id, fehl.id)).toBe(false);
    expect(await hatJeGezahlt(db, m.match.id, nichts.id)).toBe(false);
    const alle = await jeGezahltIds(db, m.match.id);
    expect([...alle]).toEqual([zahler.id]);

    // Übernahme: die Zeile gehört dem Platzinhaber, bezahlt hat der Zahler (payer_user_id)
    const platz = await addPlayer(m.match.id, m.home.id);
    const uebernehmer = await addPlayer(m.match.id, m.home.id);
    await db.insert(paymentCharges).values({ ...zeile(platz.id, "succeeded", "d"), payerUserId: uebernehmer.id });
    expect(await hatJeGezahlt(db, m.match.id, platz.id)).toBe(true);
    expect(await hatJeGezahlt(db, m.match.id, uebernehmer.id)).toBe(true);
    expect(new Set(await jeGezahltIds(db, m.match.id))).toEqual(new Set([zahler.id, platz.id, uebernehmer.id]));
  });
});
