import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Pilot-P2 PR C (Plan docs/design/pilot-offen-plan.md): Mandats-Kästchen mit Touch-Ziel, Fußzeile text-sm, BottomNav bewusst unverändert (Look-Liste). NUR Quelltext-Pins (bricht bei Umbenennung, beweist kein Verhalten); die Verhaltensprüfung ist E2E: `lobby-captain.spec` (Kästchen ≥ 24 px, Label ≥ 44 px, Klick auf den Text schaltet um) und `ui-seiten.spec` (Fußzeilenlinks ≥ 14 px).
const src = (f: string) => readFileSync(join(__dirname, "..", "..", f), "utf8");

describe("Mandats-Kästchen (CardForm)", () => {
  const card = src("src/app/lobby/[id]/CardForm.tsx");
  it("beide Kästchen 24 px, Zeile als Label mindestens 44 px und anklickbar; Mandatstext unverändert über mandateText", () => {
    expect((card.match(/type="checkbox" className="mt-0\.5 size-6 shrink-0"/g) ?? []).length).toBe(2);
    expect((card.match(/<label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm" htmlFor="card-mandate(-stored)?">/g) ?? []).length).toBe(2);
    expect((card.match(/<span data-testid="card-mandate">\{mandateText\}<\/span>/g) ?? []).length).toBe(2);
  });
});

describe("Fußzeile und BottomNav", () => {
  it("Fußzeile text-sm (nicht mehr text-xs)", () => {
    const f = src("src/components/Footer.tsx");
    expect(f).toContain("text-sm text-muted");
    expect(f).not.toMatch(/<footer[^>]*text-xs/);
  });
  // Bewusst geändert (Backlog 679, Barrierefreiheit, Entscheid Orchestrator 07.12.2026): Die BottomNav-Beschriftung hat jetzt mindestens 14 px (text-sm); der Entscheid t2q vom 24.11. („BottomNav nein“) ist damit aufgehoben, siehe docs/design/look-liste.md Zeile 1.
  it("BottomNav-Beschriftung ist 14 px (Backlog 679, Look-Liste Zeile 1 erledigt)", () => {
    expect(src("src/components/BottomNav.tsx")).toContain("gap-0.5 pt-1.5 text-sm");
    expect(src("docs/design/look-liste.md")).toContain("BottomNav-Beschriftung");
  });
});
