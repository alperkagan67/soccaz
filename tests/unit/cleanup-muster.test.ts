import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { cleanupTestData } from "../cleanup";

// Das Konto-Muster von cleanupTestData trifft nie etwas anderes als @test.local-Konten: ungültige Muster werfen, bevor die Datenbank berührt wird.
const pool = { connect: vi.fn(async () => { throw new Error("Datenbank darf nicht berührt werden"); }) } as unknown as Pool;

describe("cleanupTestData: Konto-Muster", () => {
  it.each(["", "%", "a%", "_", "ab", "Erstattung%", "x y z", "a/b/c", "-abc", "erstattung_"])("ungültiges Muster %j wirft ohne Datenbankzugriff", async (muster) => {
    await expect(cleanupTestData(pool, muster)).rejects.toThrow(/ungültiges Konto-Muster/);
    expect((pool as unknown as { connect: ReturnType<typeof vi.fn> }).connect).not.toHaveBeenCalled();
  });
});

/** Pool, der alle Anweisungen aufzeichnet (nichts wird ausgeführt). */
function aufzeichner() {
  const sqls: string[] = [];
  const client = { query: vi.fn(async (s: string) => { sqls.push(s); return { rows: [] }; }), release: vi.fn() };
  return { pool: { connect: async () => client } as unknown as Pool, sqls };
}
const GLOBAL = /E2E %|seed-venue-%|dp_test%|note = 'e2e'|update settings set value|do \$\$|booking_evidence|invited_email|%@test\.local'/;

describe("cleanupTestData im Muster-Modus: keine globalen Anweisungen", () => {
  it("nur an die Konten gebundene Anweisungen: nichts zu Hallen anderer Läufe, Sponsoren, Streitfall-Testdaten, Schaltern oder der Beweiskette", async () => {
    const { pool: p, sqls } = aufzeichner();
    await cleanupTestData(p, "erstattung-");
    const treffer = sqls.filter((s) => GLOBAL.test(s));
    expect(treffer).toEqual([]);
    expect(sqls.some((s) => s.includes("delete from users where id in (select id from _tu)"))).toBe(true);
    expect(sqls.some((s) => s.includes("delete from matches where id in (select id from _tm)"))).toBe(true);
  });

  it("Standard (ohne Muster) bleibt unverändert: die globalen Anweisungen laufen weiter", async () => {
    const { pool: p, sqls } = aufzeichner();
    await cleanupTestData(p);
    for (const muss of ["delete from sponsors where name like 'E2E %'", "update settings set value = 'false'::jsonb where key = 'payments_enabled'", "delete from booking_evidence"]) {
      expect(sqls.some((s) => s.includes(muss)), muss).toBe(true);
    }
    expect(sqls.some((s) => /note = 'e2e'/.test(s))).toBe(true);
  });
});
