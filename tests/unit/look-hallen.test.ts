import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Look für /hallen und /hallen/[id] (Schalter look_start_enabled, Standard AUS). Bei AUS bleibt jede Seite Zeichen für Zeichen die bisherige; Sperre (BereichGate), Daten und Aktionen sind in beiden Fällen dieselben Elemente.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Hallen im Look", () => {
  const liste = lesen("src/app/hallen/page.tsx");
  const detail = lesen("src/app/hallen/[id]/page.tsx");
  const layout = lesen("src/app/hallen/layout.tsx");

  it("Layout: Hülle außen, die Sperre (BereichGate) unverändert innen", () => {
    expect(layout).toContain("<BereichGate>{children}</BereichGate>");
    expect(layout.indexOf("<LookHuelle>")).toBeGreaterThan(-1);
    expect(layout.indexOf("<LookHuelle>")).toBeLessThan(layout.indexOf("<BereichGate>"));
    expect(layout.indexOf("</BereichGate>")).toBeLessThan(layout.indexOf("</LookHuelle>"));
  });
  it("je Seite genau EINE Weiche; das Attribut steht nur im Look", () => {
    for (const [n, s] of Object.entries({ liste, detail })) {
      expect(zaehle(s, "await lookAn()"), n).toBe(1);
      expect(s, n).toContain('{...(imLook ? { "data-liste": "" } : {})}');
    }
  });
  it("bisherige Köpfe, Knöpfe und Zeilen stehen wörtlich im AUS-Zweig", () => {
    expect(liste).toContain('<h1 className="text-3xl font-bold">Hallen</h1>');
    expect(liste).toContain('"btn btn-primary"');
    expect(liste).toContain('"card flex items-center justify-between gap-3 hover:border-accent/50"');
    expect(detail).toContain('"text-3xl font-bold"');
  });
  it("Formular, Liste und Bewertungen je einmal vorhanden (nicht doppelt gebildet)", () => {
    expect(zaehle(liste, "<form")).toBe(1);
    expect(zaehle(liste, "listPublicVenues(")).toBe(1);
    expect(zaehle(detail, "<Comments")).toBe(1);
    expect(zaehle(detail, "getPublicVenue(")).toBe(2); // Metadaten und Seite, wie bisher
  });
  it("Look-Bezug nur über Schalter und ListenLook; die Wahrheit über Hallen kommt weiter aus den Server-Modulen", () => {
    for (const s of [liste, detail]) expect(s).not.toMatch(/@\/server\/(?!look-schalter|venues)/);
  });
});
