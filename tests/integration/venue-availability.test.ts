import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { venueClosures, venues } from "@/db/schema-finance";
import { tournaments } from "@/db/schema-league";
import { matchHallRequests } from "@/db/schema-matchmaking";
import { venueAvailability, venueFreeAt } from "@/server/venue-availability";
import { setOpeningHours } from "@/server/venue-calendar";
import { cleanup, grantVenueAccess, makeMatch, makeUser } from "./helpers";

// 2027-03-15 ist ein Montag (Berlin UTC+1). Öffnung 16 bis 22 Uhr Berlin = 15 bis 21 Uhr UTC.
let seq = 0;
const t = (s: string) => new Date(s);
const TAG = { from: t("2027-03-14T23:00:00Z"), to: t("2027-03-15T23:00:00Z"), durationMin: 60 };

async function halle(over: Partial<typeof venues.$inferInsert> = {}, offen = true) {
  const city = `Slotort${++seq}${Math.random().toString(36).slice(2, 6)}`;
  const [v] = await db.insert(venues).values({ name: `E2E Slot ${city}`, city, source: "manual", ...over }).returning();
  const u = await makeUser("slot");
  await grantVenueAccess(v.id, u.id);
  if (offen) await setOpeningHours(u.id, v.id, [{ weekday: 1, opensMin: 960, closesMin: 1320 }]);
  return { v, u };
}
const frei = async (venueId: string, extra: { courtsNeeded?: number } = {}) => {
  const [h] = await venueAvailability({ ...TAG, venueIds: [venueId], ...extra });
  return h.slots.map((s) => s.startsAt.toISOString().slice(11, 16));
};
const ALLE = ["15:00", "16:00", "17:00", "18:00", "19:00", "20:00"];
async function spiel(venueId: string | null, startsAt: Date, over: Partial<typeof matches.$inferInsert> = {}) {
  const g = await makeMatch({ ledgerModel: "legacy" });
  await db.update(matches).set({ venueId, startsAt, ...over }).where(eq(matches.id, g.match.id));
  return g.match.id;
}
const turnier = async (venueId: string, over: Partial<typeof tournaments.$inferInsert> = {}) => {
  const org = await makeUser("slotorg");
  await db.insert(tournaments).values({ organizerId: org.id, name: `E2E Slot Cup ${++seq}`, city: "Slotort", startsOn: "2027-03-15", startsAt: t("2027-03-15T17:00:00Z"), durationMin: 120, format: "knockout", maxTeams: 4, venueId, ...over });
};

afterAll(cleanup);

describe("venueAvailability", () => {
  it("ohne Öffnungszeiten: auf Anfrage und keine Zeiten; mit: freie Zeiten, Platzzahl, keine Personendaten", async () => {
    const ohne = await halle({}, false);
    const [a] = await venueAvailability({ ...TAG, venueIds: [ohne.v.id] });
    expect(a).toMatchObject({ aufAnfrage: true, slots: [], courts: 1 });
    expect(await venueFreeAt(ohne.v.id, t("2027-03-15T16:00:00Z"), 60)).toEqual({ free: false, reason: "auf-anfrage" });

    const mit = await halle({ courtCount: 3 });
    const [b] = await venueAvailability({ ...TAG, city: mit.v.city.toUpperCase() });
    expect(Object.keys(b).sort()).toEqual(["aufAnfrage", "city", "courts", "name", "slots", "venueId"]);
    expect(Object.keys(b.slots[0]).sort()).toEqual(["endsAt", "freeCourts", "startsAt"]);
    expect(b).toMatchObject({ venueId: mit.v.id, courts: 3, aufAnfrage: false });
    expect(await frei(mit.v.id)).toEqual(ALLE);
  });

  it("nur freigeschaltete, aktive Hallen; kaputte Kennungen und zu lange Zeiträume", async () => {
    const aus = await halle();
    await db.update(venues).set({ active: false }).where(eq(venues.id, aus.v.id));
    expect(await venueAvailability({ ...TAG, venueIds: [aus.v.id] })).toEqual([]);
    expect(await venueFreeAt(aus.v.id, t("2027-03-15T16:00:00Z"), 60)).toEqual({ free: false, reason: "geschlossen" });
    expect(await venueAvailability({ ...TAG, venueIds: ["kaputt"] })).toEqual([]);
    await expect(venueAvailability({ ...TAG, to: t("2027-05-01T00:00:00Z") })).rejects.toThrow(RangeError);
    await expect(venueAvailability({ ...TAG, durationMin: 0 })).rejects.toThrow(RangeError);
  });

  it("Spiel mit Halle belegt einen Platz; abgesagt oder von der Halle abgelehnt nicht", async () => {
    const { v } = await halle();
    const id = await spiel(v.id, t("2027-03-15T17:00:00Z"));
    expect(await frei(v.id)).toEqual(ALLE.filter((u) => u !== "17:00"));
    expect(await venueFreeAt(v.id, t("2027-03-15T16:30:00Z"), 60)).toEqual({ free: false, reason: "belegt" });
    await db.update(matches).set({ status: "cancelled" }).where(eq(matches.id, id));
    expect(await frei(v.id)).toEqual(ALLE);
    const zweit = await spiel(v.id, t("2027-03-15T17:00:00Z"));
    await db.insert(matchHallRequests).values({ matchId: zweit, venueId: v.id, position: 0, status: "declined" });
    expect(await frei(v.id)).toEqual(ALLE);
  });

  it("offene und bestätigte Anfrage einer laufenden Hallenwahl belegen; abgelaufene, abgelehnte und fremde nicht", async () => {
    const { v } = await halle();
    const spaeter = new Date(Date.now() + 3_600_000);
    const id = await spiel(null, t("2027-03-15T17:00:00Z"), { vetoStatus: "halls", vetoTurnDeadline: spaeter });
    await db.insert(matchHallRequests).values({ matchId: id, venueId: v.id, position: 0, status: "pending" });
    expect(await frei(v.id)).not.toContain("17:00");
    await db.update(matches).set({ vetoTurnDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, id));
    expect(await frei(v.id)).toContain("17:00");
    await db.update(matches).set({ vetoStatus: "running", vetoTurnDeadline: spaeter }).where(eq(matches.id, id));
    await db.update(matchHallRequests).set({ status: "confirmed" }).where(eq(matchHallRequests.matchId, id));
    expect(await frei(v.id)).not.toContain("17:00");
    for (const status of ["declined", "unmanaged"] as const) {
      await db.update(matchHallRequests).set({ status }).where(eq(matchHallRequests.matchId, id));
      expect(await frei(v.id), status).toContain("17:00");
    }
  });

  it("Turnier belegt zwei Plätze (eine Ein-Platz-Halle ganz); abgesagt oder von der Halle abgelehnt nicht", async () => {
    const gross = await halle({ courtCount: 3 });
    await turnier(gross.v.id);
    const [g] = await venueAvailability({ ...TAG, venueIds: [gross.v.id] });
    expect(g.slots.find((s) => s.startsAt.toISOString() === "2027-03-15T17:00:00.000Z")?.freeCourts).toBe(1);
    expect(await frei(gross.v.id, { courtsNeeded: 2 })).toEqual(["15:00", "16:00", "19:00", "20:00"]);

    const klein = await halle();
    expect(await frei(klein.v.id, { courtsNeeded: 2 })).toEqual(ALLE); // ein Turnier passt in eine Ein-Platz-Halle
    await turnier(klein.v.id);
    expect(await frei(klein.v.id)).toEqual(["15:00", "16:00", "19:00", "20:00"]);
    await db.update(tournaments).set({ status: "cancelled" }).where(eq(tournaments.venueId, klein.v.id));
    expect(await frei(klein.v.id)).toEqual(ALLE);
    await turnier(klein.v.id, { venueDeclinedAt: new Date(), venueDeclineCode: "belegt" });
    expect(await frei(klein.v.id)).toEqual(ALLE);
  });

  it("Turnier ohne Uhrzeit belegt den ganzen Tag, ohne Dauer bis Tagesende", async () => {
    const a = await halle();
    await turnier(a.v.id, { startsAt: null });
    expect(await frei(a.v.id)).toEqual([]);
    const b = await halle();
    await turnier(b.v.id, { durationMin: null });
    expect(await frei(b.v.id)).toEqual(["15:00", "16:00"]);
  });

  it("Sperrzeit der Halle", async () => {
    const { v } = await halle({ courtCount: 4 });
    await db.insert(venueClosures).values({ venueId: v.id, startsAt: t("2027-03-15T16:00:00Z"), endsAt: t("2027-03-15T18:00:00Z") });
    expect(await frei(v.id)).toEqual(["15:00", "18:00", "19:00", "20:00"]);
    expect(await venueFreeAt(v.id, t("2027-03-15T16:00:00Z"), 60)).toEqual({ free: false, reason: "gesperrt" });
    expect(await venueFreeAt(v.id, t("2027-03-15T18:00:00Z"), 60)).toEqual({ free: true });
  });
});
