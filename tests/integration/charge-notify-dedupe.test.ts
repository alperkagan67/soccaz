import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications, paymentCharges } from "@/db/schema";
import { notifyChargeProblem } from "@/server/payments/charge-notify";
import { hatJeGezahlt, jeGezahltIds } from "@/server/payments/hat-gezahlt";
import { addPlayer, cleanup, makeMatch } from "./helpers";

// Lobby abgesagt ruhig: (1) dieselbe Abbuchungs-Mitteilung (gleicher Grund + gleiche Frist) wird nicht ein zweites Mal angelegt, (2) "hat gezahlt" = je erfolgreich abgebucht.
afterAll(cleanup);

const anzahl = (userId: string, matchId: string) =>
  db.select({ id: notifications.id }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "payment"), eq(notifications.url, `/lobby/${matchId}`))).then((r) => r.length);

describe("notifyChargeProblem: keine zweite Mitteilung bei gleichem Grund und gleicher Frist", () => {
  it("Retry mit gleichem Grund und gleicher Frist: Spieler und Captain je genau eine; anderer Grund oder neue Frist: neue", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    const spieler = await addPlayer(m.match.id, m.home.id);
    const row = { matchId: m.match.id, userId: spieler.id, amountCents: 800 };
    const frist = new Date(Date.now() + 2 * 3600_000);
    const lauf = (code: string | null, grace: Date | null) => db.transaction((tx) => notifyChargeProblem(tx, row, code, grace));

    await lauf("card_declined", frist);
    expect(await anzahl(spieler.id, m.match.id)).toBe(1);
    expect(await anzahl(m.adminA.id, m.match.id)).toBe(1);

    await lauf("card_declined", frist); // Retry
    expect(await anzahl(spieler.id, m.match.id), "Spieler: Retry meldet nicht erneut").toBe(1);
    expect(await anzahl(m.adminA.id, m.match.id), "Captain: Retry meldet nicht erneut").toBe(1);

    await lauf("insufficient_funds", frist); // anderer Grund
    expect(await anzahl(spieler.id, m.match.id)).toBe(2);

    await lauf("card_declined", new Date(frist.getTime() + 26 * 3600_000)); // neue Frist, anderer Tag
    expect(await anzahl(spieler.id, m.match.id)).toBe(3);
    await lauf("card_declined", new Date(frist.getTime() + 26 * 3600_000)); // und wieder derselbe Stand
    expect(await anzahl(spieler.id, m.match.id)).toBe(3);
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
  });
});
