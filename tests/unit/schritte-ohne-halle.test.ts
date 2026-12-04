import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Steps } from "@/app/lobby/[id]/Steps";

// Backlog 510: Die Schrittanzeige hakt „Halle“ nicht ab, solange keine Halle gewählt ist.
/** Entfernt Tags, bis sich nichts mehr ändert (CodeQL: ein einzelner Durchgang gilt als unvollständig). */
const ohneTags = (text: string): string => {
  let alt: string;
  do {
    alt = text;
    text = text.replace(/<[^>]+>/g, "");
  } while (text !== alt);
  return text;
};
const schritte = (current: 1 | 2 | 3 | 4, halleOffen?: boolean) => {
  const html = renderToStaticMarkup(createElement(Steps, { current, decisions: [], title: "", halleOffen }));
  // Zustand und sichtbarer Text je Schritt (nur für Screenreader Gedachtes zählt nicht mit)
  return [...html.matchAll(/<li data-state="(\w+)"[^>]*>(.*?)<\/li>/g)].map((m) => `${m[1]} ${m[2].replace(/<span class="sr-only">[^<]*<\/span>/g, "").replace(/<span class="mr-1"[^>]*>([^<]*)<\/span>/, "$1 ")}`).map(ohneTags);
};

describe("Schrittanzeige ohne Halle", () => {
  it.each([3, 4] as const)("Schritt %i ohne Halle: Nummer statt Haken, der Hallenschritt ist dran", (current) => {
    const [uhrzeit, halle] = schritte(current, true);
    expect(uhrzeit).toBe("done ✓ Uhrzeit");
    expect(halle).toBe("current 2 Halle"); // Backlog 542: die offene Halle ist der aktuelle Schritt
    expect(halle).not.toContain("✓"); // 510 bleibt: kein Haken, solange die Halle offen ist
  });

  it("mit Halle (oder ohne Angabe) wie bisher abgehakt", () => {
    for (const offen of [false, undefined]) expect(schritte(3, offen)[1]).toBe("done ✓ Halle");
  });

  it("in Schritt 1 und 2 ändert die Angabe nichts", () => {
    for (const current of [1, 2] as const) expect(schritte(current, true)).toEqual(schritte(current, false));
  });

  it("die Lobby gibt „offen“ nur, wenn weder Halle noch Ortstext gesetzt ist", () => {
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(seite).toContain("halleOffen={!match.venueName && !match.venueText}");
  });
});
