import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config, { NACHEINANDER } from "../../vitest.config.mjs";

// Backlog 721: zwei Test-Projekte. Keine Datei darf dabei doppelt oder gar nicht laufen.
type Projekt = { test: { name: string; include: string[]; exclude?: string[]; fileParallelism?: boolean; sequence: { groupOrder: number } } };
const [parallel, nacheinander] = (config as unknown as { test: { projects: Projekt[] } }).test.projects.map((p) => p.test);

describe("Aufteilung der Unit-Tests", () => {
  it("die Liste nennt nur vorhandene Testdateien unter tests/unit", () => {
    expect(NACHEINANDER.length).toBeGreaterThan(0);
    for (const f of NACHEINANDER) {
      expect(f).toMatch(/^tests\/unit\/[^*]+\.test\.ts$/);
      expect(existsSync(f), f).toBe(true);
    }
  });
  it("was einzeln läuft, ist aus dem parallelen Projekt ausgeschlossen; der Rest bleibt dort", () => {
    expect(parallel.include).toEqual(["tests/unit/**/*.test.ts"]);
    expect(nacheinander.include).toEqual(NACHEINANDER);
    expect(parallel.exclude).toEqual(expect.arrayContaining(NACHEINANDER));
    expect(parallel.exclude!.filter((e) => e.startsWith("tests/"))).toEqual(NACHEINANDER);
    expect(readdirSync("tests/unit").filter((f) => f.endsWith(".test.ts")).length).toBeGreaterThan(NACHEINANDER.length);
  });
  it("einzeln heißt: nach den anderen und ohne Nebenläufigkeit", () => {
    expect(nacheinander.fileParallelism).toBe(false);
    expect(nacheinander.sequence.groupOrder).toBeGreaterThan(parallel.sequence.groupOrder);
  });
});
