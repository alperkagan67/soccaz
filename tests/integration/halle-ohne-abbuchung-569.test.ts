import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, paymentCharges, paymentProfiles } from "@/db/schema";
import { priceRules } from "@/db/schema-finance";
import { finalConfirm, getLobby, setReady, setVenue } from "@/server/lobby";
import { runChargesIfDue } from "@/server/payments/charge-trigger";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { cardPaymentsEnabled, paymentsEnabled, setSetting } from "@/server/settings";
import { CHARGES_LOCKED } from "@/server/wallet";
import { SPIELORT_FEHLT, SPIELORT_FEST } from "@/lib/spielort";
import { addPlayer, cleanup, makeMatch, reloadMatch } from "./helpers";

// Backlog 569: Ohne Spielort (Plattform-Halle oder eingetragener Ort) keine Bestätigung und keine Abbuchung; nach der ersten Bestätigung steht der Ort fest.
let seq = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

let vorher = { zahlungen: false, karte: false };
beforeAll(async () => {
  vorher = { zahlungen: await paymentsEnabled(), karte: await cardPaymentsEnabled() };
  await setSetting(null, "payments_enabled", true);
});
beforeEach(async () => {
  setPaymentProviderForTests(new FakeProvider());
  await setSetting(null, "card_payments_enabled", true);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", vorher.karte);
  await setSetting(null, "payments_enabled", vorher.zahlungen);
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
const ort = async (m: Spiel) => (await reloadMatch(m.match.id)).venueText;

describe("569: ohne Spielort keine Bestätigung und keine Abbuchung", () => {
  it("ohne Spielort lehnt der Server die Bestätigung ab; mit eingetragenem Ort geht sie und es wird abgebucht", async () => {
    const m = await bereitesSpiel(null);
    for (const cap of [m.adminA, m.adminB]) await expect(finalConfirm(cap.id, m.match.id)).rejects.toThrow(SPIELORT_FEHLT);
    expect(await reloadMatch(m.match.id)).toMatchObject({ homeFinalAt: null, awayFinalAt: null, finalShareCents: null });
    expect(await abbuchen(m)).toHaveLength(0);
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Süd");
    await bestaetigen(m);
    expect(await abbuchen(m)).toHaveLength(10);
    await expect(setVenue(m.adminA.id, m.match.id, "")).rejects.toThrow(CHARGES_LOCKED);
  });

  it("nur Leerzeichen zählen nicht als Spielort", async () => {
    const m = await bereitesSpiel("   ");
    await expect(finalConfirm(m.adminA.id, m.match.id)).rejects.toThrow(SPIELORT_FEHLT);
  });

  it("nach der ersten Bestätigung: Ort weder leeren noch ändern; derselbe Ort erneut gespeichert bleibt erlaubt", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await finalConfirm(m.adminA.id, m.match.id);
    for (const neu of ["", "Sporthalle Nord"]) await expect(setVenue(m.adminB.id, m.match.id, neu), neu).rejects.toThrow(SPIELORT_FEST);
    await setVenue(m.adminB.id, m.match.id, "Sporthalle Süd");
    expect(await ort(m)).toBe("Sporthalle Süd");
    expect((await reloadMatch(m.match.id)).homeFinalAt).toBeTruthy();
  });

  it("Bestätigungen aus dem Bestand ohne Spielort: keine Abbuchung; der Ort darf einmal eingetragen werden, dann läuft sie", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    await db.update(matches).set({ venueText: null }).where(eq(matches.id, m.match.id));
    expect(await abbuchen(m)).toHaveLength(0);
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Nord");
    expect(await abbuchen(m)).toHaveLength(10);
  });

  it("635: während der Hallenwahl zeigt die Lobby bei Standardregel 0 keinen Preis 0, sondern offen", async () => {
    const [regel] = await db.insert(priceRules).values({ venueId: null, durationMin: 75, priceCents: 0, costCents: 0 }).returning();
    try {
      const m = await makeMatch({ hoursAhead: 72, durationMin: 75, priceCents: null, costCents: null, venueText: null });
      await db.update(matches).set({ venueId: null }).where(eq(matches.id, m.match.id));
      const preis = async () => (await getLobby(m.match.id, null))!.payments.priceCents;
      expect(await preis()).toBe(0);
      for (const vetoStatus of ["halls", "running"] as const) {
        await db.update(matches).set({ vetoStatus }).where(eq(matches.id, m.match.id));
        expect(await preis(), vetoStatus).toBeNull();
      }
    } finally {
      await db.delete(priceRules).where(eq(priceRules.id, regel.id));
    }
  });
});
