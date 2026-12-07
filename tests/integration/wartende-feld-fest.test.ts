import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, notifications, paymentCharges, paymentProfiles } from "@/db/schema";
import { finalConfirm, setReady } from "@/server/lobby";
import { runChargesIfDue } from "@/server/payments/charge-trigger";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { runSubstitutes } from "@/server/payments/substitute";
import { resumeUntil, windowEndAfterResume } from "@/server/pause-resume";
import { resumeCycle } from "./pause-helpers";
import { drainBackgroundCharges } from "@/server/payments/charge-trigger";
import { cardPaymentsEnabled, paymentsEnabled, setSetting } from "@/server/settings";
import { addPlayer, cleanup, makeMatch, reloadMatch } from "./helpers";

// Warteliste-Umbau B (Nutzerentscheid 04.12.): Mit der Abbuchung steht das Feld fest. Wer wartet, rückt nicht nach (auch nicht, wenn eine Abbuchung scheitert), bekommt einmal
// „Das Feld steht fest“ (Typ lobby.field) und braucht keine Karte. Scheitert eine Abbuchung und läuft das Fenster ab, wird abgesagt und erstattet.
let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
let provider: FakeProvider;
let vorher = { zahlungen: false, karte: false };
beforeAll(async () => {
  vorher = { zahlungen: await paymentsEnabled(), karte: await cardPaymentsEnabled() };
  await setSetting(null, "payments_enabled", true);
});
beforeEach(async () => {
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
  await setSetting(null, "card_payments_enabled", true);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", vorher.karte);
  await setSetting(null, "payments_enabled", vorher.zahlungen);
  await cleanup();
});

/** Kartenspiel, 10 Eingeteilte mit Karte und bereit, beide Captains bestätigt; dazu `wartende` Personen OHNE Team und OHNE Karte. */
/** ablehnen: die Karte dieses Platzes (Index in `alle`) wird beim Abbuchen wirklich abgelehnt. */
async function spiel(wartende: number, ablehnen?: number) {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 6000, costCents: 6000 });
  const alle = [m.adminA, m.adminB];
  while (alle.length < 10) alle.push(await addPlayer(m.match.id, alle.length % 2 === 0 ? m.home.id : m.away.id));
  for (const p of alle) await db.insert(paymentProfiles).values({ userId: p.id, stripeCustomerId: nid("cus_wfk"), paymentMethodId: nid("pm_wfk") });
  await db.update(matchParticipants).set({ cardStatus: "card_ready" }).where(eq(matchParticipants.matchId, m.match.id));
  for (const p of alle) await setReady(p.id, m.match.id, true);
  const warten = [];
  for (let i = 0; i < wartende; i++) {
    const w = await addPlayer(m.match.id, m.home.id, `wfw${i}`);
    await db.update(matchParticipants).set({ teamId: null, cardStatus: "none", joinedAt: new Date(Date.now() - 3_600_000 + i * 1000) }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, w.id)));
    warten.push(w);
  }
  if (ablehnen !== undefined) provider.setChargeOutcome(alle[ablehnen].id, "declined"); // VOR dem Bestätigen: die Abbuchung startet sofort im Hintergrund
  await finalConfirm(m.adminA.id, m.match.id);
  await finalConfirm(m.adminB.id, m.match.id);
  return { ...m, alle, warten };
}
const abbuchen = async (matchId: string) => {
  const { startsAt } = await reloadMatch(matchId);
  await runChargesIfDue(matchId, new Date(startsAt.getTime() - 48 * 3_600_000 + 60_000));
};
/**
 * Abgelaufenes Fensterende, das in KEINER vorhandenen Karten-Pause liegt (fremde card_switch-Zeilen im audit_log verlängern sonst das Fenster, Karenz nach der Pause: korrektes
 * Produktverhalten, aber nicht Gegenstand dieses Tests). Es wird nichts gelöscht; das Ende rückt notfalls vor den Beginn der Pause.
 */
async function abgelaufenesEnde(vorMs: number) {
  const info = await resumeUntil();
  let ende = new Date(Date.now() + vorMs);
  for (let i = 0; i < 20; i++) {
    const p = info?.pauses.find((x) => ende.getTime() > x.offAt.getTime() && ende.getTime() <= x.onAt.getTime());
    if (!p) return ende;
    ende = new Date(p.offAt.getTime() - 1000);
  }
  throw new Error(`Kein pausenfreies Fensterende gefunden: ${JSON.stringify(info)}`);
}

/**
 * Nach der Abbuchung ist die Zeile des Spielers abgelehnt (spiel(.., 3)): echter Fehlschlag, damit das Spiel nie als gebucht (settledAt) gilt. Früher wurde eine erfolgreiche Zeile
 * nachträglich auf 'failed' gesetzt: war die Hintergrund-Abbuchung schon fertig, war das Spiel abgerechnet und wurde zu Recht nicht abgesagt (Test wackelte). Fensterende in `fensterMs` ab jetzt.
 */
async function abgelehnt(g: Awaited<ReturnType<typeof spiel>>, fensterMs: number) {
  await abbuchen(g.match.id);
  await drainBackgroundCharges();
  const [row] = await db.select().from(paymentCharges).where(and(eq(paymentCharges.matchId, g.match.id), eq(paymentCharges.userId, g.alle[3].id)));
  expect(row.status, "die Abbuchung wurde abgelehnt").toBe("failed");
  expect((await reloadMatch(g.match.id)).settledAt, "ein Spiel mit offener Zahlung ist nicht abgerechnet").toBeNull();
  await db.update(paymentCharges).set({ graceUntil: fensterMs < 0 ? await abgelaufenesEnde(fensterMs) : new Date(Date.now() + fensterMs) }).where(eq(paymentCharges.id, row.id));
  return row;
}
const feldMeldungen = (userId: string) => db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "lobby.field")));
const platz = async (matchId: string, userId: string) => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId))))[0];

describe("Wartende: das Feld steht mit der Abbuchung fest", () => {
  it("die Abbuchung schickt jedem Wartenden genau einmal „Das Feld steht fest“ (ohne Namen und Grund), den Eingeteilten nicht; ein zweiter Lauf schickt nichts mehr", async () => {
    const g = await spiel(2);
    for (const w of g.warten) expect(await feldMeldungen(w.id)).toHaveLength(0); // vorher nichts
    await abbuchen(g.match.id);
    for (const w of g.warten) {
      const n = await feldMeldungen(w.id);
      expect(n, w.id).toHaveLength(1);
      expect(n[0].title).toBe("Das Feld steht fest");
      expect(n[0].url).toBe(`/lobby/${g.match.id}`);
      expect(n[0].body).not.toMatch(/card_declined|abgelehnt|fehlgeschlagen/i);
    }
    for (const p of g.alle) expect(await feldMeldungen(p.id)).toHaveLength(0);
    await abbuchen(g.match.id);
    for (const w of g.warten) expect(await feldMeldungen(w.id)).toHaveLength(1);
    expect(await db.select().from(paymentCharges).where(eq(paymentCharges.matchId, g.match.id))).toHaveLength(10); // niemand von der Warteliste wird abgebucht
    for (const w of g.warten) expect(await db.select().from(paymentCharges).where(and(eq(paymentCharges.matchId, g.match.id), eq(paymentCharges.userId, w.id)))).toHaveLength(0);
  });

  it("Gegenprobe: ohne Wartende gibt es keine Mitteilung dieses Typs", async () => {
    const g = await spiel(0);
    await abbuchen(g.match.id);
    for (const p of g.alle) expect(await feldMeldungen(p.id)).toHaveLength(0);
  });

  it("scheitert eine Abbuchung und das Fenster läuft ab: der Wartende rückt NICHT nach, das Spiel wird abgesagt", async () => {
    const g = await spiel(1, 3);
    const fail = await abgelehnt(g, -60_000); // Fenster ist abgelaufen
    const res = await runSubstitutes({ matchId: g.match.id });
    expect(res).toMatchObject({ released: 0, filled: 0 });
    expect((await platz(g.match.id, g.warten[0].id)).teamId).toBeNull();
    expect(await db.select().from(paymentCharges).where(and(eq(paymentCharges.matchId, g.match.id), eq(paymentCharges.userId, g.warten[0].id)))).toHaveLength(0);
    expect((await db.select().from(matches).where(eq(matches.id, g.match.id)))[0].cancelRequestedAt).not.toBeNull();
  });

  it("auch mit einer fremden Pause über der Gegenwart im audit_log bleibt der Test eindeutig: das Fensterende liegt davor und es wird abgesagt", async () => {
    await resumeCycle(new Date(Date.now() + 3_600_000), new Date(Date.now() - 3_600_000));
    const g = await spiel(1, 3);
    const fail = await abgelehnt(g, -60_000);
    const info = await resumeUntil();
    const [m] = await db.select().from(matches).where(eq(matches.id, g.match.id));
    const [zeile] = await db.select().from(paymentCharges).where(eq(paymentCharges.id, fail.id));
    expect(windowEndAfterResume(zeile.graceUntil, m.startsAt, info)!.getTime(), "Fensterende liegt trotz Pause in der Vergangenheit").toBeLessThanOrEqual(Date.now());
    await runSubstitutes({ matchId: g.match.id });
    expect((await db.select().from(matches).where(eq(matches.id, g.match.id)))[0].cancelRequestedAt).not.toBeNull();
  });

  it("solange das Fenster läuft: keine Absage und kein Nachrücken", async () => {
    const g = await spiel(1, 3);
    await abgelehnt(g, 3_600_000); // Fenster läuft noch eine Stunde
    await runSubstitutes({ matchId: g.match.id });
    expect((await platz(g.match.id, g.warten[0].id)).teamId).toBeNull();
    expect((await db.select().from(matches).where(eq(matches.id, g.match.id)))[0].cancelRequestedAt).toBeNull();
  });
});
