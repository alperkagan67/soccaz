import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, paymentCharges, paymentProfiles } from "@/db/schema";
import { ledgerEntries } from "@/db/schema-finance";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { setSetting } from "@/server/settings";
import { addPlayer, cleanup, makeMatch } from "./helpers";

// Backlog 734: "Testkarte hinterlegen" in der Lobby legt ein Profil an und bucht im Nachzahlfenster sofort ab. Nur im Fake-Modus.
let currentUserId = "";
vi.mock("@/auth", () => ({ auth: async () => (currentUserId ? { user: { id: currentUserId } } : null), signOut: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { fakeCardReadyAction } = await import("@/server/payments/fake-card-actions");

beforeEach(async () => {
  await setSetting(null, "card_payments_enabled", true);
  await setSetting(null, "payments_enabled", true);
  setPaymentProviderForTests(new FakeProvider());
  process.env.PAYMENTS_FAKE = "1";
});
afterEach(() => {
  setPaymentProviderForTests(null);
  delete process.env.PAYMENTS_FAKE;
});
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

const profileOf = async (userId: string) => (await db.select().from(paymentProfiles).where(eq(paymentProfiles.userId, userId)))[0];
const seat = async (matchId: string, userId: string) => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId))))[0];
async function game() {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
  const me = await addPlayer(m.match.id, m.home.id, "fk");
  await addPlayer(m.match.id, m.away.id, "fk");
  currentUserId = me.id;
  return { ...m, me };
}
/** Platz "failed" mit fehlgeschlagener Abbuchung und laufendem Nachzahlfenster (90 Minuten). */
async function failedSeat(matchId: string, userId: string) {
  await db.update(matchParticipants).set({ cardStatus: "failed" }).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId)));
  await db.insert(paymentCharges).values({ matchId, userId, amountCents: 800, status: "failed", failureCode: "card_declined", graceUntil: new Date(Date.now() + 90 * 60_000), idempotencyKey: `fk734:${matchId}:${userId}` });
}

describe("Testkarte in der Lobby (Fake-Modus)", () => {
  it("legt Profil und Zahlungsmittel pm_fake_<id> an; der Platz ist bereit", async () => {
    const g = await game();
    expect(await profileOf(g.me.id)).toBeUndefined();
    expect(await fakeCardReadyAction(g.match.id)).toEqual({});
    const p = await profileOf(g.me.id);
    expect(p.paymentMethodId).toBe(`pm_fake_${g.me.id}`);
    expect(p.stripeCustomerId).toBe(`cus_fake_${g.me.id}`);
    expect((await seat(g.match.id, g.me.id)).cardStatus).toBe("card_ready");
  });

  it("im Nachzahlfenster: der fehlgeschlagene Platz wird sofort neu abgebucht (genau eine Buchung, dieselbe Abbuchungszeile)", async () => {
    const g = await game();
    await failedSeat(g.match.id, g.me.id);
    const buchungen = (await db.select().from(ledgerEntries)).length;
    const zeilen = (await db.select().from(paymentCharges)).length;
    expect(await fakeCardReadyAction(g.match.id)).toEqual({});
    expect((await seat(g.match.id, g.me.id)).cardStatus).toBe("charged");
    expect((await db.select().from(ledgerEntries)).length).toBe(buchungen + 1);
    expect((await db.select().from(paymentCharges)).length).toBe(zeilen);
  });

  it("ohne Fake-Modus: verweigert, kein Profil, der Platz bleibt unverändert", async () => {
    const g = await game();
    delete process.env.PAYMENTS_FAKE;
    expect(await fakeCardReadyAction(g.match.id)).toEqual({ error: "Nicht verfügbar." });
    expect(await profileOf(g.me.id)).toBeUndefined();
    expect((await seat(g.match.id, g.me.id)).cardStatus).not.toBe("card_ready");
  });

  it("wer im Spiel nicht angemeldet ist, bekommt weder Platz noch Profil", async () => {
    const g = await game();
    const fremd = await addPlayer((await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 })).match.id, g.home.id, "fk2");
    currentUserId = fremd.id;
    const r = await fakeCardReadyAction(g.match.id);
    expect(r.error).toBeTruthy();
    expect(await profileOf(fremd.id)).toBeUndefined();
  });
});
