// Seed-Hilfe (nur lokal, erfundene Daten): ein VOLLSTÄNDIGES Team für ein Privatspiel. Privatspiele laufen zwischen zwei Teams (Team-Pflicht); ein Captain legt es für sein
// Team an, und das Team braucht dafür genug Mitglieder (Mindestzahl nach Spielformat, höchstens 4). Die Mitglieder bekommen Adressen mit dem Präfix des Seed-Skripts
// (<präfix>mitglied<n>@test.local), damit der Aufräumlauf des Skripts (cleanupTestData) sie mit entfernt.
// Das Skript, das diese Funktion nutzt, ruft vorher assertSeedAllowed auf.
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { teamMembers, teams, users } from "../../src/db/schema";

export async function vollesSeedTeam(captainId: string, praefix: string, name: string, mitglieder = 5): Promise<string> {
  const [captain] = await db.select({ city: users.city }).from(users).where(eq(users.id, captainId));
  const suffix = randomBytes(3).toString("hex");
  const [team] = await db
    .insert(teams)
    .values({ name: `${name} ${suffix}`, slug: `seed-${suffix}-${praefix.replace(/[^a-z0-9]/gi, "")}`.toLowerCase(), city: captain?.city ?? "Essen", createdBy: captainId })
    .returning({ id: teams.id });
  await db.insert(teamMembers).values({ teamId: team.id, userId: captainId, role: "admin" });
  for (let i = 1; i < mitglieder; i++) {
    const email = `${praefix}mitglied${i}-${suffix}@test.local`;
    const [u] = await db
      .insert(users)
      .values({ email, name: `Seed Mitglied ${i}`, city: captain?.city ?? "Essen", position: "Flexibel", onboardedAt: new Date(), ageConfirmedAt: new Date(), termsAcceptedAt: new Date() })
      .returning({ id: users.id });
    await db.insert(teamMembers).values({ teamId: team.id, userId: u.id, role: "player" });
  }
  return team.id;
}
