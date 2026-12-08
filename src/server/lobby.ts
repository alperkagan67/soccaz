import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { gastSichtbarSpalte } from "@/server/profil-sicht";
import { spielLink } from "@/lib/benachrichtigungs-ziel";
import { clearCoversInvolving } from "./payments/cover-clear";
import { alias } from "drizzle-orm/pg-core";
import { connection } from "next/server";
import { db } from "@/db";
import { auditLog, matchParticipants, matches, notifications, paymentCharges, teamMembers, teams, users } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { EINSPRINGER_MIN_MITGLIEDER, MIN_READY_PER_TEAM, hasFreeSlot, mindestJeTeam, teamCapacity, isConfirmable, isSubstituteByRank, MAX_PENDING_STRANGERS } from "@/lib/lobby-rules";
import type { Role } from "@/lib/roles";
import { audit } from "./audit";
import { reverseCommission } from "./commission";
import { teamName, userName } from "./names";
import { einspringerGrenzenOk, meldeTeamVollstaendig, teamZeileSperrenOhneWarten } from "./team-pflicht";
import { absagegrundFuer } from "@/lib/absagegrund";
import { zahlungslagen } from "./payments/hat-gezahlt";
import { matchParticipantIds, notifyUsers, teamAdminIds } from "./notifications";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { istAltPrivatspiel } from "./privategame";
import { DomainError, MAX_TEAM_MEMBERS } from "./teams";
import type { Tx } from "./tx";
import { createBookingJob, withdrawBookingJob } from "./booking";
import { validCovers } from "./payments/cover";
import { recordLateCancel } from "./stats";
import { cardPaymentsEnabled, paymentsEnabled } from "./settings";
import { startChargesInBackground } from "./payments/charge-trigger";
import { chargeAmount } from "./payments/charge-run";
import { ALTGELD_ABSAGE_HINWEIS, legacyMoney, BEZAHLUNG_NICHT_MOEGLICH, CHARGES_LOCKED, displayPriceCents, legacyMoneyBlocked, LEGACY_STILLGELEGT, cardModeActive, fixShare, hasChargeRows, isDeadlineModel, joinClosed, leaveClosed, onParticipantLeaves, privateShareNow, recalcShares, seatedCount, shareToCharge, usesFixedShareModel } from "./wallet";
import { preisZustand } from "@/lib/zahlungspflicht";
import { pauseOderNeutral } from "@/lib/lobby-pause";
import { bereinigeOrt, hatSpielort, SPIELORT_FEHLT, SPIELORT_NICHT_LEER, SPIELORT_UNSICHTBAR } from "@/lib/spielort";
import { ZP } from "@/lib/zahlungspflicht-texte";
import { minPaidPlayers } from "./settings";
import { shareCents, shareFor } from "@/lib/money";
import { lobbyPhase, phaseAktiv } from "@/lib/lobby-phase";
import { secureRandom, shuffle } from "@/lib/tournament";
import { maskiereGruppe, maskiereJeSeite } from "@/lib/profil-felder";
import { isPlatformAdmin as istPlattformAdmin } from "@/lib/roles";
import { teamRoster, teamStrength, type RosterMember } from "./roster";
import { walletBalance } from "./ledger";
import { kennung } from "@/lib/kennung";

type MatchRow = typeof matches.$inferSelect;

export type Viewer = { id: string; role: Role };

export async function getLobby(matchId: string, viewer?: Viewer | null) {
  await connection();
  if (!/^[0-9a-f-]{36}$/i.test(matchId)) return null;
  const home = alias(teams, "home");
  const away = alias(teams, "away");

  const [match] = await db
    .select({
      id: matches.id,
      number: matches.number,
      startsAt: matches.startsAt,
      durationMin: matches.durationMin,
      venueText: matches.venueText,
      venueId: matches.venueId, // nur für den Preis (Regel der Halle), wird vor der Rückgabe entfernt
      venueName: venues.name,
      venueAddress: venues.address,
      venueContact: venues.contact,
      venueCity: venues.city,
      venueLat: venues.lat,
      venueLng: venues.lng,
      schedulingOpen: matches.schedulingOpen,
      challengeStatus: matches.challengeStatus,
      vetoStatus: matches.vetoStatus,
      vetoTurnTeamId: matches.vetoTurnTeamId,
      vetoTurnDeadline: matches.vetoTurnDeadline,
      schedulingDeadline: matches.schedulingDeadline,
      timeWindows: matches.timeWindows,
      homeFinalAt: matches.homeFinalAt,
      awayFinalAt: matches.awayFinalAt,
      visibility: matches.visibility,
      kind: matches.kind,
      maxPlayers: matches.maxPlayers,
      status: matches.status,
      dbJetzt: sql<string>`now()`, // Datenbankuhr (Backlog 430): dieselbe Uhr für Phase, Kopf und Dein Stand
      priceCents: matches.priceCents,
      finalShareCents: matches.finalShareCents,
      legacyShareModel: matches.legacyShareModel,
      settledAt: matches.settledAt,
      homeId: home.id,
      homeName: home.name,
      homeSlug: home.slug,
      homeKind: home.kind, // Privatspiel: "private" = Altspiel (Wegwerf-Team), "team" = Spiel zwischen echten Teams
      awayKind: away.kind, // "private" bei einem neuen Spiel = Gegner noch offen (Platzhalter)
      awayId: away.id,
      awayName: away.name,
      awaySlug: away.slug,
    })
    .from(matches)
    .innerJoin(home, eq(home.id, matches.homeTeamId))
    .innerJoin(away, eq(away.id, matches.awayTeamId))
    .leftJoin(venues, eq(venues.id, matches.venueId))
    .where(eq(matches.id, matchId));
  if (!match) return null;

  const rows = await db
    .select({
      userId: users.id,
      name: sql<string>`coalesce(${users.nickname}, ${users.name})`, // Spitzname, sonst Name
      isVerifiedPro: users.isVerifiedPro,
      profilOffen: users.profilePublic,
      gastSichtbar: gastSichtbarSpalte(), // Gäste-Freigabe nur für offene, eingerichtete, nicht gesperrte Profile (istGastSichtbar)
      teamId: matchParticipants.teamId,
      fromOutside: matchParticipants.isSubstitute,
      readyAt: matchParticipants.readyAt,
      paidCents: matchParticipants.paidCents,
    })
    .from(matchParticipants)
    .innerJoin(users, eq(users.id, matchParticipants.userId))
    .where(eq(matchParticipants.matchId, matchId))
    .orderBy(asc(matchParticipants.joinedAt), asc(users.name));

  const rankInTeam = new Map<string, number>();
  const feldBetrachter = { id: viewer?.id ?? null, plattformAdmin: istPlattformAdmin(viewer) }; // Profilsicht: Position/Wertung/Profi/Link privater Profile nur für die Gruppe
  const kaderRoh = { [match.homeId]: await teamRoster(match.homeId), [match.awayId]: await teamRoster(match.awayId) };
  const kaderIds = { [match.homeId]: kaderRoh[match.homeId].map((m) => m.userId), [match.awayId]: kaderRoh[match.awayId].map((m) => m.userId) };
  const participants = maskiereJeSeite(rows, feldBetrachter, kaderIds).map((p) => {
    const rank = p.teamId ? (rankInTeam.get(p.teamId) ?? 0) : 0;
    if (p.teamId) rankInTeam.set(p.teamId, rank + 1);
    return { ...p, isSubstitute: isSubstituteByRank(rank, p.fromOutside), ready: p.readyAt !== null, paid: p.paidCents > 0 };
  });

  const countFor = (teamId: string) => participants.filter((p) => p.teamId === teamId).length;
  const readyFor = (teamId: string) => participants.filter((p) => p.teamId === teamId && p.ready).length;

  let membership: string | null = null;
  let adminOf: string[] = [];
  if (viewer) {
    const mine = await db
      .select({ teamId: teamMembers.teamId, role: teamMembers.role })
      .from(teamMembers)
      .where(and(eq(teamMembers.userId, viewer.id), inArray(teamMembers.teamId, [match.homeId, match.awayId])));
    membership = mine[0]?.teamId ?? null;
    adminOf = mine.filter((m) => m.role === "admin").map((m) => m.teamId);
  }
  const me = viewer ? (participants.find((p) => p.userId === viewer.id) ?? null) : null;
  const platformAdmin = viewer?.role === "admin";
  const { dbJetzt, ...matchOhneUhr } = match; // die Datenbankuhr ist nur Rechengröße: nicht im zurückgegebenen match (geht sonst an Client-Komponenten)
  delete (matchOhneUhr as { venueId?: string | null }).venueId; // die Halle-Kennung bleibt serverseitig
  const phase = lobbyPhase(match.status, match.startsAt, new Date(dbJetzt));
  const active = phaseAktiv(phase);
  const pendingStrangers = participants.filter((p) => p.teamId === null);

  const roster: Record<string, (RosterMember & { felderSichtbar: boolean })[]> = {
    [match.homeId]: maskiereGruppe(kaderRoh[match.homeId], feldBetrachter),
    [match.awayId]: maskiereGruppe(kaderRoh[match.awayId], feldBetrachter),
  };
  const strength = { [match.homeId]: await teamStrength(match.homeId), [match.awayId]: await teamStrength(match.awayId) };

  const payEnabled = await paymentsEnabled();
  const minPaid = await minPaidPlayers();
  const priceCents = await displayPriceCents(db, match);
  // Backlog 635: Solange die Teams die Halle wählen, ist eine 0 aus der Standardregel nicht „kostenlos“, sondern noch offen
  const anzeigePreis = priceCents === 0 && match.priceCents === null && hallenwahlOffen(match) ? null : priceCents;
  // Privatspiel und neues Teamspiel: Anteil = Preis ÷ eingeteilte Spieler (bzw. der feste Anteil); Altspiel: Reservierung mit Mindestzahl
  const newModel = usesFixedShareModel(match);
  const privateShare = match.kind === "private" && anzeigePreis ? await privateShareNow(db, match, anzeigePreis) : null;
  const currentShare = anzeigePreis ? await shareToCharge(db, match, anzeigePreis) : null;
  const payments = {
    enabled: payEnabled,
    priceCents: anzeigePreis,
    minPaid,
    reservationCents: currentShare,
    lowestShareCents: anzeigePreis ? (privateShare ?? (newModel ? shareCents(anzeigePreis, teamCapacity(match) * 2) : shareFor(anzeigePreis, 12))) : null,
    finalShareCents: match.finalShareCents,
    // Kartenmodell: Betrag, der tatsächlich abgebucht wird (Anteil, mindestens 0,50 EUR; kostenlos: null) und ob er wegen des Mindestbetrags angehoben wurde. Nur Zahlen, keine Personendaten.
    chargeCents: chargeAmount(anzeigePreis, match.finalShareCents ?? currentShare),
    minChargeApplied: (() => {
      const base = match.finalShareCents ?? currentShare;
      const c = chargeAmount(anzeigePreis, base);
      return c !== null && base !== null && c > base;
    })(),
    // Privatspiel und neues Teamspiel: so viel muss die angemeldete Person noch zahlen (Anteil gestiegen oder noch nichts gezahlt)
    myDueCents: newModel && currentShare !== null && viewer ? Math.max(currentShare - (participants.find((p) => p.userId === viewer.id)?.paidCents ?? currentShare), 0) : null,
    settled: Boolean(match.settledAt),
    balanceCents: viewer && payEnabled ? await walletBalance(db, viewer.id) : null,
  };

  return {
    match: matchOhneUhr,
    payments,
    roster,
    strength,
    participants,
    counts: { home: countFor(match.homeId), away: countFor(match.awayId), readyHome: readyFor(match.homeId), readyAway: readyFor(match.awayId) },
    pendingStrangers,
    capacity: teamCapacity(match),
    viewer: viewer
      ? {
          id: viewer.id,
          platformAdmin,
          membershipTeamId: membership,
          adminOf,
          participant: me,
          canManage: platformAdmin || adminOf.length > 0,
          canJoin: active && !me && membership !== null && hasFreeSlot(countFor(membership), teamCapacity(match)),
          teamFull: active && !me && membership !== null && !hasFreeSlot(countFor(membership), teamCapacity(match)),
          canJoinAsSubstitute:
            active &&
            !me &&
            membership === null &&
            match.visibility === "public" &&
            pendingStrangers.length < MAX_PENDING_STRANGERS &&
            (hasFreeSlot(countFor(match.homeId)) || hasFreeSlot(countFor(match.awayId))),
        }
      : null,
    active,
    phase,
  };
}

export type LobbyView = NonNullable<Awaited<ReturnType<typeof getLobby>>>;

/** Darf diese Person die Lobby sehen? Private Spiele nur Teilnehmer, Teammitglieder und Plattform-Admins. */
export function canViewLobby(view: LobbyView): boolean {
  if (view.match.visibility === "public") return true;
  const v = view.viewer;
  return Boolean(v && (v.platformAdmin || v.participant || v.membershipTeamId));
}

// ---------------------------------------------------------------------------------------------
// Aktionen. Jede läuft in einer Transaktion, sperrt das Spiel und meldet die Änderung per NOTIFY.
// ---------------------------------------------------------------------------------------------

async function isPlatformAdmin(tx: Tx, userId: string) {
  const [row] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId));
  return row?.role === "admin";
}

async function isAdminOf(tx: Tx, userId: string, teamId: string) {
  const [row] = await tx
    .select({ role: teamMembers.role })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
  return row?.role === "admin";
}

async function canManageMatch(tx: Tx, userId: string, match: MatchRow) {
  return (
    (await isPlatformAdmin(tx, userId)) ||
    (await isAdminOf(tx, userId, match.homeTeamId)) ||
    (await isAdminOf(tx, userId, match.awayTeamId))
  );
}

async function teamCount(tx: Tx, matchId: string, teamId: string) {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(matchParticipants)
    .where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.teamId, teamId)));
  return n;
}

/** Bestätigt das Spiel, sobald beide Teams genug bereite Spieler haben, und nimmt es zurück, wenn sie wieder fehlen. */
async function evaluateConfirmation(tx: Tx, match: MatchRow, actorId: string) {
  const [current] = await tx.select({ status: matches.status }).from(matches).where(eq(matches.id, match.id));
  if (!current || (current.status !== "lobby" && current.status !== "confirmed")) return;

  const ready = async (teamId: string) => {
    const [{ n }] = await tx
      .select({ n: count() })
      .from(matchParticipants)
      .where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.teamId, teamId), isNotNull(matchParticipants.readyAt)));
    return n;
  };
  const next = isConfirmable(await ready(match.homeTeamId), await ready(match.awayTeamId), mindestJeTeam(match)) ? "confirmed" : "lobby";
  if (next !== current.status) {
    await tx.update(matches).set({ status: next }).where(eq(matches.id, match.id));
    await audit(actorId, "match.status", "match", match.id, { before: { status: current.status }, after: { status: next } }, tx);
    if (next === "confirmed") {
      await createBookingJob(tx, match); // Reservierung der Halle: unabhaengig von Guthaben und von "Zahlungen aus" (Entscheid t2q, 1c-ii)
      // ENTWURF, Rechtsprüfung (Rechtsliste, Button-Lösung § 312j BGB): Wortlaut der Mitteilung
      await notifyUsers(
        await matchParticipantIds(tx, match.id),
        {
          type: "match.confirmed",
          // 569: Nur bei einer Plattform-Halle bucht Socaz; bei einem frei eingetragenen Ort (venueText) gibt es keine Buchung und der Text sagt das nicht
          ...(match.venueId
            ? { title: "Spiel ist angesetzt, Halle wird gebucht", body: `Das Spiel ${await teamName(tx, match.homeTeamId)} gegen ${await teamName(tx, match.awayTeamId)} ist angesetzt, die Halle wird gebucht. Klappt das nicht, sagen wir es rechtzeitig vor dem Anstoß automatisch ab und es wird nichts berechnet.` }
            : { title: "Spiel ist angesetzt", body: `Das Spiel ${await teamName(tx, match.homeTeamId)} gegen ${await teamName(tx, match.awayTeamId)} ist angesetzt. Die Captains bestätigen noch.` }),
          url: `/lobby/${match.id}`,
        },
        tx,
      );
    }
  }
}

async function mutateLobby(userId: string, matchId: string, fn: (tx: Tx, match: MatchRow, now: Date) => Promise<void>) {
  await db.transaction(async (tx) => {
    const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).for("update");
    if (!match) throw new DomainError("Spiel nicht gefunden.");
    if (match.status !== "lobby" && match.status !== "confirmed") throw new DomainError("Dieses Spiel kann nicht mehr geändert werden.");
    const now = new Date(); // eine Uhr für die ganze Aktion (Fristen und Anstoß)
    if (match.startsAt.getTime() <= now.getTime()) throw new DomainError("Der Anstoß ist schon erreicht.");
    // Privatspiel vor dem Fixieren: Ändert die Aktion die Zahl der eingeteilten Spieler, wird der Anteil neu gerechnet
    // Teamspiel (neues Modell): auch nach dem Fixieren, die Zahlenänderung hebt die Festschreibung auf ("Bereit" zurückgesetzt)
    const unfixOnChange = isDeadlineModel(match);
    const seatedBefore = usesFixedShareModel(match) && (match.finalShareCents === null || unfixOnChange) ? await seatedCount(tx, matchId) : null;
    await fn(tx, match, now);
    if (seatedBefore !== null && (await seatedCount(tx, matchId)) !== seatedBefore) {
      // Nach der Abrechnung (settledAt) ist die Liste im neuen Teamspiel zu: sonst würde erstattet, aber nie neu abgerechnet (Fristregeln folgen in M3).
      // Der Fehler rollt die ganze Aktion zurück: keine Entfestschreibung.
      if (unfixOnChange && match.settledAt !== null) throw new DomainError("Das Spiel ist schon abgerechnet: Die Teilnehmerliste kann nicht mehr geändert werden.");
      if (unfixOnChange && match.finalShareCents !== null) await tx.update(matches).set({ finalShareCents: null }).where(eq(matches.id, matchId));
      await recalcShares(tx, match, userId);
    }
    await evaluateConfirmation(tx, match, userId);
    await revalidateFinal(tx, match.id);
    await tx.execute(sql`select pg_notify('lobby', ${matchId})`);
  });
}

/** Die Teams wählen noch die Halle: der spätere Preis ist offen. */
const hallenwahlOffen = (m: Pick<MatchRow, "venueId" | "vetoStatus">) => !m.venueId && (m.vetoStatus === "halls" || m.vetoStatus === "running");
const HALLE_OFFEN_TEXT = "Erst müssen Uhrzeit und Halle feststehen.";

/** Kostenlos? Nach demselben Preis, den die Seite zeigt und die Fixierung nimmt (`displayPriceCents`, Backlog 541/559/586). Unbekannter Preis ist nicht kostenlos, offene Hallenwahl auch nicht. */
const spielKostenlos = async (tx: Tx, match: Pick<MatchRow, "priceCents" | "durationMin" | "venueId" | "vetoStatus">): Promise<boolean> =>
  (match.priceCents !== null || !hallenwahlOffen(match)) && (await displayPriceCents(tx, match)) === 0;

/**
 * Ist das Team komplett? Mindestens so viele Spieler wie nötig, alle bereit und (bei eingeschalteten Zahlungen) alle bezahlt.
 * Kartenmodell (Vertrag 012): statt "bezahlt" muss jeder eingeteilte Spieler eine Karte hinterlegt haben (card_status card_ready).
 */
export async function teamComplete(tx: Tx, matchId: string, teamId: string): Promise<boolean> {
  const rows = await tx
    .select({ userId: matchParticipants.userId, ready: matchParticipants.readyAt, paid: matchParticipants.paidCents, card: matchParticipants.cardStatus })
    .from(matchParticipants)
    .where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.teamId, teamId)));
  const [m] = await tx.select({ id: matches.id, priceCents: matches.priceCents, durationMin: matches.durationMin, venueId: matches.venueId, vetoStatus: matches.vetoStatus, kind: matches.kind, maxPlayers: matches.maxPlayers, legacyShareModel: matches.legacyShareModel }).from(matches).where(eq(matches.id, matchId));
  const mindest = m ? mindestJeTeam(m) : MIN_READY_PER_TEAM; // nur die Mindestzahl hängt vom Spielformat ab, die Zahlungs- und Bereitprüfung bleibt
  const free = m ? await spielKostenlos(tx, m) : false; // kostenlos (0 €): keine Zahlungspflicht
  if (m && (await cardModeActive(tx, m))) {
    const covered = await validCovers(tx, matchId); // gültig übernommene Plätze zählen als gedeckt (Backlog 103)
    return rows.length >= mindest && rows.every((r) => r.ready !== null && (free || CARD_PRESENT.includes(r.card) || covered.has(r.userId)));
  }
  const pay = (await paymentsEnabled(tx)) && !free;
  return rows.length >= mindest && rows.every((r) => r.ready !== null && (!pay || r.paid > 0));
}

/** Karte ist da: hinterlegt oder schon in der Abbuchung (charge_pending) bzw. abgebucht (charged). Nach dem Anlegen der Abbuchungszeilen steht kein Platz mehr auf card_ready. */
const CARD_PRESENT: (string | null)[] = ["card_ready", "charge_pending", "charged"];

/** Wird jemand wieder unbereit oder verlässt die Lobby, gilt die Bestätigung seines Captains nicht mehr. */
export async function revalidateFinal(tx: Tx, matchId: string) {
  // Abbuchungszeilen vorhanden: die Bestätigungen bleiben (sie sind die Grundlage der laufenden Abbuchung; der Job holt offene Zeilen nach)
  if (await hasChargeRows(tx, matchId)) return;
  const [m] = await tx.select().from(matches).where(eq(matches.id, matchId));
  if (!m) return;
  // Privatspiel nach dem Fixieren: Preis, Spielerzahl und "Bereit" der Captains bleiben, auch wenn ein Aussteiger geht oder ein Ersatz noch nicht bereit ist
  if (m.kind === "private" && m.finalShareCents !== null) return;
  if (m.homeFinalAt && !(await teamComplete(tx, matchId, m.homeTeamId))) await tx.update(matches).set({ homeFinalAt: null }).where(eq(matches.id, matchId));
  if (m.awayFinalAt && !(await teamComplete(tx, matchId, m.awayTeamId))) await tx.update(matches).set({ awayFinalAt: null }).where(eq(matches.id, matchId));
}

/** Warum die letzte Bestätigung gerade nicht geht; `text` ist die Meldung der Aktion. Eine Quelle für Aktion UND Seite (Backlog 357/364). */
export type BestaetigungsSperre = { code: "planung" | "altgeld" | "ort" | "preis" | "bezahlung" | "zuwenig" | "team"; text: string };

/** Sperren, die am Spiel hängen (unabhängig davon, wer bestätigt): Uhrzeit/Halle offen, Altspiel, kein Spielort (569). */
export async function spielSperre(tx: Tx, match: MatchRow): Promise<BestaetigungsSperre | null> {
  if (match.schedulingOpen || match.vetoStatus === "halls" || match.vetoStatus === "running") return { code: "planung", text: HALLE_OFFEN_TEXT };
  if (await legacyMoneyBlocked(tx, match)) return { code: "altgeld", text: LEGACY_STILLGELEGT }; // Altspiel: kann nicht bestaetigen/fixieren (stillgelegt)
  if (!hatSpielort(match)) return { code: "ort", text: SPIELORT_FEHLT };
  return null;
}

/** Meldung, wenn bei Zahlungen AN nicht bezahlt werden kann (nur dort aufrufen: Zahlungen AN, kein Kartenfluss, Preis nicht 0). Dieselbe Bedingung wie der Hinweis in der Lobby. */
async function bezahlSperrText(tx: Tx, match: MatchRow): Promise<string> {
  const lage = { paymentsOn: true, cardSwitchOn: await cardPaymentsEnabled(tx), deadlineModel: isDeadlineModel(match), hasLegacyMoney: (await legacyMoney(tx, match.id)).rows > 0, priceCents: await displayPriceCents(tx, match), active: true };
  return pauseOderNeutral(lage, BEZAHLUNG_NICHT_MOEGLICH);
}

/** Sperren für das Team des Captains: Preis offen (Kartenmodell), Bezahlung nicht möglich, Team nicht komplett. */
export async function teamSperre(tx: Tx, match: MatchRow, teamId: string): Promise<BestaetigungsSperre | null> {
  const card = await cardModeActive(tx, match);
  // Backlog 233 (R-T365d): im Kartenmodell nie bestaetigen (= zahlungspflichtig zusagen), solange der Preis unbekannt ist; der Preis, den die Seite zeigt, ist derselbe (displayPriceCents)
  if (preisZustand(card, await displayPriceCents(tx, match)) === "offen") return { code: "preis", text: ZP.finalPriceOpen };
  // Zahlungen AN ohne Kartenfluss (Notschalter, Altgeld) und ein Preis: Bezahlen ist gerade nicht möglich, also auch keine Zusage (Backlog 209)
  if (!card && (await paymentsEnabled(tx)) && (await displayPriceCents(tx, match)) !== 0) return { code: "bezahlung", text: await bezahlSperrText(tx, match) };
  if (!(await teamComplete(tx, match.id, teamId))) {
    const mindest = mindestJeTeam(match);
    const inLobby = (await tx.select({ userId: matchParticipants.userId }).from(matchParticipants).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.teamId, teamId)))).length;
    // Zu wenige Spieler ist ein eigener Grund: „nicht alle bereit“ stimmt dann nicht
    if (inLobby < mindest) return { code: "zuwenig", text: `Erst ${inLobby} von ${mindest} Spielern in der Lobby: Es müssen mindestens ${mindest} Spieler deines Teams da sein.` };
    return { code: "team", text: card ? `Es müssen mindestens ${mindest} Spieler da sein und alle in deinem Team bereit sein und eine Karte hinterlegt haben.` : `Es müssen mindestens ${mindest} Spieler da sein und alle in deinem Team bereit und bezahlt.` };
  }
  return null;
}

/** Für die Anzeige: dieselben Prüfungen wie `finalConfirm`, auf der vollständigen Spielzeile (nur lesend). */
export async function bestaetigungsStand(matchId: string, teamId: string): Promise<{ komplett: boolean; sperre: BestaetigungsSperre | null }> {
  const lesend = db as unknown as Tx;
  const [match] = await lesend.select().from(matches).where(eq(matches.id, matchId));
  if (!match) return { komplett: false, sperre: null };
  return { komplett: await teamComplete(lesend, matchId, teamId), sperre: (await spielSperre(lesend, match)) ?? (await teamSperre(lesend, match, teamId)) };
}

/** Der Captain bestätigt zum Schluss: Alle in meinem Team sind bereit und haben bezahlt. Bestätigen beide Captains, steht das Spiel endgültig. */
export async function finalConfirm(userId: string, matchId: string) {
  let bothConfirmed = false;
  await mutateLobby(userId, matchId, async (tx, match) => {
    const mindest = mindestJeTeam(match);
    const amSpiel = await spielSperre(tx, match);
    if (amSpiel) throw new DomainError(amSpiel.text);
    const [admin] = await tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.userId, userId), eq(teamMembers.role, "admin"), inArray(teamMembers.teamId, [match.homeTeamId, match.awayTeamId])));
    if (!admin) throw new DomainError("Nur der Captain kann die Lobby zum Schluss bestätigen.");
    const amTeam = await teamSperre(tx, match, admin.teamId);
    if (amTeam) throw new DomainError(amTeam.text);
    const both = (await istAltPrivatspiel(tx, match)) && (await isAdminOf(tx, userId, match.homeTeamId)) && (await isAdminOf(tx, userId, match.awayTeamId)); // nur Altspiele: neue Spiele bestätigt jeder Captain für sein Team
    if (both) {
      if (!(await teamComplete(tx, matchId, match.homeTeamId)) || !(await teamComplete(tx, matchId, match.awayTeamId))) throw new DomainError(`Es müssen in beiden Teams mindestens ${mindest} Spieler da sein und alle bereit und bezahlt.`);
      await tx.update(matches).set({ homeFinalAt: new Date(), awayFinalAt: new Date() }).where(eq(matches.id, matchId));
    } else {
      const home = admin.teamId === match.homeTeamId;
      await tx.update(matches).set(home ? { homeFinalAt: new Date() } : { awayFinalAt: new Date() }).where(eq(matches.id, matchId));
    }
    await audit(userId, "lobby.final", "match", matchId, { after: { teamId: admin.teamId } }, tx);
    const [fresh] = await tx.select().from(matches).where(eq(matches.id, matchId));
    // Härtung Backlog 587: Mit der zweiten Bestätigung müssen JETZT beide Teams komplett sein. Sonst wird nichts fixiert, und revalidateFinal (danach in mutateLobby) hebt die
    // überholte Bestätigung auf. Dieselben Ausnahmen wie dort: mit Abbuchungszeilen und im fixierten Privatspiel bleiben die Bestätigungen.
    const beide = Boolean(fresh.homeFinalAt && fresh.awayFinalAt);
    const bleibt = (await hasChargeRows(tx, matchId)) || (fresh.kind === "private" && fresh.finalShareCents !== null);
    const ueberholt = beide && !bleibt && !((await teamComplete(tx, matchId, fresh.homeTeamId)) && (await teamComplete(tx, matchId, fresh.awayTeamId)));
    const bothDone = beide && !ueberholt;
    bothConfirmed = bothDone;
    // Privatspiel und neues Teamspiel: mit dem zweiten Bereit steht die Spielerzahl fest, der Anteil wird fixiert (genau einmal; zu wenig bezahlt -> Fehler, nichts wird bestätigt)
    if (bothDone) {
      await fixShare(tx, fresh);
    }
    if (ueberholt) {
      await notifyUsers(
        await teamAdminIds(tx, admin.teamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId),
        { type: "match.found", title: "Bitte bestätigt noch einmal", body: `${await teamName(tx, admin.teamId)} hat bestätigt, aber euer Team ist nicht mehr komplett. Prüft die Lobby und bestätigt dann erneut.`, url: `/lobby/${matchId}` },
        tx,
        userId,
      );
      return;
    }
    await notifyUsers(
      [...(await teamAdminIds(tx, match.homeTeamId)), ...(await teamAdminIds(tx, match.awayTeamId))],
      bothDone
        ? { type: "match.confirmed", title: "Spiel steht endgültig", body: "Beide Captains haben bestätigt. Alle Infos findet ihr in der Spielübersicht.", url: `/lobby/${matchId}/uebersicht` }
        : { type: "match.found", title: "Captain hat bestätigt", body: `${await teamName(tx, admin.teamId)} ist komplett. Bestätigt jetzt auch für euer Team.`, url: `/lobby/${matchId}` },
      tx,
      userId,
    );
  });
  // Nach dem Commit, ohne zu warten: Kartenspiel mit kurzem Vorlauf wird sofort abgebucht (der Auslöser prüft Modus, Frist und Voraussetzungen selbst).
  // Fehler oder Hänger dort berühren die Bestätigung nie; der 5-Minuten-Job (card-charges) holt nach.
  if (bothConfirmed) void startChargesInBackground(matchId); // Testhaken (nur Testmodus): charge-trigger.ts, Backlog 190
}

async function assertNoCharges(tx: Tx, matchId: string) {
  if (await hasChargeRows(tx, matchId)) throw new DomainError(CHARGES_LOCKED);
}

async function findParticipant(tx: Tx, matchId: string, userId: string) {
  const [row] = await tx
    .select()
    .from(matchParticipants)
    .where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId)));
  return row ?? null;
}

const LIST_LOCKED = "Ab 48 Stunden vor Anstoß ist die Teilnehmerliste gesperrt: Niemand kann mehr austreten oder entfernt werden. Ersatz regelt ihr selbst.";

export function joinLobby(userId: string, matchId: string) {
  return mutateLobby(userId, matchId, async (tx, match, now) => {
    // Wurde der Platz wegen einer nicht zustande gekommenen Zahlung vergeben (M3c-2), gibt es keinen Wiederbeitritt: neutrale Meldung, kein Grund
    const [replaced] = await tx.select({ id: paymentCharges.id }).from(paymentCharges).where(and(eq(paymentCharges.matchId, matchId), eq(paymentCharges.userId, userId), eq(paymentCharges.resolution, "replaced")));
    if (replaced) throw new DomainError("Dein Platz wurde vergeben.");
    await assertNoCharges(tx, matchId); // Abbuchungszeilen vorhanden: Liste gesperrt (012 M2b-2)
    if (await joinClosed(tx, match, now)) throw new DomainError("Die Teilnehmerliste ist gesperrt (ab 48 Stunden vor Anstoß oder nach der Buchung): Niemand kann mehr beitreten. Ersatz regelt ihr selbst.");
    const mine = await tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, [match.homeTeamId, match.awayTeamId])));
    if (mine.length === 0) throw new DomainError("Nur Spieler der beiden Teams können beitreten.");
    if (await findParticipant(tx, matchId, userId)) throw new DomainError("Du bist schon in der Lobby.");
    const teamId = mine.find((m) => m.teamId === match.homeTeamId)?.teamId ?? mine[0].teamId;
    // Mitgliedschaft unter der Teamsperre NEU lesen (Backlog 413): ohne Sperre konnte leaveTeam/removeMember gleichzeitig durchlaufen, und die Person stand ohne Mitgliedschaft in der Lobby.
    // FOR SHARE ohne Warten (Spiel ist schon gesperrt, mergeTeams sperrt Team -> Spiele); ein aufgelöstes Team liefert null und zählt wie keine Mitgliedschaft.
    const gesperrt = await teamZeileSperrenOhneWarten(tx, teamId, "werfen", "share");
    const [nochMitglied] = await tx.select({ teamId: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.userId, userId), eq(teamMembers.teamId, teamId)));
    if (!gesperrt || !nochMitglied) throw new DomainError("Nur Spieler der beiden Teams können beitreten.");
    if (!hasFreeSlot(await teamCount(tx, matchId, teamId), teamCapacity(match))) throw new DomainError("Dein Team ist voll.");
    await tx.insert(matchParticipants).values({ matchId, userId, teamId });
    await audit(userId, "lobby.join", "match", matchId, { after: { teamId } }, tx);
    await notifyUsers(
      await teamAdminIds(tx, teamId),
      { type: "lobby.joined", title: "Neuer Spieler in der Lobby", body: `${await userName(tx, userId)} ist dem Spiel beigetreten.`, url: `/lobby/${matchId}` },
      tx,
      userId,
    );
  });
}

export function leaveLobby(userId: string, matchId: string) {
  return mutateLobby(userId, matchId, async (tx, match, now) => {
    await assertNoCharges(tx, matchId); // Abbuchungszeilen vorhanden: Liste gesperrt (012 M2b-2)
    if (!(await findParticipant(tx, matchId, userId))) throw new DomainError("Du bist nicht in dieser Lobby.");
    if (await leaveClosed(tx, match, now)) throw new DomainError(LIST_LOCKED);
    await onParticipantLeaves(tx, match, userId);
    const me = await findParticipant(tx, matchId, userId);
    // Wertung bei kurzfristigem Austritt: nur Altspiele und Lobbys ohne Zahlungen; mit der neuen Frist-Regel sind Austritte unter 48 Stunden gesperrt (Backlog 10)
    if (match.kind === "team" && (match.legacyShareModel || !(await paymentsEnabled(tx))) && me?.readyAt && match.startsAt.getTime() - Date.now() < 24 * 3_600_000) await recordLateCancel(tx, userId, matchId);
    const removed = await tx
      .delete(matchParticipants)
      .where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId)))
      .returning({ userId: matchParticipants.userId });
    if (removed.length === 0) throw new DomainError("Du bist nicht in dieser Lobby.");
    await audit(userId, "lobby.leave", "match", matchId, {}, tx);
  });
}

/** Warum jemand gerade nicht „bereit“ werden kann; `text` ist die Meldung der Aktion. Eine Quelle für Aktion UND Seite (Backlog 363, Muster wie spielSperre). */
export async function bereitSperre(tx: Tx, match: MatchRow, me: { paidCents: number; cardStatus: string | null }, userId: string): Promise<{ code: "planung" | "karte" | "bezahlung"; text: string } | null> {
  if (match.schedulingOpen) return { code: "planung", text: "Erst müssen die Teams Termin und Ort gemeinsam wählen." };
  const karte = await cardModeActive(tx, match);
  // Während der Hallenwahl sieht ein Spiel nach 0 € aus, wenn nur die Standardregel 0 ist: bei Zahlungen AN erst „bereit“, wenn die Halle feststeht (sonst Zusage ohne Karte)
  if (match.priceCents === null && hallenwahlOffen(match) && (karte || (await paymentsEnabled(tx))) && (await displayPriceCents(tx, match)) === 0) return { code: "planung", text: HALLE_OFFEN_TEXT };
  if (karte) {
    // Kartenmodell: "Bereit" heißt "Karte hinterlegt" (Vertrag 012, AC-2); es wird nichts bezahlt
    // Ein Platz ohne eigene Karte, dessen Anteil ein anderer Spieler gültig übernommen hat, darf bereit werden (Backlog 103): die Übernahme trägt den Anteil
    if (!(await spielKostenlos(tx, match)) && me.cardStatus !== "card_ready" && !(await validCovers(tx, match.id)).has(userId)) return { code: "karte", text: "Bitte hinterlege zuerst eine Karte." };
  } else if ((await paymentsEnabled(tx)) && !(await spielKostenlos(tx, match)) && me.paidCents <= 0) return { code: "bezahlung", text: await bezahlSperrText(tx, match) };
  return null;
}

/** Für die Anzeige am Knopf „Ich bin bereit“ (nur lesend): `grund`, aus dem die Aktion ablehnen würde; `karteFehlt` für den Kartenfall, der schon seinen eigenen Hinweis hat. */
export async function bereitStand(matchId: string, userId: string): Promise<{ grund: string | null; code?: string; karteFehlt: boolean }> {
  const frei = { grund: null, karteFehlt: false };
  const lesend = db as unknown as Tx;
  const [match] = await lesend.select().from(matches).where(eq(matches.id, matchId));
  if (!match) return frei;
  const me = await findParticipant(lesend, matchId, userId);
  if (!me?.teamId) return frei;
  if (await hasChargeRows(lesend, matchId)) return { grund: CHARGES_LOCKED, code: "abbuchung", karteFehlt: false };
  const sperre = await bereitSperre(lesend, match, me, userId);
  if (!sperre) return frei;
  return sperre.code === "karte" ? { grund: null, karteFehlt: true } : { grund: sperre.text, code: sperre.code, karteFehlt: false };
}

export function setReady(userId: string, matchId: string, ready: boolean) {
  return mutateLobby(userId, matchId, async (tx, match) => {
    await assertNoCharges(tx, matchId); // Abbuchung läuft: Bereit ist nicht mehr änderbar
    const me = await findParticipant(tx, matchId, userId);
    if (!me) throw new DomainError("Tritt zuerst der Lobby bei.");
    if (!me.teamId) throw new DomainError("Erst muss ein Captain dich einem Team zuweisen.");
    const sperre = ready ? await bereitSperre(tx, match, me, userId) : null; // dieselbe Prüfung wie die Anzeige (bereitStand, Backlog 363)
    if (sperre) throw new DomainError(sperre.text);
    await tx
      .update(matchParticipants)
      .set({ readyAt: ready ? new Date() : null })
      .where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId)));
  });
}

/**
 * 569-Nachtrag: Hat das andere Team den Ort nach der Bestätigung geändert (Eintrag "lobby.venue_reconfirm" für dieses Team) und dieses Team noch nicht neu bestätigt, nennt das den Ort
 * für den Hinweis in der Lobby. Sonst null. Nur lesend; die Bestätigung selbst ist matches.homeFinalAt/awayFinalAt.
 */
const ORT_MELDUNG_PAUSE_MS = 15 * 60_000;

export async function ortNeuBestaetigen(matchId: string, eingabeTeamId: string): Promise<string | null> {
  const teamId = kennung(eingabeTeamId); // Backlog 461
  const [m] = await db.select({ home: matches.homeTeamId, homeFinalAt: matches.homeFinalAt, awayFinalAt: matches.awayFinalAt, venueText: matches.venueText }).from(matches).where(eq(matches.id, matchId));
  if (!m || !m.venueText) return null;
  if ((teamId === m.home ? m.homeFinalAt : m.awayFinalAt) !== null) return null;
  const [letzter] = await db
    .select({ after: auditLog.after, at: auditLog.at })
    .from(auditLog)
    .where(and(eq(auditLog.entity, "match"), eq(auditLog.entityId, matchId), eq(auditLog.action, "lobby.venue_reconfirm"), sql`${auditLog.after}->>'teamId' = ${teamId}`))
    .orderBy(desc(auditLog.at))
    .limit(1);
  if ((letzter?.after as { teamId?: string } | null)?.teamId !== teamId) return null;
  const letzterAt = letzter!.at;
  // Hat dieses Team seitdem bestätigt, ist die Bestätigung aus anderem Grund entfallen (z. B. revalidateFinal): kein Hinweis auf den Ort
  const [bestaetigt] = await db
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(and(eq(auditLog.entity, "match"), eq(auditLog.entityId, matchId), eq(auditLog.action, "lobby.final"), sql`${auditLog.after}->>'teamId' = ${teamId}`, gte(auditLog.at, letzterAt)))
    .limit(1);
  return bestaetigt ? null : m.venueText;
}

/** Backlog 569: Wer hat den eingetragenen Ort zuletzt gesetzt? Name des Teams, dessen Captain es war; kein eindeutiges Team (beide oder keins): „Die Plattform“ nur bei Plattform-Admin ohne Teamrolle, sonst null. Nur lesend. */
export async function ortEingetragenVon(matchId: string): Promise<string | null> {
  const [row] = await db.select({ actorId: auditLog.actorId }).from(auditLog).where(and(eq(auditLog.entity, "match"), eq(auditLog.entityId, matchId), eq(auditLog.action, "lobby.venue"))).orderBy(desc(auditLog.at)).limit(1);
  if (!row?.actorId) return null;
  const [m] = await db.select({ home: matches.homeTeamId, away: matches.awayTeamId }).from(matches).where(eq(matches.id, matchId));
  if (!m) return null;
  const istHome = await isAdminOf(db as unknown as Tx, row.actorId, m.home);
  const istAway = await isAdminOf(db as unknown as Tx, row.actorId, m.away);
  if (istHome === istAway) return null;
  return teamName(db, istHome ? m.home : m.away);
}

export function setVenue(userId: string, matchId: string, venue: string) {
  const text = bereinigeOrt(venue);
  if (text.length > 120) throw new DomainError("Der Ort darf höchstens 120 Zeichen lang sein.");
  return mutateLobby(userId, matchId, async (tx, match) => {
    await assertNoCharges(tx, matchId); // die Spieler zahlen für die ursprüngliche Halle: nach der Abbuchung ändert niemand den Ort
    if (match.schedulingOpen) throw new DomainError("Termin und Ort wählen die Teams gemeinsam (Vorschläge unten).");
    if (!(await canManageMatch(tx, userId, match))) throw new DomainError("Nur Captains können den Ort festlegen.");
    const geaendert = (text || null) !== (match.venueText ?? null);
    const bestaetigt = Boolean(match.homeFinalAt || match.awayFinalAt);
    // 569: Wer bestätigt hat, hat einem Ort zugesagt: danach nur ändern, nicht mehr leeren (ohne Ort gäbe es nichts zu bestätigen).
    if (bestaetigt && !text && hatSpielort(match)) throw new DomainError(SPIELORT_NICHT_LEER);
    // Vor der Bestätigung: ein „leerer“ Ort (nur Leerzeichen oder unsichtbare Zeichen) ist ein Fehler, wenn vorher kein Ort da war (statt „Gespeichert.“); war einer da, ist es ehrlich ein Entfernen
    if (!bestaetigt && !text && !hatSpielort(match)) throw new DomainError(SPIELORT_UNSICHTBAR);
    if (!bestaetigt && !text && venue.trim() !== "") throw new DomainError(SPIELORT_UNSICHTBAR); // war ein Ort da: nur echtes Leeren (nichts getippt) ist erlaubt, unsichtbare Zeichen nicht
    await tx.update(matches).set({ venueText: text || null }).where(eq(matches.id, matchId));
    await audit(userId, "lobby.venue", "match", matchId, { before: { venue: match.venueText }, after: { venue: text || null } }, tx);
    // 569-Nachtrag: Wird der Ort nach einer Bestätigung eingetragen oder geändert, gilt die Bestätigung jedes Teams nicht mehr, dessen Captain nicht selbst geändert hat. Abgebucht
    // wird erst, wenn beide den Ort bestätigt haben (die Abbuchung verlangt beide Bestätigungen). Wer beide Teams führt (Veranstalter), bestätigt selbst und löst nichts aus; ändert ein
    // Plattform-Admin ohne Teamrolle, entfallen BEIDE Bestätigungen. Abbuchungszeilen gibt es hier nie (assertNoCharges oben).
    const adminHome = text && geaendert ? await isAdminOf(tx, userId, match.homeTeamId) : false;
    const adminAway = text && geaendert ? await isAdminOf(tx, userId, match.awayTeamId) : false;
    if (text && geaendert && !bestaetigt && !(adminHome && adminAway)) {
      // Noch niemand hat bestätigt: das andere Team erfährt trotzdem vom neuen Ort (höchstens einmal in 15 Minuten je Team)
      const seit = new Date(Date.now() - ORT_MELDUNG_PAUSE_MS);
      for (const teamId of [match.homeTeamId, match.awayTeamId].filter((id) => !(id === match.homeTeamId ? adminHome : adminAway))) {
        const empfaenger = await teamAdminIds(tx, teamId);
        const [juengste] = empfaenger.length
          ? await tx.select({ id: notifications.id }).from(notifications).where(and(inArray(notifications.userId, empfaenger), eq(notifications.title, "Spielort eingetragen"), eq(notifications.url, `/lobby/${matchId}`), gt(notifications.createdAt, seit))).limit(1)
          : [];
        if (juengste) continue;
        await notifyUsers(empfaenger, { type: "match.found", title: "Spielort eingetragen", body: "Der Spielort wurde geändert. Prüft ihn in der Lobby.", url: `/lobby/${matchId}` }, tx, userId);
      }
    }
    if (text && geaendert && bestaetigt) {
      if (!(adminHome && adminAway)) {
        const betroffen = [
          { teamId: match.homeTeamId, selbst: adminHome, final: match.homeFinalAt, zuruecksetzen: { homeFinalAt: null } },
          { teamId: match.awayTeamId, selbst: adminAway, final: match.awayFinalAt, zuruecksetzen: { awayFinalAt: null } },
        ].filter((x) => !x.selbst && x.final);
        const seit = new Date(Date.now() - ORT_MELDUNG_PAUSE_MS);
        for (const team of betroffen) {
          await tx.update(matches).set(team.zuruecksetzen).where(eq(matches.id, matchId));
          await audit(userId, "lobby.venue_reconfirm", "match", matchId, { after: { teamId: team.teamId } }, tx);
          const empfaenger = await teamAdminIds(tx, team.teamId);
          // Spam-Schutz: Das Zurücksetzen geschieht immer, die Mitteilung je Team und Spiel höchstens einmal in 15 Minuten
          const [juengste] = empfaenger.length
            ? await tx.select({ id: notifications.id }).from(notifications).where(and(inArray(notifications.userId, empfaenger), eq(notifications.title, "Ort bestätigen"), eq(notifications.url, `/lobby/${matchId}`), gt(notifications.createdAt, seit))).limit(1)
            : [];
          if (juengste) continue;
          await notifyUsers(empfaenger, { type: "match.found", title: "Ort bestätigen", body: "Der Spielort wurde geändert. Prüft ihn in der Lobby und bestätigt noch einmal.", url: `/lobby/${matchId}` }, tx, userId);
        }
      }
    }
  });
}

/**
 * Einspringer in einer öffentlichen Lobby (Team-Pflicht, Entscheid t2q): Wer in keinem der beiden Teams ist, tritt unter diesen Bedingungen von selbst bei und wird dauerhaft
 * normales Mitglied des Teams mit freiem Platz (zuerst das kleinere, bei Gleichstand das Heimteam); der Captain kann ihn später entfernen (removeMember, removeParticipant):
 *  - das Spiel ist NICHT fixiert oder abgerechnet und kein Captain hat schon bestätigt (sonst würde der Beitritt Anteil und Bestätigung der anderen stillschweigend ändern: Warteliste),
 *  - das Team hat mindestens 2 Mitglieder und noch keine 20 (sonst Warteliste),
 *  - das Konto hat höchstens 3 automatische Beitritte in 24 Stunden und höchstens 5 bestehende Einspringer-Mitgliedschaften (sonst Warteliste).
 * Sonst bleibt es wie bisher: Warteliste ohne Team, ein Captain weist zu (assignSubstitute). Ein Beitritt je Person und Spiel. Die Teamzeile wird nur ohne Warten gesperrt
 * (Spiel vor Team, siehe teamZeileSperrenOhneWarten).
 */
export function joinAsSubstitute(userId: string, matchId: string) {
  return mutateLobby(userId, matchId, async (tx, match, now) => {
    await assertNoCharges(tx, matchId); // Abbuchungszeilen vorhanden: Liste gesperrt (012 M2b-2)
    if (await joinClosed(tx, match, now)) throw new DomainError("Die Teilnehmerliste ist gesperrt (ab 48 Stunden vor Anstoß oder nach der Buchung): Niemand kann mehr beitreten. Ersatz regelt ihr selbst.");
    if (match.visibility !== "public") throw new DomainError("Diese Lobby ist privat.");
    const mine = await tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, [match.homeTeamId, match.awayTeamId])));
    if (mine.length > 0) throw new DomainError("Du gehörst zu einem der Teams und trittst darüber bei.");
    if (await findParticipant(tx, matchId, userId)) throw new DomainError("Du bist schon in der Lobby.");

    // 1. Automatischer Beitritt, wenn alle Bedingungen stimmen
    const ruhig = match.finalShareCents === null && match.settledAt === null && match.homeFinalAt === null && match.awayFinalAt === null;
    if (ruhig && (await einspringerGrenzenOk(tx, userId))) {
      const kapazitaet = teamCapacity(match);
      const belegt = new Map<string, number>();
      for (const id of [match.homeTeamId, match.awayTeamId]) belegt.set(id, await teamCount(tx, matchId, id));
      const frei = [match.homeTeamId, match.awayTeamId].filter((id) => hasFreeSlot(belegt.get(id) ?? 0, kapazitaet)).sort((x, y) => (belegt.get(x) ?? 0) - (belegt.get(y) ?? 0)); // stabil: Heim vor Gast bei Gleichstand
      let besetzt = false;
      for (const id of frei) {
        const team = await teamZeileSperrenOhneWarten(tx, id, "melden");
        if (team === "besetzt") {
          besetzt = true; // ein anderer ändert dieses Team gerade: das nächste versuchen
          continue;
        }
        if (!team) continue;
        const [{ n }] = await tx.select({ n: count() }).from(teamMembers).where(eq(teamMembers.teamId, id));
        if (n < EINSPRINGER_MIN_MITGLIEDER || n >= MAX_TEAM_MEMBERS) continue; // zu klein oder voll: das andere Team, sonst Warteliste
        await tx.insert(teamMembers).values({ teamId: team.id, userId, role: "player" }).onConflictDoNothing();
        await tx.insert(matchParticipants).values({ matchId, userId, teamId: team.id, isSubstitute: true });
        await audit(userId, "team.join", "team", team.id, { after: { via: "substitute", matchId } }, tx); // Zählung "bestehende Einspringer-Mitgliedschaften"
        await audit(userId, "lobby.substitute.join", "match", matchId, { after: { teamId: team.id, auto: true } }, tx); // Zählung "Beitritte in 24 Stunden"
        await notifyUsers(
          await teamAdminIds(tx, team.id),
          { type: "lobby.substitute", title: translate(DEFAULT_LOCALE, "team.einspringer.title"), body: translate(DEFAULT_LOCALE, "team.einspringer.body", { name: await userName(tx, userId), team: team.name }), url: `/teams/${team.slug}` },
          tx,
          userId,
        );
        await meldeTeamVollstaendig(tx, team, n + 1);
        return;
      }
      if (besetzt) throw new DomainError(translate(DEFAULT_LOCALE, "team.einspringer.besetzt")); // alle in Frage kommenden Teams besetzt: nicht zur Warteliste ausweichen, gleich noch einmal
    }

    // 2. Warteliste wie bisher (ohne Team, ein Captain weist zu)
    const [{ pending }] = await tx
      .select({ pending: count() })
      .from(matchParticipants)
      .where(and(eq(matchParticipants.matchId, matchId), isNull(matchParticipants.teamId)));
    if (pending >= MAX_PENDING_STRANGERS) throw new DomainError("Es warten schon genug Ersatzspieler.");
    const free = hasFreeSlot(await teamCount(tx, matchId, match.homeTeamId)) || hasFreeSlot(await teamCount(tx, matchId, match.awayTeamId));
    if (!free) throw new DomainError("Beide Teams sind voll.");
    await tx.insert(matchParticipants).values({ matchId, userId, teamId: null, isSubstitute: true });
    await audit(userId, "lobby.substitute.join", "match", matchId, {}, tx);
    await notifyUsers(
      [...(await teamAdminIds(tx, match.homeTeamId)), ...(await teamAdminIds(tx, match.awayTeamId))],
      { type: "lobby.substitute", title: "Ersatzspieler wartet", body: `${await userName(tx, userId)} bietet sich als Ersatzspieler an.`, url: `/lobby/${matchId}` },
      tx,
    );
  });
}

export function assignSubstitute(actorId: string, matchId: string, eingabeTargetUserId: string, eingabeTeamId: string) {
  const targetUserId = kennung(eingabeTargetUserId); // Eingabe-Kennung in der Schreibweise der Datenbank (Backlog 461)
  const teamId = kennung(eingabeTeamId); // Eingabe-Kennung in der Schreibweise der Datenbank (Backlog 461)
  if (!targetUserId || !teamId) throw new DomainError("Ungültiges Team.");
  return mutateLobby(actorId, matchId, async (tx, match, now) => {
    await assertNoCharges(tx, matchId); // Abbuchungszeilen vorhanden: Liste gesperrt (012 M2b-2)
    if (await joinClosed(tx, match, now)) throw new DomainError("Die Teilnehmerliste ist gesperrt (ab 48 Stunden vor Anstoß oder nach der Buchung): Niemand kann mehr beitreten. Ersatz regelt ihr selbst."); // die Einteilung gehört zur Liste: nach der Frist gesperrt
    if (teamId !== match.homeTeamId && teamId !== match.awayTeamId) throw new DomainError("Ungültiges Team.");
    if (match.kind === "private" && !(await istAltPrivatspiel(tx, match))) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.nurAlt")); // neue Privatspiele: nie Spieler dem Platzhalter zuweisen
    if (!(await isPlatformAdmin(tx, actorId)) && !(await isAdminOf(tx, actorId, teamId))) {
      throw new DomainError("Nur Admins dieses Teams können Ersatzspieler zuweisen.");
    }
    const target = await findParticipant(tx, matchId, targetUserId);
    if (!target || target.teamId !== null) throw new DomainError("Dieser Spieler wartet nicht auf eine Zuweisung.");
    // Spiel ist gesperrt (mutateLobby): Teamzeile nur ohne Warten teilen-sperren (Spiel vor Team). Sonst Verklemmung mit mergeTeams (Team vor Spiele), Backlog 416
    const gesperrtesTeam = await teamZeileSperrenOhneWarten(tx, teamId, "werfen", "share");
    if (!gesperrtesTeam) throw new DomainError("Ungültiges Team.");
    if (!hasFreeSlot(await teamCount(tx, matchId, teamId), teamCapacity(match))) throw new DomainError("Das Team ist voll.");
    await tx
      .update(matchParticipants)
      .set({ teamId, joinedAt: new Date() })
      .where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, targetUserId)));
    await audit(actorId, "lobby.substitute.assign", "match", matchId, { after: { userId: targetUserId, teamId } }, tx);
  });
}

/**
 * Privatspiel: Der Veranstalter lässt die noch nicht eingeteilten Spieler zufällig auf die beiden Teams verteilen.
 * Mit `reshuffle` kommen auch eingeteilte Spieler ohne Zahlung und ohne Bereit in die Verlosung. `random` ist die Zufallsquelle (für Tests austauschbar).
 */
export function randomSplit(actorId: string, matchId: string, reshuffle = false, random: () => number = secureRandom) {
  return mutateLobby(actorId, matchId, async (tx, match) => {
    await assertNoCharges(tx, matchId); // Abbuchungszeilen vorhanden: Liste gesperrt (012 M2b-2)
    if (match.kind !== "private") throw new DomainError("Zufällig einteilen gibt es nur bei Privatspielen.");
    if (!(await istAltPrivatspiel(tx, match))) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.nurAlt")); // neue Spiele: nie Spieler in das Platzhalter-Team einteilen
    if (!(await canManageMatch(tx, actorId, match))) throw new DomainError("Nur der Veranstalter kann die Teams einteilen.");
    // Spiel ist gesperrt (mutateLobby): beide Teamzeilen nur ohne Warten teilen-sperren, feste Reihenfolge nach ID (Spiel vor Team, Backlog 416; mergeTeams sperrt Team vor Spiele)
    for (const id of [match.homeTeamId, match.awayTeamId].sort()) await teamZeileSperrenOhneWarten(tx, id, "werfen", "share");
    if (reshuffle) {
      // neue Einteilung: alle Uebernahmen dieses Spiels enden (neue Zustimmung noetig)
      await tx.update(matchParticipants).set({ coveredByUserId: null, coverMandateText: null, coverAcceptedAt: null }).where(and(eq(matchParticipants.matchId, matchId), isNotNull(matchParticipants.coveredByUserId)));
      await tx
        .update(matchParticipants)
        .set({ teamId: null })
        .where(and(eq(matchParticipants.matchId, matchId), isNotNull(matchParticipants.teamId), isNull(matchParticipants.readyAt), eq(matchParticipants.paidCents, 0)));
    }
    // feste Reihenfolge (nach Nutzer-ID): ohne ORDER BY hängt die Zeilenfolge der Datenbank vom Speicherort ab (nach Updates anders), dieselbe Zufallsquelle gäbe dann andere Teams (Backlog 3)
    const pool = await tx.select({ userId: matchParticipants.userId }).from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), isNull(matchParticipants.teamId))).orderBy(asc(matchParticipants.userId));
    if (pool.length === 0) throw new DomainError("Es wartet niemand auf eine Einteilung.");
    const cap = teamCapacity(match);
    const counts = { [match.homeTeamId]: await teamCount(tx, matchId, match.homeTeamId), [match.awayTeamId]: await teamCount(tx, matchId, match.awayTeamId) };
    const shuffled = shuffle(pool, random); // unverzerrt (Fisher-Yates); die Zufallsquelle ist für Tests austauschbar
    let assigned = 0;
    for (const p of shuffled) {
      const target = counts[match.homeTeamId] <= counts[match.awayTeamId] ? match.homeTeamId : match.awayTeamId;
      if (!hasFreeSlot(counts[target], cap)) break;
      await tx.update(matchParticipants).set({ teamId: target, joinedAt: new Date() }).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, p.userId)));
      counts[target] += 1;
      assigned += 1;
    }
    if (assigned === 0) throw new DomainError("Beide Teams sind voll.");
    await audit(actorId, "lobby.randomsplit", "match", matchId, { after: { assigned, reshuffle } }, tx);
  });
}

/** Privatspiel: Ein eingeteilter Spieler (noch nicht bereit, nicht bezahlt) geht zurück in den Pool der Nichteingeteilten. */
export function unassignParticipant(actorId: string, matchId: string, eingabeTargetUserId: string) {
  const targetUserId = kennung(eingabeTargetUserId); // Eingabe-Kennung in der Schreibweise der Datenbank (Backlog 461)
  if (!targetUserId) throw new DomainError("Dieser Spieler ist keinem Team zugeteilt.");
  return mutateLobby(actorId, matchId, async (tx, match, now) => {
    await assertNoCharges(tx, matchId); // Abbuchungszeilen vorhanden: Liste gesperrt (012 M2b-2)
    if (await leaveClosed(tx, match, now)) throw new DomainError(LIST_LOCKED); // wie removeParticipant
    if (match.kind !== "private") throw new DomainError("Das gibt es nur bei Privatspielen.");
    if (!(await istAltPrivatspiel(tx, match))) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.nurAlt")); // neue Spiele: Spieler gehören zu ihrem Team
    if (!(await canManageMatch(tx, actorId, match))) throw new DomainError("Nur der Veranstalter kann die Teams einteilen.");
    const p = await findParticipant(tx, matchId, targetUserId);
    if (!p || !p.teamId) throw new DomainError("Dieser Spieler ist keinem Team zugeteilt.");
    if (p.readyAt || p.paidCents > 0) throw new DomainError("Der Spieler ist schon bereit oder hat bezahlt. Entferne ihn, wenn er gehen soll.");
    await clearCoversInvolving(tx, matchId, targetUserId);
    await tx.update(matchParticipants).set({ teamId: null }).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, targetUserId)));
    await audit(actorId, "lobby.unassign", "match", matchId, { after: { userId: targetUserId } }, tx);
  });
}

export function removeParticipant(actorId: string, matchId: string, eingabeTargetUserId: string) {
  const targetUserId = kennung(eingabeTargetUserId); // Eingabe-Kennung in der Schreibweise der Datenbank (Backlog 461)
  if (!targetUserId) throw new DomainError("Spieler nicht gefunden.");
  return mutateLobby(actorId, matchId, async (tx, match, now) => {
    await assertNoCharges(tx, matchId); // Abbuchungszeilen vorhanden: Liste gesperrt (012 M2b-2)
    if (actorId === targetUserId) throw new DomainError("Zum Verlassen nutze „Abmelden“.");
    const target = await findParticipant(tx, matchId, targetUserId);
    if (!target) throw new DomainError("Spieler nicht gefunden.");
    const allowed =
      (await isPlatformAdmin(tx, actorId)) ||
      (target.teamId ? await isAdminOf(tx, actorId, target.teamId) : await canManageMatch(tx, actorId, match));
    if (!allowed) throw new DomainError("Dazu hast du keine Berechtigung.");
    if (await leaveClosed(tx, match, now)) throw new DomainError(LIST_LOCKED);
    await onParticipantLeaves(tx, match, targetUserId);
    await tx
      .delete(matchParticipants)
      .where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, targetUserId)));
    await audit(actorId, "lobby.remove", "match", matchId, { before: { userId: targetUserId, teamId: target.teamId } }, tx);
    await notifyUsers([targetUserId], { type: "system", title: translate(DEFAULT_LOCALE, "team.entfernt.title"), body: translate(DEFAULT_LOCALE, "team.entfernt.body", { nummer: match.number }), url: "/app" }, tx, actorId);
  });
}

export function cancelMatch(actorId: string, matchId: string, reason: string) {
  const text = reason.trim();
  if (text.length < 3) throw new DomainError("Bitte gib einen Grund an (mindestens 3 Zeichen).");
  if (text.length > 200) throw new DomainError("Der Grund darf höchstens 200 Zeichen lang sein.");
  return mutateLobby(actorId, matchId, async (tx, match) => {
    if (!(await canManageMatch(tx, actorId, match))) throw new DomainError("Nur Captains können das Spiel absagen.");
    await cancelMatchTx(tx, match, actorId, text);
  });
}

/** Nach der ersten Abbuchung sagt nur Admin 1 ab (012 AC-21): Admin-Bereich, Finanzen, dieses Spiel, "Spiel absagen und erstatten". */
export const ABSAGE_NACH_ABBUCHUNG = "Für dieses Spiel wurde schon abgebucht. Jetzt kann nur noch der Inhaber von Socaz (Admin 1) das Spiel absagen und das Geld an die Spieler zurückgeben (Admin-Bereich, Finanzen, dieses Spiel, „Spiel absagen und erstatten“). Captains und andere Admins können nicht mehr absagen.";

/** Sagt ein Spiel ab, protokolliert es und informiert alle Beteiligten. Wird auch von der automatischen Absage genutzt. */
/**
 * Absage eines Privatspiels, dessen Gegner nie angenommen hat: Das Platzhalter-Team (kind "private", "Gegner noch nicht dabei", bei älteren Spielen "Gegner offen") wird stillgelegt (archived_at). Löschen geht nicht: Das
 * abgesagte Spiel verweist weiter darauf (matches.away_team_id ist NOT NULL und bleibt als Beleg). Stillgelegt zählt es nirgends mit (alle Listen schließen Spiel-Teams und
 * aufgelöste Teams aus); die Zeile ist die kleine Gegenstelle des Spiels, kein Team der Plattform. Ein angenommenes Spiel (echter Gegner) und Altspiele bleiben unberührt.
 */
async function archiviereOffenenGegner(tx: Tx, match: MatchRow) {
  if (match.kind !== "private") return;
  const [heim] = await tx.select({ kind: teams.kind }).from(teams).where(eq(teams.id, match.homeTeamId));
  if (heim?.kind !== "team") return; // Altspiel: beide Wegwerf-Teams bleiben wie bisher
  await tx.update(teams).set({ archivedAt: new Date() }).where(and(eq(teams.id, match.awayTeamId), eq(teams.kind, "private"), isNull(teams.archivedAt)));
}

export async function cancelMatchTx(tx: Tx, match: MatchRow, actorId: string | null, reason: string, opts: { afterRefund?: boolean } = {}) {
  // Gibt es Abbuchungszeilen, wurde (oder wird gleich) von Karten abgebucht. Eine Absage würde still stornieren, ohne das Geld per Stripe zu erstatten
  // (die Erstattung auf die Karte kommt mit M3). Deshalb für ALLE Pfade (Captain, Admin, System/Job: actorId null) abgelehnt; kein Wallet-Eintrag, Status bleibt.
  // Einzige Ausnahme: der Erstattungs-Ablauf (refund.ts) ruft mit afterRefund auf, NACHDEM jede Abbuchung erstattet ist (finalizeCancel). Absage von Hand: nur Admin 1 über adminCancelMatch.
  if (!opts.afterRefund && (await hasChargeRows(tx, match.id))) throw new DomainError(ABSAGE_NACH_ABBUCHUNG);
  // Altgeld aus dem früheren Guthaben wird nicht erstattet: Die Plätze bleiben als Beleg stehen, das Protokoll nennt Anzahl und Betrag (ohne Personendaten), der Grund sagt es.
  const alt = await legacyMoney(tx, match.id); // auch bei abgerechneten Spielen: nie still übergehen
  if (alt.rows > 0) {
    reason = `${reason} ${ALTGELD_ABSAGE_HINWEIS}`;
    await audit(null, "match.refund_skipped", "match", match.id, { after: { rows: alt.rows, amountCents: alt.cents, note: "keine Guthaben-Erstattung mehr (012 M6b): manuell klären" } }, tx);
  }
  await archiviereOffenenGegner(tx, match); // Privatspiel ohne Gegner: das Platzhalter-Team stillegen
  await tx.update(matches).set({ status: "cancelled", cancelReason: reason }).where(eq(matches.id, match.id)); // der Grund bleibt am Spiel (Anzeige in der Lobby); der Erstattungspfad (refund.ts) hat denselben Text schon gesetzt
  await reverseCommission(tx, match.id); // Vertrag 009 M2 (Entscheid t9 P7): Absage -> Provision ganz storniert (ein ausgeloester 10er-Bonus bleibt)
  await withdrawBookingJob(tx, match.id);
  await audit(actorId, "match.cancel", "match", match.id, { before: { status: match.status }, after: { status: "cancelled", reason } }, tx);
  // Wer nie etwas gezahlt hat (Wartende, Nicht-Zahler), liest den Satz für sich statt "Alle bekommen ihren Anteil zurück" (absagegrundFuer)
  const empfaenger = [...new Set([...(await matchParticipantIds(tx, match.id)), ...(await teamAdminIds(tx, match.homeTeamId)), ...(await teamAdminIds(tx, match.awayTeamId))])];
  const lagen = await zahlungslagen(tx, match.id);
  const spielText = `${await teamName(tx, match.homeTeamId)} gegen ${await teamName(tx, match.awayTeamId)} wurde abgesagt. Grund: `;
  const jeText = new Map<string, string[]>(); // gleiche Texte zusammen senden (Betrag und Rolle bestimmen den Text)
  for (const u of empfaenger) {
    const body = spielText + absagegrundFuer(reason, lagen.has(u), lagen.get(u));
    jeText.set(body, [...(jeText.get(body) ?? []), u]);
  }
  for (const [body, ids] of jeText) await notifyUsers(ids, { type: "match.cancelled", title: "Spiel abgesagt", body, url: spielLink(match.kind, match.id) }, tx, actorId);
}

/** Spiele einer Person: als Teilnehmer oder als Mitglied eines der beiden Teams. */
export async function myMatches(userId: string) {
  await connection();
  const home = alias(teams, "home");
  const away = alias(teams, "away");
  const rows = await db
    .select({
      id: matches.id,
      kind: matches.kind, // Teamspiel, Privatspiel oder Turnierspiel (Gruppen auf /app)
      startsAt: matches.startsAt,
      status: matches.status,
      durationMin: matches.durationMin,
      homeName: home.name,
      awayName: away.name,
    })
    .from(matches)
    .innerJoin(home, eq(home.id, matches.homeTeamId))
    .innerJoin(away, eq(away.id, matches.awayTeamId))
    .where(
      sql`${matches.id} in (select match_id from match_participants where user_id = ${userId})
        or ${matches.homeTeamId} in (select team_id from team_members where user_id = ${userId})
        or ${matches.awayTeamId} in (select team_id from team_members where user_id = ${userId})`,
    )
    .orderBy(desc(matches.startsAt))
    .limit(30);
  return rows;
}
