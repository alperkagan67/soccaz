import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MyActions } from "@/app/lobby/[id]/LobbyClient";
import { LOBBY_PAUSE_KURZ } from "@/lib/lobby-pause";

// Backlog 361 (Erstnutzer-Test): Während der Pause weist der Server „Bereit“ ab, darum ist der Knopf gesperrt und nennt den Grund kurz.
vi.mock("@/server/actions", () => ({}));
vi.mock("@/app/lobby/[id]/AuthorizeButton", () => ({ AuthorizeButton: () => null }));
vi.mock("@/app/lobby/[id]/CardForm", () => ({ CardForm: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const html = (o: { ready?: boolean; pausiert?: boolean }) => renderToStaticMarkup(createElement(MyActions, { matchId: "m", mode: "participant", hasTeam: true, ready: o.ready ?? false, pausiert: o.pausiert }));
const knopf = (h: string, text: string) => h.match(new RegExp(`<button[^>]*>${text}</button>`))?.[0] ?? "";

describe("Bereit-Knopf bei pausierter Bezahlung", () => {
  it("gesperrt, darunter der Kurzsatz", () => {
    const h = html({ pausiert: true });
    expect(knopf(h, "Ich bin bereit")).toContain("disabled");
    expect(h).toContain(LOBBY_PAUSE_KURZ);
  });
  it("ohne Pause: kein Kurzsatz", () => {
    expect(html({})).not.toContain(LOBBY_PAUSE_KURZ);
  });
  it("„Nicht mehr bereit“ bleibt ohne Kurzsatz", () => {
    const h = html({ ready: true, pausiert: true });
    expect(knopf(h, "Nicht mehr bereit")).not.toBe("");
    expect(h).not.toContain(LOBBY_PAUSE_KURZ);
  });
});
