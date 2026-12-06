import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { ledgerEntries } from "@/db/schema-finance";
import { setSetting } from "@/server/settings";
import { recordExpense } from "@/server/booking";
import { exportLedgerCsv, getAlerts, listMatchFinance, matchEntries, monthPeriod, overview, playerFinance } from "@/server/finance";
import { creditWallet, debitWallet, walletBalance } from "@/server/ledger";
import { manualRefund } from "@/server/finance";
import { cardGame, chargeGame, cleanup, makeMatch, seedShare, useCardMode } from "./helpers";

// 012 M6b (Kartenfixture): Das Finanz-Reporting wird mit Kartenspielen geprüft (Karte, Fake-Abbuchung), nicht mehr mit Guthaben (fund/payShare/settleMatch).
// Gegenstücke zu den gestrichenen Guthaben-Aussagen: "Ausnahme-Erstattung höchstens bis zum netto bezahlten Betrag" -> finance-manual-refund.test.ts ("Teilbeträge sind nicht möglich",
// "erstattet die ganze Abbuchung"; Grund-Pflicht dort mit Grund-Text); Aufladungen/Restguthaben (topups, liability) gibt es im Kartenpfad nicht: unten als 0 festgehalten.
let base: Awaited<ReturnType<typeof overview>>;
let mode: Awaited<ReturnType<typeof useCardMode>>;
const wide = { from: new Date("2020-01-01"), to: new Date("2100-01-01") };

/** Kartenspiel mit 10 Spielern, Abbuchung durch (Anteil = Preis ÷ 10), abgerechnet bei der Abbuchung. */
async function settledMatch(priceCents: number) {
  const m = await cardGame({ n: 10, price: priceCents });
  await chargeGame(m);
  return { ...m, players: m.all };
}

beforeAll(async () => {
  await cleanup(); // sauberer Stand: keine Testdaten aus früheren Läufen
  await setSetting(null, "min_paid_players", 8);
  base = await overview(wide); // echte Entwicklungsdaten (z. B. eine Test-Aufladung) bleiben unberührt und zählen nicht mit
});
// Schalter pro Test (Regel 23)
beforeEach(async () => {
  mode = await useCardMode();
});
afterEach(async () => {
  await mode.restore();
});
afterAll(cleanup);

describe("Finanz-Reporting", () => {
  let a: Awaited<ReturnType<typeof settledMatch>>;
  // Spiel a einmal vor allen Tests (keine Reihenfolge-Abhängigkeit vom ersten Test); der Kartenmodus gilt nur für diesen Aufbau
  beforeAll(async () => {
    const m = await useCardMode();
    try {
      a = await settledMatch(8000);
    } finally {
      await m.restore();
    }
  });

  it("Kartenspiel mit 10 Zahlern: Einnahmen gleich Hallenpreis, mit Hallenkosten Marge 0", async () => {
    await recordExpense(a.adminA.id, { matchId: a.match.id, kind: "venue", amountCents: 8000, note: "Hallenmiete" });

    const o = await overview(wide);
    expect(o.revenueCents - base.revenueCents).toBe(8000);
    expect(o.venueCostCents - base.venueCostCents).toBe(8000);
    expect(o.marginCents - base.marginCents).toBe(0);
    expect(o.topupsCents - base.topupsCents).toBe(0); // Kartenpfad: keine Aufladung
    expect(o.refundsCents - base.refundsCents).toBe(0); // keine Abrechnungsdifferenz, der Anteil wird genau abgebucht
    expect(o.liabilityCents - base.liabilityCents).toBe(0); // kein Restguthaben
    expect(o.feesCents - base.feesCents).toBe(0); // Differenz zum Grundstand: Reste der Entwicklungsdaten zählen nicht mit
    expect(o.promoCents - base.promoCents).toBe(0);
  });

  it("Spieleliste zeigt Zahler, Einnahmen, Kosten und Marge", async () => {
    const rows = (await listMatchFinance(wide)).filter((x) => x.id === a.match.id); // echte Entwicklungsdaten zählen nicht mit
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: a.match.id, payers: 10, revenueCents: 8000, costCents: 8000, marginCents: 0, finalShareCents: 800, priceCents: 8000 });
  });

  it("je Spieler: abgebucht, zurück, netto", async () => {
    const players = await playerFinance(a.match.id);
    expect(players).toHaveLength(10);
    for (const p of players) {
      expect(p.paidCents).toBe(800);
      expect(p.refundedCents).toBe(0);
      expect(p.netCents).toBe(800);
      expect(p.pendingRefundCents).toBe(0);
      expect(p.hasPaidNow).toBe(true);
    }
    const entries = await matchEntries(a.match.id);
    expect(entries.filter((e) => e.kind === "match_share")).toHaveLength(10);
    expect(entries.filter((e) => e.kind === "refund")).toHaveLength(0);
    expect(entries.filter((e) => e.kind === "venue_cost")).toHaveLength(1);
  });

  // Gegenstück zur Guthaben-Obergrenze (Altaussage "Ausnahme-Erstattung höchstens bis zum netto bezahlten Betrag"): der Guthabenzweig von manualRefund ist live (Zahler OHNE Kartenabbuchung, Zustand direkt gesetzt)
  it("Ausnahme-Erstattung ohne Kartenabbuchung (Guthabenzweig): höchstens der netto bezahlte Betrag, danach 0,00", async () => {
    const m = await makeMatch({ priceCents: 8000, costCents: 8000 });
    const p = m.adminA;
    await db.transaction((tx) => creditWallet(tx, p.id, { from: "bank", amountCents: 2000, kind: "adjustment", idempotencyKey: `fin-fund-${p.id}` }));
    await db.transaction((tx) => debitWallet(tx, p.id, { to: "revenue", amountCents: 800, kind: "match_share", matchId: m.match.id, idempotencyKey: `fin-share-${p.id}`, reason: "Startgebühr (Altzahlung)", actorId: p.id }));
    await seedShare(p.id, m.match.id, 800);
    const before = await walletBalance(db, p.id);
    await expect(manualRefund(m.adminB.id, m.match.id, p.id, 801, "zu viel")).rejects.toThrow(/höchstens 8,00/);
    await manualRefund(m.adminB.id, m.match.id, p.id, 800, "Verletzung vor dem Spiel");
    expect(await walletBalance(db, p.id)).toBe(before + 800);
    await expect(manualRefund(m.adminB.id, m.match.id, p.id, 1, "nochmal")).rejects.toThrow(/höchstens 0,00/);
  });

  // w4-Hinweis 2 (R-T328): die Invariante "Ausnahme-Erstattung berührt venue_payable nie" bleibt bis PR 2 (Guthabenzweig im Provisionsmodell, mit Halle)
  it("Ausnahme-Erstattung im Provisionsmodell (ledgerModel commission mit Halle, Guthabenzweig): Zahlung und Rückbuchung laufen über revenue und wallet, nie über venue_payable", async () => {
    const m = await makeMatch({ priceCents: 8000, costCents: 8000, ledgerModel: "commission" });
    const p = m.adminA;
    await db.transaction((tx) => creditWallet(tx, p.id, { from: "bank", amountCents: 2000, kind: "adjustment", idempotencyKey: `fin-fund-c-${p.id}` }));
    await db.transaction((tx) => debitWallet(tx, p.id, { to: "revenue", amountCents: 800, kind: "match_share", matchId: m.match.id, idempotencyKey: `fin-share-c-${p.id}`, reason: "Startgebühr (Altzahlung)", actorId: p.id }));
    await seedShare(p.id, m.match.id, 800);
    await manualRefund(m.adminB.id, m.match.id, p.id, 300, "Teil-Erstattung");
    const entries = await db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, m.match.id));
    expect(entries.filter((e) => e.kind === "refund")).toHaveLength(1);
    expect(entries.some((e) => e.debitAccount === "venue_payable" || e.creditAccount === "venue_payable")).toBe(false);
  });

  it("Verlustspiel löst einen Alarm aus (Hallenkosten höher als Einnahmen)", async () => {
    const b = await settledMatch(8000);
    await recordExpense(b.adminA.id, { matchId: b.match.id, kind: "venue", amountCents: 10_000, note: "Teurere Halle" });
    await db.update(matches).set({ status: "played", startsAt: new Date(Date.now() - 3_600_000) }).where(eq(matches.id, b.match.id));
    const alerts = await getAlerts();
    const loss = alerts.find((x) => x.code === `loss:${b.match.id}`);
    expect(loss?.title).toMatch(/Verlustspiel/);
    expect(loss?.detail).toContain("-20,00");
    expect(alerts.some((x) => x.code === "unbalanced")).toBe(false);
  });

  it("CSV-Export mit Kopfzeile, Dezimalkomma und Excel-tauglichem BOM", async () => {
    const csv = await exportLedgerCsv(wide);
    expect(csv.startsWith("\uFEFFDatum;Buchungs-ID;Art;Soll;Haben;Betrag EUR;Spiel;Zahlungs-ID;Nutzer;Grund")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines.length).toBeGreaterThan(20);
    expect(csv).toMatch(/;8,00;/);
    expect(csv).toContain("venue_cost");
  });

  it("CSV: neue letzte Spalte 'Datum Berlin' passt zum Berliner Monat; die Spalte 'Datum' bleibt UTC", async () => {
    await recordExpense(a.adminA.id, { matchId: a.match.id, kind: "venue", amountCents: 123, note: "Monatsgrenze CSV" });
    await db.transaction(async (tx) => {
      await tx.execute(sql`set local socaz.ledger_maintenance = 'on'`);
      await tx.execute(sql`update ledger_entries set at = '2099-02-28T23:30:00Z' where match_id = ${a.match.id} and amount_cents = 123`);
    });
    const [header, ...lines] = (await exportLedgerCsv(monthPeriod("2099-03")!)).replace("\uFEFF", "").trim().split("\r\n");
    expect(header).toBe("Datum;Buchungs-ID;Art;Soll;Haben;Betrag EUR;Spiel;Zahlungs-ID;Nutzer;Grund;Datum Berlin");
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith("2099-02-28T23:30:00.000Z;")).toBe(true);
    expect(lines[0].endsWith(";2099-03-01 00:30")).toBe(true);
  });

  it("Monatsparser", () => {
    // Berliner Kalendermonat (Backlog 267), Einzelfälle in tests/unit/finanz-monate.test.ts
    expect(monthPeriod("2026-11")).toEqual({ from: new Date("2026-10-31T23:00:00Z"), to: new Date("2026-11-30T23:00:00Z") });
    expect(monthPeriod("2026-12")?.to.toISOString()).toBe("2026-12-31T23:00:00.000Z");
    expect(monthPeriod("2026-13")).toBeNull();
    expect(monthPeriod("abc")).toBeNull();
  });
});
