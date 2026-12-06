import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { dbUrlAllowed } from "../../scripts/db-roles.mjs";

// Migration 0067 (eindeutiger Index matches.request_id) und Rückfall in einer Wegwerf-Datenbank: je Spielsuche höchstens ein Spiel, Spiele ohne Suche beliebig oft, die Suche nach der
// Lobby nutzt den Index; die Vorab-Abfrage findet Doppelte; mit Doppelten bricht die Anweisung der Migration ab und ändert nichts; der Rückfall entfernt nur den Index und ist wiederholbar.
const base = new URL(process.env.DATABASE_URL ?? "postgres://x@127.0.0.1/x");
const name = `soccaz_down0067_test_${process.pid}`;
const adminUrl = new URL(base);
adminUrl.pathname = "/postgres";
const scratchUrl = new URL(base);
scratchUrl.pathname = "/" + name;
let admin: pg.Client;
let scratch: pg.Client;

const downStatements = readFileSync("drizzle/down/0067_down.sql", "utf8").split("--> statement-breakpoint");
const runDown = async () => {
  for (const s of downStatements) await scratch.query(s);
};
const VORAB = "select request_id from matches where request_id is not null group by request_id having count(*) > 1";
const migrate = () => spawnSync("node", ["node_modules/drizzle-kit/bin.cjs", "migrate"], { env: { ...process.env, DATABASE_URL: scratchUrl.toString() }, encoding: "utf8", timeout: 240_000 });
const indexDef = async () => (await scratch.query("select indexdef from pg_indexes where schemaname = 'public' and indexname = 'matches_request_id_unique'")).rows[0]?.indexdef as string | undefined;

const KONTO = "00000000-0000-0000-0000-000000006700";
const TEAM_A = "00000000-0000-0000-0000-0000000067a1";
const TEAM_B = "00000000-0000-0000-0000-0000000067b1";
const SUCHE = "00000000-0000-0000-0000-000000006701";
const spiel = (requestId: string | null) => scratch.query("insert into matches (request_id, home_team_id, away_team_id, starts_at, duration_min) values ($1, $2, $3, now(), 60)", [requestId, TEAM_A, TEAM_B]);
const anzahl = async () => (await scratch.query("select count(*)::int as n from matches")).rows[0].n as number;

beforeAll(async () => {
  if (!dbUrlAllowed(base.toString())) throw new Error("nur lokale Datenbank");
  admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`drop database if exists "${name}" with (force)`);
  await admin.query(`create database "${name}"`);
  const r = migrate();
  if (r.status !== 0) throw new Error("Migration der Wegwerf-Datenbank fehlgeschlagen: " + (r.stdout + r.stderr).slice(-300));
  scratch = new pg.Client({ connectionString: scratchUrl.toString() });
  await scratch.connect();
  await scratch.query("insert into users (id, email, name) values ($1, 'a@0067.test', 'A')", [KONTO]);
  await scratch.query("insert into teams (id, name, slug, city, created_by) values ($1, 'A', 'a-0067', 'Essen', $3), ($2, 'B', 'b-0067', 'Essen', $3)", [TEAM_A, TEAM_B, KONTO]);
  await scratch.query("insert into match_requests (id, team_id, city, starts_at) values ($1, $2, 'Essen', now())", [SUCHE, TEAM_A]);
}, 280_000);
afterAll(async () => {
  if (scratch) await scratch.end().catch(() => null);
  if (admin) {
    await admin.query(`drop database if exists "${name}" with (force)`).catch(() => null);
    await admin.end().catch(() => null);
  }
});

describe("Migration 0067: eindeutiger Index auf matches.request_id", () => {
  it("je Spielsuche höchstens ein Spiel; Spiele ohne Suche beliebig oft", async () => {
    expect(await indexDef()).toMatch(/^CREATE UNIQUE INDEX .*\(request_id\)$/);
    await spiel(SUCHE);
    await expect(spiel(SUCHE)).rejects.toMatchObject({ code: "23505" });
    await spiel(null);
    await spiel(null);
    expect(await anzahl()).toBe(3);
  });

  it("die Suche nach dem Spiel einer Anfrage kann den Index nutzen", async () => {
    await scratch.query("set enable_seqscan = off");
    const plan = (await scratch.query(`explain select id from matches where request_id = '${SUCHE}'`)).rows.map((r) => r["QUERY PLAN"]).join("\n");
    await scratch.query("reset enable_seqscan");
    expect(plan).toMatch(/matches_request_id_unique/);
  });

  it("Rückfall entfernt nur den Index und ist wiederholbar; mit Doppelten bricht die Anweisung der Migration ab, ohne etwas zu ändern", async () => {
    await runDown();
    expect(await indexDef()).toBeUndefined();
    await runDown();
    await spiel(SUCHE); // zweites Spiel zur selben Suche, jetzt möglich
    expect((await scratch.query(VORAB)).rows).toEqual([{ request_id: SUCHE }]);
    const vorher = await anzahl();
    await expect(scratch.query(readFileSync("drizzle/0067_match_request_id_unique.sql", "utf8"))).rejects.toMatchObject({ code: "23505" }); // dieselbe Anweisung, die der Migrator ausführt
    expect(await indexDef()).toBeUndefined();
    expect(await anzahl()).toBe(vorher);
  }, 280_000);
});
