import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Fehlerbild #737 (zweimal rot, nur look-seitenwechsel): der Sollwert wurde gelesen, solange das Streaming noch lief (Fußzeile und Leiste lagen versteckt in <div hidden id="S:n">).
// Die Spec darf erst lesen, wenn das Zwischenlager leer ist, und den Sollwert zweimal gleich lesen. Wächter auf den Quelltext (die Spec selbst läuft nur im Browser).
const spec = readFileSync("tests/e2e/look-seitenwechsel.spec.ts", "utf8");

describe("look-seitenwechsel wartet auf das Ende des Streamings", () => {
  it("wartet auf [id^=\"S:\"][hidden]", () => {
    expect(spec).toContain("document.querySelector('[id^=\"S:\"][hidden]')");
    expect(spec).toMatch(/const streamingFertig = \(page: Page\) => page\.waitForFunction\(/);
  });
  it("jede Lesung des Stands geht über lesen(); stand() wird nur dort aufgerufen", () => {
    expect(spec.match(/\bstand\(/g)?.length).toBe(2); // Definition-Aufrufe: zwei Aufrufe in lesen()
    expect(spec).toContain("const soll = await lesen(frisch);");
    expect(spec).toContain("expect.poll(() => lesen(page)");
    expect(spec).not.toMatch(/await stand\(frisch\)|expect\.poll\(\(\) => stand\(/);
  });
  it("zwei gleiche Lesungen hintereinander, die Erwartung bleibt toEqual(soll)", () => {
    expect(spec).toContain("if (jetzt === letzter) return");
    expect(spec).toContain(".toEqual(soll)");
  });
});
