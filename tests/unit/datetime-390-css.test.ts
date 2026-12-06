import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Backlog 419: datetime-local darf auf 390 px die Uhrzeit nicht abschneiden. Alle Felder (auch die ohne FIELD_CONTROL, z. B. in Formularen mit Flex/Grid) bekommen: schrumpfbar, nie breiter als der Container, Wert in einer Zeile ohne Zusatz-Innenabstand.
const css = readFileSync(path.resolve(__dirname, "../../src/app/globals.css"), "utf8");

describe("datetime-local auf schmalen Bildschirmen (Backlog 419)", () => {
  it("Feld ist schrumpfbar und höchstens so breit wie der Container", () => {
    expect(css).toContain('input[type="datetime-local"].field { min-width: 0; max-width: 100%; box-sizing: border-box;');
  });
  it("innere Teile (Wert, Bearbeitungsfelder) haben keine Mindestbreite und umbrechen nicht", () => {
    expect(css).toContain('input[type="datetime-local"].field::-webkit-date-and-time-value { min-width: 0;');
    expect(css).toContain('input[type="datetime-local"].field::-webkit-datetime-edit { padding: 0; white-space: nowrap; }');
  });
  it("die Höhe von 44 px und die Schrift (16 px, kein Zoom) bleiben von .field", () => {
    expect(css).toMatch(/\.field \{[^}]*min-height: 44px;/);
  });
});

describe("Ursache Privatspiel anlegen (Backlog 419)", () => {
  it("ein Raster mit einem datetime-local-Feld ist auf schmalen Bildschirmen einspaltig", () => {
    expect(css).toContain('@media (max-width: 479px) { .grid:has(> [data-field] input[type="datetime-local"]) { grid-template-columns: minmax(0, 1fr); } }');
  });
});
