import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TopScorers } from "@/app/teams/[slug]/TopScorers";

// Messung 730/751: seit der Namenslink 44 px hoch ist, muss die Torzahl mittig zur Zeile stehen.
const html = renderToStaticMarkup(createElement(TopScorers, { scorers: [{ id: "a", name: "Olga", profilOffen: true, goals: 2 }], viewer: { kind: "member" } as never }));

describe("Torjäger-Zeile", () => {
  it("Name und Torzahl stehen auf einer Höhe (items-center)", () => {
    expect(html.match(/<li class="([^"]*)"/)?.[1].split(" ")).toContain("items-center");
  });
});
