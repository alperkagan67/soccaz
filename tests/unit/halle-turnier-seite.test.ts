import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// /halle bei TURNIER_ONLY: keine Spielanfragen und kein Onboarding-Link (die Aktionen wären gesperrt: Sackgasse), die Zusage zu Turnieren bleibt.
const stand = vi.hoisted(() => ({ gesperrt: false, zusagen: 1, anfragenGelesen: 0, aufAnfrage: false }));
vi.mock("@/app/halle/HalleUebersicht", async (orig) => { const m = await orig<typeof import("@/app/halle/HalleUebersicht")>(); return { ...m, HalleUebersicht: m.HalleUebersichtAnsicht }; }); // async Rahmen (Sprache per Cookie) -> Ansicht, renderToStaticMarkup kann nicht warten
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/server/locale", async () => { const { translator } = await import("@/lib/i18n"); return { getT: async () => ({ locale: "de", t: translator("de") }) }; });
vi.mock("@/server/session", () => ({ getCurrentUser: async () => ({ id: "b1" }) })); // Titel der Seite (Backlog 680 c)
vi.mock("@/server/venue-access-rules", () => ({ isVenueManager: async () => true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/halle", redirect: () => {}, notFound: () => {} }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false })); // Paket L6b: die Seite fragt den Look-Schalter; hier gilt die bisherige Darstellung
vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => true })); // Backlog 434
vi.mock("@/server/venue-session", () => ({ requireVenueManager: async () => ({ id: "b1" }) }));
vi.mock("@/server/turnier-only", () => ({ bereichGesperrt: async () => stand.gesperrt }));
vi.mock("@/server/venue-approval", () => ({ myPendingVenues: async () => [{ id: "v9", name: "Halle Neu", status: "rejected", reason: "Adresse fehlt" }] }));
vi.mock("@/server/veto", () => ({
  pendingHallInquiries: async () => {
    stand.anfragenGelesen++;
    return [{ matchId: "m1", venueId: "v1", venueName: "Halle Nord", startsAt: new Date("2030-01-05T18:00:00Z"), durationMin: 60, home: "Rot", away: "Blau", number: 7, players: 10, deadline: null, round: 0 }];
  },
}));
vi.mock("@/server/tournament-confirm", () => ({
  rentText: () => "160 €",
  listTournamentConfirmations: async () =>
    Array.from({ length: stand.zusagen }, () => ({ tournamentId: "t1", name: "Hallencup", venueName: "Halle Nord", startsAt: new Date("2030-02-01T10:00:00Z"), durationMin: 120, teams: 4, rentCents: 16000, due: null, declined: false, chargesStarted: false })),
}));
vi.mock("@/server/venue-calendar", () => ({ meineHallenKalender: async () => [{ id: "v1", name: "Halle Nord", aufAnfrage: stand.aufAnfrage }] }));
vi.mock("@/server/venue-reporting", () => ({
  listVenueBookings: async () => ({ venues: [], monat: null, monate: [], standard: [], rows: [] }),
  listVenuePayouts: async () => ({ venues: [], monat: null, monate: [], standard: [], rows: [], totalNetCents: 0 }),
}));
vi.mock("@/server/matchmaking-actions", () => ({ answerHallAction: async () => undefined, declineHallAction: async () => undefined }));
vi.mock("@/server/tournament-confirm-actions", () => ({ confirmTournamentVenueAction: async () => undefined, declineTournamentVenueFormAction: async () => undefined }));

const { default: Seite } = await import("@/app/halle/page");
const html = async () => renderToStaticMarkup((await Seite({ searchParams: Promise.resolve({}) } as never)) as ReactElement);
const lies = (f: string) => readFileSync(f, "utf8");

beforeEach(() => Object.assign(stand, { gesperrt: false, zusagen: 1, anfragenGelesen: 0, aufAnfrage: false }));

describe("/halle ohne TURNIER_ONLY", () => {
  it("zeigt Spielanfragen mit Knöpfen, Onboarding-Link und Turnier-Zusagen", async () => {
    const m = await html();
    expect(m).toContain(">Meine Halle</h1>");
    expect(m).toContain('data-testid="inquiry"');
    expect(m).toContain("Halle ist frei");
    expect(m).toContain('data-testid="venue-resubmit"');
    expect(m).toContain('data-testid="tournament-confirmation"');
  });
});

describe("/halle bei TURNIER_ONLY", () => {
  beforeEach(() => {
    stand.gesperrt = true;
  });
  it("blendet Spielanfragen samt Knöpfen und den Onboarding-Link aus und liest sie nicht", async () => {
    const m = await html();
    expect(m).toContain(">Meine Halle</h1>");
    for (const weg of ["Spielanfragen", 'data-testid="inquiry"', "Halle ist frei", "Halle ist belegt", "Zwei Teams", 'data-testid="no-inquiries"', 'data-testid="venue-resubmit"', "/halle/anfragen", "erneut senden"]) expect(m, weg).not.toContain(weg);
    expect(stand.anfragenGelesen).toBe(0);
    expect(m).toContain("Die Anfrage wurde abgelehnt: Adresse fehlt.");
  });
  it("die Zusage zum Turnier bleibt bedienbar", async () => {
    const m = await html();
    expect(m).toContain('data-testid="tournament-confirmation"');
    expect(m).toContain("Zusagen");
    expect(m).toContain("Turnier ablehnen");
    expect(m).not.toContain('data-testid="keine-zusagen"');
  });
  it("ohne offene Zusage steht ein Leerzustand da (keine leere Seite)", async () => {
    stand.zusagen = 0;
    expect(await html()).toContain('data-testid="keine-zusagen"');
  });
});

describe("Link zu Öffnungszeiten und Sperrzeiten (011 AC-12)", () => {
  it("steht IMMER auf /halle, auch wenn Öffnungszeiten eingetragen sind (sonst ist die Seite nach dem Eintragen nicht mehr erreichbar); die Aufforderung nur bei Zeiten auf Anfrage", async () => {
    const mit = await html();
    expect(mit).toContain('data-testid="kalender-link"');
    expect(mit).toMatch(/<a [^>]*href="\/halle\/kalender"[^>]*>\s*Öffnungszeiten und Sperrzeiten/);
    expect(mit).not.toContain('data-testid="zeiten-aufforderung"');
    stand.aufAnfrage = true;
    const ohne = await html();
    expect(ohne).toContain('data-testid="kalender-link"');
    expect(ohne).toContain('data-testid="zeiten-aufforderung"');
  });
  it("auch im Turnier-Betrieb (die Seite bleibt für Konten mit Hallenzugang offen)", async () => {
    stand.gesperrt = true;
    expect(await html()).toContain('data-testid="kalender-link"');
  });
});

describe("Sperre je Pfad", () => {
  it("/halle nutzt das Tor mit Hallenzugang, /halle/anfragen die allgemeine Sperre; sonst nutzt niemand die Ausnahme", () => {
    expect(lies("src/app/halle/layout.tsx")).toContain("<HallenBereichGate>{children}</HallenBereichGate>");
    expect(lies("src/app/halle/anfragen/layout.tsx")).toContain("<BereichGate>{children}</BereichGate>");
    expect(lies("src/components/BereichGate.tsx")).toContain("if (await halleGesperrt()) return <KommtBald />;");
  });
});
