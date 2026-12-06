// E2E-Helfer für die Team-Pflicht: Eine neue Turnier-Anmeldung braucht ein vollständiges Team (mindestens 4 Mitglieder).
// Eigene Datei: tests/e2e/helpers.ts bleibt unverändert (geschützt).
import { createTeam, seedUser } from "./helpers";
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

/** Legt für die angemeldete Person ein vollständiges Team an (Captain = sie selbst, 4 Mitglieder): Voraussetzung für ein neues Privatspiel. Liefert den Teamnamen. */
export async function vollesTeamAnlegen(page: import("@playwright/test").Page, key: string, run: string): Promise<string> {
  const name = `PT ${key} ${run}`.slice(0, 40);
  await createTeam(page, name);
  await fuelleTeamNachName(name, key, 4);
  return name;
}

/**
 * Macht ein per Oberfläche angelegtes Privatspiel zum Altspiel (Veranstalter teilt Einzelspieler ein, Einladungslink für Einzelspieler): Das Heim-Team wird zum Wegwerf-Team
 * "Team Rot" (kind private). So laufen die Szenarien rund um Einzelspieler-Link, Einteilen und Warteliste weiter, ohne dass das neue Spiel zwischen Teams sie berührt.
 * Das echte neue Spiel (Team gegen Team) prüft privatspiel-teams.spec.ts.
 */
export async function alsAltspiel(matchId: string): Promise<void> {
  const [m] = await query<{ home: string }>("select home_team_id as home from matches where id = $1", [matchId]);
  await query("delete from team_members where team_id = $1 and role <> 'admin'", [m.home]);
  await query("update match_participants set team_id = null where match_id = $1 and team_id = $2", [matchId, m.home]); // wie früher: der Veranstalter wartet auf seine Einteilung
  await query("update teams set kind = 'private', name = 'Team Rot', slug = $2 where id = $1", [m.home, `alt-rot-${matchId.slice(0, 8)}`]);
  await query("update teams set name = 'Team Blau' where id = (select away_team_id from matches where id = $1)", [matchId]);
  // der Veranstalter war früher Captain beider Wegwerf-Teams (bestätigt für beide)
  await query("insert into team_members (team_id, user_id, role) select m.away_team_id, tm.user_id, 'admin' from matches m join team_members tm on tm.team_id = m.home_team_id and tm.role = 'admin' where m.id = $1 on conflict do nothing", [matchId]);
}
