import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Anwaltspaket 4e: Spiel-Links eines privaten Turniers tragen den (geprüften) Einladungs-Token, damit Token-Inhaber das Spiel sehen; ohne Token bleibt der Link unverändert.
vi.mock("@/server/tournament-actions", () => ({ forfeitMatchAction: async () => ({}) }));
vi.mock("@/db", () => ({ db: {} }));

const { BracketView } = await import("@/app/turniere/[id]/BracketView");
const stage = {
  stage: "ko:2",
  matches: [{ id: "m1", slot: 1, teamA: "a", teamB: "b", nameA: "Alpha", nameB: "Beta", scoreA: null, scoreB: null, shootoutWinner: null, matchId: "11111111-1111-4111-8111-111111111111", pendingShootout: false }],
};
const html = (spielQuery?: string) => renderToStaticMarkup(createElement(BracketView, { tournamentId: "t1", stages: [stage], manage: false, spielQuery }));

describe("BracketView: Spiel-Link", () => {
  it("ohne Token unverändert, mit Token ?t= am Link", () => {
    expect(html()).toContain('href="/spiele/11111111-1111-4111-8111-111111111111"');
    expect(html("?t=abc")).toContain('href="/spiele/11111111-1111-4111-8111-111111111111?t=abc"');
  });
});
