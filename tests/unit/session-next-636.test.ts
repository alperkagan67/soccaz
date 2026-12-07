import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// Backlog 636: requireLoggedIn(next?) schickt Gäste wie requireUser mit ?next= zur Anmeldung; /willkommen reicht sein next durch.
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

async function ziel(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (e) {
    return (e as Error).message.replace("REDIRECT ", "");
  }
  return "(keine Weiterleitung)";
}

describe("requireLoggedIn ohne Sitzung", () => {
  it("ohne next: /anmelden wie bisher", async () => {
    const { requireLoggedIn } = await import("@/server/session");
    expect(await ziel(() => requireLoggedIn())).toBe("/anmelden");
  });
  it("mit next: /anmelden?next=<kodiert>, wie requireUser", async () => {
    const { requireLoggedIn, requireUser } = await import("@/server/session");
    const next = "/einladung/abc?x=1&y=2";
    expect(await ziel(() => requireLoggedIn(next))).toBe(`/anmelden?next=${encodeURIComponent(next)}`);
    expect(await ziel(() => requireLoggedIn(next))).toBe(await ziel(() => requireUser(next)));
  });
});

describe("Willkommen-Seite", () => {
  const seite = readFileSync("src/app/willkommen/page.tsx", "utf8");
  it("liest next VOR dem Zugangsschutz und reicht es an requireLoggedIn durch", () => {
    expect(seite).toContain("requireLoggedIn(next)");
    expect(seite.indexOf("safeInternalPath(params.next)")).toBeLessThan(seite.indexOf("requireLoggedIn(next)"));
    expect(seite).not.toContain("requireLoggedIn()");
  });
});
