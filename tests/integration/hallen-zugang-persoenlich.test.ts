import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { auditLog, matches, notifications, teams, users } from "@/db/schema";
import { bookingEvidence, evidenceActor, venueAccess, venues } from "@/db/schema-finance";
import { matchHallRequests, matchOptions } from "@/db/schema-matchmaking";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { proposeOption, voteOption } from "@/server/scheduling";
import { revokeAccessOfUser, inviteColleague, inviteVenueManager, listColleagues, MAX_ACCESS_PER_VENUE, redeemVenueInvites, removeColleague, revokeVenueAccessEntry } from "@/server/venue-access";
import { accessHolders, hasVenueAccess, venueIdsOf } from "@/server/venue-access-rules";
import { pendingHallInquiries } from "@/server/veto";
import { answerHall, cleanup, makeTeam, makeUser } from "./helpers";

// Vertrag 011 v4, AC-17: persönliche Zugänge je Mitarbeiter. Zwei Zugänge je Halle, beide sehen dieselbe Halle und beantworten Anfragen, jede Entscheidung nennt die Person,
// Entzug des einen lässt den anderen und offene Anfragen unberührt, Benachrichtigung an alle, fremde Halle nicht erreichbar, Einladen und Entfernen durch die Halle.

afterAll(async () => {
  await db.delete(venueAccess).where(sql`${venueAccess.venueId} in (select id from venues where name like 'E2E Persoenlich%')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E Persoenlich%'`);
  await cleanup();
});

let ownerUser: Awaited<ReturnType<typeof makeUser>> | null = null;
const getOwner = async () => (ownerUser ??= await makeUser("own", "owner"));
let seq = 0;
async function venue(tag = "v") {
  seq += 1;
  const [v] = await db.insert(venues).values({ name: `E2E Persoenlich ${tag}${seq}`, city: "Persort", source: "manual" }).returning();
  return v;
}
const NEUTRAL = "Diese Adresse kann nicht eingeladen werden.";
const login = (u: { id: string; email: string }) => redeemVenueInvites({ userId: u.id, email: u.email, provider: "google", emailVerified: true });
const offen = async (venueId: string) => (await db.select().from(venueAccess).where(eq(venueAccess.venueId, venueId))).filter((r) => r.status !== "revoked");

/** Erster Zugang über den echten Weg (Admin 1 lädt ein, Login), jeder weitere durch einen Kollegen der Halle. */
async function ersterZugang(v: { id: string }, tag: string) {
  const owner = await getOwner();
  const m = await makeUser(tag);
  await inviteVenueManager(owner.id, v.id, m.email, "Test");
  expect(await login(m)).toBe(1);
  return m;
}
async function kollege(von: { id: string }, v: { id: string }, tag: string) {
  const m = await makeUser(tag);
  await inviteColleague(von.id, v.id, m.email);
  expect(await login(m)).toBe(1);
  return m;
}

/** Offene Hallenanfrage für genau diese Halle (andere Hallen im Ort sind ausgeblendet). */
async function anfrage(v: { id: string }) {
  const a = await makeUser("pa");
  const b = await makeUser("pb");
  const ta = await makeTeam(a.id, "Pers A");
  const tb = await makeTeam(b.id, "Pers B");
  await db.update(teams).set({ city: "Persort" }).where(inArray(teams.id, [ta.id, tb.id]));
  const others = (await db.select({ id: venues.id }).from(venues).where(eq(venues.active, true))).map((x) => x.id).filter((id) => id !== v.id);
  await db.update(venues).set({ active: false }).where(inArray(venues.id, others));
  const id = await challengeTeam(a.id, ta.id, tb.id);
  await acceptChallenge(b.id, id);
  await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
  const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
  await voteOption(b.id, id, opt.id);
  return { id, restore: () => db.update(venues).set({ active: true }).where(inArray(venues.id, others)) };
}

describe("AC-17: mehrere persönliche Zugänge je Halle", () => {
  it("Kollege lädt ein, beide haben einen EIGENEN Zugang (eigene Zeile, eigenes Konto) und sehen dieselbe Halle", async () => {
    const v = await venue();
    const a = await ersterZugang(v, "z1");
    const b = await kollege(a, v, "z2");
    const rows = await offen(v.id);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.userId))).toEqual(new Set([a.id, b.id]));
    expect(rows.find((r) => r.userId === b.id)?.assignedBy).toBe(a.id); // wer eingeladen hat
    expect(await venueIdsOf(a.id)).toEqual([v.id]);
    expect(await venueIdsOf(b.id)).toEqual([v.id]);
    expect([...(await accessHolders()).get(v.id)!].sort()).toEqual([a.id, b.id].sort());
    expect((await db.select({ m: venues.managerUserId }).from(venues).where(eq(venues.id, v.id)))[0].m).toBe(a.id); // Altfeld = erste Person
  });

  it("Einladen und Entfernen durch die Halle: Rechte aus der Datenbank, fremde Halle und Fremde bekommen dieselbe Meldung; Protokoll ohne Adresse", async () => {
    const v = await venue();
    const w = await venue("fremd");
    const a = await ersterZugang(v, "r1");
    const fremd = await ersterZugang(w, "r2");
    const outsider = await makeUser("r3");
    const mail = "neuer.kollege@test.local";
    await expect(inviteColleague(outsider.id, v.id, mail)).rejects.toThrow(/fehlt dir der Zugang/); // ohne Zugang
    await expect(inviteColleague(fremd.id, v.id, mail)).rejects.toThrow(/fehlt dir der Zugang/); // Zugang zu einer ANDEREN Halle
    await expect(inviteColleague(a.id, "00000000-0000-4000-8000-000000000000", mail)).rejects.toThrow(/fehlt dir der Zugang/); // unbekannte Halle: gleiche Meldung
    const { accessId } = await inviteColleague(a.id, v.id, mail);
    const lst = await listColleagues(a.id, v.id);
    expect(lst.map((z) => z.kind).sort()).toEqual(["active", "invited"]);
    expect(lst.find((z) => z.kind === "invited")).toMatchObject({ invitedEmail: mail, isMe: false });
    expect(await listColleagues(outsider.id, v.id)).toEqual([]); // Fremde sehen nichts, auch nicht die Adresse
    await expect(removeColleague(outsider.id, v.id, accessId)).rejects.toThrow(/fehlt dir der Zugang/);
    await expect(removeColleague(fremd.id, v.id, accessId)).rejects.toThrow(/fehlt dir der Zugang/);
    expect(await offen(v.id)).toHaveLength(2);
    await removeColleague(a.id, v.id, accessId); // Einladung zurückziehen
    expect(await offen(v.id)).toHaveLength(1);
    const log = await db.select().from(auditLog).where(and(eq(auditLog.entity, "venue"), eq(auditLog.entityId, v.id)));
    expect(JSON.stringify(log.map((l) => [l.before, l.after]))).not.toMatch(/@test\.local/);
    expect(log.filter((l) => l.action === "venue.access.invite" && l.actorId === a.id)).toHaveLength(1);
  });

  it("doppelte Einladung, Konto mit Zugang, Admin, gesperrtes und fremde Adresse werden abgewiesen; Obergrenze je Halle", async () => {
    const v = await venue();
    const a = await ersterZugang(v, "d1");
    await inviteColleague(a.id, v.id, "doppelt@test.local");
    await expect(inviteColleague(a.id, v.id, " Doppelt@Test.LOCAL ")).rejects.toThrow(NEUTRAL);
    await expect(inviteColleague(a.id, v.id, a.email)).rejects.toThrow(NEUTRAL); // man selbst
    const admin = await makeUser("d2", "admin");
    await expect(inviteColleague(a.id, v.id, admin.email)).rejects.toThrow(NEUTRAL); // keine Auskunft, dass es ein Admin-Konto ist
    const gesperrt = await makeUser("d3");
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, gesperrt.id));
    await expect(inviteColleague(a.id, v.id, gesperrt.email)).rejects.toThrow(NEUTRAL); // und keine, dass es gesperrt ist
    await expect(inviteVenueManager((await getOwner()).id, v.id, admin.email, "Test")).rejects.toThrow(/Admin-Konto/); // Admin 1 bekommt die genauen Gründe
    await expect(inviteColleague(a.id, v.id, "keine-mail")).rejects.toThrow(/gültige/);
    for (let i = 0; i < MAX_ACCESS_PER_VENUE - 2; i++) await db.insert(venueAccess).values({ venueId: v.id, invitedEmail: `fuell${i}@test.local`, status: "invited" });
    expect(await offen(v.id)).toHaveLength(MAX_ACCESS_PER_VENUE);
    await expect(inviteColleague(a.id, v.id, "elfte@test.local")).rejects.toThrow(/höchstens/);
  });

  it("Rate-Limit: höchstens zehn Einladungen je Person und Stunde", async () => {
    const v = await venue();
    const w = await venue("rl");
    const a = await ersterZugang(v, "l1");
    await db.insert(venueAccess).values({ venueId: w.id, userId: a.id, status: "active", assignedAt: new Date() });
    // zehn Einladungen bei zwei Hallen verteilt (Obergrenze je Halle ist 10): die elfte scheitert am Limit, nicht an der Obergrenze
    for (let i = 0; i < 5; i++) await inviteColleague(a.id, v.id, `rl-a${i}@test.local`);
    for (let i = 0; i < 5; i++) await inviteColleague(a.id, w.id, `rl-b${i}@test.local`);
    await expect(inviteColleague(a.id, v.id, "rl-elf@test.local")).rejects.toThrow(/viele Einladungen/);
  });

  it("die letzte Person kann sich nicht selbst entfernen; mit einem Kollegen geht es; Admin 1 kann den letzten Zugang entziehen", async () => {
    const v = await venue();
    const owner = await getOwner();
    const a = await ersterZugang(v, "s1");
    const lst = await listColleagues(a.id, v.id);
    const meine = lst.find((z) => z.isMe)!;
    await expect(removeColleague(a.id, v.id, meine.id)).rejects.toThrow(/letzte Person/);
    expect(await hasVenueAccess(v.id, a.id)).toBe(true);
    const b = await kollege(a, v, "s2");
    await removeColleague(a.id, v.id, meine.id); // mit Kollegen: erlaubt
    expect(await hasVenueAccess(v.id, a.id)).toBe(false);
    expect(await hasVenueAccess(v.id, b.id)).toBe(true);
    expect((await db.select({ m: venues.managerUserId }).from(venues).where(eq(venues.id, v.id)))[0].m).toBe(b.id); // Altfeld folgt der ersten verbleibenden Person
    const rest = (await listColleagues(b.id, v.id))[0];
    expect(await revokeVenueAccessEntry(owner.id, v.id, rest.id, "Entzug im Test")).toBe(true);
    expect(await offen(v.id)).toHaveLength(0);
    expect(await revokeVenueAccessEntry(owner.id, v.id, rest.id, "nochmal")).toBe(false);
  });

  it("Hallenanfrage: Mitteilung an ALLE aktiven Zugänge, jeder kann antworten, die Person steht in der Antwort; fremder Zugang nicht", async () => {
    const v = await venue("anfrage");
    const w = await venue("anfrage-fremd");
    const a = await ersterZugang(v, "h1");
    const b = await kollege(a, v, "h2");
    const fremd = await ersterZugang(w, "h3");
    const { id, restore } = await anfrage(v);
    try {
      for (const u of [a, b]) {
        const n = await db.select().from(notifications).where(and(eq(notifications.userId, u.id), eq(notifications.type, "hall.request")));
        expect(n.length, `Mitteilung an ${u.id}`).toBeGreaterThan(0);
      }
      expect((await pendingHallInquiries(b.id)).map((q) => q.venueId)).toEqual([v.id]); // beide sehen dieselbe Anfrage
      expect((await pendingHallInquiries(a.id)).map((q) => q.venueId)).toEqual([v.id]);
      expect(await pendingHallInquiries(fremd.id)).toEqual([]);
      await expect(answerHall(fremd.id, id, v.id, true)).rejects.toThrow(/Zugang nicht mehr gültig/);
      await answerHall(b.id, id, v.id, true); // der Kollege antwortet, nicht die erste Person
      const [req] = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id));
      expect(req.answeredBy).toBe(b.id);
      expect(req.status).toBe("confirmed");
      const beleg = (await db.select().from(bookingEvidence).where(and(eq(bookingEvidence.matchId, id), eq(bookingEvidence.kind, "accepted"))))[0];
      const [person] = await db.select().from(evidenceActor).where(eq(evidenceActor.evidenceId, beleg.id));
      expect(person).toMatchObject({ userId: b.id, email: b.email }); // das Beweisprotokoll nennt die entscheidende Person (nicht "die Halle")
      expect(JSON.stringify(beleg)).not.toContain(b.email);
    } finally {
      await restore();
    }
  });

  it("Entzug des einen Zugangs lässt den anderen UND die offene Anfrage unberührt; erst der Entzug des letzten gibt sie frei (unmanaged)", async () => {
    const v = await venue("entzug");
    const a = await ersterZugang(v, "e1");
    const b = await kollege(a, v, "e2");
    const { id, restore } = await anfrage(v);
    try {
      const zeileA = (await listColleagues(b.id, v.id)).find((z) => z.name === a.name)!;
      await removeColleague(b.id, v.id, zeileA.id); // A fliegt raus, B bleibt
      expect(await hasVenueAccess(v.id, a.id)).toBe(false);
      expect(await hasVenueAccess(v.id, b.id)).toBe(true);
      const [req] = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id));
      expect(req.status).toBe("pending"); // nicht freigegeben
      expect((await db.select().from(matches).where(eq(matches.id, id)))[0].vetoStatus).toBe("halls");
      await expect(answerHall(a.id, id, v.id, true)).rejects.toThrow(); // der Entzogene nicht mehr
      const owner = await getOwner();
      const letzte = (await listColleagues(b.id, v.id)).find((z) => z.isMe)!;
      await revokeVenueAccessEntry(owner.id, v.id, letzte.id, "Letzter Zugang im Test");
      const [req2] = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id));
      expect(req2.status).toBe("unmanaged"); // jetzt ohne Zugang: keine stille Ablehnung, das Spiel geht weiter
      expect((await db.select().from(matches).where(eq(matches.id, id)))[0].vetoStatus).not.toBe("halls");
    } finally {
      await restore();
    }
  });

  it("Konto-Löschung einer Person: ihr Zugang endet, Kollege und offene Anfrage bleiben; die letzte Person gibt die Anfrage frei", async () => {
    const v = await venue("loeschung");
    const a = await ersterZugang(v, "k1");
    const b = await kollege(a, v, "k2");
    const { id, restore } = await anfrage(v);
    try {
      await db.transaction((tx) => revokeAccessOfUser(tx, a.id));
      expect(await hasVenueAccess(v.id, a.id)).toBe(false);
      expect(await hasVenueAccess(v.id, b.id)).toBe(true);
      expect((await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id)))[0].status).toBe("pending");
      expect((await db.select({ m: venues.managerUserId }).from(venues).where(eq(venues.id, v.id)))[0].m).toBe(b.id);
      await db.transaction((tx) => revokeAccessOfUser(tx, b.id));
      expect((await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id)))[0].status).toBe("unmanaged");
    } finally {
      await restore();
    }
  });

  it("Fehlversuche (nicht einladbare Adressen) zählen für das Limit: zehn Versuche, dann gesperrt; die Meldungen verraten nichts über Konten", async () => {
    const v = await venue("fehlversuche");
    const a = await ersterZugang(v, "f1");
    const admin = await makeUser("f2", "admin");
    for (let i = 0; i < 10; i++) await expect(inviteColleague(a.id, v.id, admin.email)).rejects.toThrow(NEUTRAL);
    await expect(inviteColleague(a.id, v.id, "frei@test.local")).rejects.toThrow(/viele Einladungen/); // auch eine gültige Adresse ist jetzt gesperrt
    const log = await db.select().from(auditLog).where(and(eq(auditLog.entityId, v.id), eq(auditLog.action, "venue.access.invite_failed")));
    expect(log).toHaveLength(10);
    expect(JSON.stringify(log.map((l) => l.after))).not.toMatch(/@test\.local/);
  });

  it("Gleichzeitigkeit: bei neun Zugängen kommt von zwei gleichzeitigen Einladungen genau eine durch (Obergrenze 10), nie elf", async () => {
    const v = await venue("parallel");
    const a = await ersterZugang(v, "p1");
    for (let i = 0; i < MAX_ACCESS_PER_VENUE - 2; i++) await db.insert(venueAccess).values({ venueId: v.id, invitedEmail: `par${i}@test.local`, status: "invited" });
    expect(await offen(v.id)).toHaveLength(MAX_ACCESS_PER_VENUE - 1);
    const res = await Promise.allSettled([inviteColleague(a.id, v.id, "gleich-a@test.local"), inviteColleague(a.id, v.id, "gleich-b@test.local")]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await offen(v.id)).toHaveLength(MAX_ACCESS_PER_VENUE);
  });

  it("Gleichzeitigkeit: zwei Einladungen derselben Adresse gleichzeitig ergeben eine; zwei gleichzeitige Logins lösen die Einladung genau einmal ein", async () => {
    const v = await venue("parallel2");
    const a = await ersterZugang(v, "q1");
    const res = await Promise.allSettled([inviteColleague(a.id, v.id, "doppelt-par@test.local"), inviteColleague(a.id, v.id, "DOPPELT-par@test.local")]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const m = await makeUser("q2");
    await inviteColleague(a.id, v.id, m.email);
    const logins = await Promise.all([login(m), login(m)]);
    expect(logins.reduce((x, y) => x + y, 0)).toBe(1);
    expect((await offen(v.id)).filter((r) => r.userId === m.id)).toHaveLength(1);
  });

  it("Fehlversuche gleichzeitig: zwölf parallele Versuche einer Person ergeben genau zehn protokollierte Fehlversuche (Limit exakt, nicht zurückgerollt), die übrigen scheitern am Limit", async () => {
    const v = await venue("fehl-parallel");
    const a = await ersterZugang(v, "g1");
    const admin = await makeUser("g2", "admin");
    const res = await Promise.allSettled(Array.from({ length: 12 }, () => inviteColleague(a.id, v.id, admin.email)));
    const meldungen = res.map((r) => (r.status === "rejected" ? String(r.reason.message) : "ok"));
    expect(meldungen.filter((m) => m === NEUTRAL)).toHaveLength(10);
    expect(meldungen.filter((m) => /viele Einladungen/.test(m))).toHaveLength(2);
    const log = await db.select().from(auditLog).where(and(eq(auditLog.entityId, v.id), eq(auditLog.action, "venue.access.invite_failed")));
    expect(log).toHaveLength(10);
  });

  it("gleicher Ablauf für Admin, gesperrt, schon Zugang und unbekannte Adresse: überall wird zuerst bereinigt und gezählt, erst am Ende entschieden (abgelaufene Einladung wird auch bei einer Abweisung entzogen)", async () => {
    const v = await venue("ablauf");
    const a = await ersterZugang(v, "h1");
    const admin = await makeUser("h2", "admin");
    const gesperrt = await makeUser("h3");
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, gesperrt.id));
    const adressen = [admin.email, gesperrt.email, a.email, "gibt-es-nicht@test.local"];
    for (const adresse of adressen) {
      await db.insert(venueAccess).values({ venueId: v.id, invitedEmail: "alt-" + adresse, status: "invited", invitedAt: new Date(Date.now() - 20 * 86_400_000) });
      const vorher = (await offen(v.id)).length;
      if (adresse === "gibt-es-nicht@test.local") await inviteColleague(a.id, v.id, adresse);
      else await expect(inviteColleague(a.id, v.id, adresse)).rejects.toThrow(NEUTRAL);
      const abgelaufen = (await db.select().from(venueAccess).where(eq(venueAccess.venueId, v.id))).filter((r) => r.invitedAt.getTime() < Date.now() - 15 * 86_400_000 && r.status !== "revoked");
      expect(abgelaufen, `abgelaufene Einladung nach Versuch mit ${adresse}`).toHaveLength(0); // bei Abweisung genauso bereinigt wie bei Erfolg
      expect(vorher).toBeGreaterThan(0);
    }
  });
});
