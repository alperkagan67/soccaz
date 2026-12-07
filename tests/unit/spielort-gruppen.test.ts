import { describe, expect, it } from "vitest";
import { hallenNachStadt } from "@/lib/spielort";

// Backlog 569: Hallenauswahl: Hallen der Spielstadt zuerst, übrige Städte danach gruppiert; die aktuelle Halle ist immer enthalten.
const H = [
  { id: "1", name: "Zeta", city: "Köln" },
  { id: "2", name: "Alpha", city: "Essen" },
  { id: "3", name: "Beta", city: "Bochum" },
  { id: "4", name: "Gamma", city: "Essen" },
  { id: "5", name: "Delta", city: "Köln" },
];
describe("hallenNachStadt", () => {
  it("Spielstadt zuerst (nach Namen), dann die anderen Städte alphabetisch mit ihren Hallen", () => {
    const g = hallenNachStadt(H, "Essen");
    expect(g.eigene.map((h) => h.name)).toEqual(["Alpha", "Gamma"]);
    expect(g.andere.map((x) => x.city)).toEqual(["Bochum", "Köln"]);
    expect(g.andere[1].hallen.map((h) => h.name)).toEqual(["Delta", "Zeta"]);
  });
  it("jede Halle kommt genau einmal vor, auch ohne bekannte Spielstadt", () => {
    for (const stadt of [null, "Unbekannt", "Essen"]) {
      const g = hallenNachStadt(H, stadt);
      const ids = [...g.eigene, ...g.andere.flatMap((x) => x.hallen)].map((h) => h.id).sort();
      expect(ids).toEqual(["1", "2", "3", "4", "5"]);
    }
    expect(hallenNachStadt(H, null).eigene).toEqual([]);
  });
});
