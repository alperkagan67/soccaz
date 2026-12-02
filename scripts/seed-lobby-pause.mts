// Bereitet die lokale Datenbank für den Erstnutzer-Test "Lobby während der Pause der Kartenzahlung" vor (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-lobby-pause.mts
// Schreibt: Schalter payments_enabled AN und card_payments_enabled AUS; ein Privatspiel (Fristmodell) mit Preis (20,00 €) und ZWEI Spielern in je einem Team (Zuweisung fertig, pause-spieler ist Captain von Pause Rot), niemand hat bezahlt.
// Anmelden über /anmelden mit "Als Dev-Nutzer anmelden" und der E-Mail pause-spieler@test.local. Der Server braucht TURNIER_ONLY=0 (sonst ist die Lobby gesperrt).
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (pause-*@test.local) mit ihren Spielen und legt ein NEUES Spiel an.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { and, eq } from "drizzle-orm";
import { db } from "../src/db";
import { matchParticipants, teamMembers, teams, users } from "../src/db/schema";
import { createPrivateGame } from "../src/server/privategame";
import { vollesSeedTeam } from "./lib/seed-team";
import { setSetting } from "../src/server/settings";
import pg from "pg";
import { cleanupTestData } from "../tests/cleanup";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten: nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, nie NODE_ENV=production, keine Query-Parameter.
try {
  assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

async function konto(email: string, name: string) {
  const [vorhanden] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (vorhanden) return vorhanden.id;
  const [neu] = await db
    .insert(users)
    .values({ email, name, city: "Essen", position: "Flexibel", onboardedAt: new Date(), ageConfirmedAt: new Date(), termsAcceptedAt: new Date() })
    .returning({ id: users.id });
  return neu.id;
}

try {
  const aufraeumen = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  await cleanupTestData(aufraeumen, "pause-");
  await aufraeumen.end();
  const spielerId = await konto("pause-spieler@test.local", "Pause Spieler");
  const zweiter = await konto("pause-spieler2@test.local", "Pause Spieler 2");

  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", false);

  const { match } = await createPrivateGame(spielerId, {
    teamId: await vollesSeedTeam(spielerId, "pause-", "Pause Team"),
    city: "Essen",
    venueText: "Testhalle Pause",
    startsAt: new Date(Date.now() + 72 * 3_600_000),
    durationMin: 60,
    maxPlayers: 10,
    rentCents: 2000,
  });
  await db.update(teams).set({ name: "Pause Rot" }).where(eq(teams.id, match.homeTeamId));
  await db.update(teams).set({ name: "Pause Blau" }).where(eq(teams.id, match.awayTeamId));
  // Zuweisung fertig: pause-spieler ist Captain (Team-Admin, ab dem Anlegen) von Pause Rot und hat dort seinen Platz; pause-spieler2 ist Mitglied von Pause Blau mit Platz im Spiel.
  await db.update(matchParticipants).set({ teamId: match.homeTeamId }).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, spielerId)));
  await db.insert(teamMembers).values({ teamId: match.awayTeamId, userId: zweiter, role: "player" }).onConflictDoNothing();
  await db.insert(matchParticipants).values({ matchId: match.id, userId: zweiter, teamId: match.awayTeamId }).onConflictDoNothing();

  console.log("Seed Lobby-Pause vorbereitet (Zahlungen AN, Karte AUS).");
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“: pause-spieler@test.local (Spiel-Ersteller) oder pause-spieler2@test.local.");
  console.log(`  Lobby: /lobby/${match.id}`);
  console.log("  Server für den Test: TURNIER_ONLY=0 (nur Testlauf).");
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
