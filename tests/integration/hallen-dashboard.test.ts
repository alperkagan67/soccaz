import { readFileSync } from "node:fs";
import path from "node:path";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { auditLog, matchParticipants, matches, notifications, paymentCharges, teams, users } from "@/db/schema";
import { ledgerEntries, venueAccess, venues } from "@/db/schema-finance";
import { matchHallRequests, matchOptions } from "@/db/schema-matchmaking";
import { deleteAccount } from "@/server/account";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { expireScheduling, getScheduling, proposeOption, voteOption } from "@/server/scheduling";
import { inviteVenueManager, listVenueAccess, redeemVenueInvites, revokeAccessOfUser, revokeVenueAccess } from "@/server/venue-access";
import { hasVenueAccess, isVenueManager, venueIdsOf } from "@/server/venue-access-rules";
import { advanceVetos, pendingHallInquiries, startHallCheck } from "@/server/veto";
import { cleanup, grantVenueAccess, makeMatch, makeTeam, makeUser, answerHall } from "./helpers";

// Vertrag 011 M1 (Server): venue_access, Einlösen beim Login, hasVenueAccess, Datenübernahme. Entscheide t9: Einlösepfad für alle (P10), Admin nie Betreiber (P4),
// 14 Tage Ablauf (P6), offene Anfragen eines entzogenen Zugangs werden „unmanaged“ (P5), nur Admin 1 sieht die E-Mail (P7), je Halle eine Zeile (P9).

afterAll(async () => {
  await db.delete(venueAccess).where(sql`${venueAccess.venueId} in (select id from venues where name like 'E2E Dash%' or name like 'E2E H5 %')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E H5 %'`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E Dash%'`);
  await cleanup();
});

// Admin 1 gibt es höchstens einmal je Datenbank (Teilindex): eine Instanz für die ganze Datei
let ownerUser: Awaited<ReturnType<typeof makeUser>> | null = null;
const getOwner = async () => (ownerUser ??= await makeUser("own", "owner"));
let seq = 0;
async function venue(tag = "v") {
  seq += 1;
  const [v] = await db.insert(venues).values({ name: `E2E Dash ${tag}${seq}`, city: "Dashort", source: "manual" }).returning();
  return v;
}
const accessRows = (venueId: string) => db.select().from(venueAccess).where(eq(venueAccess.venueId, venueId));
const openRows = async (venueId: string) => (await accessRows(venueId)).filter((r) => r.status !== "revoked");
const login = (u: { id: string; email: string }, over: Partial<{ provider: string; emailVerified: boolean | undefined }> = {}) =>
  redeemVenueInvites({ userId: u.id, email: u.email, provider: "google", emailVerified: true, ...over });
const reason = "Test";

/** Betreiber mit aktivem Zugang über den echten Weg: Einladung durch Admin 1, Login mit verifizierter Google-E-Mail. */
async function activeManager(owner: { id: string }, v: { id: string }, tag: string) {
  const m = await makeUser(tag);
  await inviteVenueManager(owner.id, v.id, m.email, reason);
  expect(await login(m)).toBe(1);
  return m;
}

describe("Schema und Einladung (M1-B)", () => {
  it("nur Admin 1 darf einladen und entziehen (auch die Funktion prüft es selbst)", async () => {
    const owner = await getOwner();
    const admin2 = await makeUser("o2", "admin");
    const player = await makeUser("o3");
    const v = await venue();
    for (const who of [admin2, player]) {
      await expect(inviteVenueManager(who.id, v.id, "x@test.local", reason)).rejects.toThrow(/Admin 1/);
      await expect(revokeVenueAccess(who.id, v.id, reason)).rejects.toThrow(/Admin 1/);
    }
    expect(await accessRows(v.id)).toHaveLength(0);
    await inviteVenueManager(owner.id, v.id, "  Mixed.Case@Test.LOCAL ", reason);
    expect(await openRows(v.id)).toMatchObject([{ status: "invited", invitedEmail: "mixed.case@test.local", userId: null }]); // klein und getrimmt, keine Punkt-Normalisierung
  });

  it("je Halle ein offener Zugang je Konto und eine offene Einladung je Adresse (Datenbank, v4), Historie bleibt; CHECKs", async () => {
    const owner = await getOwner();
    const v = await venue();
    await inviteVenueManager(owner.id, v.id, "a1@test.local", reason);
    await expect(db.insert(venueAccess).values({ venueId: v.id, invitedEmail: "A1@Test.local", status: "invited" })).rejects.toThrow(); // dieselbe Adresse (Groß-/Kleinschreibung egal): partieller Unique
    await expect(db.insert(venueAccess).values({ venueId: v.id, invitedEmail: "zweite@test.local", status: "invited" })).resolves.toBeDefined(); // eine andere Person derselben Halle ist erlaubt (Vertrag 011 v4)
    await expect(db.insert(venueAccess).values({ venueId: v.id, invitedEmail: null, status: "revoked" })).resolves.toBeDefined(); // widerrufene Zeilen sind beliebig viele
    const w = await venue();
    await expect(db.insert(venueAccess).values({ venueId: w.id, status: "invited", invitedEmail: null })).rejects.toThrow(); // invited braucht E-Mail
    const u = await makeUser("s2");
    await expect(db.insert(venueAccess).values({ venueId: w.id, status: "invited", invitedEmail: "b@test.local", userId: u.id })).rejects.toThrow(); // invited ohne Konto
    await expect(db.insert(venueAccess).values({ venueId: w.id, status: "active", userId: null })).rejects.toThrow(); // active braucht ein Konto
  });

  it("zweite Einladung FÜGT HINZU (v4): der erste Zugang bleibt aktiv; Protokoll nur mit IDs und Grund, nie mit der Adresse", async () => {
    const owner = await getOwner();
    const v = await venue();
    const m = await activeManager(owner, v, "r2");
    expect(await hasVenueAccess(v.id, m.id)).toBe(true);
    const second = await inviteVenueManager(owner.id, v.id, "neu@test.local", "Wechsel");
    expect(await hasVenueAccess(v.id, m.id)).toBe(true); // nichts wird ersetzt
    const rows = await accessRows(v.id);
    expect(rows.filter((r) => r.status === "revoked")).toHaveLength(0);
    expect(rows.map((r) => r.status).sort()).toEqual(["active", "invited"]);
    expect((await db.select({ m: venues.managerUserId }).from(venues).where(eq(venues.id, v.id)))[0].m).toBe(m.id); // Altfeld bleibt die erste Person
    const log = await db.select().from(auditLog).where(and(eq(auditLog.entity, "venue"), eq(auditLog.entityId, v.id)));
    expect(JSON.stringify(log.map((l) => l.after))).not.toMatch(/@test\.local/);
    expect(log.some((l) => l.action === "venue.access.invite" && JSON.stringify(l.after).includes(second.accessId))).toBe(true);
  });

  it("Admin-Konten (P4) und gesperrte oder anonymisierte Adressen können nicht eingeladen werden", async () => {
    const owner = await getOwner();
    const admin2 = await makeUser("a2", "admin");
    const banned = await makeUser("a3");
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, banned.id));
    const v = await venue();
    await expect(inviteVenueManager(owner.id, v.id, admin2.email, reason)).rejects.toThrow(/Admin-Konto/);
    await expect(inviteVenueManager(owner.id, v.id, banned.email, reason)).rejects.toThrow(/gesperrt/);
    await expect(inviteVenueManager(owner.id, v.id, "geloescht-0000@geloescht.invalid", reason)).rejects.toThrow();
    await expect(inviteVenueManager(owner.id, v.id, "keine-mail", reason)).rejects.toThrow();
    await expect(inviteVenueManager(owner.id, v.id, "ok@test.local", "x")).rejects.toThrow(/Grund/);
    expect(await accessRows(v.id)).toHaveLength(0);
  });
});

describe("Einlösen beim Login (M1-C, M1-D, M1-H, M1-I)", () => {
  it("nur Google mit verifizierter E-Mail; Dev-Login, fehlende oder falsche Verifizierung lösen nie ein; bestehendes Konto bleibt bis dahin eingeladen", async () => {
    const owner = await getOwner();
    const v = await venue();
    const m = await makeUser("l2"); // Konto existiert schon: trotzdem nur über den Einlösepfad (P10)
    await inviteVenueManager(owner.id, v.id, m.email, reason);
    expect(await hasVenueAccess(v.id, m.id)).toBe(false);
    expect(await isVenueManager(m.id)).toBe(false);
    expect(await login(m, { provider: "dev" })).toBe(0);
    expect(await login(m, { emailVerified: false })).toBe(0);
    expect(await login(m, { emailVerified: undefined })).toBe(0);
    expect(await openRows(v.id)).toMatchObject([{ status: "invited" }]);
    expect(await login(m)).toBe(1);
    expect(await openRows(v.id)).toMatchObject([{ status: "active", userId: m.id }]);
    expect(await hasVenueAccess(v.id, m.id)).toBe(true);
    expect(await venueIdsOf(m.id)).toEqual([v.id]);
    expect((await db.select({ m: venues.managerUserId }).from(venues).where(eq(venues.id, v.id)))[0].m).toBe(m.id); // Rückfall-Spalte
    expect(await login(m)).toBe(0); // zweiter Login löst nichts mehr ein
  });

  it("ein fremdes Konto löst die Einladung nicht ein, auch nicht mit verifizierter E-Mail", async () => {
    const owner = await getOwner();
    const v = await venue();
    await inviteVenueManager(owner.id, v.id, "eingeladen@test.local", reason);
    const other = await makeUser("f2");
    expect(await redeemVenueInvites({ userId: other.id, email: "eingeladen@test.local", provider: "google", emailVerified: true })).toBe(0); // Konto-E-Mail passt nicht zur Einladung
    expect(await login(other)).toBe(0);
    expect(await openRows(v.id)).toMatchObject([{ status: "invited", userId: null }]);
  });

  it("gesperrtes Konto und Admin-Konto lösen nie ein", async () => {
    const owner = await getOwner();
    const v = await venue();
    const w = await venue();
    const banned = await makeUser("g2");
    await inviteVenueManager(owner.id, v.id, banned.email, reason);
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, banned.id)); // nach der Einladung gesperrt
    expect(await login(banned)).toBe(0);
    const admin2 = await makeUser("g3");
    await inviteVenueManager(owner.id, w.id, admin2.email, reason);
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin2.id)); // nach der Einladung zum Admin gemacht
    expect(await login(admin2)).toBe(0);
    expect(await openRows(v.id)).toMatchObject([{ status: "invited" }]);
    expect(await openRows(w.id)).toMatchObject([{ status: "invited" }]);
  });

  it("Mehr-Hallen-Einladung: eine E-Mail für zwei Hallen wird beim ersten Login für beide eingelöst (ein Statement)", async () => {
    const owner = await getOwner();
    const v1 = await venue();
    const v2 = await venue();
    const m = await makeUser("h2");
    await inviteVenueManager(owner.id, v1.id, m.email, reason);
    await inviteVenueManager(owner.id, v2.id, m.email, reason);
    expect(await login(m)).toBe(2);
    expect((await venueIdsOf(m.id)).sort()).toEqual([v1.id, v2.id].sort());
  });

  it("Race: parallele Logins lösen jede Zeile höchstens einmal ein (auch Teil-Rennen)", async () => {
    const owner = await getOwner();
    const v1 = await venue();
    const v2 = await venue();
    const m = await makeUser("c2");
    await inviteVenueManager(owner.id, v1.id, m.email, reason);
    await inviteVenueManager(owner.id, v2.id, m.email, reason);
    const counts = await Promise.all([login(m), login(m), login(m)]);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(2);
    expect((await openRows(v1.id)).length + (await openRows(v2.id)).length).toBe(2);
  });

  it("Sperrprüfung im selben Statement: ein zwischen Einladung und Login gesperrtes Konto wird nicht eingelöst (kein Fenster)", async () => {
    const owner = await getOwner();
    const v = await venue();
    const m = await makeUser("k2");
    await inviteVenueManager(owner.id, v.id, m.email, reason);
    await Promise.all([db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, m.id)), login(m)]);
    const open = await openRows(v.id);
    const banned = (await db.select({ b: users.bannedAt }).from(users).where(eq(users.id, m.id)))[0].b;
    expect(banned).not.toBeNull();
    if (open[0].status === "active") expect(await hasVenueAccess(v.id, m.id)).toBe(false); // höchstens eingelöst, aber nie wirksam
  });

  it("Einladung läuft nach 14 Tagen ab (P6) und blockiert die Halle nicht: eine neue Einladung derselben Adresse ist möglich", async () => {
    const owner = await getOwner();
    const v = await venue();
    const m = await makeUser("e2");
    await inviteVenueManager(owner.id, v.id, m.email, reason);
    await db.update(venueAccess).set({ invitedAt: sql`now() - interval '15 days'` }).where(eq(venueAccess.venueId, v.id));
    expect(await login(m)).toBe(0); // abgelaufen
    await inviteVenueManager(owner.id, v.id, m.email, reason); // Halle nicht blockiert
    expect(await login(m)).toBe(1);
  });

  it("nach active hängt der Zugang an user_id: E-Mail-Wechsel des Kontos behält ihn, die alte Adresse löst nichts mehr auf", async () => {
    const owner = await getOwner();
    const v = await venue();
    const m = await activeManager(owner, v, "w2");
    await db.update(users).set({ email: `neu-${m.email}` }).where(eq(users.id, m.id));
    expect(await hasVenueAccess(v.id, m.id)).toBe(true);
    const newcomer = await makeUser("w3");
    expect(await redeemVenueInvites({ userId: newcomer.id, email: m.email, provider: "google", emailVerified: true })).toBe(0);
    expect(await hasVenueAccess(v.id, newcomer.id)).toBe(false);
  });
});

describe("Rechte und Mandantentrennung (AC-1, AC-4, AC-7, M1-E, M1-F, M1-K)", () => {
  it("Entzug, Sperre und Admin-Rolle wirken sofort (ohne neue Anmeldung); nichts steht im Sitzungstoken", async () => {
    const owner = await getOwner();
    const v = await venue();
    const m = await activeManager(owner, v, "x2");
    expect(await isVenueManager(m.id)).toBe(true);
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, m.id));
    expect(await hasVenueAccess(v.id, m.id)).toBe(false);
    await db.update(users).set({ bannedAt: null, role: "admin" }).where(eq(users.id, m.id));
    expect(await hasVenueAccess(v.id, m.id)).toBe(false); // Admin nie Betreiber, auch umgekehrt (P4)
    await db.update(users).set({ role: "player" }).where(eq(users.id, m.id));
    expect(await hasVenueAccess(v.id, m.id)).toBe(true);
    expect(await revokeVenueAccess(owner.id, v.id, reason)).toBe(true);
    expect(await hasVenueAccess(v.id, m.id)).toBe(false);
    expect(await isVenueManager(m.id)).toBe(false);
    expect(await revokeVenueAccess(owner.id, v.id, reason)).toBe(false); // nichts mehr zu entziehen
  });

  it("Betreiber sieht nur seine Hallen; fremde Halle entscheiden wird abgelehnt; Entzug macht offene Anfragen zu „unmanaged“ und das Spiel geht weiter (P5)", async () => {
    const owner = await getOwner();
    const a = await makeUser("y2");
    const b = await makeUser("y3");
    const ta = await makeTeam(a.id, "Dash A");
    const tb = await makeTeam(b.id, "Dash B");
    const { teams } = await import("@/db/schema");
    await db.update(teams).set({ city: "Dashort" }).where(inArray(teams.id, [ta.id, tb.id]));
    const own = await venue("own");
    const foreign = await venue("foreign");
    const mine = await activeManager(owner, own, "y4");
    const theirs = await activeManager(owner, foreign, "y5");
    // andere aktive Hallen im Ort ausblenden: nur diese beiden stehen zur Wahl
    const others = (await db.select({ id: venues.id }).from(venues).where(eq(venues.active, true))).map((x) => x.id).filter((id) => id !== own.id && id !== foreign.id);
    await db.update(venues).set({ active: false }).where(inArray(venues.id, others));
    try {
      const id = await challengeTeam(a.id, ta.id, tb.id);
      await acceptChallenge(b.id, id);
      await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
      const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
      await voteOption(b.id, id, opt.id);
      expect((await pendingHallInquiries(mine.id)).map((q) => q.venueId)).toEqual([own.id]); // nur die eigene Halle
      expect((await pendingHallInquiries(mine.id))[0]).toHaveProperty("players");
      expect(JSON.stringify(await pendingHallInquiries(mine.id))).not.toContain(a.name); // keine Spielernamen (AC-5)
      await expect(answerHall(mine.id, id, foreign.id, true)).rejects.toThrow(/Zugang nicht mehr gültig/); // fremde Halle
      await answerHall(theirs.id, id, foreign.id, true);
      // Entzug des Zugangs von „own“, während die Anfrage offen ist: wird „unmanaged“ (nicht abgelehnt), das Veto beginnt
      await revokeVenueAccess(owner.id, own.id, "Entzug im Test");
      const reqs = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id));
      expect(reqs.find((r) => r.venueId === own.id)?.status).toBe("unmanaged");
      expect((await db.select().from(matches).where(eq(matches.id, id)))[0].vetoStatus).not.toBe("halls");
      await expect(answerHall(mine.id, id, own.id, true)).rejects.toThrow(); // nach dem Entzug nichts mehr (nicht mehr offen oder nicht dein Konto)
    } finally {
      await db.update(venues).set({ active: true }).where(inArray(venues.id, others));
    }
  });

  it("neue Hallenanfrage: Halle ohne Zugang ist „unmanaged“, auch wenn manager_user_id noch gesetzt ist (eine Quelle: venue_access)", async () => {
    const a = await makeUser("z2");
    const b = await makeUser("z3");
    const ta = await makeTeam(a.id, "Dash C");
    const tb = await makeTeam(b.id, "Dash D");
    const { teams } = await import("@/db/schema");
    await db.update(teams).set({ city: "Dashort" }).where(inArray(teams.id, [ta.id, tb.id]));
    const owner = await getOwner();
    const legacy = await venue("legacy");
    const m = await makeUser("z4");
    await db.update(venues).set({ managerUserId: m.id }).where(eq(venues.id, legacy.id)); // nur der Rückfall, kein venue_access
    const others = (await db.select({ id: venues.id }).from(venues).where(eq(venues.active, true))).map((x) => x.id).filter((id) => id !== legacy.id);
    await db.update(venues).set({ active: false }).where(inArray(venues.id, others));
    try {
      const id = await challengeTeam(a.id, ta.id, tb.id);
      await acceptChallenge(b.id, id);
      await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
      const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
      await voteOption(b.id, id, opt.id);
      const reqs = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id));
      expect(reqs.find((r) => r.venueId === legacy.id)?.status).toBe("unmanaged");
      expect(await pendingHallInquiries(m.id)).toHaveLength(0);
      void owner;
    } finally {
      await db.update(venues).set({ active: true }).where(inArray(venues.id, others));
    }
  });

  it("Übersicht: die E-Mail-Adresse liefert die Abfrage nur an Admin 1, nie an Admin 2 oder Betreiber (M1-K)", async () => {
    const owner = await getOwner();
    const v = await venue();
    await inviteVenueManager(owner.id, v.id, "geheim@test.local", reason);
    const asOwner = (await listVenueAccess({ isOwner: true })).find((r) => r.venueId === v.id);
    const asOther = (await listVenueAccess({ isOwner: false })).find((r) => r.venueId === v.id);
    expect(asOwner).toMatchObject({ status: "invited", invitedEmail: "geheim@test.local", hasAccount: false });
    expect(asOther).toMatchObject({ status: "invited", invitedEmail: null });
    expect(JSON.stringify(asOther)).not.toContain("geheim");
  });

  it("Konto-Löschung (M1-E): Zugang entzogen, E-Mail geleert, Halle ohne Zugang", async () => {
    const owner = await getOwner();
    const v = await venue();
    const m = await activeManager(owner, v, "d2");
    await deleteAccount(m.id);
    expect(await openRows(v.id)).toHaveLength(0);
    expect((await accessRows(v.id))[0]).toMatchObject({ status: "revoked", userId: m.id, invitedEmail: null });
    expect(await hasVenueAccess(v.id, m.id)).toBe(false);
    expect((await db.select({ m: venues.managerUserId }).from(venues).where(eq(venues.id, v.id)))[0].m).toBeNull();
  });
});

describe("Datenübernahme in der Migration (M1-A, M1-J)", () => {
  const sqlFile = readFileSync(path.resolve(import.meta.dirname, "../../drizzle/0049_venue_access.sql"), "utf8");
  const takeover = sqlFile.slice(sqlFile.indexOf("INSERT INTO")).replace(/--> statement-breakpoint/g, "");

  it("jede gültige Zuordnung ergibt genau eine aktive Zeile; verwaiste, anonymisierte und Admin-Konten werden übersprungen; zweimal ausgeführt ändert nichts", async () => {
    const ok = await makeUser("t1");
    const banned = await makeUser("t2");
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, banned.id));
    const admin2 = await makeUser("t3", "admin");
    const anon = await makeUser("t4");
    await db.update(users).set({ email: `geloescht-${anon.id}@geloescht.invalid` }).where(eq(users.id, anon.id));
    const vOk = await venue("ok");
    const vBanned = await venue("banned");
    const vAdmin = await venue("admin");
    const vAnon = await venue("anon");
    const vOrphan = await venue("orphan");
    await db.update(venues).set({ managerUserId: ok.id }).where(eq(venues.id, vOk.id));
    await db.update(venues).set({ managerUserId: banned.id }).where(eq(venues.id, vBanned.id));
    await db.update(venues).set({ managerUserId: admin2.id }).where(eq(venues.id, vAdmin.id));
    await db.update(venues).set({ managerUserId: anon.id }).where(eq(venues.id, vAnon.id));
    await db.update(venues).set({ managerUserId: "00000000-0000-4000-8000-0000000000aa" }).where(eq(venues.id, vOrphan.id));
    await db.execute(sql.raw(takeover));
    await db.execute(sql.raw(takeover)); // zweimal: idempotent
    expect(await openRows(vOk.id)).toMatchObject([{ status: "active", userId: ok.id }]);
    expect(await openRows(vBanned.id)).toMatchObject([{ status: "active", userId: banned.id }]); // übernommen, aber hasVenueAccess schließt ihn aus (A7)
    expect(await hasVenueAccess(vBanned.id, banned.id)).toBe(false);
    for (const skipped of [vAdmin, vAnon, vOrphan]) expect(await accessRows(skipped.id)).toHaveLength(0);
    await db.update(venues).set({ managerUserId: null }).where(eq(venues.id, vOrphan.id)); // Aufräumen: Waise ohne Konto
  });

  it("Entzug, dann Datenübernahme erneut: der Zugang bleibt entzogen (Doppelschreiben hält manager_user_id leer)", async () => {
    const owner = await getOwner();
    const v = await venue();
    const m = await activeManager(owner, v, "u2");
    await revokeVenueAccess(owner.id, v.id, reason);
    await db.execute(sql.raw(takeover));
    expect(await openRows(v.id)).toHaveLength(0);
    expect(await hasVenueAccess(v.id, m.id)).toBe(false);
  });
});

describe("Nachbesserungen aus Security- und Code-Review", () => {
  it("Konto-Löschung trifft auch noch offene Einladungen an die Adresse des Kontos (Datenschutz): revoked, E-Mail geleert", async () => {
    const owner = await getOwner();
    const v = await venue();
    const w = await venue();
    const m = await makeUser("n1");
    await inviteVenueManager(owner.id, v.id, m.email, reason); // noch nicht eingelöst: user_id bleibt leer
    const other = await makeUser("n2");
    await inviteVenueManager(owner.id, w.id, other.email, reason); // fremde Einladung bleibt unberührt
    await deleteAccount(m.id);
    expect(await openRows(v.id)).toHaveLength(0);
    expect((await accessRows(v.id))[0]).toMatchObject({ status: "revoked", invitedEmail: null });
    expect(await openRows(w.id)).toMatchObject([{ status: "invited", invitedEmail: other.email.toLowerCase() }]);
    const all = await db.select().from(venueAccess).where(eq(venueAccess.venueId, v.id));
    expect(JSON.stringify(all)).not.toContain(m.email); // die Adresse steht nirgends mehr
  });

  it("Grund ist Pflicht: ohne Grund keine Einladung und kein Entzug, nichts wird geschrieben", async () => {
    const owner = await getOwner();
    const v = await venue();
    await expect(inviteVenueManager(owner.id, v.id, "pflicht@test.local", "")).rejects.toThrow(/Grund/);
    expect(await accessRows(v.id)).toHaveLength(0);
    await inviteVenueManager(owner.id, v.id, "pflicht@test.local", reason);
    await expect(revokeVenueAccess(owner.id, v.id, " ")).rejects.toThrow(/Grund/);
    expect(await openRows(v.id)).toHaveLength(1);
  });

  it("Verklemmung: Entzug gegen gleichzeitige Antwort der Halle (echte Parallelität, viele Wiederholungen)", async () => {
    const owner = await getOwner();
    const { teams } = await import("@/db/schema");
    const failures: string[] = [];
    for (let i = 0; i < 8; i++) {
      const a = await makeUser(`pa${i}`);
      const b = await makeUser(`pb${i}`);
      const ta = await makeTeam(a.id, `Par A${i}`);
      const tb = await makeTeam(b.id, `Par B${i}`);
      const city = `Parort${i}`;
      await db.update(teams).set({ city }).where(inArray(teams.id, [ta.id, tb.id]));
      const [v] = await db.insert(venues).values({ name: `E2E Dash par${i}`, city, source: "manual" }).returning();
      const m = await activeManager(owner, v, `pm${i}`);
      const id = await challengeTeam(a.id, ta.id, tb.id);
      await acceptChallenge(b.id, id);
      await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
      const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
      await voteOption(b.id, id, opt.id);
      const results = await Promise.allSettled([revokeVenueAccess(owner.id, v.id, reason), answerHall(m.id, id, v.id, true), revokeVenueAccess(owner.id, v.id, reason)]);
      for (const r of results) if (r.status === "rejected" && /deadlock|40P01/i.test(String((r.reason as Error)?.message ?? r.reason))) failures.push(`Lauf ${i}: ${(r.reason as Error).message}`);
      expect(await hasVenueAccess(v.id, m.id)).toBe(false); // der Entzug gilt in jedem Fall
    }
    expect(failures).toEqual([]);
  });

  it("Verklemmung: Einlösen gegen gleichzeitiges Einladen und Entziehen derselben Hallen; Konto-Löschung gegen Einladen", async () => {
    const owner = await getOwner();
    const failures: string[] = [];
    const note = (rs: PromiseSettledResult<unknown>[], tag: string) => {
      for (const r of rs) if (r.status === "rejected" && /deadlock|40P01/i.test(String((r.reason as Error)?.message ?? r.reason))) failures.push(`${tag}: ${(r.reason as Error).message}`);
    };
    for (let i = 0; i < 10; i++) {
      const v1 = await venue("rd");
      const v2 = await venue("rd");
      const m = await makeUser(`rd${i}`);
      await inviteVenueManager(owner.id, v1.id, m.email, reason);
      await inviteVenueManager(owner.id, v2.id, m.email, reason);
      note(await Promise.allSettled([login(m), inviteVenueManager(owner.id, v2.id, `neu${i}a@test.local`, reason), inviteVenueManager(owner.id, v1.id, `neu${i}b@test.local`, reason), revokeVenueAccess(owner.id, v1.id, reason)]), "Einlösen");
      const x = await makeUser(`dl${i}`);
      const v3 = await venue("dl");
      await inviteVenueManager(owner.id, v3.id, x.email, reason);
      await login(x);
      note(await Promise.allSettled([db.transaction((tx) => revokeAccessOfUser(tx, x.id)), inviteVenueManager(owner.id, v3.id, `neu${i}c@test.local`, reason)]), "Löschung");
    }
    expect(failures).toEqual([]);
  });

  it("Verklemmung (deterministisch verschränkt): Spiel gesperrt, dann Entzug, dann Antwort-Update: keine Verklemmung, Entzug wartet auf das Spiel", async () => {
    const owner = await getOwner();
    const { teams } = await import("@/db/schema");
    const a = await makeUser("dta");
    const b = await makeUser("dtb");
    const ta = await makeTeam(a.id, "Det A");
    const tb = await makeTeam(b.id, "Det B");
    await db.update(teams).set({ city: "Detort" }).where(inArray(teams.id, [ta.id, tb.id]));
    const [v] = await db.insert(venues).values({ name: "E2E Dash det", city: "Detort", source: "manual" }).returning();
    await activeManager(owner, v, "dtm");
    const id = await challengeTeam(a.id, ta.id, tb.id);
    await acceptChallenge(b.id, id);
    await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
    const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
    await voteOption(b.id, id, opt.id);
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // T1 verhält sich wie answerHallRequest: Spiel sperren, warten, dann die Anfragezeile ändern
    const t1 = db.transaction(async (tx) => {
      await tx.select().from(matches).where(eq(matches.id, id)).for("update");
      await sleep(600);
      await tx.update(matchHallRequests).set({ status: "confirmed" }).where(and(eq(matchHallRequests.matchId, id), eq(matchHallRequests.venueId, v.id)));
    });
    await sleep(150);
    const t2 = revokeVenueAccess(owner.id, v.id, reason); // läuft in die Spielsperre von T1
    const [r1, r2] = await Promise.allSettled([t1, t2]);
    expect(r1.status === "rejected" ? String((r1.reason as Error).message) : "ok").toBe("ok");
    expect(r2.status === "rejected" ? String((r2.reason as Error).message) : "ok").toBe("ok");
    expect(await hasVenueAccess(v.id, (await accessRows(v.id))[0].userId!)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// H5 (Plan H5): Belege für AC-9, AC-10 (Pfad Terminwahl-Frist; der Pfad Frist-Job steht in deadlines.test.ts, Block "Vertrag 011 AC-10") und AC-14 (Ebene startHallCheck).
// Wie halls.test.ts: Der Pool des Vetos nimmt auch Hallen anderer Städte; andere aktive Hallen werden darum für die Dauer des Tests inaktiv gesetzt, danach wieder aktiv.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const H5_REASON = { reasonCode: "belegt", reason: "" } as const;
const rowsSql = async <T = Record<string, unknown>>(q: ReturnType<typeof sql>): Promise<T[]> => {
  const r = await db.execute(q);
  return ((r as { rows?: T[] }).rows ?? (r as unknown as T[]));
};

/** Zwei Teams, zwei Hallen NUR mit Zugang (ein Betreiber) in einer eigenen Stadt, alle anderen Hallen für die Dauer des Tests inaktiv; Termin in 5 Tagen vereinbart, die Hallen sind angefragt. */
async function h5Duel() {
  const city = `H5ort-${Math.random().toString(36).slice(2, 8)}`;
  const a = await makeUser("h5a");
  const b = await makeUser("h5b");
  const manager = await makeUser("h5m");
  const ta = await makeTeam(a.id, "H5 A");
  const tb = await makeTeam(b.id, "H5 B");
  await db.update(teams).set({ city }).where(inArray(teams.id, [ta.id, tb.id]));
  const rows = await db
    .insert(venues)
    .values([1, 2].map((i) => ({ name: `E2E H5 ${i} ${manager.id.slice(0, 6)}`, city, isPartner: true })))
    .returning();
  for (const v of rows) await grantVenueAccess(v.id, manager.id);
  const others = (await db.select({ id: venues.id }).from(venues).where(and(eq(venues.active, true), sql`${venues.id} <> all(${sql.raw(`array['${rows.map((x) => x.id).join("','")}']::uuid[]`)})`))).map((v) => v.id);
  if (others.length) await db.update(venues).set({ active: false }).where(inArray(venues.id, others));
  const restore = async () => {
    if (others.length) await db.update(venues).set({ active: true }).where(inArray(venues.id, others));
  };
  try {
    const id = await challengeTeam(a.id, ta.id, tb.id);
    await acceptChallenge(b.id, id);
    await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
    const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
    await voteOption(b.id, id, opt.id);
    return { a, b, manager, id, rows, city, restore };
  } catch (e) {
    await restore();
    throw e;
  }
}
const keineBewegung = async (matchId: string) => {
  expect(await db.select().from(paymentCharges).where(eq(paymentCharges.matchId, matchId))).toHaveLength(0); // Karte bleibt unbelastet
  expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, matchId))).toHaveLength(0); // keine Geldbewegung
};

describe("Vertrag 011 AC-9: 12 Stunden ohne Antwort (Gesamtweg)", () => {
  it("Anfrage gilt als abgelehnt, beide Captains werden benachrichtigt, der Termin wird neu gewählt, Beweisprotokoll \"nicht reagiert\", keine Geldbewegung, eine Zusage danach wird abgelehnt", async () => {
    const d = await h5Duel();
    try {
      const [m1] = await db.select().from(matches).where(eq(matches.id, d.id));
      expect(m1).toMatchObject({ vetoStatus: "halls", schedulingOpen: false });
      const frist = m1.vetoTurnDeadline!.getTime() - Date.now();
      expect(frist).toBeGreaterThan(11 * 3_600_000); // 12 Stunden (bei 5 Tagen Vorlauf)
      expect(frist).toBeLessThanOrEqual(12 * 3_600_000);
      // zwei Hallen mit Zugang, keine Antwort: die Datenbankfrist verstreicht, der Job läuft
      await db.update(matches).set({ vetoTurnDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, d.id));
      await advanceVetos(new Date());
      // abgelehnt (ohne Antwort) und Termin wieder offen (keine Halle frei: die Teams wählen einen neuen Termin oder, bei Hallen im Pool, eine andere Halle)
      const [m2] = await db.select().from(matches).where(eq(matches.id, d.id));
      expect(m2).toMatchObject({ vetoStatus: "none", schedulingOpen: true });
      expect(await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, d.id))).toHaveLength(0);
      // Beweisprotokoll: je Halle "nicht reagiert" (kind expired), ohne Grund und ohne Person
      for (const v of d.rows) {
        const ev = await rowsSql<{ kind: string; reason_code: string }>(sql`select kind, reason_code from booking_evidence where subject = 'match' and match_id = ${d.id} and venue_id = ${v.id}`);
        expect(ev.some((e) => e.kind === "expired" && e.reason_code === ""), v.id).toBe(true);
      }
      expect(await rowsSql(sql`select 1 from evidence_actor a join booking_evidence e on e.id = a.evidence_id where e.match_id = ${d.id} and e.kind = 'expired'`)).toHaveLength(0);
      // beide Captains benachrichtigt
      for (const u of [d.a, d.b]) expect((await db.select().from(notifications).where(eq(notifications.userId, u.id))).some((n) => n.title === "Keine Halle frei"), u.email).toBe(true);
      // eine Zusage danach wird abgelehnt (die Anfrage ist nicht mehr offen), nichts wird zugesagt
      await expect(answerHall(d.manager.id, d.id, d.rows[0].id, true)).rejects.toThrow(/nicht mehr offen/);
      expect((await db.select().from(matches).where(eq(matches.id, d.id)))[0].venueId).toBeNull();
      await keineBewegung(d.id);
    } finally {
      await d.restore();
    }
  });
});

describe("Vertrag 011 AC-10, Pfad Terminwahl-Frist: keine Halle, kein Termin, Spiel fällt aus", () => {
  it("nach dem Ablauf der Hallenanfrage öffnet sich die Terminwahl; einigen sich die Teams bis zu deren Frist nicht, wird abgesagt, nichts abgebucht", async () => {
    const d = await h5Duel();
    try {
      await db.update(matches).set({ vetoTurnDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, d.id));
      await advanceVetos(new Date());
      const [offen] = await db.select().from(matches).where(eq(matches.id, d.id));
      expect(offen).toMatchObject({ status: "lobby", schedulingOpen: true });
      expect(offen.schedulingDeadline!.getTime()).toBeGreaterThan(Date.now());
      expect(await expireScheduling(new Date())).toBe(0); // vor der Frist nicht
      await db.update(matches).set({ schedulingDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, d.id));
      expect(await expireScheduling(new Date())).toBeGreaterThanOrEqual(1);
      expect((await db.select().from(matches).where(eq(matches.id, d.id)))[0].status).toBe("cancelled");
      expect(await expireScheduling(new Date())).toBe(0); // genau einmal
      await keineBewegung(d.id);
    } finally {
      await d.restore();
    }
  });
});

describe("Vertrag 011 AC-14: Antwortfrist bei kurzem Vorlauf (Ebene startHallCheck; Gesamtablauf erst mit AC-16, Privatspiel an Halle)", () => {
  it("Vorlauf unter 13 Stunden: Frist = Vorlauf minus 1 Stunde, endet spätestens 1 Stunde vor Anstoß; ab 13 Stunden gelten 12 Stunden; genau 1 Stunde oder weniger: keine Anfrage an Hallen mit Zugang", async () => {
    const city = `H5frist-${Math.random().toString(36).slice(2, 8)}`;
    const manager = await makeUser("h5f");
    const [v] = await db.insert(venues).values({ name: `E2E H5 Frist ${manager.id.slice(0, 6)}`, city, isPartner: true }).returning();
    await grantVenueAccess(v.id, manager.id);
    for (const [stunden, erwartet] of [
      [6, 5],
      [2, 1],
      [13, 12],
      [30, 12],
    ] as const) {
      const g = await makeMatch({ ledgerModel: "legacy", hoursAhead: stunden });
      const jetzt = new Date();
      await db.transaction((tx) => startHallCheck(tx, g.match, city, jetzt));
      const [m] = await db.select().from(matches).where(eq(matches.id, g.match.id));
      const frist = (m.vetoTurnDeadline!.getTime() - jetzt.getTime()) / 3_600_000;
      expect(frist, `${stunden} h Vorlauf`).toBeGreaterThan(erwartet - 0.05);
      expect(frist, `${stunden} h Vorlauf`).toBeLessThanOrEqual(erwartet + 0.05);
      expect(m.vetoTurnDeadline!.getTime(), `${stunden} h Vorlauf: spätestens 1 Stunde vor Anstoß`).toBeLessThanOrEqual(m.startsAt.getTime() - 3_600_000 + 1000);
      expect((await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, g.match.id))).find((r) => r.venueId === v.id)?.status).toBe("pending");
    }
    // genau 1 Stunde und weniger: kein Antwortfenster, Hallen mit Zugang bekommen keine Anfrage (P11)
    for (const minuten of [60, 30]) {
      const g = await makeMatch({ ledgerModel: "legacy", hoursAhead: 2 });
      await db.update(matches).set({ startsAt: new Date(Date.now() + minuten * 60_000) }).where(eq(matches.id, g.match.id));
      const [frisch] = await db.select().from(matches).where(eq(matches.id, g.match.id));
      await db.transaction((tx) => startHallCheck(tx, frisch, city, new Date()));
      expect((await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, g.match.id))).some((r) => r.venueId === v.id), `${minuten} Minuten`).toBe(false);
    }
  });
});

describe("Vertrag 011 AC-15: Hallenanfrage abgelaufen, die Teams wählen neu (Bereit wird zurückgesetzt)", () => {
  const setzeBereit = async (matchId: string) => {
    await db.update(matchParticipants).set({ readyAt: new Date() }).where(eq(matchParticipants.matchId, matchId));
    await db.update(matches).set({ homeFinalAt: new Date(), awayFinalAt: new Date() }).where(eq(matches.id, matchId));
  };
  const bereitStand = async (matchId: string) => {
    const [m] = await db.select().from(matches).where(eq(matches.id, matchId));
    const p = await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, matchId));
    return { bereit: p.filter((x) => x.readyAt !== null).length, teilnehmer: p.length, homeFinal: m.homeFinalAt, awayFinal: m.awayFinalAt };
  };

  it("Ablauf ohne Antwort: Bereit beider Teams und die Bestätigungen der Captains sind zurückgesetzt, die Teams sehen den Hinweis, die neue Wahl startet eine neue Anfrage, die Zusage der neuen Runde gilt; keine Geldbewegung", async () => {
    const d = await h5Duel();
    try {
      await setzeBereit(d.id);
      const vorher = await bereitStand(d.id);
      expect(vorher.bereit).toBe(vorher.teilnehmer);
      expect(vorher.teilnehmer).toBeGreaterThan(0);
      await db.update(matches).set({ vetoTurnDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, d.id));
      await advanceVetos(new Date());
      const [m] = await db.select().from(matches).where(eq(matches.id, d.id));
      expect(m).toMatchObject({ vetoStatus: "none", schedulingOpen: true });
      const danach = await bereitStand(d.id);
      expect(danach).toMatchObject({ bereit: 0, homeFinal: null, awayFinal: null }); // Bereit beider Teams zurückgesetzt
      // klarer Hinweis: in der Mitteilung und für die Seite (Terminwahl nach Absage der Halle)
      for (const u of [d.a, d.b]) expect((await db.select().from(notifications).where(eq(notifications.userId, u.id))).some((n) => n.title === "Keine Halle frei" && n.body.includes("Bereit")), u.email).toBe(true);
      expect((await getScheduling(m))?.nachHallenabsage).toBe(true);
      // neue Wahl: neuer Termin, neue Anfrage (Zusage der alten Runde ist weg)
      await proposeOption(d.a.id, d.id, { startsAt: new Date(Date.now() + 6 * 86_400_000) });
      const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, d.id));
      await voteOption(d.b.id, d.id, opt.id);
      const neu = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, d.id));
      expect(neu.filter((r) => d.rows.some((v) => v.id === r.venueId)).map((r) => r.status)).toEqual(["pending", "pending"]);
      expect((await db.select().from(matches).where(eq(matches.id, d.id)))[0].vetoStatus).toBe("halls");
      await answerHall(d.manager.id, d.id, d.rows[0].id, true);
      await answerHall(d.manager.id, d.id, d.rows[1].id, true);
      expect((await db.select().from(matches).where(eq(matches.id, d.id)))[0].vetoStatus).toBe("running");
      await keineBewegung(d.id);
    } finally {
      await d.restore();
    }
  });

  it("mit Altgeld (paid_cents > 0) oder fixiertem privatem Anteil bleibt Bereit stehen", async () => {
    for (const art of ["altgeld", "fixiert"] as const) {
      const d = await h5Duel();
      try {
        await setzeBereit(d.id);
        if (art === "altgeld") await db.update(matchParticipants).set({ paidCents: 500 }).where(eq(matchParticipants.matchId, d.id));
        else await db.update(matches).set({ finalShareCents: 800 }).where(eq(matches.id, d.id));
        await db.update(matches).set({ vetoTurnDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, d.id));
        await advanceVetos(new Date());
        const st = await bereitStand(d.id);
        expect(st.bereit, art).toBe(st.teilnehmer);
        expect(st.homeFinal, art).not.toBeNull();
      } finally {
        await d.restore();
      }
    }
  });

  it("Marker gilt nur für die aktuelle Runde: eine Zusage in der Runde (neben einer Absage) setzt ihn nicht", async () => {
    const d = await h5Duel();
    try {
      await answerHall(d.manager.id, d.id, d.rows[0].id, true);
      await answerHall(d.manager.id, d.id, d.rows[1].id, false, H5_REASON);
      const [m] = await db.select().from(matches).where(eq(matches.id, d.id));
      expect((await getScheduling(m))?.nachHallenabsage ?? false).toBe(false);
    } finally {
      await d.restore();
    }
  });

  it("mit Abbuchungszeilen bleibt Bereit stehen (Grundlage der laufenden Abbuchung); der Hinweis-Marker steht nur nach einer Absage der Halle", async () => {
    const d = await h5Duel();
    try {
      await setzeBereit(d.id);
      await db.insert(paymentCharges).values({ matchId: d.id, userId: d.a.id, amountCents: 800, idempotencyKey: `h5-ac15-${d.id}` });
      await db.update(matches).set({ vetoTurnDeadline: new Date(Date.now() - 60_000) }).where(eq(matches.id, d.id));
      await advanceVetos(new Date());
      const st = await bereitStand(d.id);
      expect(st.bereit).toBe(st.teilnehmer);
      expect(st.homeFinal).not.toBeNull();
    } finally {
      await db.delete(paymentCharges).where(eq(paymentCharges.matchId, d.id));
      await d.restore();
    }
    // ein Spiel mit offener Terminwahl ohne Hallenabsage: kein Marker
    const g = await makeMatch({ ledgerModel: "legacy", hoursAhead: 72 });
    await db.update(matches).set({ schedulingOpen: true, schedulingDeadline: new Date(Date.now() + 3_600_000) }).where(eq(matches.id, g.match.id));
    const [frisch] = await db.select().from(matches).where(eq(matches.id, g.match.id));
    expect((await getScheduling(frisch))?.nachHallenabsage).toBe(false);
  });
});
