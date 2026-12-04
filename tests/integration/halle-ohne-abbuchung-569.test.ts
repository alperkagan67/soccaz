import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, paymentCharges, paymentProfiles } from "@/db/schema";
import { finalConfirm, setReady, setVenue } from "@/server/lobby";
import { runChargesIfDue } from "@/server/payments/charge-trigger";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { setSetting } from "@/server/settings";
import { CHARGES_LOCKED } from "@/server/wallet";
import { addPlayer, cleanup, makeMatch, reloadMatch } from "./helpers";

// Backlog 569, Befund: Ein Spiel OHNE Halle kann Abbuchungszeilen bekommen; danach lässt sich keine Halle mehr eintragen.
// Der Test hält den IST-Zustand fest. Wer eine Sperre einbaut (Bestätigen oder Austragen), passt ihn mit an.
let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

beforeAll(async () => {
  await setSetting(null, "payments_enabled", true);
});
beforeEach(async () => {
  setPaymentProviderForTests(new FakeProvider());
  await setSetting(null, "card_payments_enabled", true);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

/** Kartenspiel mit Preis, je 5 Spieler mit Karte und bereit, noch von keinem Captain bestätigt. */
async function bereitesSpiel(venueText: string | null) {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 6000, costCents: 6000 });
  await db.update(matches).set({ venueText, venueId: null }).where(eq(matches.id, m.match.id));
  const alle = [m.adminA, m.adminB];
  while (alle.length < 10) alle.push(await addPlayer(m.match.id, alle.length % 2 === 0 ? m.home.id : m.away.id));
  for (const p of alle) await db.insert(paymentProfiles).values({ userId: p.id, stripeCustomerId: nid("cus_569"), paymentMethodId: nid("pm_569") });
  await db.update(matchParticipants).set({ cardStatus: "card_ready" }).where(eq(matchParticipants.matchId, m.match.id));
  for (const p of alle) await setReady(p.id, m.match.id, true);
  return m;
}
type Spiel = Awaited<ReturnType<typeof bereitesSpiel>>;

const bestaetigen = async (m: Spiel) => {
  await finalConfirm(m.adminA.id, m.match.id);
  await finalConfirm(m.adminB.id, m.match.id);
};
const abbuchen = async (m: Spiel) => {
  const { startsAt } = await reloadMatch(m.match.id);
  await runChargesIfDue(m.match.id, new Date(startsAt.getTime() - 48 * 3_600_000 + 60_000));
  return db.select().from(paymentCharges).where(eq(paymentCharges.matchId, m.match.id));
};
const halleGesperrt = async (m: Spiel) => {
  await expect(setVenue(m.adminA.id, m.match.id, "Sporthalle Nord")).rejects.toThrow(CHARGES_LOCKED);
  const spiel = await reloadMatch(m.match.id);
  expect([spiel.venueText, spiel.venueId]).toEqual([null, null]);
};

describe("569: Spiel ohne Halle mit Abbuchungen ist erreichbar", () => {
  it("beide Captains bestätigen ohne Halle, die Abbuchung läuft, die Halle ist danach nicht mehr eintragbar", async () => {
    const m = await bereitesSpiel(null);
    await bestaetigen(m);
    expect(await abbuchen(m)).toHaveLength(10);
    await halleGesperrt(m);
  });

  it("zweiter Weg: nach beiden Bestätigungen wird die Halle ausgetragen, die Bestätigungen bleiben, die Abbuchung läuft", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    await setVenue(m.adminA.id, m.match.id, "");
    const spiel = await reloadMatch(m.match.id);
    expect(spiel.venueText).toBeNull();
    expect(spiel.homeFinalAt && spiel.awayFinalAt).toBeTruthy();
    expect(await abbuchen(m)).toHaveLength(10);
    await halleGesperrt(m);
  });
});
