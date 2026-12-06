import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { e2eBaseUrl } from "../e2e/base-url";

const root = join(__dirname, "..", "..");

describe("Playwright-Adresse: E2E_BASE_URL ist Pflicht, nie ein Standard, Port 3100 nur in der CI", () => {
  it("mit gesetzter Adresse: gibt sie unverändert (ohne Leerraum am Rand) zurück", () => {
    expect(e2eBaseUrl({ E2E_BASE_URL: "http://127.0.0.1:3102" })).toBe("http://127.0.0.1:3102");
    expect(e2eBaseUrl({ E2E_BASE_URL: "  http://127.0.0.1:3103  " })).toBe("http://127.0.0.1:3103");
  });
  it("Gegenprobe: ohne Wert, leer oder nur Leerzeichen bricht es mit klarer Meldung ab", () => {
    for (const env of [{}, { E2E_BASE_URL: undefined }, { E2E_BASE_URL: "" }, { E2E_BASE_URL: "   " }]) {
      expect(() => e2eBaseUrl(env)).toThrow(/E2E_BASE_URL ist nicht gesetzt/);
    }
  });
  it("lokal: Port 3100 wird auch bei ausdrücklich gesetzter Adresse abgewiesen", () => {
    for (const url of ["http://127.0.0.1:3100", "http://localhost:3100", "http://127.0.0.1:3100/"]) {
      expect(() => e2eBaseUrl({ E2E_BASE_URL: url })).toThrow(/Port 3100/);
      expect(() => e2eBaseUrl({ E2E_BASE_URL: url, CI: "" })).toThrow(/Port 3100/);
    }
  });
  it("CI: Port 3100 ist erlaubt (die CI startet ihren eigenen Server dort)", () => {
    expect(e2eBaseUrl({ E2E_BASE_URL: "http://127.0.0.1:3100", CI: "true" })).toBe("http://127.0.0.1:3100");
  });
  it("lokal: Worker-Port 3102 ist erlaubt; ähnliche Ports (31000, 3101) werden nicht fälschlich abgewiesen", () => {
    for (const p of ["3102", "3101", "31000"]) expect(e2eBaseUrl({ E2E_BASE_URL: `http://127.0.0.1:${p}` })).toBe(`http://127.0.0.1:${p}`);
  });
  it("eine ungültige Adresse wird klar gemeldet", () => {
    expect(() => e2eBaseUrl({ E2E_BASE_URL: "kein url" })).toThrow(/keine gültige Adresse/);
  });
  it("die Meldung nennt den Worker-Port und warnt vor 3100", () => {
    expect(() => e2eBaseUrl({})).toThrow(/3102.*nie 3100/);
  });
  it("kein zweiter Weg nach 3100: Konfiguration und alle e2e-Dateien haben keinen Rückfall auf die Adresse", () => {
    const cfg = readFileSync(join(root, "playwright.config.ts"), "utf8");
    expect(cfg).toContain("e2eBaseUrl()");
    expect(cfg).not.toMatch(/3100/);
    const dir = join(root, "tests", "e2e");
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts") && n !== "base-url.ts")) {
      const text = readFileSync(join(dir, f), "utf8");
      expect(text, f).not.toMatch(/127\.0\.0\.1:3100|localhost:3100/);
      expect(text, f).not.toMatch(/E2E_BASE_URL\s*\?\?/);
    }
  });
});
