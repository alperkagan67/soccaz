import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 378: Knöpfe des Installationshinweises mindestens 44 px (der Hinweis selbst bleibt schließbar).
describe("Installationshinweis: Tippflächen", () => {
  const f = readFileSync("src/components/InstallHint.tsx", "utf8");
  it("„Installieren“ nutzt die Standardhöhe von .btn (44 px), keine kleinere Mindesthöhe", () => {
    expect(f).toContain('className="btn btn-ghost"'); // ruhig, nicht gefüllt (Backlog 582)
    expect(f).not.toMatch(/min-h-(?:[0-9]|10)\b/);
    expect(readFileSync("src/app/globals.css", "utf8")).toMatch(/\.btn \{[^}]*min-height: 44px;/);
  });
  it("Schließen-Knopf 44 x 44 px mit Namen", () => {
    expect(f).toContain('className="inline-flex size-11 shrink-0 items-center justify-center text-muted hover:text-ink" onClick={dismiss} aria-label="Hinweis schließen"');
  });
});
