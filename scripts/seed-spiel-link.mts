// Erstnutzer-Test C4 "Ich möchte dem Spiel meines Teams per Link beitreten" (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-spiel-link.mts
// Schreibt: ein Konto link-veranstalter@test.local mit einem Privatspiel (Essen, in drei Tagen, 20,00 € Miete) und dem Einladungslink /spiel/<token>.
// Der Tester meldet sich mit einer NEUEN E-Mail an (Dev-Login, zum Beispiel neuer-spieler@test.local) und öffnet den ausgegebenen Link. Zahlungen werden auf AUS gestellt.
// Der Server braucht TURNIER_ONLY=0 (sonst ist das Privatspiel gesperrt).
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (link-*@test.local) mit ihren Spielen und legt ein NEUES Spiel an.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { eq } from "drizzle-orm";
import pg from "pg";
import { db } from "../src/db";
import { users } from "../src/db/schema";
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
  await cleanupTestData(aufraeumen, "link-");
  await aufraeumen.end();
  const veranstalter = await konto("link-veranstalter@test.local", "Link Veranstalter");
  await setSetting(null, "payments_enabled", false);

  const teamId = await vollesSeedTeam(veranstalter, "link-", "Link Team");
  const { match, token } = await createPrivateGame(veranstalter, {
    teamId,
    city: "Essen",
    venueText: "Testhalle Link",
    startsAt: new Date(Date.now() + 72 * 3_600_000),
    durationMin: 60,
    maxPlayers: 10,
    rentCents: 2000,
  });

  // Gegner-Captain mit eigenem vollständigen Team und ein Konto ganz ohne Team (Erstnutzer: Spiel annehmen, weicher Block ohne Team)
  const gegner = await konto("link-gegner@test.local", "Link Gegner");
  await vollesSeedTeam(gegner, "link-g", "Link Gegner Team");
  await konto("link-ohneteam@test.local", "Link Ohneteam");

  // Zweites Spiel mit eigenem Link (zum Beispiel für den Test "Gegner-Link ohne Team", ohne das erste zu verbrauchen)
  const zweites = await createPrivateGame(veranstalter, { teamId, city: "Essen", venueText: "Testhalle Link 2", startsAt: new Date(Date.now() + 96 * 3_600_000), durationMin: 60, maxPlayers: 10, rentCents: 2000 });

  console.log("Seed Spiel-Link vorbereitet (Zahlungen AUS).");
  console.log(`  Zweiter Einladungslink: /spiel/${zweites.token} (Lobby /lobby/${zweites.match.id})`);
  console.log("  Konten (Dev-Login, E-Mail und Name): link-veranstalter@test.local (Captain mit Team, legt an), link-gegner@test.local (Captain mit Team, nimmt an), link-ohneteam@test.local (ohne Team).");
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“ mit einer NEUEN E-Mail (zum Beispiel neuer-spieler@test.local), dann den Link öffnen.");
  console.log(`  Einladungslink: /spiel/${token}`);
  console.log(`  Lobby des Veranstalters: /lobby/${match.id}. Server für den Test: TURNIER_ONLY=0 (nur Testlauf).`);
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
