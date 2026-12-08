import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lightFor } from "@/components/PlayerLight";
import { spielFest } from "@/lib/spieler-licht";

// Backlog 728: Der Rohstatus "confirmed" heißt nur "genug Spieler bereit". Grün/"Bestätigt" erst, wenn BEIDE Captains bestätigt haben; abgesagt nie.
const am = new Date("2026-12-07T10:00:00Z");
const bereit = { ready: true, paid: false };

describe("spielFest", () => {
  it("nur mit beiden Bestätigungen", () => {
    expect(spielFest({ status: "confirmed", homeFinalAt: am, awayFinalAt: am })).toBe(true);
    for (const [homeFinalAt, awayFinalAt] of [[null, null], [am, null], [null, am]]) {
      expect(spielFest({ status: "confirmed", homeFinalAt, awayFinalAt })).toBe(false);
    }
  });
  it("ein abgesagtes Spiel ist nie fest, auch mit beiden Bestätigungen", () => {
    expect(spielFest({ status: "cancelled", homeFinalAt: am, awayFinalAt: am })).toBe(false);
  });
  it("Ampel: bereit ohne beide Bestätigungen ist orange, nicht grün", () => {
    expect(lightFor(bereit, spielFest({ status: "confirmed", homeFinalAt: am, awayFinalAt: null }))).toBe("orange");
    expect(lightFor(bereit, spielFest({ status: "confirmed", homeFinalAt: am, awayFinalAt: am }))).toBe("green");
  });
  it("die Spielliste nutzt die gemeinsame Funktion, nicht den Rohstatus", () => {
    const board = readFileSync("src/server/board.ts", "utf8");
    expect(board).toContain("const confirmed = spielFest(m);");
    expect(board).not.toContain('const confirmed = m.status === "confirmed";');
  });
});
