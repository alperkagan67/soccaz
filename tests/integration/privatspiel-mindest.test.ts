import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, paymentCharges } from "@/db/schema";
import { ledgerEntries } from "@/db/schema-finance";
import { finalConfirm, randomSplit, setReady } from "@/server/lobby";
import { joinPrivateGame } from "@/server/privategame";
import { altesPrivatspiel as createPrivateGame } from "./helpers-privat-alt";
import { setSetting } from "@/server/settings";
import { cleanup, makeUser, reloadMatch } from "./helpers";

// Fix: Mindestzahl bereiter Spieler je Team ist das Spielformat (mindestJeTeam = min(4, maxPlayers / 2)). Vorher verlangte teamComplete immer 4 je Team:
// Privatspiele mit 4 oder 6 Spielern waren nie bestätigbar. Die Zahlungs- und Bereitprüfung bleibt unverändert (hier: Geld bindet erst an "bestätigt").
beforeAll(async () => {
  await setSetting(null, "payments_enabled", false);
  await setSetting(null, "min_paid_players", 8);
});
afterAll(cleanup);

const days = (n: number) => new Date(Date.now() + n * 86_400_000);
const base = { city: "Essen", venueText: "Soccerhalle Test", startsAt: days(4), durationMin: 60 };

/** Privatspiel mit `maxPlayers` Plätzen, alle Plätze belegt (Veranstalter plus Beitretende) und gleichmäßig auf die Teams verteilt. */
async function volleSpiel(maxPlayers: number, rentCents = 0) {
  const organizer = await makeUser("pmo");
  const { match, token } = await createPrivateGame(organizer.id, { ...base, maxPlayers, rentCents });
  const players = [organizer];
  for (let i = 1; i < maxPlayers; i++) {
    const p = await makeUser("pmp");
    await joinPrivateGame(p.id, token);
    players.push(p);
  }
  await randomSplit(organizer.id, match.id);
  return { organizer, match, players };
}

describe("Mindestzahl je Team nach Spielformat", () => {
  for (const [maxPlayers, mindest] of [[4, 2], [6, 3], [8, 4], [10, 4]] as const) {
    it(`${maxPlayers} Spieler (${maxPlayers / 2} je Team): alle bereit, das Spiel ist bestätigt, der Veranstalter bestätigt beide Teams (Mindest ${mindest})`, async () => {
      const { organizer, match, players } = await volleSpiel(maxPlayers);
      for (const p of players) await setReady(p.id, match.id, true);
      expect((await reloadMatch(match.id)).status).toBe("confirmed");
      await finalConfirm(organizer.id, match.id);
      const m = await reloadMatch(match.id);
      expect(m.homeFinalAt).not.toBeNull();
      expect(m.awayFinalAt).not.toBeNull();
    });

    it(`${maxPlayers} Spieler: fehlt in einem Team ein bereiter Spieler unter ${mindest}, bleibt es unbestätigt und die Meldung nennt ${mindest}`, async () => {
      const { organizer, match, players } = await volleSpiel(maxPlayers);
      const parts = await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, match.id));
      const heim = parts.filter((p) => p.teamId === match.homeTeamId).map((p) => p.userId);
      const heimBereit = new Set(heim.slice(0, mindest - 1)); // Heim-Team: einer zu wenig bereit, Gast-Team: alle
      for (const p of players) if (!heim.includes(p.id) || heimBereit.has(p.id)) await setReady(p.id, match.id, true);
      expect((await reloadMatch(match.id)).status).toBe("lobby");
      await expect(finalConfirm(organizer.id, match.id)).rejects.toThrow(new RegExp(`mindestens ${mindest} Spieler`));
      const m = await reloadMatch(match.id);
      expect(m.homeFinalAt).toBeNull();
      expect(m.awayFinalAt).toBeNull();
    });
  }
});

describe("Zahlungs- und Bereitprüfung bleibt unverändert (Geld bindet erst an 'bestätigt')", () => {
  it("kostenpflichtig, Zahlungen AN: ohne Bezahlung/Karte keine Bestätigung, keine Abbuchung, keine Buchung (6 Spieler, Mindest 3)", async () => {
    await setSetting(null, "payments_enabled", true);
    try {
      const { organizer, match, players } = await volleSpiel(6, 12_000);
      for (const p of players) await setReady(p.id, match.id, true).catch(() => undefined); // ohne Zahlung nicht möglich: darf scheitern
      await expect(finalConfirm(organizer.id, match.id)).rejects.toThrow();
      const m = await reloadMatch(match.id);
      expect(m.homeFinalAt).toBeNull();
      expect(m.awayFinalAt).toBeNull();
      expect(await db.select().from(paymentCharges).where(eq(paymentCharges.matchId, match.id))).toHaveLength(0);
      expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, match.id))).toHaveLength(0);
    } finally {
      await setSetting(null, "payments_enabled", false);
    }
  });

  it("kostenpflichtig, Zahlungen AUS: Teams unter der Mindestzahl bereit bleiben unbestätigt, es entsteht kein Geld (8 Spieler, Mindest 4)", async () => {
    const { organizer, match, players } = await volleSpiel(8, 12_000);
    // nur 3 von 4 je Team bereit: der erste jedes Teams bleibt offen
    const parts = await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, match.id));
    const offen = new Set<string>();
    for (const teamId of [match.homeTeamId, match.awayTeamId]) offen.add(parts.find((p) => p.teamId === teamId)!.userId);
    for (const p of players) if (!offen.has(p.id)) await setReady(p.id, match.id, true);
    expect((await reloadMatch(match.id)).status).toBe("lobby");
    await expect(finalConfirm(organizer.id, match.id)).rejects.toThrow(/mindestens 4 Spieler/);
    expect(await db.select().from(paymentCharges).where(eq(paymentCharges.matchId, match.id))).toHaveLength(0);
    expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, match.id))).toHaveLength(0);
  });
});
