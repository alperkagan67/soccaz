import { assertMinLead } from "./min-lead";
import { and, asc, count, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { matches, teamMembers, teams } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { matchOptions, matchOptionVotes } from "@/db/schema-matchmaking";
import { agreedOption, MIN_LEAD_MS, optionStillValid, windowSlots } from "@/lib/matchmaking";
import { audit } from "./audit";
import { cancelMatchTx } from "./lobby";
import { teamName } from "./names";
import { matchParticipantIds, notifyUsers, teamAdminIds } from "./notifications";
import { toBerlinInputValue } from "@/lib/time";
import { DomainError } from "./teams";
import { keineHalleMeldung } from "@/lib/zeitwahl";
import { zeitInStadt } from "./venue-availability";
import { startHallCheck } from "./veto";
import type { Tx } from "./tx";

export const MAX_OPTIONS_PER_TEAM = 4;

/** Liegt das ganze Spiel (Anstoß bis Abpfiff) in einem der vereinbarten Zeitfenster? */
export function inWindows(startsAt: Date, durationMin: number, windows: { from: string; to: string }[]): boolean {
  const end = startsAt.getTime() + durationMin * 60_000;
  return windows.some((w) => startsAt.getTime() >= new Date(w.from).getTime() && end <= new Date(w.to).getTime());
}

type MatchRow = typeof matches.$inferSelect;

async function lockOpenMatch(tx: Tx, matchId: string): Promise<MatchRow> {
  const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).for("update");
  if (!match) throw new DomainError("Spiel nicht gefunden.");
  if (match.status !== "lobby" || !match.schedulingOpen) throw new DomainError("Termin und Ort stehen schon fest oder das Spiel läuft nicht mehr.");
  if (match.challengeStatus === "pending") throw new DomainError("Erst muss das herausgeforderte Team annehmen.");
  return match;
}

/** Auf welcher Seite steht die Person als Team-Admin? Plattform-Admins dürfen nicht für ein Team stimmen. */
async function adminTeam(tx: Pick<typeof db, "select">, userId: string, match: MatchRow): Promise<string> {
  const rows = await tx
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(and(eq(teamMembers.userId, userId), eq(teamMembers.role, "admin"), inArray(teamMembers.teamId, [match.homeTeamId, match.awayTeamId])));
  if (rows.length === 0) throw new DomainError("Nur Captains der beiden Teams können Termin und Ort wählen.");
  return rows[0].teamId;
}

/** Fügt Vorschläge hinzu (vom System oder von einem Team). */
export async function insertOptions(tx: Tx, matchId: string, items: { startsAt: Date; venueId?: string | null; venueText?: string | null; teamId?: string | null }[]) {
  if (items.length === 0) return [];
  return tx
    .insert(matchOptions)
    .values(items.map((i) => ({ matchId, startsAt: i.startsAt, venueId: i.venueId ?? null, venueText: i.venueText ?? null, proposedByTeam: i.teamId ?? null })))
    .returning();
}

export async function proposeOption(userId: string, matchId: string, input: { startsAt: Date }) {
  await db.transaction(async (tx) => {
    const match = await lockOpenMatch(tx, matchId);
    const teamId = await adminTeam(tx, userId, match);
    if (!optionStillValid(input.startsAt, new Date())) throw new DomainError(`Der Termin muss mindestens ${MIN_LEAD_MS / 3_600_000} Stunden in der Zukunft liegen.`);
    assertMinLead(input.startsAt); // zentraler Mindestvorlauf (1 Stunde) als Untergrenze, falls die 24-h-Regel der Terminwahl einmal gelockert wird
    if (match.timeWindows?.length && !inWindows(input.startsAt, match.durationMin, match.timeWindows)) throw new DomainError("Die Uhrzeit muss im vereinbarten Zeitfenster liegen.");
    // Hallen-Kalender (011 AC-12, Option A): Zeit, zu der in der Stadt des Heimteams keine Halle frei ist, ist nicht wählbar; die Meldung nennt die nächste freie Zeit
    const [heim] = await tx.select({ city: teams.city }).from(teams).where(eq(teams.id, match.homeTeamId));
    const stadt = heim?.city ?? "Andere (NRW)";
    const kandidaten = match.timeWindows?.length ? windowSlots(match.timeWindows, match.durationMin, new Date()) : undefined; // bei vereinbartem Zeitfenster nur Zeiten daraus vorschlagen
    const z = await zeitInStadt(stadt, input.startsAt, match.durationMin, { ab: new Date(Date.now() + MIN_LEAD_MS), exec: tx, ohne: { spielId: matchId }, kandidaten });
    if (z.art === "keine-halle-frei") throw new DomainError(keineHalleMeldung(stadt, z.naechste));
    const [{ n }] = await tx.select({ n: count() }).from(matchOptions).where(and(eq(matchOptions.matchId, matchId), eq(matchOptions.proposedByTeam, teamId)));
    if (n >= MAX_OPTIONS_PER_TEAM) throw new DomainError(`Ihr könnt höchstens ${MAX_OPTIONS_PER_TEAM} Vorschläge machen.`);
    const dup = await tx
      .select({ id: matchOptions.id })
      .from(matchOptions)
      .where(and(eq(matchOptions.matchId, matchId), eq(matchOptions.startsAt, input.startsAt)));
    if (dup.length > 0) throw new DomainError("Diesen Vorschlag gibt es schon.");

    const [option] = await insertOptions(tx, matchId, [{ startsAt: input.startsAt, teamId }]);
    // Wer noch nicht gewählt hat, stimmt mit dem eigenen Vorschlag
    await tx.insert(matchOptionVotes).values({ matchId, teamId, optionId: option.id, votedBy: userId }).onConflictDoNothing();
    await audit(userId, "scheduling.propose", "match", matchId, { after: { optionId: option.id, startsAt: input.startsAt } }, tx);
    await notifyUsers(
      await teamAdminIds(tx, teamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId),
      { type: "match.found", title: "Neuer Terminvorschlag", body: `${await teamName(tx, teamId)} schlägt einen Termin vor. Bitte wählt gemeinsam.`, url: `/lobby/${matchId}` },
      tx,
    );
    await lockIfAgreed(tx, match);
    await tx.execute(sql`select pg_notify('lobby', ${matchId})`);
  });
}

export async function withdrawOption(userId: string, matchId: string, optionId: string) {
  await db.transaction(async (tx) => {
    const match = await lockOpenMatch(tx, matchId);
    const teamId = await adminTeam(tx, userId, match);
    const [o] = await tx.select().from(matchOptions).where(and(eq(matchOptions.id, optionId), eq(matchOptions.matchId, matchId)));
    if (!o) throw new DomainError("Vorschlag nicht gefunden.");
    if (o.proposedByTeam !== teamId) throw new DomainError("Nur das vorschlagende Team kann den Vorschlag zurückziehen.");
    await tx.delete(matchOptions).where(eq(matchOptions.id, optionId)); // Stimmen darauf verfallen mit
    await audit(userId, "scheduling.withdraw", "match", matchId, { before: { optionId } }, tx);
    await tx.execute(sql`select pg_notify('lobby', ${matchId})`);
  });
}

/** Das eigene Team wählt eine Option (ersetzt die bisherige Stimme). Stimmen beide gleich, steht der Termin. */
export async function voteOption(userId: string, matchId: string, optionId: string) {
  await db.transaction(async (tx) => {
    const match = await lockOpenMatch(tx, matchId);
    const teamId = await adminTeam(tx, userId, match);
    const [o] = await tx.select().from(matchOptions).where(and(eq(matchOptions.id, optionId), eq(matchOptions.matchId, matchId)));
    if (!o) throw new DomainError("Vorschlag nicht gefunden.");
    if (!optionStillValid(o.startsAt, new Date())) throw new DomainError("Dieser Termin liegt zu nah. Bitte wähle einen anderen oder schlage einen neuen vor.");
    assertMinLead(o.startsAt);
    await tx
      .insert(matchOptionVotes)
      .values({ matchId, teamId, optionId, votedBy: userId })
      .onConflictDoUpdate({ target: [matchOptionVotes.matchId, matchOptionVotes.teamId], set: { optionId, votedBy: userId, votedAt: new Date() } });
    await audit(userId, "scheduling.vote", "match", matchId, { after: { teamId, optionId } }, tx);
    if (!(await lockIfAgreed(tx, match))) {
      await notifyUsers(
        await teamAdminIds(tx, teamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId),
        { type: "match.found", title: "Gegner hat gewählt", body: `${await teamName(tx, teamId)} hat einen Termin gewählt. Wählt ihr denselben, steht das Spiel.`, url: `/lobby/${matchId}` },
        tx,
      );
    }
    await tx.execute(sql`select pg_notify('lobby', ${matchId})`);
  });
}

/** Haben beide Teams dieselbe Option gewählt, wird sie zum Termin des Spiels. */
async function lockIfAgreed(tx: Tx, match: MatchRow): Promise<boolean> {
  const votes = await tx.select({ teamId: matchOptionVotes.teamId, optionId: matchOptionVotes.optionId }).from(matchOptionVotes).where(eq(matchOptionVotes.matchId, match.id));
  const id = agreedOption(votes, match.homeTeamId, match.awayTeamId);
  if (!id) return false;
  const [o] = await tx.select().from(matchOptions).where(eq(matchOptions.id, id));
  if (o) assertMinLead(o.startsAt); // Termin unter einer Stunde wird beim Setzen abgewiesen
  if (!o || !optionStillValid(o.startsAt, new Date())) return false;

  await tx.update(matches).set({ startsAt: o.startsAt, schedulingOpen: false, schedulingDeadline: null }).where(eq(matches.id, match.id));
  await audit(null, "scheduling.locked", "match", match.id, { after: { optionId: id, startsAt: o.startsAt } }, tx);
  const when = o.startsAt.toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  await notifyUsers(
    [...(await teamAdminIds(tx, match.homeTeamId)), ...(await teamAdminIds(tx, match.awayTeamId)), ...(await matchParticipantIds(tx, match.id))],
    { type: "match.scheduled", title: "Termin steht fest", body: `${when} Uhr. Als Nächstes fragen wir die Hallen an, danach folgt das Veto.`, url: `/lobby/${match.id}` },
    tx,
  );
  const [home] = await tx.select({ city: teams.city }).from(teams).where(eq(teams.id, match.homeTeamId));
  await startHallCheck(tx, { ...match, startsAt: o.startsAt, schedulingOpen: false }, home?.city ?? "Andere (NRW)");
  return true;
}

export type SchedulingView = {
  open: boolean;
  windows: { from: string; to: string }[];
  deadline: Date | null;
  minStart: string;
  /** Die Terminwahl ist offen, weil eine Hallenanfrage abgelehnt wurde oder ohne Antwort ablief (Beweisprotokoll): die Seite erklärt es und nennt den nächsten Schritt (Vertrag 011 AC-15). */
  nachHallenabsage: boolean;
  options: { id: string; startsAt: Date; venueId: string | null; venueText: string | null; proposedByTeam: string | null; votedTeamIds: string[] }[];
  venues: { id: string; name: string; city: string }[];
  /** Stadt des Heimteams (für den Hinweis "keine Halle frei" bei der Zeitwahl); null, wenn unbekannt. */
  stadt: string | null;
};

export async function getScheduling(match: { id: string; schedulingOpen: boolean; schedulingDeadline: Date | null; timeWindows: { from: string; to: string }[] | null }, city?: string): Promise<SchedulingView | null> {
  if (!match.schedulingOpen) return null;
  const options = await db.select().from(matchOptions).where(eq(matchOptions.matchId, match.id)).orderBy(asc(matchOptions.startsAt), asc(matchOptions.createdAt));
  const votes = await db.select({ teamId: matchOptionVotes.teamId, optionId: matchOptionVotes.optionId }).from(matchOptionVotes).where(eq(matchOptionVotes.matchId, match.id));
  const list = await db.select({ id: venues.id, name: venues.name, city: venues.city }).from(venues).where(and(eq(venues.active, true), eq(venues.approvalStatus, "approved"))).orderBy(asc(venues.city), asc(venues.name));
  const [heim] = await db.select({ city: teams.city }).from(matches).innerJoin(teams, eq(teams.id, matches.homeTeamId)).where(eq(matches.id, match.id));
  return {
    open: true,
    stadt: heim?.city ?? null,
    windows: match.timeWindows ?? [],
    deadline: match.schedulingDeadline,
    nachHallenabsage: Boolean(((await db.execute(sql`select 1 from booking_evidence e where e.subject = 'match' and e.match_id = ${match.id} and e.kind in ('declined', 'expired') and e.round = (select max(round) from booking_evidence where subject = 'match' and match_id = ${match.id}) and not exists (select 1 from booking_evidence a where a.subject = 'match' and a.match_id = ${match.id} and a.round = e.round and a.kind = 'accepted') limit 1`)) as unknown as { rows?: unknown[] }).rows?.length),
    minStart: toBerlinInputValue(new Date(Math.ceil((Date.now() + 25 * 3_600_000) / 900_000) * 900_000)), // auf die Viertelstunde, passend zum Raster des Feldes
    options: options.map((o) => ({ id: o.id, startsAt: o.startsAt, venueId: o.venueId, venueText: o.venueText, proposedByTeam: o.proposedByTeam, votedTeamIds: votes.filter((v) => v.optionId === o.id).map((v) => v.teamId) })),
    venues: city ? [...list.filter((v) => v.city === city), ...list.filter((v) => v.city !== city)] : list,
  };
}

/** Job: Wenn Termin und Ort nach der Frist nicht feststehen, wird das Spiel abgesagt. */
export async function expireScheduling(now: Date = new Date()): Promise<number> {
  const due = await db.select({ id: matches.id }).from(matches).where(and(eq(matches.schedulingOpen, true), eq(matches.status, "lobby"), lt(matches.schedulingDeadline, now)));
  let n = 0;
  for (const { id } of due) {
    try {
      await db.transaction(async (tx) => {
        const [m] = await tx.select().from(matches).where(eq(matches.id, id)).for("update");
        if (!m || !m.schedulingOpen || m.status !== "lobby") return;
        await tx.update(matches).set({ schedulingOpen: false }).where(eq(matches.id, id));
        await cancelMatchTx(tx, m, null, m.kind === "private" ? "Die Halle hat nicht zugesagt und es wurde keine neue Halle oder kein neuer Termin gewählt. Das Spiel fällt aus, es wurde nichts abgebucht." : m.challengeStatus === "pending" ? "Die Herausforderung wurde nicht rechtzeitig angenommen." : "Die Teams haben sich nicht rechtzeitig auf Termin und Ort geeinigt.");
        n += 1;
      });
    } catch (error) {
      // z. B. Absagesperre (Abbuchungszeilen): ein Spiel darf die anderen nicht stoppen; die Transaktion ist zurückgerollt
      console.error("expireScheduling: Fehler bei Spiel", id, error instanceof Error ? error.name : "Fehler");
    }
  }
  return n;
}

