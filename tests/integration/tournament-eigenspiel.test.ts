import { afterAll, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchResults, matches, teamMembers } from "@/db/schema";
import { tournamentMatches, tournamentPlayers, tournamentTeams, tournaments } from "@/db/schema-league";
import { EIGENSPIEL_TEXT } from "@/lib/eigenspiel";
import { decideResult, endMatch, getMatchPage, recordEvent, submitResult, submitScore, undoLastEvent } from "@/server/results";
import { decideShootout, decideTie, forfeitTournamentMatch, maybeGenerateBracket } from "@/server/tournaments";
import { cleanup, makeTeam, makeUser } from "./helpers";

// Eigenspiel-Sperre (Entscheid t2q 2026-12-01): In einem Turnierspiel eines eigenen Teams ist NIEMAND Schiedsrichter: nicht der Veranstalter, nicht der Plattform-Admin.
// Alle Wege: Ergebnis (submit), Tore/Ereignisse, Abpfiff, Entscheidung (decide), Golden Goal/Neunmeter (decideTie, decideShootout), Kampflos. Wer stattdessen darf: ein Admin ohne Bezug zu beiden Teams.
// Als Team-Admin (Captain) bleibt der gewöhnliche Weg "melden, das andere Team bestätigt" wie bei jedem Captain.
afterAll(cleanup);
const DAY = 86_400_000;
type Art = "mitglied" | "kader";

async function turnier() {
  const org = await makeUser("es-org");
  const admin = await makeUser("es-adm", "admin");
  const [t] = await db
    .insert(tournaments)
    .values({ organizerId: org.id, name: `Eigen-Cup ${Date.now()}`, city: "Essen", startsOn: new Date(Date.now() + 6 * DAY).toISOString().slice(0, 10), format: "knockout", maxTeams: 4, status: "payment", startsAt: new Date(Date.now() + 6 * DAY), durationMin: 120, matchMinutes: 15, isPrivate: false, finalShareCents: 0, totalCents: 0, hourlyCents: 0 } as typeof tournaments.$inferInsert)
    .returning();
  for (let i = 0; i < 4; i++) {
    const cap = await makeUser("es-cap");
    const team = await makeTeam(cap.id, `ES ${i}`);
    await db.insert(tournamentTeams).values({ tournamentId: t.id, teamId: team.id, captainId: cap.id, readyAt: new Date(), paidReadyAt: new Date() });
    await db.insert(tournamentPlayers).values({ tournamentId: t.id, teamId: team.id, userId: cap.id });
  }
  await db.transaction((tx) => maybeGenerateBracket(tx, t));
  return { t, org, admin };
}
const rows = (tid: string) => db.select().from(tournamentMatches).where(eq(tournamentMatches.tournamentId, tid)).orderBy(asc(tournamentMatches.round), asc(tournamentMatches.slot));
const halbfinale = async (tid: string) => (await rows(tid)).filter((r) => r.matchId && r.stage === "ko:4");

async function beteiligen(userId: string, tid: string, teamId: string, art: Art) {
  if (art === "mitglied") await db.insert(teamMembers).values({ teamId, userId, role: "player" });
  else await db.insert(tournamentPlayers).values({ tournamentId: tid, teamId, userId });
}

async function alleWegeGesperrt(userId: string, tid: string, m: { id: string; matchId: string | null; teamA: string | null }) {
  const matchId = m.matchId!;
  const gesperrt = EIGENSPIEL_TEXT;
  await expect(submitResult(userId, matchId, 2, 1), "Ergebnis").rejects.toThrow(gesperrt);
  await expect(submitScore(userId, matchId, [{ teamId: m.teamA!, scorerId: null, minute: null }]), "Ergebnis mit Toren").rejects.toThrow(gesperrt);
  await expect(recordEvent(userId, matchId, { type: "goal", teamId: m.teamA! }), "Ereignis").rejects.toThrow(gesperrt);
  await expect(undoLastEvent(userId, matchId), "Ereignis zurück").rejects.toThrow(gesperrt);
  await expect(endMatch(userId, matchId), "Abpfiff").rejects.toThrow(gesperrt);
  await expect(decideResult(userId, matchId, 2, 1, "Test Entscheidung"), "Entscheidung").rejects.toThrow(gesperrt);
  await expect(forfeitTournamentMatch(userId, tid, m.id, m.teamA!), "Kampflos").rejects.toThrow(gesperrt);
  expect(await db.select().from(matchResults).where(eq(matchResults.matchId, matchId))).toHaveLength(0);
}

describe.each(["mitglied", "kader"] as const)("Eigenspiel-Sperre, Beteiligung als %s", (art) => {
  it("Veranstalter und Plattform-Admin: alle Wege abgewiesen, auch Golden Goal und Neunmeter; im anderen Spiel unverändert Schiedsrichter", async () => {
    for (const wer of ["org", "admin"] as const) {
      const ctx = await turnier();
      const person = ctx[wer];
      const [eigen, fremd] = await halbfinale(ctx.t.id);
      await beteiligen(person.id, ctx.t.id, eigen.teamA!, art);
      await alleWegeGesperrt(person.id, ctx.t.id, eigen);

      // Gleichstand im eigenen Spiel (der andere Admin trägt 0:0 ein): Golden Goal, Neunmeter und der alte Name abgewiesen
      const anderer = wer === "org" ? ctx.admin : ctx.org;
      await endMatch(anderer.id, eigen.matchId!);
      for (const sieger of [eigen.teamA!, eigen.teamB!]) {
        await expect(decideTie(person.id, ctx.t.id, eigen.id, "gg", sieger)).rejects.toThrow(EIGENSPIEL_TEXT);
        await expect(decideTie(person.id, ctx.t.id, eigen.id, "9m", sieger, null)).rejects.toThrow(EIGENSPIEL_TEXT);
        await expect(decideShootout(person.id, ctx.t.id, eigen.id, sieger)).rejects.toThrow(EIGENSPIEL_TEXT);
      }
      expect((await rows(ctx.t.id)).find((r) => r.id === eigen.id)!.decidedBy).toBeNull();
      // wer keinen Bezug hat, darf
      await decideTie(anderer.id, ctx.t.id, eigen.id, "9m", eigen.teamB!);
      expect((await rows(ctx.t.id)).find((r) => r.id === eigen.id)!.decidedBy).toBe("9m");
      // im Spiel zweier anderer Teams bleibt alles wie bisher
      await submitResult(person.id, fremd.matchId!, 3, 1);
      expect((await db.select().from(matches).where(eq(matches.id, fremd.matchId!)))[0].status).toBe("played");
    }
  });
  it("Seite: keine Schiedsrichter-Knöpfe, Hinweis-Merkmal gesetzt; im fremden Spiel nicht", async () => {
    const ctx = await turnier();
    const [eigen, fremd] = await halbfinale(ctx.t.id);
    await beteiligen(ctx.admin.id, ctx.t.id, eigen.teamB!, art);
    const e = (await getMatchPage(eigen.matchId!, { id: ctx.admin.id, role: "admin" }))!.viewer!;
    expect([e.eigenspiel, e.canDecide, e.canRecord, e.canSubmit]).toEqual([true, false, false, false]);
    const f = (await getMatchPage(fremd.matchId!, { id: ctx.admin.id, role: "admin" }))!.viewer!;
    expect([f.eigenspiel, f.canDecide, f.canRecord]).toEqual([false, true, true]);
  });
});

describe("Eigenspiel-Sperre: Captain", () => {
  it("der Veranstalter als Team-Admin meldet wie jeder Captain (nicht endgültig), entscheidet aber nicht: kein Abpfiff als Schiedsrichter, keine Entscheidung, kein Kampflos, kein Tie-Break", async () => {
    const { t, org } = await turnier();
    const [eigen] = await halbfinale(t.id);
    await db.insert(teamMembers).values({ teamId: eigen.teamA!, userId: org.id, role: "admin" });
    await db.update(matches).set({ startsAt: new Date(Date.now() - 3_600_000) }).where(eq(matches.id, eigen.matchId!));
    await expect(decideResult(org.id, eigen.matchId!, 5, 0, "Test Entscheidung")).rejects.toThrow(EIGENSPIEL_TEXT);
    await expect(forfeitTournamentMatch(org.id, t.id, eigen.id, eigen.teamA!)).rejects.toThrow(EIGENSPIEL_TEXT);
    await submitResult(org.id, eigen.matchId!, 5, 0);
    const [r] = await db.select().from(matchResults).where(eq(matchResults.matchId, eigen.matchId!));
    expect([r.confirmedHome && r.confirmedAway, (await db.select().from(matches).where(eq(matches.id, eigen.matchId!)))[0].status]).toEqual([false, "confirmed"]); // wartet auf das andere Team
  });
});

describe("Eigenspiel-Sperre: außerhalb von Turnieren unverändert", () => {
  it("normales Teamspiel: der Plattform-Admin mit Teamzugehörigkeit entscheidet wie bisher", async () => {
    const { makeMatch } = await import("./helpers");
    const admin = await makeUser("es-adm2", "admin");
    const { match } = await makeMatch({ hoursAhead: -2 });
    await db.insert(teamMembers).values({ teamId: match.homeTeamId, userId: admin.id, role: "player" });
    await decideResult(admin.id, match.id, 1, 0, "Test Entscheidung");
    expect((await db.select().from(matches).where(eq(matches.id, match.id)))[0].status).toBe("played");
  });
});
