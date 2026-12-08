import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Spielerliste: „1 Spiel · 1 Tor“ statt „1 Spiele · 1 Tore“.
const zeile = (id: string, name: string, matches: number | null, goals: number | null) => ({ id, name, matches, goals, city: "Essen", position: null, isVerifiedPro: false, gastSichtbar: true, profilOffen: true });
vi.mock("@/server/profiles", () => ({ listPlayers: async () => ({ rows: [zeile("a", "Olga", 1, 1), zeile("b", "Paul", 2, 3), zeile("c", "Nina", null, null)], hasMore: false }) }));
vi.mock("@/server/viewer-sicht", () => ({ getViewerSicht: async () => ({ sicht: "member" }) }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false }));
const { default: PlayersPage } = await import("@/app/spieler/page");

describe("Spielerliste: Einzahl und Mehrzahl", () => {
  it("1 Spiel, 1 Tor; sonst Mehrzahl (auch bei 0)", async () => {
    const h = renderToStaticMarkup(await PlayersPage({ searchParams: Promise.resolve({}) } as never)).replace(/<!-- -->/g, "");
    expect(h).toContain(">1 Spiel · 1 Tor<");
    expect(h).toContain(">2 Spiele · 3 Tore<");
    expect(h).toContain(">0 Spiele · 0 Tore<");
  });
});
