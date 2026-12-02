import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, matches, paymentCharges, paymentProfiles, paymentRefunds, stripeEvents } from "@/db/schema";
import { ledgerEntries } from "@/db/schema-finance";
import { trialBalance } from "@/server/ledger";
import { runCharges } from "@/server/payments/charge-run";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { adminCancelMatch, getCancelState } from "@/server/payments/refund";
import { setSetting } from "@/server/settings";
import { listAllMatches } from "@/server/admin";
import { cancelMatch } from "@/server/lobby";
import { addPlayer, cleanup, makeMatch, makeUser, ownerUser, reloadMatch, SHARE_ACCOUNT } from "./helpers";

// 012 AC-21, P-B: Absage eines Spiels mit Abbuchungen durch Admin 1 (Oberfläche /admin/finanzen/spiel/<id>): nur Admin 1, Pflichtgrund, Erstattung auf die Karten, Protokoll mit Grund.

let provider: FakeProvider;
beforeAll(async () => {
  await db.delete(stripeEvents).where(like(stripeEvents.eventId, "evt_acm_%"));
});
beforeEach(async () => {
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
  await setSetting(null, "card_payments_enabled", true);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await cleanup();
});

let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

/** Kartenspiel mit vier Spielern, abgebucht (1000 Cent je Platz). */
async function abgebucht() {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 4000, costCents: 4000 });
  const all = [m.adminA, m.adminB];
  while (all.length < 4) all.push(await addPlayer(m.match.id, all.length % 2 === 0 ? m.home.id : m.away.id));
  for (const p of all) await db.insert(paymentProfiles).values({ userId: p.id, stripeCustomerId: nid("cus_acm"), paymentMethodId: nid("pm_acm") });
  await db.update(matchParticipants).set({ cardStatus: "card_ready" }).where(eq(matchParticipants.matchId, m.match.id));
  await db.update(matches).set({ homeFinalAt: new Date(), awayFinalAt: new Date(), finalShareCents: 1000, status: "confirmed" }).where(eq(matches.id, m.match.id));
  provider.setFee("*", 30);
  await runCharges(m.match.id);
  const charges = await db.select().from(paymentCharges).where(eq(paymentCharges.matchId, m.match.id));
  expect(charges.every((c) => c.status === "succeeded")).toBe(true);
  return { ...m, all, charges };
}
const status = async (matchId: string) => (await reloadMatch(matchId)).status;
const refunds = (matchId: string) => db.select().from(paymentRefunds).where(eq(paymentRefunds.matchId, matchId));

describe("Admin-Spieleliste und Absage-Meldung", () => {
  it("listAllMatches nennt je Spiel Zahl und Summe der Abbuchungen; ein Spiel ohne Abbuchung steht bei 0", async () => {
    const g = await abgebucht();
    const leer = await makeMatch({ hoursAhead: 72, priceCents: 4000, costCents: 4000 });
    const { rows } = await listAllMatches({ q: g.home.name, mitZahlungen: true });
    expect(rows.find((r) => r.id === g.match.id)).toMatchObject({ payers: 4, paidCents: 4000 });
    const { rows: leere } = await listAllMatches({ q: leer.home.name, mitZahlungen: true });
    expect(leere.find((r) => r.id === leer.match.id)).toMatchObject({ payers: 0, paidCents: 0 });
  });

  it("ohne Finanzen-Berechtigung (Admin 2) liefert die Liste keine Zahlen: Zahlungsstatus ist null", async () => {
    const g = await abgebucht();
    const { rows } = await listAllMatches({ q: g.home.name });
    expect(rows.find((r) => r.id === g.match.id)).toMatchObject({ payers: null, paidCents: null });
  });

  it("der Captain bekommt nach der Abbuchung einen klaren Satz mit dem Weg über Admin 1 (kein Verweis auf den Support)", async () => {
    const g = await abgebucht();
    await expect(cancelMatch(g.adminA.id, g.match.id, "Absage")).rejects.toThrow(/nur noch der Inhaber.*Finanzen/);
    await expect(cancelMatch(g.adminA.id, g.match.id, "Absage")).rejects.not.toThrow(/Support/);
    expect(await status(g.match.id)).toBe("confirmed");
  });
});

describe("Absage mit Abbuchungen: nur Admin 1", () => {
  it("ein schon abgesagtes oder nicht offenes Spiel meldet einen Fehler statt ok", async () => {
    const g = await abgebucht();
    const owner = await ownerUser("acmown");
    await adminCancelMatch(owner.id, g.match.id, "Halle fällt aus");
    await expect(adminCancelMatch(owner.id, g.match.id, "nochmal")).rejects.toThrow(/nicht mehr offen|schon abgesagt/);
  });

  it("Admin 2 (Rolle admin ohne Owner), Captain und Spieler werden abgelehnt; nichts ändert sich", async () => {
    const g = await abgebucht();
    const zwei = await makeUser("acmzwei", "admin");
    for (const wer of [zwei, g.adminA, g.all[3]]) await expect(adminCancelMatch(wer.id, g.match.id, "Halle fällt aus")).rejects.toThrow(/Nur Admin 1/);
    expect(await status(g.match.id)).toBe("confirmed");
    expect(await refunds(g.match.id)).toHaveLength(0);
    expect((await getCancelState(g.match.id)).requested).toBe(false);
  });

  it("Grund ist Pflicht: zu kurz und zu lang werden abgelehnt", async () => {
    const g = await abgebucht();
    const owner = await ownerUser("acmown");
    await expect(adminCancelMatch(owner.id, g.match.id, "  x ")).rejects.toThrow(/Grund/);
    await expect(adminCancelMatch(owner.id, g.match.id, "g".repeat(201))).rejects.toThrow(/200/);
    expect(await status(g.match.id)).toBe("confirmed");
  });

  it("Admin 1 sagt ab: alle Abbuchungen werden erstattet, Hauptbuch ausgeglichen, Protokoll mit Grund und Akteur", async () => {
    const g = await abgebucht();
    const owner = await ownerUser("acmown");
    expect(await adminCancelMatch(owner.id, g.match.id, " Halle fällt aus ")).toEqual({ state: "cancelled" });
    expect(await status(g.match.id)).toBe("cancelled");
    const rueck = await refunds(g.match.id);
    expect(rueck).toHaveLength(4);
    expect(rueck.every((r) => r.status === "succeeded")).toBe(true);
    const buchungen = await db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, g.match.id));
    const netto = buchungen.reduce((s, b) => s + (b.creditAccount === SHARE_ACCOUNT ? b.amountCents : 0) - (b.debitAccount === SHARE_ACCOUNT ? b.amountCents : 0), 0);
    expect(netto).toBe(0);
    expect((await trialBalance()).balanced).toBe(true);
    const [eintrag] = await db.select().from(auditLog).where(and(eq(auditLog.action, "match.cancel_requested"), eq(auditLog.entityId, g.match.id)));
    expect(eintrag.actorId).toBe(owner.id);
    // im Protokoll nur Hash und Länge, kein Klartext; der Klartext steht allein am Spiel
    expect(eintrag.after).toEqual({ reasonSha256: createHash("sha256").update("Halle fällt aus", "utf8").digest("hex"), reasonLength: 15 });
    expect(JSON.stringify(eintrag.after)).not.toContain("Halle");
    expect((await reloadMatch(g.match.id)).cancelReason).toBe("Halle fällt aus");
    expect((await getCancelState(g.match.id)).requested).toBe(true);
    // Liste: nach der Absage steht die zurückgezahlte Summe neben der bezahlten; ohne Finanzen-Berechtigung (Admin 2) null
    const { rows } = await listAllMatches({ q: g.home.name, mitZahlungen: true });
    expect(rows.find((r) => r.id === g.match.id)).toMatchObject({ status: "cancelled", paidCents: 4000, refundedCents: 4000 });
    const { rows: ohne } = await listAllMatches({ q: g.home.name });
    expect(ohne.find((r) => r.id === g.match.id)).toMatchObject({ refundedCents: null });
  });
});
