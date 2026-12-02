import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, notifications, paymentCharges, paymentProfiles, paymentRefunds, stripeEvents, teamMembers } from "@/db/schema";
import { ledgerEntries, venues } from "@/db/schema-finance";
import { trialBalance } from "@/server/ledger";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { runTournamentCharges } from "@/server/payments/tournament-charge";
import { runTournamentRefunds } from "@/server/payments/tournament-refund";
import { handleStripeWebhook } from "@/server/payments/webhook";
import { setSetting } from "@/server/settings";
import { cancelTournamentsAfterWindow, createTournament, joinAsPlayer, registerTeam, setOrganizer, setPaidReady, setRosterComplete } from "@/server/tournaments";
import { cleanup, makeTeam, makeUser, tokenOf } from "./helpers";
import { fuelleTeam } from "./helpers-team";

// 012: wie card-refund-late-failed.test.ts, für Turnier-Erstattungen (eigener Buchungsweg applyTournamentRefund).

let provider: FakeProvider;
let hall = "";
let owner: { id: string };
beforeAll(async () => {
  await setSetting(null, "payments_enabled", true);
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_tlf_%"));
  const [v] = await db.insert(venues).values({ name: `E2E Halle TLF ${Date.now()}`, city: "Essen", isPartner: true, active: true }).returning();
  hall = v.id;
  owner = await makeUser("tlfown", "owner");
});
beforeEach(async () => {
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
  await setSetting(null, "card_payments_enabled", true);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_tlf_%"));
  await cleanup();
});

const DAY = 86_400_000;
let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

/** Turnier mit 4 Teams; eine Abbuchung wird abgelehnt, nach dem Fenster Absage: alle erfolgreichen Abbuchungen sind erstattet. */
async function erstattet(offen = false) {
  const T0 = Date.now();
  const org = await makeUser("org");
  const admin = await makeUser("tadmin", "admin");
  await setOrganizer(admin.id, org.id, true);
  const t = await createTournament(org.id, { name: "Spaet-Cup", city: "Essen", startsAt: new Date(T0 + 5 * DAY), registrationDeadline: new Date(T0 + 3 * DAY), maxTeams: 4, durationMin: 120, hourlyCents: 8000, venueId: hall });
  const captains: string[] = [];
  const spieler: string[] = [];
  for (let i = 0; i < t.maxTeams; i++) {
    const captain = await makeUser("cap");
    const team = await makeTeam(captain.id, "Turnier");
    await fuelleTeam(team.id);
    await registerTeam(captain.id, t.id, team.id, await tokenOf(t.id));
    spieler.push(captain.id);
    for (let k = 1; k < 4; k++) {
      const p = await makeUser("pl");
      await db.insert(teamMembers).values({ teamId: team.id, userId: p.id, role: "player" });
      await joinAsPlayer(p.id, t.id, team.id);
      spieler.push(p.id);
    }
    await setRosterComplete(captain.id, t.id, true);
    captains.push(captain.id);
  }
  for (const id of spieler) await db.insert(paymentProfiles).values({ userId: id, stripeCustomerId: nid("cus_tlf"), paymentMethodId: nid("pm_tlf") });
  for (const c of captains) await setPaidReady(c, t.id);
  const victim = spieler[9];
  if (offen) for (const id of spieler) provider.setRefundOutcome(id, "pending");
  provider.setChargeOutcome(victim, "declined");
  await runTournamentCharges(t.id, new Date(T0 + 3.5 * DAY));
  await db.update(paymentCharges).set({ graceUntil: new Date(Date.now() - 3_600_000) }).where(and(eq(paymentCharges.tournamentId, t.id), eq(paymentCharges.userId, victim)));
  await cancelTournamentsAfterWindow();
  await runTournamentRefunds();
  const [row] = await db.select().from(paymentRefunds).where(and(eq(paymentRefunds.tournamentId, t.id), eq(paymentRefunds.status, offen ? "pending" : "succeeded")));
  const [charge] = await db.select().from(paymentCharges).where(eq(paymentCharges.id, row.chargeId));
  return { tid: t.id, row, charge };
}
type E = Awaited<ReturnType<typeof erstattet>>;

async function stripeMeldet(e: E, status: "succeeded" | "failed", created?: number) {
  const ev = provider.signEvent({
    id: nid("evt_tlf"),
    type: status === "failed" ? "refund.failed" : "refund.updated",
    created,
    object: { id: e.row.refundId, amount: e.row.amountCents, currency: "eur", status, failure_reason: status === "failed" ? "expired_or_canceled_card" : undefined, payment_intent: e.charge.paymentIntentId, metadata: { tournamentId: e.tid, userId: e.row.userId, chargeId: e.row.chargeId } },
  });
  expect((await handleStripeWebhook(ev.rawBody, ev.signature)).status).toBe(200);
}

const zeile = async (e: E) => (await db.select().from(paymentRefunds).where(eq(paymentRefunds.id, e.row.id)))[0];
const buchungen = (e: E) => db.select().from(ledgerEntries).where(eq(ledgerEntries.tournamentId, e.tid));
const saldo = async (e: E, konto: string) => (await buchungen(e)).reduce((s, b) => s + (b.creditAccount === konto ? b.amountCents : 0) - (b.debitAccount === konto ? b.amountCents : 0), 0);
const meldungen = async () => (await db.select().from(notifications).where(and(eq(notifications.userId, owner.id), eq(notifications.title, "Erstattung nachträglich gescheitert")))).length;

describe("Turnier: spätes refund.failed nach erfolgreicher Erstattung", () => {
  it("Gegenbuchung, Zeile failed, Mitteilung an Admin 1; Wiederholung und spätes 'succeeded' ändern nichts", async () => {
    const e = await erstattet();
    const [rueck] = (await buchungen(e)).filter((b) => b.idempotencyKey === `refund:${e.row.refundId}`);
    const konto = rueck.debitAccount;
    const [vorKonto, vorClearing, vorMeldungen] = [await saldo(e, konto), await saldo(e, "clearing"), await meldungen()];

    await stripeMeldet(e, "failed");

    expect(await zeile(e)).toMatchObject({ status: "failed", failureCode: "expired_or_canceled_card", refundId: e.row.refundId });
    expect((await buchungen(e)).filter((b) => b.reversesEntryId === rueck.id)).toHaveLength(1);
    expect(await saldo(e, konto)).toBe(vorKonto + e.row.amountCents);
    expect(await saldo(e, "clearing")).toBe(vorClearing - e.row.amountCents);
    expect((await trialBalance()).balanced).toBe(true);
    expect(await meldungen()).toBe(vorMeldungen + 1);
    expect(await db.select().from(auditLog).where(and(eq(auditLog.action, "refund.failed_after_success"), eq(auditLog.entityId, e.tid)))).toHaveLength(1);

    const stand = (await buchungen(e)).length;
    await stripeMeldet(e, "failed");
    await stripeMeldet(e, "succeeded");
    expect((await zeile(e)).status).toBe("failed");
    expect(await buchungen(e)).toHaveLength(stand);
    expect(await meldungen()).toBe(vorMeldungen + 1);
  });

  it("umgekehrte Reihenfolge: 'failed' vor dem älteren 'succeeded': nie als erstattet gebucht", async () => {
    const e = await erstattet(true);
    const stand = (await buchungen(e)).length;
    await stripeMeldet(e, "failed", 2000);
    await stripeMeldet(e, "succeeded", 1000);
    expect(await zeile(e)).toMatchObject({ status: "failed", failureCode: "expired_or_canceled_card" });
    expect(await buchungen(e)).toHaveLength(stand);
  });
});
