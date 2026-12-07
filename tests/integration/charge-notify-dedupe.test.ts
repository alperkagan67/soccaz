import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications, paymentCharges } from "@/db/schema";
import { notifyChargeProblem } from "@/server/payments/charge-notify";
import { hatJeGezahlt, jeGezahltIds } from "@/server/payments/hat-gezahlt";
import { addPlayer, cleanup, makeMatch } from "./helpers";

// Lobby abgesagt ruhig: (1) ein neuer Versuch nach Kartenwechsel meldet wieder, mit eigenem Text (kein Dedupe), (2) "hat gezahlt" = je erfolgreich abgebucht.
afterAll(cleanup);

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
