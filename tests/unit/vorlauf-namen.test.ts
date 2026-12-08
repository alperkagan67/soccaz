import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as deadlines from "@/lib/deadlines";

const requests = readFileSync("src/server/requests.ts", "utf8");

// Backlog 747: zwei Mindestvorläufe, zwei Namen (vorher beide MIN_LEAD_HOURS mit 1 bzw. 24).
describe("Mindestvorlauf: eindeutige Namen, Werte unverändert", () => {
  it("jedes Spiel: 1 Stunde", () => {
    expect((deadlines as Record<string, unknown>).GAME_MIN_LEAD_HOURS).toBe(1);
    expect("MIN_LEAD_HOURS" in deadlines).toBe(false);
  });
  it("Anfrage: 24 Stunden", () => {
    expect(requests).toContain("export const REQUEST_MIN_LEAD_HOURS = 24;");
    expect(requests).not.toMatch(/\bMIN_LEAD_HOURS\b/);
  });
});

describe("Mindestvorlauf: die Namen werden nicht vertauscht", () => {
  it("Anfragen nutzen nicht den Spiel-Vorlauf, die Fristen nicht den Anfrage-Vorlauf", () => {
    expect(requests).not.toContain("GAME_MIN_LEAD_HOURS");
    expect(readFileSync("src/lib/deadlines.ts", "utf8")).not.toContain("REQUEST_");
  });
});
