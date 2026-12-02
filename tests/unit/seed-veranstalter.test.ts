import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Seed für den Erstnutzer-Test "Turnier anlegen" (docs/ux/turnier-anlegen-weg.md): Quelltext-Schutz, kein Datenbankzugriff im Test. Der Lauf selbst geschieht lokal mit npx tsx.
const FILE = "scripts/seed-veranstalter.mts";
const PREFIX = "veranstalter-";
const KONTEN = ["veranstalter-eingerichtet@test.local", "veranstalter-frisch@test.local", "veranstalter-spieler@test.local"];

const quelle = readFileSync(FILE, "utf8");
const code = quelle
  .split("\n")
  .filter((zeile) => !zeile.trim().startsWith("//"))
  .join("\n");

describe(FILE, () => {
  it("läuft nur hinter dem Seed-Schutz und vor jeder Verbindung oder Abfrage", () => {
    const schutz = quelle.indexOf("assertSeedAllowed({");
    expect(schutz).toBeGreaterThan(-1);
    const ersteNutzung = Math.min(...["new pg.Pool(", "await db.", "await konto(", "await cleanupTestData("].map((s) => (quelle.indexOf(s) === -1 ? Infinity : quelle.indexOf(s))));
    expect(schutz).toBeLessThan(ersteNutzung);
    expect(code).toMatch(/process\.exit\(1\)/);
  });

  it("liest und lädt keine Umgebungsdateien", () => {
    expect(code).not.toMatch(/loadEnvFile|dotenv|readFileSync|\.env\.local|["'`]\.env/);
  });

  it("legt nur Konten @test.local mit dem eigenen Präfix an und räumt nur diese ab", () => {
    for (const email of KONTEN) {
      expect(email.startsWith(PREFIX)).toBe(true);
      expect(email.endsWith("@test.local")).toBe(true);
      expect(quelle).toContain(`"${email}"`);
    }
    for (const mail of [...code.matchAll(/["']([a-z0-9._-]+@[a-z0-9.-]+)["']/gi)].map((m) => m[1])) expect(mail.endsWith("@test.local"), mail).toBe(true);
    expect(quelle).toContain(`cleanupTestData(aufraeumen, "${PREFIX}")`);
    expect(code).not.toMatch(/delete from|truncate|drop table/i);
  });

  it("ändert keine Schalter und legt nur Nutzer an (Veranstalter eingerichtet, frisch ohne Willkommen, Spieler ohne Freigabe)", () => {
    expect(code).not.toMatch(/setSetting|settings/);
    expect(code).toContain('organizer: true, eingerichtet: true');
    expect(code).toContain('organizer: true, eingerichtet: false');
    expect(code).toContain('organizer: false, eingerichtet: true');
    expect(code).toMatch(/onboardedAt: o\.eingerichtet \? jetzt : null/);
  });
});
