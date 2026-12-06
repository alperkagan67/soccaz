import { afterAll, describe, expect, it } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { matches, matchParticipants, teamMembers, teams } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { matchOptions } from "@/db/schema-matchmaking";
import { mergeTeams } from "@/server/admin";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { joinAsSubstitute, joinLobby } from "@/server/lobby";
import { proposeOption, voteOption } from "@/server/scheduling";
import { leaveTeam, removeMember } from "@/server/team-admin";
import { DomainError } from "@/server/teams";
import { cleanup, grantVenueAccess, makeTeam, makeUser } from "./helpers";
import { fuelleTeam } from "./helpers-team";

// Backlog 413 (Rest): mergeTeams, leaveTeam und removeMember (Team FOR UPDATE) gegen joinLobby (Spiel FOR UPDATE, dann Einfügen mit Team-Fremdschlüssel). Ohne Teamsperre im Beitritt: Verklemmung mit der
// Zusammenführung und Teilnehmer ohne Mitgliedschaft. joinLobby sperrt deshalb nach dem Spiel die Team-Zeile (FOR SHARE NOWAIT) und liest die Mitgliedschaft darunter.
const meldung = (e: unknown) => (e instanceof Error ? `${e.message} ${(e as { cause?: Error }).cause?.message ?? ""}` : String(e)).replace(/\s+/g, " ").slice(-170);
const art = (r: PromiseSettledResult<unknown>) => (r.status === "fulfilled" ? "ok" : r.reason instanceof DomainError ? "fachlich" : `ROH ${meldung(r.reason)}`);

afterAll(async () => {
  await db.execute(sql`delete from venue_access where venue_id in (select id from venues where name like 'E2E Hallenort413L %')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E Hallenort413L %'`);
  await cleanup();
});

async function duel() {
  const city = `Hallenort413L-${Math.random().toString(36).slice(2, 8)}`;
  const a = await makeUser("k413la");
  const b = await makeUser("k413lb");
  const manager = await makeUser("k413lm");
  const mitglied = await makeUser("k413lx");
  const ta = await makeTeam(a.id, "K413L A");
  const tb = await makeTeam(b.id, "K413L B");
  await db.insert(teamMembers).values({ teamId: ta.id, userId: mitglied.id, role: "player" });
  await db.update(teams).set({ city }).where(inArray(teams.id, [ta.id, tb.id]));
  const [v] = await db.insert(venues).values({ name: `E2E Hallenort413L ${manager.id.slice(0, 6)}`, city, isPartner: true }).returning();
  await grantVenueAccess(v.id, manager.id);
  const id = await challengeTeam(a.id, ta.id, tb.id);
  await acceptChallenge(b.id, id);
  await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
  const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
  await voteOption(b.id, id, opt.id);
  return { a, mitglied, ta, id };
}

/** Teilnehmer des Spiels für ein Team, in dem sie nicht (mehr) Mitglied sind. */
async function ohneMitgliedschaft(matchId: string) {
  const p = await db.select({ userId: matchParticipants.userId, teamId: matchParticipants.teamId }).from(matchParticipants).where(eq(matchParticipants.matchId, matchId));
  let n = 0;
  for (const x of p) {
    if (!x.teamId) continue;
    const m = await db.select().from(teamMembers).where(and(eq(teamMembers.userId, x.userId), eq(teamMembers.teamId, x.teamId)));
    if (m.length === 0) n++;
  }
  return n;
}

describe("Backlog 413: Team-Vorgänge (FOR UPDATE) gegen joinLobby", () => {
  it("feste Verschränkung mergeTeams gegen joinLobby: keine Verklemmung", async () => {
    const d = await duel();
    const admin = await makeUser("k413ladm", "admin");
    const ziel = await makeTeam((await makeUser("k413lz")).id, "K413L Ziel");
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
      await tx.select({ id: matches.id }).from(matches).where(eq(matches.id, d.id)).for("update");
      gesperrt();
      await frei;
    });
    await istGesperrt;
    // joinLobby wartet zuerst auf das Spiel; die Zusammenführung sperrt danach das Team und wartet ebenfalls auf das Spiel
    const beitritt = Promise.allSettled([joinLobby(d.mitglied.id, d.id)]);
    await warten(1);
    const zusammen = Promise.allSettled([mergeTeams(admin.id, d.ta.id, ziel.id)]);
    await warten(2);
    freigeben();
    await halter;
    const res = [(await beitritt)[0], (await zusammen)[0]];
    expect(res.map(art), "joinLobby / mergeTeams").not.toContainEqual(expect.stringMatching(/^ROH/));
  }, 60_000);

  it("Zufallsläufe mergeTeams gegen joinLobby: keine rohen Fehler, kein Teilnehmer ohne Mitgliedschaft", async () => {
    const admin = await makeUser("k413ladm2", "admin");
    const befund: string[] = [];
    for (let runde = 0; runde < 20; runde++) {
      const d = await duel();
      const ziel = await makeTeam((await makeUser("k413lz2")).id, "K413L Ziel");
      const res = await Promise.allSettled([joinLobby(d.mitglied.id, d.id), mergeTeams(admin.id, d.ta.id, ziel.id)]);
      for (const r of res.map(art)) if (r.startsWith("ROH")) befund.push(`Runde ${runde}: ${r}`);
      const n = await ohneMitgliedschaft(d.id);
      if (n > 0) befund.push(`Runde ${runde}: ${n} Teilnehmer ohne Mitgliedschaft`);
    }
    expect(befund, befund.join(" | ")).toEqual([]);
  }, 180_000);

  for (const [name, aktion] of [
    ["leaveTeam", (d: Awaited<ReturnType<typeof duel>>) => leaveTeam(d.mitglied.id, d.ta.id)],
    ["removeMember", (d: Awaited<ReturnType<typeof duel>>) => removeMember(d.a.id, d.ta.id, d.mitglied.id)],
  ] as const) {
    it(`Zufallsläufe ${name} gegen joinLobby: keine rohen Fehler, kein Teilnehmer ohne Mitgliedschaft`, async () => {
      const befund: string[] = [];
      for (let runde = 0; runde < 20; runde++) {
        const d = await duel();
        const res = await Promise.allSettled([joinLobby(d.mitglied.id, d.id), aktion(d)]);
        for (const r of res.map(art)) if (r.startsWith("ROH")) befund.push(`Runde ${runde}: ${r}`);
        const n = await ohneMitgliedschaft(d.id);
        if (n > 0) befund.push(`Runde ${runde}: ${n} Teilnehmer ohne Mitgliedschaft (${res.map(art).join("/")})`);
      }
      expect(befund, befund.join(" | ")).toEqual([]);
    }, 180_000);
  }

  it("hält jemand die Team-Zeile (wie leaveTeam), bricht der Beitritt nach kurzen Wiederholungen mit der Meldung ab statt zu warten", async () => {
    const d = await duel();
    let freigeben!: () => void;
    const frei = new Promise<void>((res) => (freigeben = res));
    let gesperrt!: () => void;
    const istGesperrt = new Promise<void>((res) => (gesperrt = res));
    const halter = db.transaction(async (tx) => {
      await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, d.ta.id)).for("update");
      gesperrt();
      await frei;
    });
    await istGesperrt;
    const lauf = joinLobby(d.mitglied.id, d.id).then(() => "ok", (e: unknown) => e);
    const ergebnis = await Promise.race([lauf, new Promise((res) => setTimeout(() => res("wartet"), 20_000))]);
    freigeben();
    await halter;
    await lauf;
    expect(ergebnis).toBeInstanceOf(DomainError);
    expect((ergebnis as Error).message).toMatch(/gleich noch einmal/);
  }, 60_000);

  it("zwei Mitglieder desselben Teams treten gleichzeitig bei: beide kommen hinein (FOR SHARE blockiert sich nicht)", async () => {
    const d = await duel();
    const zweite = await makeUser("k413l2");
    await db.insert(teamMembers).values({ teamId: d.ta.id, userId: zweite.id, role: "player" });
    const res = await Promise.allSettled([joinLobby(d.mitglied.id, d.id), joinLobby(zweite.id, d.id)]);
    expect(res.map(art)).toEqual(["ok", "ok"]);
  }, 60_000);

  it("Einspringer (joinAsSubstitute) gegen mergeTeams: keine rohen Fehler, kein Teilnehmer ohne Mitgliedschaft", async () => {
    const admin = await makeUser("k413ladm3", "admin");
    const befund: string[] = [];
    for (let runde = 0; runde < 10; runde++) {
      const d = await duel();
      await db.update(matches).set({ visibility: "public" }).where(eq(matches.id, d.id));
      await fuelleTeam(d.ta.id);
      const ziel = await makeTeam((await makeUser("k413lz3")).id, "K413L Ziel");
      const gast = await makeUser("k413lg");
      const res = await Promise.allSettled([joinAsSubstitute(gast.id, d.id), mergeTeams(admin.id, d.ta.id, ziel.id)]);
      for (const r of res.map(art)) if (r.startsWith("ROH")) befund.push(`Runde ${runde}: ${r}`);
      const n = await ohneMitgliedschaft(d.id);
      if (n > 0) befund.push(`Runde ${runde}: ${n} ohne Mitgliedschaft`);
    }
    expect(befund, befund.join(" | ")).toEqual([]);
  }, 180_000);
});
