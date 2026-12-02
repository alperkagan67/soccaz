// E2E-Helfer für die Team-Pflicht: Eine neue Turnier-Anmeldung braucht ein vollständiges Team (mindestens 4 Mitglieder).
// Eigene Datei: tests/e2e/helpers.ts bleibt unverändert (geschützt).
import { seedUser } from "./helpers";
import { query } from "./helpers-db";

/** Füllt das Team mit diesem Namen bis auf `mitglieder` Mitglieder auf (erfundene @test.local-Konten, Schlüssel `<key>vN`). Liefert die Team-ID. */
export async function fuelleTeamNachName(teamName: string, key: string, mitglieder = 4): Promise<string> {
  const [team] = await query<{ id: string }>("select id from teams where name = $1", [teamName]);
  if (!team) throw new Error(`Team nicht gefunden: ${teamName}`);
  const [{ n }] = await query<{ n: number }>("select count(*)::int as n from team_members where team_id = $1", [team.id]);
  for (let i = n; i < mitglieder; i++) {
    const userId = await seedUser(`${key}v${i}`, `Mitglied ${key} ${i}`);
    await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'player') on conflict do nothing", [team.id, userId]);
  }
  return team.id;
}
