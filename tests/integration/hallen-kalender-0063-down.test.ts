import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { dbUrlAllowed } from "../../scripts/db-roles.mjs";

// Migration 0063 (Öffnungszeiten, Sperrzeiten) und Rückfall in einer Wegwerf-Datenbank: Prüfungen der Tabellen; MIT Zeilen bricht der Rückfall ab; OHNE Zeilen baut er zurück, zweimal ausführbar.
const base = new URL(process.env.DATABASE_URL ?? "postgres://x@127.0.0.1/x");
const name = `soccaz_down0063_test_${process.pid}`;
const adminUrl = new URL(base);
adminUrl.pathname = "/postgres";
const scratchUrl = new URL(base);
scratchUrl.pathname = "/" + name;
let admin: pg.Client;
let scratch: pg.Client;
let halle = "";

const downStatements = readFileSync("drizzle/down/0063_down.sql", "utf8").split("--> statement-breakpoint");
const runDown = async (c: pg.Client) => {
  for (const s of downStatements) await c.query(s);
};
const tabellen = async (c: pg.Client) =>
  (await c.query("select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name in ('venue_opening_hours', 'venue_closures')")).rows[0].n as number;
const stunden = (weekday: number, von: number, bis: number) => scratch.query("insert into venue_opening_hours (venue_id, weekday, opens_min, closes_min) values ($1, $2, $3, $4)", [halle, weekday, von, bis]);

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
}, 280_000);
afterAll(async () => {
  if (scratch) await scratch.end().catch(() => null);
  if (admin) {
    await admin.query(`drop database if exists "${name}" with (force)`).catch(() => null);
    await admin.end().catch(() => null);
  }
});

describe("Migration 0063: Tabellen und Prüfungen", () => {
  it("Wochentag 1 bis 7, Öffnen vor Schließen, höchstens 24:00, je Wochentag eine Zeile", async () => {
    await expect(stunden(0, 600, 700)).rejects.toThrow(/weekday_chk/);
    await expect(stunden(8, 600, 700)).rejects.toThrow(/weekday_chk/);
    await expect(stunden(1, 700, 700)).rejects.toThrow(/range_chk/);
    await expect(stunden(1, -1, 700)).rejects.toThrow(/range_chk/);
    await expect(stunden(1, 600, 1441)).rejects.toThrow(/range_chk/);
    await stunden(7, 0, 1440);
    await expect(stunden(7, 600, 700)).rejects.toThrow(/venue_opening_hours_venue_id_weekday_pk/);
  });
  it("Sperrzeit: Ende nach Beginn", async () => {
    await expect(scratch.query("insert into venue_closures (venue_id, starts_at, ends_at) values ($1, '2027-01-02', '2027-01-02')", [halle])).rejects.toThrow(/venue_closures_range_chk/);
    await scratch.query("insert into venue_closures (venue_id, starts_at, ends_at) values ($1, '2027-01-02', '2027-01-03')", [halle]);
  });
});

describe("Rückfall 0063", () => {
  it("mit Zeilen: Abbruch, nichts geändert", async () => {
    await expect(runDown(scratch)).rejects.toThrow(/Rueckfall 0063 abgebrochen: 1 Zeilen Oeffnungszeiten und 1 Sperrzeiten/);
    expect(await tabellen(scratch)).toBe(2);
  });
  it("auch eine einzelne Sperrzeit allein bricht ab", async () => {
    await scratch.query("delete from venue_opening_hours");
    await expect(runDown(scratch)).rejects.toThrow(/abgebrochen/);
    expect(await tabellen(scratch)).toBe(2);
  });
  it("ohne Zeilen: Rückbau, zweimal ausführbar", async () => {
    await scratch.query("delete from venue_closures");
    await runDown(scratch);
    expect(await tabellen(scratch)).toBe(0);
    await runDown(scratch);
    expect(await tabellen(scratch)).toBe(0);
  });
});
