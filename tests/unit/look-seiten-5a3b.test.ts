import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket 5a-3b: Hilfe und Rechtstexte bekommen NUR die Hülle (Schalter look_start_enabled). Der Text der Seiten bleibt unverändert (Kanzlei).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const SEITEN = ["hilfe", "datenschutz", "impressum", "agb", "hausordnung"];

describe("Paket 5a-3b: Hilfe und Rechtstexte", () => {
  it("jede Seite hat ein Layout, das nur die Hülle trägt", () => {
    for (const s of SEITEN) {
      const l = lesen(`src/app/${s}/layout.tsx`);
      expect(l, s).toContain("<LookHuelle>{children}</LookHuelle>");
      expect(l, s).toContain('from "@/components/look/LookHuelle"');
      expect(l, s).not.toMatch(/className|style=/); // kein eigenes Aussehen
    }
  });
  it("die Seiten selbst haben keine Look-Bezüge (Inhalt unverändert)", () => {
    for (const s of SEITEN) expect(lesen(`src/app/${s}/page.tsx`), s).not.toMatch(/LookHuelle|LookSeite|data-look|look-schalter/);
  });
});
