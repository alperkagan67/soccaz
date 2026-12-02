// Test-Helfer für die Team-Pflicht (Anwaltspaket): Eine neue Turnier-Anmeldung braucht ein vollständiges Team (mindestens MIN_PLAYERS_PER_TEAM Mitglieder).
// Eigene Datei, damit die geteilte helpers.ts unverändert bleibt.
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { teamMembers } from "@/db/schema";
import { MIN_READY_PER_TEAM } from "@/lib/lobby-rules";
import { makeTeam, makeUser } from "./helpers";

/** Füllt ein bestehendes Team bis auf `mitglieder` Mitglieder auf (zählt die vorhandenen mit, tut nichts bei einem vollen Team). Liefert die neu angelegten Spieler. */
export async function fuelleTeam(teamId: string, mitglieder: number = MIN_READY_PER_TEAM) {
  const [{ n }] = await db.select({ n: count() }).from(teamMembers).where(eq(teamMembers.teamId, teamId));
  const neu = [];
  for (let i = n; i < mitglieder; i++) {
    const p = await makeUser("vt");
    await db.insert(teamMembers).values({ teamId, userId: p.id, role: "player" });
    neu.push(p);
  }
  return neu;
}

/** Ein neues Team mit Captain und genug Spielern (Standard: so viele, wie eine Turnier-Anmeldung braucht). Liefert Team und die weiteren Mitglieder. */
export async function makeVollesTeam(adminId: string, name: string, mitglieder: number = MIN_READY_PER_TEAM) {
  const team = await makeTeam(adminId, name);
  const weitere = await fuelleTeam(team.id, mitglieder);
  return { team, weitere };
}
