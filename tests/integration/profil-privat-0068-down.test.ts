import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { dbUrlAllowed } from "../../scripts/db-roles.mjs";

// Migration 0068 (neue Profile standardmäßig privat, Spalte "In Ranglisten anzeigen") und Rückfall in einer Wegwerf-Datenbank: neuer Standard, Bestandswerte unverändert, Rückfall zweimal ausführbar.
const base = new URL(process.env.DATABASE_URL ?? "postgres://x@127.0.0.1/x");
const name = `soccaz_down0068_test_${process.pid}`;
const adminUrl = new URL(base);
adminUrl.pathname = "/postgres";
const scratchUrl = new URL(base);
scratchUrl.pathname = "/" + name;
let admin: pg.Client;
let scratch: pg.Client;

const downStatements = readFileSync("drizzle/down/0068_down.sql", "utf8").split("--> statement-breakpoint");
const runDown = async (c: pg.Client) => {
  for (const s of downStatements) await c.query(s);
};
const spalte = async (c: pg.Client) => (await c.query("select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'rankings_visible'")).rows[0].n as number;
const zeile = async (mail: string) => (await scratch.query("select profile_public, profile_guest_visible from users where email = $1", [mail])).rows[0];

beforeAll(async () => {
  if (!dbUrlAllowed(base.toString())) throw new Error("nur lokale Datenbank");
  admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`drop database if exists "${name}" with (force)`);
  await admin.query(`create database "${name}"`);
  const r = spawnSync("node", ["node_modules/drizzle-kit/bin.cjs", "migrate"], { env: { ...process.env, DATABASE_URL: scratchUrl.toString() }, encoding: "utf8", timeout: 200_000 });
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

describe("Migration 0068: neue Profile privat, In Ranglisten anzeigen", () => {
  it("Standard: ein neues Konto ist privat, für Gäste nicht sichtbar und in den Ranglisten angezeigt", async () => {
    await scratch.query("insert into users (email, name) values ('neu@0068.test', 'N')");
    const r = (await scratch.query("select profile_public, profile_guest_visible, rankings_visible from users where email = 'neu@0068.test'")).rows[0];
    expect(r).toEqual({ profile_public: false, profile_guest_visible: false, rankings_visible: true });
  });
  it("ausdrücklich gesetzte Werte bleiben (öffentlich, in Ranglisten abgewählt)", async () => {
    await scratch.query("insert into users (email, name, profile_public, rankings_visible) values ('oeff@0068.test', 'O', true, false)");
    expect((await scratch.query("select profile_public, rankings_visible from users where email = 'oeff@0068.test'")).rows[0]).toEqual({ profile_public: true, rankings_visible: false });
  });
  it("Rückfall: Standard wieder öffentlich, Spalte weg, Bestandswerte unverändert, zweimal ausführbar", async () => {
    await runDown(scratch);
    await runDown(scratch);
    expect(await spalte(scratch)).toBe(0);
    expect(await zeile("neu@0068.test")).toEqual({ profile_public: false, profile_guest_visible: false });
    expect(await zeile("oeff@0068.test")).toEqual({ profile_public: true, profile_guest_visible: false });
    await scratch.query("insert into users (email, name) values ('alt@0068.test', 'A')");
    expect((await zeile("alt@0068.test")).profile_public).toBe(true);
  });
});
