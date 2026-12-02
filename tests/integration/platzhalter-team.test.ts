import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { teamMembers, teams } from "@/db/schema";
import { teamStats } from "@/db/schema-community";
import { leagueTeams } from "@/db/schema-league";
import { matchRequests } from "@/db/schema";
import { matchmakingQueue } from "@/db/schema-matchmaking";
import sitemap from "@/app/sitemap";
import { ELO_MIN_GAMES_FOR_RANKING } from "@/lib/elo";
import { getOverview, listAdminTeams } from "@/server/admin";
import { createPrivateGame, PLATZHALTER_NAME } from "@/server/privategame";
import { exportMyData } from "@/server/account";
import { getTeamProfile, leaderboards } from "@/server/profiles";
import { myAdminTeams } from "@/server/requests";
import { setSetting } from "@/server/settings";
import { getTeamBySlug, listMyTeams } from "@/server/teams";
import { cleanup, makeUser } from "./helpers";
import { makeVollesTeam } from "./helpers-team";

// Das Platzhalter-Team eines Privatspiels ("Gegner offen", kind "private", ohne Mitglieder) ist KEIN Team im Sinn der Plattform: nie in Teamlisten, Suche, Ranglisten,
// Statistik, Sitemap, Export oder Admin-Zählung; nur als Gegnername im Spiel selbst. Je Stelle ein Test (Fundstellenliste der 61 Abfragen: docs im PR-Text).
beforeAll(async () => {
  await setSetting(null, "payments_enabled", false);
});
afterAll(cleanup);

const days = (n: number) => new Date(Date.now() + n * 86_400_000);
async function spielMitPlatzhalter() {
  const cap = await makeUser("pht");
  const { team } = await makeVollesTeam(cap.id, "Platzhalter-Heim", 4);
  const { match } = await createPrivateGame(cap.id, { teamId: team.id, city: "Essen", venueText: "Testhalle", startsAt: days(4), durationMin: 60, rentCents: 0 });
  const [platzhalter] = await db.select().from(teams).where(eq(teams.id, match.awayTeamId));
  return { cap, team, match, platzhalter };
}

describe("Platzhalter-Team: Aufbau (nie Mitglieder, Statistik, Anfrage, Warteschlange, Liga)", () => {
  it("hat keine Mitglieder, keine Statistik, keine Spielsuche, keine Warteschlange, keine Liga", async () => {
    const { platzhalter } = await spielMitPlatzhalter();
    expect(platzhalter.name).toBe(PLATZHALTER_NAME);
    expect(platzhalter.kind).toBe("private");
    expect(await db.select().from(teamMembers).where(eq(teamMembers.teamId, platzhalter.id))).toHaveLength(0);
    expect(await db.select().from(teamStats).where(eq(teamStats.teamId, platzhalter.id))).toHaveLength(0);
    expect(await db.select().from(matchRequests).where(eq(matchRequests.teamId, platzhalter.id))).toHaveLength(0);
    expect(await db.select().from(matchmakingQueue).where(eq(matchmakingQueue.teamId, platzhalter.id))).toHaveLength(0);
    expect(await db.select().from(leagueTeams).where(eq(leagueTeams.teamId, platzhalter.id))).toHaveLength(0);
  });
});

describe("Platzhalter-Team: je Stelle nicht sichtbar", () => {
  it("Teamseite und Teamsuche per Adresse (teams.ts:47, profiles.ts:259): keine Seite, kein Profil", async () => {
    const { platzhalter } = await spielMitPlatzhalter();
    expect(await getTeamBySlug(platzhalter.slug)).toBeNull();
    expect(await getTeamProfile(platzhalter.slug)).toBeNull();
  });

  it("meine Teams und meine Captain-Teams (teams.ts:71, requests.ts:215): nur das echte Team", async () => {
    const { cap, team } = await spielMitPlatzhalter();
    const meine = await listMyTeams(cap.id);
    expect(meine.map((t) => t.id)).toEqual([team.id]);
    expect((await myAdminTeams(cap.id)).map((t) => t.id)).toEqual([team.id]);
  });

  it("Ranglisten (profiles.ts:359, 340): selbst mit künstlicher Statistik nie in der Teamwertung", async () => {
    const { platzhalter } = await spielMitPlatzhalter();
    await db.insert(teamStats).values({ teamId: platzhalter.id, matches: ELO_MIN_GAMES_FOR_RANKING + 5, wins: 99, elo: 9_999 });
    const l = await leaderboards({ monthStart: new Date(Date.now() - 31 * 86_400_000), monthEnd: new Date(Date.now() + 86_400_000) });
    expect(l.teamElo.map((t) => t.id)).not.toContain(platzhalter.id);
    expect(l.monthly.map((t) => (t as { id: string }).id)).not.toContain(platzhalter.id);
  });

  it("Admin: Teamliste, Suche und Zählung (admin.ts:37, :214): nur echte Teams", async () => {
    const vorher = (await getOverview()).teams;
    const { platzhalter } = await spielMitPlatzhalter();
    await spielMitPlatzhalter(); // ein weiteres Spiel erzeugt einen weiteren Platzhalter
    const nachher = (await getOverview()).teams;
    expect(nachher - vorher, "nur die zwei echten Teams der Testspiele").toBe(2);
    const gesucht = await listAdminTeams({ q: PLATZHALTER_NAME });
    expect(gesucht.rows.map((t) => t.id)).not.toContain(platzhalter.id);
    const alle = await listAdminTeams({});
    expect(alle.rows.map((t) => t.slug).filter((s) => s.startsWith("privat-"))).toEqual([]);
  });

  it("Sitemap (sitemap.ts:14): keine Adresse des Platzhalters", async () => {
    const { platzhalter } = await spielMitPlatzhalter();
    const eintraege = await sitemap();
    expect(eintraege.some((e) => e.url.includes(platzhalter.slug))).toBe(false);
    expect(eintraege.some((e) => e.url.includes("/teams/privat-"))).toBe(false);
  });

  it("Export der eigenen Daten (account.ts:112): Mitgliedschaften nur im echten Team, der Platzhalter kommt nicht vor", async () => {
    const { cap, platzhalter, team } = await spielMitPlatzhalter();
    const export_ = JSON.stringify(await exportMyData(cap.id));
    expect(export_).toContain(team.name);
    expect(export_).not.toContain(platzhalter.slug);
    expect(export_).not.toContain(platzhalter.id);
  });

  it("Spieler- und Teamlisten über Mitglieder (profiles.ts:68, tournaments.ts:1039, freeplayers.ts:55): der Platzhalter hat nie Mitglieder, taucht dort nie auf", async () => {
    const { cap, platzhalter } = await spielMitPlatzhalter();
    const zeilen = await db.select().from(teamMembers).where(inArray(teamMembers.userId, [cap.id]));
    expect(zeilen.map((z) => z.teamId)).not.toContain(platzhalter.id);
  });
});

describe("Platzhalter-Team: Stellen, die nicht über Mitglieder oder Spiele laufen, filtern im Quelltext auf kind = 'team' (Pin)", () => {
  const lesen = (p: string) => readFileSync(p, "utf8");
  it("öffentliche Zähler, Teamliste, Sitemap, Ligateam per Adresse, Ranglisten, Admin", () => {
    expect(lesen("src/components/HowItWorks.tsx")).toContain("archived_at is null and kind = 'team'");
    expect(lesen("src/components/look/LookSchritte.tsx")).toContain("archived_at is null and kind = 'team'");
    expect(lesen("src/app/teams/page.tsx")).toContain('eq(teams.kind, "team")');
    expect(lesen("src/app/sitemap.ts")).toContain('eq(teams.kind, "team")');
    expect(lesen("src/server/league-actions.ts")).toContain('eq(teams.kind, "team")');
    expect(lesen("src/server/admin.ts").match(/eq\(teams\.kind, "team"\)/g)?.length).toBe(2);
    expect(lesen("src/server/profiles.ts").match(/eq\(teams\.kind, "team"\)|t\.kind = 'team'/g)?.length).toBeGreaterThanOrEqual(3);
  });
});
