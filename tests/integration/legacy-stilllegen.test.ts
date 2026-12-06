import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { finalConfirm, setReady } from "@/server/lobby";
import { getAlerts } from "@/server/finance";
import { setSetting } from "@/server/settings";
import { fixShare } from "@/server/wallet";
import { addPlayer, cleanup, makeMatch, reloadMatch, seedShare } from "./helpers";

// 012 M6b: Altspiele (legacy_share_model) sind stillgelegt: bei eingeschalteten Zahlungen kein Bestaetigen/Fixieren. Seit 1c-ii-b gibt es auch den Guthaben-Weg selbst nicht mehr
// (Bezahlen, Abrechnen, Erstatten vom Guthaben; Vorbedingung: scripts/legacy-balance-guard.mjs meldet 0). Bei Zahlungen AUS bewegt sich nichts (unveraendert).

const MSG = /alten Zahlungsmodell/;

beforeEach(async () => {
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", false);
});
afterAll(async () => {
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

describe("Altspiel + Zahlungen AN: stillgelegt", () => {
  it("finalConfirm (Bestaetigen/Fixieren) wird abgewiesen, nichts fixiert", async () => {
    const m = await makeMatch({ legacy: true, hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    await expect(finalConfirm(m.adminA.id, m.match.id)).rejects.toThrow(MSG);
    expect((await reloadMatch(m.match.id)).homeFinalAt).toBeNull();
  });

  it("fixShare eines Altspiels (Privatspiel des alten Modells) wirft", async () => {
    const m = await makeMatch({ legacy: true, hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    await db.update(matches).set({ kind: "private" }).where(eq(matches.id, m.match.id));
    await expect(db.transaction(async (tx) => fixShare(tx, await reloadMatch(m.match.id)))).rejects.toThrow(MSG);
    expect((await reloadMatch(m.match.id)).finalShareCents).toBeNull();
  });

});

describe("Altspiel: Alarm", () => {
  it("Alarm 'Nicht abgerechnet' bleibt sichtbar: bestaetigtes Altspiel, Anstoss vorbei, Altgeld im Platz: getAlerts meldet unsettled", async () => {
    const m = await makeMatch({ legacy: true, hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    await seedShare(m.adminA.id, m.match.id, 1000);
    await db.update(matches).set({ status: "confirmed", startsAt: new Date(Date.now() - 3_600_000), createdAt: new Date(Date.now() - 100 * 3_600_000) }).where(eq(matches.id, m.match.id));
    expect((await reloadMatch(m.match.id)).settledAt).toBeNull();
    expect((await getAlerts()).some((a) => a.code === `unsettled:${m.match.id}`)).toBe(true);
  });

  it("neue Spiele sind standardmaessig keine Altspiele (legacy_share_model = false)", async () => {
    const m = await makeMatch({});
    expect(m.match.legacyShareModel).toBe(false);
  });
});

describe("Altspiel + Zahlungen AUS: unveraendert (kostenlos)", () => {
  it("Zahlungen AUS: beide Captains koennen ein Altspiel kostenlos bestaetigen (Stilllegung wirkt nur bei Zahlungen AN)", async () => {
    await setSetting(null, "payments_enabled", false);
    const m = await makeMatch({ legacy: true, hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    const all = [m.adminA, m.adminB];
    while (all.length < 10) all.push(await addPlayer(m.match.id, all.length % 2 === 0 ? m.home.id : m.away.id));
    for (const p of all) await setReady(p.id, m.match.id, true);
    await finalConfirm(m.adminA.id, m.match.id);
    await finalConfirm(m.adminB.id, m.match.id);
    expect((await reloadMatch(m.match.id)).homeFinalAt).not.toBeNull();
  });
});

