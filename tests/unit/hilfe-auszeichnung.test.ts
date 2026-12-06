import { describe, expect, it } from "vitest";
import { auszeichnen, istInternerPfad } from "@/lib/hilfe-auszeichnung";

describe("Hilfe-Auszeichner", () => {
  it("fett, Link und Text in Reihenfolge", () => {
    expect(auszeichnen("Hallo **Welt** und [Kontakt](/kontakt)!")).toEqual([
      { art: "text", text: "Hallo " },
      { art: "fett", text: "Welt" },
      { art: "text", text: " und " },
      { art: "link", text: "Kontakt", href: "/kontakt" },
      { art: "text", text: "!" },
    ]);
  });
  it("nur interne Pfade sind Links; alles andere bleibt Text (kein Schema, kein //host, kein mailto)", () => {
    for (const boese of ["https://boese.test", "//boese.test", "javascript:alert(1)", "mailto:a@b.de", "http:/x", "relativ"]) {
      const teile = auszeichnen(`[Klick](${boese})`);
      expect(teile.some((t) => t.art === "link"), boese).toBe(false);
      expect(teile[0], boese).toEqual({ art: "text", text: "Klick" }); // nur der Text bleibt (ein Rest wie ")" bei alert(1) ist harmloser Text)
    }
    expect(istInternerPfad("/halle/anfragen#schritt")).toBe(true);
    expect(istInternerPfad("/")).toBe(true);
    expect(istInternerPfad("//x")).toBe(false);
  });
  it("HTML bleibt Text (wird nie als HTML ausgegeben, die Oberfläche setzt React-Elemente)", () => {
    expect(auszeichnen("<b>x</b>")).toEqual([{ art: "text", text: "<b>x</b>" }]);
  });
  it("leerer Text, Text ohne Auszeichnung", () => {
    expect(auszeichnen("")).toEqual([]);
    expect(auszeichnen("nur Text")).toEqual([{ art: "text", text: "nur Text" }]);
  });
});
