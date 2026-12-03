import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, paymentCharges, paymentDisputes, paymentRefunds, teamMembers, teams, users } from "@/db/schema";
import { tournamentPlayers, tournaments } from "@/db/schema-league";
import { walletBalance } from "./ledger";
import { isDisputeOpen } from "./payments/dispute-parse";
import { hasChargeRows } from "./wallet";

// Folgen einer Kontolöschung, NUR zum Anzeigen VOR dem Löschen (T7, Kriterium E3). Liest nur, sperrt nichts, ändert nichts.
// Maßgeblich bleibt deleteAccount (account.ts): es prüft dieselben Bedingungen unter Sperren erneut. Die Reihenfolge und die Texte hier entsprechen ihm;
// tests/integration/konto-folgen.test.ts hält beides je Fall zusammen. Nicht abgebildet: eine gerade laufende Karteneinrichtung (vergeht von selbst).
//
// Datenschutz: Der Aufrufer übergibt die Kennung des EIGENEN, angemeldeten Kontos. Das Ergebnis nennt nur eigene Teamnamen, keine anderen Personen.

export type TeamFolge = "aufgeloest" | "verlassen" | "erst-uebergeben";
export type KontoFolgen = {
  /** Gründe, aus denen die Löschung im Moment abgewiesen würde (Reihenfolge wie dort; der erste ist die Meldung, die käme). */
  hindernisse: string[];
  teams: { name: string; folge: TeamFolge }[];
};

const OFFEN = ["lobby", "confirmed"] as const;

export async function kontoFolgen(userId: string, jetzt: Date = new Date()): Promise<KontoFolgen> {
  const [user] = await db.select({ role: users.role, bannedAt: users.bannedAt }).from(users).where(eq(users.id, userId));
  if (!user || user.bannedAt) return { hindernisse: ["Dieses Konto gibt es nicht mehr."], teams: [] };
  const hindernisse: string[] = [];

  const [turnier] = await db
    .select({ id: tournaments.id })
    .from(tournamentPlayers)
    .innerJoin(tournaments, eq(tournaments.id, tournamentPlayers.tournamentId))
    .where(and(eq(tournamentPlayers.userId, userId), inArray(tournaments.status, ["registration", "payment", "running"])))
    .limit(1);
  if (turnier) hindernisse.push("Du bist noch in einem Turnier eingetragen. Bitte melde dich zuerst ab oder warte, bis es beendet ist.");

  if (user.role !== "player") hindernisse.push("Dein Konto hat eine Admin-Rolle. Bitte lass sie zuerst entfernen.");
  if ((await walletBalance(db, userId)) > 0) hindernisse.push("Du hast noch einen Restbetrag. Bitte melde dich beim Support: Er wird dort geklärt.");

  const meineOffenen = await db
    .select({ id: matches.id, startsAt: matches.startsAt })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(and(eq(matchParticipants.userId, userId), inArray(matches.status, [...OFFEN])));
  const grenze = new Date(jetzt.getTime() - 6 * 3_600_000);
  const [kommend] = await db
    .select({ id: matches.id })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(and(eq(matchParticipants.userId, userId), inArray(matches.status, [...OFFEN]), gt(matches.startsAt, grenze)))
    .limit(1);
  if (kommend) hindernisse.push("Du bist noch für ein offenes Spiel eingetragen. Bitte melde dich zuerst ab.");

  const zeilen = await db
    .select({ id: paymentCharges.id, matchId: paymentCharges.matchId, status: paymentCharges.status, gesendet: paymentCharges.attemptStartedAt })
    .from(paymentCharges)
    .where(or(eq(paymentCharges.userId, userId), eq(paymentCharges.payerUserId, userId)));
  const erstattungen = await db
    .select({ matchId: paymentRefunds.matchId, status: paymentRefunds.status, gesendet: paymentRefunds.attemptStartedAt, userId: paymentRefunds.userId })
    .from(paymentRefunds)
    .where(zeilen.length === 0 ? eq(paymentRefunds.userId, userId) : or(eq(paymentRefunds.userId, userId), inArray(paymentRefunds.chargeId, zeilen.map((z) => z.id))));

  // Spiele mit Abbuchung: dieselbe Menge wie in deleteAccount (eigene offene Spiele und Spiele mit eigenen Zeilen), davon die noch offenen
  const spielIds = [...new Set([...meineOffenen.map((m) => m.id), ...zeilen.map((z) => z.matchId), ...erstattungen.filter((e) => e.userId === userId).map((e) => e.matchId)].filter((x): x is string => x !== null))];
  const offene = spielIds.length === 0 ? [] : await db.select({ id: matches.id }).from(matches).where(and(inArray(matches.id, spielIds), inArray(matches.status, [...OFFEN])));
  for (const s of offene) {
    if (await hasChargeRows(db, s.id)) {
      hindernisse.push("Du hast ein laufendes Spiel mit Abbuchung. Bitte wende dich an den Support; die Löschung wird nach Klärung der Abbuchung durchgeführt.");
      break;
    }
  }
  if ([...zeilen, ...erstattungen].some((z) => z.status === "pending" && z.gesendet !== null)) {
    hindernisse.push("Du hast eine laufende Zahlung oder Erstattung. Bitte wende dich an den Support; die Löschung wird nach Klärung durchgeführt.");
  }
  const streite = await db.select({ status: paymentDisputes.status }).from(paymentDisputes).where(eq(paymentDisputes.payerUserId, userId));
  if (streite.some((s) => isDisputeOpen(s.status))) hindernisse.push("Zu einer deiner Zahlungen läuft ein Zahlungsstreit. Bitte wende dich an den Support; die Löschung wird nach Klärung durchgeführt.");

  // Teams: je eigene Mitgliedschaft nur Zahlen über die anderen lesen (keine Namen, keine Kennungen)
  const meine = await db
    .select({ teamId: teamMembers.teamId, role: teamMembers.role, name: teams.name, kind: teams.kind, archivedAt: teams.archivedAt })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.userId, userId))
    .orderBy(teams.name);
  const folgen: KontoFolgen["teams"] = [];
  let uebergeben = false;
  for (const m of meine) {
    const [andere] = await db
      .select({ alle: sql<number>`count(*)::int`, admins: sql<number>`count(*) filter (where ${teamMembers.role} = 'admin')::int` })
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, m.teamId), sql`${teamMembers.userId} <> ${userId}`));
    const folge: TeamFolge = andere.alle === 0 ? "aufgeloest" : m.role === "admin" && andere.admins === 0 ? "erst-uebergeben" : "verlassen";
    if (folge === "erst-uebergeben") uebergeben = true; // zählt auch für Teams, die hier nicht angezeigt werden (wie deleteAccount)
    // Spiel-Platzhalter und aufgelöste Teams sind keine Teams, die die Person kennt
    if (m.kind === "team" && !m.archivedAt) folgen.push({ name: m.name, folge });
  }
  if (uebergeben) hindernisse.push("Du bist der einzige Admin eines Teams mit Mitgliedern. Bitte mache zuerst jemanden zum Admin.");

  return { hindernisse, teams: folgen };
}
