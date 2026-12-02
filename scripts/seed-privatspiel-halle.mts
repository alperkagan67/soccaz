// Erstnutzer-Test AC-19 (nur lokal): Veranstalter-Konto, Hallen mit und ohne Zugang, drei Privatspiele (Halle abgelehnt, Halle ohne Antwort abgelaufen, Halle muss noch antworten).
// Aufruf: npx tsx --env-file=.env.local scripts/seed-privatspiel-halle.mts
// Erfundene Daten, keine Schalter, keine Einstellungen, keine fremden Daten. Jeder Aufruf legt neue Privatspiele an; die Konten und Hallen werden wiederverwendet.
// Hinweis: das globale Aufräumen der E2E-Läufe löscht Konten @test.local samt Zugang; danach den Seed erneut ausführen.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import pg from "pg";
import { currentRoundOf } from "../src/server/evidence";
import { db } from "../src/db";
import { createPrivateGame } from "../src/server/privategame";
import { vollesSeedTeam } from "./lib/seed-team";
import { advanceVetos, answerHallRequest } from "../src/server/veto";
import { assertSeedAllowed } from "./lib/seed-guard";

let target: { host: string; port: string; database: string };
try {
  target = assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

export const VERANSTALTER = "veranstalter-ac19@test.local";
export const WIRT = "hallenwirt-ac19@test.local";
const MIT = "Testhalle AC19 mit Zugang";
const OHNE = "Testhalle AC19 ohne Zugang";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
async function user(email: string, name: string): Promise<string> {
  const { rows } = await pool.query(
    `insert into users (email, name, city, onboarded_at, age_confirmed_at, terms_accepted_at) values ($1, $2, 'Essen', now(), now(), now())
     on conflict (email) do update set onboarded_at = coalesce(users.onboarded_at, now()), age_confirmed_at = coalesce(users.age_confirmed_at, now()), terms_accepted_at = coalesce(users.terms_accepted_at, now()) returning id`,
    [email, name],
  );
  return rows[0].id;
}
async function halle(name: string): Promise<string> {
  const found = await pool.query("select id from venues where name = $1 and source = 'manual'", [name]);
  if (found.rows[0]) {
    await pool.query("update venues set active = true, approval_status = 'approved', is_partner = true where id = $1", [found.rows[0].id]);
    return found.rows[0].id;
  }
  const { rows } = await pool.query(
    "insert into venues (name, city, address, court_count, is_partner, active, approval_status, source) values ($1, 'Essen', 'Hallenweg 1', 2, true, true, 'approved', 'manual') returning id",
    [name],
  );
  return rows[0].id;
}

try {
  const org = await user(VERANSTALTER, "Veranstalter AC19");
  const wirt = await user(WIRT, "Hallenwirt AC19");
  const mit = await halle(MIT);
  await halle(OHNE);
  await pool.query("delete from venue_access where venue_id = $1", [mit]);
  await pool.query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [mit, wirt]);
  const tage = (n: number, stunde = 19) => {
    const d = new Date(Date.now() + n * 86_400_000);
    d.setUTCHours(stunde - 1, 0, 0, 0); // 19 Uhr Berlin im Winter
    return d;
  };
  const teamId = await vollesSeedTeam(org, "ac19-", "Halle Team"); // ein vollständiges Team für alle Spiele dieses Seeds (Team-Pflicht)
  const neu = (n: number) => createPrivateGame(org, { teamId, city: "Essen", venueText: "", venueId: mit, startsAt: tage(n), durationMin: 60, maxPlayers: 10, rentCents: 8000 });
  const abgelehnt = await neu(3);
  await answerHallRequest(wirt, abgelehnt.match.id, mit, false, { reasonCode: "belegt", reason: "", round: await currentRoundOf(db, abgelehnt.match.id) });
  const abgelaufen = await neu(4);
  await pool.query("update matches set veto_turn_deadline = now() - interval '1 minute' where id = $1", [abgelaufen.match.id]);
  await advanceVetos(new Date());
  const wartet = await neu(5);
  console.log(`Seed AC-19 fertig (${target.database}). Veranstalter: ${VERANSTALTER}; Hallenwirt: ${WIRT}; Hallen: "${MIT}" (mit Zugang), "${OHNE}" (ohne Zugang), Stadt Essen.`);
  console.log(`Privatspiel Halle abgelehnt: /lobby/${abgelehnt.match.id}`);
  console.log(`Privatspiel Halle abgelaufen: /lobby/${abgelaufen.match.id}`);
  console.log(`Privatspiel Halle muss noch antworten: /lobby/${wartet.match.id}`);
  console.log("Neues Spiel mit Hallenwahl: /app/privatspiel/neu");
} finally {
  await pool.end();
  await db.$client?.end?.().catch?.(() => {});
}
process.exit(0);
