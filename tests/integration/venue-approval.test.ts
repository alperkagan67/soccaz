import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, like, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, notifications, users } from "@/db/schema";
import { comments } from "@/db/schema-content";
import { venueAccess, venueOpeningHours, venues } from "@/db/schema-finance";
import { matchHallRequests } from "@/db/schema-matchmaking";
import { createBookingJob, updateBookingJob } from "@/server/booking";
import { postComment } from "@/server/content";
import { setSetting } from "@/server/settings";
import { getScheduling } from "@/server/scheduling";
import { createTournament, setOrganizer } from "@/server/tournaments";
import { isPartnerVenue, listPartnerVenueOptions } from "@/server/tournament-venue";
import { startHallCheck } from "@/server/veto";
import { getPublicVenue, listPublicVenues, listVenues, updateVenue } from "@/server/venues";
import { MAX_OPEN_REQUESTS, approveVenue, countVenueRequests, listRejectedVenues, listVenueRequests, myPendingVenues, rejectVenue, requestVenue, resubmitVenue } from "@/server/venue-approval";
import sitemap from "@/app/sitemap";
import { cleanup, makeMatch, makeUser } from "./helpers";

// 013 v3 AC-31: Eine Halle aus der Anfrage ist erst nach Freischaltung durch Admin 1/2 sichtbar und buchbar. Der SERVER prueft (nicht nur die Oberflaeche):
// jeder Leser filtert, und beim Zuordnen einer Halle (Fremd-ID per POST) kommt dieselbe Antwort wie bei einer unbekannten ID (kein Existenz-Leck).

const CITY = "Freigabeort";
let n = 0;
const name = (p: string) => `E2E Freigabe ${p} ${Date.now().toString(36)}${++n}`;
const UNKNOWN = "00000000-0000-4000-8000-000000000000";

const ACTIVE_CHECK = "alter table venues add constraint venues_requested_inactive_chk check (approval_status = 'approved' or active = false)";
/** Stellt den DB-CHECK her (idempotent): auch nach einem frueheren Abbruch der Fehlzustands-Tests; nicht freigegebene Hallen werden vorher inaktiv gesetzt, sonst scheitert das Anlegen. */
async function restoreActiveCheck() {
  await db.execute(sql`update venues set active = false where approval_status <> 'approved'`);
  await db.execute(sql`alter table venues drop constraint if exists venues_requested_inactive_chk`);
  await db.execute(sql.raw(ACTIVE_CHECK));
}

beforeAll(async () => {
  await restoreActiveCheck(); // Heilung: ein abgebrochener Lauf darf den CHECK nicht fehlen lassen
  await setSetting(null, "card_payments_enabled", true);
});
afterAll(async () => {
  await restoreActiveCheck();
  await setSetting(null, "card_payments_enabled", false);
  await db.execute(sql`delete from venue_access where venue_id in (select id from venues where name like 'E2E Freigabe%')`);
  await cleanup();
});

async function requested() {
  const operator = await makeUser("vop");
  const v = await requestVenue(operator.id, { name: name("neu"), city: CITY, address: "Weg 1" });
  await db.update(venues).set({ isPartner: true }).where(eq(venues.id, v.id)); // wie nach der Anlage durch einen Admin: Partnerhalle, aber noch nicht freigegeben
  return { operator, v };
}
/** Fehlzustand simulieren: aktiv, aber nicht freigegeben (z. B. durch einen vergessenen Pfad). Jeder Leser muss trotzdem filtern (zweiter Riegel neben active). */
const forceActive = (id: string) => db.update(venues).set({ active: true }).where(eq(venues.id, id));
const publicIds = async () => (await listPublicVenues(CITY)).map((r) => r.id);
const statusOf = async (id: string) => (await db.select().from(venues).where(eq(venues.id, id)))[0];

describe("Anfrage: nicht freigegebene Halle ist unsichtbar und nicht buchbar", () => {
  it("requestVenue legt Status requested an (inaktiv), mit aktivem Betreiber-Zugang; erneuter Aufruf mit denselben Angaben legt keine zweite Halle an", async () => {
    const operator = await makeUser("vop");
    const input = { name: name("idem"), city: CITY };
    const a = await requestVenue(operator.id, input);
    const b = await requestVenue(operator.id, input);
    expect(b.id).toBe(a.id);
    const row = await statusOf(a.id);
    expect(row).toMatchObject({ approvalStatus: "requested", active: false, managerUserId: operator.id }); // requestVenue legt inaktiv an
    expect(row.approvalRequestedAt).not.toBeNull();
    const access = await db.select().from(venueAccess).where(eq(venueAccess.venueId, a.id));
    expect(access).toHaveLength(1);
    expect(access[0]).toMatchObject({ userId: operator.id, status: "active" });
    expect((await db.select().from(venues).where(eq(venues.name, input.name))).length).toBe(1);
  });

  it("Admin kann eine angefragte Halle nicht ueber updateVenue aktivieren (active nur durch die Freischaltung)", async () => {
    const { v } = await requested();
    const admin = await makeUser("vadm", "admin");
    await expect(updateVenue(admin.id, v.id, { name: v.name, city: v.city, active: true })).rejects.toThrow(/freigeschaltet/);
    expect((await statusOf(v.id)).active).toBe(false);
  });

  it("bestehende Hallen (Standard, Backfill) sind freigegeben und sichtbar", async () => {
    const [h] = await db.insert(venues).values({ name: name("alt"), city: CITY }).returning();
    expect(h.approvalStatus).toBe("approved");
    expect(await publicIds()).toContain(h.id);
    expect(await getPublicVenue(h.id)).not.toBeNull();
  });
});

describe("Freischaltung und Ablehnung", () => {
  it("eine ID, die keine UUID ist: approveVenue und rejectVenue antworten 'Halle nicht gefunden' (kein DB-Typfehler); das Recht wird VOR der ID geprueft", async () => {
    const admin = await makeUser("vadm", "admin");
    const player = await makeUser("vpl");
    for (const bad of ["abc", "123", "' or 1=1 --", "00000000-0000-0000-0000-00000000000z", ""]) {
      await expect(approveVenue(admin.id, bad)).rejects.toThrow(/Halle nicht gefunden/);
      await expect(rejectVenue(admin.id, bad, "Grund ist hier egal")).rejects.toThrow(/Halle nicht gefunden/);
    }
    await expect(approveVenue(player.id, "abc")).rejects.toThrow(/nur Admin 1 oder Admin 2/); // ohne Recht: Rechte-Meldung, kein Hinweis auf die ID
    await expect(approveVenue(admin.id, UNKNOWN)).rejects.toThrow(/Halle nicht gefunden/); // gueltige, unbekannte UUID: dieselbe Antwort
  });

  it("Freischalten durch Admin 2: Halle wird aktiv, sichtbar und buchbar; Betreiber bekommt eine Mitteilung; Audit ohne Personendaten", async () => {
    const { operator, v } = await requested();
    const admin2 = await makeUser("vadm", "admin");
    await approveVenue(admin2.id, v.id);
    const row = await statusOf(v.id);
    expect(row).toMatchObject({ approvalStatus: "approved", active: true, approvalDecidedBy: admin2.id });
    expect(row.approvalDecidedAt).not.toBeNull();
    expect(await publicIds()).toContain(v.id);
    expect(await getPublicVenue(v.id)).not.toBeNull();
    expect((await sitemap()).some((e) => e.url.endsWith(`/hallen/${v.id}`))).toBe(true);
    expect((await listPartnerVenueOptions())?.map((x) => x.id)).toContain(v.id);
    expect(await isPartnerVenue(db, v.id)).toBe(true);
    const note = (await db.select().from(notifications).where(eq(notifications.userId, operator.id))).find((x) => /freigeschaltet/i.test(x.title));
    expect(note).toBeDefined();
    const logs = await db.select().from(auditLog).where(and(eq(auditLog.entityId, v.id), like(auditLog.action, "venue.%")));
    expect(logs.map((l) => l.action).sort()).toEqual(["venue.approved", "venue.requested"]);
    expect(JSON.stringify(logs)).not.toContain("@test.local");
  });

  it("Ablehnen braucht einen Grund (3 bis 200 Zeichen); abgelehnte Halle bleibt unsichtbar und nicht buchbar; Betreiber wird benachrichtigt", async () => {
    const { operator, v } = await requested();
    const admin = await makeUser("vadm", "admin");
    await expect(rejectVenue(admin.id, v.id, "")).rejects.toThrow(/Grund/);
    await expect(rejectVenue(admin.id, v.id, "x".repeat(201))).rejects.toThrow(/Grund/);
    await rejectVenue(admin.id, v.id, "Adresse unklar");
    expect(await statusOf(v.id)).toMatchObject({ approvalStatus: "rejected", active: false, approvalReason: "Adresse unklar" });
    expect(await publicIds()).not.toContain(v.id);
    expect(await isPartnerVenue(db, v.id)).toBe(false);
    expect((await db.select().from(notifications).where(eq(notifications.userId, operator.id))).some((x) => /abgelehnt/i.test(x.title))).toBe(true);
  });

  it("Rechte: Spieler, Betreiber und gesperrter Admin duerfen weder freischalten noch ablehnen; Admin 1 darf", async () => {
    const { operator, v } = await requested();
    const player = await makeUser("vpl");
    const banned = await makeUser("vban", "admin");
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, banned.id));
    for (const who of [player, operator, banned]) {
      await expect(approveVenue(who.id, v.id)).rejects.toThrow(/darf/);
      await expect(rejectVenue(who.id, v.id, "Grund hier")).rejects.toThrow(/darf/);
    }
    expect((await statusOf(v.id)).approvalStatus).toBe("requested");
    const owner = await makeUser("vown", "owner");
    await approveVenue(owner.id, v.id);
    expect((await statusOf(v.id)).approvalStatus).toBe("approved");
  });

  it("Uebergaenge: nur aus requested; zweite Freischaltung, Ablehnung nach Freischaltung und Freischaltung einer abgelehnten Halle werden abgewiesen", async () => {
    const admin = await makeUser("vadm", "admin");
    const a = (await requested()).v;
    await approveVenue(admin.id, a.id);
    await expect(approveVenue(admin.id, a.id)).rejects.toThrow(/Anfrage/);
    await expect(rejectVenue(admin.id, a.id, "zu spaet")).rejects.toThrow(/Anfrage/);
    const b = (await requested()).v;
    await rejectVenue(admin.id, b.id, "Doppelt angelegt");
    await expect(approveVenue(admin.id, b.id)).rejects.toThrow(/Anfrage/);
  });

  it("parallel freischalten und ablehnen: genau ein Gewinner, der Endzustand ist eindeutig", async () => {
    const { v } = await requested();
    const a1 = await makeUser("vadm", "admin");
    const a2 = await makeUser("vadm", "admin");
    const res = await Promise.allSettled([approveVenue(a1.id, v.id), rejectVenue(a2.id, v.id, "Parallel abgelehnt")]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const row = await statusOf(v.id);
    expect(["approved", "rejected"]).toContain(row.approvalStatus);
    expect(row.active).toBe(row.approvalStatus === "approved");
  });

  it("erneute Anfrage nach Ablehnung: nur der Betreiber (aktiver Zugang), Status wieder requested, Historie im Audit; andere Nutzer werden abgewiesen", async () => {
    const { operator, v } = await requested();
    const admin = await makeUser("vadm", "admin");
    await rejectVenue(admin.id, v.id, "Adresse fehlt");
    const stranger = await makeUser("vstr");
    await expect(resubmitVenue(stranger.id, v.id, { name: v.name, city: CITY, address: "Neu 1" })).rejects.toThrow(/nicht gefunden/);
    await resubmitVenue(operator.id, v.id, { name: v.name, city: CITY, address: "Neu 1" });
    expect(await statusOf(v.id)).toMatchObject({ approvalStatus: "requested", active: false, address: "Neu 1", approvalReason: null });
    const actions = (await db.select().from(auditLog).where(and(eq(auditLog.entityId, v.id), like(auditLog.action, "venue.%")))).map((l) => l.action);
    expect(actions.filter((a) => a === "venue.requested")).toHaveLength(2);
    expect(actions).toContain("venue.rejected");
    await expect(resubmitVenue(operator.id, v.id, { name: v.name, city: CITY })).rejects.toThrow(/abgelehnt/); // nur aus rejected
  });

  it("Admin-Liste: nur offene Anfragen; Admins werden bei der Anfrage benachrichtigt", async () => {
    const admin = await makeUser("vadm", "admin");
    const { v } = await requested();
    const list = await listVenueRequests();
    expect(list.map((x) => x.id)).toContain(v.id);
    expect((await db.select().from(notifications).where(eq(notifications.userId, admin.id))).some((x) => /Hallen-Anfrage/i.test(x.title))).toBe(true); // Admin existierte bei der Anfrage
    const admin2 = await makeUser("vadm", "admin");
    expect((await db.select().from(notifications).where(eq(notifications.userId, admin2.id))).some((x) => /Hallen-Anfrage/i.test(x.title))).toBe(false); // nach der ersten Anfrage angelegt: nichts nachtraeglich
    const op = await makeUser("vop");
    await requestVenue(op.id, { name: name("notify"), city: CITY });
    expect((await db.select().from(notifications).where(eq(notifications.userId, admin2.id))).some((x) => /Hallen-Anfrage/i.test(x.title))).toBe(true);
    await approveVenue(admin.id, v.id);
    expect((await listVenueRequests()).map((x) => x.id)).not.toContain(v.id);
  });
});


describe("Öffnungszeiten in der Anfrage (Vertrag 011 AC-12)", () => {
  const stunden = (id: string) => db.select().from(venueOpeningHours).where(eq(venueOpeningHours.venueId, id)).orderBy(venueOpeningHours.weekday);
  const MO = { weekday: 1, opensMin: 1020, closesMin: 1290 };
  const SA = { weekday: 6, opensMin: 600, closesMin: 1440 };
  it("Anfrage schreibt die Zeiten in derselben Transaktion; im Audit nur die Zahl der Tage; Doppelklick mit denselben Zeiten ist dieselbe Halle, mit anderen Zeiten eine Abweisung", async () => {
    const op = await makeUser("vzeit");
    const input = { name: name("zeit"), city: CITY, hours: [SA, MO] };
    const a = await requestVenue(op.id, input);
    expect((await stunden(a.id)).map((z) => [z.weekday, z.opensMin, z.closesMin])).toEqual([[1, 1020, 1290], [6, 600, 1440]]);
    expect((await requestVenue(op.id, input)).id).toBe(a.id);
    expect(await stunden(a.id)).toHaveLength(2);
    await expect(requestVenue(op.id, { ...input, hours: [MO] })).rejects.toThrow(/schon vor/);
    expect(await stunden(a.id)).toHaveLength(2);
    const log = await db.select().from(auditLog).where(and(eq(auditLog.entityId, a.id), eq(auditLog.action, "venue.requested")));
    expect(JSON.stringify(log[0].after)).toContain('"openingDays":2');
  });
  it("ungültige Zeiten: DomainError, die Halle wird nicht angelegt (eine Transaktion)", async () => {
    const op = await makeUser("vzeit");
    const n1 = name("zeitfalsch");
    for (const hours of [[{ weekday: 1, opensMin: 700, closesMin: 700 }], [{ weekday: 9, opensMin: 600, closesMin: 700 }], [MO, MO], [{ weekday: 1, opensMin: 600, closesMin: 1500 }]]) {
      await expect(requestVenue(op.id, { name: n1, city: CITY, hours }), JSON.stringify(hours)).rejects.toThrow();
    }
    expect(await db.select().from(venues).where(eq(venues.name, n1))).toHaveLength(0);
  });
  it("ohne Zeiten (Bestandsweg) bleibt alles wie bisher: keine Zeilen, kein Zwang", async () => {
    const op = await makeUser("vzeit");
    const a = await requestVenue(op.id, { name: name("ohnezeit"), city: CITY });
    expect(await stunden(a.id)).toEqual([]);
  });
  it("erneute Anfrage ersetzt die Zeiten (nicht verdoppelt); ein Fremder ändert nichts", async () => {
    const { operator, v } = await requested();
    const admin = await makeUser("vadm", "admin");
    await requestVenue(operator.id, { name: v.name, city: CITY, address: "Weg 1", hours: [MO] }).catch(() => null);
    await rejectVenue(admin.id, v.id, "Angaben fehlen");
    const fremd = await makeUser("vstr");
    await expect(resubmitVenue(fremd.id, v.id, { name: v.name, city: CITY, hours: [SA] })).rejects.toThrow(/nicht gefunden/);
    expect(await stunden(v.id)).toEqual([]);
    await resubmitVenue(operator.id, v.id, { name: v.name, city: CITY, hours: [SA, MO] });
    expect(await stunden(v.id)).toHaveLength(2);
    await rejectVenue(admin.id, v.id, "Noch einmal");
    await resubmitVenue(operator.id, v.id, { name: v.name, city: CITY, hours: [SA] });
    expect((await stunden(v.id)).map((z) => z.weekday)).toEqual([6]);
  });
});

describe("Betreiber-Sicht: eigene Anfrage mit Status", () => {
  it("myPendingVenues zeigt offene und abgelehnte Anfrage mit Grund, nie freigegebene oder fremde Hallen", async () => {
    const { operator, v } = await requested();
    const other = await makeUser("vo2");
    expect(await myPendingVenues(other.id)).toEqual([]);
    expect(await myPendingVenues(operator.id)).toEqual([{ id: v.id, name: v.name, status: "requested", reason: null }]);
    const admin = await makeUser("vadm", "admin");
    await rejectVenue(admin.id, v.id, "Adresse fehlt");
    expect(await myPendingVenues(operator.id)).toEqual([{ id: v.id, name: v.name, status: "rejected", reason: "Adresse fehlt" }]);
    await resubmitVenue(operator.id, v.id, { name: v.name, city: CITY, address: "Neu 2" });
    await approveVenue(admin.id, v.id);
    expect(await myPendingVenues(operator.id)).toEqual([]);
  });
});

describe("Admin-Hinweise: Zahl offener Anfragen und abgelehnte Anfragen", () => {
  it("countVenueRequests zaehlt nur offene Anfragen (steigt bei Anfrage, faellt bei Entscheidung)", async () => {
    const admin = await makeUser("vadm", "admin");
    const base = await countVenueRequests();
    const a = (await requested()).v;
    const b = (await requested()).v;
    expect(await countVenueRequests()).toBe(base + 2);
    await approveVenue(admin.id, a.id);
    await rejectVenue(admin.id, b.id, "Doppelt angelegt");
    expect(await countVenueRequests()).toBe(base);
  });

  it("listRejectedVenues zeigt abgelehnte Anfragen mit Grund (neueste zuerst), nie offene oder freigegebene", async () => {
    const admin = await makeUser("vadm", "admin");
    const open = (await requested()).v;
    const ok = (await requested()).v;
    const no = (await requested()).v;
    await approveVenue(admin.id, ok.id);
    await rejectVenue(admin.id, no.id, "Adresse unklar");
    const rows = await listRejectedVenues();
    expect(rows.map((r) => r.id)).toContain(no.id);
    expect(rows.map((r) => r.id)).not.toContain(open.id);
    expect(rows.map((r) => r.id)).not.toContain(ok.id);
    expect(rows.find((r) => r.id === no.id)).toMatchObject({ name: no.name, reason: "Adresse unklar" });
    expect(rows.find((r) => r.id === no.id)?.decidedAt).not.toBeNull();
  });
});

// Fehlzustand (Leser-Filter einzeln pruefbar): DB-CHECK venues_requested_inactive_chk voruebergehend entfernen, damit eine angefragte Halle aktiv gesetzt werden kann. Die Tests laufen nacheinander
// (fileParallelism aus); afterAll setzt alle nicht freigegebenen Hallen wieder inaktiv und stellt den CHECK wieder her.
describe("Fehlzustand: angefragte Halle ist aktiv (CHECK entfernt), jeder Leser filtert trotzdem", () => {
  beforeAll(async () => {
    await db.execute(sql`alter table venues drop constraint if exists venues_requested_inactive_chk`);
  });
  afterAll(async () => {
    await restoreActiveCheck(); // in JEDEM Fall (auch nach fehlgeschlagenen Tests)
  });

    it("erscheint nirgends: Liste, Detail, Auswahl, Sitemap, Termin-Auswahl, Veto, Turnier-Partnerhalle (auch im Fehlzustand active = true)", async () => {
      const { v } = await requested();
      await forceActive(v.id);
      expect(await publicIds()).not.toContain(v.id);
      expect(await getPublicVenue(v.id)).toBeNull();
      expect((await listVenues(false)).map((x) => x.id)).not.toContain(v.id);
      expect((await sitemap()).some((e) => e.url.endsWith(`/hallen/${v.id}`))).toBe(false);
      const sched = await getScheduling({ id: UNKNOWN, schedulingOpen: true, schedulingDeadline: null, timeWindows: null }, CITY);
      expect(sched?.venues.map((x) => x.id)).not.toContain(v.id);
      expect((await listPartnerVenueOptions())?.map((x) => x.id)).not.toContain(v.id);
      expect(await isPartnerVenue(db, v.id)).toBe(false);
      // Veto: die Halle kommt nicht in den Pool
      const m = await makeMatch({ hoursAhead: 100 });
      await db.transaction((tx) => startHallCheck(tx, m.match, CITY));
      expect((await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, m.match.id))).map((r) => r.venueId)).not.toContain(v.id);
    });

    it("nicht buchbar: Fremd-ID per POST liefert dieselbe Antwort wie eine unbekannte ID (Turnier-Partnerhalle, Buchungsauftrag), kein Existenz-Leck", async () => {
      const { v } = await requested();
      await forceActive(v.id);
      const org = await makeUser("vorg");
      const admin = await makeUser("vadm", "admin");
      await setOrganizer(admin.id, org.id, true);
      const jetzt = Date.now(); // EINE Uhr und kein Randwert: Start minus Anmeldeschluss = 3 Tage, nicht genau 48 Stunden (zwei Date.now() liegen Millisekunden auseinander)
      const base = { name: "Freigabe-Cup", city: CITY, startsAt: new Date(jetzt + 6 * 86_400_000), registrationDeadline: new Date(jetzt + 3 * 86_400_000), maxTeams: 4, durationMin: 120, hourlyCents: 8000 };
      const asUnknown = await createTournament(org.id, { ...base, venueId: UNKNOWN }).then(() => "ok", (e: Error) => e.message);
      const asRequested = await createTournament(org.id, { ...base, venueId: v.id }).then(() => "ok", (e: Error) => e.message);
      expect(asRequested).not.toBe("ok");
      expect(asRequested).toBe(asUnknown);
      const m = await makeMatch({ hoursAhead: 100 });
      const job = await db.transaction((tx) => createBookingJob(tx, m.match));
      await updateBookingJob(admin.id, job!.id, { status: "in_progress" });
      const asUnknownBook = await updateBookingJob(admin.id, job!.id, { status: "booked", venueId: UNKNOWN }).then(() => "ok", (e: Error) => e.message);
      const asRequestedBook = await updateBookingJob(admin.id, job!.id, { status: "booked", venueId: v.id }).then(() => "ok", (e: Error) => e.message);
      expect(asRequestedBook).not.toBe("ok");
      expect(asRequestedBook).toBe(asUnknownBook);
      expect((await statusOf(v.id)).approvalStatus).toBe("requested");
    });
});

describe("DB-Absicherung: aktiv nur wenn freigegeben", () => {
  beforeAll(async () => {
    await restoreActiveCheck(); // hart abgebrochene fruehere Laeufe lassen die Worker-DB sonst ohne CHECK
  });
  it("der CHECK venues_requested_inactive_chk besteht (auch nach den Fehlzustands-Tests davor)", async () => {
    const r = await db.execute(sql`select count(*)::int as n from pg_constraint where conrelid = 'venues'::regclass and conname = 'venues_requested_inactive_chk'`);
    expect(((r as unknown as { rows?: { n: number }[] }).rows ?? (r as unknown as { n: number }[]))[0].n).toBe(1);
  });

  it("UPDATE active = true bei einer angefragten oder abgelehnten Halle wird von der Datenbank abgewiesen; bei einer freigegebenen Halle geht es", async () => {
    const { v } = await requested();
    await expect(db.update(venues).set({ active: true }).where(eq(venues.id, v.id))).rejects.toThrow();
    const admin = await makeUser("vadm", "admin");
    await rejectVenue(admin.id, v.id, "Adresse unklar");
    await expect(db.update(venues).set({ active: true }).where(eq(venues.id, v.id))).rejects.toThrow();
    const ok = (await requested()).v;
    await approveVenue(admin.id, ok.id);
    await db.update(venues).set({ active: false }).where(eq(venues.id, ok.id));
    await db.update(venues).set({ active: true }).where(eq(venues.id, ok.id));
    expect((await statusOf(ok.id)).active).toBe(true);
  });
});

describe("Sicherheits-Review: Bewertungen, requestVenue, updateVenue", () => {
  it("Bewertung (comments) fuer eine angefragte oder abgelehnte Halle: dieselbe Antwort wie bei einer unbekannten ID, nichts gespeichert; nach Freischaltung moeglich", async () => {
    const { v } = await requested();
    const author = await makeUser("vrev");
    await db.update(users).set({ onboardedAt: new Date() }).where(eq(users.id, author.id));
    await db.execute(sql`insert into player_stats (user_id, matches) values (${author.id}, 1) on conflict (user_id) do update set matches = 1`);
    const input = { body: "Gute Halle", rating: 5 };
    const asUnknown = await postComment(author.id, { targetType: "venue", targetId: UNKNOWN, ...input }).then(() => "ok", (e: Error) => e.message);
    const asRequested = await postComment(author.id, { targetType: "venue", targetId: v.id, ...input }).then(() => "ok", (e: Error) => e.message);
    expect(asUnknown).not.toBe("ok");
    expect(asRequested).toBe(asUnknown);
    expect((await db.select().from(comments).where(eq(comments.targetId, v.id))).length).toBe(0);
    const admin = await makeUser("vadm", "admin");
    await approveVenue(admin.id, v.id);
    await postComment(author.id, { targetType: "venue", targetId: v.id, ...input });
    expect((await db.select().from(comments).where(eq(comments.targetId, v.id))).length).toBe(1);
  });

  it("requestVenue: Obergrenze offener Anfragen je Nutzer, Admin-Konten ausgeschlossen, parallele Doppelklicks legen genau eine Halle an", async () => {
    const op = await makeUser("vcap");
    for (let i = 0; i < MAX_OPEN_REQUESTS; i++) await requestVenue(op.id, { name: name(`cap${i}`), city: CITY });
    await expect(requestVenue(op.id, { name: name("cap-x"), city: CITY })).rejects.toThrow(/offene Hallen-Anfragen/);
    const same = { name: name("cap0b"), city: CITY };
    const other = await makeUser("vcap2");
    const results = await Promise.all(Array.from({ length: 8 }, () => requestVenue(other.id, same))); // Doppelklick/Wettlauf: 8 gleichzeitige Anfragen
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect((await db.select().from(venues).where(eq(venues.name, same.name))).length).toBe(1);
    const admin = await makeUser("vadm", "admin");
    await expect(requestVenue(admin.id, { name: name("adm"), city: CITY })).rejects.toThrow(/Admin-Konto/);
    // nach einer Entscheidung ist wieder Platz
    const a2 = await makeUser("vadm", "admin");
    const firstOpen = (await db.select().from(venues).where(eq(venues.approvalStatus, "requested"))).find((h) => h.managerUserId === op.id)!;
    await rejectVenue(a2.id, firstOpen.id, "Doppelt angelegt");
    await requestVenue(op.id, { name: name("cap-again"), city: CITY });
  });

  it("Ablehnungsgrund: Steuerzeichen und Zeilenumbrueche werden bereinigt", async () => {
    const { v } = await requested();
    const admin = await makeUser("vadm", "admin");
    await rejectVenue(admin.id, v.id, "Adresse\nunklar\u0000 bitte\r\npruefen");
    const reason = (await statusOf(v.id)).approvalReason!;
    expect(reason).not.toMatch(/[\u0000-\u001F]/);
    expect(reason).toContain("Adresse unklar");
  });

  it("updateVenue (Zeilensperre): eine parallele Freischaltung wird nicht durch ein veraltetes active = false ueberschrieben", async () => {
    const { v } = await requested();
    const admin = await makeUser("vadm", "admin");
    const res = await Promise.allSettled([approveVenue(admin.id, v.id), updateVenue(admin.id, v.id, { name: v.name, city: v.city })]);
    expect(res[0].status).toBe("fulfilled");
    const row = await statusOf(v.id);
    expect(row.approvalStatus).toBe("approved");
    // Ergebnis ist konsistent: freigegeben UND aktiv, egal in welcher Reihenfolge (updateVenue schreibt active nur aus der gesperrten Zeile)
    expect(row.active).toBe(true);
  });
});
