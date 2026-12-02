// Team-Pflicht (Anwaltspaket, Entscheid t2q): Zum Spielen gehört ein Team, und ein Captain meldet sein Team erst an, wenn es vollständig ist.
// Eine Stelle für die Regel und ihre Meldungen. Nie gesperrt wird Anmeldung, Browsen oder Konto: die Pflicht gilt nur an den Eintrittsstellen
// (Turnier-Anmeldung, später Privatspiel und Ersatz); die Stellen zeigen statt eines blanken Fehlers die Karte mit den zwei Wegen.
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { teamMembers, teams } from "@/db/schema";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { DomainError } from "./teams";

type Exec = Pick<typeof db, "select">;

/** Ist die Person Mitglied mindestens eines nicht archivierten Teams? */
export async function hatTeam(userId: string, exec: Exec = db): Promise<boolean> {
  const [row] = await exec
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.userId, userId), isNull(teams.archivedAt)))
    .limit(1);
  return Boolean(row);
}

/** Wirft die eine Meldung "Zum Spielen brauchst du ein Team" (zwei Wege: Team gründen oder Einladungslink öffnen). */
export async function requireTeam(userId: string, exec: Exec = db): Promise<void> {
  if (!(await hatTeam(userId, exec))) throw new DomainError(translate(DEFAULT_LOCALE, "team.pflicht.keinTeam"));
}

/** Zahl der Mitglieder des Teams. */
export async function teamMitgliederZahl(teamId: string, exec: Exec = db): Promise<number> {
  const [{ n }] = await exec.select({ n: count() }).from(teamMembers).where(eq(teamMembers.teamId, teamId));
  return n;
}

/** Meldung für ein Team, das noch nicht vollständig ist: Ist und Soll und der Weg (Einladungslink teilen). */
export function teamZuKleinMeldung(ist: number, soll: number): string {
  return translate(DEFAULT_LOCALE, "team.pflicht.zuKlein", { ist, soll });
}

/** Ist das Team vollständig (mindestens `mindest` Mitglieder)? Wirft sonst die Meldung mit Ist und Soll. */
export async function requireTeamVollstaendig(teamId: string, mindest: number, exec: Exec = db): Promise<void> {
  const ist = await teamMitgliederZahl(teamId, exec);
  if (ist < mindest) throw new DomainError(teamZuKleinMeldung(ist, mindest));
}
