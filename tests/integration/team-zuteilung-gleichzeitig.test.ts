import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { matches, matchParticipants, teamMembers, teams } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { matchOptions } from "@/db/schema-matchmaking";
import { mergeTeams } from "@/server/admin";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { assignSubstitute, randomSplit } from "@/server/lobby";
import { joinPrivateGame } from "@/server/privategame";
import { altesPrivatspiel as createPrivateGame } from "./helpers-privat-alt";
import { proposeOption, voteOption } from "@/server/scheduling";
import { setSetting } from "@/server/settings";
import { DomainError } from "@/server/teams";
import { cleanup, grantVenueAccess, makeTeam, makeUser } from "./helpers";

// Backlog 416: assignSubstitute und randomSplit setzen team_id unter der Spielsperre (Fremdschlüssel -> Team) gegen mergeTeams (Team -> Spiele). Fix: Teamzeile teilen-sperren ohne Warten (Spiel vor Team).
// Ohne den Fix: Verklemmung 40P01 als roher Fehler (Mutationsnachweis).
beforeAll(async () => {
  await setSetting(null, "payments_enabled", false);
});
const meldung = (e: unknown) => (e instanceof Error ? `${e.message} ${(e as { cause?: Error }).cause?.message ?? ""}` : String(e)).replace(/\s+/g, " ").slice(-170);
const art = (r: PromiseSettledResult<unknown>) => (r.status === "fulfilled" ? "ok" : r.reason instanceof DomainError ? "fachlich" : `ROH ${meldung(r.reason)}`);

afterAll(async () => {
  await db.execute(sql`delete from venue_access where venue_id in (select id from venues where name like 'E2E Hallenort416 %')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E Hallenort416 %'`);
  await cleanup();
});

async function duel() {
  const city = `Hallenort416-${Math.random().toString(36).slice(2, 8)}`;
  const a = await makeUser("k416a");
  const b = await makeUser("k416b");
  const manager = await makeUser("k416m");
  const mitglied = await makeUser("k416x");
  const ta = await makeTeam(a.id, "K413L A");
  const tb = await makeTeam(b.id, "K413L B");
  await db.insert(teamMembers).values({ teamId: ta.id, userId: mitglied.id, role: "player" });
  await db.update(teams).set({ city }).where(inArray(teams.id, [ta.id, tb.id]));
  const [v] = await db.insert(venues).values({ name: `E2E Hallenort416 ${manager.id.slice(0, 6)}`, city, isPartner: true }).returning();
  await grantVenueAccess(v.id, manager.id);
  const id = await challengeTeam(a.id, ta.id, tb.id);
  await acceptChallenge(b.id, id);
  await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
  const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
  await voteOption(b.id, id, opt.id);
  return { a, mitglied, ta, id };
}


/** Zwei Vorgänge fest verschränken: ein Halter hält das Spiel, erst `erst` (wartet aufs Spiel), dann `danach` (sperrt Team, wartet aufs Spiel). */
async function verschraenkt(matchId: string, erst: () => Promise<unknown>, danach: () => Promise<unknown>) {
  let halterPid = 0;
  const warten = async (n: number) => {
    for (let i = 0; i < 200; i++) {
      const r = await db.execute(sql`
        with recursive kette(pid) as (
          select pid from pg_stat_activity where ${halterPid} = any(pg_blocking_pids(pid))
          union
          select a.pid from pg_stat_activity a join kette k on k.pid = any(pg_blocking_pids(a.pid))
        ) select count(*)::int as n from kette`);
      if (((r.rows[0] as { n: number }).n ?? 0) >= n) return;
      await new Promise((res) => setTimeout(res, 25));
    }
    throw new Error(`es warten nicht ${n} Vorgänge`);
  };
  let freigeben!: () => void;
  const frei = new Promise<void>((res) => (freigeben = res));
  let gesperrt!: () => void;
  const istGesperrt = new Promise<void>((res) => (gesperrt = res));
  const halter = db.transaction(async (tx) => {
    halterPid = ((await tx.execute(sql`select pg_backend_pid() as pid`)).rows[0] as { pid: number }).pid;
    await tx.select({ id: matches.id }).from(matches).where(eq(matches.id, matchId)).for("update");
    gesperrt();
    await frei;
  });
  await istGesperrt;
  const a = Promise.allSettled([erst()]);
  await warten(1);
  const b = Promise.allSettled([danach()]);
  await warten(2);
  freigeben();
  await halter;
  return [(await a)[0], (await b)[0]].map(art);
}

describe("Backlog 416: Zuteilung unter der Spielsperre gegen mergeTeams", () => {
  it("assignSubstitute gegen mergeTeams: kein roher Fehler", async () => {
    const d = await duel();
    const gast = await makeUser("k416gast");
    await db.insert(matchParticipants).values({ matchId: d.id, userId: gast.id, teamId: null, isSubstitute: true });
    const admin = await makeUser("k416adm", "admin");
    const ziel = await makeTeam((await makeUser("k416z")).id, "K416 Ziel");
    const res = await verschraenkt(d.id, () => assignSubstitute(d.a.id, d.id, gast.id, d.ta.id), () => mergeTeams(admin.id, d.ta.id, ziel.id));
    expect(res).not.toContainEqual(expect.stringMatching(/^ROH/));
  }, 60_000);

  it("randomSplit (Privatspiel) gegen mergeTeams eines Spiel-Teams: kein roher Fehler", async () => {
    const orga = await makeUser("k416orga");
    const { match, token } = await createPrivateGame(orga.id, { city: "Essen", venueText: "Soccerhalle Test", startsAt: new Date(Date.now() + 4 * 86_400_000), durationMin: 60, rentCents: 12_000 });
    for (let i = 0; i < 3; i++) await joinPrivateGame((await makeUser("k416p")).id, token);
    const admin = await makeUser("k416adm2", "admin");
    const ziel = await makeTeam((await makeUser("k416z2")).id, "K416 Ziel 2");
    const res = await verschraenkt(match.id, () => randomSplit(orga.id, match.id), () => mergeTeams(admin.id, match.homeTeamId, ziel.id));
    expect(res).not.toContainEqual(expect.stringMatching(/^ROH/));
  }, 60_000);
});
