import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/lib/i18n";

// Backlog 569: die neuen Spielort-Texte stehen in beiden Sprachen über Schlüssel „spielort.*“, nie fest im Quelltext.
vi.mock("@/server/privategame-actions", () => ({ aenderePrivatspielAction: Object.assign(async () => ({}), { bind: () => async () => ({}) }), createPrivateGameAction: async () => ({}) }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/server/venues", () => ({ listPublicVenues: async () => [] }));
vi.mock("@/server/venue-access-rules", () => ({ accessHolders: async () => new Map() }));
const { PrivateHallPanel } = await import("@/app/lobby/[id]/PrivateHallPanel");
const { PrivateGameForm } = await import("@/app/app/privatspiel/neu/PrivateGameForm");

const keys = (Object.keys(MESSAGES.de) as (keyof typeof MESSAGES.de)[]).filter((k) => k.startsWith("spielort."));
const src = (p: string) => readFileSync(p, "utf8");
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("spielort.* in beiden Sprachen", () => {
  it("jeder Schlüssel hat Deutsch und Englisch mit gleichen Platzhaltern", () => {
    expect(keys.length).toBeGreaterThanOrEqual(9);
    for (const k of keys) {
      expect(MESSAGES.de[k].trim().length, k).toBeGreaterThan(0);
      expect(MESSAGES.en[k].trim().length, k).toBeGreaterThan(0);
      expect(MESSAGES.en[k], k).not.toBe(MESSAGES.de[k]);
      expect(vars(MESSAGES.en[k]), k).toEqual(vars(MESSAGES.de[k]));
    }
  });
  it("kein fester deutscher Text an den neuen Stellen", () => {
    for (const d of ["src/app/app/privatspiel/neu/PrivateGameForm.tsx", "src/app/lobby/[id]/LobbyClient.tsx", "src/app/lobby/[id]/PrivateHallPanel.tsx"]) {
      const s = src(d);
      for (const fest of ["Deine Halle fehlt", "Halle wählen", "Bisher: ", "Bleibt: ", "Sag der Halle", "noch keine Halle in der Liste", "Halle aus der Liste</label>"]) expect(s, `${d}: ${fest}`).not.toContain(fest);
    }
  });
  it("Panel: Englisch zeigt die englischen Texte, Deutsch die deutschen", () => {
    const panel = (locale: "de" | "en") =>
      renderToStaticMarkup(createElement(PrivateHallPanel, { matchId: "m1", zustand: "steht", halleName: "", startsAtInput: "2026-12-10T19:00", min: "2026-12-02T10:00", hallen: [], aktuelleHalleId: null, locale }));
    expect(panel("en")).toContain("Choose a hall");
    expect(panel("en")).toContain("Your hall is missing?");
    expect(panel("de")).toContain("Halle wählen");
    expect(panel("de")).toContain("Deine Halle fehlt?");
  });
  it("Privatspiel-Formular: Stadt ohne Halle nennt die Stadt, in beiden Sprachen", () => {
    const form = (locale: "de" | "en") => renderToStaticMarkup(createElement(PrivateGameForm, { min: "2026-12-02T10:00", defaultCity: "Essen", hallen: [], teams: [], locale }));
    expect(form("de")).toContain("In Essen ist noch keine Halle in der Liste.");
    expect(form("en")).toContain("There is no hall in Essen in the list yet.");
  });
});

describe("Lobby-Kopf und Privatspiel (Erstnutzer 569)", () => {
  it("der Trenner vor dem Countdown steht nur mit Text (Server: kein Text, also auch kein Trenner)", async () => {
    const client = readFileSync("src/app/lobby/[id]/LobbyClient.tsx", "utf8");
    expect(client).toContain("if (!text) return null;");
    expect(client).toContain('<span suppressHydrationWarning>{trenner ? " · " : ""}');
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(seite).not.toContain("<> · <span className=\"text-ink\"><Countdown");
  });
  it("bei Privatspielen gibt es nur eine Hallenauswahl: das Feld im Panel, nicht der Spielort-Block", () => {
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(seite).toContain("v.canManage && !isPrivate;");
    expect(readFileSync("src/app/lobby/[id]/PrivateHallPanel.tsx", "utf8")).toContain('id="spielort"');
  });
  it("Serverfehler: Aktionen reichen die Sprache an die Hallenprüfung", () => {
    for (const d of ["src/server/privategame-actions.ts", "src/server/actions.ts"]) expect(readFileSync(d, "utf8"), d).toMatch(/waehleHalle\(.*locale/);
    expect(readFileSync("src/server/privategame-aendern.ts", "utf8")).not.toContain("HALLE_WAEHLEN");
  });
});
