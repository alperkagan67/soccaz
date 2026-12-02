import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateField } from "@/components/ui/DateField";

// Backlog 347 Phase 2b: Admin-Masken nutzen DateField/DateTimeField statt roher Datums-Eingaben; Monatsfelder bleiben.
const lesen = (p: string) => readFileSync(p, "utf8");
const MASKEN = ["ausgaben", "hallen", "ligen", "sponsoren", "profitag"].map((n) => (n === "ausgaben" ? "src/app/admin/finanzen/ausgaben/page.tsx" : `src/app/admin/${n}/page.tsx`));

describe("Admin-Masken: einheitliche Datumsfelder", () => {
  it("keine rohen type=date/datetime-local mehr in den fünf Masken", () => {
    for (const p of MASKEN) expect(lesen(p), p).not.toMatch(/type="(date|datetime-local)"/);
  });
  it("Masken importieren DateField bzw. DateTimeField (Profitag)", () => {
    for (const p of MASKEN.filter((x) => !x.includes("profitag"))) expect(lesen(p), p).toContain("@/components/ui/DateField");
    expect(lesen("src/app/admin/profitag/page.tsx")).toContain("@/components/ui/DateTimeField");
  });
  it("Monatsfelder (Finanzen) bleiben nativ", () => {
    expect(lesen("src/app/admin/finanzen/ausgaben/page.tsx")).toContain('type="month"');
    expect(lesen("src/app/admin/finanzen/page.tsx")).toContain('type="month"');
  });
  it("DateField mit eigener id (mehrere Hallen-Formulare auf einer Seite)", () => {
    const a = renderToStaticMarkup(createElement(DateField, { name: "validFrom", id: "from-a", label: "Gültig ab" }));
    const b = renderToStaticMarkup(createElement(DateField, { name: "validFrom", id: "from-b", label: "Gültig ab" }));
    expect(a).toContain('id="from-a"');
    expect(a).toContain('for="from-a"');
    expect(b).toContain('id="from-b"');
    expect(renderToStaticMarkup(createElement(DateField, { name: "x", label: "X" }))).toContain('id="field-x"');
  });
});
