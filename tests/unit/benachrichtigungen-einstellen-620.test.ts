import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 620: der Weg vom Posteingang zu den Einstellungen war grau, klein und hieß wie der Menüpunkt „Einstellungen“.
const seite = readFileSync("src/app/app/benachrichtigungen/page.tsx", "utf8").replace(/\r\n/g, "\n");

describe("Posteingang: Weg zu den Benachrichtigungs-Einstellungen", () => {
  it("eigener Name, 44 px, unterstrichene Akzentschrift, kein Knopf", () => {
    expect(seite).toContain('<Link href="/app/einstellungen/benachrichtigungen" className="inline-flex min-h-11 items-center text-sm text-accent-fg underline underline-offset-4">Benachrichtigungen einstellen</Link>');
    expect(seite).not.toContain("btn");
  });
  it("steht in beiden Ansichten unter der Überschrift, nicht daneben", () => {
    expect(seite).not.toContain("extra={einstellungenLink}");
    expect(seite).toMatch(/<h1 className="text-2xl font-bold">Benachrichtigungen<\/h1>\}\n\s+\{einstellungenLink\}/);
  });
});
