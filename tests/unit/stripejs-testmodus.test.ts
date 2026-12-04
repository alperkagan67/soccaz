import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Backlog 607: Im Testmodus (`fake`) wird Stripe.js nie geladen, auch wenn ein öffentlicher Schlüssel gesetzt ist; sonst wie bisher schon beim Anzeigen.
const stand = vi.hoisted(() => ({ effekte: [] as (() => unknown)[], loadStripe: vi.fn(async () => null) }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useEffect: (fn: () => unknown) => void stand.effekte.push(fn) }; // beim Server-Rendern liefen Effekte nie
});
vi.mock("@stripe/stripe-js/pure", () => ({ loadStripe: stand.loadStripe }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/server/payments/card-actions", () => ({ createCardSetupAction: vi.fn() }));
vi.mock("@/app/lobby/[id]/stored-card", () => ({ activateStoredCard: vi.fn() }));
vi.mock("@/server/payments/fake-card-actions", () => ({ fakeCardReadyAction: vi.fn(), fakeAuthorizeAction: vi.fn(), fakeAuthorizeTournamentAction: vi.fn() }));
vi.mock("@/server/payments/authorize-actions", () => ({ createAuthorizationAction: vi.fn(), createTournamentAuthorizationAction: vi.fn() }));

beforeEach(() => {
  vi.resetModules(); // das Versprechen von loadStripe wird je Modul gemerkt
  stand.effekte.length = 0;
  stand.loadStripe.mockClear();
  vi.stubEnv("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", ["pk", "test", "x"].join("_")); // erfundene Attrappe
});
afterEach(() => vi.unstubAllEnvs());

/** Rendert das Element und führt danach die gesammelten Effekte aus (wie beim Anzeigen im Browser). */
function zeige(element: Parameters<typeof renderToStaticMarkup>[0]) {
  const html = renderToStaticMarkup(element);
  for (const effekt of stand.effekte) effekt();
  return html;
}
const formular = async (fake: boolean) => {
  const { CardForm } = await import("@/app/lobby/[id]/CardForm");
  return zeige(createElement(CardForm, { matchId: "m1", mandateText: "Mandat", fake, stored: null }));
};
const freigabe = async (fake: boolean) => {
  const { AuthorizeButton } = await import("@/app/lobby/[id]/AuthorizeButton");
  return zeige(createElement(AuthorizeButton, { matchId: "m1", fake }));
};

describe("Kartenformular", () => {
  it("Testmodus: Stripe.js wird nicht geladen, der Testknopf ist da", async () => {
    expect(await formular(true)).toContain('data-testid="card-fake"');
    expect(stand.loadStripe).not.toHaveBeenCalled();
  });
  it("sonst: schon beim Anzeigen genau einmal geladen", async () => {
    expect(await formular(false)).toContain('data-testid="card-start"');
    expect(stand.loadStripe).toHaveBeenCalledTimes(1);
  });
});

describe("Freigabe der Bank", () => {
  it("Testmodus: Stripe.js wird nicht geladen", async () => {
    await freigabe(true);
    expect(stand.loadStripe).not.toHaveBeenCalled();
  });
  it("sonst: schon beim Anzeigen geladen, nicht erst beim Klick", async () => {
    await freigabe(false);
    expect(stand.loadStripe).toHaveBeenCalledTimes(1);
  });
});

describe("Wächter", () => {
  const quellen = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? quellen(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
    });

  it("in src gibt es keinen Wert-Import aus @stripe/stripe-js ohne /pure (der lädt js.stripe.com schon beim Import)", () => {
    const dateien = quellen("src");
    expect(dateien.length).toBeGreaterThan(100);
    const muster = /(^|\n)\s*(import(?!\s+type\b)[^;]*?from\s*|import\s*\(\s*|import\s+)["']@stripe\/stripe-js["']/;
    expect(dateien.filter((f) => muster.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
