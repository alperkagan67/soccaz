import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MyActions } from "@/app/lobby/[id]/LobbyClient";
import { LOBBY_PAUSE_KURZ } from "@/lib/lobby-pause";

// Backlog 361/363: Während der Pause weist der Server „Bereit“ ab; die Seite gibt als `sperre` den Kurzsatz, der Knopf ist gesperrt und nennt ihn.
vi.mock("@/server/actions", () => ({}));
vi.mock("@/app/lobby/[id]/AuthorizeButton", () => ({ AuthorizeButton: () => null }));
vi.mock("@/app/lobby/[id]/CardForm", () => ({ CardForm: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const html = (o: { ready?: boolean; sperre?: string | null }) => renderToStaticMarkup(createElement(MyActions, { matchId: "m", mode: "participant", hasTeam: true, ready: o.ready ?? false, sperre: o.sperre }));
const knopf = (h: string, text: string) => h.match(new RegExp(`<button[^>]*>${text}</button>`))?.[0] ?? "";

describe("Bereit-Knopf bei pausierter Bezahlung", () => {
  it("gesperrt, darunter der Kurzsatz", () => {
    const h = html({ sperre: LOBBY_PAUSE_KURZ });
    expect(knopf(h, "Ich bin bereit")).toContain("disabled");
    expect(h).toContain(LOBBY_PAUSE_KURZ);
  });
  it("ohne Pause: kein Kurzsatz", () => {
    expect(html({})).not.toContain(LOBBY_PAUSE_KURZ);
  });
  it("„Nicht mehr bereit“ bleibt ohne Kurzsatz", () => {
    const h = html({ ready: true, sperre: LOBBY_PAUSE_KURZ });
    expect(knopf(h, "Nicht mehr bereit")).not.toBe("");
    expect(h).not.toContain(LOBBY_PAUSE_KURZ);
  });
});
