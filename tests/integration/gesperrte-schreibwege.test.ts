import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, notifications } from "@/db/schema";
import { KOMMT_BALD_TEXT } from "@/lib/turnier-only";
import { setSetting } from "@/server/settings";
import { cleanup, makeUser } from "./helpers";

// TURNIER_ONLY: Schreibvorgänge gesperrter Bereiche prüfen die Sperre selbst, auch der Beitritt über die Einladung zum Privatspiel, der beim Rendern der Seite passiert
// (Teilnehmerzeile, Protokolleintrag, Mitteilung an den Veranstalter).
let currentUserId = "";
vi.mock("@/auth", () => ({ auth: async () => (currentUserId ? { user: { id: currentUserId } } : null), signOut: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { joinPrivateGame } = await import("@/server/privategame");
const { altesPrivatspiel: createPrivateGame } = await import("./helpers-privat-alt");
const { default: Einladungsseite } = await import("@/app/spiel/[token]/page");

const alt = process.env.TURNIER_ONLY;
beforeAll(async () => {
  await setSetting(null, "payments_enabled", false);
});
afterEach(() => {
  currentUserId = "";
  delete process.env.TURNIER_ONLY;
});
afterAll(async () => {
  if (alt !== undefined) process.env.TURNIER_ONLY = alt;
  await cleanup();
});

async function einladung(rolle: "player" | "admin" = "player") {
  const veranstalter = await makeUser("swo");
  const { match, token } = await createPrivateGame(veranstalter.id, { city: "Essen", venueText: "Soccerhalle Test", startsAt: new Date(Date.now() + 4 * 86_400_000), durationMin: 60, rentCents: 0 });
  const gast = await makeUser("swg", rolle);
  currentUserId = gast.id;
  return { matchId: match.id, token: token!, gast, veranstalter };
}

/** Was der Beitritt schreibt. */
async function spuren(matchId: string, userId: string, veranstalterId: string) {
  return {
    teilnehmer: (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId)))).length,
    protokoll: (await db.select().from(auditLog).where(and(eq(auditLog.action, "private.join"), eq(auditLog.actorId, userId)))).length,
    mitteilungen: (await db.select().from(notifications).where(and(eq(notifications.userId, veranstalterId), eq(notifications.type, "lobby.joined")))).length,
  };
}

const rendere = (token: string) => Einladungsseite({ params: Promise.resolve({ token }), searchParams: Promise.resolve({}) } as Parameters<typeof Einladungsseite>[0]);

describe("TURNIER_ONLY=1: das Rendern der Einladungsseite schreibt nichts", () => {
  it("angemeldeter Spieler: kein Beitritt, kein Protokolleintrag, keine Mitteilung, keine Weiterleitung", async () => {
    const { matchId, token, gast, veranstalter } = await einladung();
    process.env.TURNIER_ONLY = "1";
    await expect(rendere(token)).resolves.toBeDefined(); // kein Fehler beim Rendern
    expect(await spuren(matchId, gast.id, veranstalter.id)).toEqual({ teilnehmer: 0, protokoll: 0, mitteilungen: 0 });
  });

  it("der Schreibweg selbst lehnt ab", async () => {
    const { matchId, token, gast, veranstalter } = await einladung();
    process.env.TURNIER_ONLY = "1";
    await expect(joinPrivateGame(gast.id, token)).rejects.toThrow(KOMMT_BALD_TEXT);
    expect(await spuren(matchId, gast.id, veranstalter.id)).toEqual({ teilnehmer: 0, protokoll: 0, mitteilungen: 0 });
  });

  it("Plattform-Admin ist ausgenommen", async () => {
    const { matchId, token, gast, veranstalter } = await einladung("admin");
    process.env.TURNIER_ONLY = "1";
    await expect(rendere(token)).rejects.toThrow(`REDIRECT:/lobby/${matchId}`);
    expect(await spuren(matchId, gast.id, veranstalter.id)).toEqual({ teilnehmer: 1, protokoll: 1, mitteilungen: 1 });
  });
});

describe("ohne TURNIER_ONLY unverändert", () => {
  it.each([undefined, "0"])("TURNIER_ONLY=%s: Beitritt und Weiterleitung in die Lobby", async (wert) => {
    const { matchId, token, gast, veranstalter } = await einladung();
    if (wert !== undefined) process.env.TURNIER_ONLY = wert;
    await expect(rendere(token)).rejects.toThrow(`REDIRECT:/lobby/${matchId}`);
    expect(await spuren(matchId, gast.id, veranstalter.id)).toEqual({ teilnehmer: 1, protokoll: 1, mitteilungen: 1 });
  });
});
