import { describe, expect, it } from "vitest";
import { LOBBY_PAUSE_TEXT, lobbyPause } from "@/lib/lobby-pause";

describe("Lobby: Hinweis während der Pause der Kartenzahlung (Backlog 348)", () => {
  const pause = { paymentsOn: true, cardSwitchOn: false, deadlineModel: true, hasLegacyMoney: false, priceCents: 6000, active: true };
  it("Zahlungen AN, Kartenschalter AUS, Fristmodell, kein Altgeld, Preis, Spiel aktiv: Hinweis", () => {
    expect(lobbyPause(pause)).toBe(true);
  });
  it("Preis unbekannt (null) zählt wie beim Server als nicht kostenlos", () => {
    expect(lobbyPause({ ...pause, priceCents: null })).toBe(true);
  });
  it("kein Hinweis bei kostenlosem Spiel, Zahlungen AUS, Kartenschalter AN oder beendetem Spiel", () => {
    expect(lobbyPause({ ...pause, priceCents: 0 })).toBe(false);
    expect(lobbyPause({ ...pause, paymentsOn: false })).toBe(false);
    expect(lobbyPause({ ...pause, cardSwitchOn: true })).toBe(false);
    expect(lobbyPause({ ...pause, active: false })).toBe(false);
  });
  it("kein Hinweis bei Altspiel oder Turnierspiel (kein Fristmodell)", () => {
    expect(lobbyPause({ ...pause, deadlineModel: false })).toBe(false);
  });
  it("kein Hinweis bei Altgeld im Spiel (dort darf Bereit weiter gehen)", () => {
    expect(lobbyPause({ ...pause, hasLegacyMoney: true })).toBe(false);
  });
  it("Text sagt, was geht und was nicht, ohne Fachwort", () => {
    expect(LOBBY_PAUSE_TEXT).toContain("Bezahlung ist gerade nicht möglich");
    expect(LOBBY_PAUSE_TEXT).toContain("Beitreten kannst du weiter");
    expect(LOBBY_PAUSE_TEXT).not.toMatch(/Notschalter|Stripe|Mandat|Guthaben/i);
  });
});
