import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HALLE_DE, HALLE_EN } from "@/lib/i18n-halle";
import { MESSAGES } from "@/lib/i18n";
import { festerText } from "./fester-text";

vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => false }));
const { HalleUebersichtAnsicht, monatsName } = await import("@/app/halle/HalleUebersicht");

// Backlog 688-B: /halle Übersicht und Mitarbeiter in Deutsch und Englisch; Deutsch bleibt Zeichen für Zeichen.
describe("Schlüssel", () => {
  it("Parität: gleiche Schlüssel, alle befüllt, alle in MESSAGES", () => {
    expect(Object.keys(HALLE_EN).sort()).toEqual(Object.keys(HALLE_DE).sort());
    for (const k of Object.keys(HALLE_DE) as (keyof typeof HALLE_DE)[]) {
      expect(HALLE_EN[k].length).toBeGreaterThan(0);
      expect(MESSAGES.de[k]).toBe(HALLE_DE[k]);
      expect(MESSAGES.en[k]).toBe(HALLE_EN[k]);
    }
  });
  it("Platzhalter gleich in beiden Sprachen", () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(HALLE_DE) as (keyof typeof HALLE_DE)[]) expect(ph(HALLE_EN[k]), k).toBe(ph(HALLE_DE[k]));
  });
});

describe("Wächter: kein fester deutscher Text", () => {
  for (const f of ["src/app/halle/HalleUebersicht.tsx", "src/app/halle/mitarbeiter/page.tsx", "src/app/halle/mitarbeiter/EinladenForm.tsx", "src/app/halle/mitarbeiter/EntfernenKnopf.tsx"]) {
    it(f, () => {
      const funde = festerText(readFileSync(f, "utf8")).filter((x) => !/^Literal: (de-DE|en-GB|de|en|text-|data-halle|keine-anfrage|Teams|halle-[a-z]+|halle.uebersicht.[a-z.]*)$/.test(x));
      expect(funde).toEqual([]);
    });
  }
  it("Gegenprobe: der Wächter schlägt bei festem Text an", () => {
    expect(festerText("export const A = () => <p>Keine Buchungen</p>;").length).toBeGreaterThan(0);
  });
});

const kopf = { venues: [{ id: "v", name: "Halle A" }], monat: "2026-10", monate: ["2026-10"], standard: ["2026-11", "2026-12"] } as never;
const zeile = { matchId: "m", tournamentId: null, kind: "teamspiel", title: "T", startsAt: new Date("2026-10-05T17:00:00Z"), durationMin: 60, count: 1, countLabel: "Teams", rentCents: 5000, venueName: "Halle A", status: "confirmed", hall: "zugesagt" };
const render = (locale: "de" | "en") => renderToStaticMarkup(createElement(HalleUebersichtAnsicht, { buchungen: { ...(kopf as object), rows: [zeile] } as never, auszahlungen: { rows: [], totalNetCents: 0 } as never, locale }));

describe("Anzeige", () => {
  it("Englisch: Überschriften, Art, Stand, Zusage, Einzahl, Monat", () => {
    const m = render("en");
    for (const s of ["Bookings", "Team game", "Confirmed", "Confirmed by you", "1 team", "Venue rent", "60 minutes", "Pass-through funds (pending)", "Nothing is pending in this period.", "Period"]) expect(m).toContain(s);
    expect(m).not.toMatch(/Buchungen|Zeitraum|Uhr</);
    expect(monatsName("2026-10", "en")).toBe("October 2026");
  });
  it("Deutsch: wie bisher", () => {
    const m = render("de");
    for (const s of ["Buchungen", "Teamspiel", "Bestätigt", "Von dir zugesagt", "1 Team", "Hallenmiete", "60 Minuten", " Uhr</time>", "Durchlaufgeld (vorgemerkt)", "In diesem Zeitraum ist nichts vorgemerkt."]) expect(m).toContain(s);
    expect(monatsName("2026-10")).toBe("Oktober 2026");
  });
});
