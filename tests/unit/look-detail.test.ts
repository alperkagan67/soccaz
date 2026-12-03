import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket L7b: Spiel-Detail und Spielerprofil im Look. Bei Schalter AUS bleibt jede Seite Zeichen für Zeichen die bisherige (Attribut nur im Look). Panels, MatchClient, Aktionen, Echtzeit und die Gast-Sicht-Logik sind unberührt.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Spiel-Detail und Spielerprofil im Look (L7b)", () => {
  const spiel = lesen("src/app/spiele/[id]/page.tsx");
  const profil = lesen("src/app/spieler/[id]/page.tsx");

  it("je Seite genau EINE Weiche und das Attribut nur bedingt (AUS: DOM wortgleich)", () => {
    expect(zaehle(spiel, "await lookAn()")).toBe(1);
    expect(zaehle(profil, "await lookAn()")).toBe(1);
    expect(spiel).toContain('<div className="space-y-4" {...(imLook ? { "data-spielseite": "" } : {})}>');
    expect(profil).toContain('<div className="space-y-6" {...(imLook ? { "data-spielerseite": "" } : {})}>');
  });
  it("keine Look-Komponenten in den Seiten (nur der Schalter und ein Attribut)", () => {
    for (const s of [spiel, profil]) expect(s).not.toMatch(/components\/look/);
  });
  it("Panels, Aktionen, Echtzeit und Gast-Sicht-Zeilen stehen unverändert", () => {
    expect(spiel).toContain('<h1 className="sr-only">{match.homeName} gegen {match.awayName}</h1>');
    expect(spiel).toContain("getViewerSicht({ participant:");
    expect(spiel).toContain("<LiveIndicator");
    expect(profil).toContain("playerSchedule(user.id, p.isSelf || viewer?.role === \"admin\", page, gast)");
    expect(profil).toContain('data-testid="gamer-card"');
    expect(profil).toContain("if (!viewer && !p) redirect(");
    expect(profil).toContain("const gast = !viewer;");
  });
  it("MatchClient und Profil-Server-Logik ohne Look-Bezug", () => {
    for (const f of ["src/app/spiele/[id]/MatchClient.tsx", "src/app/spiele/[id]/MatchPhotos.tsx", "src/app/spiele/[id]/StreamForm.tsx", "src/server/profiles.ts"]) expect(lesen(f), f).not.toMatch(/data-spiel|data-spieler|look-schalter|lk-/);
  });
});
