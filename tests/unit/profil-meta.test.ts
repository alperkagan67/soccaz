import { describe, expect, it } from "vitest";
import { profilMeta } from "@/lib/profil-meta";

describe("profilMeta (Untertitel von /app)", () => {
  it("beides vorhanden: Position · Stadt", () => expect(profilMeta("Angriff", "Essen")).toBe("Sturm · Essen")); // Anzeigewort
  it("ohne Position: nur die Stadt, kein „null“", () => expect(profilMeta(null, "Essen")).toBe("Essen"));
  it("ohne Stadt: nur die Position", () => expect(profilMeta("Angriff", undefined)).toBe("Sturm"));
  it("ohne beides oder nur Leerzeichen: kein Untertitel", () => {
    expect(profilMeta(null, null)).toBeUndefined();
    expect(profilMeta("  ", "")).toBeUndefined();
  });
  it("kein Ergebnis enthält jemals „null“ oder „undefined“", () => {
    for (const [p, c] of [[null, null], [null, "Bochum"], ["Torwart", null], [undefined, undefined]] as const) expect(String(profilMeta(p, c))).not.toMatch(/null/);
  });
});
