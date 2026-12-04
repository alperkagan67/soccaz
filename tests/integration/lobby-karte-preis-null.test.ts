import { afterAll, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { ZP } from "@/lib/zahlungspflicht-texte";
import { setSetting } from "@/server/settings";
import { cleanup, makeUser } from "./helpers";
import { makeVollesTeam } from "./helpers-team";

// Backlog 520: „Karte hinterlegen“ erscheint weder bei Zahlungen AUS noch bei 0 €; mit Preis und Zahlungen AN wie bisher.
let currentUserId = "";
vi.mock("@/auth", () => ({ auth: async () => (currentUserId ? { user: { id: currentUserId } } : null), signOut: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); }, notFound: () => { throw new Error("NOTFOUND"); }, useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/lobby", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

const { createPrivateGame } = await import("@/server/privategame");
const { joinLobby } = await import("@/server/lobby");
const { default: Lobby } = await import("@/app/lobby/[id]/page");

const schalter = async (zahlungen: boolean, karte: boolean) => {
  await setSetting(null, "payments_enabled", zahlungen);
  await setSetting(null, "card_payments_enabled", karte);
};
afterAll(async () => {
  await schalter(false, false); // Schalter nie angeschaltet hinterlassen
  await cleanup();
});

// Karten-Legende und Ampelwörter des Kartenmodells (components/PlayerLight, lib/card-view)
const KARTENLEGENDE = 'data-testid="card-light-legend"';
const KARTEN_ANZEIGEN = [KARTENLEGENDE, "Keine Karte", "Zahlung ausstehend", "Karte hinterlegt", "Karten hinterlegt", "Bereit und bezahlt"];

async function lobbyHtml(rentCents: number, betrachter: "captain" | "nicht-dabei" = "captain") {
  const cap = await makeUser("kpn");
  const { team, weitere } = await makeVollesTeam(cap.id, "Heim", 4);
  const { match } = await createPrivateGame(cap.id, { city: "Essen", venueText: "E2E Nullhalle", startsAt: new Date(Date.now() + 4 * 86_400_000), durationMin: 60, rentCents, teamId: team.id });
  await joinLobby(cap.id, match.id).catch((e: Error) => { if (!/schon|bereits/i.test(e.message)) throw e; });
  currentUserId = betrachter === "captain" ? cap.id : weitere[0].id; // „nicht-dabei“: Teammitglied ohne Platz im Spiel
  const seite = await Lobby({ params: Promise.resolve({ id: match.id }), searchParams: Promise.resolve({}) } as Parameters<typeof Lobby>[0]);
  const strom = await renderToReadableStream(seite as ReactElement); // die Seite hat asynchrone Teile
  await strom.allReady;
  return (await new Response(strom).text()).replace(/<!-- -->/g, "");
}

describe("Lobby: Karte hinterlegen", () => {
  it("Zahlungen AN und Preis: der Schritt erscheint (Gegenprobe)", async () => {
    await schalter(true, true);
    const html = await lobbyHtml(4000);
    expect(html).toContain("Karte hinterlegen");
    expect(html).toContain(KARTENLEGENDE);
  });
  it("Zahlungen AN und 0 €: nie", async () => {
    await schalter(true, true);
    const html = await lobbyHtml(0);
    expect(html).not.toContain("Karte hinterlegen");
    expect(html).toContain("bereit machen");
    for (const wort of KARTEN_ANZEIGEN) expect(html, wort).not.toContain(wort);
  });
  it("wer noch nicht dabei ist: Kartenhinweis und Schritt „Bezahlen“ nur mit Preis", async () => {
    await schalter(true, true);
    const mitPreis = await lobbyHtml(4000, "nicht-dabei");
    expect(mitPreis).toContain(ZP.hintLater);
    expect(mitPreis).toContain("Bezahlen");
    const gratis = await lobbyHtml(0, "nicht-dabei");
    expect(gratis).not.toContain(ZP.hintLater);
    expect(gratis).not.toContain("Bezahlen");
  });
  it("Zahlungen AUS, auch mit Preis: nie", async () => {
    await schalter(false, true);
    const html = await lobbyHtml(4000);
    expect(html).not.toContain("Karte hinterlegen");
    for (const wort of KARTEN_ANZEIGEN) expect(html, wort).not.toContain(wort);
  });
});
