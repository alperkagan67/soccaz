import { assertMinLead } from "./min-lead";
import { connection } from "next/server";
import { and, asc, between, count, eq, gt, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { alias } from "drizzle-orm/pg-core";
import { matchParticipants, matchRequests, matches, teamMembers, teams } from "@/db/schema";
import { addBerlinDays, berlinDayRange, toBerlinInputValue } from "@/lib/time";
import { audit } from "./audit";
import { pendingChallengeMatches } from "./challenges";
import { teamName } from "./names";
import { priceFor } from "./pricing";
import { notifyUsers, teamAdminIds } from "./notifications";
import { keineHalleMeldung } from "@/lib/zeitwahl";
import { zeitInStadt } from "./venue-availability";
import { DomainError } from "./teams";
import { kennung } from "@/lib/kennung";

export const REQUEST_MIN_LEAD_HOURS = 24; // Spiele müssen mindestens 24 Stunden vorher angesetzt werden
export const MAX_OPEN_REQUESTS_PER_TEAM = 5;
const OVERLAP_MINUTES = 90; // zwei Spiele eines Teams dürfen nicht näher als 90 Minuten beieinander liegen

/** Frühester erlaubter Anstoß als Wert für datetime-local (Berliner Zeit). */
export function earliestStartInput(): string {
  // auf die nächste Viertelstunde aufrunden, damit das 15-Minuten-Raster des Eingabefelds auf :00/:15/:30/:45 liegt
  const quarter = 15 * 60_000;
  const earliest = Math.ceil((Date.now() + REQUEST_MIN_LEAD_HOURS * 3_600_000) / quarter) * quarter;
  return toBerlinInputValue(new Date(earliest));
}

export type RequestInput = {
  teamId: string;
  city: string;
  startsAt: Date;
  durationMin: 60 | 90;
  strength: number;
  visibility: "public" | "private";
  note?: string;
  targetTeamId?: string; // Herausforderung: nur dieses Team kann annehmen
  repeatWeeks?: number; // Serie: gleiche Zeit in den folgenden Wochen (1 = nur dieses Spiel, höchstens 4)
};

async function isAdmin(tx: Pick<typeof db, "select">, userId: string, teamId: string) {
  const [row] = await tx
    .select({ role: teamMembers.role })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
  return row?.role === "admin";
}

/** Hat das Team um diese Zeit schon eine offene Suche oder ein Spiel? */
async function hasConflict(tx: Pick<typeof db, "select">, teamId: string, startsAt: Date, ignoreRequestId?: string) {
  const from = new Date(startsAt.getTime() - OVERLAP_MINUTES * 60_000);
  const to = new Date(startsAt.getTime() + OVERLAP_MINUTES * 60_000);

  const [{ requests }] = await tx
    .select({ requests: count() })
    .from(matchRequests)
    .where(
      and(
        eq(matchRequests.teamId, teamId),
        eq(matchRequests.status, "open"),
        between(matchRequests.startsAt, from, to),
        ignoreRequestId ? ne(matchRequests.id, ignoreRequestId) : undefined,
      ),
    );
  const [{ games }] = await tx
    .select({ games: count() })
    .from(matches)
    .where(
      and(
        or(eq(matches.homeTeamId, teamId), eq(matches.awayTeamId, teamId)),
        ne(matches.status, "cancelled"),
        between(matches.startsAt, from, to),
      ),
    );
  return requests + games > 0;
}

export async function createRequest(userId: string, eingabe: RequestInput) {
  // Kennungen nur in der Schreibweise der Datenbank vergleichen (eigenes Team gegen Ziel-Team)
  const teamId = kennung(eingabe.teamId);
  const targetTeamId = eingabe.targetTeamId ? kennung(eingabe.targetTeamId) : null;
  if (!teamId || (eingabe.targetTeamId && !targetTeamId)) throw new DomainError("Team nicht gefunden.");
  const input = { ...eingabe, teamId, targetTeamId };
  if (input.startsAt.getTime() < Date.now() + REQUEST_MIN_LEAD_HOURS * 3_600_000) {
    throw new DomainError(`Das Spiel muss mindestens ${REQUEST_MIN_LEAD_HOURS} Stunden in der Zukunft liegen.`);
  }
  assertMinLead(input.startsAt); // zentrale Untergrenze (1 Stunde)
  return db.transaction(async (tx) => {
    if (!(await isAdmin(tx, userId, input.teamId))) throw new DomainError("Nur Captains können Spielsuchen erstellen.");

    const [{ open }] = await tx
      .select({ open: count() })
      .from(matchRequests)
      .where(and(eq(matchRequests.teamId, input.teamId), eq(matchRequests.status, "open")));
    const weeks = input.targetTeamId ? 1 : Math.min(Math.max(Math.trunc(input.repeatWeeks ?? 1), 1), 4);
    if (open + weeks > MAX_OPEN_REQUESTS_PER_TEAM) {
      throw new DomainError(weeks > 1 ? `Das wären mehr als ${MAX_OPEN_REQUESTS_PER_TEAM} offene Spielsuchen für dein Team.` : `Dein Team hat schon ${MAX_OPEN_REQUESTS_PER_TEAM} offene Spielsuchen.`);
    }
    const dates = Array.from({ length: weeks }, (_, i) => addBerlinDays(input.startsAt, 7 * i));
    for (const date of dates) {
      if (await hasConflict(tx, input.teamId, date)) {
        throw new DomainError(weeks > 1 ? "Dein Team hat in einer dieser Wochen schon eine Spielsuche oder ein Spiel." : "Dein Team hat um diese Zeit schon eine Spielsuche oder ein Spiel.");
      }
    }

    // Hallen-Kalender (011 AC-12, Option A): eine Zeit, zu der in der Stadt keine Halle frei ist, ist nicht wählbar; die Meldung nennt die nächste freie Zeit
    for (const date of dates) {
      const z = await zeitInStadt(input.city, date, input.durationMin, { ab: new Date(Date.now() + REQUEST_MIN_LEAD_HOURS * 3_600_000), exec: tx });
      if (z.art === "keine-halle-frei") throw new DomainError(keineHalleMeldung(input.city, z.naechste, weeks > 1 ? date : undefined));
    }

    if (input.targetTeamId) {
      if (input.targetTeamId === input.teamId) throw new DomainError("Du kannst dein eigenes Team nicht herausfordern.");
      const [target] = await tx.select({ id: teams.id, archivedAt: teams.archivedAt }).from(teams).where(eq(teams.id, input.targetTeamId));
      if (!target || target.archivedAt) throw new DomainError("Dieses Team gibt es nicht mehr.");
    }

    const created = await tx
      .insert(matchRequests)
      .values(
        dates.map((startsAt) => ({
          teamId: input.teamId,
          city: input.city,
          startsAt,
          durationMin: input.durationMin,
          strength: input.strength,
          visibility: input.targetTeamId ? ("private" as const) : input.visibility, // Herausforderungen stehen nie in der öffentlichen Liste
          note: input.note || null,
          targetTeamId: input.targetTeamId ?? null,
        })),
      )
      .returning();
    const request = created[0];
    for (const r of created) await audit(userId, "request.create", "match_request", r.id, { after: r }, tx);
    if (input.targetTeamId) {
      await notifyUsers(
        await teamAdminIds(tx, input.targetTeamId),
        { type: "request.challenge", title: "Ihr wurdet herausgefordert", body: `${await teamName(tx, input.teamId)} fordert euch heraus.`, url: `/suche/${request.id}` },
        tx,
        userId,
      );
    }
    return request;
  });
}

export type RequestFilter = {
  city?: string;
  durationMin?: number;
  minStrength?: number;
  maxStrength?: number;
  date?: string;
};

export async function listOpenRequests(filter: RequestFilter = {}) {
  await connection(); // Uhrzeit und Daten gehören zur Anfrage, nie in die vorberechnete Seite
  const day = filter.date ? berlinDayRange(filter.date) : null;
  return db
    .select({
      id: matchRequests.id,
      teamName: teams.name,
      teamSlug: teams.slug,
      teamStrength: teams.strength,
      city: matchRequests.city,
      startsAt: matchRequests.startsAt,
      durationMin: matchRequests.durationMin,
      strength: matchRequests.strength,
      note: matchRequests.note,
    })
    .from(matchRequests)
    .innerJoin(teams, eq(teams.id, matchRequests.teamId))
    .where(
      and(
        eq(matchRequests.status, "open"),
        eq(matchRequests.visibility, "public"),
        isNull(matchRequests.targetTeamId),
        isNull(teams.archivedAt),
        gt(matchRequests.startsAt, new Date()),
        filter.city ? eq(matchRequests.city, filter.city) : undefined,
        filter.durationMin ? eq(matchRequests.durationMin, filter.durationMin) : undefined,
        filter.minStrength ? gte(matchRequests.strength, filter.minStrength) : undefined,
        filter.maxStrength ? lte(matchRequests.strength, filter.maxStrength) : undefined,
        day ? and(gte(matchRequests.startsAt, day.from), sql`${matchRequests.startsAt} < ${day.to}`) : undefined,
      ),
    )
    .orderBy(asc(matchRequests.startsAt))
    .limit(50);
}

export async function getRequest(id: string) {
  await connection();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({
      id: matchRequests.id,
      teamId: teams.id,
      teamName: teams.name,
      teamSlug: teams.slug,
      teamStrength: teams.strength,
      city: matchRequests.city,
      startsAt: matchRequests.startsAt,
      durationMin: matchRequests.durationMin,
      strength: matchRequests.strength,
      visibility: matchRequests.visibility,
      status: matchRequests.status,
      note: matchRequests.note,
      targetTeamId: matchRequests.targetTeamId,
      archivedAt: teams.archivedAt,
    })
    .from(matchRequests)
    .innerJoin(teams, eq(teams.id, matchRequests.teamId))
    .where(eq(matchRequests.id, id));
  if (!row) return null;
  return { ...row, isOpen: row.status === "open" && !row.archivedAt && row.startsAt.getTime() > Date.now() };
}

export async function myAdminTeams(userId: string) {
  return db
    .select({ id: teams.id, name: teams.name, slug: teams.slug, city: teams.city, strength: teams.strength })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.userId, userId), eq(teamMembers.role, "admin"), eq(teams.kind, "team")))
    .orderBy(teams.name);
}

export async function cancelRequest(userId: string, requestId: string) {
  await db.transaction(async (tx) => {
    const [request] = await tx.select().from(matchRequests).where(eq(matchRequests.id, requestId)).for("update");
    if (!request) throw new DomainError("Spielsuche nicht gefunden.");
    if (!(await isAdmin(tx, userId, request.teamId))) throw new DomainError("Nur Captains können die Suche zurückziehen.");
    if (request.status !== "open") throw new DomainError("Diese Spielsuche ist nicht mehr offen.");
    await tx.update(matchRequests).set({ status: "cancelled" }).where(eq(matchRequests.id, requestId));
    await audit(userId, "request.cancel", "match_request", requestId, { before: { status: "open" }, after: { status: "cancelled" } }, tx);
  });
}

/** Nimmt eine Spielsuche an. Zeilensperre verhindert, dass zwei Teams gleichzeitig annehmen. */
export async function acceptRequest(userId: string, eingabeRequestId: string, eingabeTeamId: string) {
  const requestId = kennung(eingabeRequestId); // Eingabe-Kennung in der Schreibweise der Datenbank (Backlog 461)
  if (!requestId) throw new DomainError("Spielsuche nicht gefunden.");
  const teamId = kennung(eingabeTeamId); // Vergleich mit request.teamId nur in der Schreibweise der Datenbank
  if (!teamId) throw new DomainError("Nur Captains können Spielsuchen annehmen.");
  return db.transaction(async (tx) => {
    const [request] = await tx.select().from(matchRequests).where(eq(matchRequests.id, requestId)).for("update");
    if (!request) throw new DomainError("Spielsuche nicht gefunden.");
    if (request.status !== "open") throw new DomainError("Diese Spielsuche ist nicht mehr offen. Jemand war schneller.");
    if (request.startsAt.getTime() < Date.now() + REQUEST_MIN_LEAD_HOURS * 3_600_000) {
      throw new DomainError("Diese Spielsuche liegt zu nah am Anstoß und kann nicht mehr angenommen werden.");
    }
    assertMinLead(request.startsAt); // zentrale Untergrenze (1 Stunde)
    if (request.teamId === teamId) throw new DomainError("Du kannst deine eigene Spielsuche nicht annehmen.");
    if (request.targetTeamId && request.targetTeamId !== teamId) throw new DomainError("Diese Herausforderung gilt einem anderen Team.");
    if (!(await isAdmin(tx, userId, teamId))) throw new DomainError("Nur Captains können Spielsuchen annehmen.");
    const beteiligt = await tx.select({ id: teams.id, archivedAt: teams.archivedAt }).from(teams).where(inArray(teams.id, [request.teamId, teamId]));
    if (beteiligt.some((t) => t.id === request.teamId && t.archivedAt)) throw new DomainError("Diese Spielsuche ist nicht mehr offen.");
    if (beteiligt.some((t) => t.archivedAt)) throw new DomainError("Team nicht gefunden.");
    if (await hasConflict(tx, teamId, request.startsAt)) {
      throw new DomainError("Dein Team hat um diese Zeit schon eine Spielsuche oder ein Spiel.");
    }

    const price = await priceFor(tx, null, request.durationMin);
    const [match] = await tx
      .insert(matches)
      .values({
        number: request.number, // das Spiel behält die Nummer der Suche
        priceCents: price?.priceCents ?? null,
        costCents: price?.costCents ?? null,
        requestId: request.id,
        homeTeamId: request.teamId,
        awayTeamId: teamId,
        startsAt: request.startsAt,
        durationMin: request.durationMin,
        visibility: request.visibility,
      })
      .returning();

    // Beide Team-Admins sind von Anfang an Teilnehmer der Lobby.
    const admins = await tx
      .select({ userId: teamMembers.userId, teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(or(eq(teamMembers.teamId, request.teamId), eq(teamMembers.teamId, teamId)), eq(teamMembers.role, "admin")));
    if (admins.length) {
      await tx
        .insert(matchParticipants)
        .values(admins.map((a) => ({ matchId: match.id, userId: a.userId, teamId: a.teamId })))
        .onConflictDoNothing();
    }

    await tx.update(matchRequests).set({ status: "matched" }).where(eq(matchRequests.id, request.id));
    await audit(userId, "request.accept", "match_request", request.id, { after: { matchId: match.id, awayTeamId: teamId } }, tx);
    const [homeName, awayName] = [await teamName(tx, request.teamId), await teamName(tx, teamId)];
    await notifyUsers(
      await teamAdminIds(tx, request.teamId),
      { type: "request.accepted", title: "Dein Gegner steht fest", body: `${awayName} hat deine Spielsuche angenommen: ${homeName} gegen ${awayName}.`, url: `/lobby/${match.id}` },
      tx,
      userId,
    );
    return match;
  });
}

export type ChallengeRow = { href?: string; id: string; startsAt: Date; durationMin: number; city: string; fromTeam: string; fromSlug: string; toTeam: string; toSlug: string; myTeamId: string; note: string | null };

/** Herausforderungen, die dein Team bekommen hat (eingehend) und die ihr verschickt habt (ausgehend). Nur offene, nur für Team-Admins. */
export async function myChallenges(userId: string): Promise<{ incoming: ChallengeRow[]; outgoing: ChallengeRow[] }> {
  await connection();
  const from = alias(teams, "from_team");
  const to = alias(teams, "to_team");
  const rows = await db
    .select({
      id: matchRequests.id,
      startsAt: matchRequests.startsAt,
      durationMin: matchRequests.durationMin,
      city: matchRequests.city,
      note: matchRequests.note,
      fromId: from.id,
      fromTeam: from.name,
      fromSlug: from.slug,
      toId: to.id,
      toTeam: to.name,
      toSlug: to.slug,
    })
    .from(matchRequests)
    .innerJoin(from, eq(from.id, matchRequests.teamId))
    .innerJoin(to, eq(to.id, matchRequests.targetTeamId))
    .innerJoin(teamMembers, and(eq(teamMembers.userId, userId), eq(teamMembers.role, "admin"), or(eq(teamMembers.teamId, from.id), eq(teamMembers.teamId, to.id))))
    .where(and(eq(matchRequests.status, "open"), gt(matchRequests.startsAt, new Date())))
    .orderBy(asc(matchRequests.startsAt));
  const seen = new Set<string>();
  const incoming: ChallengeRow[] = [];
  const outgoing: ChallengeRow[] = [];
  for (const r of rows) {
    const key = r.id;
    if (seen.has(key)) continue;
    seen.add(key);
    // admin des Zielteams: eingehend; sonst ausgehend
    const isTarget = (await isAdmin(db, userId, r.toId)) === true;
    const row: ChallengeRow = { id: r.id, startsAt: r.startsAt, durationMin: r.durationMin, city: r.city, fromTeam: r.fromTeam, fromSlug: r.fromSlug, toTeam: r.toTeam, toSlug: r.toSlug, myTeamId: isTarget ? r.toId : r.fromId, note: r.note };
    (isTarget ? incoming : outgoing).push(row);
  }
  // Direkt-Herausforderungen (Lobby wartet auf Annahme)
  const pending = await pendingChallengeMatches(userId);
  const names = new Map((await db.select({ id: teams.id, name: teams.name, slug: teams.slug }).from(teams)).map((x) => [x.id, x]));
  for (const m of pending) {
    const from = names.get(m.home);
    const to = names.get(m.away);
    if (!from || !to) continue;
    const isTarget = (await isAdmin(db, userId, m.away)) === true;
    const row: ChallengeRow = { href: `/lobby/${m.id}`, id: m.id, startsAt: m.deadline ?? m.startsAt /* Antwortfrist der wartenden Lobby (Terminwahl-Frist), sonst Anstoß */, durationMin: 60, city: "", fromTeam: from.name, fromSlug: from.slug, toTeam: to.name, toSlug: to.slug, myTeamId: isTarget ? m.away : m.home, note: null };
    (isTarget ? incoming : outgoing).unshift(row);
  }
  return { incoming, outgoing };
}
