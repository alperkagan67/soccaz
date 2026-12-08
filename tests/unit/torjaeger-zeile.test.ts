import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Torjaeger } from "@/app/teams/[slug]/TeamLook";
import { TopScorers } from "@/app/teams/[slug]/TopScorers";

// Messung 730/751: seit der Namenslink 44 px hoch ist, muss die Torzahl mittig zur Zeile stehen.
const html = renderToStaticMarkup(createElement(TopScorers, { scorers: [{ id: "a", name: "Olga", profilOffen: true, goals: 2 }], viewer: { kind: "member" } as never }));

describe("Torjäger-Zeile", () => {
  it("Name und Torzahl stehen auf einer Höhe (items-center)", () => {
    expect(html.match(/<li class="([^"]*)"/)?.[1].split(" ")).toContain("items-center");
  });
});

describe("Torjäger: Einzahl und Mehrzahl", () => {
  const scorers = [{ id: "a", name: "Olga", profilOffen: true, goals: 1 }, { id: "b", name: "Paul", profilOffen: false, goals: 2 }];
  for (const [name, el] of [
    ["Standard-Ansicht", createElement(TopScorers, { scorers, viewer: { kind: "member" } as never })],
    ["neuer Look", createElement(Torjaeger, { scorers, sichtbar: true })],
  ] as const) {
    it(name + ": „1 Tor“, „2 Tore“", () => {
      const h = renderToStaticMarkup(el).replace(/<!-- -->/g, "");
      expect(h).toContain(">1 Tor<");
      expect(h).toContain(">2 Tore<");
    });
  }
});
