import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { matches, matchParticipants, notifications, paymentCharges } from "@/db/schema";
import { bookingJobs, priceRules, venues } from "@/db/schema-finance";
import { matchVetoHalls } from "@/db/schema-matchmaking";
import { updateBookingJob } from "@/server/booking";
import { finalConfirm } from "@/server/lobby";
import { mitPreisPruefung, PREIS_MITTEILUNG } from "@/server/preiswechsel";
import { setSetting } from "@/server/settings";
import { banHall } from "@/server/veto";
import { ensurePrice } from "@/server/wallet";
import { addPlayer, cleanup, makeMatch, makeUser, reloadMatch } from "./helpers";

// Härtung Backlog 590/591: steigt der angezeigte Preis durch einen Hallenwechsel, gelten „Bereit“ und die Bestätigungen nicht mehr.

const DAUER = 84; // eigene Spieldauer: die Testregeln treffen keine anderen Spiele
const regeln: string[] = [];
const hallen: string[] = [];
let teuer = "";
let gleich = "";
let billig = "";
let admin = "";

async function halle(priceCents: number) {
  const [v] = await db.insert(venues).values({ name: `E2E Preiswechsel ${Date.now()}-${hallen.length}`, city: "Essen", active: true }).returning();
  hallen.push(v.id);
  const [r] = await db.insert(priceRules).values({ venueId: v.id, durationMin: DAUER, priceCents, costCents: priceCents }).returning();
  regeln.push(r.id);
  return v.id;
}

beforeAll(async () => {
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", true);
  const [standard] = await db.insert(priceRules).values({ venueId: null, durationMin: DAUER, priceCents: 2000, costCents: 2000 }).returning();
  regeln.push(standard.id);
  teuer = await halle(6000);
  gleich = await halle(2000);
  billig = await halle(0);
  admin = (await makeUser("pwadm", "admin")).id;
});
afterAll(async () => {
  await setSetting(null, "payments_enabled", false);
  await setSetting(null, "card_payments_enabled", false);
  await db.delete(priceRules).where(inArray(priceRules.id, regeln));
  await cleanup();
  await db.delete(venues).where(inArray(venues.id, hallen));
});

/** Spiel ohne gespeicherten Preis, volle Teams, alle bereit, Heimteam bestätigt. */
async function spiel(opts: { price?: number | null } = {}) {
  const m = await makeMatch({ hoursAhead: 72, durationMin: DAUER, priceCents: opts.price ?? null, costCents: opts.price ?? null });
  for (let i = 0; i < 10; i++) /* dazu die zwei Captains aus makeMatch */ await addPlayer(m.match.id, i % 2 === 0 ? m.home.id : m.away.id);
  await db.update(matchParticipants).set({ readyAt: new Date(), cardStatus: "card_ready" }).where(eq(matchParticipants.matchId, m.match.id));
  await db.update(matches).set({ status: "confirmed", homeFinalAt: new Date() }).where(eq(matches.id, m.match.id));
  return m;
}
async function stand(matchId: string) {
  const m = await reloadMatch(matchId);
  const bereit = await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), isNotNull(matchParticipants.readyAt)));
  const meldungen = await db.select().from(notifications).where(and(eq(notifications.url, `/lobby/${matchId}`), eq(notifications.title, PREIS_MITTEILUNG.title)));
  return { bereit: bereit.length, heim: Boolean(m.homeFinalAt), status: m.status, meldungen: meldungen.length };
}
const UNVERAENDERT = { bereit: 12, heim: true, status: "confirmed", meldungen: 0 };

async function buche(matchId: string, venueId: string) {
  const [job] = await db.insert(bookingJobs).values({ matchId }).returning();
  await updateBookingJob(admin, job.id, { status: "in_progress", venueId });
  await updateBookingJob(admin, job.id, { status: "booked" });
}

describe("Hallenwechsel beim Buchen", () => {
  it("Preis steigt: Bereit und Bestätigung zurückgesetzt, Mitteilung ohne Betrag an alle", async () => {
    const m = await spiel();
    await buche(m.match.id, teuer);
    const s = await stand(m.match.id);
    expect(s).toMatchObject({ bereit: 0, heim: false, status: "lobby" });
    expect(s.meldungen).toBeGreaterThanOrEqual(12);
    const [n] = await db.select().from(notifications).where(and(eq(notifications.url, `/lobby/${m.match.id}`), eq(notifications.title, PREIS_MITTEILUNG.title)));
    expect({ title: n.title, body: n.body }).toEqual(PREIS_MITTEILUNG);
    expect(`${PREIS_MITTEILUNG.title} ${PREIS_MITTEILUNG.body}`).not.toMatch(/€|EUR|\d+,\d{2}/);
  });

  it("Preis gleich oder niedriger: unverändert", async () => {
    for (const h of [gleich, billig]) {
      const m = await spiel();
      await buche(m.match.id, h);
      expect(await stand(m.match.id)).toEqual(UNVERAENDERT);
    }
  });

  it("von 0 auf einen Preis zählt als gestiegen", async () => {
    const m = await spiel();
    await db.update(matches).set({ venueId: billig }).where(eq(matches.id, m.match.id));
    await buche(m.match.id, teuer);
    expect(await stand(m.match.id)).toMatchObject({ bereit: 0, heim: false });
  });

  it("gespeicherter Preis, abgerechnet, fixierter Anteil, Altgeld oder Abbuchungszeile: nichts zurückgesetzt, eine Logzeile ohne Personendaten", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const faelle: Record<string, (m: Awaited<ReturnType<typeof spiel>>) => Promise<unknown>> = {
      gespeichert: (m) => db.update(matches).set({ priceCents: 2000, costCents: 2000 }).where(eq(matches.id, m.match.id)),
      abgerechnet: (m) => db.update(matches).set({ settledAt: new Date() }).where(eq(matches.id, m.match.id)),
      fixiert: (m) => db.update(matches).set({ finalShareCents: 200 }).where(eq(matches.id, m.match.id)),
      altgeld: (m) => db.update(matchParticipants).set({ paidCents: 100 }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, m.adminA.id))),
      abbuchung: (m) => db.insert(paymentCharges).values({ matchId: m.match.id, userId: m.adminA.id, amountCents: 200, idempotencyKey: `pw:${m.match.id}` }),
    };
    for (const [name, vorbereiten] of Object.entries(faelle)) {
      const m = await spiel();
      await vorbereiten(m);
      log.mockClear();
      // der Wechsel hebt den Preis wirklich an (auch den gespeicherten, wie am Ende eines Vetos): erst so erreicht jeder Fall die Prüfung
      await db.transaction((tx) => mitPreisPruefung(tx, m.match.id, null, () => tx.update(matches).set({ venueId: teuer, ...(name === "gespeichert" ? { priceCents: 6000 } : {}) }).where(eq(matches.id, m.match.id))));
      expect(await stand(m.match.id), name).toEqual(UNVERAENDERT);
      expect(log.mock.calls.map((c) => String(c[0])), name).toEqual([expect.stringContaining("nicht zurückgesetzt")]);
      expect(log.mock.calls[0].slice(1), name).toEqual([m.match.id]);
    }
    log.mockRestore();
  });

  it("Kartenpause (Zahlungen AN, Karte AUS): zurückgesetzt mit Mitteilung wie im Normalfall", async () => {
    const m = await spiel();
    await setSetting(null, "card_payments_enabled", false);
    try {
      await buche(m.match.id, teuer);
    } finally {
      await setSetting(null, "card_payments_enabled", true);
    }
    const s = await stand(m.match.id);
    expect(s).toMatchObject({ bereit: 0, heim: false, status: "lobby" });
    expect(s.meldungen).toBeGreaterThanOrEqual(12);
  });

  it("Zahlungen AUS und Altmodell: nichts zurückgesetzt, keine Mitteilung", async () => {
    const lagen: [string, boolean, boolean, boolean][] = [
      ["Zahlungen AUS", false, true, false],
      ["Altmodell", true, true, true],
    ];
    try {
      for (const [name, zahlungen, karte, altmodell] of lagen) {
        const m = await spiel();
        if (altmodell) await db.update(matches).set({ legacyShareModel: true }).where(eq(matches.id, m.match.id));
        await setSetting(null, "payments_enabled", zahlungen);
        await setSetting(null, "card_payments_enabled", karte);
        await buche(m.match.id, teuer);
        expect(await stand(m.match.id), name).toEqual(UNVERAENDERT);
      }
    } finally {
      await setSetting(null, "payments_enabled", true);
      await setSetting(null, "card_payments_enabled", true);
    }
  });

  it("Wettlauf: die zweite Bestätigung während des Wechsels wartet und scheitert dann; nichts wird zum neuen Preis zugesagt", async () => {
    const m = await spiel();
    let weiter!: () => void;
    const sperre = new Promise<void>((r) => (weiter = r));
    let drin!: () => void;
    const imWechsel = new Promise<void>((r) => (drin = r));
    const wechsel = db.transaction((tx) =>
      mitPreisPruefung(tx, m.match.id, null, async () => {
        drin();
        await sperre;
        await tx.update(matches).set({ venueId: teuer }).where(eq(matches.id, m.match.id));
      }),
    );
    await imWechsel;
    let fertig = false;
    const zweite = finalConfirm(m.adminB.id, m.match.id).then(() => "bestätigt", (e: Error) => e.message).finally(() => (fertig = true));
    await new Promise((r) => setTimeout(r, 400));
    expect(fertig, "die Bestätigung wartet auf die Zeilensperre").toBe(false);
    weiter();
    await wechsel;
    expect(await zweite).not.toBe("bestätigt");
    const nach = await reloadMatch(m.match.id);
    expect(nach).toMatchObject({ homeFinalAt: null, awayFinalAt: null, finalShareCents: null, priceCents: null });
    expect(await db.select().from(paymentCharges).where(eq(paymentCharges.matchId, m.match.id))).toHaveLength(0);
  });
});

describe("Ende des Vetos", () => {
  it("die gewählte Halle ist teurer: Bereit zurückgesetzt", async () => {
    const m = await spiel();
    await db.update(matches).set({ status: "lobby", homeFinalAt: null, vetoStatus: "running", vetoTurnTeamId: m.home.id, vetoTurnDeadline: new Date(Date.now() + 3_600_000) }).where(eq(matches.id, m.match.id));
    await db.insert(matchVetoHalls).values([{ matchId: m.match.id, venueId: teuer, position: 0 }, { matchId: m.match.id, venueId: gleich, position: 1 }]);
    await banHall(m.adminA.id, m.match.id, gleich);
    expect(await reloadMatch(m.match.id)).toMatchObject({ priceCents: 6000, status: "lobby" });
    expect((await stand(m.match.id)).bereit).toBe(0);
  });
});

describe("591: ensurePrice", () => {
  it("behält einen gespeicherten Preis und trägt nur den Kostenwert nach", async () => {
    const m = await makeMatch({ hoursAhead: 72, durationMin: DAUER, priceCents: 0, costCents: null });
    const r = await db.transaction(async (tx) => ensurePrice(tx, await reloadMatch(m.match.id)));
    expect(r).toMatchObject({ priceCents: 0, costCents: 2000 });
    expect(await reloadMatch(m.match.id)).toMatchObject({ priceCents: 0, costCents: 2000 });
  });
});
