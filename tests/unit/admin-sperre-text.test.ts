import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Vertrag 009: Sperren darf jeder Plattform-Admin (Admin 1 und Admin 2). Die Texte im Admin dürfen nicht behaupten, nur Admin 1 setze eine Sperre.
const verlangt = vi.hoisted(() => [] as string[]);
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/session", () => ({ requirePermission: async (p: string) => (verlangt.push(p), { id: "a" }) }));
vi.mock("@/server/admin", () => ({ setBanned: async () => {} }));
vi.mock("@/server/teams", () => ({ DomainError: class extends Error {} }));

const seiten = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? seiten(path.join(dir, e.name)) : e.name.endsWith(".tsx") ? [path.join(dir, e.name)] : []));
/**
 * Was die Seite an Text enthält, aus dem Syntaxbaum gelesen (kein Entfernen von Tags per Ersetzung):
 * `sichtbar` = Text zwischen den Elementen samt Zeichenketten in {…}, in Reihenfolge; `alle` zusätzlich jede andere Zeichenkette (z. B. Bestätigungstexte in Attributen).
 */
function texte(f: string): { sichtbar: string; alle: string } {
  const sichtbar: string[] = [];
  const sonst: string[] = [];
  const lauf = (n: ts.Node) => {
    if (ts.isJsxText(n)) sichtbar.push(n.text);
    else if (ts.isStringLiteralLike(n)) (ts.isJsxExpression(n.parent) && !ts.isJsxAttribute(n.parent.parent) ? sichtbar : sonst).push(n.text);
    else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) sonst.push(n.text);
    ts.forEachChild(n, lauf);
  };
  lauf(ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  const glatt = (teile: string[]) => teile.join("").replace(/\s+/g, " ");
  return { sichtbar: glatt(sichtbar), alle: [glatt(sichtbar), ...sonst].join("\n") };
}

describe("Wer setzt eine Sperre", () => {
  it("die Berechtigung ist 'admin' (Admin 1 und Admin 2), nicht 'owner'", async () => {
    const { setBannedAction } = await import("@/server/admin-actions");
    await setBannedAction("u", true, "Grund");
    expect(verlangt).toEqual(["admin"]);
  });
  it("keine Admin-Seite behauptet, nur Admin 1 setze eine Sperre", () => {
    for (const f of seiten("src/app/admin")) expect(texte(f).alle, f).not.toMatch(/Sperre[^.]*\.?[^.]{0,40}nur Admin 1|nur Admin 1[^.]{0,80}(Sperre|sperr)/);
  });
  it.each(["src/app/admin/zahlungsstreit/page.tsx", "src/app/admin/zahlungsstreit/[id]/page.tsx"])("%s: ein Admin setzt die Sperre von Hand unter Nutzer, protokolliert", (f) => {
    expect(texte(f).sichtbar).toMatch(/ein Admin von Hand unter Nutzer \(protokolliert\)/);
  });
});
