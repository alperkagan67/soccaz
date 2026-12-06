import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { teamMembers, teams, users } from "@/db/schema";
import { playerStats } from "@/db/schema-community";
import { initialTeamElo } from "@/lib/elo";
import { teamStats } from "@/db/schema-community";

export type RosterMember = { userId: string; name: string; position: string | null; isVerifiedPro: boolean; isAdmin: boolean; elo: number | null; matches: number; privat?: boolean; profilOffen: boolean; gastSichtbar: boolean };

/**
 * Alle Mitglieder eines Teams mit Position und Spielstärke, Admins zuerst. Ohne `sicht` (Lobby: Beteiligte eines gemeinsamen Spiels) vollständig.
 * Mit `sicht` (Spielsuche, Ausschreibungs-Board; Nutzerentscheid F2, 2026-12-06): Mitglieder des Teams selbst sehen alles; alle anderen bei privatem Profil nur den Namen
 * (Position, Wertung, Spiele und Profi-Kennzeichen werden serverseitig weggelassen, nicht nur ausgeblendet).
 */
export async function teamRoster(teamId: string, sicht?: { betrachterId: string | null }): Promise<RosterMember[]> {
  const rows = await db
    .select({ userId: users.id, name: users.name, position: users.position, isVerifiedPro: users.isVerifiedPro, role: teamMembers.role, elo: playerStats.elo, matches: playerStats.matches, profilePublic: users.profilePublic, profileGuestVisible: users.profileGuestVisible })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .leftJoin(playerStats, eq(playerStats.userId, users.id))
    .where(eq(teamMembers.teamId, teamId))
    .orderBy(asc(teamMembers.role), asc(users.name));
  const eigenes = Boolean(sicht?.betrachterId) && rows.some((r) => r.userId === sicht!.betrachterId);
  return rows.map((r) => {
    const voll: RosterMember = { userId: r.userId, name: r.name, position: r.position, isVerifiedPro: r.isVerifiedPro, isAdmin: r.role === "admin", elo: r.matches ? r.elo : null, matches: r.matches ?? 0, profilOffen: r.profilePublic, gastSichtbar: r.profileGuestVisible };
    return sicht && !eigenes && !r.profilePublic ? { ...voll, position: null, isVerifiedPro: false, elo: null, matches: 0, privat: true } : voll;
  });
}

export async function teamStrength(teamId: string): Promise<{ elo: number; matches: number }> {
  const [s] = await db.select({ elo: teamStats.elo, matches: teamStats.matches }).from(teamStats).where(eq(teamStats.teamId, teamId));
  if (s) return s;
  const [t] = await db.select({ strength: teams.strength }).from(teams).where(eq(teams.id, teamId));
  return { elo: initialTeamElo(t?.strength ?? 3), matches: 0 };
}
