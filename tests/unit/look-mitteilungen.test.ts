import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket L8: Benachrichtigungen und Lobby-Nebenseiten im Look. Bei Schalter AUS bleibt jede Seite Zeichen für Zeichen die bisherige (Attribute nur im Look); Daten, Aktionen, Einladungslink und Gast-/Captain-Sicht sind unberührt.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Mitteilungen und Lobby-Nebenseiten im Look (L8)", () => {
  const mitt = lesen("src/app/app/benachrichtigungen/page.tsx");
  const offen = lesen("src/app/lobby/offen/[entryId]/page.tsx");
  const uebers = lesen("src/app/lobby/[id]/uebersicht/page.tsx");

  it("je Seite genau EINE Weiche; Attribute nur bedingt (AUS: DOM wortgleich)", () => {
    for (const [n, s] of Object.entries({ mitt, offen, uebers })) expect(zaehle(s, "await lookAn()"), n).toBe(1);
    expect(mitt).toContain('{...(imLook ? { "data-liste": "" } : {})}');
    expect(offen).toContain('data-lobbyseite={imLook ? "" : undefined}');
    expect(uebers).toContain('data-lobbyseite={imLook ? "" : undefined}');
  });
  it("bisheriger Kopf und bisherige Zeilen stehen wörtlich im AUS-Zweig; Link einmal gebildet", () => {
    expect(mitt).toContain('<h1 className="text-2xl font-bold">Benachrichtigungen</h1>');
    expect(mitt).toContain("`card block hover:border-accent ${tone}`");
    expect(zaehle(mitt, "const einstellungenLink =")).toBe(1);
    expect(zaehle(mitt, "<MarkReadOnView")).toBe(1);
  });
  it("Aktionen und Sicht der Lobby-Seiten unverändert", () => {
    expect(offen).toContain("getViewerSicht({ participant: lobby.viewer.isMember, teamAdmin: lobby.viewer.isAdmin })");
    expect(offen).toContain("<InviteBox");
    expect(zaehle(offen, "leaveQueueAction")).toBeGreaterThan(0);
    expect(offen).toContain("redirect(`/lobby/${lobby.matchId}`)");
  });
  it("keine Look-Komponenten in den Lobby-Seiten; MarkReadOnView ohne Look-Bezug", () => {
    for (const s of [offen, uebers]) expect(s).not.toMatch(/components\/look/);
    expect(lesen("src/app/app/benachrichtigungen/MarkReadOnView.tsx")).not.toMatch(/look|lk-/i);
  });
});
