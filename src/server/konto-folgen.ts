import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, paymentCharges, paymentDisputes, paymentRefunds, teamMembers, teams, users } from "@/db/schema";
import { tournamentPlayers, tournaments } from "@/db/schema-league";
import { walletBalance } from "./ledger";
import { isDisputeOpen } from "./payments/dispute-parse";
import { isTeamAdmin } from "./teams";
import { hasChargeRows } from "./wallet";

// Folgen einer Kontolöschung, NUR zum Anzeigen VOR dem Löschen (T7, Kriterium E3). Liest nur, sperrt nichts, ändert nichts.
// Maßgeblich bleibt deleteAccount (account.ts): es prüft dieselben Bedingungen unter Sperren erneut. Die Reihenfolge und die Texte hier entsprechen ihm;
// tests/integration/konto-folgen.test.ts hält beides je Fall zusammen. Nicht abgebildet: eine gerade laufende Karteneinrichtung (vergeht von selbst).
//
// Datenschutz: Der Aufrufer übergibt die Kennung des EIGENEN, angemeldeten Kontos. Das Ergebnis nennt nur eigene Teamnamen, keine anderen Personen.

export type TeamFolge = "aufgeloest" | "verlassen" | "erst-uebergeben";
export type Hindernis = { text: string; weg?: { href: string; label: string } };
export type KontoFolgen = {
  /** Gründe, aus denen die Löschung im Moment abgewiesen würde (Reihenfolge wie dort; der erste ist die Meldung, die käme), je mit dem Weg zur Abhilfe. */
  hindernisse: Hindernis[];
  teams: { name: string; slug: string; folge: TeamFolge }[];
};

const MEINE_SPIELE = { href: "/app", label: "Zu deinen Spielen und Turnieren" };
const SUPPORT = { href: "/kontakt", label: "Zum Kontakt" };

const OFFEN = ["lobby", "confirmed"] as const;

export async function kontoFolgen(userId: string, jetzt: Date = new Date()): Promise<KontoFolgen> {
  const [user] = await db.select({ role: users.role, bannedAt: users.bannedAt }).from(users).where(eq(users.id, userId));
  if (!user || user.bannedAt) return { hindernisse: [{ text: "Dieses Konto gibt es nicht mehr." }], teams: [] };
  const hindernisse: Hindernis[] = [];
  const nennen = (text: string, weg?: Hindernis["weg"]) => hindernisse.push(weg ? { text, weg } : { text });

  const [turnier] = await db
    .select({ id: tournaments.id })
    .from(tournamentPlayers)
    .innerJoin(tournaments, eq(tournaments.id, tournamentPlayers.tournamentId))
    .where(and(eq(tournamentPlayers.userId, userId), inArray(tournaments.status, ["registration", "payment", "running"])))
    .limit(1);
  if (turnier) nennen("Du bist noch in einem Turnier eingetragen. Bitte melde dich zuerst ab oder warte, bis es beendet ist.", MEINE_SPIELE);

  if (user.role !== "player") nennen("Dein Konto hat eine Admin-Rolle. Bitte lass sie zuerst entfernen.");
  if ((await walletBalance(db, userId)) > 0) nennen("Du hast noch einen Restbetrag. Bitte melde dich beim Support: Er wird dort geklärt.", SUPPORT);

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
  if (kommend) nennen("Du bist noch für ein offenes Spiel eingetragen. Bitte melde dich zuerst ab.", MEINE_SPIELE);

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
      nennen("Du hast ein laufendes Spiel mit Abbuchung. Bitte wende dich an den Support; die Löschung wird nach Klärung der Abbuchung durchgeführt.", SUPPORT);
      break;
    }
  }
  if ([...zeilen, ...erstattungen].some((z) => z.status === "pending" && z.gesendet !== null)) {
    nennen("Du hast eine laufende Zahlung oder Erstattung. Bitte wende dich an den Support; die Löschung wird nach Klärung durchgeführt.", SUPPORT);
  }
  const streite = await db.select({ status: paymentDisputes.status }).from(paymentDisputes).where(eq(paymentDisputes.payerUserId, userId));
  if (streite.some((s) => isDisputeOpen(s.status))) nennen("Zu einer deiner Zahlungen läuft ein Zahlungsstreit. Bitte wende dich an den Support; die Löschung wird nach Klärung durchgeführt.", SUPPORT);

  // Teams: je eigene Mitgliedschaft nur Zahlen über die anderen lesen (keine Namen, keine Kennungen)
  const meine = await db
    .select({ teamId: teamMembers.teamId, name: teams.name, slug: teams.slug, kind: teams.kind, archivedAt: teams.archivedAt })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.userId, userId))
    .orderBy(teams.name);
  const folgen: KontoFolgen["teams"] = [];
  let uebergeben = false;
  let uebergabeTeam: string | null = null;
  for (const m of meine) {
    const [andere] = await db
      .select({ alle: sql<number>`count(*)::int`, admins: sql<number>`count(*) filter (where ${teamMembers.role} = 'admin')::int` })
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, m.teamId), sql`${teamMembers.userId} <> ${userId}`));
    // Wie deleteAccount: nur Teams, in denen das Konto Admin ist, werden aufgelöst oder halten die Löschung auf
    const einzigerAdmin = andere.admins === 0 && (await isTeamAdmin(userId, m.teamId));
    const folge: TeamFolge = !einzigerAdmin ? "verlassen" : andere.alle === 0 ? "aufgeloest" : "erst-uebergeben";
    if (folge === "erst-uebergeben") uebergeben = true; // zählt auch für Teams, die hier nicht angezeigt werden (wie deleteAccount)
    // Spiel-Platzhalter und aufgelöste Teams sind keine Teams, die die Person kennt
    if (m.kind === "team" && !m.archivedAt) {
      folgen.push({ name: m.name, slug: m.slug, folge });
      if (folge === "erst-uebergeben") uebergabeTeam ??= m.slug;
    }
  }
  if (uebergeben) nennen("Du bist der einzige Admin eines Teams mit weiteren Spielern. Bitte mache zuerst jemanden zum Admin.", uebergabeTeam ? { href: `/teams/${uebergabeTeam}`, label: "Zum Team" } : undefined);

  return { hindernisse, teams: folgen };
}
