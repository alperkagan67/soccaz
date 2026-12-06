import { describe, expect, it } from "vitest";
import { karteGefragt } from "@/lib/card-view";

// Backlog 520: Bei 0 € fragt die Lobby nie nach einer Karte.
describe("karteGefragt", () => {
  it.each([
    [false, 0, false],
    [false, 800, false],
    [false, null, false],
    [true, 0, false],
    [true, 800, true],
    [true, null, true],
    [true, undefined, true],
  ])("Kartenmodell %s, Preis %s -> %s", (an, preis, soll) => {
    expect(karteGefragt(an, preis)).toBe(soll);
  });
});
