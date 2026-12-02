// Erstnutzer-Test C3 "Ich möchte mein Spiel absagen und weiß, was dann passiert" (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-lobby-absage.mts
// Schreibt: das Konto absage-captain@test.local mit einem Privatspiel (20,00 € Miete) und ZWEI Spielern (der zweite: absage-spieler@test.local), beide mit hinterlegter Karte
// ("bereit"), noch NICHTS abgebucht; die Schalter payments_enabled UND card_payments_enabled werden auf AN gestellt (Kartenmodell). Zahlungen laufen nur mit dem Fake-Anbieter.
// Anmelden über /anmelden mit "Als Dev-Nutzer anmelden" und absage-captain@test.local. Server für den Test: PAYMENTS_FAKE=1 und TURNIER_ONLY=0 (nur Testlauf, nie Produktion).
// Annahme: Ein Captain, der vor der Abbuchung absagt, sieht, dass nichts abgebucht wurde. Ob der Absage-Dialog das so sagt, soll der Test zeigen.
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (absage-*@test.local) mit ihren Spielen und legt ein NEUES Spiel an.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { and, eq } from "drizzle-orm";
import pg from "pg";
import { db } from "../src/db";
import { matchParticipants, teamMembers, users } from "../src/db/schema";
import { createPrivateGame } from "../src/server/privategame";
import { vollesSeedTeam } from "./lib/seed-team";
import { setSetting } from "../src/server/settings";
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
  await cleanupTestData(aufraeumen, "absage-");
  await aufraeumen.end();
  const captain = await konto("absage-captain@test.local", "Absage Captain");
  const zweiter = await konto("absage-spieler@test.local", "Absage Spieler");
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", true);

  const { match } = await createPrivateGame(captain, {
    teamId: await vollesSeedTeam(captain, "absage-", "Absage Team"),
    city: "Essen",
    venueText: "Testhalle Absage",
    startsAt: new Date(Date.now() + 72 * 3_600_000),
    durationMin: 60,
    maxPlayers: 10,
    rentCents: 2000,
  });
  // Zuweisung fertig: der Ersteller spielt in "Team Rot" (Captain), der zweite Spieler in "Team Blau" mit Platz im Spiel
  await db.update(matchParticipants).set({ teamId: match.homeTeamId }).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, captain)));
  await db.insert(teamMembers).values({ teamId: match.awayTeamId, userId: zweiter, role: "player" }).onConflictDoNothing();
  await db.insert(matchParticipants).values({ matchId: match.id, userId: zweiter, teamId: match.awayTeamId }).onConflictDoNothing();
  for (const uid of [captain, zweiter]) {
    await db.update(matchParticipants).set({ cardStatus: "card_ready", readyAt: new Date() }).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, uid)));
  }

  console.log("Seed Lobby-Absage vorbereitet (Zahlungen AN, Karte AN, nichts abgebucht).");
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“: absage-captain@test.local (Captain und Ersteller).");
  console.log(`  Lobby: /lobby/${match.id}`);
  console.log("  Server für den Test: PAYMENTS_FAKE=1 und TURNIER_ONLY=0 (nur Testlauf).");
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
