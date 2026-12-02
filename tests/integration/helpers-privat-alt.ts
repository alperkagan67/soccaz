// ALTSPIEL-FABRIK (nur Tests): das Anlegen eines Privatspiels, wie es vor der Team-Pflicht war (zwei Wegwerf-Teams "Team Rot" und "Team Blau", der Veranstalter ist
// Captain beider, Einzelspieler treten per Link bei). Neue Privatspiele laufen zwischen zwei echten Teams (createPrivateGame mit teamId, acceptPrivateInvite);
// diese Fabrik erzeugt NUR noch Bestandsspiele, damit deren Verhalten (randomSplit, assignSubstitute, joinPrivateGame, "both"-Bestätigung) weiter getestet wird.
// Nicht in src/: das alte Anlegen gibt es in der Anwendung nicht mehr.
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, teams, users } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { gameInvites } from "@/db/schema-matchmaking";
import { DEFAULT_PRIVATE_PLAYERS, MAX_PRIVATE_PLAYERS, MIN_PRIVATE_PLAYERS } from "@/lib/lobby-rules";
import { audit } from "@/server/audit";
import { assertMinLead, assertMinLeadHalle } from "@/server/min-lead";
import type { PrivateGameInput } from "@/server/privategame";
import { DomainError } from "@/server/teams";
import { startHallCheck } from "@/server/veto";
import { venueHasActiveAccess } from "@/server/venue-access-rules";

const MAX_RENT_CENTS = 100_000;
const RENT_ERROR = "Bitte gib die Hallenmiete an (0 bis 1.000 Euro) oder wähle ausdrücklich kostenlos.";
const INVITE_DAYS_AFTER_START = 1;

export type AltesPrivatspielInput = Omit<PrivateGameInput, "teamId">;

export async function altesPrivatspiel(userId: string, input: AltesPrivatspielInput) {
  const maxPlayers = input.maxPlayers ?? DEFAULT_PRIVATE_PLAYERS;
  if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PRIVATE_PLAYERS || maxPlayers > MAX_PRIVATE_PLAYERS || maxPlayers % 2 !== 0) {
    throw new DomainError(`Die Spielerzahl muss gerade sein, zwischen ${MIN_PRIVATE_PLAYERS} und ${MAX_PRIVATE_PLAYERS}.`);
  }
  if (![60, 90].includes(input.durationMin)) throw new DomainError("Ein Spiel dauert 60 oder 90 Minuten.");
  assertMinLead(input.startsAt);
  const venue = input.venueText.trim().slice(0, 120);
  if (!venue && !input.venueId) throw new DomainError("Bitte gib die Halle oder den Ort an.");
  const rent = input.rentCents;
  if (rent === null || rent === undefined) throw new DomainError(RENT_ERROR);
  if (!Number.isInteger(rent) || rent < 0 || rent > MAX_RENT_CENTS) throw new DomainError("Die Hallenmiete liegt zwischen 0 und 1.000 Euro.");

  return db.transaction(async (tx) => {
    const [u] = await tx.select({ id: users.id, banned: users.bannedAt }).from(users).where(eq(users.id, userId));
    if (!u || u.banned) throw new DomainError("Dein Konto kann kein Spiel anlegen.");
    let hall: { id: string; name: string } | null = null;
    let hallMitZugang = false;
    if (input.venueId) {
      [hall = null] = await tx.select({ id: venues.id, name: venues.name }).from(venues).where(and(eq(venues.id, input.venueId), eq(venues.active, true), eq(venues.approvalStatus, "approved")));
      if (!hall) throw new DomainError("Diese Halle gibt es nicht oder sie ist nicht freigegeben.");
      hallMitZugang = await venueHasActiveAccess(hall.id, tx);
      if (hallMitZugang) assertMinLeadHalle(input.startsAt);
    }
    const suffix = randomBytes(4).toString("hex");
    const [red, blue] = await tx
      .insert(teams)
      .values([
        { name: "Team Rot", slug: `privat-${suffix}-rot`, city: input.city, createdBy: userId, kind: "private" as const },
        { name: "Team Blau", slug: `privat-${suffix}-blau`, city: input.city, createdBy: userId, kind: "private" as const },
      ])
      .returning({ id: teams.id });
    await tx.insert(teamMembers).values([
      { teamId: red.id, userId, role: "admin" },
      { teamId: blue.id, userId, role: "admin" },
    ]);
    const [match] = await tx
      .insert(matches)
      .values({
        kind: "private",
        visibility: "private",
        homeTeamId: red.id,
        awayTeamId: blue.id,
        startsAt: input.startsAt,
        durationMin: input.durationMin,
        venueText: hall ? hall.name : venue,
        venueId: hall && !hallMitZugang ? hall.id : null,
        maxPlayers,
        schedulingOpen: false,
        priceCents: rent,
        costCents: rent,
      })
      .returning();
    await tx.insert(matchParticipants).values({ matchId: match.id, userId, teamId: null });
    const token = randomBytes(16).toString("base64url");
    await tx.insert(gameInvites).values({ token, matchId: match.id, createdBy: userId, expiresAt: new Date(input.startsAt.getTime() + INVITE_DAYS_AFTER_START * 86_400_000) });
    await audit(userId, "private.create", "match", match.id, { after: { maxPlayers, startsAt: input.startsAt, ...(hall ? { venueId: hall.id } : {}) } }, tx);
    if (hall && hallMitZugang) await startHallCheck(tx, match, input.city, new Date(), { nurHalle: hall.id });
    return { match, token };
  });
}
