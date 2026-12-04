import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { venueClosures, venues } from "@/db/schema-finance";
import { tournaments } from "@/db/schema-league";
import { matchHallRequests } from "@/db/schema-matchmaking";
import { parseBerlinLocal } from "@/lib/time";
import { setOrganizer, createTournament } from "@/server/tournaments";
import { assertHalleFrei, setTournamentVenue } from "@/server/tournament-venue";
import { venueAvailability, venueFreeAt } from "@/server/venue-availability";
import { addClosure, removeClosure, setOpeningHours } from "@/server/venue-calendar";
import { startHallCheck } from "@/server/veto";
import { cleanup, grantVenueAccess, makeMatch, makeUser } from "./helpers";

// Vertrag 011 AC-12, serverseitige Wirkung: Turnier-Anlage, Hallenwahl am Turnier und Hallenwahl im Veto nehmen den Kalender der Halle ernst;
// Buchungswege und Sperrzeit-Pflege sperren dieselbe Hallenzeile (for no key update) und überholen sich nicht.

let n = 0;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const wd = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", weekday: "short" }).format(d);
/** Der erste Montag mindestens zehn Tage voraus (Berliner Tag). */
function montag(): string {
  for (let i = 10; i < 20; i++) {
    const d = new Date(Date.now() + i * 86_400_000);
    if (wd(d) === "Mon") return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(d);
  }
  throw new Error("kein Montag");
}
const MO = montag();
const um = (hhmm: string) => parseBerlinLocal(`${MO}T${hhmm}`)!;

/** Halle mit Betreiber; Öffnungszeiten Montag 16 bis 22 Uhr, wenn `offen`. */
async function halle(offen = true, city = "Essen") {
  const [v] = await db.insert(venues).values({ name: `E2E Kalender Halle ${++n} ${Date.now()}`, city, address: "Hallenweg 1", isPartner: true, active: true, source: "manual" }).returning();
  const u = await makeUser("kalh");
  await grantVenueAccess(v.id, u.id);
  if (offen) await setOpeningHours(u.id, v.id, [{ weekday: 1, opensMin: 960, closesMin: 1320 }]);
  return { v, u };
}
async function veranstalter() {
  const o = await makeUser("kalorg");
  const admin = await makeUser("kaladm", "admin");
  await setOrganizer(admin.id, o.id, true);
  return o;
}
const eingabe = (venueId: string, hhmm: string, durationMin = 120) => {
  const startsAt = um(hhmm);
  return { name: `Kalender-Cup ${++n}`, city: "Essen", startsAt, registrationDeadline: new Date(startsAt.getTime() - 3 * 86_400_000), maxTeams: 4, durationMin, hourlyCents: 8000, venueId };
};
const meldung = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);

afterAll(cleanup);

describe("Turnier anlegen mit Halle", () => {
  it("passt der Termin, wird angelegt; geschlossen, gesperrt und belegt werden mit eigener Meldung abgelehnt", async () => {
    const { v, u } = await halle();
    const o = await veranstalter();
    expect(await meldung(createTournament(o.id, eingabe(v.id, "18:00")))).toBe("ok"); // 18 bis 20 Uhr
    expect(await meldung(createTournament(o.id, eingabe(v.id, "22:00")))).toMatch(/geschlossen/); // nach Schließung
    expect(await meldung(createTournament(o.id, eingabe(v.id, "15:00")))).toMatch(/geschlossen/); // vor Öffnung
    expect(await meldung(createTournament(o.id, eingabe(v.id, "21:00")))).toMatch(/geschlossen/); // Ende nach Schließung
    expect(await meldung(createTournament(o.id, eingabe(v.id, "19:00")))).toMatch(/belegt/); // überlappt das erste Turnier (zwei Plätze, eine Halle mit einem Platz)
    await addClosure(u.id, v.id, um("20:00"), um("21:00"));
    expect(await meldung(createTournament(o.id, eingabe(v.id, "20:00", 60)))).toMatch(/gesperrt/);
    const [t] = await db.select().from(tournaments).where(eq(tournaments.venueId, v.id));
    expect(t.startsAt).toEqual(um("18:00"));
    expect(await db.select().from(tournaments).where(eq(tournaments.venueId, v.id))).toHaveLength(1);
  });

  it("Halle ohne Öffnungszeiten (Zeiten auf Anfrage): wird nicht abgelehnt", async () => {
    const { v } = await halle(false);
    const o = await veranstalter();
    expect(await meldung(createTournament(o.id, eingabe(v.id, "03:00")))).toBe("ok");
  });

  it("ohne Halle bleibt alles wie bisher", async () => {
    const o = await veranstalter();
    const e = eingabe("x", "03:00");
    expect(await meldung(createTournament(o.id, { ...e, venueId: undefined }))).toBe("ok");
  });
});

describe("Halle am Turnier wählen", () => {
  it("dieselbe Prüfung; die eigene Buchung blockiert nicht, ein anderes Turnier schon", async () => {
    const a = await halle();
    const b = await halle();
    const o = await veranstalter();
    const frei = await createTournament(o.id, { ...eingabe(a.v.id, "18:00"), venueId: undefined });
    await createTournament(o.id, eingabe(b.v.id, "18:00")); // belegt Halle b
    expect(await meldung(setTournamentVenue(o.id, false, frei.id, b.v.id))).toMatch(/belegt/);
    expect(await meldung(setTournamentVenue(o.id, false, frei.id, a.v.id))).toBe("ok");
    expect(await meldung(setTournamentVenue(o.id, false, frei.id, a.v.id))).toBe("ok"); // erneut dieselbe Halle: nicht mit sich selbst im Konflikt
    await addClosure(a.u.id, a.v.id, um("17:00"), um("19:00")).catch((e: Error) => expect(e.message).toMatch(/Buchung oder Anfrage/)); // Sperre auf das gebuchte Turnier: abgelehnt
    expect(await db.select().from(venueClosures).where(eq(venueClosures.venueId, a.v.id))).toHaveLength(0);
  });
});

describe("Hallenwahl im Veto", () => {
  it("geschlossene, gesperrte und belegte Halle kommen nicht in die Auswahl; offene, ausgelastete mit Platz und 'auf Anfrage' bleiben", async () => {
    const city = `Kalort${Math.random().toString(36).slice(2, 7)}`;
    const offen = await halle(true, city);
    const zu = await halle(true, city);
    await db.delete(venueClosures).where(eq(venueClosures.venueId, zu.v.id));
    await setOpeningHours(zu.u.id, zu.v.id, [{ weekday: 2, opensMin: 600, closesMin: 700 }]); // nur dienstags
    const gesperrt = await halle(true, city);
    await addClosure(gesperrt.u.id, gesperrt.v.id, um("17:00"), um("20:00"));
    const belegt = await halle(true, city);
    const fremd = await makeMatch({ ledgerModel: "legacy" });
    await db.update(matches).set({ venueId: belegt.v.id, startsAt: um("18:00"), durationMin: 60 }).where(eq(matches.id, fremd.match.id));
    const anfrage = await halle(false, city);

    const g = await makeMatch({ ledgerModel: "legacy", hoursAhead: 72 });
    await db.update(matches).set({ startsAt: um("18:00"), durationMin: 60, venueId: null }).where(eq(matches.id, g.match.id));
    const [m] = await db.select().from(matches).where(eq(matches.id, g.match.id));
    await db.transaction((tx) => startHallCheck(tx, m, city, new Date()));
    const ids = (await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, m.id))).map((r) => r.venueId);
    // Backlog 551: buildPool füllt die freien Plätze (VETO_POOL_SIZE) mit Hallen ANDERER Städte auf; ob es solche gibt, hängt von der Datenbank ab. Geprüft werden alle Hallen der Teststadt, genau.
    const hier = new Set((await db.select({ id: venues.id }).from(venues).where(eq(venues.city, city))).map((v) => v.id));
    expect(hier.size).toBe(5);
    expect(ids.filter((id) => hier.has(id)).sort()).toEqual([offen.v.id, anfrage.v.id].sort());
  });
});

describe("Härtung der Abfrage", () => {
  it("stepMin zur Laufzeit nur 30 oder 60; Zahl der Hallen gedeckelt; ungültige Angaben sind nie frei und werfen nicht", async () => {
    const { v } = await halle();
    const q = { from: um("00:00"), to: new Date(um("00:00").getTime() + 86_400_000), durationMin: 60, venueIds: [v.id] };
    const [roh] = await venueAvailability({ ...q, stepMin: 7 as unknown as 30 });
    expect(roh.slots).toHaveLength(6); // wie 60er Raster
    const [halb] = await venueAvailability({ ...q, stepMin: 30 });
    expect(halb.slots.length).toBeGreaterThan(roh.slots.length);
    expect((await venueAvailability({ ...q, venueIds: Array.from({ length: 80 }, () => v.id) })).length).toBeLessThanOrEqual(50);
    for (const args of [
      [new Date("x"), 60, 1],
      [um("18:00"), 0, 1],
      [um("18:00"), 60.5, 1],
      [um("18:00"), 99999, 1],
      [um("18:00"), 60, 0],
      [um("18:00"), 60, 1000],
    ] as [Date, number, number][]) {
      expect(await venueFreeAt(v.id, args[0], args[1], args[2]), String(args)).toEqual({ free: false, reason: "geschlossen" });
    }
    expect(await venueFreeAt(v.id, um("18:00"), 60, 1)).toEqual({ free: true });
  });

  it("Abfrage nach Stadt liefert höchstens 50 Hallen", async () => {
    const city = `Deckel${Math.random().toString(36).slice(2, 7)}`;
    await db.insert(venues).values(Array.from({ length: 53 }, (_, i) => ({ name: `E2E Deckel ${i} ${city}`, city, source: "manual" as const })));
    const r = await venueAvailability({ city, from: um("00:00"), to: um("23:00"), durationMin: 60 });
    expect(r).toHaveLength(50);
  });

  it("36 Bindestriche und andere Kennungen: dieselbe Meldung wie eine unbekannte Halle, kein Datenbankfehler", async () => {
    const { u } = await halle();
    for (const id of ["-".repeat(36), "kaputt", "00000000-0000-0000-0000-000000000000"]) {
      await expect(addClosure(u.id, id, um("18:00"), um("19:00"))).rejects.toThrow(/keinen Zugang/);
      await expect(setOpeningHours(u.id, id, [])).rejects.toThrow(/keinen Zugang/);
    }
  });
});

describe("Verschränkung: Buchung gegen Sperre (gleiche Hallensperre)", () => {
  it("Turnier-Buchung hält die Halle; eine gleichzeitige Sperre wartet und wird dann abgelehnt", async () => {
    const { v, u } = await halle();
    const o = await veranstalter();
    let freigeben!: () => void;
    const tor = new Promise<void>((r) => (freigeben = r));
    const buchung = db.transaction(async (tx) => {
      await assertHalleFrei(tx, v.id, um("18:00"), 120);
      await tx.insert(tournaments).values({ organizerId: o.id, name: `E2E Race ${++n}`, city: "Essen", startsOn: MO, startsAt: um("18:00"), durationMin: 120, format: "knockout", maxTeams: 4, venueId: v.id });
      await tor;
    });
    await pause(400);
    const sperre = meldung(addClosure(u.id, v.id, um("18:30"), um("19:30")));
    await pause(400);
    freigeben();
    await buchung;
    expect(await sperre).toMatch(/Buchung oder Anfrage/);
    expect(await db.select().from(venueClosures).where(eq(venueClosures.venueId, v.id))).toHaveLength(0);
  });

  it("Sperre hält die Halle; eine gleichzeitige Turnier-Buchung wartet und wird dann als gesperrt abgelehnt", async () => {
    const { v } = await halle();
    let freigeben!: () => void;
    const tor = new Promise<void>((r) => (freigeben = r));
    const sperre = db.transaction(async (tx) => {
      await tx.execute((await import("drizzle-orm")).sql`select 1 from venues where id = ${v.id}::uuid for no key update`);
      await tx.insert(venueClosures).values({ venueId: v.id, startsAt: um("18:00"), endsAt: um("20:00") });
      await tor;
    });
    await pause(400);
    const o = await veranstalter();
    const buchung = meldung(createTournament(o.id, eingabe(v.id, "18:00")));
    await pause(400);
    freigeben();
    await sperre;
    expect(await buchung).toMatch(/gesperrt/);
    expect(await db.select().from(tournaments).where(and(eq(tournaments.venueId, v.id)))).toHaveLength(0);
  });

  it("Sperre entfernen und danach buchen geht", async () => {
    const { v, u } = await halle();
    const id = await addClosure(u.id, v.id, um("18:00"), um("20:00"));
    const o = await veranstalter();
    expect(await meldung(createTournament(o.id, eingabe(v.id, "18:00")))).toMatch(/gesperrt/);
    await removeClosure(u.id, v.id, id);
    expect(await meldung(createTournament(o.id, eingabe(v.id, "18:00")))).toBe("ok");
  });
});
