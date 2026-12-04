import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 583: „Spielort festlegen“ und „zum Spielort“ springen zu #spielort; ohne fokussierbares Ziel bliebe der Fokus beim Link.
const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8").replace(/\r\n/g, "\n");

describe("Lobby: Sprungziel Spielort", () => {
  it("jedes Element mit id spielort kann den Fokus annehmen (Captain-Feld und Hinweis für alle anderen)", () => {
    const ziele = [...seite.matchAll(/<(\w+) id="spielort"([^>]*)>/g)];
    expect(ziele.map((z) => z[1]).sort()).toEqual(["p", "section"]);
    for (const [, tag, attribute] of ziele) expect(attribute, tag).toContain("tabIndex={-1}");
  });
  it("im neuen Look ist das Sprungziel ein gewöhnlicher Link, kein Next-Link (der setzt keinen Fokus)", () => {
    const look = readFileSync("src/app/lobby/[id]/LobbyLook.tsx", "utf8");
    expect(look).toContain('const HauptZiel = haupt?.href.startsWith("#") ? "a" : Link;');
    expect(look).toContain("<HauptZiel href={haupt.href}");
  });
  it("das Feld trägt seine Überschrift als Namen", () => {
    expect(seite).toContain('<section id="spielort" tabIndex={-1} aria-labelledby="spielort-titel"');
    expect(seite).toContain('<h2 id="spielort-titel"');
  });
});
