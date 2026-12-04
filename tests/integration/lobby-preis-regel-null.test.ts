import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { matches, matchParticipants } from "@/db/schema";
import { priceRules, venues } from "@/db/schema-finance";
import { bereitSperre, joinLobby, teamComplete } from "@/server/lobby";
import { createPrivateGame } from "@/server/privategame";
import { setSetting } from "@/server/settings";
import { cleanup, makeUser } from "./helpers";
import { makeVollesTeam } from "./helpers-team";

// Backlog 541/559: ist am Spiel noch kein Preis gespeichert und ergibt die Preisregel 0, verlangt der Server weder Karte noch Bezahlung (die Seite zeigt „kostenlos“).
// Frei ist nur, was auch beim Fixieren 0 bleibt: kostet die Halle des Spiels laut eigener Regel etwas, bleibt die Pflicht.

// Eigene Spieldauern, damit die Testregeln keine anderen Spiele treffen
const DAUER_NULL = 77;
const DAUER_PREIS = 78;
const DAUER_HALLE = 79;
const DAUER_OHNE_REGEL = 80;
const regeln: string[] = [];
const hallen: string[] = [];

async function regel(durationMin: number, priceCents: number, venueId: string | null = null) {
  const [r] = await db.insert(priceRules).values({ durationMin, priceCents, costCents: priceCents, venueId }).returning();
  regeln.push(r.id);
}
const schalter = async (zahlungen: boolean, karte: boolean) => {
  await setSetting(null, "payments_enabled", zahlungen);
  await setSetting(null, "card_payments_enabled", karte);
};
afterAll(async () => {
  await schalter(false, false);
  if (regeln.length) await db.delete(priceRules).where(inArray(priceRules.id, regeln));
  await cleanup();
  if (hallen.length) await db.delete(venues).where(inArray(venues.id, hallen));
});

/** Privatspiel mit vollem Heimteam in der Lobby, alle bereit, ohne Karte und ohne Zahlung; am Spiel ist kein Preis gespeichert. */
async function spiel(durationMin: number, venueId: string | null = null) {
  const cap = await makeUser("prn");
  const { team, weitere } = await makeVollesTeam(cap.id, "Heim", 4);
  const { match } = await createPrivateGame(cap.id, { city: "Essen", venueText: "E2E Regelhalle", startsAt: new Date(Date.now() + 4 * 86_400_000), durationMin: 60, rentCents: 0, teamId: team.id });
  for (const u of [cap, ...weitere]) await joinLobby(u.id, match.id).catch((e: Error) => { if (!/schon|bereits/i.test(e.message)) throw e; });
  await db.update(matchParticipants).set({ readyAt: new Date() }).where(eq(matchParticipants.matchId, match.id));
  const [row] = await db.update(matches).set({ priceCents: null, costCents: null, durationMin, venueId }).where(eq(matches.id, match.id)).returning();
  return { row, userId: cap.id, teamId: team.id };
}
const ohneAlles = { paidCents: 0, cardStatus: null };
const stand = async (s: Awaited<ReturnType<typeof spiel>>) => ({ bereit: (await bereitSperre(db as never, s.row, ohneAlles, s.userId))?.code ?? null, komplett: await teamComplete(db as never, s.row.id, s.teamId) });

describe("Preis aus der Preisregel 0, am Spiel noch nichts gespeichert", () => {
  it("Kartenmodell und Zahlungen ohne Karte: Preisregel 0 verlangt nichts, mit Preis wie bisher", async () => {
    await regel(DAUER_NULL, 0);
    await regel(DAUER_PREIS, 6000);
    const frei = await spiel(DAUER_NULL);
    const teuer = await spiel(DAUER_PREIS);
    for (const [karte, code] of [[true, "karte"], [false, "bezahlung"]] as const) {
      await schalter(true, karte);
      expect(await stand(frei), `frei, Karte ${karte}`).toEqual({ bereit: null, komplett: true });
      expect(await stand(teuer), `teuer, Karte ${karte}`).toEqual({ bereit: code, komplett: false });
    }
  });

  it("die Halle des Spiels kostet laut eigener Regel: Pflicht bleibt, auch wenn die Standardregel 0 ist", async () => {
    const [halle] = await db.insert(venues).values({ name: `E2E Regelhalle ${Date.now()}`, city: "Essen", active: true }).returning();
    hallen.push(halle.id);
    await regel(DAUER_HALLE, 0); // die Standardregel legt der Fall selbst an: sonst liefe er allein auch ohne die Hallen-Bedingung grün
    await regel(DAUER_HALLE, 6000, halle.id);
    const s = await spiel(DAUER_HALLE, halle.id);
    for (const [karte, code] of [[true, "karte"], [false, "bezahlung"]] as const) {
      await schalter(true, karte);
      expect(await stand(s), `Karte ${karte}`).toEqual({ bereit: code, komplett: false });
    }
  });

  it("offen (kein Preis am Spiel, keine Preisregel): nicht kostenlos", async () => {
    const s = await spiel(DAUER_OHNE_REGEL);
    for (const [karte, code] of [[true, "karte"], [false, "bezahlung"]] as const) {
      await schalter(true, karte);
      expect(await stand(s), `Karte ${karte}`).toEqual({ bereit: code, komplett: false });
    }
  });
});
