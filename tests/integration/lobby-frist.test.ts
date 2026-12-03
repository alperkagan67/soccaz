import { afterAll, describe, expect, it } from "vitest";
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
