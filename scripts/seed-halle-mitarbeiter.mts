// Erstnutzer-Test AC-18 (nur lokal): Hallenkonto mit einer Halle und genau einem Zugang (der Prüfer lädt einen Mitarbeiter ein).
// Aufruf: npx tsx --env-file=.env.local scripts/seed-halle-mitarbeiter.mts
// Erfundene Daten, keine Schalter, keine Einstellungen, keine fremden Daten. Konto und Halle werden wiederverwendet; die Zugänge der Halle werden auf genau einen zurückgesetzt.
// Hinweis: das globale Aufräumen der E2E-Läufe löscht Konten @test.local samt Zugang; danach den Seed erneut ausführen.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import pg from "pg";
import { assertSeedAllowed } from "./lib/seed-guard";

let target: { host: string; port: string; database: string };
try {
  target = assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

export const HALLENKONTO = "hallenchef-ac18@test.local";
const HALLE = "Testhalle AC18";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const user = await pool.query(
    `insert into users (email, name, city, onboarded_at, age_confirmed_at, terms_accepted_at) values ($1, 'Hallenchef AC18', 'Essen', now(), now(), now())
     on conflict (email) do update set onboarded_at = coalesce(users.onboarded_at, now()), age_confirmed_at = coalesce(users.age_confirmed_at, now()), terms_accepted_at = coalesce(users.terms_accepted_at, now()) returning id`,
    [HALLENKONTO],
  );
  const chef = user.rows[0].id as string;
  const found = await pool.query("select id from venues where name = $1 and source = 'manual'", [HALLE]);
  let halle = found.rows[0]?.id as string | undefined;
  if (halle) await pool.query("update venues set active = true, approval_status = 'approved', is_partner = true where id = $1", [halle]);
  else halle = (await pool.query("insert into venues (name, city, address, court_count, is_partner, active, approval_status, source) values ($1, 'Essen', 'Hallenweg 1', 2, true, true, 'approved', 'manual') returning id", [HALLE])).rows[0].id as string;
  await pool.query("delete from venue_access where venue_id = $1", [halle]);
  await pool.query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [halle, chef]);
  await pool.query("update venues set manager_user_id = $2 where id = $1", [halle, chef]);
  console.log(`Seed AC-18 fertig (${target.database}). Hallenkonto: ${HALLENKONTO}; Halle: "${HALLE}" mit genau einem Zugang (dem Hallenkonto).`);
  console.log("Einstieg: /halle (Meine Halle), dann Mitarbeiter einladen.");
} finally {
  await pool.end();
}
process.exit(0);
