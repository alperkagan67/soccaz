import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Look für /spiel/[token] (Einladung zum Privatspiel, Schalter look_start_enabled, Standard AUS): nur Gestaltung per Attribut. Bei AUS bleibt die Seite Zeichen für Zeichen wie bisher; der Token landet in keiner neuen Stelle (Attribut, Log, Client-Prop); die Gast-Sicht bleibt dieselbe.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Einladungsseite im Look", () => {
  const seite = lesen("src/app/spiel/[token]/page.tsx");
  const css = lesen("src/components/look/look.css");

  it("genau EINE Weiche; das Attribut steht nur im Look, an den beiden Hauptansichten, ohne Wert (kein Token)", () => {
    expect(zaehle(seite, "await lookAn()")).toBe(1);
    expect(zaehle(seite, '{...(imLook ? { "data-einladungsseite": "" } : {})}')).toBe(2);
    expect(zaehle(seite, "data-einladungsseite")).toBe(2); // nur diese zwei Stellen, beide mit leerem Wert
  });
  it("bisherige Elemente stehen wörtlich da: Testkennung, Texte, Links, Aktionen (AUS-DOM unverändert)", () => {
    expect(zaehle(seite, '<section className="mx-auto mt-8 max-w-sm space-y-4 text-center" data-testid="game-invite-page"')).toBe(2);
    for (const t of ["Anmelden und Spiel annehmen", "Anmelden oder registrieren und mitspielen", "Eigenes Team gründen (du wirst Captain)", "Einladung nicht gültig", "Beitritt nicht möglich", "Spiel hat schon einen Gegner"]) expect(seite, t).toContain(t);
    expect(seite).toContain("encodeURIComponent(`/spiel/${token}`)");
  });
  it("Look-Bezug nur über den Schalter: keine Look-Komponente, kein data-look, kein neuer Server-Import, der Token geht in keine neue Stelle", () => {
    expect(seite).not.toMatch(/components\/look|data-look\b/);
    expect(seite).not.toMatch(/console\./);
    expect(seite.match(/@\/server\/[\w-]+/g)!.sort()).toEqual(["@/server/look-schalter", "@/server/privategame", "@/server/requests", "@/server/session", "@/server/teams"]);
    expect(zaehle(seite, "imLook")).toBe(3); // Weiche + zwei Attribute: der Schalter geht nirgends in Kinder-Props
  });
  it("look.css: Regeln unter .look/body:has, kein Komma innerhalb :has() (Wächter look-fundament)", () => {
    const teil = css.slice(css.indexOf("Look für /spiel/[token]"));
    expect(teil.length).toBeGreaterThan(300);
    for (const z of teil.split("\n").filter((l) => l.includes("data-einladungsseite"))) {
      expect(/^(\.look|body:has|@layer utilities \{ \.look)/.test(z), z).toBe(true);
      for (const m of z.matchAll(/:has\(([^)]*)\)/g)) expect(m[1], z).not.toContain(",");
    }
    expect(teil).toContain('header a[href^="/anmelden"]');
    expect(teil).toContain("nav a.bg-accent");
    expect(teil).toContain(".btn { min-height: 2.75rem !important; }");
  });
});
