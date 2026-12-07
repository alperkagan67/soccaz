import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants } from "@/db/schema";
import { bereitStand, setReady } from "@/server/lobby";
import { setSetting } from "@/server/settings";
import { BEZAHLUNG_NICHT_MOEGLICH } from "@/server/wallet";
import { LOBBY_PAUSE_TEXT } from "@/lib/lobby-pause";
import { addPlayer, cleanup, makeMatch } from "./helpers";

const frei = { grund: null, karteFehlt: false };

// Backlog 363: die Anzeige (bereitStand) und die Aktion (setReady) entscheiden gleich.
beforeEach(async () => {
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", false); // Pause der Kartenzahlung
});
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

async function spieler(priceCents: number) {
  const m = await makeMatch({ hoursAhead: 72, priceCents, costCents: priceCents });
  const p = await addPlayer(m.match.id, m.home.id);
  return { m, p };
}

describe("Sperre für „Bereit“", () => {
  it("Pause mit Preis: Grund mit der Meldung der Aktion; die Aktion lehnt ab", async () => {
    const { m, p } = await spieler(8000);
    expect(await bereitStand(m.match.id, p.id)).toEqual({ grund: LOBBY_PAUSE_TEXT, code: "bezahlung", karteFehlt: false });
    await expect(setReady(p.id, m.match.id, true)).rejects.toThrow(LOBBY_PAUSE_TEXT);
    await expect(setReady(p.id, m.match.id, false)).resolves.not.toThrow(); // Zurücknehmen bleibt möglich
  });
  it("Preis 0 sperrt nicht", async () => {
    const { m, p } = await spieler(0);
    expect(await bereitStand(m.match.id, p.id)).toEqual(frei);
    await expect(setReady(p.id, m.match.id, true)).resolves.not.toThrow();
  });
  it("Zahlungen AUS sperrt nicht", async () => {
    await setSetting(null, "payments_enabled", false);
    const { m, p } = await spieler(8000);
    expect(await bereitStand(m.match.id, p.id)).toEqual(frei);
    await expect(setReady(p.id, m.match.id, true)).resolves.not.toThrow();
  });
  it("Altgeld auf dem eigenen Platz: keine Sperre, die Aktion geht", async () => {
    const { m, p } = await spieler(8000);
    await db.update(matchParticipants).set({ paidCents: 800 }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, p.id)));
    expect(await bereitStand(m.match.id, p.id)).toEqual(frei);
    await expect(setReady(p.id, m.match.id, true)).resolves.not.toThrow();
  });
  it("Altgeld nur bei jemand anderem: der eigene Platz bleibt gesperrt (die Seite richtet sich nicht nach dem Spiel, sondern nach dem Platz)", async () => {
    const { m, p } = await spieler(8000);
    await db.update(matchParticipants).set({ paidCents: 800 }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, m.adminA.id)));
    expect((await bereitStand(m.match.id, p.id)).grund).toBe(BEZAHLUNG_NICHT_MOEGLICH);
    await expect(setReady(p.id, m.match.id, true)).rejects.toThrow(BEZAHLUNG_NICHT_MOEGLICH);
  });
  it("Kartenmodell ohne Karte: karteFehlt wie die Aktion; bei Preis 0 weder Sperre noch Kartenpflicht", async () => {
    await setSetting(null, "card_payments_enabled", true);
    const teuer = await spieler(8000);
    expect(await bereitStand(teuer.m.match.id, teuer.p.id)).toEqual({ grund: null, karteFehlt: true });
    await expect(setReady(teuer.p.id, teuer.m.match.id, true)).rejects.toThrow(/Karte/);
    const gratis = await spieler(0);
    expect(await bereitStand(gratis.m.match.id, gratis.p.id)).toEqual(frei);
    await expect(setReady(gratis.p.id, gratis.m.match.id, true)).resolves.not.toThrow();
  });
});
