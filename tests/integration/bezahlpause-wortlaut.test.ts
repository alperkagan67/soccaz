import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches } from "@/db/schema";
import { LOBBY_PAUSE_TEXT } from "@/lib/lobby-pause";
import { setReady } from "@/server/lobby";
import { setSetting } from "@/server/settings";
import { BEZAHLUNG_NICHT_MOEGLICH } from "@/server/wallet";
import { addPlayer, cleanup, makeMatch } from "./helpers";

// Backlog 361: Bei pausierter Kartenzahlung sagt der Server dasselbe wie der Hinweis in der Lobby. Wo nichts „wieder geht“ (Altgeld, Altspiel), bleibt die Meldung neutral.
const schalter = async (payments: boolean, card: boolean) => {
  await setSetting(null, "payments_enabled", payments);
  await setSetting(null, "card_payments_enabled", card);
};
beforeEach(() => schalter(true, false));
afterAll(async () => {
  await schalter(false, false);
  await cleanup();
});

const meldung = async (userId: string, matchId: string) =>
  setReady(userId, matchId, true).then(
    () => "",
    (e: Error) => e.message,
  );
const spiel = (extra: { legacy?: boolean } = {}) => makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000, ...extra });

describe("Meldung nach „Bereit“ bei Zahlungen AN, Karte AUS", () => {
  it("Pause: genau der Hinweistext der Lobby", async () => {
    const m = await spiel();
    expect(await meldung(m.adminA.id, m.match.id)).toBe(LOBBY_PAUSE_TEXT);
  });

  it("Altgeld im Spiel: neutral, auch bei eingeschalteter Karte", async () => {
    for (const karte of [false, true]) {
      await schalter(true, karte);
      const m = await spiel();
      const alt = await addPlayer(m.match.id, m.home.id);
      await db.update(matchParticipants).set({ paidCents: 800 }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, alt.id)));
      expect(await meldung(m.adminA.id, m.match.id), `Karte ${karte}`).toBe(BEZAHLUNG_NICHT_MOEGLICH);
    }
  });

  it("Altspiel: neutral", async () => {
    const m = await spiel();
    await db.update(matches).set({ legacyShareModel: true }).where(eq(matches.id, m.match.id));
    expect(await meldung(m.adminA.id, m.match.id)).toBe(BEZAHLUNG_NICHT_MOEGLICH);
  });
});
