import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { istHallenSeite, offenesZiel } from "@/lib/benachrichtigungs-ziel";
import { turnierOnlyOn } from "@/lib/turnier-only";
import { accessHolders } from "./venue-access-rules";
import { connection } from "next/server";
import { db } from "@/db";
import {
  deliveryLog,
  matchParticipants,
  matches,
  notificationPrefs,
  notifications,
  pushSubscriptions,
  teamMembers,
  users,
} from "@/db/schema";
import { emailsFor, isOptionalType, type NotificationType } from "@/lib/notification-types";
import { safeInternalPath } from "@/lib/safe-path";
import { sendEmail } from "./providers/email";
import { sendPush } from "./providers/push";
import { erlaubtePushAdresse } from "@/lib/push-adresse";

type Exec = Pick<typeof db, "insert" | "select">;

/** `url`: nur ein interner Pfad (safeInternalPath); alles andere wird beim Speichern verworfen (Backlog 3: Push/E-Mail setzen den Pfad hinter die eigene Adresse, "@evil.example" würde sonst den Host ersetzen). */
export type NotificationInput = { type: NotificationType; title: string; body: string; url?: string };

// ---------------------------------------------------------------------------------------------
// Empfänger
// ---------------------------------------------------------------------------------------------

export async function teamAdminIds(exec: Exec, teamId: string): Promise<string[]> {
  const rows = await exec
    .select({ id: teamMembers.userId })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.role, "admin")));
  return rows.map((r) => r.id);
}

export async function matchParticipantIds(exec: Exec, matchId: string): Promise<string[]> {
  const rows = await exec.select({ id: matchParticipants.userId }).from(matchParticipants).where(eq(matchParticipants.matchId, matchId));
  return rows.map((r) => r.id);
}

/** Admins beider Teams eines Spiels. */
export async function matchAdminIds(exec: Exec, matchId: string): Promise<string[]> {
  const [m] = await exec.select({ home: matches.homeTeamId, away: matches.awayTeamId }).from(matches).where(eq(matches.id, matchId));
  if (!m) return [];
  return [...(await teamAdminIds(exec, m.home)), ...(await teamAdminIds(exec, m.away))];
}

export async function platformAdminIds(exec: Exec): Promise<string[]> {
  const rows = await exec.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), isNull(users.bannedAt)));
  return rows.map((r) => r.id);
}

// ---------------------------------------------------------------------------------------------
// Anlegen (Outbox: gespeichert in derselben Transaktion, zugestellt vom Job)
// ---------------------------------------------------------------------------------------------

export async function notifyUsers(userIds: string[], input: NotificationInput, exec: Exec = db, exceptUserId?: string | null) {
  const ids = [...new Set(userIds)].filter((id) => id && id !== exceptUserId);
  if (ids.length === 0) return 0;

  let targets = ids;
  if (isOptionalType(input.type)) {
    const prefs = await exec.select().from(notificationPrefs).where(inArray(notificationPrefs.userId, ids));
    const off = new Set(prefs.filter((p) => p.disabledTypes.includes(input.type)).map((p) => p.userId));
    targets = ids.filter((id) => !off.has(id));
  }
  if (targets.length === 0) return 0;

  const url = safeInternalPath(input.url, null);
  const halle = await mitHallenzugang([url], exec);
  await exec.insert(notifications).values(targets.map((userId) => ({ userId, type: input.type, title: input.title, body: input.body, url: offenesZiel(url, process.env, { hallenzugang: halle.has(userId) }) }))); // TURNIER_ONLY: nie ein Link in einen gesperrten Bereich (Ausnahme: /halle für Empfänger mit Hallenzugang)
  return targets.length;
}

// ---------------------------------------------------------------------------------------------
// Lesen für die Oberfläche
// ---------------------------------------------------------------------------------------------

/** Konten mit aktivem Hallenzugang (eine Quelle: venue-access-rules); nur abgefragt, wenn überhaupt ein Link nach /halle im Turnier-Betrieb zu entscheiden ist. */
async function mitHallenzugang(urls: (string | null)[], exec: Parameters<typeof accessHolders>[0]): Promise<Set<string>> {
  if (!turnierOnlyOn() || !urls.some(istHallenSeite)) return new Set();
  return new Set([...(await accessHolders(exec)).values()].flat());
}

export async function listNotifications(userId: string, limit = 50) {
  await connection();
  const rows = await db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(limit);
  const halle = await mitHallenzugang(rows.map((r) => r.url), db);
  return rows.map((r) => ({ ...r, url: offenesZiel(r.url, process.env, { hallenzugang: halle.has(userId) }) })); // auch ALTE Zeilen (vor dem Deploy bzw. vor TURNIER_ONLY gespeichert) führen nie in einen gesperrten Bereich
}

export async function unreadCount(userId: string): Promise<number> {
  await connection();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return row?.n ?? 0;
}

export async function markAllRead(userId: string) {
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

export async function getPrefs(userId: string) {
  await connection();
  const [row] = await db.select().from(notificationPrefs).where(eq(notificationPrefs.userId, userId));
  return row ?? { userId, push: true, email: true, disabledTypes: [] as string[] };
}

export async function savePrefs(userId: string, prefs: { push: boolean; email: boolean; disabledTypes: string[] }) {
  // nur benannte Felder, die Kennung des Kontos kommt immer aus dem Aufruf (nie aus dem Objekt)
  const felder = { push: prefs.push, email: prefs.email, disabledTypes: prefs.disabledTypes };
  await db
    .insert(notificationPrefs)
    .values({ ...felder, userId })
    .onConflictDoUpdate({ target: notificationPrefs.userId, set: felder });
}

// ---------------------------------------------------------------------------------------------
// Zustellung (Job)
// ---------------------------------------------------------------------------------------------

function absoluteUrl(path?: string | null): string {
  const base = (process.env.APP_URL ?? "http://localhost:3100").replace(/\/$/, "");
  return path ? `${base}${path}` : base;
}

/** Stellt ungesendete Benachrichtigungen per Push und E-Mail zu. Jede Benachrichtigung wird genau einmal versucht. */
export async function deliverPending(limit = 200): Promise<number> {
  const pending = await db
    .select({
      id: notifications.id,
      userId: notifications.userId,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      url: notifications.url,
      email: users.email,
    })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(isNull(notifications.deliveredAt))
    .orderBy(notifications.createdAt)
    .limit(limit);
  if (pending.length === 0) return 0;

  const userIds = [...new Set(pending.map((p) => p.userId))];
  const [prefRows, subRows] = await Promise.all([
    db.select().from(notificationPrefs).where(inArray(notificationPrefs.userId, userIds)),
    db.select().from(pushSubscriptions).where(inArray(pushSubscriptions.userId, userIds)),
  ]);
  const prefs = new Map(prefRows.map((p) => [p.userId, p]));

  const halle = await mitHallenzugang(pending.map((n) => n.url), db); // Stand beim Zustellen: ein entzogener Zugang verliert den Link

  for (const n of pending) {
    const ziel = offenesZiel(safeInternalPath(n.url, null), process.env, { hallenzugang: halle.has(n.userId) }); // auch beim Zustellen: noch nicht zugestellte Zeilen können einen gesperrten Link tragen
    const pref = prefs.get(n.userId);
    const pushOn = pref?.push ?? true;
    const emailOn = (pref?.email ?? true) && emailsFor(n.type);
    const log = (channel: string, status: string, detail?: string) => db.insert(deliveryLog).values({ notificationId: n.id, channel, status, detail });

    if (!pushOn) {
      await log("push", "skipped", "Push in den Einstellungen abgeschaltet.");
    } else {
      const subs = subRows.filter((s) => s.userId === n.userId);
      if (subs.length === 0) await log("push", "skipped", "Kein Gerät registriert.");
      for (const s of subs) {
        const result = await sendPush({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, { title: n.title, body: n.body, url: ziel ?? "/app", tag: n.type });
        await log("push", result.status, result.detail);
        if (result.gone) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      }
    }

    if (emailOn) {
      const link = absoluteUrl(ziel);
      const result = await sendEmail({ to: n.email, subject: n.title, text: `${n.body}\n\n${link}\n\nDu kannst Benachrichtigungen unter ${absoluteUrl("/app/einstellungen/benachrichtigungen")} einstellen.` });
      await log("email", result.status, result.detail);
    }

    await db.update(notifications).set({ deliveredAt: new Date() }).where(eq(notifications.id, n.id));
  }
  return pending.length;
}

/**
 * Speichert das Push-Abo eines Geräts. Eine schon bekannte Adresse (endpoint) gehört einem Gerät: sie wird dem aufrufenden Konto NUR zugeschrieben, wenn sie diesem Konto schon gehört oder
 * die Schlüssel (p256dh und auth) zum gespeicherten Abo passen (dasselbe Gerät, anderes Konto am selben Browser). Wer nur die Adresse kennt, übernimmt kein fremdes Gerät (Backlog 448).
 * Gibt false zurück, wenn die Übernahme abgelehnt wurde.
 */
export async function savePushSubscription(userId: string, sub: { endpoint: string; p256dh: string; auth: string; userAgent?: string | null }): Promise<boolean> {
  if (!erlaubtePushAdresse(sub.endpoint)) throw new Error("Push-Adresse nicht erlaubt."); // die Aktion prüft zuerst und meldet es freundlich; hier die zweite Wand
  // Nur diese Felder aus dem Objekt: es kommt vom Browser. Konto, Kennung und Zeitpunkte setzt allein der Server.
  const felder = { p256dh: sub.p256dh, auth: sub.auth, userAgent: sub.userAgent ?? null };
  const rows = await db
    .insert(pushSubscriptions)
    .values({ userId, endpoint: sub.endpoint, ...felder })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { userId, ...felder },
      setWhere: or(eq(pushSubscriptions.userId, userId), and(eq(pushSubscriptions.p256dh, sub.p256dh), eq(pushSubscriptions.auth, sub.auth))),
    })
    .returning({ id: pushSubscriptions.id });
  return rows.length > 0;
}

export async function removePushSubscription(userId: string, endpoint: string) {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}
