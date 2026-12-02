// Erstnutzer-Test Zeitwahl und Hallen (nur lokal): eine Teststadt mit genau EINER Halle, die samstags und sonntags geschlossen ist (Mo bis Fr 17 bis 22 Uhr), ein Team mit Leiter-Konto
// und ein Spiel in der Lobby mit offener Terminwahl.
// Aufruf: npx tsx --env-file=.env.local scripts/seed-zeitwahl.mts
// Setzt den Anfangszustand bei jedem Aufruf zurück (Öffnungszeiten, Sperrzeiten, Terminvorschläge und Spielsuchen der Seed-Teams). Erfundene Daten, keine Schalter, keine Einstellungen, keine fremden Daten.
// Hinweis: das globale Aufräumen der E2E-Läufe löscht Konten @test.local; danach den Seed erneut ausführen.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import pg from "pg";
import { CITIES } from "../src/lib/validation";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten (Backlog 56): nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, keine Query-Parameter.
let target: { host: string; port: string; database: string };
try {
  target = assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

export const LEITER_EMAIL = "teamleiter@test.local";
export const GEGNER_EMAIL = "gegner@test.local";
export const HALLE_NAME = "Testhalle Zeitwahl";
export const TEAM_NAME = "Zeitwahl-Team";
export const GEGNER_TEAM_NAME = "Gegner-Team";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const c = await pool.connect();
  try {
    await c.query("begin");
    // Teststadt: die erste Stadt ohne andere aktive Halle (sonst zählen deren Hallen mit und die Samstags-Sperre greift nicht)
    let stadt = "";
    for (const ort of CITIES) {
      if (ort === "Andere (NRW)") continue;
      const { rows } = await c.query("select count(*)::int as n from venues where city = $1 and name <> $2", [ort, HALLE_NAME]);
      if (rows[0].n === 0) {
        stadt = ort;
        break;
      }
    }
    if (!stadt) throw new Error("Keine Stadt ohne Halle in dieser Datenbank gefunden.");

    const nutzer = async (email: string, name: string) =>
      (
        await c.query(
          `insert into users (email, name, city, onboarded_at, age_confirmed_at, terms_accepted_at)
           values ($1, $2, $3, now(), now(), now())
           on conflict (email) do update set name = excluded.name, city = excluded.city, onboarded_at = coalesce(users.onboarded_at, now()), age_confirmed_at = coalesce(users.age_confirmed_at, now()), terms_accepted_at = coalesce(users.terms_accepted_at, now())
           returning id`,
          [email, name, stadt],
        )
      ).rows[0].id as string;
    const leiter = await nutzer(LEITER_EMAIL, "Teamleiter Test");
    const gegner = await nutzer(GEGNER_EMAIL, "Gegner Test");

    const team = async (name: string, slug: string, admin: string) => {
      const { rows } = await c.query("select id from teams where slug = $1", [slug]);
      let id = rows[0]?.id as string | undefined;
      if (!id) id = (await c.query("insert into teams (name, slug, city, created_by) values ($1, $2, $3, $4) returning id", [name, slug, stadt, admin])).rows[0].id;
      else await c.query("update teams set city = $2, name = $3 where id = $1", [id, stadt, name]);
      await c.query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin') on conflict do nothing", [id, admin]);
      return id as string;
    };
    const heim = await team(TEAM_NAME, "zeitwahl-team-test", leiter);
    const gast = await team(GEGNER_TEAM_NAME, "gegner-zeitwahl-team-test", gegner);

    // Die Halle: freigegeben, aktiv, ein Platz, Mo bis Fr 17:00 bis 22:00, Samstag und Sonntag geschlossen
    let { rows: [halle] } = await c.query("select id from venues where name = $1 and source = 'manual'", [HALLE_NAME]);
    if (!halle) {
      ({ rows: [halle] } = await c.query(
        "insert into venues (name, city, address, court_count, is_partner, active, approval_status, source) values ($1, $2, 'Hallenweg 2', 1, true, true, 'approved', 'manual') returning id",
        [HALLE_NAME, stadt],
      ));
    } else {
      await c.query("update venues set city = $2, active = true, approval_status = 'approved', is_partner = true, court_count = 1 where id = $1", [halle.id, stadt]);
    }
    await c.query("delete from venue_opening_hours where venue_id = $1", [halle.id]);
    await c.query("delete from venue_closures where venue_id = $1", [halle.id]);
    await c.query("insert into venue_opening_hours (venue_id, weekday, opens_min, closes_min) select $1, d, 1020, 1320 from generate_series(1, 5) d", [halle.id]);

    // Anfangszustand der Seed-Teams: keine offenen Spielsuchen, kein altes Seed-Spiel
    await c.query("delete from match_requests where team_id = any($1::uuid[])", [[heim, gast]]);
    const { rows: alt } = await c.query("select id from matches where home_team_id = $1 and away_team_id = $2", [heim, gast]);
    for (const m of alt) {
      await c.query("delete from match_options where match_id = $1", [m.id]);
      await c.query("delete from match_participants where match_id = $1", [m.id]);
      await c.query("delete from matches where id = $1", [m.id]);
    }
    // Ein Spiel in der Lobby, Terminwahl offen (ohne Vorschläge): das Heimteam gehört dem Teamleiter
    const {
      rows: [spiel],
    } = await c.query(
      `insert into matches (home_team_id, away_team_id, starts_at, duration_min, visibility, scheduling_open, scheduling_deadline)
       values ($1, $2, now() + interval '14 days', 60, 'public', true, now() + interval '48 hours') returning id`,
      [heim, gast],
    );
    await c.query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3), ($1, $4, $5) on conflict do nothing", [spiel.id, leiter, heim, gegner, gast]);
    await c.query("commit");
    console.log(`Seed Zeitwahl fertig (${target.database}): Teststadt ${stadt}, Halle "${HALLE_NAME}" (nur Mo bis Fr 17 bis 22 Uhr), Konto ${LEITER_EMAIL} (Team "${TEAM_NAME}"), Spiel in der Lobby mit offener Terminwahl: /lobby/${spiel.id}`);
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exitCode = 1;
} finally {
  await pool.end();
}
