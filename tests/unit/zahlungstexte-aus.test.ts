import { readFileSync } from "node:fs";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { kartenhinweisAus } from "@/lib/zahlungen-aus";
import { ZP } from "@/lib/zahlungspflicht-texte";

// Backlog 435: Der Satz "Spielst du mit Bezahlung ..." steht bei Zahlungen AUS nirgends; bei Zahlungen AN wie bisher. Nur Anzeige, keine Zahlungslogik.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/" }));
vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => undefined, signOut: async () => undefined, handlers: {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const noop = async () => undefined;
vi.mock("@/server/actions", () => Object.fromEntries(["assignSubstituteAction", "unassignParticipantAction", "cancelMatchAction", "joinAsSubstituteAction", "joinLobbyAction", "leaveLobbyAction", "removeParticipantAction", "setReadyAction", "setVenueAction", "finalConfirmAction", "acceptRequestAction", "takeOverShareAction", "releaseCoverAction"].map((n) => [n, noop])));
vi.mock("@/server/tournament-actions", () => Object.fromEntries(["registerTeamAction", "joinAsPlayerAction", "takeOverTournamentShareAction", "releaseTournamentCoverAction", "setPaidReadyAction"].map((n) => [n, noop])));
vi.mock("@/server/payments/authorize-actions", () => ({ createAuthorizationAction: noop, createTournamentAuthorizationAction: noop }));
vi.mock("@/server/payments/fake-card-actions", () => ({ fakeAuthorizeAction: noop, fakeAuthorizeTournamentAction: noop, fakeCardReadyAction: noop, fakeTournamentCardAction: noop }));

const lies = (p: string) => readFileSync(p, "utf8");

describe("Spiel annehmen", () => {
  const zeige = async (aus?: boolean) => {
    const { AcceptForm } = await import("@/app/suche/[id]/AcceptForm");
    return renderToStaticMarkup(createElement(AcceptForm, { requestId: "r", teams: [{ id: "t1", name: "Team 1" }], aus }));
  };
  it("Zahlungen AN: Hinweis; Zahlungen AUS: kein Hinweis, Knopf bleibt", async () => {
    expect(await zeige(false)).toContain(ZP.hintLater);
    const m = await zeige(true);
    expect(m).not.toContain(ZP.hintLater);
    expect(m).not.toContain("accept-hint");
    expect(m).toContain("Spiel annehmen");
  }, 60_000);
});

describe("Spiel beitreten", () => {
  const zeige = async (aus: boolean) => {
    const { MyActions } = await import("@/app/lobby/[id]/LobbyClient");
    const props = { matchId: "m", mode: "join", ready: false, hasTeam: false, card: null, aus } as unknown as ComponentProps<typeof MyActions>;
    return renderToStaticMarkup(createElement(MyActions, props));
  };
  it("Zahlungen AN: Hinweis; Zahlungen AUS: kein Hinweis, Knopf bleibt", async () => {
    expect(await zeige(false)).toContain(ZP.hintLater);
    const m = await zeige(true);
    expect(m).not.toContain(ZP.hintLater);
    expect(m).not.toContain("join-hint");
    expect(m).toContain("Dem Spiel beitreten");
  }, 60_000);
});

describe("Spiel beitreten: Zahlungen AUS, aber Spiel abrechnungsgebunden (Review-Fund)", () => {
  it("cardOn trotz AUS: der Hinweis bleibt; nur AUS ohne Kartenmodell blendet ihn aus", () => {
    expect(kartenhinweisAus(true, true), "AUS, aber gebunden").toBe(false);
    expect(kartenhinweisAus(true, false), "AUS, nicht gebunden").toBe(true);
    expect(kartenhinweisAus(false, true), "AN, Kartenmodell").toBe(false);
    expect(kartenhinweisAus(false, false), "AN, ohne Karte").toBe(false);
  });
});

describe("Verdrahtung", () => {
  it("die Seiten reichen den einen Schalter weiter (src/server/zahlungen-aus.ts)", () => {
    expect(lies("src/app/suche/[id]/page.tsx")).toContain("aus={await zahlungenAus()}");
    expect(lies("src/app/halle/page.tsx")).toContain("aus={await zahlungenAus()}");
    expect(lies("src/app/lobby/[id]/page.tsx")).toMatch(/<MyActions\s+aus=\{ohnePreis \|\| kartenhinweisAus\(zahlungenAusSeite, cardOn\)\}/);
  });
  it("Turnierseite: der Kader-Hinweis steht weiter nur bei Turnieren mit Preis (neue Turniere bei Zahlungen AUS haben Preis 0)", () => {
    expect(lies("src/app/turniere/[id]/page.tsx")).toMatch(/inRegistration && !noMoney && v\?\.joinableTeamIds\.includes\(team\.teamId\) && \(\s*<p [^>]*data-testid="kader-hint"/);
  });
});
