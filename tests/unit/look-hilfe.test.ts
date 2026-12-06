import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Hilfe-Feinschliff im Look: nur Gestaltung per CSS. Die Seite (src/app/hilfe/*) bleibt Zeichen für Zeichen; Wortlaut und Aufbau der Fragen ändern sich nicht (Hilfe DE/EN gehört w4).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Hilfe im Look: Aufklapp-Fragen", () => {
  const css = lesen("src/components/look/look.css");
  const von = css.indexOf("Hilfe-Feinschliff");
  const teil = css.slice(von, css.indexOf("/* Paket L3", von)); // der Block endet vor dem nächsten Paket
  it("Regeln nur unter .look [data-lesetext], ohne Bewegung", () => {
    expect(teil.length).toBeGreaterThan(300);
    const zeilen = teil.split("\n").filter((z) => z.startsWith(".look"));
    expect(zeilen.length).toBe(4);
    for (const z of zeilen) expect(z.startsWith(".look [data-lesetext] details.group"), z).toBe(true);
    expect(zeilen.join("\n")).not.toMatch(/transition|animation/);
  });
  it("Tippfläche ≥ 44 px, Pfeil sprachneutral und für Screenreader leer, Auf- und Zu-Zustand", () => {
    expect(teil).toContain("min-height: 2.75rem; cursor: pointer;");
    expect(teil).toContain('content: "\\25BE" / "";');
    expect(teil).toContain('details.group[open] > summary::after { content: "\\25B4"');
    expect(teil).not.toMatch(/Aufklappen|Zuklappen/); // kein deutscher Text per CSS: die Hilfe gibt es auch auf Englisch
  });
  it("Gäste auf Lesetext-Seiten: nur eine gefüllte Fläche (untere Leiste als Umriss, Kopf-Anmelden bleibt)", () => {
    expect(css).toContain('body:has([data-look]:not([data-look-ende]) [data-lesetext]:not([style*="display: none"]):not([style*="display: none"] *)):has(header a[href^="/anmelden"]) nav a.bg-accent { background: transparent;');
  });
  it("die Hilfe-Seite und ihre Bausteine tragen keinen Look-Bezug (Wortlaut und DOM unverändert)", () => {
    for (const f of ["src/app/hilfe/page.tsx", "src/app/hilfe/Q.tsx", "src/app/hilfe/Auszeichnung.tsx"]) expect(lesen(f), f).not.toMatch(/components\/look|look-schalter|data-look|lk-/);
    expect(lesen("src/app/hilfe/Q.tsx")).toContain('<details className="card group">');
  });
});
