import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { MIN_READY_PER_TEAM } from "@/lib/lobby-rules";

// Seed für den Stripe-Testmodus-Lauf: derselbe Schutz wie bei den anderen Seeds (scripts/lib/seed-guard.ts), Fehlerausgabe nur über den sicheren Weg,
// kein Zugriff auf Stripe-Schlüssel und kein Löschen.
const root = path.resolve(import.meta.dirname, "../..");
const SKRIPT = "scripts/seed-stripe-test.mjs";
const src = readFileSync(path.join(root, SKRIPT), "utf8");

describe("seed-stripe-test.mjs (Struktur)", () => {
  it("Netz gegen rohe Fehler als erster Import, Schutz vor jeder Verbindung und vor dem Laden des Server-Codes", () => {
    expect(src.split(/\r?\n/).find((l) => /^import[\s"']/.test(l))).toContain('import "./lib/sicherer-ausgang.mjs";');
    const schutz = src.indexOf("assertSeedAllowed({");
    expect(schutz).toBeGreaterThan(-1);
    for (const nutzung of ["new pg.Pool(", "../src/server/", "pool.query("]) expect(schutz, nutzung).toBeLessThan(src.indexOf(nutzung));
    expect(src).toMatch(/process\.exit\(1\)/);
    expect(src).not.toMatch(/console\.\w+\([^)]*\be(rr|rror)?\.(message|stack)/);
  });
  it("liest keine Zahlungsschlüssel, spricht nicht mit Stripe, setzt keinen Fake-Anbieter und löscht nichts", () => {
    const code = src.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");
    expect(code).not.toMatch(/process\.env\.(?!DATABASE_URL\b|NODE_ENV\b)/);
    expect(code).not.toMatch(/from ["']stripe["']|PAYMENTS_FAKE|payments\/(stripe|provider|fake)/);
    expect(code).not.toMatch(/\b(delete\s+from|truncate|drop\s+table)\b/i);
  });
  it("Testkonten nur unter @soccav2.local, genug Spieler für eine Bestätigung beider Teams", () => {
    expect(src).toContain("`stripe-${nr}@soccav2.local`");
    expect(Number(src.match(/const PLAETZE = (\d+)/)![1])).toBeGreaterThanOrEqual(2 * MIN_READY_PER_TEAM);
  });
});

const lauf = (env: Record<string, string>, args: string[] = []) => spawnSync(process.execPath, [...args, SKRIPT], { cwd: root, env: { ...process.env, ...env }, encoding: "utf8", timeout: 90_000 });

describe("seed-stripe-test.mjs bricht ab (Verhalten)", () => {
  it.each([
    ["Query umgeht den Hostnamen", "postgres://u:p@localhost:5433/soccav2?host=evil.example"],
    ["fremder Host", "postgres://u:p@evil.example:5433/soccav2"],
    ["falscher Port", "postgres://u:p@localhost:5432/soccav2"],
    ["falsche Datenbank", "postgres://u:p@localhost:5433/produktion"],
  ])("%s: Abbruch mit Meldung, Exit 1", (_name, url) => {
    const r = lauf({ NODE_ENV: "test", DATABASE_URL: url });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Es wurde nichts verändert");
    expect(r.stdout).toBe("");
  }, 120_000);

  it("NODE_ENV=production: Abbruch, auch mit erlaubter URL", () => {
    const r = lauf({ NODE_ENV: "production", DATABASE_URL: "postgres://u:p@localhost:5433/soccav2" });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("production");
  }, 120_000);

  it("scheitert die Datenbank, erscheint kein Wert aus ihr: nur Klasse, Code, Constraint", () => {
    const r = lauf({ NODE_ENV: "test", DATABASE_URL: "postgres://x@127.0.0.1:5433/soccaz_w4" }, ["--import", pathToFileURL(path.join(root, "tests/fixtures/pg-wirft.mjs")).href]);
    const ausgabe = `${r.stdout}${r.stderr}`;
    expect(r.status, ausgabe).not.toBe(0);
    expect(ausgabe).toContain("code=23505");
    expect(ausgabe).not.toMatch(/marker|MARKERNAME|Mustermann|params:|Failed query|detail/i);
  }, 120_000);
});
