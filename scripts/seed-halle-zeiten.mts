// Erstnutzer-Test F2 "Ich möchte meine Öffnungszeiten ändern und eine Sperrzeit eintragen" (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-halle-zeiten.mts
// Schreibt: eine FREIGEGEBENE Halle "Testhalle Zeiten" (Essen) mit Hallenzugang für das Konto zeiten-wirt@test.local und Öffnungszeiten Montag bis Freitag 17:00 bis 22:00 Uhr,
// ohne Sperrzeiten. Keine Schalter, keine Einstellungen, keine fremden Daten. Anmelden über /anmelden mit "Als Dev-Nutzer anmelden" und zeiten-wirt@test.local, Start /halle.
// Eigener Name, eigene Halle und eigenes Konto (nicht der Seed der Kalender-Seite ohne Öffnungszeiten), damit beide nebeneinander laufen.
// Setzt die Halle bei jedem Aufruf auf diesen Anfangszustand zurück. Hinweis: das globale Aufräumen der E2E-Läufe löscht Konten @test.local samt Zugang; danach den Seed erneut ausführen.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import pg from "pg";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten: nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, keine Query-Parameter.
let target: { host: string; port: string; database: string };
try {
  target = assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

export const WIRT_EMAIL = "zeiten-wirt@test.local";
export const HALLE_NAME = "Testhalle Zeiten";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const {
      rows: [u],
    } = await client.query(
      `insert into users (email, name, city, onboarded_at, age_confirmed_at, terms_accepted_at)
       values ($1, 'Zeiten Wirt', 'Essen', now(), now(), now())
       on conflict (email) do update set name = excluded.name, onboarded_at = coalesce(users.onboarded_at, now()), age_confirmed_at = coalesce(users.age_confirmed_at, now()), terms_accepted_at = coalesce(users.terms_accepted_at, now())
       returning id`,
      [WIRT_EMAIL],
    );
    let {
      rows: [v],
    } = await client.query("select id from venues where name = $1 and source = 'manual'", [HALLE_NAME]);
    if (!v) {
      ({
        rows: [v],
      } = await client.query(
        `insert into venues (name, city, address, court_count, is_partner, active, approval_status, source)
         values ($1, 'Essen', 'Hallenweg 2', 2, true, true, 'approved', 'manual') returning id`,
        [HALLE_NAME],
      ));
    } else {
      await client.query("update venues set active = true, approval_status = 'approved', is_partner = true, court_count = 2 where id = $1", [v.id]);
    }
    // Zugang: höchstens ein offener Zugang je Halle; dieser Seed gehört nur seiner eigenen Halle
    await client.query("delete from venue_access where venue_id = $1", [v.id]);
    await client.query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [v.id, u.id]);
    // Anfangszustand: Montag bis Freitag 17:00 bis 22:00 Uhr, keine Sperrzeiten
    await client.query("delete from venue_opening_hours where venue_id = $1", [v.id]);
    await client.query("delete from venue_closures where venue_id = $1", [v.id]);
    for (const weekday of [1, 2, 3, 4, 5]) {
      await client.query("insert into venue_opening_hours (venue_id, weekday, opens_min, closes_min) values ($1, $2, 1020, 1320)", [v.id, weekday]);
    }
    await client.query("commit");
    console.log(`Seed Halle-Zeiten fertig (${target.database}): Halle "${HALLE_NAME}" freigegeben, Mo bis Fr 17 bis 22 Uhr; Konto ${WIRT_EMAIL} mit Hallenzugang. Start: /halle`);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exitCode = 1;
} finally {
  await pool.end();
}
