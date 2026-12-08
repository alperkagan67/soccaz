import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PLATZHALTER_NAME } from "@/server/privategame";

// Erstnutzer B4 Lauf 2, Befunde 1, 4 und 5 (nur Darstellung und Text; Schalter AUS = wie bisher).
vi.mock("@/components/AcceptSearch", () => ({ AcceptSearch: () => null }));
vi.mock("@/components/ChallengeNow", () => ({ ChallengeNow: () => null }));
import { LobbyBoard } from "@/components/LobbyBoard";

const leer = (extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(LobbyBoard, { entries: [], mine: [], myWaitingTeamIds: [], loggedIn: true, shareBase: "http://x", paymentsOn: false, ...extra } as never));
const lies = (p: string) => readFileSync(p, "utf8");

describe("Befund 5: leere Liste auf /suche", () => {
  it("ohne Aktion (Schalter AUS): der Text wie bisher, kein Knopf", () => {
    const h = leer();
    expect(h).toContain("Gerade ist keine Lobby offen. Mach eine Lobby für dein Team auf, dann erscheint sie hier für alle.");
    expect(h).not.toContain("board-empty-aktion");
  });
  it("mit Aktion (Schalter AN): derselbe Text plus ein ruhiger Knopf 'Spiel suchen' auf den Assistenten", () => {
    const h = leer({ leerAktion: { href: "/app/suche/neu", label: "Spiel suchen" } });
    expect(h).toContain("Gerade ist keine Lobby offen.");
    expect(h).toContain('data-testid="board-empty-aktion"');
    expect(h).toContain('href="/app/suche/neu"');
    expect(h).toContain("Spiel suchen");
    expect(h).not.toContain("btn-primary"); // /suche hat genau eine Hauptaktion
  });
  it("BoardSection reicht die Aktion nur bei eingeschaltetem Assistenten weiter", () => {
    const q = lies("src/components/BoardSection.tsx");
    expect(q).toContain("const leerAktion = limit || einstieg.label === EINSTIEG_ALT.label ? null : einstieg;"); // nicht auf der Startseite (limit): dort steht der Knopf schon in der Karte Teamspiel
    expect(q).toContain("leerAktion={leerAktion}");
  });
});

describe("Befund 1: Offene Spiele am Handy auf /app", () => {
  it("der Textlink steht im Look der Seite nur hinter dem Schalter (assistentAn), sonst unverändert", () => {
    const q = lies("src/app/app/MeineSpieleLook.tsx");
    expect(q).toContain("{assistentAn && (");
    expect(q).toContain('href="/suche" className="lk-textlink" data-testid="offene-spiele-link">{t("home.viewRequests")}</Link>'); // Backlog 689a: Text über den Schlüssel (DE: Offene Spiele ansehen)
    expect(q).toContain("const einstieg = sucheEinstieg(assistentAn, true);");
  });
});

describe("Befund 4: Platzhalter-Gegner im Privatspiel", () => {
  it("heißt 'Gegner noch nicht dabei' (klingt weder nach öffentlicher Suche noch nach der Listenzeile 'Gegner gesucht'); nur ein Anzeigename, kein Team der Plattform", () => {
    expect(PLATZHALTER_NAME).toBe("Gegner noch nicht dabei");
    expect(PLATZHALTER_NAME).not.toMatch(/offen|gesucht/i);
    expect(lies("src/components/LobbyBoard.tsx")).toContain('"Gegner gesucht"'); // die Listenzeile der öffentlichen Suche bleibt, der Platzhalter ist absichtlich anders benannt
  });
});
