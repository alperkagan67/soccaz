import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { connection } from "next/server";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, teams } from "@/db/schema";
import { matchmakingQueue } from "@/db/schema-matchmaking";
import { translator, type MessageKey } from "@/lib/i18n";
import { spielPhaseKey } from "@/lib/spiel-phase";
import { effectiveColorKey } from "@/lib/team-color";

const DE = translator("de");
import { zahlungenAus } from "./zahlungen-aus";

export type MyGame = {
  kind: "game";
  id: string;
  number: number;
  home: string;
  away: string;
  homeColor: string | null; // Palettenschlüssel (gewählt oder Standard aus dem Slug); null bei Spiel-Teams von Privatspielen (kommen mit M3/M4)
  awayColor: string | null;
  startsAt: Date;
  timeOpen: boolean;
  phase: string; // kurzer Satz: Was ist gerade dran? (deutsch)
  phaseKey: MessageKey; // derselbe Satz als Schlüssel (i18n)
  captain: boolean; // der Betrachter ist Captain eines der Teams
  confirmed: boolean;
};
export type MyOpenLobby = { kind: "open"; id: string; number: number; team: string; teamId: string; windows: { from: string; to: string }[]; durationMin: number };

/** Spiele und offene Lobbys der Person: als Spieler eingetragen oder im Kader eines der beiden Teams. */
export async function myCurrent(userId: string): Promise<{ games: MyGame[]; open: MyOpenLobby[] }> {
  await connection();
  const home = alias(teams, "home");
  const away = alias(teams, "away");
  const rows = await db
    .select({ id: matches.id, number: matches.number, startsAt: matches.startsAt, schedulingOpen: matches.schedulingOpen, challengeStatus: matches.challengeStatus, vetoStatus: matches.vetoStatus, kind: matches.kind, status: matches.status, homeId: matches.homeTeamId, awayId: matches.awayTeamId, homeName: home.name, awayName: away.name, homeKind: home.kind, awayKind: away.kind, homeSlug: home.slug, awaySlug: away.slug, homeColor: home.color, awayColor: away.color })
    .from(matches)
    .innerJoin(home, eq(home.id, matches.homeTeamId))
    .innerJoin(away, eq(away.id, matches.awayTeamId))
    .where(
      and(
        inArray(matches.status, ["lobby", "confirmed"]),
        or(
          sql`exists (select 1 from ${matchParticipants} p where p.match_id = ${matches.id} and p.user_id = ${userId})`,
          sql`exists (select 1 from ${teamMembers} t where t.user_id = ${userId} and t.team_id in (${matches.homeTeamId}, ${matches.awayTeamId}))`,
        ),
      ),
    )
    .orderBy(asc(matches.startsAt))
    .limit(10);
  const adminOf = new Set(
    (await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")))).map((r) => r.teamId),
  );
  const aus = await zahlungenAus();
  const games: MyGame[] = rows.map((m) => {
    const captain = adminOf.has(m.homeId) || adminOf.has(m.awayId);
    const phaseKey = spielPhaseKey({ challengeStatus: m.challengeStatus, awayAdmin: adminOf.has(m.awayId), kind: m.kind, schedulingOpen: m.schedulingOpen, vetoStatus: m.vetoStatus, status: m.status, captain }, aus); // Backlog 689b1: Schlüssel; `phase` bleibt der deutsche Satz
    const phase = DE(phaseKey);
    return { kind: "game", id: m.id, number: m.number, home: m.homeName, away: m.awayName, homeColor: m.homeKind === "team" ? effectiveColorKey(m.homeColor, m.homeSlug) : null, awayColor: m.awayKind === "team" ? effectiveColorKey(m.awayColor, m.awaySlug) : null, startsAt: m.startsAt, timeOpen: m.schedulingOpen, phase, phaseKey, captain, confirmed: m.status === "confirmed" };
  });
  const open = await db
    .select({ id: matchmakingQueue.id, number: matchmakingQueue.number, team: teams.name, teamId: teams.id, windows: matchmakingQueue.windows, durationMin: matchmakingQueue.durationMin })
    .from(matchmakingQueue)
    .innerJoin(teams, eq(teams.id, matchmakingQueue.teamId))
    .innerJoin(teamMembers, and(eq(teamMembers.teamId, matchmakingQueue.teamId), eq(teamMembers.userId, userId)))
    .where(and(eq(matchmakingQueue.status, "waiting"), sql`${matchmakingQueue.expiresAt} >= now()`))
    .orderBy(asc(matchmakingQueue.createdAt));
  return { games, open: open.map((o) => ({ kind: "open" as const, ...o })) };
}
