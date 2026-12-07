import { afterAll, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants } from "@/db/schema";
import { setSetting } from "@/server/settings";
import { cleanup, makeUser } from "./helpers";
import { makeVollesTeam } from "./helpers-team";

// Erstnutzer 361/363: „Bereit und bezahlt“ nur, wenn wirklich abgebucht ist (paid_cents > 0), sonst „Bereit“.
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

async function lobbyHtml(paidCents: number) {
  await schalter(true, false); // Pause der Kartenzahlung
  const cap = await makeUser("lsb");
  const { team } = await makeVollesTeam(cap.id, "Heim", 4);
  const { match } = await createPrivateGame(cap.id, { city: "Essen", venueText: "E2E Statushalle", startsAt: new Date(Date.now() + 4 * 86_400_000), durationMin: 60, rentCents: 4000, teamId: team.id });
  await joinLobby(cap.id, match.id).catch((e: Error) => { if (!/schon|bereits/i.test(e.message)) throw e; });
  await db.update(matchParticipants).set({ teamId: match.homeTeamId, readyAt: new Date(), paidCents }).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, cap.id)));
  currentUserId = cap.id;
  const seite = await Lobby({ params: Promise.resolve({ id: match.id }), searchParams: Promise.resolve({}) } as Parameters<typeof Lobby>[0]);
  const strom = await renderToReadableStream(seite as ReactElement);
  await strom.allReady;
  return (await new Response(strom).text()).replace(/<!-- -->/g, "");
}

describe("Teilnehmerstatus in der Lobby", () => {
  it("bereit ohne Abbuchung: „Bereit“, nirgends „bezahlt“; in der Pause der Rücknahme-Hinweis", async () => {
    const html = await lobbyHtml(0);
    expect(html).toContain('data-light="orange"');
    expect(html).toContain('title="Bereit" data-light="orange"');
    expect(html).not.toContain("Bereit und bezahlt");
    expect(html).toContain('data-testid="ruecknahme-hinweis"');
  });
  it("mit abgebuchtem Anteil: „Bereit und bezahlt“", async () => {
    const html = await lobbyHtml(800);
    expect(html).toContain('title="Bereit und bezahlt" data-light="orange"');
    expect(html).not.toContain('data-testid="ruecknahme-hinweis"'); // mit Altgeld keine Pause
  });
});
