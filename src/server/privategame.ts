import { randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, teams, users } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { gameInvites } from "@/db/schema-matchmaking";
import { DEFAULT_LOCALE, translate, type Locale } from "@/lib/i18n";
import { kennung } from "@/lib/kennung";
import { DEFAULT_PRIVATE_PLAYERS, MAX_PRIVATE_PLAYERS, MIN_PRIVATE_PLAYERS, mindestJeTeam } from "@/lib/lobby-rules";
import { hatBuchbareHalle } from "@/lib/spielort";
import { parseEuro } from "@/lib/money";
import { turnierOnlyOn } from "@/lib/turnier-only";
import { audit } from "./audit";
import { assertMinLead, assertMinLeadHalle } from "./min-lead";
import { notifyUsers } from "./notifications";
import { teamZuKleinMeldung } from "./team-pflicht";
import { startHallCheck } from "./veto";
import { venueHasActiveAccess } from "./venue-access-rules";
import { joinClosed, PRIVATE_LIST_LOCK_HOURS } from "./wallet";
import { DomainError } from "./teams";

/**
 * Welches Team legt das Privatspiel an? Das gewählte; ohne Wahl das einzige Team, dessen Captain die Person ist. Ohne Captain-Team die Meldung mit den zwei Wegen
 * (weiche Sperre an der Eintrittsstelle, Entscheid t2q: nie Anmeldung oder Browsen sperren); bei mehreren die Aufforderung zu wählen.
 */
export async function privatspielTeamWaehlen(userId: string, gewaehlt: string | null): Promise<string> {
  if (gewaehlt) return gewaehlt;
  const rows = await db
    .select({ id: teams.id })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.userId, userId), eq(teamMembers.role, "admin"), eq(teams.kind, "team"), isNull(teams.archivedAt)));
  if (rows.length === 1) return rows[0].id;
  throw new DomainError(translate(DEFAULT_LOCALE, rows.length === 0 ? "team.privat.keinTeam" : "team.privat.teamWaehlen"));
}

/** Die Teams, für die die Person ein Privatspiel anlegen kann (sie ist Captain), mit der Zahl der Mitglieder: für die Teamwahl und den Stand "n von N" im Formular. */
export async function privatspielTeamsFuer(userId: string): Promise<{ id: string; name: string; mitglieder: number }[]> {
  return db
    .select({ id: teams.id, name: teams.name, mitglieder: sql<number>`(select count(*)::int from team_members m where m.team_id = ${teams.id})` })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.userId, userId), eq(teamMembers.role, "admin"), eq(teams.kind, "team"), isNull(teams.archivedAt)))
    .orderBy(teams.name);
}

/** Name des Platzhalter-Teams, solange der Gegner-Captain noch nicht angenommen hat. */
export const PLATZHALTER_NAME = "Gegner noch nicht dabei"; // Erstnutzer B4 Befund 4: „Team gegen Gegner offen“ klang nach öffentlicher Suche (und „Gegner gesucht“ steht schon für die öffentliche Suche in der Liste); ältere Spiele tragen noch „Gegner offen“ und laufen aus

export type PrivateGameInput = {
  /** Das echte Team des Captains, das das Spiel anlegt (Team-Pflicht: Privatspiele laufen zwischen zwei Teams). */
  teamId: string;
  city: string;
  venueText: string;
  /** Freiwillig (Vertrag 011 AC-16): eine freigegebene Halle der Plattform; ohne Angabe gilt der Freitext wie bisher. */
  venueId?: string | null;
  locale?: Locale;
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
  if (!isUuid(input.teamId)) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.teamWaehlen"));
  const maxPlayers = input.maxPlayers ?? DEFAULT_PRIVATE_PLAYERS;
  if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PRIVATE_PLAYERS || maxPlayers > MAX_PRIVATE_PLAYERS || maxPlayers % 2 !== 0) {
    throw new DomainError(`Die Spielerzahl muss gerade sein, zwischen ${MIN_PRIVATE_PLAYERS} und ${MAX_PRIVATE_PLAYERS}.`);
  }
  if (![60, 90].includes(input.durationMin)) throw new DomainError("Ein Spiel dauert 60 oder 90 Minuten.");
  assertMinLead(input.startsAt); // zentraler Mindestvorlauf (1 Stunde)
  const venue = input.venueText.trim().slice(0, 120);
  if (!venue && !input.venueId) throw new DomainError(translate(input.locale ?? DEFAULT_LOCALE, "spielort.waehleHalle"));
  const rent = input.rentCents;
  if (rent === null || rent === undefined) throw new DomainError(RENT_ERROR);
  if (!Number.isInteger(rent) || rent < 0 || rent > MAX_RENT_CENTS) throw new DomainError("Die Hallenmiete liegt zwischen 0 und 1.000 Euro.");

  return db.transaction(async (tx) => {
    const [u] = await tx.select({ id: users.id, banned: users.bannedAt }).from(users).where(eq(users.id, userId));
    if (!u || u.banned) throw new DomainError("Dein Konto kann kein Spiel anlegen.");
    // Team-Pflicht (Entscheid t2q): das Spiel legt ein Captain für sein echtes, VOLLSTÄNDIGES Team an (Mindestzahl nach Spielformat, wie beim Bestätigen)
    const [team] = await tx.select().from(teams).where(eq(teams.id, input.teamId)).for("share"); // Mitglieder können während des Anlegens nicht gehen
    if (!team || team.archivedAt || team.kind !== "team") throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.teamWaehlen"));
    const [captain] = await tx.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")));
    if (!captain) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.nurCaptain"));
    const mindest = mindestJeTeam({ kind: "private", maxPlayers });
    const [{ ist }] = await tx.select({ ist: count() }).from(teamMembers).where(eq(teamMembers.teamId, team.id));
    if (ist < mindest) throw new DomainError(teamZuKleinMeldung(ist, mindest));
    // Gewählte Halle der Plattform: nur freigegebene und aktive; mit Zugang gilt der Mindestvorlauf von 2 Stunden (AC-16), die Halle muss zusagen
    let hall: { id: string; name: string } | null = null;
    let hallMitZugang = false;
    if (input.venueId) {
      const [zeile] = await tx.select({ id: venues.id, name: venues.name, active: venues.active, approvalStatus: venues.approvalStatus }).from(venues).where(eq(venues.id, input.venueId));
      if (!zeile || !hatBuchbareHalle(zeile)) throw new DomainError("Diese Halle gibt es nicht oder sie ist nicht freigegeben.");
      hall = { id: zeile.id, name: zeile.name };
      hallMitZugang = await venueHasActiveAccess(hall.id, tx);
      if (hallMitZugang) assertMinLeadHalle(input.startsAt);
    }
    const suffix = randomBytes(4).toString("hex");
    // Platzhalter für den Gegner: ein Spiel-Team ohne Mitglieder, ohne Statistik, nie in Listen, Suche, Ranglisten, Sitemap oder Export (kind "private"); matches.away_team_id ist NOT NULL.
    // Es verschwindet, sobald der Gegner-Captain annimmt (acceptPrivateInvite) und ist bis dahin nur als "Gegner noch nicht dabei" (ältere Spiele: "Gegner offen") im Spiel zu sehen.
    const [platzhalter] = await tx
      .insert(teams)
      .values({ name: PLATZHALTER_NAME, slug: `privat-${suffix}-gegner`, city: input.city, createdBy: userId, kind: "private" as const })
      .returning({ id: teams.id });
    const [match] = await tx
      .insert(matches)
      .values({
        kind: "private",
        visibility: "private",
        homeTeamId: team.id,
        awayTeamId: platzhalter.id,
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
    await tx.insert(matchParticipants).values({ matchId: match.id, userId, teamId: team.id }); // der Captain spielt im echten Team mit
    const token = randomBytes(16).toString("base64url");
    await tx.insert(gameInvites).values({ token, matchId: match.id, createdBy: userId, expiresAt: new Date(input.startsAt.getTime() + INVITE_DAYS_AFTER_START * 86_400_000) });
    await audit(userId, "private.create", "match", match.id, { after: { maxPlayers, teamId: team.id, startsAt: input.startsAt, ...(hall ? { venueId: hall.id } : {}) } }, tx);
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
  // Neues Spiel (Team-Pflicht): das Heim-Team ist ein echtes Team und der Gegner ein Platzhalter; der Link geht an den Captain des Gegners. Altspiel: Einzelspieler per Link.
  const [teamsDesSpiels] = await db
    .select({ heim: teams.name, heimKind: teams.kind, heimSlug: teams.slug })
    .from(matches)
    .innerJoin(teams, eq(teams.id, matches.homeTeamId))
    .where(eq(matches.id, row.matchId));
  const [gast] = await db.select({ kind: teams.kind }).from(matches).innerJoin(teams, eq(teams.id, matches.awayTeamId)).where(eq(matches.id, row.matchId));
  const art = teamsDesSpiels?.heimKind === "team" ? (gast?.kind === "private" ? ("gegnerOffen" as const) : ("gegnerDa" as const)) : ("alt" as const);
  return { status: "valid" as const, game: row, players, art, heimTeam: art === "alt" ? null : (teamsDesSpiels?.heim ?? null) };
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
    // Team-Pflicht: nur ALTSPIELE (Heim-Team ist ein Wegwerf-Team) nehmen Einzelspieler per Link auf; ein neues Spiel läuft zwischen zwei echten Teams (acceptPrivateInvite)
    if (!(await istAltPrivatspiel(tx, match))) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.nurTeams"));
    // Der Link wurde vielleicht zurückgezogen, während wir auf die Sperre gewartet haben: nach der Sperre noch einmal prüfen
    const [stillValid] = await tx.select({ token: gameInvites.token }).from(gameInvites).where(eq(gameInvites.token, token));
    if (!stillValid) throw new DomainError("Dieser Einladungslink ist ungültig.");
    if (match.status === "cancelled") throw new DomainError("Dieses Spiel wurde abgesagt.");
    if (match.status !== "lobby" && match.status !== "confirmed") throw new DomainError("Dieses Spiel ist schon vorbei.");
    const [existing] = await tx.select({ userId: matchParticipants.userId }).from(matchParticipants).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, userId)));
    if (existing) return { matchId: match.id, already: true };
    if (await joinClosed(tx, match, new Date())) throw new DomainError(`Die Teilnehmerliste ist gesperrt (ab ${PRIVATE_LIST_LOCK_HOURS} Stunden vor Anstoß oder nach der Buchung): Niemand kann mehr beitreten. Ersatz regelt ihr selbst.`);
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

/** Altspiel = angelegt vor der Team-Pflicht: das Heim-Team ist ein Wegwerf-Team (kind "private"). Nur Altspiele nehmen Einzelspieler per Link auf, teilen Spieler auf Rot und Blau ein
 *  und lassen EINEN Veranstalter für beide Seiten bestätigen. Neue Spiele haben ein echtes Heim-Team. */
export async function istAltPrivatspiel(exec: Pick<typeof db, "select">, match: { kind: string; homeTeamId: string }): Promise<boolean> {
  if (match.kind !== "private") return false;
  const [heim] = await exec.select({ kind: teams.kind }).from(teams).where(eq(teams.id, match.homeTeamId));
  return heim?.kind === "private";
}

/**
 * Der Captain des Gegners nimmt ein Privatspiel mit seinem vollständigen Team an (Team-Pflicht, Entscheid t2q): Der Einladungslink geht an Captains, nicht an Einzelspieler.
 * Prüft Link (ungültig, abgelaufen, benutzt, aufgelöst: EINE Meldung, kein Orakel), Captain-Rolle, anderes Team als das Heim-Team und Vollständigkeit nach Spielformat
 * (mindestJeTeam); setzt dann awayTeamId auf das echte Team (UPDATE), löscht das Platzhalter-Team und verbraucht alle Links des Spiels. Das Spiel ist zuerst gesperrt, die
 * Teamzeile nur ohne Warten (Spiel vor Team, siehe teamZeileSperrenOhneWarten). Geld, Miete und Hallen-Anfrage bleiben unberührt (sie hängen am Spiel, nicht am Gegner).
 */
export async function acceptPrivateInvite(userId: string, token: string, eingabeTeamId: string): Promise<{ matchId: string }> {
  if (turnierOnlyOn()) await (await import("./turnier-only")).assertBereichOffen();
  const ungueltig = () => new DomainError(translate(DEFAULT_LOCALE, "team.privat.linkUngueltig"));
  const teamId = kennung(eingabeTeamId); // Eingabe-Kennung in der Schreibweise der Datenbank (Backlog 461)
  if (!teamId) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.teamWaehlen"));
  const { teamZeileSperrenOhneWarten, teamMitgliederZahl } = await import("./team-pflicht");
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(gameInvites).where(eq(gameInvites.token, token));
    if (!inv || inv.expiresAt.getTime() < Date.now()) throw ungueltig();
    const [match] = await tx.select().from(matches).where(eq(matches.id, inv.matchId)).for("update");
    if (!match || match.kind !== "private" || match.status !== "lobby" || match.startsAt.getTime() <= Date.now()) throw ungueltig();
    // der Link kann zurückgezogen oder schon benutzt worden sein, während wir auf die Spielsperre gewartet haben
    const [nochDa] = await tx.select({ token: gameInvites.token }).from(gameInvites).where(eq(gameInvites.token, token));
    if (!nochDa) throw ungueltig();
    const [heim] = await tx.select({ kind: teams.kind, archivedAt: teams.archivedAt }).from(teams).where(eq(teams.id, match.homeTeamId));
    const [gast] = await tx.select({ id: teams.id, kind: teams.kind }).from(teams).where(eq(teams.id, match.awayTeamId));
    if (!heim || heim.kind !== "team" || heim.archivedAt || !gast || gast.kind !== "private") throw ungueltig(); // Altspiel, aufgelöstes Heim-Team oder schon ein Gegner
    if (teamId === match.homeTeamId) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.dasselbeTeam"));
    // Der Veranstalter und jeder Captain des Heim-Teams nimmt das eigene Spiel nie mit einem zweiten eigenen Team an (das wäre ein Spiel gegen sich selbst)
    const [heimCaptain] = await tx.select({ userId: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, match.homeTeamId), eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")));
    if (heimCaptain || inv.createdBy === userId) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.eigenesSpiel"));
    const [captain] = await tx.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")));
    if (!captain) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.nurCaptainAnnehmen"));
    const team = await teamZeileSperrenOhneWarten(tx, teamId);
    if (!team || team === "besetzt") throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.teamWaehlen"));
    const [tk] = await tx.select({ kind: teams.kind }).from(teams).where(eq(teams.id, teamId));
    if (tk?.kind !== "team") throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.teamWaehlen"));
    const mindest = mindestJeTeam(match);
    const ist = await teamMitgliederZahl(teamId, tx);
    if (ist < mindest) throw new DomainError(teamZuKleinMeldung(ist, mindest));

    await tx.update(matches).set({ awayTeamId: teamId }).where(eq(matches.id, match.id));
    await tx.delete(gameInvites).where(eq(gameInvites.matchId, match.id)); // der Link ist verbraucht, es gibt nie zwei Gegner
    // Der Platzhalter hat seine Aufgabe erfüllt. Verweist noch etwas auf ihn (Teilnehmer, Ereignisse), bricht die Annahme mit einer Meldung ab (der ganze Vorgang wird zurückgerollt)
    const [verwendet] = await tx.select({ n: count() }).from(matchParticipants).where(eq(matchParticipants.teamId, gast.id));
    if (verwendet.n > 0) throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.nichtAnnehmbar"));
    try {
      await tx.transaction(async (sp) => {
        await sp.delete(teams).where(eq(teams.id, gast.id));
      });
    } catch (e) {
      if ((e as { code?: string })?.code === "23503" || (e as { cause?: { code?: string } })?.cause?.code === "23503") throw new DomainError(translate(DEFAULT_LOCALE, "team.privat.nichtAnnehmbar"));
      throw e;
    }
    await audit(userId, "private.accept", "match", match.id, { after: { teamId } }, tx);
    await notifyUsers(
      (await tx.select({ id: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, match.homeTeamId), eq(teamMembers.role, "admin")))).map((r) => r.id),
      { type: "match.found", title: translate(DEFAULT_LOCALE, "team.privat.angenommen.title"), body: translate(DEFAULT_LOCALE, "team.privat.angenommen.body", { team: team.name, nummer: match.number }), url: `/lobby/${match.id}` },
      tx,
      userId,
    );
    return { matchId: match.id };
  });
}
