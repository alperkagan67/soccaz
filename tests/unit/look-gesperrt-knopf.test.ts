import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Erstnutzer-Test Lobby-PR1, Fall 1: der gesperrte „Bereit machen“-Knopf (.btn, disabled) wirkte wie ein aktiver Knopf. Gedämpft, gestrichelt, Text --muted, auch gegen die Panel-Regeln.
const css = readFileSync("src/components/look/look.css", "utf8");
describe("Look: gesperrte .btn", () => {
  it("die Regel für .look .btn:disabled steht da und dämpft Text, Rand und Hintergrund mit !important", () => {
    const regel = css.split("\n").find((z) => z.startsWith(".look .btn:disabled"));
    expect(regel).toBeDefined();
    expect(regel).toContain("color: var(--muted) !important");
    expect(regel).toContain("dashed var(--control-line) !important");
    expect(regel).toContain("background: var(--panel-2) !important");
  });
});
