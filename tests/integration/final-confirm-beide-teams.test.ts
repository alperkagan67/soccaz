import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, notifications } from "@/db/schema";
import { finalConfirm, setReady } from "@/server/lobby";
import { setSetting } from "@/server/settings";
import { addPlayer, cleanup, makeMatch } from "./helpers";

// Härtung Backlog 587: Mit der zweiten Bestätigung steht ein Spiel nur, wenn in diesem Moment BEIDE Teams komplett sind.
beforeAll(async () => {
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", true);
});
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

const setCard = (matchId: string, userId: string, cardStatus: "card_ready" | "none") =>
  db.update(matchParticipants).set({ cardStatus }).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId)));

/** Beide Teams je 5 bereit; `mitKarte` entscheidet, wer eine Karte hat. */
async function game(priceCents: number, mitKarte: "alle" | "keine") {
  const m = await makeMatch({ hoursAhead: 72, priceCents, costCents: priceCents });
  const home = [m.adminA];
  const away = [m.adminB];
  while (home.length < 5) home.push(await addPlayer(m.match.id, m.home.id));
  while (away.length < 5) away.push(await addPlayer(m.match.id, m.away.id));
  for (const p of [...home, ...away]) {
    if (mitKarte === "alle") await setCard(m.match.id, p.id, "card_ready");
    await setReady(p.id, m.match.id, true);
  }
  return { ...m, homePlayers: home, awayPlayers: away };
}

const stand = async (matchId: string) => (await db.select().from(matches).where(eq(matches.id, matchId)))[0];
const meldungen = async (matchId: string, userId: string) =>
  (await db.select().from(notifications).where(eq(notifications.userId, userId))).filter((n) => n.url?.startsWith(`/lobby/${matchId}`));
const endgueltig = async (matchId: string, userId: string) => (await meldungen(matchId, userId)).filter((n) => n.title === "Spiel steht endgültig").length;

describe("Zweite Bestätigung prüft beide Teams (Backlog 587)", () => {
  it("Preis kommt zwischen den Bestätigungen dazu: kein Fixieren, keine Endgültig-Meldung, die erste Bestätigung gilt nicht mehr und ihr Captain erfährt es", async () => {
    const g = await game(0, "keine");
    await finalConfirm(g.adminA.id, g.match.id);
    expect((await stand(g.match.id)).homeFinalAt).not.toBeNull();
    // Der Preis ändert sich ohne Lobby-Aktion: das erste Team hat keine Karten, das zweite legt sie vorher an
    await db.update(matches).set({ priceCents: 8000, costCents: 8000 }).where(eq(matches.id, g.match.id));
    for (const p of g.awayPlayers) await setCard(g.match.id, p.id, "card_ready");
    const vorher = (await meldungen(g.match.id, g.adminA.id)).length;

    await finalConfirm(g.adminB.id, g.match.id);

    const s = await stand(g.match.id);
    expect(s.finalShareCents).toBeNull();
    expect(s.homeFinalAt).toBeNull();
    expect(s.awayFinalAt).not.toBeNull();
    expect(await endgueltig(g.match.id, g.adminA.id)).toBe(0);
    expect(await endgueltig(g.match.id, g.adminB.id)).toBe(0);
    const neu = (await meldungen(g.match.id, g.adminA.id)).slice(vorher);
    expect(neu.map((n) => n.title)).toContain("Bitte bestätigt noch einmal");
  });

  it("Ein Platz im ersten Team verliert ohne Lobby-Aktion die Karte: ebenso; nach erneuter Bestätigung steht das Spiel", async () => {
    const g = await game(8000, "alle");
    await finalConfirm(g.adminA.id, g.match.id);
    await setCard(g.match.id, g.homePlayers[1].id, "none");

    await finalConfirm(g.adminB.id, g.match.id);
    let s = await stand(g.match.id);
    expect([s.finalShareCents, s.homeFinalAt]).toEqual([null, null]);
    expect(await endgueltig(g.match.id, g.adminA.id)).toBe(0);

    await setCard(g.match.id, g.homePlayers[1].id, "card_ready");
    await finalConfirm(g.adminA.id, g.match.id);
    s = await stand(g.match.id);
    expect(s.homeFinalAt).not.toBeNull();
    expect(s.awayFinalAt).not.toBeNull();
    expect(s.finalShareCents).not.toBeNull();
    expect(await endgueltig(g.match.id, g.adminB.id)).toBe(1);
  });

  it("Beide Teams komplett: wie bisher fixiert und gemeldet", async () => {
    const g = await game(8000, "alle");
    await finalConfirm(g.adminA.id, g.match.id);
    await finalConfirm(g.adminB.id, g.match.id);
    expect((await stand(g.match.id)).finalShareCents).not.toBeNull();
    expect(await endgueltig(g.match.id, g.adminA.id)).toBe(1);
  });
});
