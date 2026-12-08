import { and, asc, count, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { gastSichtbarSpalte } from "@/server/profil-sicht";
import { connection } from "next/server";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, teams, users } from "@/db/schema";
import { MAX_PER_TEAM } from "@/lib/lobby-rules";
import { teamStats } from "@/db/schema-community";
import { queueParticipants, matchmakingQueue, type QueueWindow } from "@/db/schema-matchmaking";
import { initialTeamElo } from "@/lib/elo";
import { findPairs, overlap, suggestSlots, strengthOk, type Pair, MAX_WINDOW_DAYS_AHEAD, MAX_WINDOWS, MIN_LEAD_MS, QUEUE_LIFETIME_MS, usableWindows, type QueueEntry } from "@/lib/matchmaking";
import { toBerlinInputValue } from "@/lib/time";
import { CITIES } from "@/lib/validation";
import { zeitInStadt } from "./venue-availability";
import { audit } from "./audit";
import { teamName } from "./names";
import { notifyUsers, teamAdminIds } from "./notifications";
import { insertOptions } from "./scheduling";
import { DomainError } from "./teams";
import { kennung } from "@/lib/kennung";
import type { Tx } from "./tx";

const DAY = 86_400_000;

export async function teamElo(teamId: string): Promise<number> {
  const [s] = await db.select({ elo: teamStats.elo }).from(teamStats).where(eq(teamStats.teamId, teamId));
  if (s) return s.elo;
  const [t] = await db.select({ strength: teams.strength }).from(teams).where(eq(teams.id, teamId));
  return initialTeamElo(t?.strength ?? 3);
}

export type QueueInput = { teamId: string; city: string; durationMin: number; windows: { from: Date; to: Date }[]; note?: string; wantStrengthMin?: number | null; wantStrengthMax?: number | null };

export async function joinQueue(userId: string, input: QueueInput) {
  const now = new Date();
  if (!(CITIES as readonly string[]).includes(input.city)) throw new DomainError("Bitte wähle eine Stadt.");
  if (input.durationMin !== 60 && input.durationMin !== 90) throw new DomainError("Dauer: 60 oder 90 Minuten.");
  if (input.windows.length === 0) throw new DomainError("Bitte gib mindestens ein Zeitfenster an.");
  if (input.windows.length > MAX_WINDOWS) throw new DomainError(`Höchstens ${MAX_WINDOWS} Zeitfenster.`);
  for (const w of input.windows) {
    if (!(w.from < w.to)) throw new DomainError("Ein Zeitfenster endet vor seinem Beginn.");
    if (w.to.getTime() > now.getTime() + MAX_WINDOW_DAYS_AHEAD * DAY) throw new DomainError(`Zeitfenster dürfen höchstens ${MAX_WINDOW_DAYS_AHEAD} Tage in der Zukunft liegen.`);
  }
  const wantMin = input.wantStrengthMin ?? null;
  const wantMax = input.wantStrengthMax ?? null;
  for (const v of [wantMin, wantMax]) if (v !== null && (!Number.isInteger(v) || v < 1 || v > 5)) throw new Error("bad strength");
  if (wantMin !== null && wantMax !== null && wantMin > wantMax) throw new DomainError("Die gesuchte Spielstärke ist umgekehrt: „von“ muss kleiner oder gleich „bis“ sein.");
  const note = (input.note ?? "").replace(/[\u0000-\u001F]/g, " ").trim().slice(0, 200) || null;
  const usable = usableWindows(input.windows, input.durationMin, now);
  if (usable.length === 0) throw new DomainError(`Kein Zeitfenster passt: Es muss mindestens ${input.durationMin} Minuten lang sein und mindestens 24 Stunden in der Zukunft enden.`);

  const [m] = await db.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, input.teamId), eq(teamMembers.userId, userId)));
  if (m?.role !== "admin") throw new DomainError("Nur Captains können das Team in die Warteschlange stellen.");
  const [team] = await db.select({ archivedAt: teams.archivedAt }).from(teams).where(eq(teams.id, input.teamId));
  if (!team || team.archivedAt) throw new DomainError("Team nicht gefunden.");

  const windows: QueueWindow[] = input.windows.map((w) => ({ from: w.from.toISOString(), to: w.to.toISOString() }));
  try {
    const [entry] = await db.insert(matchmakingQueue).values({ teamId: input.teamId, createdBy: userId, city: input.city, durationMin: input.durationMin, windows, note, wantStrengthMin: wantMin, wantStrengthMax: wantMax, expiresAt: new Date(now.getTime() + QUEUE_LIFETIME_MS) }).returning({ id: matchmakingQueue.id });
    await db.insert(queueParticipants).values({ queueId: entry.id, userId }); // der Captain ist als Erster in der Lobby
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code;
    if (code === "23505") throw new DomainError("Dein Team wartet schon auf einen Gegner.");
    throw error;
  }
  await audit(userId, "matchmaking.join", "team", input.teamId, { after: { city: input.city, durationMin: input.durationMin } });
  return runMatchmaker(now);
}

export async function leaveQueue(userId: string, teamId: string) {
  const [m] = await db.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
  if (m?.role !== "admin") throw new DomainError("Nur Captains können die Suche abbrechen.");
  const rows = await db.update(matchmakingQueue).set({ status: "cancelled" }).where(and(eq(matchmakingQueue.teamId, teamId), eq(matchmakingQueue.status, "waiting"))).returning({ id: matchmakingQueue.id });
  if (rows.length === 0) throw new DomainError("Dein Team wartet nicht auf einen Gegner.");
  await audit(userId, "matchmaking.leave", "team", teamId, {});
}

/**
 * Läuft bei jedem Beitritt und jede Minute (Job): beendet abgelaufene Einträge, paart passende Teams und legt für jedes Paar
 * ein Spiel an, dessen Termin und Ort die Teams anschließend gemeinsam wählen. Gibt die Zahl neuer Spiele zurück.
 */
/** Teams suchen sich ihren Gegner selbst aus den offenen Lobbys aus. Die automatische Paarung nach Elo ist vorerst aus (Tests und später möglich). */
export const AUTO_PAIRING = false;

export async function runMatchmaker(now: Date = new Date(), autoPair: boolean = AUTO_PAIRING): Promise<number> {
  await db.update(matchmakingQueue).set({ status: "expired" }).where(and(eq(matchmakingQueue.status, "waiting"), lt(matchmakingQueue.expiresAt, now)));
  let created = 0;
  if (!autoPair) return 0;
  // Es kann mehrere Paarungen geben; jede läuft in einer eigenen Transaktion mit Zeilensperre.
  for (let round = 0; round < 20; round++) {
    const made = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(matchmakingQueue)
        .where(and(eq(matchmakingQueue.status, "waiting"), sql`${matchmakingQueue.expiresAt} >= ${now}`))
        .orderBy(asc(matchmakingQueue.createdAt))
        .for("update", { skipLocked: true });
      if (rows.length < 2) return false;

      const elos = new Map<string, number>();
      const strengths = new Map<string, number>();
      for (const r of rows) {
        elos.set(r.teamId, await teamElo(r.teamId));
        const [t] = await tx.select({ strength: teams.strength }).from(teams).where(eq(teams.id, r.teamId));
        strengths.set(r.teamId, t?.strength ?? 3);
      }
      const entries: QueueEntry[] = rows.map((r) => ({
        id: r.id,
        number: r.number,
        teamId: r.teamId,
        city: r.city,
        durationMin: r.durationMin,
        elo: elos.get(r.teamId)!,
        createdAt: r.createdAt,
        windows: r.windows.map((w) => ({ from: new Date(w.from), to: new Date(w.to) })),
        strength: strengths.get(r.teamId),
        wantMin: r.wantStrengthMin,
        wantMax: r.wantStrengthMax,
      }));
      const pair = findPairs(entries, now)[0];
      if (!pair) return false;

      await createPairedMatch(tx, pair, now);
      return true;
    });
    if (!made) break;
    created += 1;
  }
  return created;
}


/** Legt für ein Paar das Spiel an: Hallen-Veto (oder Zeitvorschläge), Admins in die Lobby, Einträge auf "gepaart", Benachrichtigungen. */
async function createPairedMatch(tx: Tx, pair: Pair, now: Date) {
  const common = overlap(usableWindows(pair.a.windows, pair.a.durationMin, now), usableWindows(pair.b.windows, pair.b.durationMin, now), pair.a.durationMin);
  const [match] = await tx
    .insert(matches)
    .values({
      timeWindows: common.map((w) => ({ from: w.from.toISOString(), to: w.to.toISOString() })),
      ...(pair.a.number ? { number: pair.a.number } : {}),
      homeTeamId: pair.a.teamId,
      awayTeamId: pair.b.teamId,
      startsAt: pair.slots[0],
      durationMin: pair.a.durationMin,
      visibility: "public",
      schedulingOpen: true,
      schedulingDeadline: new Date(now.getTime() + 48 * 3_600_000), // Terminwahl; danach Hallen-Anfrage und Veto
    })
    .returning();

  // Erst der Termin (aus der Überschneidung der Zeitfenster); danach werden die Hallen angefragt und das Veto beginnt.
  // Hallen-Kalender (011 AC-12, Option A): Zeiten, zu denen in der Stadt keine Halle frei ist, werden nicht vorgeschlagen (bleibt keine übrig, schlagen die Teams selbst vor).
  const slots: Date[] = [];
  for (const startsAt of pair.slots) {
    const z = await zeitInStadt(pair.a.city, startsAt, pair.a.durationMin, { exec: tx });
    if (z.art !== "keine-halle-frei") slots.push(startsAt);
  }
  if (slots.length) await insertOptions(tx, match.id, slots.map((startsAt) => ({ startsAt })));
  if (slots.length && slots[0].getTime() !== pair.slots[0].getTime()) await tx.update(matches).set({ startsAt: slots[0] }).where(eq(matches.id, match.id));

  const admins = await tx
    .select({ userId: teamMembers.userId, teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(and(inArray(teamMembers.teamId, [pair.a.teamId, pair.b.teamId]), eq(teamMembers.role, "admin")));
  if (admins.length) await tx.insert(matchParticipants).values(admins.map((a) => ({ matchId: match.id, userId: a.userId, teamId: a.teamId }))).onConflictDoNothing();

  // Wer der offenen Lobby schon beigetreten war, ist jetzt im Spiel
  const joined = await tx.select({ userId: queueParticipants.userId }).from(queueParticipants).where(eq(queueParticipants.queueId, pair.a.id));
  if (joined.length) await tx.insert(matchParticipants).values(joined.map((j) => ({ matchId: match.id, userId: j.userId, teamId: pair.a.teamId }))).onConflictDoNothing();

  await tx.update(matchmakingQueue).set({ status: "matched", matchId: match.id }).where(inArray(matchmakingQueue.id, [pair.a.id, pair.b.id]));
  await audit(null, "matchmaking.matched", "match", match.id, { after: { home: pair.a.teamId, away: pair.b.teamId, eloDiff: pair.eloDiff } }, tx);

  const [nameA, nameB] = [await teamName(tx, pair.a.teamId), await teamName(tx, pair.b.teamId)];
  await notifyUsers(await teamAdminIds(tx, pair.a.teamId), { type: "match.found", title: "Gegner gefunden", body: `${nameB} (Elo ${pair.b.elo}) wartet auf euch. Einigt euch auf Tag und Uhrzeit, danach folgen Halle und Veto.`, url: `/lobby/${match.id}` }, tx);
  await notifyUsers(await teamAdminIds(tx, pair.b.teamId), { type: "match.found", title: "Gegner gefunden", body: `${nameA} (Elo ${pair.a.elo}) wartet auf euch. Einigt euch auf Tag und Uhrzeit, danach folgen Halle und Veto.`, url: `/lobby/${match.id}` }, tx);
}

export const MIN_LEAD_HOURS_QUEUE = MIN_LEAD_MS / 3_600_000;

/** Stand der Warteschlange für die Seite: eigene Einträge der Admin-Teams und Zahl wartender Teams pro Stadt. */
export async function queueOverview(userId: string | null) {
  await connection();
  const waiting = await db
    .select({ city: matchmakingQueue.city, n: count() })
    .from(matchmakingQueue)
    .innerJoin(teams, eq(teams.id, matchmakingQueue.teamId))
    .where(and(eq(matchmakingQueue.status, "waiting"), isNull(teams.archivedAt), sql`${matchmakingQueue.expiresAt} >= now()`))
    .groupBy(matchmakingQueue.city)
    .orderBy(asc(matchmakingQueue.city));
  const mine = userId
    ? await db
        .select({ id: matchmakingQueue.id, teamId: matchmakingQueue.teamId, teamName: teams.name, city: matchmakingQueue.city, durationMin: matchmakingQueue.durationMin, windows: matchmakingQueue.windows, createdAt: matchmakingQueue.createdAt, status: matchmakingQueue.status, matchId: matchmakingQueue.matchId })
        .from(matchmakingQueue)
        .innerJoin(teams, eq(teams.id, matchmakingQueue.teamId))
        .innerJoin(teamMembers, and(eq(teamMembers.teamId, matchmakingQueue.teamId), eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")))
        .where(and(inArray(matchmakingQueue.status, ["waiting", "matched"]), sql`${matchmakingQueue.createdAt} > now() - interval '3 days'`))
        .orderBy(desc(matchmakingQueue.createdAt))
        .limit(10)
    : [];
  return { waiting, mine, minDay: toBerlinInputValue(new Date(Date.now() + 24 * 3_600_000)).slice(0, 10) };
}

export type OpenSearch = {
  id: string;
  number: number;
  teamId: string;
  teamName: string;
  teamSlug: string;
  city: string;
  durationMin: number;
  windows: QueueWindow[];
  note: string | null;
  wantStrengthMin: number | null;
  wantStrengthMax: number | null;
  createdAt: Date;
  expiresAt: Date;
  strength: number;
  elo: number;
  playedMatches: number;
  members: number;
  verified: boolean;
};

/** Alle offenen Suchen im Matchmaking mit allem, was ein anderes Team zur Entscheidung braucht. Öffentlich einsehbar. */
export async function listOpenSearches(filter: { city?: string; durationMin?: number } = {}): Promise<OpenSearch[]> {
  await connection();
  const rows = await db
    .select({
      id: matchmakingQueue.id,
      number: matchmakingQueue.number,
      teamId: teams.id,
      teamName: teams.name,
      teamSlug: teams.slug,
      city: matchmakingQueue.city,
      durationMin: matchmakingQueue.durationMin,
      windows: matchmakingQueue.windows,
      note: matchmakingQueue.note,
      wantStrengthMin: matchmakingQueue.wantStrengthMin,
      wantStrengthMax: matchmakingQueue.wantStrengthMax,
      createdAt: matchmakingQueue.createdAt,
      expiresAt: matchmakingQueue.expiresAt,
      strength: teams.strength,
      verified: teams.isVerified,
      elo: teamStats.elo,
      playedMatches: teamStats.matches,
      members: sql<number>`(select count(*)::int from team_members m where m.team_id = ${teams.id})`,
    })
    .from(matchmakingQueue)
    .innerJoin(teams, eq(teams.id, matchmakingQueue.teamId))
    .leftJoin(teamStats, eq(teamStats.teamId, teams.id))
    .where(and(eq(matchmakingQueue.status, "waiting"), isNull(teams.archivedAt), sql`${matchmakingQueue.expiresAt} >= now()`, filter.city ? eq(matchmakingQueue.city, filter.city) : undefined, filter.durationMin ? eq(matchmakingQueue.durationMin, filter.durationMin) : undefined))
    .orderBy(asc(matchmakingQueue.createdAt))
    .limit(100);
  return rows.map((r) => ({ ...r, elo: r.elo ?? initialTeamElo(r.strength), playedMatches: r.playedMatches ?? 0 }));
}

/**
 * Ein Team nimmt eine offene Suche direkt an (ohne auf die automatische Paarung zu warten). Es verpflichtet sich auf die Zeitfenster der Suche.
 * Der Wunsch zur Spielstärke gilt auch hier. Eine eigene Suche des annehmenden Teams endet damit.
 */
export async function acceptSearch(userId: string, entryId: string, eingabeTeamId: string) {
  const teamId = kennung(eingabeTeamId); // Vergleich mit entry.teamId nur in der Schreibweise der Datenbank
  if (!teamId || !kennung(entryId)) throw new DomainError("Diese Suche ist nicht mehr offen. Jemand war schneller.");
  const now = new Date();
  return db.transaction(async (tx) => {
    const [entry] = await tx.select().from(matchmakingQueue).where(eq(matchmakingQueue.id, entryId)).for("update");
    if (!entry || entry.status !== "waiting" || entry.expiresAt < now) throw new DomainError("Diese Suche ist nicht mehr offen. Jemand war schneller.");
    if (entry.teamId === teamId) throw new DomainError("Du kannst deine eigene Suche nicht annehmen.");
    const [gegner] = await tx.select({ archivedAt: teams.archivedAt }).from(teams).where(eq(teams.id, entry.teamId));
    if (!gegner || gegner.archivedAt) throw new DomainError("Diese Suche ist nicht mehr offen.");
    const [m] = await tx.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
    if (m?.role !== "admin") throw new DomainError("Nur Captains können Suchen annehmen.");
    const [mine] = await tx.select({ strength: teams.strength, archivedAt: teams.archivedAt }).from(teams).where(eq(teams.id, teamId));
    if (!mine || mine.archivedAt) throw new DomainError("Team nicht gefunden.");
    if (!strengthOk({ wantMin: entry.wantStrengthMin, wantMax: entry.wantStrengthMax }, mine.strength)) throw new DomainError("Dieses Team sucht eine andere Spielstärke als die eures Teams.");

    const windows = entry.windows.map((w) => ({ from: new Date(w.from), to: new Date(w.to) }));
    const slots = suggestSlots(overlap(usableWindows(windows, entry.durationMin, now), usableWindows(windows, entry.durationMin, now), entry.durationMin), entry.durationMin);
    if (slots.length === 0) throw new DomainError("Die Zeitfenster dieser Suche liegen zu nah oder sind vorbei.");

    // eigene Suche beenden; eigener (gepaarter) Eintrag speichert die Zeitfenster der Suche, damit das Veto Termine daraus bilden kann
    await tx.update(matchmakingQueue).set({ status: "cancelled" }).where(and(eq(matchmakingQueue.teamId, teamId), eq(matchmakingQueue.status, "waiting")));
    const [own] = await tx
      .insert(matchmakingQueue)
      .values({ teamId, createdBy: userId, city: entry.city, durationMin: entry.durationMin, windows: entry.windows, status: "waiting", expiresAt: entry.expiresAt })
      .returning();
    const [eloA, eloB] = [await teamElo(entry.teamId), await teamElo(teamId)];
    const a: QueueEntry = { id: entry.id, number: entry.number, teamId: entry.teamId, city: entry.city, durationMin: entry.durationMin, elo: eloA, createdAt: entry.createdAt, windows };
    const b: QueueEntry = { id: own.id, teamId, city: entry.city, durationMin: entry.durationMin, elo: eloB, createdAt: now, windows };
    await createPairedMatch(tx, { a, b, eloDiff: Math.abs(eloA - eloB), slots }, now);
    await audit(userId, "matchmaking.accept", "team", teamId, { after: { entryId, opponent: entry.teamId } }, tx);
    const [match] = await tx.select({ matchId: matchmakingQueue.matchId }).from(matchmakingQueue).where(eq(matchmakingQueue.id, entry.id));
    return match.matchId!;
  });
}

export type OpenLobbyView = {
  id: string;
  number: number;
  status: "waiting" | "matched" | "cancelled" | "expired";
  matchId: string | null;
  team: { id: string; name: string; slug: string };
  city: string;
  durationMin: number;
  windows: { from: string; to: string }[];
  note: string | null;
  members: { userId: string; name: string; isAdmin: boolean; joined: boolean; profilOffen: boolean; gastSichtbar: boolean }[];
  slots: number; // so viele Plätze hat das Team (Startspieler plus Ersatz)
  joinedCount: number; // Anzahl beigetretener Spieler; für alle sichtbar, auch ohne Namen
  viewer: { isMember: boolean; isAdmin: boolean; joined: boolean };
};

/** Die Übersicht einer offenen Lobby: das Team mit allen Mitgliedern, wer schon beigetreten ist, und wie viele Plätze noch frei sind. */
export async function getOpenLobby(entryId: string, viewerId: string | null): Promise<OpenLobbyView | null> {
  await connection();
  const [e] = await db
    .select({ id: matchmakingQueue.id, number: matchmakingQueue.number, status: matchmakingQueue.status, matchId: matchmakingQueue.matchId, city: matchmakingQueue.city, durationMin: matchmakingQueue.durationMin, windows: matchmakingQueue.windows, note: matchmakingQueue.note, teamId: teams.id, teamName: teams.name, teamSlug: teams.slug })
    .from(matchmakingQueue)
    .innerJoin(teams, eq(teams.id, matchmakingQueue.teamId))
    .where(eq(matchmakingQueue.id, entryId));
  if (!e) return null;
  const rows = await db
    .select({ userId: users.id, name: sql<string>`coalesce(${users.nickname}, ${users.name})`, role: teamMembers.role, profilOffen: users.profilePublic, gastSichtbar: gastSichtbarSpalte() })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(eq(teamMembers.teamId, e.teamId))
    .orderBy(asc(teamMembers.role), asc(users.name));
  const joined = new Set((await db.select({ userId: queueParticipants.userId }).from(queueParticipants).where(eq(queueParticipants.queueId, e.id))).map((j) => j.userId));
  const mine = viewerId ? rows.find((r) => r.userId === viewerId) : undefined;
  return {
    id: e.id,
    number: e.number,
    status: e.status,
    matchId: e.matchId,
    team: { id: e.teamId, name: e.teamName, slug: e.teamSlug },
    city: e.city,
    durationMin: e.durationMin,
    windows: e.windows,
    note: e.note,
    // Datenschutz (AC-5): Namen und IDs der Spieler nur für Teammitglieder; alle anderen sehen nur die Anzahl.
    members: mine ? rows.map((r) => ({ userId: r.userId, name: r.name, isAdmin: r.role === "admin", joined: joined.has(r.userId), profilOffen: r.profilOffen, gastSichtbar: r.gastSichtbar })) : [],
    slots: MAX_PER_TEAM,
    joinedCount: rows.filter((r) => joined.has(r.userId)).length,
    viewer: { isMember: Boolean(mine), isAdmin: mine?.role === "admin", joined: viewerId ? joined.has(viewerId) : false },
  };
}

/** Ein Teammitglied tritt der offenen Lobby seines Teams bei (oder verlässt sie wieder). */
export async function setOpenLobbyJoined(userId: string, entryId: string, join: boolean) {
  const [e] = await db.select().from(matchmakingQueue).where(eq(matchmakingQueue.id, entryId));
  if (!e || e.status !== "waiting") throw new DomainError("Diese Lobby ist nicht mehr offen.");
  const [m] = await db.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, e.teamId), eq(teamMembers.userId, userId)));
  if (!m) throw new DomainError("Nur Spieler des Teams können der Lobby beitreten.");
  if (!join) {
    await db.delete(queueParticipants).where(and(eq(queueParticipants.queueId, entryId), eq(queueParticipants.userId, userId)));
    return;
  }
  const [{ n }] = await db.select({ n: count() }).from(queueParticipants).where(eq(queueParticipants.queueId, entryId));
  if (n >= MAX_PER_TEAM) throw new DomainError("Die Lobby ist voll.");
  await db.insert(queueParticipants).values({ queueId: entryId, userId }).onConflictDoNothing();
  await audit(userId, "matchmaking.lobby.join", "team", e.teamId, {});
}
