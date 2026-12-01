import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches } from "@/db/schema";
import { ledgerEntries } from "@/db/schema-finance";
import { BEZAHLUNG_NICHT_MOEGLICH } from "@/server/wallet";
import { cancelMatch, finalConfirm, setReady } from "@/server/lobby";
import { closeLobbiesAtDeadline } from "@/server/scheduled";
import { setSetting } from "@/server/settings";
import { abortDeadline, fixDeadline } from "@/lib/deadlines";
import { JOBS, SCHEDULE } from "@/server/jobs";
import { addPlayer, cleanup, makeMatch, reloadMatch } from "./helpers";

// 012 M6b (1c-ii-b): Es gibt keinen Guthaben-Weg mehr. Bezahlt wird nur per Karte; ist die Karte abgeschaltet (Zahlungen AN, Karte AUS), ist Bezahlen
// gerade nicht möglich (Backlog 209). Nichts wird vom Guthaben gebucht, abgerechnet oder erstattet.

const schalter = async (payments: boolean, card: boolean) => {
  await setSetting(null, "payments_enabled", payments);
  await setSetting(null, "card_payments_enabled", card);
};
beforeEach(() => schalter(true, false));
afterAll(async () => {
  await schalter(false, false);
  await cleanup();
});

const buchungen = (matchId: string) => db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, matchId));
const platz = async (matchId: string, userId: string) => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId))))[0];

/** Privatspiel (Veranstalter ist Admin beider Teams) mit vier Spielern je Team. */
async function privatspiel(hoursAhead: number, priceCents = 8000) {
  const m = await makeMatch({ hoursAhead, priceCents, costCents: priceCents });
  await db.update(matches).set({ kind: "private" }).where(eq(matches.id, m.match.id));
  const alle = [m.adminA, m.adminB];
  for (let i = 0; i < 3; i++) alle.push(await addPlayer(m.match.id, m.home.id), await addPlayer(m.match.id, m.away.id));
  return { ...m, alle };
}

describe("Zahlungen AN, Karte AUS: Bezahlen ist gerade nicht möglich", () => {
  it("neues Bereit wird mit dem neutralen Text abgewiesen; nichts gebucht, nicht bereit", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    await expect(setReady(m.adminA.id, m.match.id, true)).rejects.toThrow(BEZAHLUNG_NICHT_MOEGLICH);
    expect((await platz(m.match.id, m.adminA.id)).readyAt).toBeNull();
    expect(await buchungen(m.match.id)).toHaveLength(0);
    expect(BEZAHLUNG_NICHT_MOEGLICH).not.toMatch(/Guthaben|Support|Aufladen/);
  });

  it("die letzte Bestätigung wird abgewiesen, nichts fixiert, nichts abgerechnet (auch bei kurzem Vorlauf)", async () => {
    const m = await privatspiel(30);
    await expect(finalConfirm(m.adminA.id, m.match.id)).rejects.toThrow(BEZAHLUNG_NICHT_MOEGLICH);
    const nach = await reloadMatch(m.match.id);
    expect([nach.homeFinalAt, nach.finalShareCents, nach.settledAt]).toEqual([null, null, null]);
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });

  it("ein kostenloses Spiel bleibt bedienbar: Bereit und Bestätigen ohne Buchung", async () => {
    const m = await privatspiel(30, 0);
    for (const p of m.alle) await setReady(p.id, m.match.id, true);
    await finalConfirm(m.adminA.id, m.match.id);
    expect((await reloadMatch(m.match.id)).homeFinalAt).not.toBeNull();
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });
});

describe("Frist-Job und Absage ohne Guthaben", () => {
  it("Kartenspiel zur Frist nicht bereit: Absage, Grund nennt keine Erstattung, keine Buchung", async () => {
    await schalter(true, true);
    const m = await makeMatch({ hoursAhead: 100, priceCents: 8000, costCents: 8000 });
    await closeLobbiesAtDeadline(new Date(Math.max(fixDeadline(m.match.startsAt).getTime(), abortDeadline(m.match.startsAt).getTime()) + 60_000));
    const nach = await reloadMatch(m.match.id);
    expect(nach.status).toBe("cancelled");
    expect(nach.cancelReason).toMatch(/Es wurde nichts abgebucht/);
    expect(nach.cancelReason).not.toMatch(/Anteil zurück|bezahlt/);
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });

  it("eine Absage durch den Captain bewegt kein Geld", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    await cancelMatch(m.adminA.id, m.match.id, "Halle gesperrt");
    expect((await reloadMatch(m.match.id)).status).toBe("cancelled");
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });

  it("den Abrechnungs-Job gibt es nicht mehr", () => {
    expect(Object.keys(JOBS)).not.toContain("settle-matches");
    expect(Object.keys(SCHEDULE)).not.toContain("settle-matches");
  });
});
