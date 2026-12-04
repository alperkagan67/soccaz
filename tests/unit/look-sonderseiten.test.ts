import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Look klein für die Sonderseiten /kontakt und /unter-16: nur die Hülle (Schalter look_start_enabled, Standard AUS), die Seiten selbst bleiben Zeichen für Zeichen. /offline bleibt bewusst hell (statischer Rückfall, kein Schalter-Zugriff).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Sonderseiten im Look (klein)", () => {
  it("/kontakt und /unter-16: Layout ist nur die Hülle", () => {
    for (const b of ["kontakt", "unter-16"]) {
      const l = lesen(`src/app/${b}/layout.tsx`);
      expect(l, b).toContain("<LookHuelle>{children}</LookHuelle>");
      expect(l, b).toContain('from "@/components/look/LookHuelle"');
      expect(l, b).not.toMatch(/className|style=|@\/server\//);
    }
  });
  it("die Seiten selbst tragen keinen Look-Bezug (AUS-DOM unverändert)", () => {
    for (const b of ["kontakt", "unter-16", "offline"]) expect(lesen(`src/app/${b}/page.tsx`), b).not.toMatch(/components\/look|look-schalter|data-look/);
  });
  it("/offline hat kein Layout mit Hülle (statischer Rückfall der Offline-Seite)", () => {
    expect(() => lesen("src/app/offline/layout.tsx")).toThrow();
  });
});
