import { and, count, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { clearCoversInvolving } from "./payments/cover-clear";
import { alias } from "drizzle-orm/pg-core";
import { connection } from "next/server";
import { db } from "@/db";
import {
  auditLog,
  invites,
  matchEvents,
  matchParticipants,
  matchRequests,
  matchResults,
  matches,
  notifications,
  teamMembers,
  teams,
  users,
} from "@/db/schema";
import { ASSIGNABLE_ROLES, isOwner, type Role } from "@/lib/roles";
import { kennung } from "@/lib/kennung";
import { audit } from "./audit";
import { DomainError } from "./teams";
import { hasChargeRows } from "./wallet";

export const PAGE_SIZE = 25;
const likeTerm = (q: string) => `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

// ---------------------------------------------------------------------------------------------
// Übersicht und Aufgaben
// ---------------------------------------------------------------------------------------------

export async function getOverview() {
  await connection();
  const now = new Date();
  const one = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  const [usersN, teamsN, openRequests, upcoming, live, disputed, undelivered] = await Promise.all([
    one(db.select({ n: count() }).from(users)),
    one(db.select({ n: count() }).from(teams).where(and(isNull(teams.archivedAt), eq(teams.kind, "team")))), // nie Spiel-Teams oder Platzhalter von Privatspielen
    one(db.select({ n: count() }).from(matchRequests).where(and(eq(matchRequests.status, "open"), sql`${matchRequests.startsAt} > ${now}`))),
    one(db.select({ n: count() }).from(matches).where(and(inArray(matches.status, ["lobby", "confirmed"]), sql`${matches.startsAt} > ${now}`))),
    one(db.select({ n: count() }).from(matches).where(and(inArray(matches.status, ["lobby", "confirmed"]), sql`${matches.startsAt} <= ${now}`))),
    one(db.select({ n: count() }).from(matches).where(eq(matches.status, "disputed"))),
    one(db.select({ n: count() }).from(notifications).where(isNull(notifications.deliveredAt))),
  ]);
  return { users: usersN, teams: teamsN, openRequests, upcoming, live, disputed, undelivered };
}

export async function listDisputed() {
  await connection();
  const home = alias(teams, "home");
  const away = alias(teams, "away");
  return db
    .select({
      matchId: matches.id,
      startsAt: matches.startsAt,
      homeName: home.name,
      awayName: away.name,
      homeScore: matchResults.homeScore,
      awayScore: matchResults.awayScore,
      reason: matchResults.disputeReason,
    })
    .from(matches)
    .innerJoin(home, eq(home.id, matches.homeTeamId))
    .innerJoin(away, eq(away.id, matches.awayTeamId))
    .leftJoin(matchResults, eq(matchResults.matchId, matches.id))
    .where(eq(matches.status, "disputed"))
    .orderBy(matches.startsAt);
}

/** Spiele, die schon begonnen haben, aber nach 6 Stunden noch kein Ergebnis haben. */
export async function listStaleMatches() {
  await connection();
  const home = alias(teams, "home");
  const away = alias(teams, "away");
  const cutoff = new Date(Date.now() - 6 * 3_600_000);
  return db
    .select({ matchId: matches.id, startsAt: matches.startsAt, homeName: home.name, awayName: away.name })
    .from(matches)
    .innerJoin(home, eq(home.id, matches.homeTeamId))
    .innerJoin(away, eq(away.id, matches.awayTeamId))
    .leftJoin(matchResults, eq(matchResults.matchId, matches.id))
    .where(and(eq(matches.status, "confirmed"), sql`${matches.startsAt} < ${cutoff}`, isNull(matchResults.matchId)))
    .orderBy(matches.startsAt)
    .limit(20);
}

// ---------------------------------------------------------------------------------------------
// Spiele
// ---------------------------------------------------------------------------------------------

/** `mitZahlungen`: nur für Admin 1 (Berechtigung finance): Zahl und Summe der Abbuchungen je Spiel. Sonst bleiben beide Felder null (Admin 2 sieht keine Beträge). */
export async function listAllMatches(filter: { status?: string; q?: string; page?: number; mitZahlungen?: boolean }) {
  await connection();
  const home = alias(teams, "home");
  const away = alias(teams, "away");
  const page = Math.max(1, filter.page ?? 1);
  const conditions = [
    filter.status && ["lobby", "confirmed", "played", "disputed", "cancelled"].includes(filter.status)
      ? eq(matches.status, filter.status as "lobby" | "confirmed" | "played" | "disputed" | "cancelled")
      : undefined,
    filter.q ? or(ilike(home.name, likeTerm(filter.q)), ilike(away.name, likeTerm(filter.q))) : undefined,
  ];
  const rows = await db
    .select({
      id: matches.id,
      startsAt: matches.startsAt,
      status: matches.status,
      visibility: matches.visibility,
      venueText: matches.venueText,
      homeName: home.name,
      awayName: away.name,
      // Zahlungsstatus je Spiel (nur Zahl und Summe der erfolgreichen Abbuchungen, keine Personendaten)
      payers: filter.mitZahlungen ? sql<number | null>`(select count(*)::int from payment_charges c where c.match_id = ${matches.id} and c.status = 'succeeded')` : sql<number | null>`null::int`,
      refundedCents: filter.mitZahlungen ? sql<number | null>`(select coalesce(sum(r.amount_cents), 0)::int from payment_refunds r where r.match_id = ${matches.id} and r.status = 'succeeded')` : sql<number | null>`null::int`,
      paidCents: filter.mitZahlungen ? sql<number | null>`(select coalesce(sum(c.amount_cents), 0)::int from payment_charges c where c.match_id = ${matches.id} and c.status = 'succeeded')` : sql<number | null>`null::int`,
    })
    .from(matches)
    .innerJoin(home, eq(home.id, matches.homeTeamId))
    .innerJoin(away, eq(away.id, matches.awayTeamId))
    .where(and(...conditions))
    .orderBy(desc(matches.startsAt))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return { rows: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE, page };
}

// ---------------------------------------------------------------------------------------------
// Nutzer
// ---------------------------------------------------------------------------------------------

export async function listUsers(filter: { q?: string; role?: string; banned?: boolean; page?: number }) {
  await connection();
  const page = Math.max(1, filter.page ?? 1);
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isOwner: users.isOwner,
      city: users.city,
      isVerifiedPro: users.isVerifiedPro,
      isOrganizer: users.isOrganizer,
      bannedAt: users.bannedAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(
      and(
        filter.q ? or(ilike(users.name, likeTerm(filter.q)), ilike(users.email, likeTerm(filter.q))) : undefined,
        filter.role && ["player", "admin"].includes(filter.role) ? eq(users.role, filter.role as Role) : undefined,
        filter.banned ? isNotNull(users.bannedAt) : undefined,
      ),
    )
    .orderBy(desc(users.createdAt))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return { rows: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE, page };
}

export async function setBanned(actorId: string, eingabeId: string, banned: boolean, reason: string) {
  const userId = kennung(eingabeId); // Vergleich mit der Sitzung nur in der Schreibweise der Datenbank
  if (!userId) throw new DomainError("Nutzer nicht gefunden.");
  // Sperren UND Aufheben verlangen eine Begründung (Vertrag 009 AC-8); der Wert kommt vom Browser, Steuerzeichen werden vor der Längenprüfung zu Leerzeichen
  const text = String(reason ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  if (text.length < 3 || text.length > 200) throw new DomainError("Bitte gib einen Grund an (3 bis 200 Zeichen).");
  if (actorId === userId) throw new DomainError("Du kannst dich nicht selbst sperren.");
  await db.transaction(async (tx) => {
    const [target] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!target) throw new DomainError("Nutzer nicht gefunden.");
    if (target.role === "admin") throw new DomainError("Plattform-Admins können nicht gesperrt werden. Entziehe zuerst die Rolle.");
    await tx.update(users).set({ bannedAt: banned ? new Date() : null }).where(eq(users.id, userId));
    await audit(actorId, banned ? "user.ban" : "user.unban", "user", userId, { before: { bannedAt: target.bannedAt }, after: { banned, reason: text } }, tx);
  });
}

export async function setRole(actorId: string, eingabeId: string, role: Role) {
  const userId = kennung(eingabeId);
  if (!userId) throw new DomainError("Nutzer nicht gefunden.");
  await db.transaction(async (tx) => {
    // Rollen vergibt nur Admin 1 (Vertrag 009, AC-1/AC-2): auch hier im Server geprüft, nicht nur an der Seite
    if (!ASSIGNABLE_ROLES.includes(role)) throw new DomainError("Diese Rolle gibt es nicht mehr. Vergeben werden nur Spieler und Admin.");
    const [actor] = await tx.select({ role: users.role, isOwner: users.isOwner }).from(users).where(eq(users.id, actorId));
    if (!isOwner(actor)) throw new DomainError("Nur Admin 1 darf Rollen vergeben.");
    const [target] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!target) throw new DomainError("Nutzer nicht gefunden.");
    if (target.isOwner) throw new DomainError("Die Rolle von Admin 1 lässt sich hier nicht ändern. Admin 1 wird über den Betreiber-Schritt abgegeben (docs/BETRIEB.md).");
    if (actorId === userId) throw new DomainError("Du kannst deine eigene Rolle nicht ändern.");
    await tx.update(users).set({ role }).where(eq(users.id, userId));
    await audit(actorId, "user.role", "user", userId, { before: { role: target.role }, after: { role } }, tx);
  });
}

export async function setProBadge(actorId: string, userId: string, value: boolean) {
  await db.transaction(async (tx) => {
    const [target] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!target) throw new DomainError("Nutzer nicht gefunden.");
    await tx.update(users).set({ isVerifiedPro: value }).where(eq(users.id, userId));
    await audit(actorId, "user.pro_badge", "user", userId, { before: { isVerifiedPro: target.isVerifiedPro }, after: { isVerifiedPro: value } }, tx);
  });
}

// ---------------------------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------------------------

export async function listAdminTeams(filter: { q?: string; page?: number }) {
  await connection();
  const page = Math.max(1, filter.page ?? 1);
  const rows = await db
    .select({
      id: teams.id,
      name: teams.name,
      slug: teams.slug,
      city: teams.city,
      isVerified: teams.isVerified,
      archivedAt: teams.archivedAt,
      members: sql<number>`(select count(*)::int from team_members where team_id = ${teams.id})`,
    })
    .from(teams)
    .where(and(eq(teams.kind, "team"), filter.q ? or(ilike(teams.name, likeTerm(filter.q)), ilike(teams.city, likeTerm(filter.q))) : undefined)) // nie Spiel-Teams oder Platzhalter von Privatspielen
    .orderBy(teams.name)
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return { rows: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE, page };
}

export async function setTeamVerified(actorId: string, teamId: string, value: boolean) {
  await db.transaction(async (tx) => {
    const [team] = await tx.select().from(teams).where(eq(teams.id, teamId)).for("update");
    if (!team) throw new DomainError("Team nicht gefunden.");
    await tx.update(teams).set({ isVerified: value }).where(eq(teams.id, teamId));
    await audit(actorId, "team.verify", "team", teamId, { before: { isVerified: team.isVerified }, after: { isVerified: value } }, tx);
  });
}

/** Führt zwei Teams zusammen: Mitglieder, Suchen, Spiele, Einladungen und Ereignisse wandern ins Zielteam. */
export async function mergeTeams(actorId: string, eingabeSourceId: string, eingabeTargetId: string) {
  const sourceId = kennung(eingabeSourceId); // Eingabe-Kennung in der Schreibweise der Datenbank (Backlog 461)
  const targetId = kennung(eingabeTargetId); // Eingabe-Kennung in der Schreibweise der Datenbank (Backlog 461)
  if (!sourceId || !targetId) throw new DomainError("Team nicht gefunden.");
  if (sourceId === targetId) throw new DomainError("Quelle und Ziel müssen verschiedene Teams sein.");
  await db.transaction(async (tx) => {
    // Beide Team-Zeilen in fester Reihenfolge (nach ID) sperren, wie challengeTeam: mergeTeams(A,B) und mergeTeams(B,A) oder ein
    // paralleles challengeTeam laufen so nacheinander und ohne Deadlock.
    const locked = await tx.select().from(teams).where(inArray(teams.id, [sourceId, targetId])).orderBy(teams.id).for("update");
    const source = locked.find((t) => t.id === sourceId);
    const target = locked.find((t) => t.id === targetId);
    if (!source || !target) throw new DomainError("Team nicht gefunden.");

    const [{ between }] = await tx
      .select({ between: count() })
      .from(matches)
      .where(or(and(eq(matches.homeTeamId, sourceId), eq(matches.awayTeamId, targetId)), and(eq(matches.homeTeamId, targetId), eq(matches.awayTeamId, sourceId))));
    if (between > 0) throw new DomainError("Die Teams haben gegeneinander gespielt. Das Zusammenführen würde ein Spiel gegen sich selbst ergeben.");

    // Offene Spiele der beiden Teams sperren (feste Reihenfolge) und prüfen: Läuft schon eine Kartenabbuchung, würde das Zusammenführen Teilnehmer löschen oder umhängen,
    // die bereits belastet wurden (das Spiel ließe sich nie abrechnen). Dann ist das Zusammenführen abgelehnt.
    const open = await tx
      .select({ id: matches.id })
      .from(matches)
      .where(and(inArray(matches.status, ["lobby", "confirmed"]), or(inArray(matches.homeTeamId, [sourceId, targetId]), inArray(matches.awayTeamId, [sourceId, targetId]))))
      .orderBy(matches.id)
      .for("update");
    for (const g of open) if (await hasChargeRows(tx, g.id)) throw new DomainError("Eines der Teams hat ein offenes Spiel, für das die Abbuchung begonnen hat. Zusammenführen ist erst danach möglich.");

    // Mitglieder: wer schon im Ziel ist, behält die dortige Rolle
    const existing = await tx.select({ userId: teamMembers.userId }).from(teamMembers).where(eq(teamMembers.teamId, targetId));
    const have = new Set(existing.map((e) => e.userId));
    const moving = await tx.select().from(teamMembers).where(eq(teamMembers.teamId, sourceId));
    const toAdd = moving.filter((m) => !have.has(m.userId));
    if (toAdd.length) await tx.insert(teamMembers).values(toAdd.map((m) => ({ teamId: targetId, userId: m.userId, role: m.role, joinedAt: m.joinedAt })));
    await tx.delete(teamMembers).where(eq(teamMembers.teamId, sourceId));

    await tx.update(invites).set({ teamId: targetId }).where(eq(invites.teamId, sourceId));
    await tx.update(matchRequests).set({ teamId: targetId }).where(eq(matchRequests.teamId, sourceId));
    await tx.update(matches).set({ homeTeamId: targetId }).where(eq(matches.homeTeamId, sourceId));
    await tx.update(matches).set({ awayTeamId: targetId }).where(eq(matches.awayTeamId, sourceId));
    await tx.update(matchEvents).set({ teamId: targetId }).where(eq(matchEvents.teamId, sourceId));

    // Teilnehmer: ein Spieler kann pro Spiel nur einmal vorkommen
    const clash = await tx.execute(sql`
      select a.match_id, a.user_id from match_participants a
      join match_participants b on b.match_id = a.match_id and b.user_id = a.user_id
      where a.team_id = ${sourceId} and b.team_id = ${targetId}`);
    for (const row of clash.rows as { match_id: string; user_id: string }[]) {
      await clearCoversInvolving(tx, row.match_id, row.user_id); // (Primaerschluessel match_id+user_id macht diesen Fall praktisch unerreichbar; die Regel gilt trotzdem an jeder Stelle, die Teilnahmen loescht)
      await tx.delete(matchParticipants).where(and(eq(matchParticipants.matchId, row.match_id), eq(matchParticipants.userId, row.user_id), eq(matchParticipants.teamId, sourceId)));
    }
    await tx.update(matchParticipants).set({ teamId: targetId }).where(eq(matchParticipants.teamId, sourceId));

    await tx.delete(teams).where(eq(teams.id, sourceId));
    await audit(actorId, "team.merge", "team", targetId, { before: { source }, after: { mergedInto: targetId, movedMembers: toAdd.length } }, tx);
  });
}

// ---------------------------------------------------------------------------------------------
// Protokoll
// ---------------------------------------------------------------------------------------------

export async function listAudit(filter: { q?: string; entity?: string; action?: string; page?: number }) {
  await connection();
  const page = Math.max(1, filter.page ?? 1);
  const rows = await db
    .select({
      id: auditLog.id,
      at: auditLog.at,
      action: auditLog.action,
      entity: auditLog.entity,
      entityId: auditLog.entityId,
      before: auditLog.before,
      after: auditLog.after,
      actorName: users.name,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .where(
      and(
        filter.entity ? eq(auditLog.entity, filter.entity) : undefined,
        filter.action ? ilike(auditLog.action, `${filter.action.replace(/[%_\\]/g, "")}%`) : undefined,
        filter.q ? or(ilike(auditLog.entityId, likeTerm(filter.q)), ilike(users.name, likeTerm(filter.q)), ilike(auditLog.action, likeTerm(filter.q))) : undefined,
      ),
    )
    .orderBy(desc(auditLog.at))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return { rows: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE, page };
}

