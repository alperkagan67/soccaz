import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Seeds für die Erstnutzer-Tests (docs/ux/erstnutzer-ziele.md): Quelltext-Schutz, kein Datenbankzugriff im Test. Der Lauf selbst geschieht lokal mit npx tsx.
const SEEDS = [
  { file: "scripts/seed-suche-offen.mts", prefix: "suche-", konten: ["suche-gegner@test.local", "suche-captain@test.local"], schalter: ["payments_enabled"], cleanup: true },
  { file: "scripts/seed-spiel-link.mts", prefix: "link-", konten: ["link-veranstalter@test.local"], schalter: ["payments_enabled"], cleanup: true },
  { file: "scripts/seed-lobby-absage.mts", prefix: "absage-", konten: ["absage-captain@test.local", "absage-spieler@test.local"], schalter: ["payments_enabled", "card_payments_enabled"], cleanup: true },
  { file: "scripts/seed-turnier-ergebnis.mts", prefix: "ergebnis-", konten: ["ergebnis-veranstalter@test.local", "ergebnis-captain@test.local"], schalter: ["payments_enabled"], cleanup: true },
  { file: "scripts/seed-halle-zeiten.mts", prefix: "zeiten-", konten: ["zeiten-wirt@test.local"], schalter: [], cleanup: false },
  { file: "scripts/seed-turnier-anmeldung.mts", prefix: "anmeldung-", konten: ["anmeldung-veranstalter@test.local", "anmeldung-captain@test.local", "anmeldung-captain2@test.local", "anmeldung-klein@test.local", "anmeldung-mitglied@test.local"], schalter: [], cleanup: true },
  { file: "scripts/seed-halle-anmelden.mts", prefix: "halleneu-", konten: ["halleneu-wirt@test.local", "halleneu-zweit@test.local"], schalter: [], cleanup: true },
  { file: "scripts/seed-halle-anfrage.mts", prefix: "anfrage-", konten: ["anfrage-wirt@test.local", "anfrage-a@test.local", "anfrage-b@test.local"], schalter: [], cleanup: true },
] as const;

const lesen = (file: string) => readFileSync(file, "utf8");
const ohneKommentare = (quelle: string) =>
  quelle
    .split("\n")
    .filter((zeile) => !zeile.trim().startsWith("//"))
    .join("\n");

for (const seed of SEEDS) {
  describe(seed.file, () => {
    const quelle = lesen(seed.file);
    const code = ohneKommentare(quelle);

    it("läuft nur hinter dem Seed-Schutz und vor jeder Verbindung oder Abfrage", () => {
      expect(quelle).toContain("assertSeedAllowed");
      const schutz = quelle.indexOf("assertSeedAllowed({");
      expect(schutz).toBeGreaterThan(-1);
      const ersteNutzung = Math.min(
        ...["new pg.Pool(", "await db.", "await konto(", "await createTeam(", "await createPrivateGame(", "await setSetting("].map((s) => (quelle.indexOf(s) === -1 ? Infinity : quelle.indexOf(s))),
      );
      expect(schutz).toBeLessThan(ersteNutzung);
      expect(code).toMatch(/process\.exit\(1\)/);
    });

    it("liest und lädt keine Umgebungsdateien", () => {
      expect(code).not.toMatch(/loadEnvFile|dotenv|readFileSync|\.env\.local|["'`]\.env/);
    });

    it("legt nur Konten @test.local mit dem eigenen Präfix an", () => {
      for (const email of seed.konten) {
        expect(email.startsWith(seed.prefix)).toBe(true);
        expect(email.endsWith("@test.local")).toBe(true);
        expect(quelle).toContain(`"${email}"`);
      }
      const alleMails = [...code.matchAll(/["']([a-z0-9._-]+@[a-z0-9.-]+)["']/gi)].map((m) => m[1]);
      for (const mail of alleMails) expect(mail.endsWith("@test.local"), mail).toBe(true);
    });

    it("räumt nur die eigenen Konten ab und löscht nichts Fremdes", () => {
      if (seed.cleanup) {
        expect(quelle).toContain("cleanupTestData(");
        expect(quelle).toContain(`"${seed.prefix}"`);
      }
      expect(code).not.toMatch(/delete from (users|teams|matches|tournaments|settings|ledger_entries|payment_charges)/i);
      expect(code).not.toMatch(/truncate|drop table/i);
    });

    it("ändert höchstens die dafür vorgesehenen Schalter", () => {
      const geaendert = [...code.matchAll(/setSetting\(\s*null\s*,\s*"([a-z_]+)"/g)].map((m) => m[1]);
      expect([...new Set(geaendert)].sort()).toEqual([...seed.schalter].sort());
    });
  });
}

describe("Seeds der Halle ändern nur die eigene Halle", () => {
  for (const file of ["scripts/seed-halle-zeiten.mts", "scripts/seed-halle-anfrage.mts"]) {
    it(`${file}: Hallenzugang, Öffnungs- und Sperrzeiten nur je eigener Halle`, () => {
      const code = ohneKommentare(lesen(file));
      expect(code).toContain("delete from venue_access where venue_id = $1");
      expect(code).toContain("delete from venue_closures where venue_id = $1");
      expect(code).toMatch(/where name = \$1 and source = 'manual'/);
      expect(code).not.toMatch(/delete from venues/i);
      for (const m of code.matchAll(/update venues set[^"`]*/gi)) expect(m[0].trim().endsWith("where id = $1"), m[0]).toBe(true);
    });
  }
});
