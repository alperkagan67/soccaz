import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const lesen = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

describe("Willkommen: Leiste und kleine Schrift (Backlog 627, 628)", () => {
  const css = lesen("src/app/app/turniere/neu/assistent-look.css");
  it("die Knopfleiste liegt im Fluss, keine Willkommen-Regel macht sie wieder klebend oder fest", () => {
    expect(css).toContain(".ak-willkommen .ak-aktionen { background: none; position: static; }");
    expect(css).not.toMatch(/\.ak-willkommen[^{}]*\.ak-aktionen[^{}]*\{[^}]*position: (sticky|fixed)/);
  });
  it("keine Willkommen-Regel mit Schrift für Fortschrittsliste oder „Pflichtfeld“ unter 14 px", () => {
    const regeln = [...css.matchAll(/^(\.ak-willkommen[^{]*(?:ak-punkt|span)[^{]*)\{([^}]*)\}/gm)];
    expect(regeln.length).toBeGreaterThanOrEqual(4);
    for (const [, wahl, inhalt] of regeln) for (const m of inhalt.matchAll(/font-size: ([\d.]+)rem/g)) expect(Number(m[1]), wahl).toBeGreaterThanOrEqual(0.875);
    expect(lesen("src/app/globals.css")).toContain("[data-willkommen] .text-xs, [data-willkommen] .label { font-size: 0.875rem; }");
    expect(lesen("src/app/willkommen/page.tsx")).toContain('data-willkommen=""');
  });
});
