import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HALLE_DE, HALLE_EN } from "@/lib/i18n-halle";
import { MESSAGES } from "@/lib/i18n";
import { festerText } from "./fester-text";

vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => false }));
const { HalleUebersichtAnsicht, monatsName } = await import("@/app/halle/HalleUebersicht");
const { EntfernenKnopf } = await import("@/app/halle/mitarbeiter/EntfernenKnopf");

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

describe("Rückfrage beim Entfernen: eigener Satz je Fall (Review 688-B 3)", () => {
  const frage = (art: "einladung" | "ich" | "person", name: string | null, l: "de" | "en") => {
    const el = EntfernenKnopf({ action: async () => ({}) as never, art, name, locale: l }) as { props: { confirm: string } };
    return el.props.confirm;
  };
  it("Englisch ohne 'Really remove You?' / 'The invitation?'", () => {
    expect(frage("einladung", null, "en")).toBe("Really remove the invitation? Access ends immediately.");
    expect(frage("ich", null, "en")).toBe("Really remove yourself? Access ends immediately.");
    expect(frage("person", "Mia", "en")).toBe("Really remove Mia? Access ends immediately.");
    expect(frage("person", null, "en")).toBe("Really remove the staff member? Access ends immediately.");
  });
  it("Deutsch Zeichen für Zeichen wie bisher", () => {
    expect(frage("einladung", null, "de")).toBe("Die Einladung wirklich entfernen? Der Zugang endet sofort.");
    expect(frage("ich", null, "de")).toBe("Dich wirklich entfernen? Der Zugang endet sofort.");
    expect(frage("person", "Mia", "de")).toBe("Mia wirklich entfernen? Der Zugang endet sofort.");
    expect(frage("person", null, "de")).toBe("Den Mitarbeiter wirklich entfernen? Der Zugang endet sofort.");
  });
});

const kopf ={ venues: [{ id: "v", name: "Halle A" }], monat: "2026-10", monate: ["2026-10"], standard: ["2026-11", "2026-12"] } as never;
const zeile = { matchId: "m", tournamentId: null, kind: "teamspiel", title: "T", startsAt: new Date("2026-10-05T17:00:00Z"), durationMin: 60, count: 1, countLabel: "Teams", rentCents: 5000, venueName: "Halle A", status: "confirmed", hall: "zugesagt" };
const render = (locale: "de" | "en") => renderToStaticMarkup(createElement(HalleUebersichtAnsicht, { buchungen: { ...(kopf as object), rows: [zeile] } as never, auszahlungen: { rows: [], totalNetCents: 0 } as never, locale }));

describe("Anzeige", () => {
  it("Englisch: Überschriften, Art, Stand, Zusage, Einzahl, Monat", () => {
    const m = render("en");
    for (const s of ["Bookings", "Team game", "Confirmed", "Confirmed by you", "1 team", "Venue rent", "60 minutes", "Pass-through funds (pending)", "Nothing is pending in this period.", "Period"]) expect(m).toContain(s);
    expect(m).not.toMatch(/Buchungen|Zeitraum|Uhr</);
    expect(monatsName("2026-10", "en")).toBe("October 2026");
  });
  it("Englisch: Beträge als €50.00, Deutsch weiter 50,00 € (Review 688-B 1)", async () => {
    const { formatEuro } = await import("@/lib/money");
    expect(formatEuro(5000)).toBe(formatEuro(5000, "de"));
    expect(formatEuro(5000, "en")).toBe("€50.00");
    expect(formatEuro(123456, "en")).toBe("€1,234.56");
    expect(render("en")).toContain("Venue rent €50.00");
    expect(render("en")).not.toContain("50,00");
    expect(render("de")).toContain("Hallenmiete 50,00");
  });
  it("Durchlaufgeld: Summe und alle drei Zeilenbeträge in der Sprache der Seite (Delta-Review 688-B)", () => {
    const zahl = (locale: "de" | "en") => renderToStaticMarkup(createElement(HalleUebersichtAnsicht, { buchungen: { ...(kopf as object), rows: [] } as never, auszahlungen: { rows: [{ matchId: "m", tournamentId: null, title: "T", startsAt: new Date("2026-10-05T17:00:00Z"), venueName: "Halle A", creditedCents: 20000, deductedCents: 7700, netCents: 12300 }], totalNetCents: 99900 } as never, locale }));
    const en = zahl("en");
    // vier verschiedene Beträge: Summe, eingezogen, abgezogen, vorgemerkt; jeder steht einzeln im englischen Format
    for (const s of ["€999.00", "€200.00", "€77.00", "€123.00"]) expect(en, s).toContain(s);
    expect(en).not.toMatch(/,\d\d\s*€|\d,\d\d/);
    const de = zahl("de");
    for (const s of ["999,00", "200,00", "77,00", "123,00"]) expect(de, s).toContain(s);
    expect(de).not.toContain("€999.00");
  });
  it("Einzahl: 1 player / 1 Spieler, sonst Mehrzahl (Review 688-B 2)", () => {
    const eins = (locale: "de" | "en", n: number) => renderToStaticMarkup(createElement(HalleUebersichtAnsicht, { buchungen: { ...(kopf as object), rows: [{ ...zeile, countLabel: "Spieler", count: n }] } as never, auszahlungen: { rows: [], totalNetCents: 0 } as never, locale }));
    expect(eins("en", 1)).toContain("· 1 player ·");
    expect(eins("en", 1)).not.toContain("1 players");
    expect(eins("en", 4)).toContain("· 4 players ·");
    expect(eins("de", 1)).toContain("· 1 Spieler ·");
    expect(eins("de", 4)).toContain("· 4 Spieler ·");
  });
  it("Deutsch: wie bisher", () => {
    const m = render("de");
    for (const s of ["Buchungen", "Teamspiel", "Bestätigt", "Von dir zugesagt", "1 Team", "Hallenmiete", "60 Minuten", " Uhr</time>", "Durchlaufgeld (vorgemerkt)", "In diesem Zeitraum ist nichts vorgemerkt."]) expect(m).toContain(s);
    expect(monatsName("2026-10")).toBe("Oktober 2026");
  });
});
