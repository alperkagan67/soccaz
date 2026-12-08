import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { dbUrlAllowed } from "../../scripts/db-roles.mjs";

// Migration 0065 (Profil für Gäste sichtbar) und Rückfall in einer Wegwerf-Datenbank: Standardwerte, CHECK (nur mit "für Mitglieder sichtbar"); MIT gewählter Gäste-Sichtbarkeit bricht der Rückfall ab; sonst baut er zurück, zweimal ausführbar
const base = new URL(process.env.DATABASE_URL ?? "postgres://x@127.0.0.1/x");
const name = `soccaz_down0065_test_${process.pid}`;
const adminUrl = new URL(base);
adminUrl.pathname = "/postgres";
const scratchUrl = new URL(base);
scratchUrl.pathname = "/" + name;
let admin: pg.Client;
let scratch: pg.Client;

const downStatements = readFileSync("drizzle/down/0065_down.sql", "utf8").split("--> statement-breakpoint");
const runDown = async (c: pg.Client) => {
  for (const s of downStatements) await c.query(s);
};
const spalten = async (c: pg.Client) => (await c.query("select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name in ('profile_guest_visible', 'profile_guest_decided_at')")).rows[0].n as number;
const nutzer = (mail: string, public_: boolean, gast: boolean) => scratch.query("insert into users (email, name, profile_public, profile_guest_visible) values ($1, 'X', $2, $3)", [mail, public_, gast]);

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

describe("Migration 0065: Profil für Gäste sichtbar", () => {
  it("Standard (seit 0068 auch für Mitglieder privat): neue Konten sind für Gäste NICHT sichtbar und ohne Wahl (NULL)", async () => {
    await scratch.query("insert into users (email, name) values ('std@0065.test', 'S')");
    const r = (await scratch.query("select profile_public, profile_guest_visible, profile_guest_decided_at from users where email = 'std@0065.test'")).rows[0];
    expect(r).toEqual({ profile_public: false, profile_guest_visible: false, profile_guest_decided_at: null });
  });
  it("CHECK: für Gäste sichtbar nur zusammen mit für Mitglieder sichtbar", async () => {
    await expect(nutzer("c1@0065.test", false, true)).rejects.toThrow(/users_guest_visible_needs_public/);
    await nutzer("c2@0065.test", true, true);
    await nutzer("c3@0065.test", false, false);
    await expect(scratch.query("update users set profile_public = false where email = 'c2@0065.test'")).rejects.toThrow(/users_guest_visible_needs_public/);
  });
  it("Rückfall bricht ab, solange jemand für Gäste sichtbar gewählt hat; nichts wird geändert", async () => {
    await expect(runDown(scratch)).rejects.toThrow(/Rueckfall 0065 abgebrochen: 1 Profile/);
    expect(await spalten(scratch)).toBe(2);
  });
  it("ohne gewählte Gäste-Sichtbarkeit baut der Rückfall zurück (zweimal ausführbar)", async () => {
    await scratch.query("update users set profile_guest_visible = false where email = 'c2@0065.test'");
    await runDown(scratch);
    await runDown(scratch);
    expect(await spalten(scratch)).toBe(0);
  });
});
