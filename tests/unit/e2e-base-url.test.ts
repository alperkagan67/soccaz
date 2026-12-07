import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { e2eBaseUrl } from "../e2e/base-url";

const root = join(__dirname, "..", "..");

/** Alle .ts-Dateien unter einem Ordner, rekursiv. */
function tsDateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((n) => {
    const p = join(ordner, n);
    return statSync(p).isDirectory() ? tsDateien(p) : n.endsWith(".ts") ? [p] : [];
  });
}

// Backlog 721d: Baum EINMAL auf Modulebene lesen. Im Fall zählt das Lesen gegen das Zeitlimit und kippt im Volllauf unter Last.
const E2E_DATEIEN = tsDateien(join(root, "tests", "e2e"))
  .filter((p) => !p.endsWith(join("e2e", "base-url.ts")))
  .map((p) => ({ p, text: readFileSync(p, "utf8") }));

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
    const dateien = E2E_DATEIEN.map((d) => d.p);
    expect(dateien.length).toBeGreaterThan(50); // Gegenprobe: die Suche findet die Dateien wirklich
    expect(dateien.some((p) => p.includes(join("e2e", "messung")) || p.includes(join("e2e", "kontrast")))).toBe(true); // auch in Unterordnern
    for (const { p, text } of E2E_DATEIEN) {
      expect(text, p).not.toMatch(/127\.0\.0\.1:3100|localhost:3100/);
      expect(text, p).not.toMatch(/E2E_BASE_URL\s*\?\?/);
    }
  });
  it("nur http: und https: werden angenommen; ohne Schema (localhost:3100) wird abgewiesen, auch mit CI", () => {
    for (const url of ["localhost:3100", "127.0.0.1:3100", "ftp://127.0.0.1:3102", "file:///tmp/x", "//127.0.0.1:3102"]) {
      expect(() => e2eBaseUrl({ E2E_BASE_URL: url }), url).toThrow(/http:\/\/ oder https:\/\/|keine gültige Adresse/);
      expect(() => e2eBaseUrl({ E2E_BASE_URL: url, CI: "true" }), url).toThrow(/http:\/\/ oder https:\/\/|keine gültige Adresse/);
    }
    expect(e2eBaseUrl({ E2E_BASE_URL: "https://127.0.0.1:3102" })).toBe("https://127.0.0.1:3102"); // Gegenprobe
  });
});
