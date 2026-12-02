import { and, asc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { auditLog, matches, users } from "@/db/schema";
import { venueAccess, venueClosures, venueOpeningHours, venues } from "@/db/schema-finance";
import { addClosure, hallenMitOeffnungszeiten, KEIN_ZUGANG, meineHallenKalender, removeClosure, setOpeningHours, venueCalendar } from "@/server/venue-calendar";
import { cleanup, grantVenueAccess, makeMatch, makeUser } from "./helpers";

let seq = 0;
const halle = async () => (await db.insert(venues).values({ name: `E2E Kal ${++seq}-${Math.random().toString(36).slice(2, 6)}`, city: "Kalenderort", source: "manual" }).returning())[0];
const betreiber = async () => {
  const v = await halle();
  const u = await makeUser("kal");
  await grantVenueAccess(v.id, u.id);
  return { v, u };
};
const NOW = new Date("2027-03-15T12:00:00Z");
const t = (s: string) => new Date(s);
const stunden = (venueId: string) => db.select().from(venueOpeningHours).where(eq(venueOpeningHours.venueId, venueId)).orderBy(asc(venueOpeningHours.weekday));
const sperren = (venueId: string) => db.select().from(venueClosures).where(eq(venueClosures.venueId, venueId));
const protokoll = (venueId: string, action: string) => db.select().from(auditLog).where(and(eq(auditLog.entityId, venueId), eq(auditLog.action, action)));

afterAll(cleanup);

describe("Öffnungszeiten", () => {
  it("setzen, ersetzen, leeren; sortiert; im Audit-Log", async () => {
    const { v, u } = await betreiber();
    await setOpeningHours(u.id, v.id, [{ weekday: 6, opensMin: 540, closesMin: 1440 }, { weekday: 1, opensMin: 960, closesMin: 1320 }]);
    expect((await venueCalendar(u.id, v.id, NOW)).hours).toEqual([{ weekday: 1, opensMin: 960, closesMin: 1320 }, { weekday: 6, opensMin: 540, closesMin: 1440 }]);
    await setOpeningHours(u.id, v.id, [{ weekday: 2, opensMin: 600, closesMin: 700 }]);
    expect((await stunden(v.id)).map((r) => r.weekday)).toEqual([2]);
    await setOpeningHours(u.id, v.id, []);
    expect(await stunden(v.id)).toEqual([]);
    const log = await protokoll(v.id, "venue.calendar.hours");
    expect(log).toHaveLength(3);
    expect(log.every((l) => l.actorId === u.id)).toBe(true);
  });

  it("ungültige Angaben ändern nichts", async () => {
    const { v, u } = await betreiber();
    await setOpeningHours(u.id, v.id, [{ weekday: 1, opensMin: 600, closesMin: 700 }]);
    for (const falsch of [
      [{ weekday: 0, opensMin: 600, closesMin: 700 }],
      [{ weekday: 8, opensMin: 600, closesMin: 700 }],
      [{ weekday: 1.5, opensMin: 600, closesMin: 700 }],
      [{ weekday: 1, opensMin: 700, closesMin: 700 }],
      [{ weekday: 1, opensMin: -15, closesMin: 700 }],
      [{ weekday: 1, opensMin: 600, closesMin: 1455 }],
      [{ weekday: 1, opensMin: Number.NaN, closesMin: 700 }],
      [{ weekday: 3, opensMin: 600, closesMin: 700 }, { weekday: 3, opensMin: 800, closesMin: 900 }],
    ]) {
      await expect(setOpeningHours(u.id, v.id, falsch), JSON.stringify(falsch)).rejects.toThrow();
    }
    expect((await stunden(v.id)).map((r) => [r.weekday, r.opensMin, r.closesMin])).toEqual([[1, 600, 700]]);
  });
});

describe("Sperrzeiten", () => {
  it("eintragen und entfernen; vergangene fehlen in der Ansicht; im Audit-Log", async () => {
    const { v, u } = await betreiber();
    const spaeter = await addClosure(u.id, v.id, t("2027-04-02T10:00:00Z"), t("2027-04-02T12:00:00Z"), NOW);
    const bald = await addClosure(u.id, v.id, t("2027-03-15T11:00:00Z"), t("2027-03-15T14:00:00Z"), NOW); // läuft schon: erlaubt
    await db.insert(venueClosures).values({ venueId: v.id, startsAt: t("2027-03-01T10:00:00Z"), endsAt: t("2027-03-01T12:00:00Z") });
    expect((await venueCalendar(u.id, v.id, NOW)).closures.map((c) => c.id)).toEqual([bald, spaeter]);
    await removeClosure(u.id, v.id, bald);
    await removeClosure(u.id, v.id, bald); // zweimal: ändert nichts
    expect((await venueCalendar(u.id, v.id, NOW)).closures.map((c) => c.id)).toEqual([spaeter]);
    expect(await protokoll(v.id, "venue.calendar.closure.add")).toHaveLength(2);
    expect(await protokoll(v.id, "venue.calendar.closure.remove")).toHaveLength(1);
  });

  it("ungültig: Ende vor Beginn, in der Vergangenheit, länger als ein Jahr, kein Datum", async () => {
    const { v, u } = await betreiber();
    for (const [a, b] of [
      ["2027-04-02T12:00:00Z", "2027-04-02T10:00:00Z"],
      ["2027-04-02T12:00:00Z", "2027-04-02T12:00:00Z"],
      ["2027-03-15T10:00:00Z", "2027-03-15T12:00:00Z"],
      ["2027-04-01T00:00:00Z", "2028-04-03T00:00:00Z"],
      ["x", "2027-04-02T10:00:00Z"],
    ]) {
      await expect(addClosure(u.id, v.id, t(a), t(b), NOW), `${a} bis ${b}`).rejects.toThrow();
    }
    expect(await sperren(v.id)).toEqual([]);
  });
});

describe("Übersichten", () => {
  it("Admin-Karte: Zahl der Tage je Halle, Halle ohne Zeiten fehlt; eigene Hallen mit Kennzeichen auf Anfrage", async () => {
    const mit = await betreiber();
    const ohne = await betreiber();
    await setOpeningHours(mit.u.id, mit.v.id, [{ weekday: 1, opensMin: 600, closesMin: 700 }, { weekday: 4, opensMin: 600, closesMin: 700 }]);
    const karte = await hallenMitOeffnungszeiten();
    expect(karte.get(mit.v.id)).toBe(2);
    expect(karte.has(ohne.v.id)).toBe(false);
    expect(await meineHallenKalender(mit.u.id)).toEqual([{ id: mit.v.id, name: mit.v.name, aufAnfrage: false }]);
    expect(await meineHallenKalender(ohne.u.id)).toEqual([{ id: ohne.v.id, name: ohne.v.name, aufAnfrage: true }]);
    expect(await meineHallenKalender(mit.u.id)).not.toContainEqual(expect.objectContaining({ id: ohne.v.id })); // fremde Halle nie in der eigenen Liste
  });
});

describe("Sperre auf gebuchte Zeit (AC-12)", () => {
  it("auf ein Spiel mit Halle wird abgelehnt, daneben und auf ein abgesagtes erlaubt", async () => {
    const { v, u } = await betreiber();
    const g = await makeMatch({ ledgerModel: "legacy" });
    await db.update(matches).set({ venueId: v.id, startsAt: t("2027-04-02T18:00:00Z"), durationMin: 60 }).where(eq(matches.id, g.match.id));
    await expect(addClosure(u.id, v.id, t("2027-04-02T17:30:00Z"), t("2027-04-02T18:30:00Z"), NOW)).rejects.toThrow(/Buchung oder Anfrage/);
    await expect(addClosure(u.id, v.id, t("2027-04-01T00:00:00Z"), t("2027-04-10T00:00:00Z"), NOW)).rejects.toThrow(/Buchung oder Anfrage/);
    await addClosure(u.id, v.id, t("2027-04-02T19:00:00Z"), t("2027-04-02T20:00:00Z"), NOW); // direkt danach: frei
    await db.update(matches).set({ status: "cancelled" }).where(eq(matches.id, g.match.id));
    await addClosure(u.id, v.id, t("2027-04-02T17:30:00Z"), t("2027-04-02T18:30:00Z"), NOW);
    expect(await sperren(v.id)).toHaveLength(2);
  });
});

describe("Zugang (kein Informationsleck)", () => {
  it("fremde, unbekannte und kaputte Halle, entzogener Zugang, gesperrtes Konto: dieselbe Meldung, nichts geändert", async () => {
    const eigene = await betreiber();
    const fremde = await betreiber();
    await setOpeningHours(fremde.u.id, fremde.v.id, [{ weekday: 1, opensMin: 600, closesMin: 700 }]);
    const sperre = await addClosure(fremde.u.id, fremde.v.id, t("2027-04-02T10:00:00Z"), t("2027-04-02T12:00:00Z"), NOW);
    const versuche = (userId: string, venueId: string) => [
      () => venueCalendar(userId, venueId, NOW),
      () => setOpeningHours(userId, venueId, []),
      () => addClosure(userId, venueId, t("2027-04-03T10:00:00Z"), t("2027-04-03T12:00:00Z"), NOW),
      () => removeClosure(userId, venueId, sperre),
    ];
    for (const venueId of [fremde.v.id, "00000000-0000-0000-0000-000000000000", "kaputt"]) {
      for (const f of versuche(eigene.u.id, venueId)) await expect(f(), venueId).rejects.toThrow(KEIN_ZUGANG);
    }
    // eigene Halle, fremde Sperrzeit-ID: keine Wirkung
    await removeClosure(eigene.u.id, eigene.v.id, sperre);
    await removeClosure(eigene.u.id, eigene.v.id, "kaputt");

    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, fremde.u.id));
    for (const f of versuche(fremde.u.id, fremde.v.id)) await expect(f()).rejects.toThrow(KEIN_ZUGANG);
    await db.update(users).set({ bannedAt: null }).where(eq(users.id, fremde.u.id));
    await db.update(venueAccess).set({ status: "revoked", revokedAt: new Date() }).where(eq(venueAccess.venueId, fremde.v.id));
    for (const f of versuche(fremde.u.id, fremde.v.id)) await expect(f()).rejects.toThrow(KEIN_ZUGANG);

    expect(await stunden(fremde.v.id)).toHaveLength(1);
    expect((await sperren(fremde.v.id)).map((s) => s.id)).toEqual([sperre]);
  });
});
