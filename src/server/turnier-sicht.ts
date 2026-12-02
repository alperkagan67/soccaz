import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { teamMembers } from "@/db/schema";
import { tournamentMatches, tournamentPlayers, tournamentTeams, tournaments } from "@/db/schema-league";
import { isPlatformAdmin, type Role } from "@/lib/roles";
import { tokenGueltig } from "@/lib/turnier-token";
import { hasVenueAccess } from "./venue-access-rules";

export type SichtViewer = { id: string; role: string } | null;

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Wer darf ein Turnierspiel (und seine Bilder) sehen? Anwaltspaket 4e. Eine Quelle für Spielseite, Live-Kanal und Bilder.
 * - Öffentliches Turnier: jeder (wie bisher, Zuschauer-Modell).
 * - Privates Turnier: Veranstalter, Plattform-Admin, Mitglied oder Spieler eines angemeldeten Teams, Betreiber der Turnierhalle
 *   (aktiver Zugang) oder wer den gültigen Einladungs-Token mitbringt (?t=). Sonst nein.
 * - Kein Turnier zum Spiel gefunden: nein (fail closed).
 * `token` kommt aus der Adresse und wird nur gegen den gespeicherten Token geprüft (zeitkonstant), nie weitergegeben.
 */
export async function turnierspielSichtbar(matchId: string, viewer: SichtViewer, token?: unknown): Promise<boolean> {
  if (!UUID.test(matchId)) return false;
  const [t] = await db
    .select({ id: tournaments.id, isPrivate: tournaments.isPrivate, inviteToken: tournaments.inviteToken, organizerId: tournaments.organizerId, venueId: tournaments.venueId })
    .from(tournamentMatches)
    .innerJoin(tournaments, eq(tournaments.id, tournamentMatches.tournamentId))
    .where(eq(tournamentMatches.matchId, matchId));
  if (!t) return false;
  if (!t.isPrivate) return true;
  if (tokenGueltig(t.inviteToken, token)) return true;
  if (!viewer) return false;
  if (isPlatformAdmin({ role: viewer.role as Role }) || viewer.id === t.organizerId) return true;
  const mine = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, viewer.id));
  if (mine.length > 0) {
    const [hit] = await db
      .select({ teamId: tournamentTeams.teamId })
      .from(tournamentTeams)
      .where(and(eq(tournamentTeams.tournamentId, t.id), inArray(tournamentTeams.teamId, mine.map((m) => m.teamId))))
      .limit(1);
    if (hit) return true;
  }
  const [spieler] = await db.select({ userId: tournamentPlayers.userId }).from(tournamentPlayers).where(and(eq(tournamentPlayers.tournamentId, t.id), eq(tournamentPlayers.userId, viewer.id))).limit(1);
  if (spieler) return true;
  return Boolean(t.venueId && (await hasVenueAccess(t.venueId, viewer.id)));
}

/** Ist das Spiel ein Turnierspiel? (Für Aufrufer, die nur dort die Sichtregel brauchen.) */
export async function istTurnierspiel(matchId: string): Promise<boolean> {
  if (!UUID.test(matchId)) return false;
  const [row] = await db.select({ id: tournamentMatches.id }).from(tournamentMatches).where(eq(tournamentMatches.matchId, matchId)).limit(1);
  return Boolean(row);
}
