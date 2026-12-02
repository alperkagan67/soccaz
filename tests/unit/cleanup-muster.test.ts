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
