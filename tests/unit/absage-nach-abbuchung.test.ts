import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AbsageNachAbbuchung } from "../../src/app/lobby/[id]/AbsageNachAbbuchung";

// 012 AC-21: Nach der ersten Abbuchung sieht nur Admin 1 den Link zur Absage mit Erstattung; Captains bekommen nur den Hinweis, wer jetzt absagen kann.
const html = (istAdmin1: boolean) => renderToStaticMarkup(createElement(AbsageNachAbbuchung, { matchId: "m-1", istAdmin1 }));

describe("AbsageNachAbbuchung", () => {
  it("Admin 1: Link auf den Finanzbereich dieses Spiels", () => {
    const out = html(true);
    expect(out).toContain('href="/admin/finanzen/spiel/m-1"');
    expect(out).toContain("Spiel absagen und erstatten");
  });
  it("alle anderen: Hinweis ohne Link, nennt Admin 1", () => {
    const out = html(false);
    expect(out).not.toContain("/admin/finanzen");
    expect(out).not.toContain("<a ");
    expect(out).toContain("Admin 1");
    expect(out).not.toMatch(/Support|Fehler/);
  });
});
