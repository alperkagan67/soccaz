import { randomBytes } from "node:crypto";
import { and, count, eq, gt } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, teams, users } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { gameInvites } from "@/db/schema-matchmaking";
import { DEFAULT_PRIVATE_PLAYERS, MAX_PRIVATE_PLAYERS, MIN_PRIVATE_PLAYERS } from "@/lib/lobby-rules";
import { parseEuro } from "@/lib/money";
import { turnierOnlyOn } from "@/lib/turnier-only";
import { audit } from "./audit";
import { assertMinLead, assertMinLeadHalle } from "./min-lead";
import { notifyUsers } from "./notifications";
import { startHallCheck } from "./veto";
import { venueHasActiveAccess } from "./venue-access-rules";
import { joinClosed } from "./wallet";
import { DomainError } from "./teams";

export type PrivateGameInput = {
  city: string;
  venueText: string;
  /** Freiwillig (Vertrag 011 AC-16): eine freigegebene Halle der Plattform; ohne Angabe gilt der Freitext wie bisher. */
  venueId?: string | null;
  startsAt: Date;
  durationMin: number;
  maxPlayers?: number;
  /** Hallenmiete in Cent, Pflicht: 0 ("kostenlos") bis 100.000 (1.000 Euro). Sie wird auf die Spieler aufgeteilt. Fehlt sie, gibt es einen Fehler, keinen Plattformpreis. */
  rentCents?: number | null;
};

const MAX_RENT_CENTS = 100_000;
const RENT_ERROR = "Bitte gib die Hallenmiete an (0 bis 1.000 Euro) oder wähle ausdrücklich kostenlos.";

/**
 * Übersetzt die Formularwahl in Cent: "free" = kostenlos (0), "amount" = der eingegebene Betrag. Ohne ausdrückliche Wahl
 * oder mit ungültigem Betrag gibt es einen Fehler. Die Obergrenze prüft `createPrivateGame` zusätzlich.
 */
export function parseRentInput(mode: string, text: string): number {
  if (mode === "free") return 0;
  if (mode !== "amount") throw new DomainError(RENT_ERROR);
  const cents = text.trim() === "" ? null : parseEuro(text);
  if (cents === null || cents > MAX_RENT_CENTS) throw new DomainError(RENT_ERROR);
  return cents;
}
const INVITE_DAYS_AFTER_START = 1;

/**
 * Miete aus der Formularwahl, MIT dem Schalter Zahlungen AUS: bei AUS ist ein Privatspiel immer kostenlos (0), die Formularwahl (auch ein manipulierter Betrag) wird ignoriert;
 * bei AN gilt parseRentInput wie bisher. Eine Quelle für die Server-Aktion (Tiefenverteidigung, unabhängig von TURNIER_ONLY und von der Oberfläche).
 */
export function parseRentFuerSchalter(aus: boolean, mode: string, text: string): number {
  return aus ? 0 : parseRentInput(mode, text);
}

/**
 * Eine Person legt ein Privatspiel für ihre Freundesgruppe an. Es gibt zwei unsichtbare Spiel-Teams (Rot und Blau), deren Admin der
 * Veranstalter ist, damit Lobby, Zahlung, Ergebnis und Übersicht genau wie beim Teamspiel laufen. Das Spiel ist nie öffentlich
 * sichtbar, nur über den Einladungslink erreichbar und zählt nicht für Elo oder Rangliste.
 */
export async function createPrivateGame(userId: string, input: PrivateGameInput) {
  const maxPlayers = input.maxPlayers ?? DEFAULT_PRIVATE_PLAYERS;
  if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PRIVATE_PLAYERS || maxPlayers > MAX_PRIVATE_PLAYERS || maxPlayers % 2 !== 0) {
    throw new DomainError(`Die Spielerzahl muss gerade sein, zwischen ${MIN_PRIVATE_PLAYERS} und ${MAX_PRIVATE_PLAYERS}.`);
  }
  if (![60, 90].includes(input.durationMin)) throw new DomainError("Ein Spiel dauert 60 oder 90 Minuten.");
  assertMinLead(input.startsAt); // zentraler Mindestvorlauf (1 Stunde)
  const venue = input.venueText.trim().slice(0, 120);
  if (!venue && !input.venueId) throw new DomainError("Bitte gib die Halle oder den Ort an.");
  const rent = input.rentCents;
  if (rent === null || rent === undefined) throw new DomainError(RENT_ERROR);
  if (!Number.isInteger(rent) || rent < 0 || rent > MAX_RENT_CENTS) throw new DomainError("Die Hallenmiete liegt zwischen 0 und 1.000 Euro.");

  return db.transaction(async (tx) => {
    const [u] = await tx.select({ id: users.id, banned: users.bannedAt }).from(users).where(eq(users.id, userId));
    if (!u || u.banned) throw new DomainError("Dein Konto kann kein Spiel anlegen.");
    // Gewählte Halle der Plattform: nur freigegebene und aktive; mit Zugang gilt der Mindestvorlauf von 2 Stunden (AC-16), die Halle muss zusagen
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
        venueId: hall && !hallMitZugang ? hall.id : null, // mit Zugang steht die Halle erst mit der Zusage fest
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
    if (hall && hallMitZugang) await startHallCheck(tx, match, input.city, new Date(), { nurHalle: hall.id }); // Anfrage nur an diese Halle, Frist nach AC-14
    return { match, token };
  });
}

/** Der Einladungslink eines Privatspiels, nur für den Veranstalter. */
export async function getGameInviteToken(userId: string, matchId: string): Promise<string | null> {
  const [m] = await db.select({ kind: matches.kind, home: matches.homeTeamId }).from(matches).where(eq(matches.id, matchId));
  if (!m || m.kind !== "private") return null;
  const [admin] = await db.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, m.home), eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")));
  const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
  if (!admin && u?.role !== "admin") return null;
  const [row] = await db.select({ token: gameInvites.token }).from(gameInvites).where(and(eq(gameInvites.matchId, matchId), gt(gameInvites.expiresAt, new Date()))).limit(1);
  return row?.token ?? null;
}

/** Darf die Person den Einladungslink verwalten? Veranstalter (Team-Admin des Heim-Teams des Privatspiels) und Plattform-Admins, wie beim Anzeigen des Links. */
async function canManageInvite(tx: Pick<typeof db, "select">, userId: string, homeTeamId: string): Promise<boolean> {
  const [admin] = await tx.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, homeTeamId), eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")));
  if (admin) return true;
  const [u] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId));
  return u?.role === "admin";
}

export const INVITE_FORBIDDEN = "Nur der Veranstalter kann den Einladungslink verwalten.";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ist das eine UUID? Prüft Spiel-IDs aus Formularen und Aktionen, bevor sie in Datenbankabfragen oder Pfade gehen. */
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID_RE.test(value);

/**
 * Sperrt das Privatspiel und prüft die Rechte. Für alle Nicht-Berechtigten gibt es dieselbe Meldung (unbekannte oder ungültige ID,
 * kein Privatspiel, fremdes Spiel): Wer angemeldet ist, kann so nicht herausfinden, ob eine Spiel-ID zu einem Privatspiel gehört.
 */
async function lockManagedPrivateGame(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], userId: string, matchId: string) {
  if (!isUuid(matchId)) throw new DomainError(INVITE_FORBIDDEN);
  const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).for("update");
  if (!match || match.kind !== "private" || !(await canManageInvite(tx, userId, match.homeTeamId))) throw new DomainError(INVITE_FORBIDDEN);
  return match;
}

/** Der Veranstalter zieht den Einladungslink zurück: Der alte Link ist sofort ungültig, bereits Beigetretene bleiben im Spiel. */
export async function revokeGameInvite(userId: string, matchId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const match = await lockManagedPrivateGame(tx, userId, matchId);
    const removed = await tx.delete(gameInvites).where(eq(gameInvites.matchId, match.id)).returning({ token: gameInvites.token });
    await audit(userId, "private.invite.revoke", "match", match.id, { after: { revoked: removed.length } }, tx);
  });
}

/** Neuer Einladungslink (kryptografisch zufällig). Er widerruft alle alten Links des Spiels, es gibt nie zwei gültige Links. */
export async function regenerateGameInvite(userId: string, matchId: string): Promise<string> {
  return db.transaction(async (tx) => {
    const match = await lockManagedPrivateGame(tx, userId, matchId);
    if (match.status === "cancelled") throw new DomainError("Dieses Spiel wurde abgesagt.");
    if (match.status !== "lobby" && match.status !== "confirmed") throw new DomainError("Dieses Spiel ist schon vorbei.");
    await tx.delete(gameInvites).where(eq(gameInvites.matchId, match.id));
    const token = randomBytes(16).toString("base64url");
    await tx.insert(gameInvites).values({ token, matchId: match.id, createdBy: userId, expiresAt: new Date(match.startsAt.getTime() + INVITE_DAYS_AFTER_START * 86_400_000) });
    await audit(userId, "private.invite.regenerate", "match", match.id, {}, tx); // der Token selbst wird nie protokolliert
    return token;
  });
}

export async function getGameInvitePreview(token: string) {
  await connection();
  const [row] = await db
    .select({ matchId: matches.id, number: matches.number, startsAt: matches.startsAt, durationMin: matches.durationMin, venueText: matches.venueText, status: matches.status, maxPlayers: matches.maxPlayers, expiresAt: gameInvites.expiresAt, organizer: users.name, organizerId: gameInvites.createdBy })
    .from(gameInvites)
    .innerJoin(matches, eq(matches.id, gameInvites.matchId))
    .innerJoin(users, eq(users.id, gameInvites.createdBy))
    .where(eq(gameInvites.token, token));
  if (!row) return { status: "invalid" as const };
  if (row.expiresAt.getTime() < Date.now()) return { status: "expired" as const };
  if (row.status === "cancelled") return { status: "cancelled" as const };
  const [{ players }] = await db.select({ players: count() }).from(matchParticipants).where(eq(matchParticipants.matchId, row.matchId));
  return { status: "valid" as const, game: row, players };
}

/** Wer den Link hat, tritt dem Spiel bei (zunächst ohne Team; der Veranstalter teilt ein oder lässt zufällig einteilen). Mehrfach ist harmlos. */
export async function joinPrivateGame(userId: string, token: string): Promise<{ matchId: string; already: boolean }> {
  // TURNIER_ONLY: dieselbe Sperre wie bei den gesperrten Server-Aktionen (Plattform-Admin ausgenommen), hier im Schreibweg, weil die Einladungsseite beim Rendern beitritt.
  // Nachgeladen, damit die Hintergrundjobs, die dieses Modul mitladen, nicht die Anmeldung mitziehen.
  if (turnierOnlyOn()) await (await import("./turnier-only")).assertBereichOffen();
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(gameInvites).where(eq(gameInvites.token, token));
    if (!inv) throw new DomainError("Dieser Einladungslink ist ungültig.");
    if (inv.expiresAt.getTime() < Date.now()) throw new DomainError("Dieser Einladungslink ist abgelaufen. Bitte frag den Veranstalter nach einem neuen.");
    const [match] = await tx.select().from(matches).where(eq(matches.id, inv.matchId)).for("update");
    if (!match || match.kind !== "private") throw new DomainError("Dieses Spiel gibt es nicht mehr.");
    // Der Link wurde vielleicht zurückgezogen, während wir auf die Sperre gewartet haben: nach der Sperre noch einmal prüfen
    const [stillValid] = await tx.select({ token: gameInvites.token }).from(gameInvites).where(eq(gameInvites.token, token));
    if (!stillValid) throw new DomainError("Dieser Einladungslink ist ungültig.");
    if (match.status === "cancelled") throw new DomainError("Dieses Spiel wurde abgesagt.");
    if (match.status !== "lobby" && match.status !== "confirmed") throw new DomainError("Dieses Spiel ist schon vorbei.");
    const [existing] = await tx.select({ userId: matchParticipants.userId }).from(matchParticipants).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, userId)));
    if (existing) return { matchId: match.id, already: true };
    if (await joinClosed(tx, match, new Date())) throw new DomainError("Die Teilnehmerliste ist gesperrt (ab 48 Stunden vor Anstoß oder nach der Buchung): Niemand kann mehr beitreten. Ersatz regelt ihr selbst.");
    const [{ n }] = await tx.select({ n: count() }).from(matchParticipants).where(eq(matchParticipants.matchId, match.id));
    if (n >= (match.maxPlayers ?? DEFAULT_PRIVATE_PLAYERS)) throw new DomainError("Das Spiel ist schon voll.");
    await tx.insert(matchParticipants).values({ matchId: match.id, userId, teamId: null });
    await audit(userId, "private.join", "match", match.id, {}, tx);
    const [name] = await tx.select({ name: users.name, nick: users.nickname }).from(users).where(eq(users.id, userId));
    await notifyUsers([inv.createdBy], { type: "lobby.joined", title: "Neuer Spieler im Privatspiel", body: `${name?.nick ?? name?.name ?? "Jemand"} ist beigetreten. Teile die Spieler jetzt in die Teams ein.`, url: `/lobby/${match.id}` }, tx, userId);
    return { matchId: match.id, already: false };
  });
}


// ---------------------------------------------------------------------------------------------
// Mietprüfung (AC-9)
// ---------------------------------------------------------------------------------------------
