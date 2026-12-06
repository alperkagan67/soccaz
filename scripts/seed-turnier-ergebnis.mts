// Erstnutzer-Test D4 "Ich möchte das Ergebnis meines Turnierspiels melden" (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-turnier-ergebnis.mts
// Schreibt: ein kostenloses (Zahlungen AUS) K.-o.-Turnier "Ergebnis Cup" in Essen mit vier Teams zu je vier Spielern, alle Kader vollzählig gemeldet, Spielplan erzeugt.
// Der Tester ist ergebnis-captain@test.local (Captain von "Ergebnis Rot"); der Veranstalter ist ergebnis-veranstalter@test.local (freigeschaltet). Die Zahlungen werden auf AUS gestellt.
// Die Spiele der ersten Runde werden auf eine Zeit in der Vergangenheit gelegt, damit sich ein Ergebnis melden lässt; das Turnier selbst bleibt unverändert.
// Anmelden über /anmelden mit "Als Dev-Nutzer anmelden" und ergebnis-captain@test.local. Start: /app. Der Server braucht TURNIER_ONLY=0 nicht (Turniere gehören zum Turnier-Betrieb).
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (ergebnis-*@test.local) mit Teams und Turnieren und legt ein NEUES Turnier an.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { and, eq, inArray } from "drizzle-orm";
import pg from "pg";
import { db } from "../src/db";
import { matches, teamMembers, users } from "../src/db/schema";
import { tournamentMatches } from "../src/db/schema-league";
import { createTeam } from "../src/server/teams";
import { createTournament, joinAsPlayer, registerTeam, setRosterComplete } from "../src/server/tournaments";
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

const TEAMS = [
  { name: "Ergebnis Rot", captain: "ergebnis-captain@test.local", kurz: "r" },
  { name: "Ergebnis Blau", captain: "ergebnis-blau@test.local", kurz: "b" },
  { name: "Ergebnis Gelb", captain: "ergebnis-gelb@test.local", kurz: "g" },
  { name: "Ergebnis Grün", captain: "ergebnis-gruen@test.local", kurz: "u" },
];

try {
  const aufraeumen = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  await cleanupTestData(aufraeumen, "ergebnis-");
  await aufraeumen.end();
  await setSetting(null, "payments_enabled", false);

  const veranstalter = await konto("ergebnis-veranstalter@test.local", "Ergebnis Veranstalter");
  await db.update(users).set({ isOrganizer: true }).where(eq(users.id, veranstalter));
  const now = Date.now();
  const turnier = await createTournament(veranstalter, {
    name: "Ergebnis Cup",
    city: "Essen",
    venueText: "Testhalle Ergebnis",
    startsAt: new Date(now + 5 * 86_400_000),
    registrationDeadline: new Date(now + 2 * 86_400_000),
    maxTeams: 4,
    durationMin: 120,
    isPrivate: false,
  });

  const captains: { userId: string; teamId: string }[] = [];
  for (const t of TEAMS) {
    const captainId = await konto(t.captain, `${t.name} Captain`);
    const team = await createTeam(captainId, { name: t.name, city: "Essen", strength: 3 });
    const mitspieler: string[] = [];
    for (let i = 2; i <= 4; i++) mitspieler.push(await konto(`ergebnis-${t.kurz}${i}@test.local`, `${t.name} Spieler ${i}`));
    await db.insert(teamMembers).values(mitspieler.map((userId) => ({ teamId: team.id, userId, role: "player" as const }))).onConflictDoNothing();
    await registerTeam(captainId, turnier.id, team.id);
    for (const userId of mitspieler) await joinAsPlayer(userId, turnier.id, team.id);
    captains.push({ userId: captainId, teamId: team.id });
  }
  for (const c of captains) await setRosterComplete(c.userId, turnier.id, true);

  // Spiele der ersten Runde in die Vergangenheit legen (nur diese Spiele; das Turnier bleibt unverändert)
  const verknuepft = await db.select({ matchId: tournamentMatches.matchId }).from(tournamentMatches).where(and(eq(tournamentMatches.tournamentId, turnier.id), eq(tournamentMatches.round, 1)));
  const ids = verknuepft.map((r) => r.matchId).filter((x): x is string => Boolean(x));
  if (ids.length) await db.update(matches).set({ startsAt: new Date(now - 30 * 60_000) }).where(inArray(matches.id, ids));

  console.log("Seed Turnier-Ergebnis vorbereitet (Zahlungen AUS).");
  console.log(`  Turnier: /turniere/${turnier.id} (${ids.length} Spiele im Spielplan).`);
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“: ergebnis-captain@test.local (Captain von „Ergebnis Rot“).");
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
