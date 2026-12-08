import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matches, notifications, paymentCharges } from "@/db/schema";
import { cancelMatchTx } from "@/server/lobby";
import { absagegrundFuerBetrachter, zahlungslagen } from "@/server/payments/hat-gezahlt";
import { RUECKBUCHUNG_ZUSATZ_DE } from "@/lib/rueckbuchung-zusatz";
import { CANCEL_REASON } from "@/server/payments/substitute";
import { addPlayer, cleanup, makeMatch } from "./helpers";

// Absage: wer hat was gezahlt (effektiver Zahler = payerUserId, sonst der Spieler), und was liest jede Rolle in der Mitteilung.
afterAll(async () => {
  await cleanup();
});

async function aufbau() {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
  const spieler = async (heim: boolean) => addPlayer(m.match.id, heim ? m.home.id : m.away.id);
  const selbst = await spieler(true);
  const platz = await spieler(true);
  const uebernehmer = await spieler(true);
  const fehl = await spieler(false);
  const offen = await spieler(false);
  const nichts = await spieler(false);
  const zeile = (matchId: string, userId: string, cents: number, status: "succeeded" | "pending" | "failed", n: string, payerUserId: string | null = null) => ({ matchId, userId, payerUserId, amountCents: cents, status, idempotencyKey: `zl-${matchId}-${n}` });
  await db.insert(paymentCharges).values([
    zeile(m.match.id, selbst.id, 546, "succeeded", "a"),
    zeile(m.match.id, uebernehmer.id, 600, "succeeded", "b"),
    zeile(m.match.id, platz.id, 700, "succeeded", "c", uebernehmer.id),
    zeile(m.match.id, fehl.id, 800, "failed", "d"),
    zeile(m.match.id, offen.id, 900, "pending", "e"),
  ]);
  // fremdes Spiel: die Zahlung dort zählt hier nicht
  const fremd = await makeMatch({ hoursAhead: 96, priceCents: 8000, costCents: 8000 });
  await db.insert(paymentCharges).values(zeile(fremd.match.id, nichts.id, 999, "succeeded", "f"));
  return { m, selbst, platz, uebernehmer, fehl, offen, nichts };
}
const schmal = (s: string) => s.split(String.fromCharCode(160)).join(" ");

describe("zahlungslagen", () => {
  it("Selbstzahler, Platzinhaber mit Übernahme, Übernehmer (Summe eigen + fremd); failed, pending und fremdes Spiel zählen nicht", async () => {
    const g = await aufbau();
    const l = await zahlungslagen(db, g.m.match.id);
    expect(l.get(g.selbst.id)).toEqual({ cents: 546, uebernommen: false });
    expect(l.get(g.platz.id)).toEqual({ cents: 0, uebernommen: true });
    expect(l.get(g.uebernehmer.id)).toEqual({ cents: 1300, uebernommen: false });
    expect(l.has(g.fehl.id)).toBe(false);
    expect(l.has(g.offen.id)).toBe(false);
    expect(l.has(g.nichts.id)).toBe(false);
    expect(l.size).toBe(3);
  });
});

describe("Absage-Mitteilung je Rolle (cancelMatchTx)", () => {
  it("jede Person liest ihren eigenen Satz; der Platzinhaber ohne Betrag und ohne Namen", async () => {
    const g = await aufbau();
    await db.transaction(async (tx) => {
      const [spiel] = await tx.select().from(matches).where(eq(matches.id, g.m.match.id)).for("update");
      await cancelMatchTx(tx, spiel, null, CANCEL_REASON, { afterRefund: true });
    });
    const text = async (userId: string) => {
      const n = await db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "match.cancelled")));
      expect(n, userId).toHaveLength(1);
      return schmal(n[0].body);
    };
    const selbst = await text(g.selbst.id);
    expect(selbst).toContain(`Du hast 5,46 € gezahlt. Das Geld geht auf dieselbe Karte zurück. ${RUECKBUCHUNG_ZUSATZ_DE}`);
    expect(selbst).not.toContain("13,00");
    expect(await text(g.uebernehmer.id)).toContain("Du hast 13,00 € gezahlt.");
    const platz = await text(g.platz.id);
    expect(platz).toContain("Dein Anteil wurde übernommen.");
    expect(platz).not.toMatch(/€|dieselbe Karte|Alle bekommen/);
    for (const name of [g.uebernehmer.name, g.uebernehmer.nickname].filter(Boolean)) expect(platz).not.toContain(String(name));
    for (const p of [g.fehl, g.offen, g.nichts]) {
      const t = await text(p.id);
      expect(t).toContain("Bei dir wurde nichts abgebucht.");
      expect(t).not.toMatch(/€|dieselbe Karte/);
    }
    // dieselbe Quelle für die Lobby-Anzeige
    expect(schmal((await absagegrundFuerBetrachter(db, g.m.match.id, g.selbst.id)) ?? "")).toContain("Du hast 5,46 € gezahlt.");
    expect(await absagegrundFuerBetrachter(db, g.m.match.id, null)).toContain("Bei dir wurde nichts abgebucht.");
  });
});
