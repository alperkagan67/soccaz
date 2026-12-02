// Erstnutzer-Test F3 "Ich möchte eine Anfrage zusagen oder ablehnen" (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-halle-anfrage.mts
// Schreibt: eine FREIGEGEBENE Halle "Testhalle Anfrage" (Essen) ohne Öffnungszeiten ("Zeiten auf Anfrage") mit Hallenzugang für das Konto anfrage-wirt@test.local; zwei Teams mit je einem
// Captain (anfrage-a@test.local, anfrage-b@test.local); ein angenommenes Spiel in der Zukunft, dessen Hallen-Anfrage an die Halle läuft (Status "pending", Antwortfrist 12 Stunden).
// Keine Schalter, keine Einstellungen. Anmelden über /anmelden mit "Als Dev-Nutzer anmelden" und anfrage-wirt@test.local, Start /halle.
// Der Server braucht TURNIER_ONLY=0 (im Turnier-Betrieb sind Spielanfragen gesperrt und ausgeblendet).
// Hinweis: Gibt es in der Test-Datenbank weitere freigegebene Hallen in Essen, stehen sie mit in der Auswahl; die Anfrage an die Testhalle bleibt trotzdem offen, bis sie antwortet.
// Jeder Lauf entfernt zuerst die eigenen Konten (anfrage-*@test.local) mit Teams und Spielen und setzt die eigene Halle zurück.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { eq } from "drizzle-orm";
import pg from "pg";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { createTeam } from "../src/server/teams";
import { acceptRequest, createRequest } from "../src/server/requests";
import { startHallCheck } from "../src/server/veto";
import { cleanupTestData } from "../tests/cleanup";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten: nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, nie NODE_ENV=production, keine Query-Parameter.
let target: { host: string; port: string; database: string };
try {
  target = assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

const HALLE_NAME = "Testhalle Anfrage";

async function konto(email: string, name: string) {
  const [vorhanden] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (vorhanden) return vorhanden.id;
  const [neu] = await db
    .insert(users)
    .values({ email, name, city: "Essen", position: "Flexibel", onboardedAt: new Date(), ageConfirmedAt: new Date(), termsAcceptedAt: new Date() })
    .returning({ id: users.id });
  return neu.id;
}

/** Der nächste Samstag, mindestens vier Tage voraus, 18:00 UTC (Samstagabend in Berlin). */
function naechsterSamstagabend(): Date {
  const d = new Date(Date.now() + 4 * 86_400_000);
  while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCHours(18, 0, 0, 0);
  return d;
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
try {
  await cleanupTestData(pool, "anfrage-");
  const wirt = await konto("anfrage-wirt@test.local", "Anfrage Wirt");
  const capA = await konto("anfrage-a@test.local", "Anfrage Captain A");
  const capB = await konto("anfrage-b@test.local", "Anfrage Captain B");

  // Halle samt Zugang (eigene Halle: nur diese wird zurückgesetzt)
  const client = await pool.connect();
  try {
    await client.query("begin");
    let {
      rows: [v],
    } = await client.query("select id from venues where name = $1 and source = 'manual'", [HALLE_NAME]);
    if (!v) {
      ({
        rows: [v],
      } = await client.query(
        `insert into venues (name, city, address, court_count, is_partner, active, approval_status, source)
         values ($1, 'Essen', 'Hallenweg 3', 2, true, true, 'approved', 'manual') returning id`,
        [HALLE_NAME],
      ));
    } else {
      await client.query("update venues set active = true, approval_status = 'approved', is_partner = true, court_count = 2 where id = $1", [v.id]);
    }
    await client.query("delete from venue_access where venue_id = $1", [v.id]);
    await client.query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [v.id, wirt]);
    await client.query("delete from venue_opening_hours where venue_id = $1", [v.id]);
    await client.query("delete from venue_closures where venue_id = $1", [v.id]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }

  // Zwei Teams, ein Gesuch, angenommen: das Spiel steht fest, die Halle wird angefragt
  const teamA = await createTeam(capA, { name: "Anfrage Rot", city: "Essen", strength: 3 });
  const teamB = await createTeam(capB, { name: "Anfrage Blau", city: "Essen", strength: 3 });
  const request = await createRequest(capA, { teamId: teamA.id, city: "Essen", startsAt: naechsterSamstagabend(), durationMin: 60, strength: 3, visibility: "public" });
  const match = await acceptRequest(capB, request.id, teamB.id);
  await db.transaction(async (tx) => {
    await startHallCheck(tx, match, "Essen");
  });
  const { rows } = await pool.query("select count(*)::int as n from match_hall_requests r join venues v on v.id = r.venue_id where r.match_id = $1 and v.name = $2 and r.status = 'pending'", [match.id, HALLE_NAME]);

  console.log(`Seed Halle-Anfrage fertig (${target.database}): Halle "${HALLE_NAME}", Konto anfrage-wirt@test.local mit Hallenzugang; offene Anfragen an diese Halle: ${rows[0].n}.`);
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“: anfrage-wirt@test.local, Start /halle. Server für den Test: TURNIER_ONLY=0 (nur Testlauf).");
  console.log(`  Spiel: /lobby/${match.id}`);
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exitCode = 1;
} finally {
  await pool.end();
}
process.exit(process.exitCode ?? 0);
