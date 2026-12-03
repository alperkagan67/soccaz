import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { matchParticipants, matches, notifications, paymentCharges, teamMembers } from "@/db/schema";
import { ledgerEntries, venueAccess, venues } from "@/db/schema-finance";
import { gameInvites, matchHallRequests, matchVetoHalls } from "@/db/schema-matchmaking";
import { assertMinLead, assertMinLeadHalle } from "@/server/min-lead";
import { AENDERN_GELD, AENDERN_VERBOTEN, aenderePrivatspiel } from "@/server/privategame-aendern";
import { altesPrivatspiel as createPrivateGame } from "./helpers-privat-alt";
import { advanceVetos } from "@/server/veto";
import { cleanup, grantVenueAccess, makeUser, answerHall } from "./helpers";

// Vertrag 011 AC-16 (und AC-14 für das Privatspiel): freiwillige Hallenwahl; Halle MIT Zugang = 2 Stunden Vorlauf und Anfrage nur an diese Halle;
// Absage oder Ablauf: der Veranstalter ändert Halle oder Termin in einer Aktion; "Bereit" nur zurück, solange kein Geld gebunden ist.
afterAll(async () => {
  await db.delete(venueAccess).where(sql`${venueAccess.venueId} in (select id from venues where name like 'E2E AC16 %')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E AC16 %'`);
  await cleanup();
});

const MIN = 60_000;
const ab = (minuten: number) => new Date(Date.now() + minuten * MIN);
let seq = 0;
async function halle(mitZugang: boolean, over: Partial<typeof venues.$inferInsert> = {}) {
  seq += 1;
  const manager = await makeUser("a16m");
  const [v] = await db
    .insert(venues)
    .values({ name: `E2E AC16 ${seq} ${manager.id.slice(0, 6)}`, city: "Essen", isPartner: true, active: true, approvalStatus: "approved", ...over })
    .returning();
  if (mitZugang) await grantVenueAccess(v.id, manager.id);
  return { v, manager };
}
const anlegen = (userId: string, venueId: string | null, minuten: number, venueText = "") =>
  createPrivateGame(userId, { city: "Essen", venueText, venueId, startsAt: ab(minuten), durationMin: 60, maxPlayers: 10, rentCents: 8000 });
const zeile = async (id: string) => (await db.select().from(matches).where(eq(matches.id, id)))[0];
const anfragen = (id: string) => db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id));
const bereit = (id: string) => db.update(matchParticipants).set({ readyAt: new Date() }).where(eq(matchParticipants.matchId, id));
const bereitAnzahl = async (id: string) => (await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, id))).filter((p) => p.readyAt !== null).length;

describe("Mindestvorlauf (eine Quelle, Bestand unverändert)", () => {
  it("assertMinLead bleibt bei 1 Stunde; assertMinLeadHalle verlangt 2 Stunden", () => {
    expect(() => assertMinLead(ab(61))).not.toThrow();
    expect(() => assertMinLead(ab(59))).toThrow(/Stunde/);
    expect(() => assertMinLeadHalle(ab(119))).toThrow(/2 Stunden/);
    expect(() => assertMinLeadHalle(ab(121))).not.toThrow();
    expect(() => assertMinLeadHalle(ab(59))).toThrow();
  });
});

describe("Vertrag 011 AC-16: Anlegen", () => {
  it("Halle mit Zugang: unter 2 Stunden abgelehnt (nichts angelegt), ab 2 Stunden Anfrage nur an diese Halle, Frist = Vorlauf minus 1 Stunde", async () => {
    const org = await makeUser("a16o");
    const { v } = await halle(true);
    await expect(anlegen(org.id, v.id, 90)).rejects.toThrow(/2 Stunden/);
    expect(await db.select().from(teamMembers).where(eq(teamMembers.userId, org.id))).toHaveLength(0); // nichts halb angelegt
    const { match } = await anlegen(org.id, v.id, 125);
    const m = await zeile(match.id);
    expect(m).toMatchObject({ vetoStatus: "halls", schedulingOpen: false, venueId: null, venueText: v.name, priceCents: 8000 });
    const req = await anfragen(match.id);
    expect(req).toHaveLength(1);
    expect(req[0]).toMatchObject({ venueId: v.id, status: "pending" });
    const frist = (m.vetoTurnDeadline!.getTime() - Date.now()) / MIN;
    expect(frist).toBeGreaterThan(63);
    expect(frist).toBeLessThanOrEqual(65.1); // 125 Minuten Vorlauf minus 1 Stunde
    // 5 Stunden Vorlauf: 4 Stunden; 30 Stunden: 12 Stunden
    const f5 = await zeile((await anlegen(org.id, v.id, 300)).match.id);
    expect((f5.vetoTurnDeadline!.getTime() - Date.now()) / MIN).toBeLessThanOrEqual(240.1);
    const f30 = await zeile((await anlegen(org.id, v.id, 1800)).match.id);
    expect((f30.vetoTurnDeadline!.getTime() - Date.now()) / MIN).toBeLessThanOrEqual(720.1);
    expect((f30.vetoTurnDeadline!.getTime() - Date.now()) / MIN).toBeGreaterThan(719);
  });

  it("Bestand unverändert: Freitext und Halle OHNE Zugang gehen weiter ab 1 Stunde, ohne Anfrage", async () => {
    const org = await makeUser("a16o");
    const frei = await anlegen(org.id, null, 61, "Irgendeine Halle, Hauptstr. 1");
    expect(await zeile(frei.match.id)).toMatchObject({ vetoStatus: "none", venueId: null, venueText: "Irgendeine Halle, Hauptstr. 1" });
    expect(await anfragen(frei.match.id)).toHaveLength(0);
    const { v } = await halle(false);
    const ohne = await anlegen(org.id, v.id, 61);
    expect(await zeile(ohne.match.id)).toMatchObject({ vetoStatus: "none", venueId: v.id, venueText: v.name });
    expect(await anfragen(ohne.match.id)).toHaveLength(0);
    await expect(anlegen(org.id, null, 30, "Halle")).rejects.toThrow(/Stunde/);
    await expect(anlegen(org.id, null, 61, "")).rejects.toThrow(/Halle oder den Ort/);
  });

  it("nicht freigegebene, inaktive oder unbekannte Halle wird abgewiesen", async () => {
    const org = await makeUser("a16o");
    const a = await halle(true, { active: false });
    const b = await halle(true, { active: false, approvalStatus: "requested" });
    await expect(anlegen(org.id, a.v.id, 300)).rejects.toThrow(/nicht freigegeben/);
    await expect(anlegen(org.id, b.v.id, 300)).rejects.toThrow(/nicht freigegeben/);
    await expect(anlegen(org.id, "00000000-0000-4000-8000-000000000000", 300)).rejects.toThrow(/nicht freigegeben/);
  });
});

describe("Vertrag 011 AC-16: Antwort der Halle", () => {
  it("Zusage: Halle steht fest, die Miete des Veranstalters bleibt (kein Plattformpreis), Zahlen und Bereit werden frei", async () => {
    const org = await makeUser("a16o");
    const { v, manager } = await halle(true);
    const { match } = await anlegen(org.id, v.id, 300);
    await answerHall(manager.id, match.id, v.id, true);
    expect(await zeile(match.id)).toMatchObject({ vetoStatus: "done", schedulingOpen: false, venueId: v.id, venueText: v.name, priceCents: 8000, costCents: 8000 });
  });

  it("Absage: Bereit zurück, Veranstalter benachrichtigt, Zahlen gesperrt bis zur Neuwahl, Frist nie nach 1 Stunde vor Anstoß", async () => {
    const org = await makeUser("a16o");
    const { v, manager } = await halle(true);
    const { match } = await anlegen(org.id, v.id, 300);
    await bereit(match.id);
    await db.update(matches).set({ homeFinalAt: new Date(), awayFinalAt: new Date() }).where(eq(matches.id, match.id));
    await answerHall(manager.id, match.id, v.id, false, { reasonCode: "belegt", reason: "" });
    const m = await zeile(match.id);
    expect(m).toMatchObject({ vetoStatus: "none", schedulingOpen: true, venueId: null, homeFinalAt: null, awayFinalAt: null });
    expect(m.schedulingDeadline!.getTime()).toBeLessThanOrEqual(m.startsAt.getTime() - 3_600_000 + 1000);
    expect(await bereitAnzahl(match.id)).toBe(0);
    expect(await anfragen(match.id)).toHaveLength(0);
    expect((await db.select().from(notifications).where(eq(notifications.userId, org.id))).some((n) => n.title === "Halle nicht frei" && n.body.includes("Bereit"))).toBe(true);
  });

  it("Ablauf ohne Antwort: wie eine Absage; das Beweisprotokoll nennt \"nicht reagiert\"", async () => {
    const org = await makeUser("a16o");
    const { v } = await halle(true);
    const { match } = await anlegen(org.id, v.id, 300);
    await bereit(match.id);
    await db.update(matches).set({ vetoTurnDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, match.id));
    await advanceVetos(new Date());
    expect(await zeile(match.id)).toMatchObject({ vetoStatus: "none", schedulingOpen: true });
    expect(await bereitAnzahl(match.id)).toBe(0);
    const ev = await db.execute(sql`select kind from booking_evidence where subject = 'match' and match_id = ${match.id} and venue_id = ${v.id}`);
    expect(((ev as unknown as { rows?: { kind: string }[] }).rows ?? (ev as unknown as { kind: string }[])).some((e) => e.kind === "expired")).toBe(true);
  });

  it("keine Neuwahl bis zur Frist: das Spiel wird abgesagt, nichts abgebucht (bestehender Weg der Terminwahl-Frist)", async () => {
    const org = await makeUser("a16o");
    const { v, manager } = await halle(true);
    const { match } = await anlegen(org.id, v.id, 300);
    await answerHall(manager.id, match.id, v.id, false, { reasonCode: "belegt", reason: "" });
    await db.update(matches).set({ schedulingDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, match.id));
    const { expireScheduling } = await import("@/server/scheduling");
    expect(await expireScheduling(new Date())).toBeGreaterThanOrEqual(1);
    expect((await zeile(match.id)).status).toBe("cancelled");
    expect((await zeile(match.id)).cancelReason).toMatch(/Halle hat nicht zugesagt/); // eigener Text fürs Privatspiel, nicht "die Teams haben sich nicht geeinigt"
    expect(await db.select().from(paymentCharges).where(eq(paymentCharges.matchId, match.id))).toHaveLength(0);
    expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, match.id))).toHaveLength(0);
  });
});

describe("Vertrag 011 AC-16: Neuwahl durch den Veranstalter", () => {
  async function nachAbsage() {
    const org = await makeUser("a16o");
    const a = await halle(true);
    const b = await halle(true);
    const { match } = await anlegen(org.id, a.v.id, 300);
    await answerHall(a.manager.id, match.id, a.v.id, false, { reasonCode: "belegt", reason: "" });
    return { org, a, b, id: match.id };
  }

  it("nach der Absage ohne Angabe der Halle: abgewiesen (keine stille Freitext-Umstellung); mit Halle oder Ort geht es", async () => {
    const { org, a, id } = await nachAbsage();
    await expect(aenderePrivatspiel(org.id, id, { startsAt: ab(600) })).rejects.toThrow(/Halle noch einmal/);
    expect(await zeile(id)).toMatchObject({ schedulingOpen: true, venueText: a.v.name });
    await aenderePrivatspiel(org.id, id, { venueId: a.v.id, startsAt: ab(600) });
    expect((await anfragen(id)).map((r) => r.venueId)).toEqual([a.v.id]);
  });

  it("andere Halle in einer Aktion: neue Anfrage nur an die neue Halle, Zahlen wieder offen, Einladungslink folgt dem Termin", async () => {
    const { org, b, id } = await nachAbsage();
    expect(await aenderePrivatspiel(org.id, id, { venueId: b.v.id })).toEqual({ changed: true });
    const m = await zeile(id);
    expect(m).toMatchObject({ vetoStatus: "halls", schedulingOpen: false, venueText: b.v.name, venueId: null });
    expect((await anfragen(id)).map((r) => [r.venueId, r.status])).toEqual([[b.v.id, "pending"]]);
    await answerHall(b.manager.id, id, b.v.id, true);
    expect(await zeile(id)).toMatchObject({ vetoStatus: "done", venueId: b.v.id, schedulingOpen: false });
  });

  it("anderer Termin bei gleicher Halle (Halle wieder angeben): neue Anfrage, Einladung läuft am neuen Termin ab; unter 2 Stunden abgewiesen", async () => {
    const { org, a, id } = await nachAbsage();
    await expect(aenderePrivatspiel(org.id, id, { venueId: a.v.id, startsAt: ab(100) })).rejects.toThrow(/2 Stunden/);
    const neu = ab(600);
    await aenderePrivatspiel(org.id, id, { venueId: a.v.id, startsAt: neu });
    expect((await zeile(id)).startsAt.getTime()).toBe(neu.getTime());
    expect((await anfragen(id))[0]).toMatchObject({ venueId: a.v.id, status: "pending" });
    const inv = await db.select().from(gameInvites).where(eq(gameInvites.matchId, id));
    expect(inv.every((i) => i.expiresAt.getTime() === neu.getTime() + 86_400_000)).toBe(true);
  });

  it("auf Freitext oder Halle ohne Zugang wechseln: keine Anfrage, sofort bezahlbar", async () => {
    const { org, id } = await nachAbsage();
    await aenderePrivatspiel(org.id, id, { venueText: "Meine eigene Halle" });
    expect(await zeile(id)).toMatchObject({ vetoStatus: "none", schedulingOpen: false, venueId: null, venueText: "Meine eigene Halle" });
    expect(await anfragen(id)).toHaveLength(0);
    const frei = await halle(false);
    await aenderePrivatspiel(org.id, id, { venueId: frei.v.id });
    expect(await zeile(id)).toMatchObject({ venueId: frei.v.id, venueText: frei.v.name, schedulingOpen: false });
  });

  it("Zusage A, Wechsel auf B, Zusage B: B steht im Spiel (die alte Zusage verfällt); Wechsel auf Freitext leert die Auswahl", async () => {
    const org = await makeUser("a16o");
    const a = await halle(true);
    const b = await halle(true);
    const { match } = await anlegen(org.id, a.v.id, 300);
    await answerHall(a.manager.id, match.id, a.v.id, true);
    expect(await zeile(match.id)).toMatchObject({ vetoStatus: "done", venueId: a.v.id });
    await aenderePrivatspiel(org.id, match.id, { venueId: b.v.id });
    expect(await db.select().from(matchVetoHalls).where(eq(matchVetoHalls.matchId, match.id))).toHaveLength(0);
    await answerHall(b.manager.id, match.id, b.v.id, true);
    expect(await zeile(match.id)).toMatchObject({ vetoStatus: "done", venueId: b.v.id, venueText: b.v.name });
    expect((await db.select().from(matchVetoHalls).where(eq(matchVetoHalls.matchId, match.id))).map((r) => r.venueId)).toEqual([b.v.id]);
    await aenderePrivatspiel(org.id, match.id, { venueText: "Meine eigene Halle" });
    expect(await db.select().from(matchVetoHalls).where(eq(matchVetoHalls.matchId, match.id))).toHaveLength(0);
  });

  it("gebundenes Geld: auch Platz mit charge_pending und eine Erstattungszeile sperren die Änderung (isChargeBound)", async () => {
    const org = await makeUser("a16o");
    const b = await halle(true);
    const { match } = await anlegen(org.id, null, 300, "Freie Halle");
    await db.update(matchParticipants).set({ cardStatus: "charge_pending" }).where(eq(matchParticipants.matchId, match.id));
    await expect(aenderePrivatspiel(org.id, match.id, { venueId: b.v.id })).rejects.toThrow(AENDERN_GELD);
    await db.update(matchParticipants).set({ cardStatus: "none" }).where(eq(matchParticipants.matchId, match.id));
    await db.update(matches).set({ finalShareCents: 0 }).where(eq(matches.id, match.id)); // kostenlos fixiert: bewusst konservativ gebunden
    await expect(aenderePrivatspiel(org.id, match.id, { venueId: b.v.id })).rejects.toThrow(AENDERN_GELD);
  });

  it("Änderung ohne Geld: Bereit und Bestätigungen werden zurückgesetzt (auch ohne vorherige Absage)", async () => {
    const org = await makeUser("a16o");
    const { match } = await anlegen(org.id, null, 300, "Freie Halle 1");
    await bereit(match.id);
    await db.update(matches).set({ homeFinalAt: new Date(), awayFinalAt: new Date() }).where(eq(matches.id, match.id));
    expect(await bereitAnzahl(match.id)).toBeGreaterThan(0);
    await aenderePrivatspiel(org.id, match.id, { startsAt: ab(400) });
    expect(await bereitAnzahl(match.id)).toBe(0);
    expect(await zeile(match.id)).toMatchObject({ homeFinalAt: null, awayFinalAt: null });
  });

  it("Rechte: nur der Veranstalter; Fremder und Teammitglied (kein Admin) scheitern, nichts ändert sich", async () => {
    const { org, b, id } = await nachAbsage();
    const fremd = await makeUser("a16f");
    const member = await makeUser("a16t");
    const [m0] = await db.select().from(matches).where(eq(matches.id, id));
    await db.insert(teamMembers).values({ teamId: m0.homeTeamId, userId: member.id, role: "player" });
    for (const u of [fremd, member]) await expect(aenderePrivatspiel(u.id, id, { venueId: b.v.id })).rejects.toThrow(AENDERN_VERBOTEN);
    await expect(aenderePrivatspiel(org.id, "00000000-0000-4000-8000-000000000000", { venueId: b.v.id })).rejects.toThrow(AENDERN_VERBOTEN);
    expect(await zeile(id)).toMatchObject({ schedulingOpen: true, vetoStatus: "none" });
    expect(await anfragen(id)).toHaveLength(0);
  });

  it("Idempotenz: dieselben Angaben zweimal ändern nichts; parallele Aufrufe enden mit genau einer Anfrage", async () => {
    const { org, b, id } = await nachAbsage();
    expect((await aenderePrivatspiel(org.id, id, { venueId: b.v.id })).changed).toBe(true);
    const dl = (await zeile(id)).vetoTurnDeadline!.getTime();
    expect((await aenderePrivatspiel(org.id, id, { venueId: b.v.id })).changed).toBe(false);
    expect((await zeile(id)).vetoTurnDeadline!.getTime()).toBe(dl);
    const c = await halle(true);
    const res = await Promise.allSettled([aenderePrivatspiel(org.id, id, { venueId: c.v.id }), aenderePrivatspiel(org.id, id, { venueId: c.v.id })]);
    expect(res.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await anfragen(id)).toHaveLength(1);
  });

  it.each(["abbuchung", "altgeld", "fixiert"] as const)("gebundenes Geld (%s): Änderung abgewiesen, Bereit bleibt", async (art) => {
    const { org, b, id } = await nachAbsage();
    await db.update(matches).set({ vetoStatus: "done", schedulingOpen: false }).where(eq(matches.id, id));
    await bereit(id);
    if (art === "abbuchung") await db.insert(paymentCharges).values({ matchId: id, userId: org.id, amountCents: 800, idempotencyKey: `a16-${id}` });
    if (art === "altgeld") await db.update(matchParticipants).set({ paidCents: 500 }).where(eq(matchParticipants.matchId, id));
    if (art === "fixiert") await db.update(matches).set({ finalShareCents: 800 }).where(eq(matches.id, id));
    try {
      await expect(aenderePrivatspiel(org.id, id, { venueId: b.v.id })).rejects.toThrow(AENDERN_GELD);
      expect(await bereitAnzahl(id)).toBeGreaterThan(0);
      expect(await anfragen(id)).toHaveLength(0);
    } finally {
      await db.delete(paymentCharges).where(and(eq(paymentCharges.matchId, id)));
    }
  });
});

describe("Vertrag 011 AC-19: Übersicht Meine Spiele (Dein Stand) fürs Privatspiel", () => {
  it("Anfrage läuft und Absage haben eigene Sätze, keine Terminwahl- oder Veto-Wörter", async () => {
    const { myCurrent } = await import("@/server/mygame");
    const org = await makeUser("a16o");
    const { v, manager } = await halle(true);
    const { match } = await anlegen(org.id, v.id, 300);
    const phase = async () => (await myCurrent(org.id)).games.find((g) => g.id === match.id)!.phase;
    expect(await phase()).toBe("Die Halle muss noch zusagen");
    await answerHall(manager.id, match.id, v.id, false, { reasonCode: "belegt", reason: "" });
    const nach = await phase();
    expect(nach).toBe("Halle nicht frei: Halle oder Termin neu wählen");
    expect(nach).not.toMatch(/Uhrzeit|Veto|Hallen werden/);
  });
});
