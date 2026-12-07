import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { karteKey } from "@/lib/halle-karte";

// Backlog 687: der Karten-Schlüssel auf /halle enthält die Runde (sonst bleibt die Meldung der alten Karte in der neuen stehen: doppelter role=alert).
describe("karteKey", () => {
  it("gleiche Runde = gleicher Schlüssel; andere Runde, Halle oder Spiel = anderer", () => {
    expect(karteKey("m1", "v1", 2)).toBe(karteKey("m1", "v1", 2));
    expect(karteKey("m1", "v1", 3)).not.toBe(karteKey("m1", "v1", 2));
    expect(karteKey("m1", "v2", 2)).not.toBe(karteKey("m1", "v1", 2));
    expect(karteKey("m2", "v1", 2)).not.toBe(karteKey("m1", "v1", 2));
  });
  it("Runde 0 und 1 sind verschieden; keine Verwechslung durch Zusammenkleben", () => {
    expect(karteKey("m", "v", 0)).not.toBe(karteKey("m", "v", 1));
    expect(karteKey("m", "v1", 2)).not.toBe(karteKey("m", "v", 12));
  });
});

describe("page.tsx", () => {
  const q = readFileSync("src/app/halle/page.tsx", "utf8");
  it("die Anfragekarte nutzt karteKey mit der Runde als key", () => {
    expect(q).toContain('<li key={karteKey(q.matchId, q.venueId, q.round)} className="card space-y-2" data-testid="inquiry">');
  });
  it("kein key={uid} mehr an der Anfragekarte (uid bleibt für die ids im Formular)", () => {
    expect(q).not.toMatch(/<li key=\{uid\}/);
    expect(q).toContain("uid={uid}");
  });
});
