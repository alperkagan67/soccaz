import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Backlog 601: Livescore und Rangliste haben im Leerzustand genau EINEN Weg weiter (zu den offenen Spielen) als Hauptaktion.
const stand = vi.hoisted(() => ({
  look: false,
  board: { live: [] as unknown[], upcoming: [] as unknown[], finished: [] as unknown[] },
  monthly: [] as unknown[],
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/server/turnier-only", () => ({ bereichGesperrt: async () => false }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => stand.look }));
vi.mock("@/server/results", () => ({ getScoreboard: async () => stand.board }));
vi.mock("@/server/city-challenge", () => ({ cityChallenge: async () => [], pastChampions: async () => [] }));
vi.mock("@/server/profiles", () => ({ leaderboards: async () => ({ monthly: stand.monthly, teamElo: [], scorers: [], playerElo: [] }) }));
vi.mock("@/server/viewer-sicht", () => ({ getViewerSicht: async () => ({ sicht: "gast" }) }));
vi.mock("@/components/LiveIndicator", () => ({ LiveIndicator: () => null }));

import ScoreboardPage from "@/app/spiele/page";
import RankingPage from "@/app/rangliste/page";

const livescore = async () => renderToStaticMarkup(await ScoreboardPage());
const rangliste = async () => renderToStaticMarkup(createElement("div", null, await RankingPage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) } as never)));

const links = (h: string) => h.match(/<a [^>]*href="\/suche"[^>]*>[^<]*<\/a>/g) ?? [];
const gefuellt = (h: string) => h.match(/btn-primary/g)?.length ?? 0;

const spiel = { id: "m1", homeName: "Heim", awayName: "Gast", startsAt: new Date("2026-01-05T18:00:00Z"), homeScore: 1, awayScore: 0 };
const team = { id: "t1", slug: "t1", name: "Elf", city: "Essen", played: 1, wins: 1, draws: 0, losses: 0, gf: 2, ga: 1, gd: 1, points: 3 };

beforeEach(() => {
  stand.board = { live: [], upcoming: [], finished: [] };
  stand.monthly = [];
});

describe("Look: „Anmelden“ im Kopf tritt zurück", () => {
  it("die Regel hängt am Marker, den beide Seiten nur im Leerzustand setzen", async () => {
    expect(readFileSync("src/components/look/look.css", "utf8")).toContain('body:has([data-look]:not([data-look-ende]) [data-leer-weiter]:not([style*="display: none"]):not([style*="display: none"] *)) header a[href^="/anmelden"] { background: transparent;'); // ohne Ende-Zeichen wirkte die versteckt gehaltene Seite weiter
    expect(readFileSync("src/components/look/look.css", "utf8")).toContain('body:has([data-look]:not([data-look-ende]) [data-suche]:not([style*="display: none"]):not([style*="display: none"] *)) header a[href^="/anmelden"] { background: transparent;');
    expect(readFileSync("src/components/look/look.css", "utf8")).toContain(".look [data-liste] [data-leer-weiter] .btn.btn-primary { background: var(--accent);"); // sonst Umriss wie alle Listen-Knöpfe
    expect(await livescore()).toContain("data-leer-weiter");
    expect(await rangliste()).toContain("data-leer-weiter");
    stand.board = { live: [spiel], upcoming: [], finished: [] };
    stand.monthly = [team];
    expect(await livescore()).not.toContain("data-leer-weiter");
    expect(await rangliste()).not.toContain("data-leer-weiter");
  });
});

describe.each([false, true])("Look %s", (look) => {
  beforeEach(() => {
    stand.look = look;
  });

  it("Livescore ohne laufendes Spiel: genau ein Link „Offene Spiele ansehen“ nach /suche, als einzige gefüllte Fläche", async () => {
    const h = await livescore();
    expect(h).toContain("Gerade läuft kein Spiel.");
    expect(links(h)).toHaveLength(1);
    expect(links(h)[0]).toContain("Offene Spiele ansehen");
    expect(links(h)[0]).toContain("btn btn-primary");
    expect(gefuellt(h)).toBe(1);
  });

  it("Livescore mit laufendem Spiel: kein zusätzlicher Link", async () => {
    stand.board = { live: [spiel], upcoming: [], finished: [] };
    const h = await livescore();
    expect(links(h)).toHaveLength(0);
    expect(gefuellt(h)).toBe(0);
  });

  it("Rangliste ohne Wertung im Monat: ein Link nach /suche als Hauptaktion, „Anzeigen“ tritt zurück", async () => {
    const h = await rangliste();
    expect(links(h)).toHaveLength(1);
    expect(links(h)[0]).toContain("Offene Spiele ansehen");
    expect(links(h)[0]).toContain("btn btn-primary");
    expect(gefuellt(h)).toBe(1);
    expect(h).toContain('<button class="btn btn-ghost">Anzeigen</button>');
  });

  it("Rangliste mit Wertung: wie bisher, „Anzeigen“ ist die Hauptaktion, kein Link", async () => {
    stand.monthly = [team];
    const h = await rangliste();
    expect(links(h)).toHaveLength(0);
    expect(h).toContain('<button class="btn btn-primary">Anzeigen</button>');
    expect(gefuellt(h)).toBe(1);
  });
});
