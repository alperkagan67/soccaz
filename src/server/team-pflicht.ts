// Team-Pflicht (Anwaltspaket, Entscheid t2q): Zum Spielen gehört ein Team, und ein Captain meldet sein Team erst an, wenn es vollständig ist.
// Eine Stelle für die Regel und ihre Meldungen. Nie gesperrt wird Anmeldung, Browsen oder Konto: die Pflicht gilt nur an den Eintrittsstellen
// (Turnier-Anmeldung, später Privatspiel und Ersatz); die Stellen zeigen statt eines blanken Fehlers die Karte mit den zwei Wegen.
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { teamMembers, teams } from "@/db/schema";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { EINSPRINGER_AKTIV, EINSPRINGER_PRO_TAG, MIN_READY_PER_TEAM } from "@/lib/lobby-rules";
import { notifyUsers, teamAdminIds } from "./notifications";
import { DomainError } from "./teams";
import type { Tx } from "./tx";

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

/** Pausen zwischen den Versuchen, die Teamzeile zu sperren (wie die Absage-Pfade in tournaments.ts). */
const BESETZT_PAUSEN_MS = [50, 100, 200];
const istSperreBesetzt = (e: unknown): boolean => (e as { code?: string })?.code === "55P03" || (e as { cause?: { code?: string } })?.cause?.code === "55P03";

/**
 * Teamzeile für die Mitgliederänderung sperren, OHNE zu warten (FOR UPDATE NOWAIT, je Versuch in einem Savepoint). Wer schon ein SPIEL hält (Lobby-Aktionen), darf nie auf eine
 * Teamsperre warten: mergeTeams sperrt Team und dann Spiele, ein Warten wäre die Rückrichtung und ein Zyklus (docs/BETRIEB.md, Sperrreihenfolge). Ist die Zeile nach drei kurzen
 * Wiederholungen noch besetzt, bekommt die Person die Meldung "bitte gleich noch einmal". Liefert null, wenn das Team fehlt oder aufgelöst ist.
 * `modus` "share" (FOR SHARE NOWAIT) für Zuteilungen (assignSubstitute, randomSplit): schließt mergeTeams, leaveTeam, removeMember und die Kontolöschung (FOR UPDATE) aus, lässt aber
 * andere Zuteilungen und Beitritte zu (Backlog 416). "update" für Mitgliederänderungen (Einspringer-Beitritt).
 */
export async function teamZeileSperrenOhneWarten(tx: Tx, teamId: string, bleibtBesetzt: "werfen" | "melden" = "werfen", modus: "update" | "share" = "update"): Promise<{ id: string; name: string; slug: string } | "besetzt" | null> {
  for (let versuch = 0; versuch <= BESETZT_PAUSEN_MS.length; versuch++) {
    try {
      return await tx.transaction(async (sp) => {
        const [t] = await sp.select({ id: teams.id, name: teams.name, slug: teams.slug, archivedAt: teams.archivedAt }).from(teams).where(eq(teams.id, teamId)).for(modus, { noWait: true });
        return t && !t.archivedAt ? { id: t.id, name: t.name, slug: t.slug } : null;
      });
    } catch (e) {
      if (!istSperreBesetzt(e)) throw e;
      if (versuch < BESETZT_PAUSEN_MS.length) {
        await new Promise((r) => setTimeout(r, BESETZT_PAUSEN_MS[versuch]));
        continue;
      }
      if (bleibtBesetzt === "melden") return "besetzt"; // der Aufrufer versucht ein anderes Team
      throw new DomainError(translate(DEFAULT_LOCALE, "team.einspringer.besetzt"));
    }
  }
  return null;
}

/**
 * Mitteilung "Dein Team ist vollständig" an die Captains: GENAU beim Überschreiten der Mindestzahl (die Mitgliederzahl NACH dem Einfügen ist gleich der Mindestzahl),
 * nicht davor und nicht bei jedem weiteren Beitritt. Der Aufrufer ruft sie in derselben Transaktion nach dem Einfügen.
 */
export async function meldeTeamVollstaendig(tx: Tx, team: { id: string; name: string; slug: string }, mitgliederNachher: number): Promise<void> {
  if (mitgliederNachher !== MIN_READY_PER_TEAM) return;
  await notifyUsers(
    await teamAdminIds(tx, team.id),
    { type: "team.complete", title: translate(DEFAULT_LOCALE, "team.complete.title"), body: translate(DEFAULT_LOCALE, "team.complete.body", { team: team.name, n: mitgliederNachher }), url: `/teams/${team.slug}` },
    tx,
  );
}

/**
 * Grenzen für den automatischen Einspringer-Beitritt je Konto (Entscheid t2q), gezählt aus vorhandenen Daten, ohne IP und ohne eigene Tabelle:
 *  - höchstens EINSPRINGER_PRO_TAG automatische Beitritte in 24 Stunden (audit_log "lobby.substitute.join" mit auto = true; auch verlassene und entfernte zählen),
 *  - höchstens EINSPRINGER_AKTIV bestehende Einspringer-Mitgliedschaften (audit_log "team.join" via substitute, UND die Mitgliedschaft besteht noch).
 * Ein Advisory-Lock je Konto macht die Zählung gegen gleichzeitige Beitritte desselben Kontos (zwei Lobbys, zwei Tabs) dicht.
 */
export async function einspringerGrenzenOk(tx: Tx, userId: string, jetzt: Date = new Date()): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"einspringer:" + userId}))`);
  const seit = new Date(jetzt.getTime() - 24 * 3_600_000);
  const [{ tag }] = (await tx.execute(sql`select count(*)::int as tag from audit_log where actor_id = ${userId} and action = 'lobby.substitute.join' and at > ${seit} and after ->> 'auto' = 'true'`)).rows as { tag: number }[];
  if (tag >= EINSPRINGER_PRO_TAG) return false;
  const [{ aktiv }] = (await tx.execute(sql`select count(distinct a.entity_id)::int as aktiv from audit_log a join team_members m on m.team_id::text = a.entity_id and m.user_id = a.actor_id where a.actor_id = ${userId} and a.action = 'team.join' and a.after ->> 'via' = 'substitute'`)).rows as { aktiv: number }[];
  return aktiv < EINSPRINGER_AKTIV;
}
