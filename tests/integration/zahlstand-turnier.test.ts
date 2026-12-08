import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, notifications, paymentCharges, paymentProfiles, paymentRefunds } from "@/db/schema";
import { tournaments } from "@/db/schema-league";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { listZahlstandUnbekannt, zahlstandErneutAbfragen } from "@/server/payments/state-unknown-admin";
import { fragGemeldeteTurniereNach, reconcileTournamentIntents } from "@/server/payments/tournament-charge";
import { setSetting } from "@/server/settings";
import { cancelTournamentsAfterWindow } from "@/server/tournaments";
import { cleanup, makeUser, ownerUser } from "./helpers";

// Turnier-Abbuchung, deren Stand nicht abfragbar ist oder deren Erfolg die Verbuchung ablehnt: gemeldet und in der Admin-Liste, fürs Geld wird nichts getan.
let provider: FakeProvider;
beforeEach(() => {
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  setPaymentProviderForTests(null);
});
let org = "";
beforeAll(async () => {
  org = (await makeUser("ztorg")).id;
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", true);
});
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
}); // entfernt auch die Turniere des Test-Veranstalters samt Zahlzeilen

/** Turnier in der Zahlungsphase mit einer gescheiterten Abbuchung. */
async function gescheitert(startInMs = 5 * 86_400_000) {
  const u = await makeUser("ztz");
  const startsAt = new Date(Date.now() + startInMs);
  const [t] = await db.insert(tournaments).values({ organizerId: org, name: `ZT Cup ${u.id.slice(0, 8)}`, city: "E2E-ZT", startsOn: startsAt.toISOString().slice(0, 10), startsAt, format: "knockout", maxTeams: 4, status: "payment" }).returning();
  const customerId = `cus_zt_${u.id.slice(0, 8)}`;
  await db.insert(paymentProfiles).values({ userId: u.id, stripeCustomerId: customerId, paymentMethodId: "pm_zt" });
  const [row] = await db.insert(paymentCharges).values({ tournamentId: t.id, userId: u.id, amountCents: 900, status: "failed", idempotencyKey: `zt:${t.id}`, paymentIntentId: `pi_zt_${t.id.slice(0, 8)}`, graceUntil: new Date(Date.now() + 3_600_000) }).returning();
  return { t, u, row, customerId };
}
type G = Awaited<ReturnType<typeof gescheitert>>;

const kaputt = () => vi.spyOn(provider, "retrievePaymentIntent").mockRejectedValue(new TypeError("geheim pm_4242"));
const intent = (g: G, status: string, customerId = g.customerId) =>
  vi.spyOn(provider, "retrievePaymentIntent").mockResolvedValue({ id: g.row.paymentIntentId, status, amountCents: 900, currency: "eur", customerId, failureCode: null } as never);
const kandidat = (g: G) => ({ id: g.row.id, tournamentId: g.t.id, userId: g.u.id, attempt: 1, amountCents: 900, currentPi: g.row.paymentIntentId });
const eintrag = async (g: G) => (await listZahlstandUnbekannt()).find((e) => e.id === g.t.id);
const audits = (g: G) => db.select().from(auditLog).where(and(eq(auditLog.action, "charge.state_unknown"), eq(auditLog.entityId, g.t.id)));
const mitteilungen = async (userId: string, g: G) => (await db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "system.critical")))).filter((n) => n.body.includes(g.t.name));
const geldAufrufe = () => provider.calls.filter((c) => ["createPaymentIntent", "createRefund", "cancelPaymentIntent"].includes(c.method));

describe("Turnier: Zahlstand ungeklärt", () => {
  it("werfende Abfrage: 'unknown', ein Protokoll und eine Mitteilung, Eintrag in der Liste, kein Geldaufruf", async () => {
    const boss = await ownerUser("ztadm");
    const g = await gescheitert();
    kaputt();
    for (let i = 0; i < 2; i++) expect(await reconcileTournamentIntents(kandidat(g))).toBe("unknown");
    expect(await audits(g)).toHaveLength(1);
    expect(await mitteilungen(boss.id, g)).toHaveLength(1);
    expect(await eintrag(g)).toMatchObject({ entity: "tournament" });
    expect(geldAufrufe()).toHaveLength(0);
  });

  it("abgelehnte Verbuchung (fremder Kunde): 'abweichung', Zeile bleibt, Eintrag da", async () => {
    const g = await gescheitert();
    intent(g, "succeeded", "cus_fremd");
    expect(await reconcileTournamentIntents(kandidat(g))).toBe("abweichung");
    expect((await db.select().from(paymentCharges).where(eq(paymentCharges.id, g.row.id)))[0].status).toBe("failed");
    expect(await eintrag(g)).toBeDefined();
  });

  it("Knopf: offener Versuch bleibt unangetastet; vor dem Start verschwindet der Eintrag, nach dem Start bleibt er", async () => {
    const boss = await ownerUser("ztadm");
    const g = await gescheitert();
    const spy = kaputt();
    await reconcileTournamentIntents(kandidat(g));
    spy.mockRestore();
    intent(g, "requires_payment_method");
    expect(await zahlstandErneutAbfragen(boss.id, g.t.id, "tournament")).toBe("open");
    expect(geldAufrufe()).toHaveLength(0);
    expect(await eintrag(g)).toBeUndefined();
    await db.update(tournaments).set({ startsAt: new Date(Date.now() - 3_600_000) }).where(eq(tournaments.id, g.t.id));
    expect((await eintrag(g))?.abgleich?.ergebnis).toBe("open");
  });

  it("Knopf: gefundener Erfolg wird verbucht, der Eintrag verschwindet; ohne Meldung keine Abfrage", async () => {
    const boss = await ownerUser("ztadm");
    const ohne = await gescheitert();
    await expect(zahlstandErneutAbfragen(boss.id, ohne.t.id, "tournament")).rejects.toThrow("nicht mehr offen");
    const g = await gescheitert();
    const spy = kaputt();
    await reconcileTournamentIntents(kandidat(g));
    spy.mockRestore();
    intent(g, "succeeded");
    expect(await zahlstandErneutAbfragen(boss.id, g.t.id, "tournament")).toBe("booked");
    expect(await eintrag(g)).toBeUndefined();
    expect(geldAufrufe()).toHaveLength(0);
  });
});

/** Wie gescheitert(), aber das Nachzahlfenster ist abgelaufen (Kartenproblem): der Absage-Job ist zuständig. */
async function abgelaufen(startInMs?: number) {
  const g = await gescheitert(startInMs);
  await db.update(paymentCharges).set({ graceUntil: new Date(Date.now() - 60_000), failureCode: "card_declined" }).where(eq(paymentCharges.id, g.row.id));
  return g;
}
const status = async (g: G) => (await db.select().from(tournaments).where(eq(tournaments.id, g.t.id)))[0].status;
const erstattungen = (g: G) => db.select().from(paymentRefunds).where(eq(paymentRefunds.tournamentId, g.t.id));
const abStart = (g: G) => db.update(tournaments).set({ startsAt: new Date(Date.now() - 3_600_000) }).where(eq(tournaments.id, g.t.id));

describe("Turnier: Absage-Job prüft den Zahlstand", () => {
  it("nicht abfragbar: keine Absage, keine Erstattung, kein Geldaufruf, Eintrag in der Liste", async () => {
    const g = await abgelaufen();
    kaputt();
    for (let i = 0; i < 2; i++) await cancelTournamentsAfterWindow();
    expect(await status(g)).toBe("payment");
    expect(await erstattungen(g)).toHaveLength(0);
    expect(geldAufrufe()).toHaveLength(0);
    expect(await eintrag(g)).toBeDefined();
  });

  it("Gegenfall: eindeutig nicht bezahlt wird abgesagt, auch nach einer früheren Meldung", async () => {
    const g = await abgelaufen();
    const spy = kaputt();
    await cancelTournamentsAfterWindow();
    spy.mockRestore();
    intent(g, "requires_payment_method");
    await cancelTournamentsAfterWindow();
    expect(await status(g)).toBe("cancelled");
    expect(await eintrag(g)).toBeUndefined();
  });

  it("Erfolg, der nicht zur Zeile passt: keine Absage", async () => {
    const g = await abgelaufen();
    intent(g, "succeeded", "cus_fremd");
    await cancelTournamentsAfterWindow();
    expect(await status(g)).toBe("payment");
    expect(await erstattungen(g)).toHaveLength(0);
  });

  it("passender Erfolg: verbucht statt abgesagt", async () => {
    const g = await abgelaufen();
    intent(g, "succeeded");
    await cancelTournamentsAfterWindow();
    expect(await status(g)).not.toBe("cancelled");
    expect((await db.select().from(paymentCharges).where(eq(paymentCharges.id, g.row.id)))[0].status).toBe("succeeded");
    expect(await erstattungen(g)).toHaveLength(0);
  });

  it("ab dem Start entscheidet bei gemeldetem Stand der Admin: keine automatische Absage", async () => {
    const g = await abgelaufen();
    const spy = kaputt();
    await cancelTournamentsAfterWindow();
    spy.mockRestore();
    await abStart(g);
    intent(g, "requires_payment_method");
    await cancelTournamentsAfterWindow();
    expect(await status(g)).toBe("payment");
    expect(await eintrag(g)).toBeDefined();
  });

  it("Job fragt gemeldete Turniere vor dem Start erneut: geklärt 'nicht bezahlt' schließt den Eintrag, ohne etwas abzubrechen", async () => {
    const g = await gescheitert();
    const spy = kaputt();
    await reconcileTournamentIntents(kandidat(g));
    await fragGemeldeteTurniereNach();
    expect(await eintrag(g)).toBeDefined();
    spy.mockRestore();
    intent(g, "requires_payment_method");
    await fragGemeldeteTurniereNach();
    expect(await eintrag(g)).toBeUndefined();
    expect(geldAufrufe()).toHaveLength(0);
  });
});
