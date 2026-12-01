import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { monthPeriod, overview } from "@/server/finance";
import { post, reverseEntry, type Account } from "@/server/ledger";
import { cleanup, makeMatch } from "./helpers";

// Eine spät gescheiterte Erstattung wird mit einer Gegenbuchung (Art adjustment, reverses_entry_id auf die refund-Zeile) zurückgenommen: sie ist dann keine Erstattung mehr.
// Die Buchungen werden in Monate des Jahres 2098 verlegt, damit keine anderen Testdaten mitzählen.
afterAll(cleanup);

const WIDE = { from: new Date("2098-01-01T00:00:00Z"), to: new Date("2099-01-01T00:00:00Z") };

async function move(id: string, at: string) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local socaz.ledger_maintenance = 'on'`);
    await tx.execute(sql`update ledger_entries set at = ${at}::timestamptz where id = ${id}`);
  });
}

async function booking(matchId: string, kind: "refund" | "adjustment" | "match_share", debit: Account, credit: Account, amountCents: number, at: string) {
  const r = await post(db, { debit: { account: debit }, credit: { account: credit }, amountCents, kind, matchId, idempotencyKey: `storno-test:${matchId}:${kind}:${amountCents}:${at}` });
  await move(r.id, at);
  return r.id;
}

async function reversal(entryId: string, at: string) {
  const r = await db.transaction((tx) => reverseEntry(tx, entryId, { reason: "Erstattung nachträglich gescheitert", idempotencyKey: `storno-test:reversal:${entryId}` }));
  await move(r.id, at);
}

describe("Erstattungssumme in der Finanzübersicht", () => {
  it.each(["revenue", "venue_payable"] as const)("zurückgenommene Erstattung (Soll %s) zählt nicht mehr, die Marge ist wie vor der Erstattung", async (account) => {
    const m = await makeMatch({ hoursAhead: 72 });
    const month = account === "revenue" ? "2098-02" : "2098-03";
    const period = monthPeriod(month)!;
    await booking(m.match.id, "match_share", "clearing", account, 2000, `${month}-10T12:00:00Z`);
    const before = await overview(period);
    const kept = await booking(m.match.id, "refund", account, "clearing", 300, `${month}-11T12:00:00Z`);
    const failed = await booking(m.match.id, "refund", account, "clearing", 800, `${month}-12T12:00:00Z`);
    expect((await overview(period)).refundsCents).toBe(1100);
    await reversal(failed, `${month}-13T12:00:00Z`);
    const after = await overview(period);
    expect(after.refundsCents).toBe(300);
    await reversal(kept, `${month}-14T12:00:00Z`);
    const clean = await overview(period);
    expect(clean.refundsCents).toBe(0);
    expect(clean.marginCents).toBe(before.marginCents);
  });

  it("andere Korrekturen (Gegenbuchung einer Nicht-Erstattung, adjustment ohne Bezug) ändern die Erstattungssumme nicht", async () => {
    const m = await makeMatch({ hoursAhead: 72 });
    const period = monthPeriod("2098-04")!;
    await booking(m.match.id, "refund", "revenue", "clearing", 500, "2098-04-10T12:00:00Z");
    const share = await booking(m.match.id, "match_share", "clearing", "revenue", 900, "2098-04-10T12:00:00Z");
    await reversal(share, "2098-04-11T12:00:00Z");
    await booking(m.match.id, "adjustment", "clearing", "revenue", 100, "2098-04-11T12:00:00Z");
    expect((await overview(period)).refundsCents).toBe(500);
  });

  it("Rücknahme im Folgemonat: der Folgemonat wird gemindert, beide Monate zusammen zeigen nichts", async () => {
    const m = await makeMatch({ hoursAhead: 72 });
    const may = monthPeriod("2098-05")!;
    const june = monthPeriod("2098-06")!;
    const base = (await overview(WIDE)).refundsCents;
    const failed = await booking(m.match.id, "refund", "revenue", "clearing", 700, "2098-05-20T12:00:00Z");
    await reversal(failed, "2098-06-02T12:00:00Z");
    expect((await overview(may)).refundsCents).toBe(700);
    expect((await overview(june)).refundsCents).toBe(-700);
    expect((await overview(WIDE)).refundsCents).toBe(base);
  });
});
