import { and, eq, inArray } from "drizzle-orm";
import type { db } from "@/db";
import { teamMembers } from "@/db/schema";
import { tournamentPlayers } from "@/db/schema-league";

/**
 * In eigener Sache kein Schiedsrichter: Wer Mitglied (auch Team-Admin) oder Turnier-Kader-Spieler eines der beteiligten Teams ist, ist befangen.
 * Die EINE Regel der Eigenspiel-Sperre: results.ts (Ergebnis, Abpfiff, Ereignisse, Entscheidung) und tournaments.ts (Golden Goal/Neunmeter, Kampflos) rufen nur diese Funktion.
 */
export async function istBefangen(exec: Pick<typeof db, "select">, userId: string, tournamentId: string, teamIds: (string | null)[]): Promise<boolean> {
  const ids = teamIds.filter((id): id is string => Boolean(id));
  if (ids.length === 0) return false;
  const [member] = await exec.select({ teamId: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, ids))).limit(1);
  if (member) return true;
  const [player] = await exec
    .select({ teamId: tournamentPlayers.teamId })
    .from(tournamentPlayers)
    .where(and(eq(tournamentPlayers.tournamentId, tournamentId), eq(tournamentPlayers.userId, userId), inArray(tournamentPlayers.teamId, ids)))
    .limit(1);
  return Boolean(player);
}
