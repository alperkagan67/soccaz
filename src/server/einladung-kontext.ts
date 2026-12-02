import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { invites, teams } from "@/db/schema";

/**
 * Teamkontext für die Anmeldeseite im neuen Look: kommt jemand über einen Einladungslink (`?next=/einladung/<Token>`), zeigt die Seite „Du wurdest zu <Team> eingeladen“.
 * Datenschutz und Sicherheit:
 * - Es werden NUR Teamname und Stadt eines GÜLTIGEN Tokens geliefert (dieselben Angaben, die die Einladungsseite jedem zeigt, der den Link hat). Keine Personen, kein users-Import, keine Kadergröße.
 * - Unbekannt, abgelaufen und „kein Link“ geben IDENTISCH null zurück: keine Auskunft darüber, ob ein Token existiert oder wann er ablief. Ein einziger Zugriff, gleiche Arbeit in allen Fällen.
 * - Das Token wird nie protokolliert (keine Ausgabe, auch nicht im Fehlerfall: ein Fehler ergibt still null).
 * - Nur das Muster des echten Tokens (16 Byte als base64url, 22 Zeichen) löst überhaupt eine Abfrage aus.
 */
const PFAD = /^\/einladung\/([A-Za-z0-9_-]{22})\/?$/;

export type EinladungKontext = { teamName: string; city: string };

export async function einladungKontext(next: string): Promise<EinladungKontext | null> {
  const treffer = PFAD.exec(next);
  if (!treffer) return null;
  try {
    const [zeile] = await db
      .select({ teamName: teams.name, city: teams.city })
      .from(invites)
      .innerJoin(teams, eq(teams.id, invites.teamId))
      .where(and(eq(invites.token, treffer[1]), gt(invites.expiresAt, sql`now()`)));
    return zeile ?? null;
  } catch {
    return null; // nie das Token ausgeben; für den Besucher bleibt es bei der normalen Anmeldeseite
  }
}
