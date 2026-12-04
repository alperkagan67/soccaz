import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Steps } from "@/app/lobby/[id]/Steps";

// Backlog 542 und 544: Reihenfolge der Schritte, Zustand auch für Screenreader, Weg zum Spielort.
const bild = (current: 1 | 2 | 3 | 4, halleOffen = false, aus = false) => {
  const html = renderToStaticMarkup(createElement(Steps, { current, decisions: [], title: "", halleOffen, aus }));
  const li = [...html.matchAll(/<li data-state="(\w+)"([^>]*)>(.*?)<\/li>/g)].map((m) => ({ state: m[1], aktuell: m[2].includes('aria-current="step"'), innen: m[3] }));
  return { html, li, states: li.map((x) => x.state) };
};

describe("aktueller Schritt nie hinter einem offenen", () => {
  it("Phase Bezahlen ohne Halle: Halle ist dran, der dritte Schritt offen", () => {
    expect(bild(3, true).states).toEqual(["done", "current", "todo"]);
  });
  it("bestätigt ohne Halle: Halle ist dran, der dritte Schritt bleibt erledigt", () => {
    expect(bild(4, true).states).toEqual(["done", "current", "done"]);
  });
  it("mit Halle unverändert; data-step bleibt immer die Phase des Spiels", () => {
    expect(bild(3).states).toEqual(["done", "done", "current"]);
    expect(bild(4).states).toEqual(["done", "done", "done"]);
    for (const n of [1, 2, 3, 4] as const) expect(bild(n, true).html).toContain(`data-step="${n}"`);
  });
});

describe("Zustand für Screenreader", () => {
  it.each([[1, false], [2, true], [3, false], [3, true], [4, true]] as const)("Phase %i (Halle offen: %s): genau der aktuelle Schritt trägt aria-current, die anderen sagen erledigt oder offen", (n, offen) => {
    for (const x of bild(n, offen).li) {
      expect(x.aktuell).toBe(x.state === "current");
      if (x.state === "done") expect(x.innen).toContain("(erledigt)");
      if (x.state === "todo") expect(x.innen).toContain("(offen)");
    }
  });
  it("der Haken selbst wird nicht vorgelesen", () => {
    expect(bild(3).html).toContain('<span class="mr-1" aria-hidden="true">✓</span>');
  });
});

describe("Weg zum Spielort", () => {
  it("nur wenn die Halle nach der Terminwahl noch fehlt, führt der Hallenschritt zum Anker (44 px)", () => {
    for (const n of [3, 4] as const) expect(bild(n, true).li[1].innen).toMatch(/^<a href="#spielort" class="[^"]*min-h-11/);
    for (const [n, offen] of [[1, true], [2, true], [3, false]] as const) expect(bild(n, offen).html).not.toContain("#spielort");
  });
  it("die Lobby hat den Anker an beiden Blöcken, die ohne Halle erscheinen", () => {
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(seite.match(/id="spielort"/g)).toHaveLength(2);
  });
});
