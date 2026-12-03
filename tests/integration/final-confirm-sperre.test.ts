import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants } from "@/db/schema";
import { finalConfirm, setReady, spielSperre, teamSperre } from "@/server/lobby";
import { setSetting } from "@/server/settings";
import type { Tx } from "@/server/tx";
import { BEZAHLUNG_NICHT_MOEGLICH } from "@/server/wallet";
import { addPlayer, cleanup, makeMatch, reloadMatch } from "./helpers";

// Backlog 357/364: Seite und Aktion nutzen dieselben Sperren (spielSperre, teamSperre). Wichtigster Fall: ein kostenloses Spiel (Preis 0)
// lässt sich auch mit eingeschalteten Zahlungen bestätigen (die Seite darf es nicht sperren).
const lesend = db as unknown as Tx;
beforeEach(async () => {
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", true);
});
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

async function spiel(priceCents: number) {
  const m = await makeMatch({ hoursAhead: 72, priceCents, costCents: priceCents });
  const alle = [m.adminA, m.adminB];
  while (alle.length < 10) alle.push(await addPlayer(m.match.id, alle.length % 2 === 0 ? m.home.id : m.away.id));
  return { ...m, alle };
}
const sperre = async (matchId: string, teamId: string) => {
  const m = await reloadMatch(matchId);
  return (await spielSperre(lesend, m)) ?? (await teamSperre(lesend, m, teamId));
};

describe("Sperren der letzten Bestätigung", () => {
  for (const karte of [true, false]) {
    it(`kostenloses Spiel, Zahlungen AN, Kartenschalter ${karte ? "AN" : "AUS"}: erst Team, dann frei und bestätigbar`, async () => {
      await setSetting(null, "card_payments_enabled", karte);
      const g = await spiel(0);
      expect((await sperre(g.match.id, g.home.id))?.code).toBe("team");
      for (const p of g.alle) await setReady(p.id, g.match.id, true);
      expect(await sperre(g.match.id, g.home.id)).toBeNull();
      await finalConfirm(g.adminA.id, g.match.id);
      expect((await reloadMatch(g.match.id)).homeFinalAt).not.toBeNull();
    });
  }
  it("Preis, Zahlungen AN, Kartenschalter AUS: Sperre „bezahlung“ mit der Meldung der Aktion, auch wenn schon Geld im Spiel steht", async () => {
    await setSetting(null, "card_payments_enabled", false);
    const g = await spiel(8000);
    expect(await sperre(g.match.id, g.home.id)).toEqual({ code: "bezahlung", text: BEZAHLUNG_NICHT_MOEGLICH });
    await db.update(matchParticipants).set({ paidCents: 800 }).where(and(eq(matchParticipants.matchId, g.match.id), eq(matchParticipants.userId, g.adminA.id)));
    expect((await sperre(g.match.id, g.home.id))?.code).toBe("bezahlung");
    await expect(finalConfirm(g.adminA.id, g.match.id)).rejects.toThrow(BEZAHLUNG_NICHT_MOEGLICH);
  });
});
