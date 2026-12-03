import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { zielTurnierAnlegen } from "@/lib/player-onboarding";

// Backlog 366: der Satz nur auf dem Weg „Turnier anlegen“ (ursprüngliches Ziel), in beiden Darstellungen.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/willkommen" }));
vi.mock("@/server/einladung-absicht-actions", () => ({ einladungslinkEinfuegenAction: async () => null }));

describe("zielTurnierAnlegen", () => {
  it("nur der Anlegen-Weg", () => {
    for (const z of ["/app/turniere/neu", "/app/turniere/neu?x=1", "/app/turniere/neu/fertig/abc"]) expect(zielTurnierAnlegen(z), z).toBe(true);
    for (const z of [undefined, "", "/app", "/turniere", "/turniere/abc", "/app/turniere/neuerlei", "/app/teams/neu?next=%2Fapp%2Fturniere%2Fneu"]) expect(zielTurnierAnlegen(z), String(z)).toBe(false);
  });
});

describe("erster Schritt", () => {
  const zeige = async (nextBasis: string, look: boolean) => {
    const { buildPlayerSteps } = await import("@/app/willkommen/PlayerOnboarding");
    const p = { werte: { nextBasis }, fehler: {}, setze() {}, feld: (name: string) => ({ name, value: "", onChange() {} }) };
    return renderToStaticMarkup(createElement("div", null, buildPlayerSteps(look)[0].render(p as never) as ReactNode));
  };
  it("Satz beim Anlegen-Weg, sonst nicht", async () => {
    for (const look of [false, true]) {
      expect(await zeige("/app/turniere/neu", look), String(look)).toContain("Danach geht es zurück zum Turnier.");
      expect(await zeige("/app", look), String(look)).not.toContain("zurueck-zum-turnier");
    }
  }, 60_000);
});
