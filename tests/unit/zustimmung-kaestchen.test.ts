import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 252: das Zustimmungs-Kästchen im Bestätigungsdialog ist gut erkennbar (24 px); die Zustimmungslogik bleibt.
describe("Bestätigungsdialog: Zustimmungs-Kästchen", () => {
  const quelle = readFileSync("src/components/ui/ConfirmDialog.tsx", "utf8");
  const zeile = quelle.split("\n").find((z) => z.includes('-consent`} type="checkbox"'))!;

  it("24 px und nicht stauchbar", () => {
    expect(zeile).toContain("-mt-0.5 size-6 shrink-0"); // -2 px: Mitte des Kästchens = Mitte der ersten Textzeile (20 px)
  });
  it("weiter Pflichtfeld, an den Zustimmungsstand gebunden, in einer 44-px-Zeile", () => {
    expect(zeile).toContain("required");
    expect(zeile).toContain("checked={agreed}");
    expect(zeile).toContain("setAgreed(e.target.checked)");
    expect(quelle).toMatch(/htmlFor=\{`\$\{id\}-consent`\} className="flex min-h-\[var\(--tap\)\]/);
  });
});
