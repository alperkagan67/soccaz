import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matches, matchParticipants, notifications, paymentCharges, paymentProfiles, paymentRefunds } from "@/db/schema";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { retryChargesInWindow } from "@/server/payments/charge-retry";
import { runSubstitutes } from "@/server/payments/substitute";
import { getAlerts } from "@/server/finance";
import { listZahlstandUnbekannt, meldungNachAbfrage, zahlstandErneutAbfragen } from "@/server/payments/state-unknown-admin";
import { adminCancelMatch } from "@/server/payments/refund";
import { cardPaymentsEnabled, paymentsEnabled, setSetting } from "@/server/settings";
import { addPlayer, cleanup, makeMatch, makeUser, ownerUser, reloadMatch } from "./helpers";

// Zahlstand unbekannt: wirft die Abfrage beim Anbieter, wird nichts abgebucht, abgesagt oder erstattet, aber geloggt, einmal je Spiel gemeldet und in der Admin-Liste geführt.
let provider: FakeProvider;
let vorher = { zahlungen: false, karte: false };
beforeAll(async () => {
  vorher = { zahlungen: await paymentsEnabled(), karte: await cardPaymentsEnabled() };
  await setSetting(null, "payments_enabled", true);
});
beforeEach(async () => {
  await setSetting(null, "card_payments_enabled", true);
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
});
afterEach(() => {
  vi.restoreAllMocks();
  setPaymentProviderForTests(null);
});
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", vorher.karte);
  await setSetting(null, "payments_enabled", vorher.zahlungen);
  await cleanup();
});

let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

const admin1 = () => ownerUser("zsadm"); // es gibt genau einen Admin 1

/** Gescheiterte Abbuchung; Fensterende `fensterMs` ab jetzt. Der PaymentIntent liegt nur beim werfenden/fragenden Anbieter. */
async function gescheitert(fensterMs: number) {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
  const u = await addPlayer(m.match.id, m.home.id, "zs");
  await db.insert(paymentProfiles).values({ userId: u.id, stripeCustomerId: nid("cus_zs"), paymentMethodId: nid("pm_zs") });
  await db.update(matchParticipants).set({ cardStatus: "failed" }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, u.id)));
  const [profil] = await db.select().from(paymentProfiles).where(eq(paymentProfiles.userId, u.id));
  const [row] = await db.insert(paymentCharges).values({ matchId: m.match.id, userId: u.id, amountCents: 800, status: "failed", failureCode: "card_declined", graceUntil: new Date(Date.now() + fensterMs), idempotencyKey: nid("zs"), paymentIntentId: nid("pi_zs") }).returning();
  return { ...m, u, row, customerId: profil.stripeCustomerId };
}
type G = Awaited<ReturnType<typeof gescheitert>>;
const kaputt = () => vi.spyOn(provider, "retrievePaymentIntent").mockRejectedValue(new TypeError("geheim pm_4242 sk_test_x"));
const intent = (status: string, customerId: string | null = null) => vi.spyOn(provider, "retrievePaymentIntent").mockImplementation(async (id) => ({ id, status, amountCents: 800, currency: "eur", customerId, failureCode: null }) as never);
const eintrag = async (g: G) => (await listZahlstandUnbekannt()).find((e) => e.id === g.match.id);
const audits = (g: G, action: string) => db.select().from(auditLog).where(and(eq(auditLog.action, action), eq(auditLog.entityId, g.match.id)));
const mitteilungen = async (userId: string, g: G) => (await db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "system.critical")))).filter((n) => n.body.includes(g.home.name));
const aufrufe = (...namen: string[]) => provider.calls.filter((c) => namen.includes(c.method));
const geldAufrufe = () => aufrufe("createPaymentIntent", "createRefund", "cancelPaymentIntent");

describe("dauerhaft werfende Abfrage", () => {
  it("mehrere Jobläufe: nichts abgebucht, abgesagt oder erstattet; genau ein Protokoll und eine Mitteilung; Log ohne Fehlertext", async () => {
    const boss = await admin1();
    const g = await gescheitert(-60_000);
    kaputt();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 3; i++) await runSubstitutes({ matchId: g.match.id });
    const spiel = await reloadMatch(g.match.id);
    expect(spiel.cancelRequestedAt).toBeNull();
    expect(spiel.status).not.toBe("cancelled");
    expect(await db.select().from(paymentRefunds).where(eq(paymentRefunds.matchId, g.match.id))).toHaveLength(0);
    expect(geldAufrufe()).toHaveLength(0);
    expect(await audits(g, "charge.state_unknown")).toHaveLength(1);
    expect(await mitteilungen(boss.id, g)).toHaveLength(1);
    const text = log.mock.calls.flat().join(" ");
    expect(text).toContain(g.match.id);
    expect(text).toContain("TypeError");
    expect(text).not.toMatch(/geheim|pm_4242|sk_test/);
    expect(await eintrag(g)).toBeDefined();
  });

  it("auch beim Wiederabbuchen: kein neuer Versuch, gemeldet", async () => {
    const g = await gescheitert(3_600_000);
    await db.update(matchParticipants).set({ cardStatus: "card_ready" }).where(and(eq(matchParticipants.matchId, g.match.id), eq(matchParticipants.userId, g.u.id)));
    kaputt();
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await retryChargesInWindow({ matchId: g.match.id })).toBe(0);
    expect(geldAufrufe()).toHaveLength(0);
    expect(await audits(g, "charge.state_unknown")).toHaveLength(1);
  });

  it("Gegenprobe: antwortet der Anbieter, wird am Fensterende abgesagt, ohne Meldung und ohne Eintrag", async () => {
    const g = await gescheitert(-60_000);
    await runSubstitutes({ matchId: g.match.id });
    expect((await reloadMatch(g.match.id)).cancelRequestedAt).not.toBeNull();
    expect(await audits(g, "charge.state_unknown")).toHaveLength(0);
    expect(await eintrag(g)).toBeUndefined();
  });

  it("nach dem Anstoß bleibt der Eintrag; Admin 1 kann absagen, dann verschwindet er", async () => {
    const boss = await admin1();
    const g = await gescheitert(-60_000);
    const spy = kaputt();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await runSubstitutes({ matchId: g.match.id });
    await db.update(matches).set({ startsAt: new Date(Date.now() - 3_600_000) }).where(eq(matches.id, g.match.id));
    expect(await eintrag(g)).toBeDefined();
    spy.mockRestore();
    await adminCancelMatch(boss.id, g.match.id, "Zahlstand geklärt, Absage.");
    expect(await eintrag(g)).toBeUndefined();
  });
});

describe("Erfolg beim Anbieter, den die Verbuchung ablehnt (fremder Kunde)", () => {
  it("Job: nicht als verbucht behandelt, sondern ungeklärt (Log, eine Meldung, Liste), nichts abgesagt oder erstattet", async () => {
    const boss = await admin1();
    const g = await gescheitert(-60_000);
    intent("succeeded", "cus_fremd");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 2; i++) await runSubstitutes({ matchId: g.match.id });
    expect((await reloadMatch(g.match.id)).cancelRequestedAt).toBeNull();
    expect(await db.select().from(paymentRefunds).where(eq(paymentRefunds.matchId, g.match.id))).toHaveLength(0);
    expect(geldAufrufe()).toHaveLength(0);
    expect(await audits(g, "charge.state_unknown")).toHaveLength(1);
    expect(await mitteilungen(boss.id, g)).toHaveLength(1);
    expect(log.mock.calls.flat().join(" ")).toContain("VerbuchungAbgelehnt");
    expect(await eintrag(g)).toBeDefined();
  });

  it("Gegenprobe: passt der Erfolg zur Zeile, wird verbucht, ohne Meldung und Eintrag", async () => {
    const g = await gescheitert(-60_000);
    intent("succeeded", g.customerId);
    await runSubstitutes({ matchId: g.match.id });
    expect((await db.select().from(paymentCharges).where(eq(paymentCharges.id, g.row.id)))[0].status).toBe("succeeded");
    expect(await audits(g, "charge.state_unknown")).toHaveLength(0);
    expect(await eintrag(g)).toBeUndefined();
  });
});

describe("Knopf: Zahlstand erneut abfragen", () => {
  async function gemeldet() {
    const boss = await admin1();
    const g = await gescheitert(-60_000);
    const spy = kaputt();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await runSubstitutes({ matchId: g.match.id });
    spy.mockRestore();
    return { boss, g };
  }

  it("offener PaymentIntent: bleibt unverändert, kein Abbuchen, Erstatten oder Abbrechen; Protokoll mit Admin; zweimal klicken ändert nichts", async () => {
    const { boss, g } = await gemeldet();
    intent("requires_payment_method");
    for (let i = 0; i < 2; i++) expect(await zahlstandErneutAbfragen(boss.id, g.match.id)).toBe("open");
    expect(geldAufrufe()).toHaveLength(0);
    expect((await db.select().from(paymentCharges).where(eq(paymentCharges.id, g.row.id)))[0]).toMatchObject({ status: "failed", currentAttempt: g.row.currentAttempt });
    expect((await reloadMatch(g.match.id)).cancelRequestedAt).toBeNull();
    const a = await audits(g, "charge.state_recheck");
    expect(a).toHaveLength(2);
    expect(a.every((x) => x.actorId === boss.id)).toBe(true);
  });

  it("gefundener Erfolg wird verbucht (kein neues Geld), der Eintrag verschwindet", async () => {
    const { boss, g } = await gemeldet();
    intent("succeeded", g.customerId);
    expect(await zahlstandErneutAbfragen(boss.id, g.match.id)).toBe("booked");
    expect((await db.select().from(paymentCharges).where(eq(paymentCharges.id, g.row.id)))[0].status).toBe("succeeded");
    expect(geldAufrufe()).toHaveLength(0);
    expect(await eintrag(g)).toBeUndefined();
  });

  it("Erfolg, der nicht zur Zeile passt (fremder Kunde): nicht als verbucht gemeldet, Eintrag bleibt", async () => {
    const { boss, g } = await gemeldet();
    intent("succeeded", "cus_fremd");
    expect(await zahlstandErneutAbfragen(boss.id, g.match.id)).toBe("abweichung");
    expect((await db.select().from(paymentCharges).where(eq(paymentCharges.id, g.row.id)))[0].status).toBe("failed");
    expect(geldAufrufe()).toHaveLength(0);
    expect(await eintrag(g)).toBeDefined();
  });

  it("wirft die Abfrage wieder, bleibt es 'unknown'", async () => {
    const { boss, g } = await gemeldet();
    kaputt();
    expect(await zahlstandErneutAbfragen(boss.id, g.match.id)).toBe("unknown");
    expect(await eintrag(g)).toBeDefined();
  });

  it("vor dem Anstoß geklärt 'nicht bezahlt': Eintrag verschwindet; wirft die Abfrage danach wieder, ist er zurück, ohne zweite Mitteilung", async () => {
    const { boss, g } = await gemeldet();
    intent("requires_payment_method");
    expect(await zahlstandErneutAbfragen(boss.id, g.match.id)).toBe("open");
    expect(await eintrag(g)).toBeUndefined();
    kaputt();
    await runSubstitutes({ matchId: g.match.id });
    expect(await eintrag(g)).toBeDefined();
    expect(await mitteilungen(boss.id, g)).toHaveLength(1);
  });

  it("nach dem Anstoß geklärt 'nicht bezahlt': Eintrag bleibt mit diesem Stand", async () => {
    const { boss, g } = await gemeldet();
    await db.update(matches).set({ startsAt: new Date(Date.now() - 3_600_000) }).where(eq(matches.id, g.match.id));
    intent("requires_payment_method");
    expect(await zahlstandErneutAbfragen(boss.id, g.match.id)).toBe("open");
    expect((await eintrag(g))?.abgleich?.ergebnis).toBe("open");
    expect((await eintrag(g))?.titel).toBe(`${g.home.name} gegen ${g.away.name}`);
    // der Alarm zählt nur wirklich ungeklärte: dieses Spiel ist geklärt
    const alarm = (await getAlerts()).find((a) => a.code === "card:state-unknown");
    const offene = (await listZahlstandUnbekannt()).filter((e) => !(e.startsAt!.getTime() <= Date.now() && ["go", "open"].includes(e.abgleich?.ergebnis ?? "")));
    expect(alarm?.title ?? "Zahlstand ungeklärt (0)").toBe(`Zahlstand ungeklärt (${offene.length})`);
  });

  it("keine gültige ID oder ein Spiel ohne Meldung: neutrale Absage, keine Abfrage beim Anbieter", async () => {
    const boss = await admin1();
    const ohne = await gescheitert(-60_000);
    for (const id of ["kein-uuid", ohne.match.id]) await expect(zahlstandErneutAbfragen(boss.id, id)).rejects.toThrow("nicht mehr offen");
    expect(aufrufe("retrievePaymentIntent")).toHaveLength(0);
    expect(await audits(ohne, "charge.state_recheck")).toHaveLength(0);
  });

  it("Meldung nur zu einer eigenen, frischen Abfrage; ein präparierter Link zeigt nichts", async () => {
    const { boss, g } = await gemeldet();
    expect(await meldungNachAbfrage(boss.id, g.match.id)).toBeNull(); // noch nie abgefragt
    for (const wert of ["booked", "go", "<script>", ""]) expect(await meldungNachAbfrage(boss.id, wert)).toBeNull();
    intent("requires_payment_method");
    await zahlstandErneutAbfragen(boss.id, g.match.id);
    expect(await meldungNachAbfrage(boss.id, g.match.id)).toBe(`${g.home.name} gegen ${g.away.name}: nicht bezahlt – das System kümmert sich wieder selbst und sagt zum Fristende ab, wenn bis dahin nicht gezahlt ist.`);
    expect(await meldungNachAbfrage((await makeUser("zsander")).id, g.match.id)).toBeNull();
    expect(await meldungNachAbfrage(boss.id, g.match.id, new Date(Date.now() + 3 * 60_000))).toBeNull();
  });

  it("nur Admin 1; und nicht mehr, wenn die Absage schon angefordert ist", async () => {
    const { boss, g } = await gemeldet();
    const fremd = await makeUser("zsfremd");
    await expect(zahlstandErneutAbfragen(fremd.id, g.match.id)).rejects.toThrow("Admin 1");
    await adminCancelMatch(boss.id, g.match.id, "Absage durch Admin.");
    await expect(zahlstandErneutAbfragen(boss.id, g.match.id)).rejects.toThrow("nicht mehr offen");
  });
});
