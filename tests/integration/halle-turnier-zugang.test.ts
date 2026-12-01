import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, like } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { venueAccess, venues } from "@/db/schema-finance";
import { tournaments } from "@/db/schema-league";
import { KOMMT_BALD_TEXT } from "@/lib/turnier-only";
import { cleanup, makeUser } from "./helpers";

// TURNIER_ONLY: /halle öffnet NUR für Konten mit aktivem Hallenzugang (und den Plattform-Admin); Spielanfragen und Onboarding bleiben gesperrt; fremde Hallen bleiben tabu.
let currentUserId = "";
vi.mock("@/auth", () => ({ auth: async () => (currentUserId ? { user: { id: currentUserId } } : null), signOut: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

const { bereichGesperrt, halleGesperrt } = await import("@/server/turnier-only");
const { answerHallAction, declineHallAction } = await import("@/server/matchmaking-actions");
const { requestVenueAction } = await import("@/server/venue-request-actions");
const { confirmTournamentVenueAction } = await import("@/server/tournament-confirm-actions");
const { listTournamentConfirmations } = await import("@/server/tournament-confirm");
const { declineTournamentVenueFormAction } = await import("@/server/tournament-confirm-actions");
const { default: HalleSeite } = await import("@/app/halle/page");

const DAY = 86_400_000;
let n = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}_${++n}`;

async function halle() {
  const [v] = await db.insert(venues).values({ name: `E2E Halle TZ ${nid("v")}`, city: "Essen", isPartner: true, active: true }).returning();
  return v;
}

async function konto(art: "ohne" | "aktiv" | "eingeladen" | "entzogen" | "gesperrt" | "admin", venueId?: string) {
  const u = await makeUser("tz", art === "admin" ? "admin" : "player");
  if (art === "ohne" || art === "admin") return u;
  const v = venueId ?? (await halle()).id;
  if (art === "eingeladen") await db.insert(venueAccess).values({ venueId: v, userId: null, invitedEmail: `${nid("inv")}@test.local`, status: "invited" });
  else await db.insert(venueAccess).values({ venueId: v, userId: u.id, status: art === "entzogen" ? "revoked" : "active", assignedAt: new Date() });
  if (art === "gesperrt") await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, u.id));
  return u;
}

/** Turnier im Kartenfluss, das auf die Zusage der Halle wartet. */
async function wartendesTurnier(venueId: string) {
  const org = await makeUser("tz-org");
  const [t] = await db
    .insert(tournaments)
    .values({
      organizerId: org.id,
      name: nid("TZ-Cup"),
      city: "Essen",
      startsOn: new Date(Date.now() + 6 * DAY).toISOString().slice(0, 10),
      format: "knockout",
      maxTeams: 4,
      totalCents: 16000,
      hourlyCents: 8000,
      durationMin: 120,
      status: "payment",
      registrationDeadline: new Date(Date.now() + 4 * DAY),
      startsAt: new Date(Date.now() + 6 * DAY),
      isPrivate: false,
      venueId,
      venueAccessRequiredSnapshot: true,
      commissionPercentSnapshot: "10.00",
      finalShareCents: 1000,
    } as typeof tournaments.$inferInsert)
    .returning();
  return t;
}

const alt = process.env.TURNIER_ONLY;
beforeEach(() => {
  currentUserId = "";
  process.env.TURNIER_ONLY = "1";
});
afterEach(() => {
  if (alt === undefined) delete process.env.TURNIER_ONLY;
  else process.env.TURNIER_ONLY = alt;
});
afterAll(async () => {
  const meine = db.select({ id: venues.id }).from(venues).where(like(venues.name, "E2E Halle TZ %"));
  for (const { id } of await meine) {
    await db.delete(tournaments).where(eq(tournaments.venueId, id)).catch(() => {}); // Turniere mit Beweiseinträgen räumt cleanup()
    await db.delete(venueAccess).where(eq(venueAccess.venueId, id));
  }
  await cleanup();
});

describe("halleGesperrt je Rolle (TURNIER_ONLY=1)", () => {
  it.each([
    ["Gast (die Seite schickt ihn zur Anmeldung)", null, false],
    ["Spieler ohne Zugang", "ohne", true],
    ["nur eingeladen", "eingeladen", true],
    ["Zugang entzogen", "entzogen", true],
    ["Konto gesperrt (gilt wie abgemeldet: die Seite schickt zur Anmeldung)", "gesperrt", false],
    ["aktiver Hallenzugang", "aktiv", false],
    ["Plattform-Admin", "admin", false],
  ] as const)("%s", async (_name, art, gesperrt) => {
    currentUserId = art ? (await konto(art)).id : "";
    expect(await halleGesperrt()).toBe(gesperrt);
  });

  it("der Hallenzugang öffnet NUR /halle: die allgemeine Sperre bleibt für dieses Konto", async () => {
    currentUserId = (await konto("aktiv")).id;
    expect(await halleGesperrt()).toBe(false);
    expect(await bereichGesperrt()).toBe(true);
  });

  it("ohne TURNIER_ONLY sperrt nichts (die Seite selbst prüft den Zugang)", async () => {
    process.env.TURNIER_ONLY = "0";
    currentUserId = (await konto("ohne")).id;
    expect(await halleGesperrt()).toBe(false);
  });
});

describe("Gast auf /halle", () => {
  const aufruf = () => HalleSeite({ searchParams: Promise.resolve({}) } as never);
  it("Anmeldung mit Rückkehr zu /halle, identisch ob es Hallen mit Zugang gibt oder nicht und mit oder ohne TURNIER_ONLY", async () => {
    const antworten: string[] = [];
    for (const betrieb of ["1", "0"]) {
      process.env.TURNIER_ONLY = betrieb;
      currentUserId = "";
      antworten.push(await aufruf().then(() => "Seite", (e: Error) => e.message));
      await konto("aktiv"); // jetzt gibt es eine Halle mit Zugang
      antworten.push(await aufruf().then(() => "Seite", (e: Error) => e.message));
    }
    expect(new Set(antworten).size).toBe(1);
    expect(antworten[0]).toBe("REDIRECT:/anmelden?next=%2Fhalle");
  });
  it("gesperrtes Konto mit Hallenzugang sieht nichts: gleiche Weiterleitung wie ein Gast", async () => {
    currentUserId = (await konto("gesperrt")).id;
    await expect(aufruf()).rejects.toThrow("REDIRECT:/anmelden?next=%2Fhalle");
  });
  it("Spieler ohne Zugang bleibt bei der Ruheseite (TURNIER_ONLY) und bekommt ohne die Sperre 404", async () => {
    currentUserId = (await konto("ohne")).id;
    expect(await halleGesperrt()).toBe(true);
    await expect(aufruf()).rejects.toThrow("NOT_FOUND");
  });
});

describe("Aktionen bei TURNIER_ONLY mit Hallenzugang", () => {
  it("fremde Halle kann nicht ablehnen; die eigene kann", async () => {
    const eigene = await halle();
    const t = await wartendesTurnier(eigene.id);
    const betreiber = await konto("aktiv", eigene.id);
    const andere = await konto("aktiv", (await halle()).id);
    const formular = () => {
      const f = new FormData();
      f.set("reasonCode", "belegt");
      return f;
    };
    const zeile = async () => (await db.select().from(tournaments).where(eq(tournaments.id, t.id)))[0];
    for (const wer of [andere.id, (await konto("ohne")).id]) {
      currentUserId = wer;
      expect((await declineTournamentVenueFormAction(t.id, undefined, formular()))?.error).toBeTruthy();
      expect((await zeile()).venueDeclinedAt).toBeNull();
    }
    currentUserId = betreiber.id;
    expect(await declineTournamentVenueFormAction(t.id, undefined, formular())).toEqual({ ok: true });
    expect((await zeile()).venueDeclinedAt).not.toBeNull();
  });

  it("Spielanfragen und Hallen-Onboarding bleiben gesperrt", async () => {
    const v = await halle();
    currentUserId = (await konto("aktiv", v.id)).id;
    const spiel = "00000000-0000-4000-8000-000000000000";
    await expect(answerHallAction(spiel, v.id, true, null)).rejects.toThrow(KOMMT_BALD_TEXT);
    await expect(declineHallAction(spiel, v.id, null, undefined, new FormData())).rejects.toThrow(KOMMT_BALD_TEXT);
    await expect(requestVenueAction(undefined, new FormData())).rejects.toThrow(KOMMT_BALD_TEXT);
  });

  it("fremde Halle: sieht die Anfrage nicht und kann nicht zusagen; die eigene Halle sagt zu", async () => {
    const eigene = await halle();
    const fremde = await halle();
    const t = await wartendesTurnier(eigene.id);
    const betreiber = await konto("aktiv", eigene.id);
    const andere = await konto("aktiv", fremde.id);

    expect((await listTournamentConfirmations(andere.id)).map((c) => c.tournamentId)).not.toContain(t.id);
    currentUserId = andere.id;
    expect((await confirmTournamentVenueAction(t.id))?.error).toBeTruthy();
    currentUserId = (await konto("ohne")).id;
    expect((await confirmTournamentVenueAction(t.id))?.error).toBeTruthy();
    expect((await db.select().from(tournaments).where(eq(tournaments.id, t.id)))[0].venueConfirmedAt).toBeNull();

    currentUserId = betreiber.id;
    expect((await listTournamentConfirmations(betreiber.id)).map((c) => c.tournamentId)).toContain(t.id);
    expect(await confirmTournamentVenueAction(t.id)).toEqual({ ok: true });
    expect((await db.select().from(tournaments).where(eq(tournaments.id, t.id)))[0].venueConfirmedAt).not.toBeNull();
  });
});
