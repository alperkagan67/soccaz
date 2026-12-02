import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { dbUrlAllowed } from "../../scripts/db-roles.mjs";

// Migration 0064 (mehrere persönliche Zugänge je Halle) und Rückfall in einer Wegwerf-Datenbank: neue Eindeutigkeit; MIT mehreren offenen Zugängen je Halle bricht der Rückfall ab; sonst baut er zurück, zweimal ausführbar
const base = new URL(process.env.DATABASE_URL ?? "postgres://x@127.0.0.1/x");
const name = `soccaz_down0064_test_${process.pid}`;
const adminUrl = new URL(base);
adminUrl.pathname = "/postgres";
const scratchUrl = new URL(base);
scratchUrl.pathname = "/" + name;
let admin: pg.Client;
let scratch: pg.Client;
let halle = "";
let u1 = "";
let u2 = "";

const downStatements = readFileSync("drizzle/down/0064_down.sql", "utf8").split("--> statement-breakpoint");
const runDown = async (c: pg.Client) => {
  for (const s of downStatements) await c.query(s);
};
const index = async (c: pg.Client, n: string) => (await c.query("select count(*)::int as n from pg_indexes where schemaname = 'public' and indexname = $1", [n])).rows[0].n as number;
const aktiv = (user: string) => scratch.query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [halle, user]);
const einladung = (mail: string) => scratch.query("insert into venue_access (venue_id, invited_email, status) values ($1, $2, 'invited')", [halle, mail]);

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
  halle = (await scratch.query("insert into venues (name, city) values ('H', 'X') returning id")).rows[0].id as string;
  u1 = (await scratch.query("insert into users (email, name) values ('a0064@test.local', 'A') returning id")).rows[0].id as string;
  u2 = (await scratch.query("insert into users (email, name) values ('b0064@test.local', 'B') returning id")).rows[0].id as string;
}, 280_000);
afterAll(async () => {
  if (scratch) await scratch.end().catch(() => null);
  if (admin) {
    await admin.query(`drop database if exists "${name}" with (force)`).catch(() => null);
    await admin.end().catch(() => null);
  }
});

describe("Migration 0064: mehrere Zugänge je Halle", () => {
  it("zwei Konten je Halle gehen, dasselbe Konto nicht zweimal; Einladungen: eine je Adresse (Groß-/Kleinschreibung egal)", async () => {
    await aktiv(u1);
    await aktiv(u2);
    await expect(aktiv(u1)).rejects.toThrow(/venue_access_one_open_per_venue_user/);
    await einladung("Kollege@Test.local");
    await einladung("zweiter@test.local");
    await expect(einladung("kollege@test.local")).rejects.toThrow(/venue_access_one_invite_per_venue_email/);
    expect(await index(scratch, "venue_access_one_open_per_venue")).toBe(0);
  });
  it("Rückfall bricht ab, solange eine Halle mehr als einen offenen Zugang hat; nichts wird geändert", async () => {
    await expect(runDown(scratch)).rejects.toThrow(/Rueckfall 0064 abgebrochen: 1 Hallen/);
    expect(await index(scratch, "venue_access_one_open_per_venue_user")).toBe(1);
    expect(await index(scratch, "venue_access_one_open_per_venue")).toBe(0);
  });
  it("mit höchstens einem offenen Zugang je Halle baut der Rückfall zurück (zweimal ausführbar); danach gilt wieder einer je Halle", async () => {
    await scratch.query("update venue_access set status = 'revoked', revoked_at = now(), invited_email = null where venue_id = $1 and (user_id = $2 or status = 'invited')", [halle, u2]);
    await runDown(scratch);
    await runDown(scratch);
    expect(await index(scratch, "venue_access_one_open_per_venue")).toBe(1);
    expect(await index(scratch, "venue_access_one_open_per_venue_user")).toBe(0);
    expect(await index(scratch, "venue_access_one_invite_per_venue_email")).toBe(0);
    await expect(einladung("neu@test.local")).rejects.toThrow(/venue_access_one_open_per_venue/);
  });
});
