import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Seed für den Erstnutzer-Test des Hallen-Kalenders: Quelltext-Schutz (kein Datenbankzugriff im Test). Der Lauf selbst geschieht lokal mit npx tsx.
const quelle = readFileSync("scripts/seed-halle-kalender.mts", "utf8");
const code = quelle
  .split("\n")
  .filter((zeile) => !zeile.trim().startsWith("//")) // Kommentare (Aufrufhinweis) zählen nicht
  .join("\n");

describe("scripts/seed-halle-kalender.mts", () => {
  it("läuft nur hinter dem Seed-Schutz und vor jeder Verbindung", () => {
    expect(quelle).toContain("assertSeedAllowed");
    expect(quelle.indexOf("assertSeedAllowed({")).toBeLessThan(quelle.indexOf("new pg.Pool"));
  });
  it("liest und lädt keine Umgebungsdateien und ändert weder Schalter noch Einstellungen", () => {
    expect(code).not.toMatch(/loadEnvFile|dotenv|readFileSync|\.env\.local|["'`]\.env/);
    expect(code).not.toMatch(/app_settings|setSetting|payments_enabled|card_payments_enabled|turnier_only/i);
  });
  it("legt nur das Testkonto @test.local und die eigene erfundene Halle an", () => {
    expect(quelle).toContain('"hallenwirt@test.local"');
    expect(quelle).toContain("approval_status = 'approved'");
    expect(quelle).not.toMatch(/delete from (users|venues|tournaments|matches)/i);
  });
});
