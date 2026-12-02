import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Backlog 381: Browser fragen automatisch /favicon.ico an; die Datei liegt in public/ (ICO-Container mit dem vorhandenen 32x32-PNG), layout.tsx bleibt unverändert.
const lesen = (f: string) => readFileSync(path.join(process.cwd(), f));

describe("public/favicon.ico", () => {
  const ico = lesen("public/favicon.ico");
  const png = lesen("public/icons/favicon-32.png");

  it("ist ein gültiger ICO-Container mit genau einem Bild", () => {
    expect(ico.readUInt16LE(0)).toBe(0); // reserviert
    expect(ico.readUInt16LE(2)).toBe(1); // Typ: Symbol
    expect(ico.readUInt16LE(4)).toBe(1); // ein Bild
    expect(ico[6]).toBe(32); // Breite
    expect(ico[7]).toBe(32); // Höhe
    expect(ico.readUInt32LE(18)).toBe(22); // Bilddaten beginnen hinter Kopf (6) und Eintrag (16)
  });

  it("enthält das vorhandene 32x32-PNG unverändert und die angegebene Länge passt", () => {
    const laenge = ico.readUInt32LE(14);
    expect(laenge).toBe(png.length);
    expect(ico.subarray(22).equals(png)).toBe(true);
    expect(ico.length).toBe(22 + png.length);
  });
});
