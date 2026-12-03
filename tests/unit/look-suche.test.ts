import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket L7a: Spiel suchen (/suche, /suche/[id]) im Look. Bei Schalter AUS bleibt jede Seite Zeichen für Zeichen die bisherige (Attribut nur im Look); Auswahlblock, Filter, Liste und Aktionen sind unberührt.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Spiel suchen im Look (L7a)", () => {
  const liste = lesen("src/app/suche/page.tsx");
  const detail = lesen("src/app/suche/[id]/page.tsx");

  it("je Seite genau EINE Weiche; das Attribut steht nur bedingt (AUS: DOM wortgleich)", () => {
    expect(zaehle(liste, "await lookAn()")).toBe(1);
    expect(zaehle(detail, "await lookAn()")).toBe(1);
    expect(liste).toContain('<div className="space-y-6" {...(imLook ? { "data-suche": "" } : {})}>');
    expect(detail).toContain('<div className="space-y-4" {...(imLook ? { "data-suche": "" } : {})}>');
  });
  it("der bisherige Kopf steht wörtlich im AUS-Zweig; Auswahlblock, Filter und Liste je einmal und unverändert", () => {
    expect(liste).toContain('<h1 className="text-2xl font-bold">Offene Spiele anderer Teams <LiveIndicator eventsUrl="/api/spiele/stream" /></h1>');
    expect(liste).toContain('data-testid="search-modes"');
    expect(liste).toContain('data-testid="search-mode-team"');
    expect(zaehle(liste, 'id="offen"')).toBe(1);
    expect(zaehle(liste, "<BoardSection")).toBe(1);
    expect(liste).toContain("sucheEinstieg(await sucheAssistentAn(), Boolean(user))");
  });
  it("keine Look-Komponenten im Detail; Komponenten der Liste ohne Look-Bezug", () => {
    expect(detail).not.toMatch(/components\/look/);
    for (const f of ["src/components/BoardSection.tsx", "src/components/MyGames.tsx", "src/components/Challenges.tsx", "src/lib/suche-einstieg.ts"]) expect(lesen(f), f).not.toMatch(/data-suche|look-schalter|lk-/);
  });
});
