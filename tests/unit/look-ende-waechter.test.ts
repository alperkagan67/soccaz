import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Next hält die vorherige Seite beim Wegnavigieren versteckt im Dokument (Activity); ihr Look-Abschnitt trägt dann `data-look-ende`.
// Jede Prüfung „gibt es auf der Seite …?“ (`:has`) in look.css muss deshalb am sichtbaren Abschnitt hängen, sonst wirkt die Regel auf der nächsten Seite weiter.
const SICHTBAR = "[data-look]:not([data-look-ende])";
const css = readFileSync("src/components/look/look.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Die Argumente aller `:has(…)` eines Textes (Klammern gezählt). */
function hasArgumente(text: string): string[] {
  const treffer: string[] = [];
  for (let i = text.indexOf(":has("); i >= 0; i = text.indexOf(":has(", i + 1)) {
    let tiefe = 1;
    let j = i + 5;
    for (; j < text.length && tiefe > 0; j++) tiefe += text[j] === "(" ? 1 : text[j] === ")" ? -1 : 0;
    treffer.push(text.slice(i + 5, j - 1).trim());
  }
  return treffer;
}

/** `:has`-Prüfungen in Regeln an `body`, die weder am sichtbaren Abschnitt noch am (immer sichtbaren) Kopf hängen. */
const verstoesse = (stil: string) =>
  [...stil.matchAll(/body:has\([^{},]*/g)].flatMap(([selektor]) => hasArgumente(selektor).filter((a) => !a.startsWith(SICHTBAR) && !a.startsWith("header ")).map((a) => `${selektor.trim()} → ${a}`));

describe("look.css: keine Wirkung aus versteckt gehaltenen Seiten", () => {
  it("der Wächter erkennt die Lücke", () => {
    expect(verstoesse("body:has([data-look] [data-liste]) nav a { }")).toHaveLength(1);
    expect(verstoesse(`body:has(${SICHTBAR}):has([data-teamseite]) header a { }`)).toHaveLength(1);
    expect(verstoesse(`body:has(${SICHTBAR}) main:has([data-turnierseite]) { }`)).toHaveLength(1);
    expect(verstoesse(`a { }\nbody:has(${SICHTBAR} [data-liste]):has(header a[href^="/anmelden"]) nav a, body:has([data-look] [data-halle]) nav a { }`)).toHaveLength(1);
    expect(verstoesse(`body:has(${SICHTBAR}:not([style*="display: none"]) [data-look-fuss]) > footer { }`)).toEqual([]);
  });

  it("jede Regel an body hängt am sichtbaren Abschnitt", () => {
    expect([...css.matchAll(/body:has\(/g)].length).toBeGreaterThan(20);
    expect(verstoesse(css)).toEqual([]);
  });
});
