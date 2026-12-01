import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// Vertrag 009: Sperren darf jeder Plattform-Admin (Admin 1 und Admin 2). Die Texte im Admin dürfen nicht behaupten, nur Admin 1 setze eine Sperre.
const verlangt = vi.hoisted(() => [] as string[]);
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/session", () => ({ requirePermission: async (p: string) => (verlangt.push(p), { id: "a" }) }));
vi.mock("@/server/admin", () => ({ setBanned: async () => {} }));
vi.mock("@/server/teams", () => ({ DomainError: class extends Error {} }));

const seiten = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? seiten(path.join(dir, e.name)) : e.name.endsWith(".tsx") ? [path.join(dir, e.name)] : []));
const text = (f: string) => readFileSync(f, "utf8").replace(/\{" "\}/g, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

describe("Wer setzt eine Sperre", () => {
  it("die Berechtigung ist 'admin' (Admin 1 und Admin 2), nicht 'owner'", async () => {
    const { setBannedAction } = await import("@/server/admin-actions");
    await setBannedAction("u", true, "Grund");
    expect(verlangt).toEqual(["admin"]);
  });
  it("keine Admin-Seite behauptet, nur Admin 1 setze eine Sperre", () => {
    for (const f of seiten("src/app/admin")) expect(text(f), f).not.toMatch(/Sperre[^.]*\.?[^.]{0,40}nur Admin 1|nur Admin 1[^.]{0,80}(Sperre|sperr)/);
  });
  it.each(["src/app/admin/zahlungsstreit/page.tsx", "src/app/admin/zahlungsstreit/[id]/page.tsx"])("%s: ein Admin setzt die Sperre von Hand unter Nutzer, protokolliert", (f) => {
    expect(text(f)).toMatch(/ein Admin von Hand unter Nutzer \(protokolliert\)/);
  });
});
