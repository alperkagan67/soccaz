import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Fehlerbild #737 (zweimal rot, nur look-seitenwechsel): der Sollwert wurde gelesen, solange das Streaming noch lief (Fußzeile und Leiste lagen versteckt in <div hidden id="S:n">).
// Die Spec darf erst lesen, wenn das Zwischenlager leer ist, und den Sollwert zweimal gleich lesen. Wächter auf den Quelltext (die Spec selbst läuft nur im Browser).
const spec = readFileSync("tests/e2e/look-seitenwechsel.spec.ts", "utf8");

describe("look-seitenwechsel wartet auf das Ende des Streamings", () => {
  it("wartet auf [id^=\"S:\"][hidden]", () => {
    expect(spec).toContain("document.querySelector('[id^=\"S:\"][hidden]')");
    expect(spec).toMatch(/const streamingFertig = \(page: Page\) => page\.waitForFunction\(/);
    // begrenzt und ohne Abbruch: auf Fehlerseiten (404) bleibt ein Rest des Zwischenlagers dauerhaft stehen, ein Warten ohne Grenze hängt dort
    expect(spec).toContain("{ timeout: 6_000 }).catch(() => undefined)");
  });
  it("jede Lesung des Stands geht über lesen(); stand() wird nur dort aufgerufen", () => {
    expect(spec.match(/\bstand\(/g)?.length).toBe(2); // Definition-Aufrufe: zwei Aufrufe in lesen()
    expect(spec).toContain("const soll = await lesen(frisch);");
    expect(spec).toContain("expect.poll(() => lesen(page), {");
    expect(spec).not.toMatch(/await stand\(frisch\)|expect\.poll\(\(\) => stand\(/);
  });
  it("lesen() ruft streamingFertig VOR der ersten Lesung und vor jeder weiteren (genau zwei Aufrufe, Reihenfolge fest)", () => {
    const rumpf = spec.slice(spec.indexOf("async function lesen(page: Page) {"), spec.indexOf("async function geladen("));
    const lesungen = (rumpf.match(/await stand\(page\)/g) ?? []).length;
    expect(rumpf.match(/await streamingFertig\(page\);/g)?.length).toBe(2);
    expect(lesungen).toBe(2);
    // erste Lesung: unmittelbar davor das Warten; weitere Lesung: nach der Pause, ebenfalls unmittelbar davor
    expect(rumpf).toMatch(/\{\s*await streamingFertig\(page\);\s*let letzter = JSON\.stringify\(await stand\(page\)\);/);
    expect(rumpf).toMatch(/waitForTimeout\(150\);\s*await streamingFertig\(page\);\s*const jetzt = JSON\.stringify\(await stand\(page\)\);/);
  });
  it("zwei gleiche Lesungen hintereinander, die Erwartung bleibt toEqual(soll)", () => {
    expect(spec).toContain("if (jetzt === letzter) return");
    expect(spec).toContain(".toEqual(soll)");
  });
});
