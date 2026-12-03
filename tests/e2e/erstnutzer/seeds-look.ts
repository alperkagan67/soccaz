import { run, seedUser } from "../helpers";
import { query } from "../helpers-db";

// Seed-Helfer für den Erstnutzer-Gesamtlauf mit Look AN (docs/design/look-erstnutzer-plan.md). Nur Testdaten per SQL; jeder Helfer gibt eine Aufräum-Funktion zurück.
// Dieser Ordner wird von der CI NICHT ausgeführt (kein Shard); Lauf nur mit E2E_ERSTNUTZER=1.
// Bei Bildläufen (BILDER_ZIEL) tragen die Seeds lesbare Demo-Namen statt Testkennungen (Prüfer sollen keine Testnamen sehen); das Suffix (2 Zeichen der Lauf-Kennung) hält die Namen eindeutig.
const lesbar = Boolean(process.env.BILDER_ZIEL);
const suffix = run.slice(-2);

/** Liga mit zwei Teams (Tabelle mit Zeilen), Gast-sichtbar. */
export async function seedLiga(key: string) {
  const [liga] = await query<{ id: string }>(
    "insert into leagues (name, city, starts_on, ends_on, status, open_join) values ($1, 'Essen', (now() - interval '10 days')::date, (now() + interval '50 days')::date, 'active', false) returning id",
    [lesbar ? `Hallenliga Ruhr ${suffix}` : `Look-Liga ${key} ${run}`],
  );
  const teamIds: string[] = [];
  const userIds: string[] = [];
  for (let i = 1; i <= 2; i++) {
    const u = await seedUser(`${key}l${i}`, lesbar ? ["Jonas Weber", "Mehmet Kaya"][i - 1] : `Liga Captain ${key}${i}`);
    userIds.push(u);
    const [t] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [lesbar ? `${["SC Westfalia Essen", "FC Rheinstahl Bottrop"][i - 1]} ${suffix}` : `Liga ${key}${i} ${run}`, `liga-${key}${i}-${run}`.toLowerCase(), u]);
    await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [t.id, u]);
    await query("insert into league_teams (league_id, team_id) values ($1, $2)", [liga.id, t.id]);
    teamIds.push(t.id);
  }
  return {
    id: liga.id,
    name: lesbar ? `Hallenliga Ruhr ${suffix}` : `Look-Liga ${key} ${run}`,
    aufraeumen: async () => {
      await query("delete from league_teams where league_id = $1", [liga.id]);
      await query("delete from leagues where id = $1", [liga.id]);
      for (const t of teamIds) {
        await query("delete from team_members where team_id = $1", [t]);
        await query("delete from teams where id = $1", [t]);
      }
    },
  };
}

/** Profi-Tag (offen) mit einem Profi-Team. */
export async function seedProfiTag(key: string) {
  const u = await seedUser(`${key}pt`, lesbar ? "Lena Schmidt" : `Profi Captain ${key}`);
  const [team] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [lesbar ? `Ruhr Profis ${suffix}` : `Profis ${key} ${run}`, `profis-${key}-${run}`.toLowerCase(), u]);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.id, u]);
  const [ev] = await query<{ id: string }>(
    "insert into pro_events (title, description, pro_team_id, city, starts_at, slots, slot_minutes, apply_until, status) values ($1, 'Look-Gesamtlauf', $2, 'Essen', now() + interval '12 days', 3, 60, now() + interval '8 days', 'open') returning id",
    [lesbar ? `Profi-Tag Ruhrgebiet ${suffix}` : `Look-Profi-Tag ${key} ${run}`, team.id],
  );
  return {
    id: ev.id,
    title: lesbar ? `Profi-Tag Ruhrgebiet ${suffix}` : `Look-Profi-Tag ${key} ${run}`,
    aufraeumen: async () => {
      await query("delete from pro_applications where event_id = $1", [ev.id]);
      await query("delete from pro_events where id = $1", [ev.id]);
      await query("delete from team_members where team_id = $1", [team.id]);
      await query("delete from teams where id = $1", [team.id]);
    },
  };
}
