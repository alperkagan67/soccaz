import { afterAll, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchResults } from "@/db/schema";
import { tournamentMatches, tournamentPlayers, tournamentTeams, tournaments } from "@/db/schema-league";
import { decideTie, forfeitTournamentMatch, maybeGenerateBracket } from "@/server/tournaments";
import { cleanup, makeTeam, makeUser } from "./helpers";

// Backlog 461: die Kennung des Siegers aus der Eingabe wirkt in Großschreibung und mit Leerzeichen wie die aus der Datenbank.
afterAll(cleanup);
const DAY = 86_400_000;
const ROH = (id: string) => `  ${id.toUpperCase()} `;

/** Laufendes K.-o.-Turnier mit vier Teams (je ein Captain), Halbfinale angelegt. */
async function turnier() {
  const org = await makeUser("kvk-org");
  const [t] = await db
    .insert(tournaments)
    .values({ organizerId: org.id, name: `Kennung-Cup ${Date.now()}`, city: "Essen", startsOn: new Date(Date.now() + 6 * DAY).toISOString().slice(0, 10), format: "knockout", maxTeams: 4, status: "payment", startsAt: new Date(Date.now() + 6 * DAY), durationMin: 120, matchMinutes: 15, isPrivate: false, finalShareCents: 0, totalCents: 0, hourlyCents: 0 } as typeof tournaments.$inferInsert)
    .returning();
  for (let i = 0; i < 4; i++) {
    const cap = await makeUser("kvk-cap");
    const team = await makeTeam(cap.id, `KVK ${i}`);
    await db.insert(tournamentTeams).values({ tournamentId: t.id, teamId: team.id, captainId: cap.id, readyAt: new Date(), paidReadyAt: new Date() });
    await db.insert(tournamentPlayers).values({ tournamentId: t.id, teamId: team.id, userId: cap.id });
  }
  await db.transaction((tx) => maybeGenerateBracket(tx, t));
  await db.update(tournaments).set({ status: "running" }).where(eq(tournaments.id, t.id));
  return { t, org };
}
const halbfinale = async (tid: string) =>
  (await db.select().from(tournamentMatches).where(eq(tournamentMatches.tournamentId, tid)).orderBy(asc(tournamentMatches.round), asc(tournamentMatches.slot))).filter((r) => r.matchId && r.stage === "ko:4");

describe("Kennung des Siegers aus der Eingabe", () => {
  it("Golden Goal und Kampflos mit Großschreibung und Leerzeichen", async () => {
    const { t, org } = await turnier();
    const [erstes, zweites] = await halbfinale(t.id);
    await db.update(tournamentMatches).set({ scoreA: 1, scoreB: 1 }).where(eq(tournamentMatches.id, erstes.id));
    await decideTie(org.id, t.id, erstes.id, "gg", ROH(erstes.teamA!));
    await forfeitTournamentMatch(org.id, t.id, zweites.id, ROH(zweites.teamB!));
    const [a, b] = await halbfinale(t.id);
    expect(a.scoreA).toBe(2);
    const [spiel] = await db.select().from(matchResults).where(eq(matchResults.matchId, b.matchId!));
    expect(spiel.awayScore).toBeGreaterThan(spiel.homeScore);
  });
});
