import { afterAll, describe, expect, it } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matchResults, matches, teamMembers } from "@/db/schema";
import { markNoShow } from "@/server/stats";
import { tournamentMatches, tournamentPlayers, tournamentTeams, tournaments } from "@/db/schema-league";
import { EIGENSPIEL_TEXT } from "@/lib/eigenspiel";
import { confirmResult, decideResult, disputeResult, endMatch, getMatchPage, recordEvent, submitResult, submitScore, undoLastEvent } from "@/server/results";
import { decideShootout, decideTie, forfeitTournamentMatch, getTournament, maybeGenerateBracket } from "@/server/tournaments";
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

describe("Eigenspiel-Sperre: Captain (Entscheid t2q: melden und bestätigen mit Gegenbestätigung ja, endgültig nie)", () => {
  async function captainSpiel() {
    const ctx = await turnier();
    const [eigen] = await halbfinale(ctx.t.id);
    await db.insert(teamMembers).values({ teamId: eigen.teamA!, userId: ctx.org.id, role: "admin" });
    await db.update(matches).set({ startsAt: new Date(Date.now() - 3_600_000) }).where(eq(matches.id, eigen.matchId!));
    const [gegner] = await db.select({ userId: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, eigen.teamB!), eq(teamMembers.role, "admin")));
    const stand = async () => {
      const [r] = await db.select().from(matchResults).where(eq(matchResults.matchId, eigen.matchId!));
      const [m] = await db.select().from(matches).where(eq(matches.id, eigen.matchId!));
      return { status: m.status, beide: Boolean(r?.confirmedHome && r?.confirmedAway), da: Boolean(r) };
    };
    return { ...ctx, eigen, gegner: gegner.userId, stand };
  }
  it("Abpfiff und Ergebnis melden nur; Entscheidung, Kampflos abgewiesen", async () => {
    const { t, org, eigen, stand } = await captainSpiel();
    await expect(decideResult(org.id, eigen.matchId!, 5, 0, "Test Entscheidung")).rejects.toThrow(EIGENSPIEL_TEXT);
    await expect(forfeitTournamentMatch(org.id, t.id, eigen.id, eigen.teamA!)).rejects.toThrow(EIGENSPIEL_TEXT);
    await endMatch(org.id, eigen.matchId!); // Abpfiff des Captains meldet nur
    expect(await stand()).toEqual({ status: "confirmed", beide: false, da: true });
  });
  it("das gemeldete Ergebnis bestätigt der Gegner; umgekehrt bestätigt der befangene Captain die Meldung des Gegners", async () => {
    const eins = await captainSpiel();
    await submitResult(eins.org.id, eins.eigen.matchId!, 5, 0);
    await confirmResult(eins.gegner, eins.eigen.matchId!);
    expect(await eins.stand()).toEqual({ status: "played", beide: true, da: true });
    const zwei = await captainSpiel();
    await submitResult(zwei.gegner, zwei.eigen.matchId!, 0, 2);
    await confirmResult(zwei.org.id, zwei.eigen.matchId!);
    expect(await zwei.stand()).toEqual({ status: "played", beide: true, da: true });
  });
  it("offener Gleichstand: auch der Captain-Veranstalter entscheidet nicht (decideTie, decideShootout)", async () => {
    const { t, org, admin, eigen } = await captainSpiel();
    await submitResult(admin.id, eigen.matchId!, 0, 0);
    await expect(decideTie(org.id, t.id, eigen.id, "gg", eigen.teamA!)).rejects.toThrow(EIGENSPIEL_TEXT);
    await expect(decideShootout(org.id, t.id, eigen.id, eigen.teamA!)).rejects.toThrow(EIGENSPIEL_TEXT);
  });
  it("strittiges Spiel: der Befangene entscheidet nicht (weder als Captain noch als Mitglied); ein Admin ohne Bezug entscheidet", async () => {
    const { org, admin, eigen, gegner, stand } = await captainSpiel();
    await submitResult(gegner, eigen.matchId!, 0, 2);
    await disputeResult(org.id, eigen.matchId!, "Stimmt nicht");
    expect((await stand()).status).toBe("disputed");
    await expect(decideResult(org.id, eigen.matchId!, 2, 0, "Test Entscheidung")).rejects.toThrow(EIGENSPIEL_TEXT);
    const befangenerAdmin = await makeUser("es-adm3", "admin");
    await db.insert(teamMembers).values({ teamId: eigen.teamB!, userId: befangenerAdmin.id, role: "player" });
    await expect(decideResult(befangenerAdmin.id, eigen.matchId!, 0, 2, "Test Entscheidung")).rejects.toThrow(EIGENSPIEL_TEXT);
    await expect(submitResult(befangenerAdmin.id, eigen.matchId!, 0, 2)).rejects.toThrow(EIGENSPIEL_TEXT);
    await decideResult(admin.id, eigen.matchId!, 1, 2, "Test Entscheidung");
    expect((await stand()).status).toBe("played");
  });
});

describe("Eigenspiel-Sperre: Ansichten des Veranstalters", () => {
  it("Spielseite und Bracket kennzeichnen nur das eigene Spiel; wer nicht verwaltet, bekommt kein Kennzeichen", async () => {
    const { t, org } = await turnier();
    const [eigen, fremd] = await halbfinale(t.id);
    await beteiligen(org.id, t.id, eigen.teamA!, "kader");
    const seite = (await getMatchPage(eigen.matchId!, { id: org.id, role: "player" }))!.viewer!;
    expect([seite.eigenspiel, seite.canDecide, seite.canRecord]).toEqual([true, false, false]);
    expect((await getMatchPage(fremd.matchId!, { id: org.id, role: "player" }))!.viewer!.canDecide).toBe(true);
    const alle = (await getTournament(t.id, { id: org.id, role: "player" }))!.stages.flatMap((s) => s.matches);
    expect(alle.find((m) => m.id === eigen.id)!.eigenspiel).toBe(true);
    expect(alle.find((m) => m.id === fremd.id)!.eigenspiel).toBe(false);
    const [captain] = await db.select({ userId: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, eigen.teamA!), eq(teamMembers.role, "admin")));
    const andere = (await getTournament(t.id, { id: captain.userId, role: "player" }))!.stages.flatMap((s) => s.matches);
    expect(andere.some((m) => m.eigenspiel)).toBe(false);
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

describe("Eigenspiel-Sperre auch bei „nicht erschienen“ (Rechte-Inventur R5)", () => {
  it("Plattform-Admin mit Bezug zu einem Team darf nicht markieren, ein Admin ohne Bezug darf", async () => {
    const ctx = await turnier();
    const [eigen] = await halbfinale(ctx.t.id);
    await beteiligen(ctx.admin.id, ctx.t.id, eigen.teamA!, "mitglied");
    const neutral = await makeUser("es-neutral", "admin");
    await endMatch(neutral.id, eigen.matchId!);
    await db.update(matches).set({ status: "played", startsAt: new Date(Date.now() - DAY) }).where(eq(matches.id, eigen.matchId!));
    const [m] = await db.select({ away: matches.awayTeamId }).from(matches).where(eq(matches.id, eigen.matchId!));
    const spieler = await makeUser("es-ns");
    await db.insert(matchParticipants).values({ matchId: eigen.matchId!, userId: spieler.id, teamId: m.away });
    await expect(markNoShow(ctx.admin.id, eigen.matchId!, spieler.id, true)).rejects.toThrow("Nur Captains können das markieren.");
    await markNoShow(neutral.id, eigen.matchId!, spieler.id, true);
    const [p] = await db.select({ noShow: matchParticipants.noShow }).from(matchParticipants).where(and(eq(matchParticipants.matchId, eigen.matchId!), eq(matchParticipants.userId, spieler.id)));
    expect(p.noShow).toBe(true);
  });
});

const ROH = (id: string) => `  ${id.toUpperCase()} `; // Großschreibung und Leerzeichen
describe("Kennung des Siegers aus der Eingabe", () => {
  it("Golden Goal und Kampflos mit Großschreibung und Leerzeichen", async () => {
    const { t, org } = await turnier();
    const [erstes, zweites] = await halbfinale(t.id);
    await db.update(tournaments).set({ status: "running" }).where(eq(tournaments.id, t.id));
    await db.update(tournamentMatches).set({ scoreA: 1, scoreB: 1 }).where(eq(tournamentMatches.id, erstes.id));
    await decideTie(org.id, t.id, erstes.id, "gg", ROH(erstes.teamA!));
    await forfeitTournamentMatch(org.id, t.id, zweites.id, ROH(zweites.teamB!));
    const [a, b] = await halbfinale(t.id);
    expect(a.scoreA).toBe(2);
    const [spiel] = await db.select().from(matchResults).where(eq(matchResults.matchId, b.matchId!));
    expect(spiel.awayScore).toBeGreaterThan(spiel.homeScore);
  });
});
