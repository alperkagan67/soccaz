import { afterAll, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToReadableStream } from "react-dom/server";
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

async function lobbyHtml(rentCents: number) {
  const cap = await makeUser("kpn");
  const { team } = await makeVollesTeam(cap.id, "Heim", 4);
  const { match } = await createPrivateGame(cap.id, { city: "Essen", venueText: "E2E Nullhalle", startsAt: new Date(Date.now() + 4 * 86_400_000), durationMin: 60, rentCents, teamId: team.id });
  await joinLobby(cap.id, match.id).catch((e: Error) => { if (!/schon|bereits/i.test(e.message)) throw e; });
  currentUserId = cap.id;
  const seite = await Lobby({ params: Promise.resolve({ id: match.id }), searchParams: Promise.resolve({}) } as Parameters<typeof Lobby>[0]);
  const strom = await renderToReadableStream(seite as ReactElement); // die Seite hat asynchrone Teile
  await strom.allReady;
  return (await new Response(strom).text()).replace(/<!-- -->/g, "");
}

describe("Lobby: Karte hinterlegen", () => {
  it("Zahlungen AN und Preis: der Schritt erscheint (Gegenprobe)", async () => {
    await schalter(true, true);
    expect(await lobbyHtml(4000)).toContain("Karte hinterlegen");
  });
  it("Zahlungen AN und 0 €: nie", async () => {
    await schalter(true, true);
    const html = await lobbyHtml(0);
    expect(html).not.toContain("Karte hinterlegen");
    expect(html).toContain("bereit machen");
  });
  it("Zahlungen AUS: nie", async () => {
    await schalter(false, true);
    expect(await lobbyHtml(0)).not.toContain("Karte hinterlegen");
  });
});
