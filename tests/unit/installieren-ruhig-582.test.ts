import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 582: der Installationshinweis steht auf jeder Seite neben deren Hauptaktion; sein Knopf darf nicht gleich stark sein.
const hinweis = readFileSync("src/components/InstallHint.tsx", "utf8");

describe("Installationshinweis: ruhiger Knopf", () => {
  it("keine gefüllte Hauptknopf-Fläche im Hinweis", () => {
    expect(hinweis).not.toMatch(/btn-primary|bg-accent\b/);
  });
  it("„Installieren“ ist ein ruhiger Knopf ohne verkleinerte Höhe (44 px aus .btn)", () => {
    expect(hinweis).toMatch(/<button\s+className="btn btn-ghost"\s+onClick=[\s\S]*?Installieren\s*<\/button>/);
  });
});
