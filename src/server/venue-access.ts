import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matches, users } from "@/db/schema";
import { venueAccess, venues } from "@/db/schema-finance";
import { matchHallRequests } from "@/db/schema-matchmaking";
import { isPlatformAdmin } from "@/lib/roles";
import { audit } from "./audit";
import { DomainError } from "./teams";
import type { Tx } from "./tx";
import { armConfirmationForNewAccess } from "./tournament-confirm";
import { settleHallCheck } from "./veto";
import { hasVenueAccess, INVITE_VALID_DAYS, isAnonymizedEmail, normalizeEmail, venueAccessHolderIds, venueHasActiveAccess } from "./venue-access-rules";

export { INVITE_VALID_DAYS, normalizeEmail } from "./venue-access-rules";

// Schreiben der Betreiber-Zugänge (Vertrag 011 M1, Entscheide t9 P1 bis P11). Alles in Transaktionen; venues.manager_user_id wird in jedem Pfad mitgeschrieben (Rückfall bis 011 M4).
// Das Eingriffsprotokoll enthält nur IDs und den Grund, nie die E-Mail-Adresse.
// SPERRREIHENFOLGE (einheitlich, gegen Verklemmungen): erst venues (nach id sortiert), dann venue_access, dann matches (nach id sortiert). answerHallRequest sperrt nur das Spiel und liest den Zugang ohne Sperre.

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Zuordnen und Entziehen darf nur Admin 1 (Vertrag 011 AC-7): auch die Funktion prüft es selbst, nicht nur der Wächter der Server-Aktion. */
async function assertOwner(tx: Pick<Tx, "select">, actorId: string): Promise<void> {
  const [a] = await tx.select({ isOwner: users.isOwner }).from(users).where(eq(users.id, actorId));
  if (!a?.isOwner) throw new DomainError("Das darf nur Admin 1.");
}

function cleanReason(reason: string): string {
  const r = reason.trim();
  if (r.length < 3 || r.length > 200) throw new DomainError("Bitte gib einen Grund an (3 bis 200 Zeichen).");
  return r;
}

/**
 * Backlog 291: Welche Hallen hat dieses Konto (aktiver Zugang) und welche Spiele haben dort eine offene Hallenanfrage? Nur lesen, ohne Sperre. Die Konto-Löschung sperrt damit Hallen und diese Spiele
 * VOR der Nutzerzeile (Reihenfolge Halle -> Spiel -> Nutzer wie in answerHallRequest: Spiel -> Nutzer-Schlüssel-Share beim Protokolleintrag), sonst Zyklus gegen die Antwort derselben Person (40P01).
 */
export async function hallenAnfragenDesKontos(tx: Pick<Tx, "select">, userId: string): Promise<{ venueIds: string[]; matchIds: string[] }> {
  const hallen = await tx.select({ venueId: venueAccess.venueId }).from(venueAccess).where(and(eq(venueAccess.userId, userId), sql`${venueAccess.status} <> 'revoked'`));
  const venueIds = [...new Set(hallen.map((h) => h.venueId))].sort();
  if (venueIds.length === 0) return { venueIds, matchIds: [] };
  const offen = await tx.select({ matchId: matchHallRequests.matchId }).from(matchHallRequests).where(and(inArray(matchHallRequests.venueId, venueIds), eq(matchHallRequests.status, "pending")));
  return { venueIds, matchIds: [...new Set(offen.map((o) => o.matchId))].sort() };
}

/** Sperrt Hallen nach id sortiert (immer als Erstes, vor venue_access und matches). */
export async function lockVenues(tx: Tx, venueIds: string[]): Promise<void> {
  const ids = [...new Set(venueIds)].sort();
  if (ids.length) await tx.select({ id: venues.id }).from(venues).where(inArray(venues.id, ids)).orderBy(asc(venues.id)).for("update");
}

/**
 * Offene Anfragen einer Halle ohne Zugang werden „unmanaged“ (keine stille Ablehnung, Entscheid P5); danach läuft die Auswertung weiter.
 * Reihenfolge wie answerHallRequest: ZUERST die Spiele sperren (nach id sortiert), erst dann die Anfragezeilen ändern (sonst Verklemmung mit einer gleichzeitigen Antwort).
 */
async function releasePendingRequests(tx: Tx, venueId: string, now: Date = new Date()): Promise<void> {
  const pending = await tx.select({ matchId: matchHallRequests.matchId }).from(matchHallRequests).where(and(eq(matchHallRequests.venueId, venueId), eq(matchHallRequests.status, "pending")));
  const ids = [...new Set(pending.map((r) => r.matchId))].sort();
  if (ids.length === 0) return;
  const locked = await tx.select().from(matches).where(inArray(matches.id, ids)).orderBy(asc(matches.id)).for("update");
  // Nur die Zeilen der GESPERRTEN Spiele (Backlog 115): eine Anfrage, die zwischen Auswahl und hier neu entsteht, wird nie ohne Spielsperre geändert (sie läuft mit ihrer Frist aus).
  await tx.update(matchHallRequests).set({ status: "unmanaged" }).where(and(eq(matchHallRequests.venueId, venueId), eq(matchHallRequests.status, "pending"), inArray(matchHallRequests.matchId, ids)));
  for (const m of locked) await settleHallCheck(tx, m, now);
}

/** Setzt den offenen (eingeladenen oder aktiven) Zugang einer Halle auf „entzogen“. Gibt die Zeile zurück oder null. */
async function revokeOpen(tx: Tx, venueId: string, now: Date) {
  const rows = await tx
    .update(venueAccess)
    .set({ status: "revoked", revokedAt: now, invitedEmail: null })
    .where(and(eq(venueAccess.venueId, venueId), sql`${venueAccess.status} <> 'revoked'`))
    .returning({ id: venueAccess.id });
  if (rows.length > 0) {
    await tx.update(venues).set({ managerUserId: null }).where(eq(venues.id, venueId));
    await releasePendingRequests(tx, venueId, now);
  }
  return rows; // ALLE entzogenen Zeilen (mehrere Zugänge je Halle): der Aufrufer protokolliert jede ID
}

/** Altfeld `venues.manager_user_id` = „erste Person“ (Entscheid F6): zeigt nach einem Entzug auf den ältesten verbleibenden aktiven Zugang, sonst leer. */
async function fixManager(tx: Tx, venueId: string): Promise<void> {
  const [erste] = await venueAccessHolderIds(venueId, tx); // älteste verbleibende aktive Person (eine Quelle: venue-access-rules)
  await tx.update(venues).set({ managerUserId: erste ?? null }).where(eq(venues.id, venueId));
}

/**
 * Entzieht EINEN Zugang (aktiv oder Einladung). Offene Anfragen der Halle werden erst freigegeben, wenn kein aktiver Zugang mehr bleibt (Vertrag 011 v4, AC-17): Kollegen mit Zugang beantworten sie weiter.
 * Aufrufer sperrt vorher die Halle. Gibt die Zeile zurück oder null (schon entzogen).
 */
async function revokeOne(tx: Tx, venueId: string, accessId: string, now: Date) {
  const [row] = await tx
    .update(venueAccess)
    .set({ status: "revoked", revokedAt: now, invitedEmail: null })
    .where(and(eq(venueAccess.id, accessId), eq(venueAccess.venueId, venueId), sql`${venueAccess.status} <> 'revoked'`))
    .returning({ id: venueAccess.id, userId: venueAccess.userId });
  if (!row) return null;
  await fixManager(tx, venueId);
  if (!(await venueHasActiveAccess(venueId, tx))) await releasePendingRequests(tx, venueId, now);
  return row;
}

/** Obergrenze: Zugänge (aktiv) plus offene Einladungen je Halle (Vertrag 011 v4, Entscheid F4). */
export const MAX_ACCESS_PER_VENUE = 10;
/** Höchstens so viele Einladungen je Person und Stunde (Rate-Limit, gezählt aus dem Eingriffsprotokoll). */
const MAX_INVITES_PER_HOUR = 10;

/**
 * Legt eine Einladung für eine Halle an (Aufrufer: Halle gesperrt, Recht geprüft). Fügt hinzu, ersetzt nie: persönliche Zugänge je Mitarbeiter (Vertrag 011 v4).
 * Abgewiesen: ungültige oder anonymisierte Adresse, Admin- und gesperrtes Konto, Adresse schon eingeladen, Konto hat schon Zugang, Obergrenze erreicht.
 */
const NICHT_EINLADBAR = "Diese Adresse kann nicht eingeladen werden.";
type EinladeErgebnis = { ok: true; accessId: string } | { ok: false; grund: "admin" | "gesperrt" | "doppelt" };

/**
 * Legt eine Einladung an, ohne Ausnahme für die drei Gründe, die ein Konto verraten würden (Admin-Konto, gesperrt, schon Zugang oder eingeladen): der Ablauf ist für alle gleich
 * (Konto nachschlagen, abgelaufene Einladungen bereinigen, zählen, Dublettenprüfung) und entscheidet erst am Ende; der Aufrufer sieht nur "nicht einladbar" und kann den Fehlversuch
 * in DERSELBEN Transaktion protokollieren (nicht zurückgerollt, zählt exakt für das Limit). Formfehler, anonymisierte Adresse und die Obergrenze bleiben Ausnahmen (verraten kein Konto).
 */
async function pruefeUndLegeEinladungAn(tx: Tx, actorId: string, venueId: string, email: string): Promise<EinladeErgebnis> {
  const mail = normalizeEmail(email);
  if (mail.length > 254 || !EMAIL.test(mail)) throw new DomainError("Bitte gib eine gültige E-Mail-Adresse an.");
  if (isAnonymizedEmail(mail)) throw new DomainError("Diese Adresse kann nicht zugeordnet werden.");
  const [u] = await tx.select({ id: users.id, role: users.role, bannedAt: users.bannedAt }).from(users).where(eq(users.email, mail));
  // Abgelaufene Einladungen (älter als INVITE_VALID_DAYS) blockieren weder die Obergrenze noch eine neue Einladung derselben Adresse: sie werden hier entzogen, die Adresse geleert
  await tx
    .update(venueAccess)
    .set({ status: "revoked", revokedAt: new Date(), invitedEmail: null })
    .where(and(eq(venueAccess.venueId, venueId), eq(venueAccess.status, "invited"), sql`${venueAccess.invitedAt} <= now() - make_interval(days => ${INVITE_VALID_DAYS})`));
  const [offen] = await tx.select({ n: sql<number>`count(*)::int` }).from(venueAccess).where(and(eq(venueAccess.venueId, venueId), sql`${venueAccess.status} <> 'revoked'`));
  if ((offen?.n ?? 0) >= MAX_ACCESS_PER_VENUE) throw new DomainError(`Eine Halle kann höchstens ${MAX_ACCESS_PER_VENUE} Zugänge und Einladungen haben.`);
  const gleiche = u ? sql`(${venueAccess.userId} = ${u.id} or lower(${venueAccess.invitedEmail}) = ${mail})` : sql`lower(${venueAccess.invitedEmail}) = ${mail}`;
  const [dup] = await tx.select({ id: venueAccess.id }).from(venueAccess).where(and(eq(venueAccess.venueId, venueId), sql`${venueAccess.status} <> 'revoked'`, gleiche)).limit(1);
  if (isPlatformAdmin(u)) return { ok: false, grund: "admin" };
  if (u?.bannedAt) return { ok: false, grund: "gesperrt" };
  if (dup) return { ok: false, grund: "doppelt" };
  const [row] = await tx.insert(venueAccess).values({ venueId, invitedEmail: mail, status: "invited", invitedAt: new Date(), assignedBy: actorId }).returning({ id: venueAccess.id });
  return { ok: true, accessId: row.id };
}

const GRUND_TEXT = {
  admin: "Ein Admin-Konto kann keine Halle betreiben.",
  gesperrt: "Dieses Konto ist gesperrt.",
  doppelt: "Diese Person hat schon Zugang oder ist schon eingeladen.",
} as const;

/** Admin 1 gibt eine Google-E-Mail für eine Halle frei (keine Mail-Zustellung, Entscheid P1). Die Einladung kommt zu den bestehenden Zugängen hinzu (Vertrag 011 v4). Der Zugang wird erst beim nächsten verifizierten Google-Login aktiv (P10). */
export async function inviteVenueManager(actorId: string, venueId: string, email: string, reason: string): Promise<{ accessId: string }> {
  const why = cleanReason(reason);
  return db.transaction(async (tx) => {
    await assertOwner(tx, actorId);
    const [v] = await tx.select({ id: venues.id }).from(venues).where(eq(venues.id, venueId)).for("update");
    if (!v) throw new DomainError("Halle nicht gefunden.");
    const r = await pruefeUndLegeEinladungAn(tx, actorId, venueId, email);
    if (!r.ok) throw new DomainError(GRUND_TEXT[r.grund]); // Admin 1 bekommt die genauen Gründe
    await audit(actorId, "venue.access.invite", "venue", venueId, { after: { accessId: r.accessId, reason: why } }, tx);
    return { accessId: r.accessId };
  });
}

const NO_ACCESS = "Dafür fehlt dir der Zugang zu dieser Halle.";

/**
 * Einladen durch die Halle selbst (Vertrag 011 v4, AC-17/18, Entscheid F1): jede Person mit aktivem Zugang lädt einen Mitarbeiter per Google-E-Mail ein. Die Prüfung steht in der Transaktion
 * (Halle gesperrt, dann Zugang des Aufrufers aus der Datenbank); fremde und unbekannte Halle geben dieselbe Meldung. Rate-Limit je Person (aus dem Eingriffsprotokoll, unter einer Sperre je Person),
 * Eingriffsprotokoll nur mit IDs, nie mit der Adresse.
 */
export async function inviteColleague(actorId: string, venueId: string, email: string): Promise<{ accessId: string }> {
  const r = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"venue-invite:" + actorId}))`);
    await lockVenues(tx, [venueId]);
    if (!(await hasVenueAccess(venueId, actorId, tx))) throw new DomainError(NO_ACCESS);
    const [z] = await tx.select({ n: sql<number>`count(*)::int` }).from(auditLog).where(and(eq(auditLog.actorId, actorId), inArray(auditLog.action, ["venue.access.invite", "venue.access.invite_failed"]), sql`${auditLog.at} > now() - interval '1 hour'`));
    if ((z?.n ?? 0) >= MAX_INVITES_PER_HOUR) throw new DomainError("Du hast gerade viele Einladungen verschickt. Bitte versuche es später noch einmal.");
    const e = await pruefeUndLegeEinladungAn(tx, actorId, venueId, email);
    // Fehlversuch (nicht einladbar) wird in DERSELBEN Transaktion protokolliert und committet (kein Rollback): unter der Sperre je Person zählt das Limit damit auch bei gleichzeitigen Versuchen exakt. Nur IDs, nie die Adresse.
    if (e.ok) await audit(actorId, "venue.access.invite", "venue", venueId, { after: { accessId: e.accessId, by: "hall" } }, tx);
    else await audit(actorId, "venue.access.invite_failed", "venue", venueId, { after: { by: "hall" } }, tx);
    return e;
  });
  if (!r.ok) throw new DomainError(NICHT_EINLADBAR); // neutral: keine Auskunft über Konto, Rolle, Sperre oder bestehenden Zugang
  return { accessId: r.accessId };
}

/**
 * Entfernen eines Mitarbeiters oder einer offenen Einladung durch die Halle (Entscheid F1/F3): wirkt sofort, die übrigen Zugänge und offene Anfragen bleiben unberührt.
 * Die letzte Person mit aktivem Zugang kann sich nicht selbst entfernen (sonst stünde die Halle ohne Zugang da; Admin 1 kann es über die Admin-Seite).
 */
export async function removeColleague(actorId: string, venueId: string, accessId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lockVenues(tx, [venueId]);
    if (!(await hasVenueAccess(venueId, actorId, tx))) throw new DomainError(NO_ACCESS);
    const [row] = await tx.select({ id: venueAccess.id, userId: venueAccess.userId, status: venueAccess.status }).from(venueAccess).where(and(eq(venueAccess.id, accessId), eq(venueAccess.venueId, venueId)));
    if (!row || row.status === "revoked") throw new DomainError("Dieser Zugang ist schon entfernt.");
    if (row.userId === actorId) {
      if ((await venueAccessHolderIds(venueId, tx)).length <= 1) throw new DomainError("Du bist die letzte Person mit Zugang zu dieser Halle. Bitte wende dich an Socaz, bevor du dich entfernst.");
    }
    const done = await revokeOne(tx, venueId, accessId, new Date());
    if (done) await audit(actorId, "venue.access.revoke", "venue", venueId, { before: { accessId }, after: { reason: row.userId === actorId ? "Selbst entfernt" : "Durch Mitarbeiter entfernt" } }, tx);
  });
}

export type ColleagueRow = { id: string; kind: "active" | "invited"; name: string | null; invitedEmail: string | null; isMe: boolean };

/** Die Zugänge der eigenen Halle für die Seite „Mitarbeiter“ (nur mit eigenem aktiven Zugang; sonst leer). Die Adresse einer offenen Einladung sehen nur Personen dieser Halle. */
export async function listColleagues(userId: string, venueId: string): Promise<ColleagueRow[]> {
  if (!(await hasVenueAccess(venueId, userId))) return [];
  const rows = await db
    .select({ id: venueAccess.id, status: venueAccess.status, userId: venueAccess.userId, name: users.name, invitedEmail: venueAccess.invitedEmail })
    .from(venueAccess)
    .leftJoin(users, eq(users.id, venueAccess.userId))
    .where(and(eq(venueAccess.venueId, venueId), sql`${venueAccess.status} <> 'revoked'`))
    .orderBy(asc(venueAccess.invitedAt), asc(venueAccess.id));
  return rows.map((r) => ({ id: r.id, kind: r.status === "invited" ? "invited" : "active", name: r.name, invitedEmail: r.status === "invited" ? r.invitedEmail : null, isMe: r.userId === userId }));
}

/** Admin 1 entzieht EINEN Zugang oder eine Einladung (Admin-Seite, mehrere Zugänge je Halle). */
export async function revokeVenueAccessEntry(actorId: string, venueId: string, accessId: string, reason: string): Promise<boolean> {
  const why = cleanReason(reason);
  return db.transaction(async (tx) => {
    await assertOwner(tx, actorId);
    const [v] = await tx.select({ id: venues.id }).from(venues).where(eq(venues.id, venueId)).for("update");
    if (!v) throw new DomainError("Halle nicht gefunden.");
    const done = await revokeOne(tx, venueId, accessId, new Date());
    if (done) await audit(actorId, "venue.access.revoke", "venue", venueId, { before: { accessId }, after: { reason: why } }, tx);
    return Boolean(done);
  });
}

/** Entzieht den Zugang einer Halle (auch eine noch nicht eingelöste Einladung): wirkt sofort, Historie bleibt. */
export async function revokeVenueAccess(actorId: string, venueId: string, reason: string): Promise<boolean> {
  const why = cleanReason(reason);
  return db.transaction(async (tx) => {
    await assertOwner(tx, actorId);
    const [v] = await tx.select({ id: venues.id }).from(venues).where(eq(venues.id, venueId)).for("update");
    if (!v) throw new DomainError("Halle nicht gefunden.");
    const alle = await revokeOpen(tx, venueId, new Date());
    if (alle.length > 0) await audit(actorId, "venue.access.revoke", "venue", venueId, { before: { accessId: alle[0].id, accessIds: alle.map((r) => r.id) }, after: { reason: why } }, tx);
    return alle.length > 0;
  });
}

/**
 * Konto-Löschung: alle Zugänge dieses Kontos UND noch offene Einladungen an die Adresse dieses Kontos werden entzogen, die E-Mail geleert (Datenschutz: die Adresse darf nach der
 * Anonymisierung nirgends stehen bleiben); offene Anfragen der Hallen werden „unmanaged“. Aufruf VOR der Anonymisierung der Kontoadresse.
 */
export async function revokeAccessOfUser(tx: Tx, userId: string, now: Date = new Date()): Promise<void> {
  const [me] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId));
  const mail = me ? normalizeEmail(me.email) : "";
  const mine = sql`(${venueAccess.userId} = ${userId} or (${venueAccess.status} = 'invited' and lower(${venueAccess.invitedEmail}) = ${mail}))`;
  const candidates = await tx.select({ venueId: venueAccess.venueId }).from(venueAccess).where(and(mine, sql`${venueAccess.status} <> 'revoked'`));
  await lockVenues(tx, candidates.map((c) => c.venueId));
  const rows = await tx
    .update(venueAccess)
    .set({ status: "revoked", revokedAt: now, invitedEmail: null })
    .where(and(mine, sql`${venueAccess.status} <> 'revoked'`))
    .returning({ venueId: venueAccess.venueId, id: venueAccess.id });
  for (const r of rows.sort((x, y) => x.venueId.localeCompare(y.venueId))) {
    await fixManager(tx, r.venueId);
    if (!(await venueHasActiveAccess(r.venueId, tx))) await releasePendingRequests(tx, r.venueId, now); // Kollegen mit Zugang beantworten die Anfragen weiter
    await audit(userId, "venue.access.revoke", "venue", r.venueId, { before: { accessId: r.id }, after: { reason: "Konto gelöscht" } }, tx);
  }
}

/**
 * Einlösen beim Login: ein einziges bedingtes UPDATE über alle offenen Einladungen dieser E-Mail (Mehr-Hallen-Einladung, die Halle ist im Login unbekannt).
 * Nur Google mit verifizierter E-Mail (nie der Dev-Login), E-Mail exakt (klein, getrimmt), Einladung höchstens 14 Tage alt, Konto nicht gesperrt und kein Admin-Konto:
 * die Prüfung steht im selben Statement. Parallele Logins lösen jede Zeile höchstens einmal ein. Danach hängt der Zugang an user_id, die E-Mail löst nie wieder auf.
 */
export async function redeemVenueInvites(input: { userId: string; email: string; provider: string; emailVerified: boolean | undefined }): Promise<number> {
  if (input.provider !== "google" || input.emailVerified !== true) return 0;
  const mail = normalizeEmail(input.email);
  if (!mail || isAnonymizedEmail(mail)) return 0;
  return db.transaction(async (tx) => {
    // erst die Hallen der offenen Einladungen sperren (sortiert), dann das UPDATE: gleiche Reihenfolge wie Einladen/Entziehen
    const open = await tx.select({ venueId: venueAccess.venueId }).from(venueAccess).where(and(eq(venueAccess.status, "invited"), sql`lower(${venueAccess.invitedEmail}) = ${mail}`));
    if (open.length === 0) return 0;
    await lockVenues(tx, open.map((o) => o.venueId));
    const res = await tx.execute<{ id: string; venue_id: string }>(sql`
      update venue_access set user_id = ${input.userId}, status = 'active', assigned_at = now()
      where status = 'invited' and user_id is null and lower(invited_email) = ${mail}
        and invited_at > now() - make_interval(days => ${INVITE_VALID_DAYS})
        and exists (select 1 from users u where u.id = ${input.userId} and lower(u.email) = ${mail} and u.banned_at is null and u.role <> 'admin')
      returning id, venue_id`);
    const rows = res.rows;
    if (rows.length === 0) return 0;
    await tx.update(venues).set({ managerUserId: input.userId }).where(and(inArray(venues.id, rows.map((r) => r.venue_id)), sql`${venues.managerUserId} is null`));
    for (const r of rows) await audit(input.userId, "venue.access.redeem", "venue", r.venue_id, { after: { accessId: r.id } }, tx);
    // 012 M5-7b (Entscheid t2q, Plan 19.14): ein Turnier dieser Halle in payment ohne Zusage bekommt "Zusage noetig"; gleiche Transaktion, nach den Hallensperren
    await armConfirmationForNewAccess(tx, [...new Set(rows.map((r) => r.venue_id))]);
    return rows.length;
  });
}

export type VenueAccessRow = { id: string; name: string | null; venueId: string; status: "invited" | "active" | "revoked"; invitedAt: Date; assignedAt: Date | null; hasAccount: boolean; invitedEmail: string | null };

/** Übersicht der Zugänge für den Admin. Die E-Mail-Adresse liefert die Abfrage nur an Admin 1 (Entscheid P7), nie an Admin 2 oder Betreiber. */
export async function listVenueAccess(viewer: { isOwner: boolean }): Promise<VenueAccessRow[]> {
  const rows = await db
    .select({ id: venueAccess.id, name: users.name, venueId: venueAccess.venueId, status: venueAccess.status, invitedAt: venueAccess.invitedAt, assignedAt: venueAccess.assignedAt, userId: venueAccess.userId, invitedEmail: venueAccess.invitedEmail })
    .from(venueAccess)
    .leftJoin(users, eq(users.id, venueAccess.userId))
    .where(sql`${venueAccess.status} <> 'revoked'`)
    .orderBy(asc(venueAccess.venueId));
  return rows.map((r) => ({ id: r.id, name: r.name, venueId: r.venueId, status: r.status, invitedAt: r.invitedAt, assignedAt: r.assignedAt, hasAccount: r.userId !== null, invitedEmail: viewer.isOwner ? r.invitedEmail : null }));
}

/** Aufbewahrung der Adresse einer abgelaufenen Einladung (Entscheid t9 R1): 30 Tage nach Ablauf (Einladung gilt 14 Tage), also 44 Tage nach dem Einladen. */
export const INVITE_ADDRESS_RETENTION_DAYS = 30;

/**
 * Job: Einladungen, die seit mehr als INVITE_VALID_DAYS + INVITE_ADDRESS_RETENTION_DAYS Tagen offen sind, werden `revoked`, die Adresse wird geleert (Datenminimierung, R1).
 * (Ein Entzug oder Rückzug leert die Adresse schon sofort, die Konto-Löschung ebenso.) Sperrreihenfolge wie überall: erst die Hallen (SKIP LOCKED: zwei Läufe tun nie dasselbe,
 * eine gerade bearbeitete Halle kommt im nächsten Lauf dran), dann venue_access. Idempotent; das Eingriffsprotokoll enthält nur IDs und den Grund, nie die Adresse.
 */
export async function expireVenueInvites(now: Date = new Date(), limit = 100): Promise<number> {
  const cutoff = new Date(now.getTime() - (INVITE_VALID_DAYS + INVITE_ADDRESS_RETENTION_DAYS) * 86_400_000);
  return db.transaction(async (tx) => {
    const due = await tx
      .select({ venueId: venueAccess.venueId })
      .from(venueAccess)
      .where(and(eq(venueAccess.status, "invited"), sql`${venueAccess.invitedAt} < ${cutoff}`))
      .orderBy(asc(venueAccess.venueId))
      .limit(limit);
    if (due.length === 0) return 0;
    const locked = await tx
      .select({ id: venues.id })
      .from(venues)
      .where(inArray(venues.id, [...new Set(due.map((d) => d.venueId))]))
      .orderBy(asc(venues.id))
      .for("update", { skipLocked: true });
    if (locked.length === 0) return 0;
    // invited_at-Bedingung auch im UPDATE: Verteidigungsschicht gegen eine Neu-Einladung, die zwischen Auswahl und Sperre eintrifft (nur per Rennen testbar)
    const rows = await tx
      .update(venueAccess)
      .set({ status: "revoked", revokedAt: now, invitedEmail: null })
      .where(and(inArray(venueAccess.venueId, locked.map((l) => l.id)), eq(venueAccess.status, "invited"), sql`${venueAccess.invitedAt} < ${cutoff}`))
      .returning({ id: venueAccess.id, venueId: venueAccess.venueId });
    for (const r of rows.sort((a, b) => a.venueId.localeCompare(b.venueId))) {
      await audit(null, "venue.access.expire", "venue", r.venueId, { before: { accessId: r.id }, after: { reason: "Einladung abgelaufen, Adresse nach Aufbewahrungsfrist geleert" } }, tx);
    }
    return rows.length;
  });
}
