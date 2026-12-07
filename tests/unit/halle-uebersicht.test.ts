import { readFileSync } from "node:fs";
import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HalleUebersichtAnsicht as HalleUebersicht, monatsName } from "@/app/halle/HalleUebersicht";

// 011 AC-5 (M3): Anzeige der Buchungen und des Durchlaufgelds. Die Mandantentrennung selbst prüft tests/integration/venue-reporting.test.ts; hier: Anzeige, Leerzustände, Monatswahl, Verdrahtung der Seite.
const stand = vi.hoisted(() => ({ aufrufe: [] as unknown[][], aus: false }));
vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => stand.aus }));
vi.mock("@/app/halle/HalleUebersicht", async (orig) => { const m = await orig<typeof import("@/app/halle/HalleUebersicht")>(); return { ...m, HalleUebersicht: m.HalleUebersichtAnsicht }; }); // die Seite ruft den async Rahmen; renderToStaticMarkup braucht die Ansicht
vi.mock("@/server/locale", () => ({ getLocale: async () => "de", getT: async () => ({ locale: "de", t: (k: string) => k }) }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/server/locale", async () => { const { translator } = await import("@/lib/i18n"); return { getT: async () => ({ locale: "de", t: translator("de") }) }; });
vi.mock("@/server/session", () => ({ getCurrentUser: async () => ({ id: "b1" }) })); // Titel der Seite (Backlog 680 c)
vi.mock("@/server/venue-access-rules", () => ({ isVenueManager: async () => true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/halle", redirect: () => {}, notFound: () => {} }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false })); // Paket L6b: die Seite fragt den Look-Schalter; hier gilt die bisherige Darstellung
vi.mock("@/server/venue-session", () => ({ requireVenueManager: async () => ({ id: "betreiber-1" }) }));
vi.mock("@/server/turnier-only", () => ({ bereichGesperrt: async () => true }));
vi.mock("@/server/venue-approval", () => ({ myPendingVenues: async () => [] }));
vi.mock("@/server/veto", () => ({ pendingHallInquiries: async () => [] }));
vi.mock("@/server/tournament-confirm", () => ({ rentText: () => "", listTournamentConfirmations: async () => [] }));
vi.mock("@/server/matchmaking-actions", () => ({ answerHallAction: async () => undefined, declineHallAction: async () => undefined }));
vi.mock("@/server/tournament-confirm-actions", () => ({ confirmTournamentVenueAction: async () => undefined, declineTournamentVenueFormAction: async () => undefined }));
vi.mock("@/server/venue-calendar", () => ({ meineHallenKalender: async () => [] }));
vi.mock("@/server/venue-reporting", () => ({
  listVenueBookings: async (...a: unknown[]) => (stand.aufrufe.push(["buchungen", ...a]), { venues: [{ id: "v1", name: "Halle Nord" }], monat: null, monate: [], standard: ["2026-12", "2026-11"], rows: [] }),
  listVenuePayouts: async (...a: unknown[]) => (stand.aufrufe.push(["geld", ...a]), { venues: [{ id: "v1", name: "Halle Nord" }], monat: null, monate: [], standard: ["2026-12", "2026-11"], rows: [], totalNetCents: 0 }),
}));

type Props = ComponentProps<typeof HalleUebersicht>;
const buchung = (over: Partial<Props["buchungen"]["rows"][number]> = {}): Props["buchungen"]["rows"][number] => ({
  kind: "turnier", matchId: null, tournamentId: "t1", venueId: "v1", venueName: "Halle Nord", startsAt: new Date("2026-12-12T09:00:00Z"), durationMin: 180, title: "Hallencup", count: 8, countLabel: "Teams", status: "registration", hall: "offen", rentCents: 24000, ...over,
});
const geld = { kind: "spiel" as const, matchId: "m1", tournamentId: null, venueId: "v1", venueName: "Halle Nord", startsAt: new Date("2026-12-05T18:00:00Z"), title: "Rot gegen Blau", creditedCents: 10000, deductedCents: 1000, netCents: 9000, status: "vorgemerkt" as const };
function html(opts: { aus?: boolean; rows?: Props["buchungen"]["rows"]; geld?: boolean; hallen?: number; monat?: string | null; monate?: string[] } = {}) {
  const venues = Array.from({ length: opts.hallen ?? 1 }, (_, i) => ({ id: `v${i + 1}`, name: i ? "Halle Süd" : "Halle Nord" }));
  const kopf = { venues, monat: opts.monat ?? null, monate: opts.monate ?? ["2026-12", "2026-10"], standard: ["2026-12", "2026-11"] };
  return renderToStaticMarkup(createElement(HalleUebersicht, { buchungen: { ...kopf, rows: opts.rows ?? [] }, auszahlungen: { ...kopf, rows: opts.geld ? [geld] : [], totalNetCents: opts.geld ? 9000 : 0 }, aus: opts.aus }));
}
const text = (m: string) => m.replace(/<[^>]+>/g, " ").replace(/[\s ]+/g, " ");

describe("HalleUebersicht", () => {
  it("ohne eigene Halle: nichts", () => {
    expect(html({ hallen: 0 })).toBe("");
  });

  it("Leerzustände und Zeitraum der Standardansicht (älterer Monat zuerst)", () => {
    const m = html();
    expect(m).toContain('data-testid="keine-buchungen"');
    expect(m).toContain('data-testid="kein-durchlaufgeld"');
    expect(text(m)).toContain("November 2026 und Dezember 2026");
    expect(m).not.toContain('data-testid="durchlaufgeld-summe"');
  });

  it("Buchung: Termin, Art, Anzahl, Miete, Stand und Zusage als Wort (nicht nur Farbe)", () => {
    const t = text(html({ rows: [buchung(), buchung({ kind: "teamspiel", matchId: "m2", tournamentId: null, title: "Rot gegen Blau", count: 10, countLabel: "Spieler", status: "cancelled", hall: "zugesagt", rentCents: null }), buchung({ tournamentId: "t3", count: 1, hall: "abgelehnt" })] }));
    for (const s of ["Hallencup", "12.12.", "10:00 Uhr", "180 Minuten", "Turnier · 8 Teams", "240,00 €", "Anmeldung läuft", "Zusage offen", "Teamspiel · 10 Spieler", "Abgesagt", "Von dir zugesagt", "Von dir abgelehnt", "1 Team "]) expect(t, s).toContain(s);
    expect(t).not.toContain("1 Teams");
    expect(t).not.toContain("Halle Nord"); // bei einer Halle ohne Hallennamen je Zeile
  });

  it("Zahlungen AUS ohne vorgemerktes Geld: kein Durchlaufgeld-Abschnitt, Buchungen bleiben (Backlog 434)", () => {
    const m = html({ aus: true, rows: [buchung()] });
    expect(m).not.toContain("halle-durchlaufgeld");
    expect(m).not.toContain("kein-durchlaufgeld");
    expect(text(m)).not.toMatch(/Durchlaufgeld|Provision|Erstattung|vorgemerkt/);
    expect(m).toContain('data-testid="halle-buchung"');
  });

  it("Zahlungen AUS mit vorgemerkten Posten (Altbestand): der Abschnitt bleibt, Geld wird nie versteckt", () => {
    const m = html({ aus: true, geld: true });
    expect(m).toContain('data-testid="durchlaufgeld-summe"');
    expect(m).toContain('data-testid="halle-durchlauf"');
  });

  it("Zahlungen AN: Abschnitt auch ohne Posten", () => {
    expect(html({ aus: false })).toContain('data-testid="kein-durchlaufgeld"');
  });

  it("mehrere Hallen: Hallenname je Zeile", () => {
    expect(text(html({ hallen: 2, rows: [buchung()], geld: true }))).toContain("Halle Nord");
  });

  it("Durchlaufgeld: Summe, Eingezogen, Abgezogen, Vorgemerkt und der Hinweis 'noch nicht ausgezahlt'", () => {
    const t = text(html({ geld: true }));
    for (const s of ["Durchlaufgeld (vorgemerkt)", "noch nicht ausgezahlt", "Summe vorgemerkt 90,00 €", "Eingezogen 100,00 €", "Abgezogen 10,00 €", "Vorgemerkt 90,00 €"]) expect(t, s).toContain(s);
    expect(t).not.toMatch(/ausgezahlt am|überwiesen/);
  });

  it("Monatswahl: GET-Formular, Monate mit Buchungen, gewählter Monat vorausgewählt (auch ohne Buchungen darin)", () => {
    const m = html({ monat: "2026-08", monate: ["2026-12", "2026-10"] });
    expect(m).toMatch(/<form[^>]*method="get"/);
    expect(m).toContain('<label class="label" for="monat">');
    expect(m).toContain('<option value="2026-08" selected="">August 2026</option>');
    expect(m).toContain('<option value="2026-10">Oktober 2026</option>');
    expect(monatsName("2027-01")).toBe("Januar 2027");
  });

  it("keine zu kleine Schrift in den eigenen Texten (AC-30)", () => {
    expect(readFileSync("src/app/halle/HalleUebersicht.tsx", "utf8")).not.toContain("text-xs");
  });
});

describe("/halle bindet die Übersicht ein", () => {
  beforeEach(() => {
    stand.aufrufe = [];
  });
  const seite = async (sp: Record<string, string | string[]>) => {
    const { default: Seite } = await import("@/app/halle/page");
    return renderToStaticMarkup((await Seite({ searchParams: Promise.resolve(sp) } as never)) as ReactElement);
  };

  it("mit der Nutzer-ID aus der Sitzung und dem Monat aus der Adresse, auch im Turnier-Betrieb", async () => {
    const m = await seite({ monat: "2026-10", venueId: "fremd" });
    expect(m).toContain('data-testid="halle-uebersicht"');
    expect(stand.aufrufe.map((a) => [a[0], a[1], (a[2] as { monat: string | null }).monat])).toEqual([
      ["buchungen", "betreiber-1", "2026-10"],
      ["geld", "betreiber-1", "2026-10"],
    ]);
    for (const a of stand.aufrufe) expect(Object.keys(a[2] as object).sort()).toEqual(["monat", "now"]); // nichts aus der Adresse außer dem Monat
  });

  it("mehrfacher Monatsparameter ergibt die Standardansicht", async () => {
    await seite({ monat: ["2026-10", "2026-11"] });
    expect(stand.aufrufe.map((a) => (a[2] as { monat: string | null }).monat)).toEqual([null, null]);
  });
});
