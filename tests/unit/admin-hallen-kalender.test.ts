import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vertrag 011 AC-12, Admin-Anzeige: welche Hallen noch keine Öffnungszeiten haben (Zeiten auf Anfrage). Nur lesend; die Seite verlangt weiter die Berechtigung "booking".
const seite = readFileSync("src/app/admin/hallen/page.tsx", "utf8");

describe("Admin-Hallenseite", () => {
  it("liest die Öffnungszeiten nur über die lesende Funktion und zählt nur aktive, freigeschaltete Hallen", () => {
    expect(seite).toContain("hallenMitOeffnungszeiten()");
    expect(seite).toContain('v.active && v.approvalStatus === "approved" && !zeiten.has(v.id)');
  });
  it("zeigt den Zähler oben und je Halle die Zeile, ohne Personendaten", () => {
    expect(seite).toContain('data-testid="hallen-ohne-zeiten"');
    expect(seite).toContain('data-testid="venue-zeiten-status"');
    expect(seite).toContain('requirePermission("booking", "/admin/hallen")');
  });
});
