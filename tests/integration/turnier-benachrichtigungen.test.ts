import { afterAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { matches, notifications, pushSubscriptions, teamMembers } from "@/db/schema";
import { tournamentMatches, tournaments } from "@/db/schema-league";
import { pfadGesperrt } from "@/lib/turnier-only";
import { createTournament, joinAsPlayer, registerTeam, setOrganizer, setRosterComplete } from "@/server/tournaments";
import { decideResult } from "@/server/results";
import { cancelMatchTx } from "@/server/lobby";
import { sendMatchReminders } from "@/server/scheduled";
import { setSetting } from "@/server/settings";
import { deliverPending, listNotifications } from "@/server/notifications";
import { playerSchedule } from "@/server/profiles";
import { venueAccess, venues } from "@/db/schema-finance";
import { notifyUsers } from "@/server/notifications";
import { cleanup, grantVenueAccess, makeTeam, makeUser, tokenOf } from "./helpers";
import { fuelleTeam } from "./helpers-team";

// Versand abfangen: was wirklich per Mail und Push hinausginge
const gesendet = vi.hoisted(() => ({ mail: [] as { to: string; text: string }[], push: [] as { url: string }[] }));
vi.mock("@/server/providers/email", () => ({ sendEmail: async (m: { to: string; text: string }) => (gesendet.mail.push(m), { status: "sent" }) }));
vi.mock("@/server/providers/push", () => ({ sendPush: async (_ziel: unknown, p: { url: string }) => (gesendet.push.push(p), { status: "sent" }), isPushConfigured: () => true }));

// Ein ganzes Turnier in beiden Betriebsarten: Spielplan, Anstoß-Erinnerung, Ergebnis, Absage. Mitteilungen zu Turnierspielen zeigen auf /spiele/<id>; bei TURNIER_ONLY=1 zeigt KEIN Link in einen gesperrten Bereich.
const alt = process.env.TURNIER_ONLY;
afterAll(async () => {
  if (alt === undefined) delete process.env.TURNIER_ONLY;
  else process.env.TURNIER_ONLY = alt;
  await cleanup();
});

const DAY = 86_400_000;

async function ablauf(name: string) {
  await setSetting(null, "payments_enabled", false);
  await setSetting(null, "card_payments_enabled", false);
  const org = await makeUser("org");
  const admin = await makeUser("tadmin", "admin");
  await setOrganizer(admin.id, org.id, true);
  // EIN Zeitpunkt fuer beide Werte: der Anmeldeschluss liegt genau 48 h vor dem Start; mit zwei Uhr-Lesungen lag er manchmal 1 ms zu spaet und das Anlegen wurde abgewiesen
  const jetzt = Date.now();
  const t = await createTournament(org.id, { name, city: "Essen", startsAt: new Date(jetzt + 5 * DAY), registrationDeadline: new Date(jetzt + 3 * DAY), maxTeams: 4, durationMin: 120, hourlyCents: 0 } as Parameters<typeof createTournament>[1]);
  await db.update(tournaments).set({ totalCents: 0, hourlyCents: 0 }).where(eq(tournaments.id, t.id));
  const leute = [org.id];
  for (let n = 0; n < 4; n++) {
    const captain = await makeUser("cap");
    const tm = await makeTeam(captain.id, "Turnier");
    await fuelleTeam(tm.id);
    await registerTeam(captain.id, t.id, tm.id, await tokenOf(t.id));
    leute.push(captain.id);
    for (let i = 1; i < 5; i++) {
      const p = await makeUser("pl");
      leute.push(p.id);
      await db.insert(teamMembers).values({ teamId: tm.id, userId: p.id, role: "player" });
      await joinAsPlayer(p.id, t.id, tm.id);
    }
    await setRosterComplete(captain.id, t.id, true);
  }
  const spiele = (await db.select().from(tournamentMatches).where(eq(tournamentMatches.tournamentId, t.id))).filter((r) => r.matchId);
  const ids = spiele.map((s) => s.matchId!);
  // Anstoß in 20 Minuten: die Erinnerung ist fällig
  await db.update(matches).set({ startsAt: new Date(Date.now() + 20 * 60_000) }).where(inArray(matches.id, ids));
  await sendMatchReminders(new Date());
  // Spielerprofil: anstehende Spiele tragen die Spielart (davon hängt der Link ab)
  const anstehend = (await playerSchedule(leute[1], true, 1, false)).upcoming;
  expect(anstehend.map((a) => a.kind)).toEqual(["tournament"]);
  // Absage eines einzelnen Turnierspiels (der gemeinsame Absageweg aller Spiele), danach Ergebnis im anderen Halbfinale
  await db.transaction(async (tx) => {
    const [spiel] = await tx.select().from(matches).where(eq(matches.id, ids[1]));
    await cancelMatchTx(tx, spiel, null, "Test: Absage");
  });
  await decideResult(org.id, ids[0], 2, 1, "Test: Ergebnis vom Veranstalter");
  const mitteilungen = await db.select().from(notifications).where(inArray(notifications.userId, leute));
  return { ids, mitteilungen, leute };
}

describe("alte und noch nicht zugestellte Zeilen mit gesperrtem Link", () => {
  it.each([
    ["1", null],
    ["0", "/lobby/00000000-0000-4000-8000-000000000001"],
  ])("TURNIER_ONLY=%s: Liste, Push und Mail", async (flag, erwartet) => {
    process.env.TURNIER_ONLY = flag;
    const alt = "/lobby/00000000-0000-4000-8000-000000000001";
    const u = await makeUser("altlink");
    await db.insert(pushSubscriptions).values({ userId: u.id, endpoint: `https://push.example.test/${u.id}`, p256dh: "p", auth: "a" });
    await db.insert(notifications).values({ userId: u.id, type: "system", title: "Alte Erinnerung", body: "b", url: alt }); // wie vor dem Deploy gespeichert
    expect((await listNotifications(u.id)).map((n) => n.url)).toEqual([erwartet]);
    gesendet.mail.length = 0;
    gesendet.push.length = 0;
    for (let i = 0; i < 20 && (await deliverPending(500)) > 0; i++);
    const mail = gesendet.mail.filter((m) => m.to === u.email);
    expect(mail).toHaveLength(1);
    if (erwartet) expect(mail[0].text).toContain(alt);
    else expect(mail[0].text).not.toContain("/lobby/");
    expect(gesendet.push.map((p) => p.url)).toContain(erwartet ?? "/app");
    if (!erwartet) expect(gesendet.push.map((p) => p.url)).not.toContain(alt);
  });
});

describe("Mitteilungen nach /halle im Turnier-Betrieb: der Link bleibt nur für Konten mit Hallenzugang", () => {
  const geraet = (userId: string) => db.insert(pushSubscriptions).values({ userId, endpoint: `https://push.example.test/${userId}`, p256dh: "p", auth: "a" });
  const zustellen = async () => {
    gesendet.mail.length = 0;
    gesendet.push.length = 0;
    for (let i = 0; i < 20 && (await deliverPending(500)) > 0; i++);
  };
  const mailAn = (email: string) => gesendet.mail.filter((m) => m.to === email).map((m) => m.text).join("\n");

  it("Speichern, Anzeigen und Zustellen je Empfänger; Entzug nimmt den Link wieder weg", async () => {
    process.env.TURNIER_ONLY = "1";
    const halle = await makeUser("hl-mit");
    const ohne = await makeUser("hl-ohne");
    const spieler = await makeUser("hl-spieler");
    const entzogen = await makeUser("hl-entzogen");
    const [v] = await db.insert(venues).values({ name: `E2E Linkhalle ${halle.id.slice(0, 8)}`, city: "Essen", isPartner: true }).returning();
    const [w] = await db.insert(venues).values({ name: `E2E Linkhalle ${ohne.id.slice(0, 8)}`, city: "Essen", isPartner: true }).returning();
    await grantVenueAccess(v.id, halle.id);
    await grantVenueAccess(w.id, entzogen.id);
    await db.insert(venueAccess).values({ venueId: v.id, userId: ohne.id, status: "revoked" }); // früherer Zugang zählt nicht
    for (const u of [halle, ohne, spieler, entzogen]) await geraet(u.id);
    try {
      await notifyUsers([halle.id, ohne.id, spieler.id, entzogen.id], { type: "system", title: "Zusage der Halle gefragt", body: "b", url: "/halle" });
      const gespeichert = async (id: string) => (await db.select({ url: notifications.url }).from(notifications).where(eq(notifications.userId, id))).map((n) => n.url);
      expect(await gespeichert(halle.id)).toEqual(["/halle"]);
      expect(await gespeichert(entzogen.id)).toEqual(["/halle"]);
      expect(await gespeichert(ohne.id)).toEqual([null]);
      expect(await gespeichert(spieler.id)).toEqual([null]);

      await db.update(venueAccess).set({ status: "revoked", revokedAt: new Date() }).where(eq(venueAccess.userId, entzogen.id));
      // auch eine ALTE Zeile mit Link (etwa von Hand) zeigt Konten ohne Zugang nichts
      await db.update(notifications).set({ url: "/halle" }).where(eq(notifications.userId, spieler.id));
      expect((await listNotifications(halle.id)).map((n) => n.url)).toEqual(["/halle"]);
      for (const u of [ohne, spieler, entzogen]) expect((await listNotifications(u.id)).map((n) => n.url)).toEqual([null]);

      await zustellen();
      expect(mailAn(halle.email)).toContain("/halle");
      for (const u of [ohne, spieler, entzogen]) expect(mailAn(u.email), u.email).not.toContain("/halle");
      expect(gesendet.push.filter((p) => p.url === "/halle")).toHaveLength(1);
    } finally {
      await db.delete(venueAccess).where(inArray(venueAccess.venueId, [v.id, w.id]));
      await db.delete(venues).where(inArray(venues.id, [v.id, w.id]));
    }
  });
});

describe.each(["0", "1"])("TURNIER_ONLY=%s", (flag) => {
  it("Erinnerung auf /spiele/<id>, kein Link in eine Lobby", async () => {
    process.env.TURNIER_ONLY = flag;
    const { ids, mitteilungen, leute } = await ablauf(`Link-Cup ${flag}`);
    const erinnerungen = await db.select().from(notifications).where(and(eq(notifications.type, "match.reminder"), inArray(notifications.userId, leute)));
    expect(erinnerungen.length).toBeGreaterThan(0);
    for (const e of erinnerungen) expect(ids.map((i) => `/spiele/${i}`)).toContain(e.url);
    const typen = new Set(mitteilungen.map((m) => m.type));
    for (const typ of ["system", "match.scheduled", "match.reminder", "match.cancelled", "result.final"]) expect([...typen], typ).toContain(typ);
    for (const m of mitteilungen.filter((x) => x.type === "match.cancelled")) expect(m.url).toBe(`/spiele/${ids[1]}`);
    for (const m of mitteilungen) {
      expect(m.url, `${m.type} ${m.title}`).not.toMatch(/^\/lobby/);
      if (flag === "1" && m.url) expect(pfadGesperrt(m.url.split("?")[0]), `${m.type} ${m.title} ${m.url}`).toBe(false);
    }
  });
});
