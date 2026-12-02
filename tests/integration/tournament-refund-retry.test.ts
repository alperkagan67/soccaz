import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, paymentCharges, paymentProfiles, paymentRefunds, stripeEvents, teamMembers } from "@/db/schema";
import { ledgerEntries, venues } from "@/db/schema-finance";
import { trialBalance } from "@/server/ledger";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { runTournamentCharges } from "@/server/payments/tournament-charge";
import { createHash } from "node:crypto";
import { handleStripeWebhook } from "@/server/payments/webhook";
import { retryFailedRefund, writeOffFailedRefund, nextRetryKey, listTournamentsWithFailedRefunds, listFailedRefundsOfTournament, listHandledRefundsOfTournament } from "@/server/payments/refund";
import { runTournamentRefunds } from "@/server/payments/tournament-refund";
import { getRefundAlerts } from "@/server/finance";
import { setSetting } from "@/server/settings";
import { cancelTournamentsAfterWindow, createTournament, joinAsPlayer, registerTeam, setOrganizer, setPaidReady, setRosterComplete } from "@/server/tournaments";
import { cleanup, makeTeam, makeUser, tokenOf } from "./helpers";
import { fuelleTeam } from "./helpers-team";

// 012: gescheiterte Turnier-Erstattung: Admin 1 versucht neu oder schließt mit Pflichtgrund ab (refund.ts, gemeinsam mit den Spiel-Erstattungen).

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
/** Turnier abgesagt; die Erstattung des ersten Spielers scheitert (`ausgang`), die übrigen gelingen. */
async function gescheitert(ausgang: "failed" | "disputed" = "failed") {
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
  provider.setRefundOutcome(spieler[0], ausgang);
  provider.setChargeOutcome(victim, "declined");
  await runTournamentCharges(t.id, new Date(T0 + 3.5 * DAY));
  await db.update(paymentCharges).set({ graceUntil: new Date(Date.now() - 3_600_000) }).where(and(eq(paymentCharges.tournamentId, t.id), eq(paymentCharges.userId, victim)));
  await cancelTournamentsAfterWindow();
  await runTournamentRefunds();
  const [row] = await db.select().from(paymentRefunds).where(and(eq(paymentRefunds.tournamentId, t.id), eq(paymentRefunds.status, "failed")));
  const [charge] = await db.select().from(paymentCharges).where(eq(paymentCharges.id, row.chargeId));
  return { tid: t.id, row, charge };
}
type E = Awaited<ReturnType<typeof gescheitert>>;

const zeile = async (e: E) => (await db.select().from(paymentRefunds).where(eq(paymentRefunds.id, e.row.id)))[0];
const buchungen = (e: E) => db.select().from(ledgerEntries).where(eq(ledgerEntries.tournamentId, e.tid));
const sendeAufrufe = () => provider.calls.filter((c) => c.method === "createRefund");
const auditVon = (e: E, action: string) => db.select().from(auditLog).where(and(eq(auditLog.entityId, e.tid), eq(auditLog.action, action)));

describe("Turnier: gescheiterte Erstattung neu versuchen", () => {
  it("nur Admin 1: Admin 2, Captain und Spieler werden abgelehnt, nichts ändert sich", async () => {
    const e = await gescheitert();
    const zwei = await makeUser("tre2", "admin");
    for (const wer of [zwei.id, e.row.userId]) await expect(retryFailedRefund(wer, e.row.id)).rejects.toThrow(/Nur Admin 1/);
    expect((await zeile(e)).status).toBe("failed");
  });

  it("Admin 1: neuer Idempotenzschlüssel, Stripe sendet erneut, Zeile succeeded, Hauptbuch ausgeglichen, Audit am Turnier ohne Personendaten", async () => {
    const e = await gescheitert();
    const alterSchluessel = e.row.idempotencyKey;
    provider.setRefundOutcome(e.row.userId, "succeeded");
    await retryFailedRefund(owner.id, e.row.id);
    const neu = await zeile(e);
    expect(neu.status).toBe("succeeded");
    expect(neu.idempotencyKey).toBe(nextRetryKey(alterSchluessel));
    // Rückmeldung: die Zeile steht unter "zuletzt bearbeitet" (erstattet), nicht mehr in der Liste offener Fälle; Zahlungsdatum ist gesetzt
    expect((await listHandledRefundsOfTournament(e.tid)).map((h) => ({ id: h.id, art: h.art }))).toEqual([{ id: e.row.id, art: "erstattet" }]);
    expect((await listFailedRefundsOfTournament(e.tid)).filter((r) => r.id === e.row.id)).toHaveLength(0);
    expect(sendeAufrufe().filter((c) => (c.args as { idempotencyKey: string }).idempotencyKey === neu.idempotencyKey)).toHaveLength(1);
    expect((await buchungen(e)).filter((b) => b.kind === "refund" && b.idempotencyKey === `refund:${neu.refundId}`)).toHaveLength(1);
    expect((await trialBalance()).balanced).toBe(true);
    const [eintrag] = await auditVon(e, "refund.retry");
    expect(eintrag.actorId).toBe(owner.id);
    expect(JSON.stringify(eintrag.after)).not.toMatch(/@|name/i);
    expect((await getRefundAlerts()).failedRefunds.some((x) => x.id === e.row.id)).toBe(false);
  });

  it("wieder abgelehnt: Fehler mit Code, Alarm bleibt", async () => {
    const e = await gescheitert();
    await expect(retryFailedRefund(owner.id, e.row.id)).rejects.toThrow(/wieder abgelehnt/);
    expect((await zeile(e)).status).toBe("failed");
    expect((await getRefundAlerts()).failedRefunds.some((x) => x.id === e.row.id)).toBe(true);
  });

  it("Doppelklick: zwei gleichzeitige Neuversuche senden genau einmal, der zweite wird abgewiesen", async () => {
    const e = await gescheitert();
    provider.setRefundOutcome(e.row.userId, "pending"); // Stripe nimmt an, Ergebnis kommt später
    const vorher = sendeAufrufe().length;
    const r = await Promise.allSettled([retryFailedRefund(owner.id, e.row.id), retryFailedRefund(owner.id, e.row.id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.filter((x) => x.status === "rejected")).toHaveLength(1);
    expect(sendeAufrufe().length - vorher).toBe(1);
    expect((await zeile(e)).status).toBe("pending");
  });

  it("bei Zahlungsstreit (charge_disputed) ist kein Neuversuch möglich", async () => {
    const e = await gescheitert("disputed");
    expect((await zeile(e)).failureCode).toBe("charge_disputed");
    const vorher = sendeAufrufe().length;
    await expect(retryFailedRefund(owner.id, e.row.id)).rejects.toThrow(/Zahlungsstreit/);
    expect(sendeAufrufe().length).toBe(vorher);
  });
});

/** Ereignis von Stripe zu einer Erstattung (alter oder neuer Versuch) dieser Zeile. */
async function melde(e: E, refundId: string, status: "succeeded" | "failed" | "pending", created?: number) {
  const ev = provider.signEvent({
    id: nid("evt_trt"),
    type: status === "failed" ? "refund.failed" : "refund.updated",
    created,
    object: { id: refundId, amount: e.row.amountCents, currency: "eur", status, failure_reason: status === "failed" ? "expired_or_canceled_card" : undefined, payment_intent: e.charge.paymentIntentId, metadata: { tournamentId: e.tid, userId: e.row.userId, chargeId: e.row.chargeId } },
  });
  expect((await handleStripeWebhook(ev.rawBody, ev.signature)).status).toBe(200);
}
const retryRefundId = (key: string) => "re_fake_" + createHash("sha256").update(nextRetryKey(key)).digest("hex").slice(0, 16);

describe("Turnier: Ereignisse eines früheren Versuchs nach einem Neuversuch (wie im Spielzweig)", () => {
  it("spätes refund.failed der alten Erstattung A setzt die Zeile des Neuversuchs nicht zurück; der Erfolg von B wird gebucht", async () => {
    const e = await gescheitert();
    const altId = e.row.refundId as string;
    provider.setRefundOutcome(e.row.userId, "error"); // Ergebnis des Neuversuchs unbekannt: Zeile pending, refund_id leer
    await retryFailedRefund(owner.id, e.row.id);
    const mitte = await zeile(e);
    expect(mitte).toMatchObject({ status: "pending", refundId: null });
    await melde(e, altId, "failed"); // spät oder wiederholt zugestellt
    expect(await zeile(e)).toMatchObject({ status: "pending", refundId: null });
    await melde(e, retryRefundId(e.row.idempotencyKey), "succeeded");
    const nach = await zeile(e);
    expect(nach).toMatchObject({ status: "succeeded", refundId: retryRefundId(e.row.idempotencyKey) });
    expect((await buchungen(e)).filter((b) => b.kind === "refund" && b.idempotencyKey === `refund:${nach.refundId}`)).toHaveLength(1);
    expect((await trialBalance()).balanced).toBe(true);
    expect((await getRefundAlerts()).failedRefunds.some((x) => x.id === e.row.id)).toBe(false);
  });

  it("A nachträglich erfolgreich, B ebenfalls: nie zwei Buchungen, aber beide Hinweise für Admin 1", async () => {
    const e = await gescheitert();
    const altId = e.row.refundId as string;
    provider.setRefundOutcome(e.row.userId, "pending"); // B nimmt Stripe an
    await retryFailedRefund(owner.id, e.row.id);
    await melde(e, altId, "succeeded"); // A war doch durch: gebucht (das Geld ist raus), Hinweis
    expect(await zeile(e)).toMatchObject({ status: "succeeded", refundId: altId });
    expect(await auditVon(e, "refund.late_success_old_attempt")).toHaveLength(1);
    await melde(e, retryRefundId(e.row.idempotencyKey), "succeeded"); // B zusätzlich: keine zweite Buchung, Hinweis auf mögliche Doppelerstattung
    const erstattungen = (await buchungen(e)).filter((b) => b.kind === "refund" && b.amountCents === e.row.amountCents && b.idempotencyKey.startsWith("refund:re_"));
    expect(erstattungen.filter((b) => b.idempotencyKey === `refund:${altId}`)).toHaveLength(1);
    expect(erstattungen.filter((b) => b.idempotencyKey === `refund:${retryRefundId(e.row.idempotencyKey)}`)).toHaveLength(0);
    expect(await auditVon(e, "refund.duplicate_success")).toHaveLength(1);
    await melde(e, retryRefundId(e.row.idempotencyKey), "succeeded"); // Wiederholung: kein weiterer Hinweis
    expect(await auditVon(e, "refund.duplicate_success")).toHaveLength(1);
    expect((await trialBalance()).balanced).toBe(true);
  });

  it("ein spätes failed der alten Erstattung hebt das Abschließen nicht auf", async () => {
    const e = await gescheitert();
    await writeOffFailedRefund(owner.id, e.row.id, "außerhalb erstattet");
    expect((await listHandledRefundsOfTournament(e.tid)).map((h) => h.art)).toEqual(["abgeschlossen"]);
    await melde(e, e.row.refundId as string, "failed");
    expect(await zeile(e)).toMatchObject({ status: "failed", failureCode: "written_off" });
  });
});

describe("Turnier: gescheiterte Erstattung mit Begründung abschließen", () => {
  it("die Zeile gehört zum Turnier: falsche Turnier-ID oder keine UUID wird abgewiesen, nichts ändert sich", async () => {
    const e = await gescheitert();
    const [anderes] = await db.select().from(paymentRefunds).where(and(eq(paymentRefunds.tournamentId, e.tid), eq(paymentRefunds.status, "succeeded")));
    await expect(retryFailedRefund(owner.id, "keine-uuid")).rejects.toThrow(/nicht gefunden/);
    await expect(retryFailedRefund(owner.id, e.row.id, { tournamentId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(/nicht gefunden/);
    await expect(writeOffFailedRefund(owner.id, e.row.id, "geklärt", { tournamentId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(/nicht gefunden/);
    expect(anderes.id).not.toBe(e.row.id);
    expect((await zeile(e)).status).toBe("failed");
  });

  it("Pflichtgrund, nur Admin 1, setzt die Marke, Alarm entfällt, Audit mit Grund; zweites Abschließen und Neuversuch danach abgelehnt", async () => {
    const e = await gescheitert();
    const zwei = await makeUser("tre2", "admin");
    await expect(writeOffFailedRefund(zwei.id, e.row.id, "außerhalb erstattet")).rejects.toThrow(/Nur Admin 1/);
    await expect(writeOffFailedRefund(owner.id, e.row.id, "  x ")).rejects.toThrow(/Grund/);
    const buchungenVorher = (await buchungen(e)).length;
    const aufrufeVorher = sendeAufrufe().length;
    await writeOffFailedRefund(owner.id, e.row.id, "außerhalb erstattet");
    expect(await zeile(e)).toMatchObject({ status: "failed", failureCode: "written_off" });
    expect((await getRefundAlerts()).failedRefunds.some((x) => x.id === e.row.id)).toBe(false);
    const [eintrag] = await auditVon(e, "refund.written_off");
    expect(eintrag.actorId).toBe(owner.id);
    expect(eintrag.after).toMatchObject({ reasonLength: "außerhalb erstattet".length, amountCents: e.row.amountCents });
    expect(JSON.stringify(eintrag.after)).not.toContain("außerhalb"); // im Protokoll nur Hash und Länge
    expect((await zeile(e)).reason).toContain("außerhalb erstattet"); // Klartext nur am Erstattungsdatensatz
    await expect(writeOffFailedRefund(owner.id, e.row.id, "nochmal")).rejects.toThrow(/abgeschrieben/);
    await expect(retryFailedRefund(owner.id, e.row.id)).rejects.toThrow(/abgeschrieben/);
    // Abschließen bewegt kein Geld: keine neue Hauptbuchzeile, kein neuer Stripe-Aufruf
    expect(await buchungen(e)).toHaveLength(buchungenVorher);
    expect(sendeAufrufe().length).toBe(aufrufeVorher);
  });

  it("die Listen für Seite und Übersicht nennen nur offene Fälle des Turniers", async () => {
    const e = await gescheitert();
    expect((await listFailedRefundsOfTournament(e.tid)).map((x) => x.id)).toEqual([e.row.id]);
    expect((await listTournamentsWithFailedRefunds()).some((t) => t.id === e.tid)).toBe(true);
    await writeOffFailedRefund(owner.id, e.row.id, "geklärt");
    expect(await listFailedRefundsOfTournament(e.tid)).toEqual([]);
    expect((await listTournamentsWithFailedRefunds()).some((t) => t.id === e.tid)).toBe(false);
  });
});
