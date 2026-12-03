import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Backlog 442: Parameter geprüft und begrenzt, Stadt-Filter bleibt beim Blättern, Knöpfe mit Tippfläche.
const stand = vi.hoisted(() => ({ zeilen: 0, aufrufe: [] as unknown[][] }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false }));
vi.mock("@/server/venues", async (echt) => ({
  ...(await echt<typeof import("@/server/venues")>()),
  listPublicVenues: async (...a: unknown[]) => {
    stand.aufrufe.push(a);
    return Array.from({ length: stand.zeilen }, (_, i) => ({ id: `v${i}`, name: `Halle ${i}.`, city: "Essen", surface: null, is_partner: false, avg: null, n: 0 }));
  },
}));

const { default: Seite } = await import("@/app/hallen/page");
const { hallenSeite, HALLEN_PRO_SEITE, HALLEN_SEITE_MAX } = await import("@/server/venues");
const html = async (sp: Record<string, string>) => renderToStaticMarkup(createElement("div", null, await Seite({ searchParams: Promise.resolve(sp), params: Promise.resolve({}) } as never)));

describe("Seitenzahl aus der Adresse", () => {
  it("nur Ziffern, begrenzt", () => {
    for (const w of [undefined, "", "abc", "-2", "1.5", "1e3", "99999", ["2"], "0"]) expect(hallenSeite(w), String(w)).toBe(1);
    expect(hallenSeite("7")).toBe(7);
    expect(hallenSeite("9999")).toBe(HALLEN_SEITE_MAX);
  });
});

describe("/hallen seitenweise", () => {
  it("erste Seite: höchstens eine Seite Zeilen, Weiter mit Stadt-Filter und Tippfläche", async () => {
    stand.zeilen = HALLEN_PRO_SEITE + 1;
    const m = await html({ city: "Essen" });
    expect(m.split('href="/hallen/v').length - 1).toBe(HALLEN_PRO_SEITE);
    expect(m).toContain('href="/hallen?city=Essen&amp;page=2"');
    expect(m).toContain("!min-h-11");
    expect(stand.aufrufe.at(-1)).toEqual(["Essen", 1]);
  });
  it("unbekannte Stadt und kaputte Seite werden verworfen; wenige Zeilen: kein Blättern", async () => {
    stand.zeilen = 3;
    const m = await html({ city: "Nirgendwo", page: "1;drop" });
    expect(stand.aufrufe.at(-1)).toEqual([undefined, 1]);
    expect(m).not.toContain("Seite 1");
  });
  it("hinter dem Ende: eigener Satz und Zurück", async () => {
    stand.zeilen = 0;
    const m = await html({ page: "5" });
    expect(m).toContain("Auf dieser Seite gibt es keine Hallen.");
    expect(m).toContain('href="/hallen?page=4"');
  });
});
