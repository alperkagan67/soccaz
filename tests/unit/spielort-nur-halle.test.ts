import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HALLE_WAEHLEN, hatBuchbareHalle, hatSpielort } from "@/lib/spielort";

// Backlog 569 (Entscheid 2026-12-06): Ein Spielort ist nur die Auswahl einer Halle aus der Liste, kein Freitext. Alte Freitext-Orte bleiben lesbar.
const src = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

describe("Spielort nur aus der Hallenliste", () => {
  it("Fehlertext heißt „Wähle eine Halle.“", () => {
    expect(HALLE_WAEHLEN).toBe("Wähle eine Halle.");
  });
  it("wählbar ist nur eine aktive und freigegebene Halle (eine Stelle, D3 ergänzt hier)", () => {
    expect(hatBuchbareHalle({ active: true, approvalStatus: "approved" })).toBe(true);
    expect(hatBuchbareHalle({ active: false, approvalStatus: "approved" })).toBe(false);
    expect(hatBuchbareHalle({ active: true, approvalStatus: "requested" })).toBe(false);
  });
  it("alte Freitext-Orte bleiben lesbar und zählen für „Ort steht“", () => {
    expect(hatSpielort({ venueText: "Soccerhalle Buer, Hauptstr. 1" })).toBe(true);
    expect(hatSpielort({ venueId: "abc" })).toBe(true);
    expect(hatSpielort({ venueText: "  " })).toBe(false);
  });
  it("kein Formular bietet ein Freitext-Feld für den Spielort an", () => {
    for (const d of ["src/app/app/privatspiel/neu/PrivateGameForm.tsx", "src/app/lobby/[id]/PrivateHallPanel.tsx"]) expect(src(d), d).not.toContain('name="venueText"');
    expect(src("src/app/lobby/[id]/LobbyClient.tsx")).not.toContain('<input id="venue"');
  });
  it("die Schreibwege lesen kein Freitext-Feld mehr und prüfen die Halle über waehleHalle", () => {
    const a = src("src/server/privategame-actions.ts");
    expect(a).not.toContain('str(f, "venueText")');
    expect(a.match(/waehleHalle\(/g)?.length).toBeGreaterThanOrEqual(2);
    expect(src("src/server/actions.ts")).toMatch(/setVenueAction\(matchId: string, venueId: string\)[\s\S]*waehleHalle\(venueId, /);
  });
  it("Terminwechsel bei altem Freitext-Ort braucht keine Halle (nur ein Ortswechsel verlangt eine)", () => {
    expect(src("src/server/privategame-aendern.ts")).toContain("m.venueText");
    expect(src("src/server/privategame-aendern.ts")).toContain("spielort.waehleHalle");
  });
});
