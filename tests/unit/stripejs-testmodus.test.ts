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
  it("scheitert das Laden, versucht es das nächste Anzeigen erneut; ein geglücktes Laden bleibt gemerkt", async () => {
    stand.loadStripe.mockRejectedValueOnce(new Error("Netz"));
    const { CardForm } = await import("@/app/lobby/[id]/CardForm");
    const anzeigen = () => zeige(createElement(CardForm, { matchId: "m1", mandateText: "Mandat", fake: false, stored: null }));
    anzeigen();
    await new Promise((r) => setTimeout(r)); // die Ablehnung abwarten
    anzeigen();
    await new Promise((r) => setTimeout(r));
    anzeigen();
    expect(stand.loadStripe).toHaveBeenCalledTimes(2);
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
  it("scheitert das Laden beim Anzeigen, versucht es das nächste Mal erneut", async () => {
    stand.loadStripe.mockRejectedValueOnce(new Error("Netz"));
    await freigabe(false);
    await new Promise((r) => setTimeout(r)); // die Ablehnung abwarten
    for (const effekt of stand.effekte) effekt();
    expect(stand.loadStripe).toHaveBeenCalledTimes(2);
  });
});

describe("Wächter", () => {
  const quellen = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? quellen(p) : /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(n) ? [p] : [];
    });
  // Jede Art von Import an jeder Stelle (auch mitten in der Zeile), auch Unterpfade; frei sind nur "…/pure" und "import type"/"export type".
  // Der Teil bis "from" überspringt kein weiteres "import" (sonst verbände sich ein Wort "export" im Kommentar mit dem nächsten Typ-Import).
  const muster = /\b(import|export)(?!\s+type\b)(\s*|(?:(?!\bimport\b)[^;"'()])*?\bfrom\s*)["']@stripe\/stripe-js(?!\/pure["'])(\/[^"']*)?["']|\b(import|require)\s*\(\s*(\/\*[\s\S]*?\*\/\s*)?["'`]@stripe\/stripe-js(?!\/pure["'`])(\/[^"'`]*)?["'`]/;

  // Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
  const SRC = quellen("src").map((f) => [f, readFileSync(f, "utf8")] as const);

  it("das Muster erkennt jede Art von Wert-Import", () => {
    for (const treffer of [
      'import { loadStripe } from "@stripe/stripe-js";',
      "import {\n  loadStripe,\n  type Stripe,\n} from '@stripe/stripe-js';",
      'import "@stripe/stripe-js";',
      'export { loadStripe } from "@stripe/stripe-js";',
      'export * from "@stripe/stripe-js";',
      '  const m = await import("@stripe/stripe-js");',
      'const m = require("@stripe/stripe-js");',
      'import x from "@stripe/stripe-js/lib";',
      'import "@stripe/stripe-js/dist/index";',
      "const m = await import('@stripe/stripe-js/lib');",
      'export * from "@stripe/stripe-js/pure-nicht";',
      'const a = 1; import { loadStripe } from "@stripe/stripe-js";',
      'x();import "@stripe/stripe-js";',
    ])
      expect(muster.test(treffer), treffer).toBe(true);
    for (const frei of [
      'import type { Stripe } from "@stripe/stripe-js";',
      'a(); import type { Stripe } from "@stripe/stripe-js/dist/index";',
      '// das export im Kommentar\nimport type { Stripe } from "@stripe/stripe-js";',
      'import { loadStripe } from "@stripe/stripe-js/pure";',
      'const m = await import("@stripe/stripe-js/pure");',
      'import { Elements } from "@stripe/react-stripe-js";',
    ])
      expect(muster.test(frei), frei).toBe(false);
  });

  it("in src gibt es keinen Wert-Import aus @stripe/stripe-js ohne /pure (der lädt js.stripe.com schon beim Import)", () => {
    const dateien = SRC.map(([f]) => f);
    expect(dateien.length).toBeGreaterThan(100);
    expect(SRC.filter(([, text]) => muster.test(text)).map(([f]) => f)).toEqual([]);
  });
});
