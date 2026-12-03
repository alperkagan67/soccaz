import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lobbyStand } from "@/lib/lobby-stand";

// Backlog 363: würde der Server „Bereit“ ablehnen, ist der Knopf gesperrt, ruhig und nennt den Grund; „Nicht mehr bereit“ bleibt möglich.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => undefined, signOut: async () => undefined, handlers: {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const noop = async () => undefined;
vi.mock("@/server/actions", () => Object.fromEntries(["leaveLobbyAction", "joinLobbyAction", "joinAsSubstituteAction", "setReadyAction", "cancelMatchAction", "setVenueAction", "assignSubstituteAction", "unassignParticipantAction", "removeParticipantAction", "randomSplitAction", "finalConfirmAction"].map((n) => [n, noop])));
vi.mock("@/server/payments/authorize-actions", () => ({ createAuthorizationAction: noop, createTournamentAuthorizationAction: noop }));
vi.mock("@/server/payments/fake-card-actions", () => ({ fakeAuthorizeAction: noop, fakeAuthorizeTournamentAction: noop, fakeCardReadyAction: noop, fakeTournamentCardAction: noop }));

let MyActions: typeof import("../../src/app/lobby/[id]/LobbyClient").MyActions;
beforeAll(async () => {
  ({ MyActions } = await import("../../src/app/lobby/[id]/LobbyClient"));
}, 60_000);

const GRUND = "Testgrund: Bezahlung ist nicht möglich.";
const html = (ready: boolean, sperre: string | null) => renderToStaticMarkup(createElement(MyActions, { matchId: "m", mode: "participant", ready, hasTeam: true, main: "bereit" as never, sperre }));
const knopf = (h: string, text: string) => h.match(new RegExp(`<button[^>]*>${text}</button>`))?.[0] ?? "";

describe("Dein Stand bei gesperrtem Bereit", () => {
  const basis = { signedIn: true, status: "lobby", active: true, planning: false, challengePending: false, challengeRole: "viewer" as const, participant: true, hasTeam: true, ready: false, canJoin: false, canJoinAsSubstitute: false, teamFull: false, cardOn: false, cardReady: false, chargeFailure: null, minReady: 8, finalTeam: null };
  it("nennt keinen nächsten Schritt „bereit machen“ und hat keine Hauptaktion", () => {
    expect(lobbyStand(basis).aktion).toBe("bereit");
    const s = lobbyStand({ ...basis, bereitGesperrt: true });
    expect(s.aktion).toBeNull();
    expect(s.zeile).not.toContain("Nächster Schritt");
  });
});

describe("Bereit-Knopf mit Sperre", () => {
  it("ohne Sperre: aktiv und Hauptaktion, kein Grund", () => {
    const h = html(false, null);
    expect(knopf(h, "Ich bin bereit")).toContain("btn-primary");
    expect(knopf(h, "Ich bin bereit")).not.toContain("disabled=");
    expect(h).not.toContain("bereit-grund");
  });
  it("mit Sperre: gesperrt, nicht gefüllt, genau ein Grund, mit dem Knopf verbunden", () => {
    const h = html(false, GRUND);
    const k = knopf(h, "Ich bin bereit");
    expect(k).toContain("disabled=");
    expect(k).not.toContain("btn-primary");
    expect(k).toContain('aria-describedby="bereit-grund"');
    expect(h.split(GRUND)).toHaveLength(2);
  });
  it("schon bereit: Zurücknehmen bleibt aktiv, auch wenn eine Sperre mitkommt", () => {
    const h = html(true, GRUND);
    expect(h).not.toContain(GRUND);
    expect(h).toMatch(/<button class="btn w-full btn-ghost[^"]*">/);
  });
  it("ohne hinterlegte Karte gesperrt, außer der Server verlangt keine (Preis 0)", () => {
    const card = { ready: false, mandateText: "Mandat", fake: true, priceCents: 0, estimateCents: null, estimateFixed: false, stored: null };
    const mit = (karteNoetig?: boolean) => knopf(renderToStaticMarkup(createElement(MyActions, { matchId: "m", mode: "participant", ready: false, hasTeam: true, main: "bereit" as never, card: card as never, ...(karteNoetig === undefined ? {} : { karteNoetig }) })), "Ich bin bereit");
    expect(mit()).toContain("disabled=");
    expect(mit(true)).toContain("disabled=");
    expect(mit(false)).not.toContain("disabled=");
  });
  it("Wächter: Seite und Aktion nutzen dieselbe Prüfung (bereitSperre)", () => {
    const server = readFileSync("src/server/lobby.ts", "utf8");
    expect(server.match(/bereitSperre\(/g)?.length).toBeGreaterThanOrEqual(3); // Definition, setReady, bereitStand
    expect(readFileSync("src/app/lobby/[id]/page.tsx", "utf8")).toContain("await bereitStand(match.id, user.id)");
    expect(readFileSync("src/app/lobby/[id]/page.tsx", "utf8")).toContain("karteNoetig={bereit ? bereit.karteFehlt : true}");
    expect(readFileSync("src/app/lobby/[id]/page.tsx", "utf8")).toContain("cardReady: hasCard(user?.id ?? \"\") || cover.covered || bereit?.karteFehlt === false,"); // Dein Stand verlangt keine Karte, wo der Server keine verlangt
    expect(readFileSync("src/app/lobby/[id]/page.tsx", "utf8")).toContain("sperre={bereitGrund}");
  });
});
