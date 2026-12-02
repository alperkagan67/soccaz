import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { venueAccess } from "@/db/schema-finance";
import type { Tx } from "./tx";

// Lesen der Betreiber-Zugänge (Vertrag 011 M1). Eine Quelle für „Halle mit Zugang“: nur aktive Zeilen, Konto nicht gesperrt und kein Admin-Konto (Entscheid t9 P4: Admin ist nicht Betreiber).
// Die Berechtigung wird nie im JWT geführt, jede Prüfung liest die Datenbank: ein Entzug wirkt sofort. Diese Datei importiert nichts aus veto.ts (kein Importkreis).

type Reader = Pick<Tx, "select">;

/** Einladung gilt 14 Tage (Entscheid t9 P6); danach nicht mehr einlösbar, Admin 1 lädt neu ein oder zieht zurück. */
export const INVITE_VALID_DAYS = 14;

export const normalizeEmail = (e: string) => e.trim().toLowerCase();
export const isAnonymizedEmail = (e: string) => /^geloescht-[0-9a-f-]+@geloescht\.invalid$/i.test(e.trim());

/**
 * Die EINE Bedingung für „aktiver Zugang“ (Zeile aktiv, Konto nicht gesperrt, kein Admin-Konto). hasVenueAccess, venueIdsOf, accessHolders und venueHasActiveAccess benutzen sie gemeinsam;
 * eine zweite Auslegung gibt es nirgends (Test: tests/unit/venue-access-single-source.test.ts). Eine anonymisierte Person hat keinen aktiven Zugang mehr (revokeAccessOfUser beim Löschen).
 */
export const activeAccessWhere = () => and(eq(venueAccess.status, "active"), isNull(users.bannedAt), ne(users.role, "admin"));

/** Hat diese Halle IRGENDEINEN aktiven Betreiber-Zugang? (012 M5-7a: „Halle mit Zugang“ ohne Konto; die Zusage der Halle hängt daran) */
export async function venueHasActiveAccess(venueId: string, exec: Reader = db): Promise<boolean> {
  const [row] = await exec
    .select({ id: venueAccess.id })
    .from(venueAccess)
    .innerJoin(users, eq(users.id, venueAccess.userId))
    .where(and(eq(venueAccess.venueId, venueId), activeAccessWhere()))
    .limit(1);
  return Boolean(row);
}

/**
 * Wie venueHasActiveAccess, aber nur Zugang, der STRIKT VOR dem Zeitpunkt `before` wirksam wurde (assigned_at, sonst invited_at; before = null: ohne Zeitgrenze). Fuer die Live-Pruefung der Zusage
 * (012 M5-7b, R-T250 Mittel 2): ein Zugang, der erst nach der Abbuchungsfrist wirksam wird, macht ein Turnier nicht mehr zusagepflichtig.
 */
export async function venueHasActiveAccessBefore(venueId: string, before: Date | null, exec: Reader = db): Promise<boolean> {
  const cond = before ? and(eq(venueAccess.venueId, venueId), activeAccessWhere(), sql`coalesce(${venueAccess.assignedAt}, ${venueAccess.invitedAt}) < ${before}`) : and(eq(venueAccess.venueId, venueId), activeAccessWhere());
  const [row] = await exec.select({ id: venueAccess.id }).from(venueAccess).innerJoin(users, eq(users.id, venueAccess.userId)).where(cond).limit(1);
  return Boolean(row);
}

/** Die Konten mit aktivem Zugang zu dieser Halle (Mitteilungen an die Halle, 012 M5-7b); dieselbe Bedingung wie hasVenueAccess. */
export async function venueAccessHolderIds(venueId: string, exec: Reader = db): Promise<string[]> {
  const rows = await exec.select({ userId: venueAccess.userId }).from(venueAccess).innerJoin(users, eq(users.id, venueAccess.userId)).where(and(eq(venueAccess.venueId, venueId), activeAccessWhere()))
    .orderBy(asc(venueAccess.assignedAt), asc(venueAccess.id));
  return rows.map((r) => r.userId).filter((x): x is string => Boolean(x));
}

/** Alle Hallen mit aktivem Betreiber-Zugang in EINER Abfrage (Auswahlliste, 012 M5-7a). */
export async function venueIdsWithActiveAccess(exec: Reader = db): Promise<Set<string>> {
  const rows = await exec.select({ venueId: venueAccess.venueId }).from(venueAccess).innerJoin(users, eq(users.id, venueAccess.userId)).where(activeAccessWhere());
  return new Set(rows.map((r) => r.venueId));
}

/** Hat dieses Konto jetzt Zugang zu dieser Halle? */
export async function hasVenueAccess(venueId: string, userId: string, exec: Reader = db): Promise<boolean> {
  const [row] = await exec
    .select({ id: venueAccess.id })
    .from(venueAccess)
    .innerJoin(users, eq(users.id, venueAccess.userId))
    .where(and(eq(venueAccess.venueId, venueId), eq(venueAccess.userId, userId), activeAccessWhere()))
    .limit(1);
  return Boolean(row);
}

/** Alle Hallen, zu denen dieses Konto Zugang hat. */
export async function venueIdsOf(userId: string, exec: Reader = db): Promise<string[]> {
  const rows = await exec
    .select({ venueId: venueAccess.venueId })
    .from(venueAccess)
    .innerJoin(users, eq(users.id, venueAccess.userId))
    .where(and(eq(venueAccess.userId, userId), activeAccessWhere()))
    .orderBy(asc(venueAccess.venueId));
  return rows.map((r) => r.venueId);
}

/** Ist das Konto Betreiber mindestens einer Halle? (Eintrag „Meine Halle“, Bereich /halle) */
export async function isVenueManager(userId: string, exec: Reader = db): Promise<boolean> {
  return (await venueIdsOf(userId, exec)).length > 0;
}

/** Halle → ALLE Konten mit aktivem Zugang (Vertrag 011 v4: persönliche Zugänge je Mitarbeiter; für die Hallenanfrage: Halle mit Zugang muss antworten, ohne Zugang bleibt sie „unmanaged“, die Mitteilung geht an alle). */
export async function accessHolders(exec: Reader = db): Promise<Map<string, string[]>> {
  const rows = await exec
    .select({ venueId: venueAccess.venueId, userId: venueAccess.userId })
    .from(venueAccess)
    .innerJoin(users, eq(users.id, venueAccess.userId))
    .where(activeAccessWhere());
  const map = new Map<string, string[]>();
  for (const r of rows) if (r.userId) map.set(r.venueId, [...(map.get(r.venueId) ?? []), r.userId]);
  return map;
}
