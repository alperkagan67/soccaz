import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { matchHallRequests } from "@/db/schema-matchmaking";
import { fixDeadline, lobbyDeadline } from "@/lib/deadlines";
import { bestaetigungsStand, finalConfirm } from "@/server/lobby";
import { cancelUnderfilledLobbies, lobbyFrist } from "@/server/scheduled";
import { setSetting } from "@/server/settings";
import { cleanup, makeMatch, reloadMatch } from "./helpers";

// 357 (Erstnutzer-Test): die in der Lobby angezeigte Frist ist die, zu der der Job wirklich absagt; zu wenige Spieler sind ein eigener Sperrgrund.
const MINUTE = 60_000;
async function zahlungen(an: boolean) {
  await setSetting(null, "payments_enabled", an);
  await setSetting(null, "card_payments_enabled", an);
}
afterAll(async () => {
  await zahlungen(false);
  await cleanup();
});

describe("angezeigte Frist und Absage-Job", () => {
  for (const an of [false, true]) {
    it(`Zahlungen ${an ? "AN (48 Stunden vor Anstoß)" : "AUS (24 Stunden vor Anstoß)"}: kurz vorher bleibt das Spiel, kurz nach der Frist fällt es aus`, async () => {
      await zahlungen(an);
      const g = await makeMatch({ hoursAhead: 120, priceCents: an ? 8000 : 0, costCents: an ? 8000 : 0 });
      const match = await reloadMatch(g.match.id);
      const stand = await lobbyFrist(match.id);
      expect(stand?.frist).toEqual(an ? fixDeadline(match.startsAt) : lobbyDeadline(match.startsAt, match.createdAt));
      expect(stand?.beitrittEndet).toBe(an);
      await cancelUnderfilledLobbies(new Date(stand!.frist.getTime() - MINUTE));
      expect((await reloadMatch(match.id)).status).toBe("lobby");
      await cancelUnderfilledLobbies(new Date(stand!.frist.getTime() + MINUTE));
      expect((await reloadMatch(match.id)).status).toBe("cancelled");
      expect(await lobbyFrist(match.id)).toBeNull(); // abgesagt: keine Frist mehr
    });
  }
});

describe("Bezahlung pausiert (Erstnutzer-Test PR1)", () => {
  it("Zahlungen AN, Kartenzahlung pausiert: die Frist bleibt sichtbar (gleich wie ohne Pause)", async () => {
    await zahlungen(true);
    const g = await makeMatch({ hoursAhead: 120, priceCents: 8000, costCents: 8000 });
    const vorher = await lobbyFrist(g.match.id);
    expect(vorher).not.toBeNull();
    await setSetting(null, "card_payments_enabled", false);
    const pausiert = await lobbyFrist(g.match.id);
    expect(pausiert?.frist).toEqual(vorher?.frist);
    expect(pausiert?.art).toBe(vorher?.art);
  });
});

describe("zu wenige Spieler in der Lobby", () => {
  it("eigener Grund „Erst X von Y Spielern“, die Aktion nennt denselben Text", async () => {
    await zahlungen(false);
    const g = await makeMatch({ hoursAhead: 72, priceCents: 0, costCents: 0 });
    const { sperre } = await bestaetigungsStand(g.match.id, g.home.id);
    expect(sperre?.code).toBe("zuwenig");
    expect(sperre?.text).toMatch(/^Erst 1 von (\d+) Spielern in der Lobby: Es müssen mindestens \1 Spieler deines Teams da sein\.$/);
    await expect(finalConfirm(g.adminA.id, g.match.id)).rejects.toThrow(sperre!.text);
  });
});

describe("offene Hallenanfrage (Vertrag 011 AC-10)", () => {
  async function hallenphase(status: "pending" | "unmanaged") {
    await zahlungen(true);
    const g = await makeMatch({ hoursAhead: 120, priceCents: 8000, costCents: 8000 });
    await db.update(matches).set({ vetoStatus: "halls" }).where(eq(matches.id, g.match.id));
    const [halle] = await db.insert(venues).values({ name: `E2E Fristhalle ${status} ${Math.random().toString(36).slice(2, 8)}`, city: "Essen" }).returning();
    await db.insert(matchHallRequests).values({ matchId: g.match.id, venueId: halle.id, position: 0, status });
    return reloadMatch(g.match.id);
  }

  it("ohne Zusage: die Lobby nennt die Frist, und der Job sagt genau dann ab", async () => {
    const match = await hallenphase("pending");
    const stand = await lobbyFrist(match.id);
    expect(stand).toEqual({ art: "halle", frist: fixDeadline(match.startsAt), beitrittEndet: false, austrittBis: null });
    await cancelUnderfilledLobbies(new Date(stand!.frist.getTime() - MINUTE));
    expect((await reloadMatch(match.id)).status).toBe("lobby");
    await cancelUnderfilledLobbies(new Date(stand!.frist.getTime() + MINUTE));
    expect((await reloadMatch(match.id)).status).toBe("cancelled");
  });

  it("mit einer Halle ohne Zugang im Rennen: keine Frist, keine Absage", async () => {
    const match = await hallenphase("unmanaged");
    expect(await lobbyFrist(match.id)).toBeNull();
    await cancelUnderfilledLobbies(new Date(fixDeadline(match.startsAt).getTime() + MINUTE));
    expect((await reloadMatch(match.id)).status).toBe("lobby");
  });
});
