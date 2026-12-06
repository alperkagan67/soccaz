import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { e2eBaseUrl } from "../e2e/base-url";

describe("Playwright-Adresse: E2E_BASE_URL ist Pflicht, nie ein Standard", () => {
  it("mit gesetzter Adresse: gibt sie unverändert (ohne Leerraum am Rand) zurück", () => {
    expect(e2eBaseUrl({ E2E_BASE_URL: "http://127.0.0.1:3102" })).toBe("http://127.0.0.1:3102");
    expect(e2eBaseUrl({ E2E_BASE_URL: "  http://127.0.0.1:3100  " })).toBe("http://127.0.0.1:3100"); // die CI setzt 3100 selbst, das ist erlaubt
  });
  it("Gegenprobe: ohne Wert, leer oder nur Leerzeichen bricht es mit klarer Meldung ab", () => {
    for (const env of [{}, { E2E_BASE_URL: undefined }, { E2E_BASE_URL: "" }, { E2E_BASE_URL: "   " }]) {
      expect(() => e2eBaseUrl(env)).toThrow(/E2E_BASE_URL ist nicht gesetzt/);
    }
  });
  it("die Meldung nennt den Worker-Port und warnt vor 3100", () => {
    expect(() => e2eBaseUrl({})).toThrow(/3102.*nie 3100/);
  });
  it("die Playwright-Konfiguration nutzt die Funktion und hat keinen Rückfall auf 3100", () => {
    const cfg = readFileSync(join(__dirname, "..", "..", "playwright.config.ts"), "utf8");
    expect(cfg).toContain("e2eBaseUrl()");
    expect(cfg).not.toMatch(/3100/);
    expect(cfg).not.toMatch(/E2E_BASE_URL\s*\?\?/);
  });
});
