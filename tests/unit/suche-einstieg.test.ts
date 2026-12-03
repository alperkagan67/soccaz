import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EINSTIEG_ALT, einstiegPfad, sucheEinstieg } from "@/lib/suche-einstieg";

// Backlog 422, Schritt 1: ein Helfer für Text und Ziel aller Einstiege. Schalter AUS = wie bisher.
describe("Einstieg Spiel suchen", () => {
  it("Schalter AUS: Spiel anbieten auf /matchmaking, egal ob angemeldet", () => {
    expect(sucheEinstieg(false, true)).toEqual({ href: "/matchmaking", label: "Spiel anbieten" });
    expect(sucheEinstieg(false, false)).toEqual(EINSTIEG_ALT);
  });
  it("Schalter AN: Spiel suchen im Assistenten; Gäste über die Anmeldung mit Rückkehr", () => {
    expect(sucheEinstieg(true, true)).toEqual({ href: "/app/suche/neu", label: "Spiel suchen" });
    const gast = sucheEinstieg(true, false);
    expect(gast.label).toBe("Spiel suchen");
    expect(gast.href).toBe("/anmelden?next=%2Fapp%2Fsuche%2Fneu");
  });
  it("die Bereichssperre prüft den Pfad, nicht den Anmeldeumweg", () => {
    expect(einstiegPfad(sucheEinstieg(true, false))).toBe("/app/suche/neu");
    expect(einstiegPfad(sucheEinstieg(true, true))).toBe("/app/suche/neu");
    expect(einstiegPfad(sucheEinstieg(false, true))).toBe("/matchmaking");
  });
});

describe("Einstieg Spiel suchen: Schalter AUS bleibt an jeder Stelle der alte Weg (Wächter)", () => {
  const lies = (p: string) => readFileSync(p, "utf8");
  it("jede umgehängte Stelle nimmt Text und Ziel aus dem Helfer; ohne Schalter liefert er die alten Werte", () => {
    for (const p of ["src/components/GameModes.tsx", "src/app/suche/page.tsx", "src/app/teams/[slug]/page.tsx", "src/app/manifest.ts", "src/app/app/page.tsx", "src/components/Footer.tsx"]) {
      expect(lies(p), p).toMatch(/suche-einstieg/);
      expect(lies(p), `${p}: kein fester Weg zu /matchmaking mehr`).not.toMatch(/href="\/matchmaking"/);
    }
    expect(lies("src/components/GameModes.tsx")).toContain("einstieg = EINSTIEG_ALT");
    expect(lies("src/components/Footer.tsx")).toContain('assistentAn ? einstieg.label : t("footer.matchmaking")');
  });
  it("die Bereichssperre gilt für den neuen Pfad wie für den alten (Footer)", () => {
    expect(lies("src/components/Footer.tsx")).toContain("show(einstiegPfad(einstieg))");
  });
});
