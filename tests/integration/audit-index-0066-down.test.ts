import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { dbUrlAllowed } from "../../scripts/db-roles.mjs";

// Migration 0066 (Index audit_log (actor_id, action, at) für die Einspringer-Grenzen) und Rückfall in einer Wegwerf-Datenbank: Index vorhanden, genau auf den drei Spalten in dieser Reihenfolge,
// die Abfrage der Grenzen nutzt ihn; der Rückfall entfernt nur den Index, lässt die Zeilen unberührt und ist wiederholbar.
const base = new URL(process.env.DATABASE_URL ?? "postgres://x@127.0.0.1/x");
const name = `soccaz_down0066_test_${process.pid}`;
const adminUrl = new URL(base);
adminUrl.pathname = "/postgres";
const scratchUrl = new URL(base);
scratchUrl.pathname = "/" + name;
let admin: pg.Client;
let scratch: pg.Client;

const downStatements = readFileSync("drizzle/down/0066_down.sql", "utf8").split("--> statement-breakpoint");
const runDown = async (c: pg.Client) => {
  for (const s of downStatements) await c.query(s);
};
const indexDef = async (c: pg.Client) => (await c.query("select indexdef from pg_indexes where schemaname = 'public' and tablename = 'audit_log' and indexname = 'audit_actor_action_at_idx'")).rows[0]?.indexdef as string | undefined;

beforeAll(async () => {
  if (!dbUrlAllowed(base.toString())) throw new Error("nur lokale Datenbank");
  admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`drop database if exists "${name}" with (force)`);
  await admin.query(`create database "${name}"`);
  const r = spawnSync("node", ["node_modules/drizzle-kit/bin.cjs", "migrate"], { env: { ...process.env, DATABASE_URL: scratchUrl.toString() }, encoding: "utf8", timeout: 240_000 });
  if (r.status !== 0) throw new Error("Migration der Wegwerf-Datenbank fehlgeschlagen: " + (r.stdout + r.stderr).slice(-300));
  scratch = new pg.Client({ connectionString: scratchUrl.toString() });
  await scratch.connect();
}, 280_000);
afterAll(async () => {
  if (scratch) await scratch.end().catch(() => null);
  if (admin) {
    await admin.query(`drop database if exists "${name}" with (force)`).catch(() => null);
    await admin.end().catch(() => null);
  }
});

describe("Migration 0066: audit_log-Index (actor_id, action, at)", () => {
  it("der Index liegt auf actor_id, action, at (in dieser Reihenfolge); die Abfrage der Einspringer-Grenzen kann ihn nutzen", async () => {
    expect(await indexDef(scratch)).toMatch(/\(actor_id, action, at\)/);
    await scratch.query("insert into users (id, email, name) values ('00000000-0000-0000-0000-000000000066', 'a@0066.test', 'A')");
    await scratch.query("insert into audit_log (actor_id, action, entity, entity_id) select '00000000-0000-0000-0000-000000000066', 'x' || (g % 7), 'e', g::text from generate_series(1, 3000) g");
    await scratch.query("analyze audit_log");
    await scratch.query("set enable_seqscan = off");
    const plan = (await scratch.query("explain select count(*) from audit_log where actor_id = '00000000-0000-0000-0000-000000000066' and action = 'x3' and at > now() - interval '1 day'")).rows.map((r) => r["QUERY PLAN"]).join("\n");
    await scratch.query("reset enable_seqscan");
    expect(plan).toMatch(/audit_actor_action_at_idx/);
  });

  it("Rückfall entfernt nur den Index, die Zeilen bleiben; zweimal ausführbar", async () => {
    const vorher = (await scratch.query("select count(*)::int as n from audit_log")).rows[0].n as number;
    await runDown(scratch);
    expect(await indexDef(scratch)).toBeUndefined();
    await runDown(scratch);
    expect((await scratch.query("select count(*)::int as n from audit_log")).rows[0].n).toBe(vorher);
    expect(await scratch.query("select 1 from pg_indexes where indexname = 'audit_entity_idx'")).toHaveProperty("rowCount", 1);
  });
});
