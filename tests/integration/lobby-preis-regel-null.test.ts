import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { matches, matchParticipants } from "@/db/schema";
import { priceRules, venues } from "@/db/schema-finance";
import { bereitSperre, getLobby, joinLobby, setReady, teamComplete, teamSperre } from "@/server/lobby";
import { createPrivateGame } from "@/server/privategame";
import { setSetting } from "@/server/settings";
import { cleanup, makeMatch, makeUser } from "./helpers";
import { makeVollesTeam } from "./helpers-team";

// Backlog 541/559: ist am Spiel noch kein Preis gespeichert und ergibt die Preisregel 0, verlangt der Server weder Karte noch Bezahlung (die Seite zeigt „kostenlos“).
// Frei ist nur, was auch beim Fixieren 0 bleibt: kostet die Halle des Spiels laut eigener Regel etwas, bleibt die Pflicht.

// Eigene Spieldauern, damit die Testregeln keine anderen Spiele treffen
const DAUER_NULL = 77;
const DAUER_PREIS = 78;
const DAUER_HALLE = 79;
const DAUER_OHNE_REGEL = 80;
const DAUER_HALLE_TEUER = 81;
const DAUER_HALLE_FREI = 82;
const DAUER_NUR_HALLE = 83;
const DAUER_HALLENWAHL = 76;
const regeln: string[] = [];
const hallen: string[] = [];

async function regel(durationMin: number, priceCents: number, venueId: string | null = null) {
  const [r] = await db.insert(priceRules).values({ durationMin, priceCents, costCents: priceCents, venueId }).returning();
  regeln.push(r.id);
}
const schalter = async (zahlungen: boolean, karte: boolean) => {
  await setSetting(null, "payments_enabled", zahlungen);
  await setSetting(null, "card_payments_enabled", karte);
};
afterAll(async () => {
  await schalter(false, false);
  if (regeln.length) await db.delete(priceRules).where(inArray(priceRules.id, regeln));
  await cleanup();
  if (hallen.length) await db.delete(venues).where(inArray(venues.id, hallen));
});

/** Privatspiel mit vollem Heimteam in der Lobby, alle bereit, ohne Karte und ohne Zahlung; am Spiel ist kein Preis gespeichert. */
async function spiel(durationMin: number, venueId: string | null = null) {
  const cap = await makeUser("prn");
  const { team, weitere } = await makeVollesTeam(cap.id, "Heim", 4);
  const { match } = await createPrivateGame(cap.id, { city: "Essen", venueText: "E2E Regelhalle", startsAt: new Date(Date.now() + 4 * 86_400_000), durationMin: 60, rentCents: 0, teamId: team.id });
  for (const u of [cap, ...weitere]) await joinLobby(u.id, match.id).catch((e: Error) => { if (!/schon|bereits/i.test(e.message)) throw e; });
  await db.update(matchParticipants).set({ readyAt: new Date() }).where(eq(matchParticipants.matchId, match.id));
  const [row] = await db.update(matches).set({ priceCents: null, costCents: null, durationMin, venueId }).where(eq(matches.id, match.id)).returning();
  return { row, userId: cap.id, teamId: team.id };
}
const ohneAlles = { paidCents: 0, cardStatus: null };
const stand = async (s: Awaited<ReturnType<typeof spiel>>) => ({ bereit: (await bereitSperre(db as never, s.row, ohneAlles, s.userId))?.code ?? null, komplett: await teamComplete(db as never, s.row.id, s.teamId) });

describe("Preis aus der Preisregel 0, am Spiel noch nichts gespeichert", () => {
  it("Kartenmodell und Zahlungen ohne Karte: Preisregel 0 verlangt nichts, mit Preis wie bisher", async () => {
    await regel(DAUER_NULL, 0);
    await regel(DAUER_PREIS, 6000);
    const frei = await spiel(DAUER_NULL);
    const teuer = await spiel(DAUER_PREIS);
    for (const [karte, code] of [[true, "karte"], [false, "bezahlung"]] as const) {
      await schalter(true, karte);
      expect(await stand(frei), `frei, Karte ${karte}`).toEqual({ bereit: null, komplett: true });
      expect(await stand(teuer), `teuer, Karte ${karte}`).toEqual({ bereit: code, komplett: false });
    }
  });

  it("die Halle des Spiels kostet laut eigener Regel: Pflicht bleibt, auch wenn die Standardregel 0 ist", async () => {
    const [halle] = await db.insert(venues).values({ name: `E2E Regelhalle ${Date.now()}`, city: "Essen", active: true }).returning();
    hallen.push(halle.id);
    await regel(DAUER_HALLE, 0); // die Standardregel legt der Fall selbst an: sonst liefe er allein auch ohne die Hallen-Bedingung grün
    await regel(DAUER_HALLE, 6000, halle.id);
    const s = await spiel(DAUER_HALLE, halle.id);
    for (const [karte, code] of [[true, "karte"], [false, "bezahlung"]] as const) {
      await schalter(true, karte);
      expect(await stand(s), `Karte ${karte}`).toEqual({ bereit: code, komplett: false });
    }
  });

  it("offen (kein Preis am Spiel, keine Preisregel): nicht kostenlos", async () => {
    const s = await spiel(DAUER_OHNE_REGEL);
    for (const [karte, code] of [[true, "karte"], [false, "bezahlung"]] as const) {
      await schalter(true, karte);
      expect(await stand(s), `Karte ${karte}`).toEqual({ bereit: code, komplett: false });
    }
  });

  it("Teamspiel während der Hallenwahl: Standardregel 0, eine Halle kostet etwas: nie kostenlos, ohne Karte nicht bereit", async () => {
    const [halle] = await db.insert(venues).values({ name: `E2E Wahlhalle ${Date.now()}`, city: "Essen", active: true }).returning();
    hallen.push(halle.id);
    await regel(DAUER_HALLENWAHL, 0);
    await regel(DAUER_HALLENWAHL, 6000, halle.id);
    const m = await makeMatch({ hoursAhead: 72, durationMin: DAUER_HALLENWAHL, priceCents: null, costCents: null });
    const setzen = (werte: Partial<typeof matches.$inferInsert>) => db.update(matches).set(werte).where(eq(matches.id, m.match.id));
    for (const vetoStatus of ["halls", "running"] as const) {
      await setzen({ vetoStatus, venueId: null });
      for (const karte of [true, false]) {
        await schalter(true, karte);
        await expect(setReady(m.adminA.id, m.match.id, true), `${vetoStatus}, Karte ${karte}`).rejects.toThrow("Erst müssen Uhrzeit und Halle feststehen.");
      }
    }
    await db.update(matchParticipants).set({ readyAt: new Date() }).where(eq(matchParticipants.matchId, m.match.id));
    await schalter(true, true);
    expect(await teamComplete(db as never, m.match.id, m.home.id), "nie komplett ohne Karte, solange die Halle offen ist").toBe(false);
    // Halle steht fest und kostet etwas: jetzt gilt die Kartenpflicht
    await setzen({ vetoStatus: "done", venueId: halle.id });
    await expect(setReady(m.adminA.id, m.match.id, true)).rejects.toThrow("Karte");
    // Zahlungen AUS: unverändert, auch während der Hallenwahl
    await setzen({ vetoStatus: "running", venueId: null });
    await schalter(false, false);
    await setReady(m.adminA.id, m.match.id, true);
  });
});

// Backlog 586: Anzeige und Sperren lesen dieselbe Preisregel wie die Fixierung (die der Halle des Spiels vor der Standardregel).
describe("Preis laut Halle des Spiels: Anzeige und Sperren", () => {
  async function halle() {
    const [h] = await db.insert(venues).values({ name: `E2E Regelhalle ${Date.now()}-${hallen.length}`, city: "Essen", active: true }).returning();
    hallen.push(h.id);
    return h.id;
  }
  const angezeigt = async (id: string) => (await getLobby(id))!.payments.priceCents;
  const letzte = async (s: Awaited<ReturnType<typeof spiel>>) => (await teamSperre(db as never, s.row, s.teamId))?.code ?? null;

  it("Halle teurer als Standard 0: angezeigt wird der Hallenpreis, die letzte Bestätigung verlangt, was er verlangt", async () => {
    const h = await halle();
    await regel(DAUER_HALLE_TEUER, 0);
    await regel(DAUER_HALLE_TEUER, 6000, h);
    const s = await spiel(DAUER_HALLE_TEUER, h);
    expect(await angezeigt(s.row.id)).toBe(6000);
    expect((await getLobby(s.row.id))!.match).not.toHaveProperty("venueId"); // bleibt serverseitig
    await schalter(true, false);
    expect(await letzte(s)).toBe("bezahlung");
    await schalter(true, true);
    expect(await letzte(s)).toBe("team"); // ohne Karten nicht komplett
  });

  it("Halle 0 bei teurem Standard: kostenlos in Anzeige, Bereit und Bestätigung", async () => {
    const h = await halle();
    await regel(DAUER_HALLE_FREI, 6000);
    await regel(DAUER_HALLE_FREI, 0, h);
    const s = await spiel(DAUER_HALLE_FREI, h);
    expect(await angezeigt(s.row.id)).toBe(0);
    for (const karte of [true, false]) {
      await schalter(true, karte);
      expect(await stand(s), `Karte ${karte}`).toEqual({ bereit: null, komplett: true });
      expect(await letzte(s), `Karte ${karte}`).toBeNull();
    }
  });

  it("nur eine Hallenregel, keine Standardregel: der Preis ist nicht „offen“", async () => {
    const h = await halle();
    await regel(DAUER_NUR_HALLE, 4000, h);
    const s = await spiel(DAUER_NUR_HALLE, h);
    expect(await angezeigt(s.row.id)).toBe(4000);
    await schalter(true, true);
    expect(await letzte(s)).toBe("team");
  });
});
