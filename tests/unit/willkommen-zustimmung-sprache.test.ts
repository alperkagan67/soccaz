import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LESEHILFE_EN } from "@/lib/i18n-willkommen";

// Backlog 724b: Englisch ist nur Lesehilfe (verbindlich bleibt Deutsch); die Zustimmung merkt sich im Protokoll, in welcher Sprache sie gezeigt wurde.
const h = vi.hoisted(() => ({ sprache: "de" as string | undefined, protokoll: [] as unknown[][] }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: (n: string) => (n === "socaz_locale" && h.sprache !== undefined ? { value: h.sprache } : undefined) }) }));
vi.mock("@/auth", () => ({ auth: async () => null, signOut: vi.fn(), signIn: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void h.protokoll.push(a) }));
vi.mock("@/server/session", () => ({ requireLoggedIn: async () => ({ id: "u1", onboardedAt: null }), requireUser: vi.fn(), getCurrentUser: vi.fn(), requirePermission: vi.fn(), abmelden: vi.fn() }));
vi.mock("@/db", () => ({ db: { update: () => ({ set: () => ({ where: () => ({ returning: async () => [{ id: "u1" }] }) }) }) } }));
vi.mock("next/navigation", () => ({ redirect: (ziel: string) => { throw new Error(`REDIRECT:${ziel}`); } }));
vi.mock("@/server/einladung-absicht-actions", () => ({ einladungslinkEinfuegenAction: async () => ({ error: "x" }) }));
const { completeOnboardingAction } = await import("@/server/actions");
const { buildPlayerSteps } = await import("@/app/willkommen/PlayerOnboarding");

const absenden = () => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: "Kim", city: "Köln", position: "Angriff", birthDate: "1990-03-15", gastProfil: "privat", terms: "on", next: "/app" })) fd.set(k, v);
  return completeOnboardingAction(undefined as never, fd);
};

beforeEach(() => {
  h.protokoll.length = 0;
});

describe("Sprache der gezeigten Zustimmung", () => {
  it.each(["de", "en"] as const)("steht im Protokoll (%s)", async (sprache) => {
    h.sprache = sprache;
    await expect(absenden()).rejects.toThrow("REDIRECT:/app");
    expect(h.protokoll).toEqual([["u1", "user.onboarded", "user", "u1", { after: { sprache } }]]);
  });
  it("Wortlaut freigegeben und nur an EINER Stelle im Code", () => {
    expect(LESEHILFE_EN).toBe("This English text is a reading aid. The German version is binding.");
    const dateien = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((d) => /.tsx?$/.test(d) && statSync(`src/${d}`).isFile());
    expect(dateien.filter((d) => readFileSync(`src/${d}`, "utf8").includes("reading aid"))).toHaveLength(1);
  });
  it.each([["fremde Sprache", "fr"], ["sehr langer Wert", "en".repeat(5000)], ["leer", ""], ["fehlendes Cookie", undefined]])("%s landet als de", async (_name, wert) => {
    h.sprache = wert;
    await expect(absenden()).rejects.toThrow("REDIRECT:/app");
    expect(h.protokoll).toEqual([["u1", "user.onboarded", "user", "u1", { after: { sprache: "de" } }]]);
  });
});

describe("Lesehilfe", () => {
  const werte: Record<string, string> = { name: "Kim", city: "Köln", position: "Angriff", birthDate: "1990-03-15" };
  const p = { werte, fehler: {}, setze: () => {}, feld: (name: string) => ({ name, value: werte[name] ?? "", onChange: () => {} }) };
  const schritt = (locale: "de" | "en", i: number) => renderToStaticMarkup(buildPlayerSteps(false, true, locale)[i].render(p as never) as Parameters<typeof renderToStaticMarkup>[0]);
  it("nur auf Englisch, bei der Sichtbarkeit und bei der Zustimmung", () => {
    for (const i of [2, 3]) {
      expect(schritt("en", i)).toContain(LESEHILFE_EN);
      expect(schritt("de", i)).not.toContain(LESEHILFE_EN);
      expect(schritt("de", i)).not.toContain("Lesehilfe");
    }
  });
});
