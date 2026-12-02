import { describe, expect, it } from "vitest";
import { LOBBY_PAUSE_TEXT, lobbyPause } from "@/lib/lobby-pause";

describe("Lobby: Hinweis während der Pause der Kartenzahlung (Backlog 348)", () => {
  const pause = { paymentsOn: true, cardOn: false, priceCents: 6000, active: true };
  it("Zahlungen AN, Karte AUS, Preis, Spiel aktiv: Hinweis", () => {
    expect(lobbyPause(pause)).toBe(true);
  });
  it("kein Hinweis, wenn der Kartenfluss läuft, Zahlungen aus sind, das Spiel kostenlos oder nicht mehr aktiv ist", () => {
    expect(lobbyPause({ ...pause, cardOn: true })).toBe(false);
    expect(lobbyPause({ ...pause, paymentsOn: false })).toBe(false);
    expect(lobbyPause({ ...pause, priceCents: 0 })).toBe(false);
    expect(lobbyPause({ ...pause, priceCents: null })).toBe(false);
    expect(lobbyPause({ ...pause, active: false })).toBe(false);
  });
  it("Text sagt, was geht und was nicht, ohne Fachwort", () => {
    expect(LOBBY_PAUSE_TEXT).toContain("Bezahlung ist gerade nicht möglich");
    expect(LOBBY_PAUSE_TEXT).toContain("Beitreten kannst du weiter");
    expect(LOBBY_PAUSE_TEXT).not.toMatch(/Notschalter|Stripe|Mandat|Guthaben/i);
  });
});
