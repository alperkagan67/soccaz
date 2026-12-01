import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NoTeamHint } from "@/app/turniere/[id]/NoTeamHint";
import { zahlungsWorte } from "@/lib/zahlungen-aus";

// Hinweis auf der Turnierseite für Angemeldete ohne anmeldbares Team: ZWEI Wege (Spieler: Teamlink beim Captain, Captain: Team gründen), deutsch und englisch.
const href = "/app/teams/neu?next=%2Fturniere%2Fabc";
const html = (locale: "de" | "en") => renderToStaticMarkup(createElement(NoTeamHint, { locale, href }));

describe("Turnier ohne Team: zwei Wege", () => {
  it("deutsch: Spieler bitten den Captain um den Teamlink, Captains gründen ein Team (genau EIN Knopf, mit Rücksprung)", () => {
    const h = html("de");
    expect(h).toContain("Du hast kein Team, das sich anmelden kann.");
    expect(h).toMatch(/data-testid="no-team-player"[\s\S]*Als Spieler[\s\S]*Bitte deinen Captain um den Teamlink\./);
    expect(h).toMatch(/data-testid="no-team-captain"[\s\S]*Als Captain[\s\S]*Team gründen/);
    expect(h.indexOf("Als Spieler")).toBeLessThan(h.indexOf("Als Captain"));
    const links = h.match(/<a [^>]*>/g) ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]).toContain(`href="${href}"`);
    expect(links[0]).toContain("btn-primary");
    // der Spieler-Weg hat keinen Knopf: er braucht den Link vom Captain
    expect(h.slice(h.indexOf('data-testid="no-team-player"'), h.indexOf('data-testid="no-team-captain"'))).not.toContain("<a ");
    expect(zahlungsWorte(h)).toEqual([]);
  });
  it("englisch: dieselben zwei Wege, kein deutscher Rest", () => {
    const h = html("en");
    expect(h).toContain("Ask your captain for the team link.");
    expect(h).toContain("As a player");
    expect(h).toContain("As a captain");
    expect(h).toContain("Create a team");
    expect(h).not.toMatch(/Captain um|Team gründen|Als Spieler/);
  });
  it("die Turnierseite zeigt den Hinweis in der gewählten Sprache; die Bedingung bleibt unverändert", () => {
    const page = readFileSync("src/app/turniere/[id]/page.tsx", "utf8");
    expect(page).toContain("{v && data.registrationOpen && !v.isOrganizer && !v.captainTeamId && !v.myTeamId && v.registerableTeams.length === 0 && v.joinableTeamIds.length === 0 && (");
    expect(page).toContain("<NoTeamHint locale={await getLocale()} href={`/app/teams/neu?next=${encodeURIComponent(`/turniere/${t.id}${tokenQuery}`)}`} />");
    expect(page).not.toContain("Gründe ein Team, danach");
  });
});
