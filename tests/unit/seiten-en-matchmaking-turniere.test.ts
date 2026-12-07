import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/lib/i18n";
import { formatDateTime, formatTime } from "@/lib/time";
import { festerText } from "./fester-text";

vi.mock("@/server/matchmaking-actions", () => ({ acceptSearchAction: async () => ({}), joinQueueAction: async () => ({}), leaveQueueAction: async () => ({}) }));
vi.mock("next/image", () => ({ default: () => null }));
const { OpenSearches } = await import("@/components/OpenSearches");
const { QueueForm } = await import("@/app/matchmaking/QueueForm");

const root = path.resolve(__dirname, "../..");
const quelle = (p: string) => readFileSync(path.join(root, p), "utf8");
const PRAEFIX = ["page.matchmaking.", "page.turniere.", "page.strength."];
const keys = (Object.keys(MESSAGES.de) as (keyof typeof MESSAGES.de)[]).filter((k) => PRAEFIX.some((p) => k.startsWith(p)));
const text = (m: string) => m.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

// Backlog „EN-Überschriften“: /matchmaking und /turniere sind in beiden Sprachen vollständig.
describe("Schlüssel", () => {
  it("alle page.matchmaking.*, page.turniere.* und page.strength.* gibt es in beiden Sprachen mit gleichen Platzhaltern", () => {
    expect(keys.length).toBeGreaterThan(90);
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of keys) {
      expect(MESSAGES.en[k].trim().length, k).toBeGreaterThan(0);
      expect(vars(MESSAGES.en[k]), k).toEqual(vars(MESSAGES.de[k]));
    }
  });
  it("Deutsch bleibt Zeichen für Zeichen der bisherige Wortlaut", () => {
    const de = MESSAGES.de;
    expect(de["page.matchmaking.title"]).toBe("Spiel anbieten");
    expect(de["page.turniere.title"]).toBe("Turniere");
    expect(de["page.matchmaking.step3"]).toBe("Die beiden Captains einigen sich auf die **Uhrzeit** (der Tag steht schon).");
    expect(de["page.matchmaking.mineSince"]).toBe("{city} · {min} Min · seit {when} Uhr");
    expect(de["page.matchmaking.accept.button"]).toBe("Gegen {name} antreten");
    expect(de["page.turniere.teams"]).toBe("{n}/{max} Teams");
    expect(de["page.turniere.leadOff"]).toBe("Die Teilnahmegebühr regelt der Veranstalter außerhalb von Socaz.");
    expect(de["page.turniere.status.paymentOff"]).toBe("Bereit melden");
    expect(de["page.matchmaking.form.addWindow"]).toBe("+ Weiteres Zeitfenster anbieten (falls ihr zu mehreren Zeiten könnt)");
  });
  it("Englisch: Überschriften beider Seiten", () => {
    expect(MESSAGES.en["page.matchmaking.title"]).toBe("Offer a game");
    expect(MESSAGES.en["page.turniere.title"]).toBe("Tournaments");
  });
});

describe("kein fester deutscher Text in den Seiten (Wächter)", () => {
  const dateien = ["src/app/matchmaking/page.tsx", "src/app/turniere/page.tsx", "src/app/matchmaking/QueueForm.tsx", "src/components/OpenSearches.tsx", "src/components/AcceptSearch.tsx"];
  it.each(dateien)("%s", (d) => {
    expect(festerText(quelle(d))).toEqual([]);
  });
  it("Gegenproben (Parser): M2 gemischter Text, M3a Literal im Ausdruck, M3b Literal in der Bedingung, verschachtelte Klammern, Template-String, Kleinschreibung, sichtbares Attribut", () => {
    const seite = (inhalt: string) => `export const x = (${inhalt});`;
    for (const [name, quelle] of [
      ["M2 gemischter Text", "<span>Gegner {m.city} gefunden</span>"],
      ["M3a Literal im Ausdruck", '<span>{"Gegner gefunden"}</span>'],
      ["M3b Literal in der Bedingung", '<span>{ok ? "Gegner gefunden" : t("x")}</span>'],
      ["verschachtelte Klammern", "<span>Gegner {t('x', { n: 1 })} gefunden</span>"],
      ["Template-String", "<span>{`Gegner ${x} gefunden`}</span>"],
      ["Template-String ohne Platzhalter", "<span>{`Gegner gefunden`}</span>"],
      ["Kleinschreibung im Text", "<span>gegner gefunden</span>"],
      ["Kleinschreibung im Literal", '<span>{"gegner gefunden"}</span>'],
      ["Umlaut im Literal", '<span>{ok && "für dich"}</span>'],
      ["sichtbares Attribut", '<button aria-label="Filtern">{t("x")}</button>'],
      ["Attribut mit Ausdruck", '<input placeholder={ok ? "Suche" : t("x")} />'],
    ] as const) expect(festerText(seite(quelle)), name).not.toEqual([]);
    for (const [name, quelle] of [
      ["nur Schlüssel und Daten", '<span>{t("page.matchmaking.title")} {m.city}</span>'],
      ["technische Attribute", '<a className="card text-sm" href="/anmelden?next=/matchmaking" data-testid="my-queue">{t("x")}</a>'],
      ["Zahl und Zeichen im Text", "<strong>1.</strong>"],
      ["Elo ist derselbe Name", "<p>Elo {s.elo}</p>"],
    ] as const) expect(festerText(seite(quelle)), name).toEqual([]);
  });
  it("beide Seiten setzen den Seitentitel per generateMetadata aus der Sprache", () => {
    for (const d of ["src/app/matchmaking/page.tsx", "src/app/turniere/page.tsx"]) {
      const s = quelle(d);
      expect(s).toContain("export async function generateMetadata");
      expect(s).not.toMatch(/export const metadata/);
    }
  });
});

const suche = {
  id: "s1", number: 1, teamId: "t1", teamName: "FC Test", teamSlug: "fc-test", city: "Essen", durationMin: 60, windows: [{ from: "2026-12-12T18:00:00.000Z", to: "2026-12-12T20:00:00.000Z" }],
  note: null, wantStrengthMin: 2, wantStrengthMax: 4, createdAt: new Date("2026-12-07T10:00:00Z"), expiresAt: new Date("2026-12-12T10:00:00Z"), strength: 3, elo: 1200, playedMatches: 0, members: 8, verified: true,
};
const offen = (locale: "de" | "en", loggedIn = true, mine: { id: string; name: string; elo: number; strength: number }[] = []) =>
  text(renderToStaticMarkup(createElement(OpenSearches, { searches: [suche as never], mine, myWaitingTeamIds: [], loggedIn, locale })));

describe("OpenSearches in zwei Sprachen", () => {
  it("Einzahl bei genau 1 (Englisch); Deutsch unverändert", () => {
    const eins = (locale: "de" | "en") => text(renderToStaticMarkup(createElement(OpenSearches, { searches: [{ ...suche, playedMatches: 1, members: 1 } as never], mine: [{ id: "t2", name: "Wir", elo: 1201, strength: 3 }], myWaitingTeamIds: [], locale })));
    const en = eins("en");
    expect(en).toContain("from 1 game");
    expect(en).not.toContain("1 games");
    expect(en).toContain("1 player (5 play, 1 substitute)");
    expect(en).toContain("Wir: Elo 1201, 1 point stronger.");
    const de = eins("de");
    expect(de).toContain("aus 1 Spielen");
    expect(de).toContain("1 Spieler (5 spielen, 1 Ersatz)");
    expect(de).toContain("1 Punkte stärker");
  });
  it("Deutsch wie bisher", () => {
    const m = offen("de", false);
    for (const t of ["Verifiziert", "Spielstärke (Selbsteinschätzung)", "3 von 5 · Gut eingespielt", "8 Spieler (5 spielen, 1 Ersatz)", "Stufe 2 bis 4 (Freizeit mit Ehrgeiz bis Sehr stark)", "geschätzt aus der Selbsteinschätzung", "Anmelden und antreten", "Essen · 60 Minuten", "Uhr"]) expect(m, t).toContain(t);
  });
  it("Englisch: keine deutschen Wörter, Zeit im englischen Format", () => {
    const m = offen("en", false);
    for (const t of ["Verified", "Playing strength (self-assessment)", "3 of 5 · Well-practised", "8 players (5 play, 1 substitute)", "Level 2 to 4 (Recreational with ambition to Very strong)", "estimated from the self-assessment", "Sign in and step up", "Essen · 60 minutes"]) expect(m, t).toContain(t);
    for (const de of ["Spielstärke", "Verifiziert", "Anmelden", "Zeitfenster,", " Uhr", "Stufe", "egal"]) expect(m, de).not.toContain(de);
  });
  it("angemeldet mit Team: Annehmen-Karte auf Englisch", () => {
    const m = offen("en", true, [{ id: "t2", name: "Wir", elo: 1250, strength: 3 }]);
    expect(m).toContain("Step up against FC Test");
    expect(m).toContain("Wir: Elo 1250, 50 points stronger.");
    expect(m).not.toContain("antreten");
  });
  it("angemeldet ohne Team: Hinweis", () => {
    expect(offen("en")).toContain("To step up you need a team where you are an admin.");
    expect(offen("de")).toContain("Um anzutreten, brauchst du ein Team, bei dem du Admin bist.");
  });
});

describe("QueueForm in zwei Sprachen", () => {
  const form = (locale: "de" | "en") => text(renderToStaticMarkup(createElement(QueueForm, { teams: [{ id: "t1", name: "FC Test", city: "Essen" }], minDay: "2026-12-08", locale })));
  it("Deutsch wie bisher", () => {
    const m = form("de");
    for (const t of ["Neue Lobby für dein Team", "Gesuchte Stärke des Gegners von", "1 – Locker", "5 – Ex-Vereinsspieler", "Zeitfenster für die Terminfindung", "Zeitfenster 1", "Weiteres Zeitfenster anbieten", "60 Min", "Spiel anbieten"]) expect(m, t).toContain(t);
  });
  it("Englisch", () => {
    const m = form("en");
    for (const t of ["New lobby for your team", "Opponent strength wanted, from", "1 – Casual", "5 – Former club player", "Time windows for finding a date", "Time window 1", "Offer another time window", "60 min", "Offer a game"]) expect(m, t).toContain(t);
    for (const de of ["Neue Lobby", "Zeitfenster", "egal", "Locker", "Bitte"]) expect(m, de).not.toContain(de);
  });
});

describe("time.ts mit Sprache", () => {
  const d = new Date("2026-12-12T18:30:00Z");
  it("ohne Sprache wie bisher (Deutsch, Berlin)", () => {
    expect(formatDateTime(d)).toBe(d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }));
    expect(formatTime(d)).toBe("19:30");
  });
  it("englisch: gleiche Berliner Uhrzeit, englische Schreibweise", () => {
    expect(formatTime(d, "en")).toBe("19:30");
    expect(formatDateTime(d, "en")).toContain("Sat");
    expect(formatDateTime(d, "de")).toContain("Sa");
  });
});
