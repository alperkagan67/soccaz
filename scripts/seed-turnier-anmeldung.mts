// Bereitet die lokale Datenbank für den Erstnutzer-Test B7 "Turnier-Anmeldung als Captain" vor (nur lokal, erfundene Daten; Plan: docs/ux/erstnutzer-b7-turnier-anmeldung.md).
//   npx tsx --env-file=.env.local scripts/seed-turnier-anmeldung.mts
// Konten (alle @test.local, Anmelden über /anmelden mit "Als Dev-Nutzer anmelden"), alle mit abgeschlossenem Willkommen:
//   anmeldung-captain@test.local   : Captain von "Anmeldung Team Eins" (4 Mitglieder)               -> B7a
//   anmeldung-captain2@test.local  : Captain von "Anmeldung Zwei A" und "Anmeldung Zwei B" (je 4)  -> B7b
//   anmeldung-klein@test.local     : Captain von "Anmeldung Klein" (nur 3 Mitglieder)              -> B7c
//   anmeldung-mitglied@test.local  : Mitglied (Spieler) von "Anmeldung Team Eins"                  -> B7d
//   anmeldung-veranstalter@test.local : freigeschalteter Veranstalter, legt die Turniere an
// Turniere (Anmeldung läuft, Anmeldeschluss in 5 Tagen, Start in 8 Tagen, 8 Plätze, kostenlos): zwei Turniere. Der Seed legt beide Turniere PRIVAT an (Standard von createTournament; öffentlich nur mit dem Haken „öffentlich“ im Assistenten, tournament-actions.ts): sie stehen nicht in /turniere,
// der Zugang ist der Einladungslink; das Skript gibt beide Links aus (Link A und Link B).
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (anmeldung-*@test.local) mit ihren Daten und legt alles neu an. Keine Schalter werden geändert.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import pg from "pg";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { teamMembers, users } from "../src/db/schema";
import { tournaments } from "../src/db/schema-league";
import { cleanupTestData } from "../tests/cleanup";
import { createTeam } from "../src/server/teams";
import { createTournament } from "../src/server/tournaments";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten: nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, nie NODE_ENV=production, keine Query-Parameter.
try {
  assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

const TAG = 24 * 3_600_000;

async function konto(email: string, name: string, organizer = false) {
  const jetzt = new Date();
  const [u] = await db
    .insert(users)
    .values({ email, name, city: "Essen", position: "Flexibel", isOrganizer: organizer, onboardedAt: jetzt, ageConfirmedAt: jetzt, termsAcceptedAt: jetzt })
    .returning();
  return u;
}

/** Team mit dem Captain und `mitglieder` weiteren Spielern (die Mitglieder bekommen eigene Konten anmeldung-m-*). */
async function team(captainId: string, name: string, mitglieder: number, vorhanden: Array<{ id: string }> = []) {
  const t = await createTeam(captainId, { name, city: "Essen", strength: 3 });
  const weitere = [...vorhanden];
  while (weitere.length < mitglieder) {
    const nr = (await db.select({ id: users.id }).from(users).where(eq(users.city, "Essen"))).length;
    weitere.push(await konto(`anmeldung-m-${Date.now().toString(36)}-${nr}-${weitere.length}@test.local`, `Mitspieler ${name} ${weitere.length + 1}`));
  }
  for (const u of weitere) await db.insert(teamMembers).values({ teamId: t.id, userId: u.id, role: "player" }).onConflictDoNothing();
  return t;
}

try {
  const aufraeumen = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  await cleanupTestData(aufraeumen, "anmeldung-");
  await aufraeumen.end();

  const veranstalter = await konto("anmeldung-veranstalter@test.local", "Anmeldung Veranstalter", true);
  const captain = await konto("anmeldung-captain@test.local", "Anmeldung Captain");
  const captain2 = await konto("anmeldung-captain2@test.local", "Anmeldung Captain Zwei");
  const klein = await konto("anmeldung-klein@test.local", "Anmeldung Klein");
  const mitglied = await konto("anmeldung-mitglied@test.local", "Anmeldung Mitglied");

  await team(captain.id, "Anmeldung Team Eins", 3, [mitglied]); // Captain + Mitglied + 2 weitere = 4
  await team(captain2.id, "Anmeldung Zwei A", 3);
  await team(captain2.id, "Anmeldung Zwei B", 3);
  await team(klein.id, "Anmeldung Klein", 2); // Captain + 2 = nur 3: für B7c

  const jetzt = Date.now(); // EIN Zeitpunkt: der Anmeldeschluss liegt sicher vor Start minus 48 Stunden (Vorlauf-Regel in createTournament)
  const gemeinsam = { city: "Essen", startsAt: new Date(jetzt + 8 * TAG), registrationDeadline: new Date(jetzt + 5 * TAG), maxTeams: 8, durationMin: 120, hourlyCents: 0 };
  const offen = await createTournament(veranstalter.id, { ...gemeinsam, name: "Anmeldung Hallenturnier Essen" });
  const privat = await createTournament(veranstalter.id, { ...gemeinsam, name: "Anmeldung Link-Turnier Essen", isPrivate: true });
  const [ta] = await db.select({ inviteToken: tournaments.inviteToken }).from(tournaments).where(eq(tournaments.id, offen.id));
  const [tb] = await db.select({ inviteToken: tournaments.inviteToken }).from(tournaments).where(eq(tournaments.id, privat.id));

  console.log("Seed Turnier-Anmeldung vorbereitet (keine Schalter geändert).");
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“ und einer dieser E-Mail-Adressen:");
  console.log("    anmeldung-captain@test.local   (B7a: Captain, ein Team mit 4 Mitgliedern)");
  console.log("    anmeldung-captain2@test.local  (B7b: Captain zweier Teams)");
  console.log("    anmeldung-klein@test.local     (B7c: Captain, Team mit nur 3 Mitgliedern)");
  console.log("    anmeldung-mitglied@test.local  (B7d: Mitglied, kein Captain)");
  console.log("  Der Seed legt private Turniere an (nicht in /turniere); Start ist der Einladungslink des Veranstalters:");
  console.log("    Link A „Anmeldung Hallenturnier Essen“: /turniere/" + offen.id + "?t=" + (ta?.inviteToken ?? "<kein Token>"));
  console.log("    Link B „Anmeldung Link-Turnier Essen“:  /turniere/" + privat.id + "?t=" + (tb?.inviteToken ?? "<kein Token>"));
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
