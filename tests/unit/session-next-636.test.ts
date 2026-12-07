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

// Review 636 (Security): bösartiges next läuft über die echte Seite und kommt nie unbereinigt an der Anmeldung an.
describe("WelcomePage ohne Sitzung: next wird bereinigt", () => {
  vi.mock("@/lib/apple-login", () => ({ APPLE_NAME_PLATZHALTER: "x" }));
  vi.mock("@/server/actions", () => ({ completeOnboardingAction: async () => ({}) }));
  vi.mock("@/app/app/turniere/neu/anzeige-font", () => ({ anzeige: { className: "" } }));
  vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false }));
  vi.mock("@/server/einladung-kontext", () => ({ einladungKontext: async () => null }));
  vi.mock("@/app/willkommen/PlayerOnboarding", () => ({ PlayerOnboarding: () => null }));

  const BS = String.fromCharCode(92);
  const seite = async (next: unknown) => {
    const { default: WelcomePage } = await import("@/app/willkommen/page");
    return ziel(() => WelcomePage({ searchParams: Promise.resolve(next === undefined ? {} : { next }) } as never));
  };
  const SICHER = `/anmelden?next=${encodeURIComponent("/app")}`;

  it("fremde und unsichere Ziele werden zu /app", async () => {
    for (const bose of ["//evil.com", `/${BS}evil.com`, "https://evil.com", "javascript:alert(1)", "/a\tb"]) expect(await seite(bose), bose).toBe(SICHER);
    expect(await seite(undefined)).toBe(SICHER);
  });
  it("ein gültiges internes Ziel kommt kodiert an", async () => {
    const ok = "/einladung/abcdefghijklmnopqrstuv?x=1";
    expect(await seite(ok)).toBe(`/anmelden?next=${encodeURIComponent(ok)}`);
  });
});
