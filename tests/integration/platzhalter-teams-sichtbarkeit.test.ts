import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { matches, teams } from "@/db/schema";
import { leagues, proApplications, proEvents } from "@/db/schema-league";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { addTeamToLeague, createLeague, joinLeague, leagueTable, listLeagues } from "@/server/leagues";
import { applyToProEvent, createProEvent, drawProEvent, getProEvent } from "@/server/pro-events";
import { cleanup, makeTeam, makeUser } from "./helpers";

// Backlog 402: Teams mit kind "private" (Platzhalter und Spiel-Teams von Privatspielen) nehmen nicht teil und erscheinen nicht.

afterAll(async () => {
  await db.delete(leagues).where(sql`${leagues.name} like 'E2E PH %'`);
  await db.delete(proEvents).where(sql`${proEvents.title} like 'E2E PH %'`);
  await cleanup();
});

const tage = (n: number) => new Date(Date.now() + n * 86_400_000);
const tag = (n: number) => tage(n).toISOString().slice(0, 10);
const zuPlatzhalter = (id: string) => db.update(teams).set({ kind: "private" }).where(eq(teams.id, id));

/** Captain mit echtem Team und Captain mit Spiel-Team (kind "private"). */
async function paar() {
  const [a, b] = [await makeUser("ph"), await makeUser("ph")];
  const echt = await makeTeam(a.id, "PH Echt");
  const platzhalter = await makeTeam(b.id, "PH Spielteam");
  await zuPlatzhalter(platzhalter.id);
  return { a, b, echt, platzhalter };
}

describe("Herausforderung", () => {
  it("weder als eigenes Team noch als Ziel; es entsteht kein Spiel", async () => {
    const { a, b, echt, platzhalter } = await paar();
    await expect(challengeTeam(b.id, platzhalter.id, echt.id)).rejects.toThrow("Team nicht gefunden");
    await expect(challengeTeam(a.id, echt.id, platzhalter.id)).rejects.toThrow("Team nicht gefunden");
    expect(await db.select({ id: matches.id }).from(matches).where(eq(matches.homeTeamId, echt.id))).toEqual([]);
    expect(await db.select({ id: matches.id }).from(matches).where(eq(matches.homeTeamId, platzhalter.id))).toEqual([]);
  });

  it("eine bestehende Herausforderung mit einem Spiel-Team kann nicht angenommen werden", async () => {
    const [a, b] = [await makeUser("ph"), await makeUser("ph")];
    const [heim, gast] = [await makeTeam(a.id, "PH Heim"), await makeTeam(b.id, "PH Gast")];
    const matchId = await challengeTeam(a.id, heim.id, gast.id);
    await zuPlatzhalter(heim.id);
    await expect(acceptChallenge(b.id, matchId)).rejects.toThrow("nicht mehr offen");
  });
});

describe("Liga", () => {
  it("kein Beitritt, weder durch den Captain noch durch die Verwaltung", async () => {
    const { b, platzhalter } = await paar();
    const admin = await makeUser("phadm", "admin");
    const liga = await createLeague(admin.id, { name: "E2E PH Liga", city: "Essen", startsOn: tag(-5), endsOn: tag(20), openJoin: true });
    await expect(joinLeague(b.id, liga.id, platzhalter.id)).rejects.toThrow("Team nicht gefunden");
    await expect(addTeamToLeague(admin.id, liga.id, platzhalter.id)).rejects.toThrow("Team nicht gefunden");
    expect(await leagueTable(liga.id)).toEqual([]);
  });

  it("ein bestehender Eintrag steht weder in der Tabelle noch in der Teamzahl", async () => {
    const { a, echt } = await paar();
    const c = await makeUser("ph");
    const alt = await makeTeam(c.id, "PH Alt");
    const admin = await makeUser("phadm", "admin");
    const liga = await createLeague(admin.id, { name: "E2E PH Bestand", city: "Essen", startsOn: tag(-5), endsOn: tag(20), openJoin: true });
    await joinLeague(a.id, liga.id, echt.id);
    await joinLeague(c.id, liga.id, alt.id);
    await zuPlatzhalter(alt.id);
    expect((await leagueTable(liga.id)).map((r) => r.team_id)).toEqual([echt.id]);
    expect((await listLeagues()).find((l) => l.id === liga.id)?.teams).toBe(1);
  });
});

describe("Liga: Spiele in der Tabelle", () => {
  it("ein Spiel gegen ein Spiel-Team zählt auch für das echte Team nicht", async () => {
    const [a, b, c] = [await makeUser("ph"), await makeUser("ph"), await makeUser("ph")];
    const [eins, zwei, alt] = [await makeTeam(a.id, "PH Eins"), await makeTeam(b.id, "PH Zwei"), await makeTeam(c.id, "PH Drei")];
    const admin = await makeUser("phadm", "admin");
    const liga = await createLeague(admin.id, { name: "E2E PH Spiele", city: "Essen", startsOn: tag(-5), endsOn: tag(20), openJoin: true });
    for (const [u, t] of [[a, eins], [b, zwei], [c, alt]] as const) await joinLeague(u.id, liga.id, t.id);
    const gestern = tage(-1);
    for (const [heim, gast] of [[eins, zwei], [eins, alt], [alt, zwei]]) {
      const [m] = await db.insert(matches).values({ homeTeamId: heim.id, awayTeamId: gast.id, startsAt: gestern, durationMin: 60, status: "played", visibility: "public", finalizedAt: gestern }).returning();
      await db.execute(sql`insert into match_results (match_id, home_score, away_score, confirmed_home, confirmed_away) values (${m.id}, 3, 1, true, true)`);
    }
    await zuPlatzhalter(alt.id);
    const zeilen = Object.fromEntries((await leagueTable(liga.id)).map((r) => [r.team_id, [r.played, r.points, r.gf, r.ga]]));
    expect(zeilen).toEqual({ [eins.id]: [1, 3, 3, 1], [zwei.id]: [1, 0, 1, 3] });
  });
});

describe("Profi-Tag", () => {
  async function profiTag() {
    const admin = await makeUser("phadm", "admin");
    const chef = await makeUser("ph");
    const profis = await makeTeam(chef.id, "PH Profis");
    await db.update(teams).set({ isVerified: true }).where(eq(teams.id, profis.id));
    const event = await createProEvent(admin.id, { title: "E2E PH Profi-Tag", proTeamId: profis.id, city: "Essen", startsAt: tage(12), slots: 2, slotMinutes: 60, applyUntil: tage(10) });
    return { admin, event };
  }

  it("keine Bewerbung", async () => {
    const { b, platzhalter } = await paar();
    const { event } = await profiTag();
    await expect(applyToProEvent(b.id, event.id, platzhalter.id)).rejects.toThrow("Team nicht gefunden");
    expect(await db.select().from(proApplications).where(eq(proApplications.eventId, event.id))).toEqual([]);
  });

  it("eine bestehende Bewerbung wird weder angezeigt noch gelost", async () => {
    const { a, echt } = await paar();
    const c = await makeUser("ph");
    const alt = await makeTeam(c.id, "PH Alt Profi");
    const { admin, event } = await profiTag();
    await applyToProEvent(a.id, event.id, echt.id);
    await applyToProEvent(c.id, event.id, alt.id);
    await zuPlatzhalter(alt.id);
    expect((await getProEvent(event.id))?.applicants.map((x) => x.teamId)).toEqual([echt.id]);
    await drawProEvent(admin.id, event.id, () => 0);
    expect(await db.select({ id: matches.id }).from(matches).where(and(eq(matches.awayTeamId, alt.id)))).toEqual([]);
    expect(await db.select({ id: matches.id }).from(matches).where(eq(matches.awayTeamId, echt.id))).toHaveLength(1);
  });
});
