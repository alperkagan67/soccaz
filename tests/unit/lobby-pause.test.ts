import { describe, expect, it } from "vitest";
import { LOBBY_PAUSE_TEXT, lobbyPause, pauseOderNeutral } from "@/lib/lobby-pause";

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

// Backlog 361: nur bei wirklich pausierter Kartenzahlung sagt der Server dasselbe wie der Hinweis; sonst (Altgeld, Altspiel) bleibt es neutral.
describe("pauseOderNeutral", () => {
  const pause = { paymentsOn: true, cardSwitchOn: false, deadlineModel: true, hasLegacyMoney: false, priceCents: 800, active: true };
  it("Pause: der Hinweistext der Lobby", () => {
    expect(pauseOderNeutral(pause, "neutral")).toBe(LOBBY_PAUSE_TEXT);
  });
  it("Altgeld, Altspiel, Kartenschalter AN, kostenlos: der neutrale Text (er verspricht nichts)", () => {
    for (const anders of [{ hasLegacyMoney: true }, { deadlineModel: false }, { cardSwitchOn: true }, { priceCents: 0 }]) expect(pauseOderNeutral({ ...pause, ...anders }, "neutral"), JSON.stringify(anders)).toBe("neutral");
  });
});
