import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "Meine Halle" im Konto-Menü: nur für Konten mit Hallenzugang, auch im Turnier-Betrieb. Das Konto-Menü sitzt in der Kopfleiste und ist auch auf dem Handy da (die untere Leiste bleibt unverändert).
// Wer Hallenzugang hat, entscheidet venue-access-rules (kein Admin, nicht gesperrt): tests/integration/halle-turnier-zugang.test.ts und tournament-venue-contract.test.ts.
const stand = vi.hoisted(() => ({ user: null as null | { id: string; name: string; role: string }, halle: false, gefragt: 0 }));
vi.mock("@/auth", () => ({ signOut: async () => {} }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => stand.user }));
vi.mock("@/server/notifications", () => ({ unreadCount: async () => 0 }));
vi.mock("@/server/locale", () => ({ getT: async () => ({ locale: "de", t: (k: string) => k }) }));
vi.mock("@/server/venues", () => ({ isVenueManager: async () => (stand.gefragt++, stand.halle) }));
vi.mock("@/components/UserMenu", () => ({ UserMenu: ({ showVenue, showVenueSignup }: { showVenue: boolean; showVenueSignup?: boolean }) => createElement("span", { "data-meine-halle": String(showVenue), "data-halle-anmelden": String(Boolean(showVenueSignup)) }) }));

const { Header } = await import("@/components/Header");
const html = async () => renderToStaticMarkup((await Header()) as ReactElement);

const alt = process.env.TURNIER_ONLY;
beforeEach(() => Object.assign(stand, { user: null, halle: false, gefragt: 0 }));
afterEach(() => {
  if (alt === undefined) delete process.env.TURNIER_ONLY;
  else process.env.TURNIER_ONLY = alt;
});

describe.each(["1", "0"])("Meine Halle im Menü (TURNIER_ONLY=%s)", (betrieb) => {
  beforeEach(() => {
    process.env.TURNIER_ONLY = betrieb;
  });
  it("Gast: kein Konto-Menü, kein Verweis auf /halle, keine Abfrage zu Hallen", async () => {
    const m = await html();
    expect(m).not.toContain("data-meine-halle");
    expect(m).not.toContain('href="/halle"');
    expect(stand.gefragt).toBe(0);
  });
  it.each([
    ["Spieler", "player", false],
    ["Hallenbetreiber", "player", true],
    ["Plattform-Admin (hat nie Hallenzugang)", "admin", false],
  ])("%s", async (_name, role, halle) => {
    Object.assign(stand, { user: { id: "u1", name: "Alex", role }, halle });
    expect(await html()).toContain(`data-meine-halle="${halle}"`);
  });
  it.each([
    ["Spieler ohne Halle", false],
    ["Hallenbetreiber", true],
  ])("Halle anmelden: %s", async (_name, halle) => {
    Object.assign(stand, { user: { id: "u1", name: "Alex", role: "player" }, halle });
    // Im Turnier-Betrieb ist /halle/anfragen gesperrt: kein Eintrag; sonst nur ohne Halle
    const erwartet = !halle && betrieb === "0";
    expect(await html()).toContain(`data-halle-anmelden="${erwartet}"`);
  });
});
