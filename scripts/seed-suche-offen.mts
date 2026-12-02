// Erstnutzer-Test B2 "Ich möchte ein offenes Spiel annehmen" (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-suche-offen.mts
// Schreibt: zwei Konten, jedes mit einem Team in Essen: suche-gegner@test.local (Team "Suche Rot") hat ein ÖFFENTLICHES offenes Gesuch für einen Samstagabend;
// suche-captain@test.local (Team "Suche Blau") ist der Tester und nimmt das Gesuch an. Zahlungen werden auf AUS gestellt (Standard der ersten Phase).
// Anmelden über /anmelden mit "Als Dev-Nutzer anmelden" und der E-Mail des Testers. Der Server braucht TURNIER_ONLY=0 (sonst ist die Spielsuche gesperrt).
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (suche-*@test.local) mit ihren Teams und Gesuchen und legt alles neu an.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { eq } from "drizzle-orm";
import pg from "pg";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { createTeam } from "../src/server/teams";
import { createRequest } from "../src/server/requests";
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

/** Der nächste Samstag, mindestens vier Tage voraus, 18:00 UTC (Samstagabend in Berlin). */
function naechsterSamstagabend(): Date {
  const d = new Date(Date.now() + 4 * 86_400_000);
  while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCHours(18, 0, 0, 0);
  return d;
}

try {
  const aufraeumen = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  await cleanupTestData(aufraeumen, "suche-");
  await aufraeumen.end();
  const gegner = await konto("suche-gegner@test.local", "Suche Gegner");
  const tester = await konto("suche-captain@test.local", "Suche Captain");
  await setSetting(null, "payments_enabled", false);

  const rot = await createTeam(gegner, { name: "Suche Rot", city: "Essen", strength: 3 });
  await createTeam(tester, { name: "Suche Blau", city: "Essen", strength: 3 });
  const request = await createRequest(gegner, {
    teamId: rot.id,
    city: "Essen",
    startsAt: naechsterSamstagabend(),
    durationMin: 60,
    strength: 3,
    visibility: "public",
    note: "Gesucht: Gegner für den Samstagabend",
  });

  console.log("Seed Spielsuche vorbereitet (Zahlungen AUS).");
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“: suche-captain@test.local (Captain von „Suche Blau“, der Tester).");
  console.log("  Start: /suche (offenes Gesuch von „Suche Rot“). Server für den Test: TURNIER_ONLY=0 (nur Testlauf).");
  console.log(`  Gesuch: /suche/${request.id}`);
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
