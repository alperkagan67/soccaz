import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Backlog 357/364: „Spiel bestätigen“ wirkt nicht mehr aktiv, wenn der Server ablehnen würde (Pause, Team unvollständig), und nennt genau einen Grund.
vi.mock("@/server/actions", () => ({ finalConfirmAction: Object.assign(async () => ({}), { bind: () => async () => ({}) }) }));

const { FinalConfirm } = await import("@/app/lobby/[id]/FinalConfirm");

const team = (id: string, complete: boolean) => ({ id, name: `Team ${id}`, confirmed: false, ready: complete ? 5 : 3, paid: 0, total: 5, complete });
const html = (o: Record<string, unknown> = {}, vollstaendig = true) =>
  renderToStaticMarkup(createElement(FinalConfirm, { matchId: "m", teams: [team("a", vollstaendig), team("b", true)], myTeamId: "a", paymentsOn: true, minPlayers: 5, payable: false, amountText: null, primary: true, ...o } as never));
const knopf = (m: string) => /<button[^>]*>[^<]*<\/button>/.exec(m)![0];

describe("FinalConfirm", () => {
  it("vollständig und nicht pausiert: aktiver Knopf ohne Grund", () => {
    const m = html();
    expect(knopf(m)).not.toContain("disabled=\"\"");
    expect(m).not.toContain("final-confirm-grund");
    expect(knopf(m)).toContain("btn-primary");
  });
  it("unvollständig: gesperrt, ruhiger Stil, Grund am Knopf", () => {
    const m = html({}, false);
    expect(knopf(m)).toContain('disabled=""');
    expect(knopf(m)).toContain('aria-describedby="final-confirm-grund"');
    expect(knopf(m)).not.toContain("btn-primary");
    expect(m).toContain("Noch nicht möglich: Es sind nicht alle in deinem Team bereit und bezahlt.");
  });
  it("Pause: gesperrt mit dem Pausen-Grund, nicht zusätzlich dem Team-Grund", () => {
    for (const v of [true, false]) {
      const m = html({ pausiert: true }, v);
      expect(knopf(m)).toContain('disabled=""');
      expect(m).toContain("Gerade nicht möglich: Die Bezahlung ist pausiert.");
      expect(m).not.toContain("nicht alle in deinem Team bereit");
    }
  });
  it("die Lobby berechnet die Pause einmal und gibt sie an beide Aufrufe", () => {
    const s = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(s.match(/lobbyPause\(/g)).toHaveLength(1);
    expect(s.match(/pausiert=\{pausiert\}/g)).toHaveLength(2);
    expect(s).toContain("{pausiert && (");
  });
});
