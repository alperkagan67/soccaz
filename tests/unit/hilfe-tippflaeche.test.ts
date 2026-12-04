import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Backlog 504: Hilfe ohne neuen Look: Fragezeilen mindestens 44 px hoch (das Aufklapp-Dreieck bleibt), kleine Hinweise 14 px.
const lesen = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");

describe("Hilfe: Tippfläche und Schriftgröße", () => {
  it("Fragezeile mindestens 44 px, Text mittig, Darstellung bleibt list-item (Dreieck sichtbar)", () => {
    const klassen = /<summary className="([^"]+)"/.exec(lesen("src/app/hilfe/Q.tsx"))![1].split(" ");
    expect(klassen).toEqual(expect.arrayContaining(["min-h-11", "content-center", "cursor-pointer"]));
    expect(klassen.filter((k) => /^(inline-)?(flex|grid|block)$|^list-none$/.test(k))).toEqual([]);
  });
  it("kein Text unter 14 px auf der Hilfe-Seite", () => {
    for (const f of ["src/app/hilfe/page.tsx", "src/app/hilfe/Q.tsx"]) expect(lesen(f), f).not.toMatch(/\btext-xs\b/);
    expect(lesen("src/app/hilfe/page.tsx")).toContain('a.klein ? "text-sm" : undefined');
  });
});
