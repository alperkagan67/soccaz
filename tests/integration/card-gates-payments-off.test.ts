import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matches, matchParticipants, paymentProfiles, paymentSetupIntents, teamMembers } from "@/db/schema";
import { KARTE_NICHT_VERFUEGBAR, KARTE_ZAHLUNGEN_AUS } from "@/server/payments/card-gate";
import { createCardSetup } from "@/server/payments/card-setup";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { applyStoredCard } from "@/server/payments/stored-card";
import { setSetting } from "@/server/settings";
import { cleanup, makeMatch, makeUser } from "./helpers";

// Backlog 257 (Entscheid Orchestrator): eine NEUE Karte (Einrichtung oder gespeicherte Karte für einen Platz) nur bei Kartenschalter AN und
// (Zahlungen AN oder, mit Spiel, abrechnungsgebundenes Spiel). Karte ohne Spiel nur bei beiden Schaltern. Notabschaltung (Karte AUS) bleibt die bisherige Meldung.
let provider: FakeProvider;
beforeEach(() => {
  provider = new FakeProvider();
  setPaymentProviderForTests(provider);
});
afterEach(() => setPaymentProviderForTests(null));
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

let seq = 0;
async function schalter(zahlungen: boolean, karte: boolean) {
  await setSetting(null, "payments_enabled", zahlungen);
  await setSetting(null, "card_payments_enabled", karte);
}
/** Nutzer mit gespeicherter Karte, angemeldet in einem Spiel (72 h, 80 EUR); `gebunden`: Abrechnung hat begonnen (fixierter Anteil). */
async function szene(gebunden: boolean) {
  const u = await makeUser("g257");
  await db.insert(paymentProfiles).values({ userId: u.id, stripeCustomerId: `cus_g257_${Date.now().toString(36)}_${++seq}`, paymentMethodId: `pm_g257_${Date.now().toString(36)}_${seq}`, cardBrand: "visa", cardLast4: "4242" });
  const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
  await db.insert(teamMembers).values({ teamId: m.home.id, userId: u.id, role: "player" }).onConflictDoNothing();
  await db.insert(matchParticipants).values({ matchId: m.match.id, userId: u.id, teamId: m.home.id });
  if (gebunden) await db.update(matches).set({ finalShareCents: 1000 }).where(eq(matches.id, m.match.id));
  return { u, matchId: m.match.id };
}
const intents = (userId: string) => db.select().from(paymentSetupIntents).where(eq(paymentSetupIntents.userId, userId));
const seat = async (matchId: string, userId: string) => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId))))[0];

// Zustände: [Zahlungen, Karte, gebunden] -> erwartet für createCardSetup MIT Spiel
const MIT_SPIEL: [boolean, boolean, boolean, "ok" | string][] = [
  [true, true, false, "ok"],
  [true, true, true, "ok"],
  [false, true, true, "ok"], // abrechnungsgebunden: läuft auch bei Zahlungen AUS weiter
  [false, true, false, KARTE_ZAHLUNGEN_AUS],
  [true, false, false, KARTE_NICHT_VERFUEGBAR], // Notabschaltung (Pause) unverändert
  [true, false, true, KARTE_NICHT_VERFUEGBAR],
  [false, false, true, KARTE_NICHT_VERFUEGBAR],
  [false, false, false, KARTE_NICHT_VERFUEGBAR],
];

describe("Karte hinterlegen MIT Spiel: Zahlungen x Karte x gebunden", () => {
  it.each(MIT_SPIEL)("Zahlungen %s, Karte %s, gebunden %s: %s", async (zahlungen, karte, gebunden, erwartet) => {
    await schalter(zahlungen, karte);
    const s = await szene(gebunden);
    if (erwartet === "ok") {
      const r = await createCardSetup(s.u.id, { matchId: s.matchId, mandateAccepted: true });
      expect(r.clientSecret).toBeTruthy();
      expect(await intents(s.u.id)).toHaveLength(1);
    } else {
      await expect(createCardSetup(s.u.id, { matchId: s.matchId, mandateAccepted: true })).rejects.toThrow(erwartet);
      expect(await intents(s.u.id)).toHaveLength(0);
      expect(provider.calls.filter((c) => c.method === "createSetupIntent" || c.method === "createCustomer")).toHaveLength(0); // nichts bei Stripe angelegt
    }
  });
});

describe("Karte hinterlegen OHNE Spiel: nur bei beiden Schaltern", () => {
  it.each([
    [true, true, "ok"],
    [false, true, KARTE_ZAHLUNGEN_AUS],
    [true, false, KARTE_NICHT_VERFUEGBAR],
    [false, false, KARTE_NICHT_VERFUEGBAR],
  ] as [boolean, boolean, string][])("Zahlungen %s, Karte %s: %s", async (zahlungen, karte, erwartet) => {
    await schalter(zahlungen, karte);
    const u = await makeUser("g257o");
    if (erwartet === "ok") {
      expect((await createCardSetup(u.id, { mandateAccepted: true })).clientSecret).toBeTruthy();
    } else {
      await expect(createCardSetup(u.id, { mandateAccepted: true })).rejects.toThrow(erwartet);
      expect(await intents(u.id)).toHaveLength(0);
      expect(provider.calls.filter((c) => c.method === "createCustomer")).toHaveLength(0);
    }
  });
});

describe("gespeicherte Karte für einen Platz: gleiche Regeln", () => {
  it.each(MIT_SPIEL)("Zahlungen %s, Karte %s, gebunden %s: %s", async (zahlungen, karte, gebunden, erwartet) => {
    await schalter(zahlungen, karte);
    const s = await szene(gebunden);
    if (erwartet === "ok") {
      await applyStoredCard(s.u.id, s.matchId, true);
      expect((await seat(s.matchId, s.u.id)).cardStatus).toBe("card_ready");
    } else {
      await expect(applyStoredCard(s.u.id, s.matchId, true)).rejects.toThrow(erwartet);
      expect((await seat(s.matchId, s.u.id)).cardStatus).toBe("none");
    }
  });
});

describe("Meldungstext bei gesperrter Hinterlegung (Zahlungen AUS)", () => {
  it("klar und mit Ausweg: nennt den Grund, sagt dass nichts zu bezahlen ist und dass man normal beitreten kann; keine Fachwörter", () => {
    expect(KARTE_ZAHLUNGEN_AUS).toMatch(/noch nicht freigeschaltet/);
    expect(KARTE_ZAHLUNGEN_AUS).toMatch(/nichts bezahlen/);
    expect(KARTE_ZAHLUNGEN_AUS).toMatch(/einfach ganz normal bei/);
    expect(KARTE_ZAHLUNGEN_AUS).not.toMatch(/Stripe|payments_enabled|Schalter|Support/);
  });
});
