import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { zahlungsWorte } from "@/lib/zahlungen-aus";
import type { BoardEntry, BoardMatch } from "@/server/board";

// Abnahme #429: Angemeldete sehen auf / und /suche die Spieler-Ampel der offenen Spielen. Bei Zahlungen AUS darf auch title und Screenreader-Text nicht "bezahlt" sagen.
vi.mock("@/components/AcceptSearch", () => ({ AcceptSearch: () => null }));
vi.mock("@/components/ChallengeNow", () => ({ ChallengeNow: () => null }));
import { LobbyBoard } from "@/components/LobbyBoard";

const team = (id: string) => ({ id, name: `Team ${id}`, slug: id, city: "Essen", elo: 1000, playedMatches: 0, strength: 3, verified: false, members: 5 });
const lobby = {
  kind: "match", number: 7, id: "m1", startsAt: new Date("2026-12-12T10:00:00Z"), schedulingOpen: false, vetoRunning: false, durationMin: 60, venue: null, confirmed: false, challengePending: false,
  home: team("a"), away: team("b"),
  homePlayers: [{ userId: "u1", name: "Bereiter Spieler", light: "orange", isSubstitute: false, isPro: false }],
  awayPlayers: [{ userId: "u2", name: "Neuer Spieler", light: "red", isSubstitute: false, isPro: false }],
  readyHome: 1, readyAway: 0, freeHome: 4, freeAway: 4, winChanceHome: 50, strangers: 0,
} as unknown as BoardMatch;

const html = (paymentsOn: boolean) => renderToStaticMarkup(createElement(LobbyBoard, { entries: [lobby] as BoardEntry[], mine: [], myWaitingTeamIds: [], loggedIn: true, shareBase: "http://x", paymentsOn }));
/** Sichtbarer Text samt title- und aria-label-Attributen. */
const alles = (h: string) => `${h.replace(/<[^>]+>/g, " ")} ${[...h.matchAll(/(?:title|aria-label)="([^"]*)"/g)].map((m) => m[1]).join(" ")}`;

describe("offene Lobby mit bereitem Spieler, angemeldet", () => {
  it("Zahlungen AUS: 'Bereit' in title und Screenreader-Text, kein Zahlungswort", () => {
    const h = html(false);
    expect(h).toContain("Bereiter Spieler");
    expect(h).toMatch(/title="Bereit" data-light="orange"/);
    expect(h).toContain('<span class="sr-only">Bereit</span>');
    expect(zahlungsWorte(alles(h))).toEqual([]);
  });
  it("Zahlungen AN: wie bisher 'Bereit und bezahlt'", () => {
    const h = html(true);
    expect(h).toMatch(/title="Bereit und bezahlt" data-light="orange"/);
    expect(h).toContain('<span class="sr-only">Bereit und bezahlt</span>');
  });
});
