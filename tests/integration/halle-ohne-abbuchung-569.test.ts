import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, notifications, paymentCharges, paymentProfiles, teamMembers } from "@/db/schema";
import { priceRules } from "@/db/schema-finance";
import { finalConfirm, getLobby, ortEingetragenVon, ortNeuBestaetigen, setReady, setVenue } from "@/server/lobby";
import { runChargesIfDue } from "@/server/payments/charge-trigger";
import { FakeProvider } from "@/server/payments/fake";
import { setPaymentProviderForTests } from "@/server/payments/provider";
import { cardPaymentsEnabled, paymentsEnabled, setSetting } from "@/server/settings";
import { CHARGES_LOCKED } from "@/server/wallet";
import { SPIELORT_FEHLT, SPIELORT_NICHT_LEER, SPIELORT_UNSICHTBAR } from "@/lib/spielort";
import { addPlayer, cleanup, makeMatch, makeUser, reloadMatch } from "./helpers";

// Backlog 569: Ohne Spielort (Plattform-Halle oder eingetragener Ort) keine Bestätigung und keine Abbuchung; nach einer Bestätigung nur ändern (das andere Team bestätigt neu).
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
async function bereitesSpiel(venueText: string | null, mitHalle = false) {
  const m = await makeMatch({ hoursAhead: 72, priceCents: 6000, costCents: 6000, ...(mitHalle ? { ledgerModel: "commission" as const } : {}) });
  await db.update(matches).set(mitHalle ? { venueText } : { venueText, venueId: null }).where(eq(matches.id, m.match.id));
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
const meldungen = (userId: string) => db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.title, "Ort bestätigen")));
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

  it("Neufall: Ort nach beiden Bestätigungen geändert: die Bestätigung des anderen Teams entfällt, keine Abbuchung bis zur Gegen-Bestätigung; leeren geht nicht", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    expect(await reloadMatch(m.match.id)).toMatchObject({ homeFinalAt: expect.anything(), awayFinalAt: expect.anything() });
    await expect(setVenue(m.adminA.id, m.match.id, "")).rejects.toThrow(SPIELORT_NICHT_LEER);
    await expect(setVenue(m.adminA.id, m.match.id, "​ ﻿")).rejects.toThrow(SPIELORT_NICHT_LEER); // unsichtbare Zeichen sind kein Ort
    expect(await ort(m)).toBe("Sporthalle Süd");
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Nord");
    const nach = await reloadMatch(m.match.id);
    expect(nach.homeFinalAt).toBeTruthy(); // wer ändert, bleibt bestätigt
    expect(nach.awayFinalAt).toBeNull();
    const meldung = await db.select().from(notifications).where(and(eq(notifications.userId, m.adminB.id), eq(notifications.title, "Ort bestätigen")));
    expect(meldung).toHaveLength(1);
    expect(await ortNeuBestaetigen(m.match.id, m.home.id)).toBeNull(); // wer ändert, muss nichts neu bestätigen
    expect(await ortNeuBestaetigen(m.match.id, m.away.id)).toBe("Sporthalle Nord"); // Hinweis der Lobby für das andere Team
    expect(await abbuchen(m)).toHaveLength(0);
    await finalConfirm(m.adminB.id, m.match.id);
    expect(await ortNeuBestaetigen(m.match.id, m.away.id)).toBeNull();
    expect(await abbuchen(m)).toHaveLength(10);
  });

  it("nur eine Bestätigung und gleicher Ort erneut gespeichert: nichts wird zurückgesetzt", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await finalConfirm(m.adminA.id, m.match.id);
    await setVenue(m.adminB.id, m.match.id, "Sporthalle Süd");
    expect((await reloadMatch(m.match.id)).homeFinalAt).toBeTruthy();
    await setVenue(m.adminB.id, m.match.id, "Sporthalle Nord"); // B ändert: A (andere Seite) muss neu bestätigen
    expect((await reloadMatch(m.match.id)).homeFinalAt).toBeNull();
  });

  it("Altbestand: beide ohne Ort bestätigt, dann Nachtrag durch einen Captain: 0 Abbuchungen bis die Gegenseite bestätigt hat", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    await db.update(matches).set({ venueText: null }).where(eq(matches.id, m.match.id));
    expect(await abbuchen(m)).toHaveLength(0);
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Nord");
    expect((await reloadMatch(m.match.id)).awayFinalAt).toBeNull();
    expect(await abbuchen(m)).toHaveLength(0);
    await finalConfirm(m.adminB.id, m.match.id);
    expect(await abbuchen(m)).toHaveLength(10);
  });

  it("Plattform-Admin ohne Teamrolle ändert den Ort nach beiden Bestätigungen: BEIDE Bestätigungen entfallen, beide Teams bekommen 'Ort bestätigen', 0 Abbuchungen bis beide neu bestätigt haben", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    const admin = await makeUser("pa569", "admin");
    await setVenue(admin.id, m.match.id, "Sporthalle Ost");
    expect(await reloadMatch(m.match.id)).toMatchObject({ homeFinalAt: null, awayFinalAt: null, venueText: "Sporthalle Ost" });
    for (const cap of [m.adminA, m.adminB]) expect(await meldungen(cap.id), cap.id).toHaveLength(1);
    expect(await ortNeuBestaetigen(m.match.id, m.home.id)).toBe("Sporthalle Ost");
    expect(await ortNeuBestaetigen(m.match.id, m.away.id)).toBe("Sporthalle Ost");
    expect(await abbuchen(m)).toHaveLength(0);
    await finalConfirm(m.adminA.id, m.match.id);
    expect(await abbuchen(m)).toHaveLength(0);
    await finalConfirm(m.adminB.id, m.match.id);
    expect(await abbuchen(m)).toHaveLength(10);
  });

  it("Admin BEIDER Teams ändert den Ort nach beiden Bestätigungen: beide Bestätigungen bleiben, keine Mitteilung 'Ort bestätigen'", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    await db.insert(teamMembers).values({ teamId: m.away.id, userId: m.adminA.id, role: "admin" }).onConflictDoNothing();
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Nord");
    expect(await reloadMatch(m.match.id)).toMatchObject({ venueText: "Sporthalle Nord", homeFinalAt: expect.anything(), awayFinalAt: expect.anything() });
    for (const cap of [m.adminA, m.adminB]) expect(await meldungen(cap.id), cap.id).toHaveLength(0);
    expect(await ortNeuBestaetigen(m.match.id, m.home.id)).toBeNull();
    expect(await ortNeuBestaetigen(m.match.id, m.away.id)).toBeNull();
  });

  it("Fund 3: Ort eingetragen vor jeder Bestätigung: das andere Team bekommt 'Spielort eingetragen' (einmal je 15 Minuten), die Lobby nennt, wer ihn eingetragen hat", async () => {
    const m = await bereitesSpiel(null);
    const eingetragen = (userId: string) => db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.title, "Spielort eingetragen")));
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Süd");
    const b1 = await eingetragen(m.adminB.id);
    expect(b1).toHaveLength(1);
    expect(b1[0].body).toBe("Der Spielort wurde geändert. Prüft ihn in der Lobby."); // ohne Ortsnamen: bei Drosselung wäre er veraltet
    expect(b1[0].body).not.toContain("Sporthalle");
    expect(await eingetragen(m.adminA.id)).toHaveLength(0); // wer es selbst eingetragen hat, braucht keine Mitteilung
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Nord");
    expect(await eingetragen(m.adminB.id)).toHaveLength(1); // Spam-Schutz
    expect(await ortEingetragenVon(m.match.id)).toBe(m.home.name);
    await setVenue(m.adminB.id, m.match.id, "Sporthalle West");
    expect(await ortEingetragenVon(m.match.id)).toBe(m.away.name);
    expect(await eingetragen(m.adminA.id)).toHaveLength(1);
  });

  it("Fund 3: Mitteilung 'Spiel ist angesetzt' sagt bei freiem Ort NICHT 'Halle wird gebucht', bei einer Plattform-Halle schon (Gegenprobe)", async () => {
    const titel = async (userId: string) => (await db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "match.confirmed")))).map((n) => n.title);
    const frei = await bereitesSpiel("Sporthalle Süd");
    expect(await titel(frei.adminA.id)).toEqual(["Spiel ist angesetzt"]);
    const halle = await bereitesSpiel(null, true);
    expect(await titel(halle.adminA.id)).toEqual(["Spiel ist angesetzt, Halle wird gebucht"]);
  });

  it("Fund 4: ein Ort nur aus unsichtbaren Zeichen wird mit Fehlertext abgelehnt (kein 'Gespeichert.'), der alte Ort bleibt", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    for (const roh of ["​​", "ㅤ", "⠀ ­"]) await expect(setVenue(m.adminA.id, m.match.id, roh)).rejects.toThrow(SPIELORT_UNSICHTBAR);
    expect(await ort(m)).toBe("Sporthalle Süd");
    await setVenue(m.adminA.id, m.match.id, "  "); // leer (nur Leerzeichen) ist vor der Bestätigung ein Leeren und kein Fehler
    expect(await ort(m)).toBeNull();
  });

  it("F1: vor der Bestätigung: nur Leerzeichen ohne vorherigen Ort ist ein Fehler (nicht 'Gespeichert.'); war ein Ort da, ist es ein ehrliches Entfernen", async () => {
    const leer = await bereitesSpiel(null);
    for (const roh of ["   ", "", "	 "]) await expect(setVenue(leer.adminA.id, leer.match.id, roh)).rejects.toThrow(SPIELORT_UNSICHTBAR);
    expect(await ort(leer)).toBeNull();
    const mit = await bereitesSpiel("Sporthalle Süd");
    await setVenue(mit.adminA.id, mit.match.id, "   ");
    expect(await ort(mit)).toBeNull(); // entfernt
    await expect(setVenue(mit.adminA.id, mit.match.id, "   ")).rejects.toThrow(SPIELORT_UNSICHTBAR); // jetzt war keiner mehr da
  });

  it("Mitteilung 'Ort bestätigen' nennt keinen Ortsnamen (bei Drosselung wäre er veraltet)", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Nord");
    const [n] = await meldungen(m.adminB.id);
    expect(n.body).toContain("Der Spielort wurde geändert.");
    expect(n.body).not.toContain("Sporthalle");
  });

  it("wiederholte Änderung: 'Ort bestätigen' je Team höchstens einmal in 15 Minuten, das Zurücksetzen geschieht trotzdem", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Nord");
    expect((await reloadMatch(m.match.id)).awayFinalAt).toBeNull();
    await finalConfirm(m.adminB.id, m.match.id);
    await setVenue(m.adminA.id, m.match.id, "Sporthalle West");
    expect((await reloadMatch(m.match.id)).awayFinalAt).toBeNull(); // wieder zurückgesetzt
    expect(await meldungen(m.adminB.id)).toHaveLength(1); // aber keine zweite Mitteilung
    await db.update(notifications).set({ createdAt: new Date(Date.now() - 16 * 60_000) }).where(eq(notifications.userId, m.adminB.id));
    await finalConfirm(m.adminB.id, m.match.id);
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Mitte");
    expect(await meldungen(m.adminB.id)).toHaveLength(2); // nach 15 Minuten wieder
  });

  it("Hinweis nur, solange dieses Team nach dem Ortswechsel nicht bestätigt hat (kein falscher Hinweis, wenn die Bestätigung später aus anderem Grund entfällt)", async () => {
    const m = await bereitesSpiel("Sporthalle Süd");
    await bestaetigen(m);
    await setVenue(m.adminA.id, m.match.id, "Sporthalle Nord");
    expect(await ortNeuBestaetigen(m.match.id, m.away.id)).toBe("Sporthalle Nord");
    await finalConfirm(m.adminB.id, m.match.id);
    expect(await ortNeuBestaetigen(m.match.id, m.away.id)).toBeNull();
    await db.update(matches).set({ awayFinalAt: null }).where(eq(matches.id, m.match.id)); // wie revalidateFinal: Bestätigung entfällt aus anderem Grund
    expect(await ortNeuBestaetigen(m.match.id, m.away.id)).toBeNull();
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
