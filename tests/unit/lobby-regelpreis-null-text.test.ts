import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Review PR1, Fund 2: Sperrtext und Fristsatz der Lobby prüfen den ANGEZEIGTEN Preis (payments.priceCents, auch Regelpreis), nicht match.priceCents. Bei Regelpreis 0 stünde sonst fälschlich „Karte hinterlegen“.
const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
describe("Lobby: Karten-Hinweise folgen dem angezeigten Preis", () => {
  it("Sperrtext und Fristsatz fragen payments.priceCents", () => {
    const stellen = seite.split("\n").filter((z) => z.includes("cardOn && ") && z.includes("priceCents !== 0"));
    expect(stellen.length).toBe(2);
    for (const z of stellen) {
      expect(z).toContain("cardOn && payments.priceCents !== 0");
      expect(z).not.toContain("match.priceCents !== 0");
    }
  });
});
