import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { matchEvents, matchRequests, matches, notifications, teams, users } from "@/db/schema";
import { matchmakingQueue } from "@/db/schema-matchmaking";
import { deleteAccount } from "@/server/account";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { createPost, listPosts, requestPlayer } from "@/server/freeplayers";
import { acceptSearch, joinQueue, listOpenSearches, queueOverview } from "@/server/matchmaking";
import { getTeamProfile, listPlayers } from "@/server/profiles";
import { acceptRequest, createRequest, getRequest, listOpenRequests } from "@/server/requests";
import { addPlayer, cleanup, makeMatch, makeTeam, makeUser } from "./helpers";

// Gesperrte Konten und archivierte Teams gehören nicht in Listen; was ein archiviertes Team offen hatte, ist nicht annehmbar.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

afterAll(cleanup);

const tag = (offset: number, stunde: number) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  d.setUTCHours(stunde, 0, 0, 0);
  return d;
};
const sperren = (id: string) => db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, id));

/** Captain (einziges Mitglied) mit offener Spielsuche und Warteschlangen-Eintrag, dazu ein zweites Team. */
async function suchen(name: string, versatz: number) {
  const [a, b] = [await makeUser("slx"), await makeUser("sly")];
  const meins = await makeTeam(a.id, `SL ${name} A`);
  const anderes = await makeTeam(b.id, `SL ${name} B`);
  await createRequest(a.id, { teamId: meins.id, city: "Essen", startsAt: tag(versatz, 18), durationMin: 60, strength: 3, visibility: "public" });
  const [anfrage] = await db.select().from(matchRequests).where(eq(matchRequests.teamId, meins.id));
  await joinQueue(a.id, { teamId: meins.id, city: "Essen", durationMin: 60, windows: [{ from: tag(versatz + 1, 17), to: tag(versatz + 1, 21) }] });
  const [eintrag] = await db.select().from(matchmakingQueue).where(eq(matchmakingQueue.teamId, meins.id));
  return { a, b, meins, anderes, anfrage, eintrag };
}

const gelistet = async (x: { anfrage: { id: string }; eintrag: { id: string } }) => ({
  anfrage: (await listOpenRequests({ city: "Essen" })).some((r) => r.id === x.anfrage.id),
  suche: (await listOpenSearches({ city: "Essen" })).some((r) => r.id === x.eintrag.id),
  offen: (await getRequest(x.anfrage.id))?.isOpen,
});

describe("Mitspieler-Einträge", () => {
  it("Eintrag eines gesperrten Kontos steht nicht in der Liste und ist nicht anfragbar", async () => {
    const [spieler, captain] = [await makeUser("slp"), await makeUser("slc")];
    const team = await makeTeam(captain.id, "SL Anfrage");
    await createPost(spieler.id, { city: "Essen", day: tag(4, 12).toISOString().slice(0, 10) });
    const eintrag = (await listPosts({ city: "Essen" })).find((p) => p.userId === spieler.id)!;
    expect(eintrag).toBeDefined();

    await sperren(spieler.id);
    expect((await listPosts({ city: "Essen" })).some((p) => p.userId === spieler.id)).toBe(false);
    await expect(requestPlayer(captain.id, eintrag.id, team.id)).rejects.toThrow(/nicht mehr offen/);
  });
});

describe("Spielerliste: Felder für Gäste nur bei Gäste-Freigabe (Review C-Fixes F5)", () => {
  it("Gast-Sicht: Stadt, Position und Zahlen privater und nur mitgliedersichtbarer Profile fehlen, der Stadtfilter findet sie nicht; Mitglieder-Sicht (Gegenprobe) und Gäste-Freigabe zeigen sie", async () => {
    const [mitglied, frei] = [await makeUser("slf1"), await makeUser("slf2")];
    await db.update(users).set({ profilePublic: true, profileGuestVisible: false, city: "Essen", position: "Angriff" }).where(eq(users.id, mitglied.id));
    await db.update(users).set({ profilePublic: true, profileGuestVisible: true, city: "Essen", position: "Tor" }).where(eq(users.id, frei.id));
    const gast = (await listPlayers({ q: "slf" }, true)).rows;
    const g1 = gast.find((p) => p.id === mitglied.id);
    expect(g1).toBeDefined();
    expect([g1?.city, g1?.position, g1?.matches]).toEqual([null, null, null]);
    expect(gast.find((p) => p.id === frei.id)?.city).toBe("Essen");
    expect((await listPlayers({ q: "slf", city: "Essen" }, true)).rows.some((p) => p.id === mitglied.id)).toBe(false);
    expect((await listPlayers({ q: "slf", city: "Essen" }, false)).rows.some((p) => p.id === mitglied.id)).toBe(true);
    expect((await listPlayers({ q: "slf" }, false)).rows.find((p) => p.id === mitglied.id)?.city).toBe("Essen");
  });
});

describe("Mitspieler gesucht: Stadt für Gäste (Erstnutzer C, 2026-12-06)", () => {
  it("Gast-Sicht: bei privatem Profil keine Stadt und kein Treffer im Stadtfilter; mit Gäste-Freigabe wie bisher; Mitglieder sehen die Stadt immer (Gegenprobe)", async () => {
    const [privat, frei] = [await makeUser("slg1"), await makeUser("slg2")];
    for (const u of [privat, frei]) await createPost(u.id, { city: "Essen", day: tag(5, 12).toISOString().slice(0, 10) });
    await db.update(users).set({ profilePublic: true, profileGuestVisible: false }).where(eq(users.id, privat.id));
    await db.update(users).set({ profilePublic: true, profileGuestVisible: true }).where(eq(users.id, frei.id));
    const gast = await listPosts({ city: "Essen" }, true);
    expect(gast.some((p) => p.userId === privat.id)).toBe(false); // der Stadtfilter verriete sonst die Stadt
    expect((await listPosts({}, true)).find((p) => p.userId === privat.id)?.city).toBeNull(); // ungefiltert: Name ja, Stadt nein
    expect(gast.find((p) => p.userId === frei.id)?.city).toBe("Essen");
    const mitglied = await listPosts({ city: "Essen" }, false);
    expect(mitglied.find((p) => p.userId === privat.id)?.city).toBe("Essen");
  });
});

describe("Anfragbar ist nur, wer in der Liste steht", () => {
  it("privates Profil: der Eintrag bleibt in der Liste (Name ohne Link, profilOffen false) und ist anfragbar (Nutzerentscheid 2026-12-04)", async () => {
    const [spieler, captain] = [await makeUser("slp"), await makeUser("slq")];
    const team = await makeTeam(captain.id, "SL Privat");
    await createPost(spieler.id, { city: "Essen", day: tag(6, 12).toISOString().slice(0, 10) });
    await db.update(users).set({ profilePublic: false }).where(eq(users.id, spieler.id));
    const eintrag = (await listPosts({ city: "Essen" })).find((p) => p.userId === spieler.id);
    expect(eintrag?.profilOffen).toBe(false);
    await requestPlayer(captain.id, eintrag!.id, team.id);
    expect((await db.select().from(notifications).where(eq(notifications.userId, spieler.id))).length).toBeGreaterThan(0);
  });

  it.each([
    ["nicht eingerichtet", { onboardedAt: null }],
    ["gesperrt", { bannedAt: new Date() }],
  ] as const)("%s: nicht gelistet, Anfrage mit derselben neutralen Meldung, keine Mitteilung", async (_name, aenderung) => {
    const [spieler, captain] = [await makeUser("sln"), await makeUser("slm")];
    const team = await makeTeam(captain.id, "SL Nur Liste");
    await createPost(spieler.id, { city: "Essen", day: tag(6, 12).toISOString().slice(0, 10) });
    const eintrag = (await listPosts({ city: "Essen" })).find((p) => p.userId === spieler.id)!;
    await db.update(users).set(aenderung).where(eq(users.id, spieler.id));
    expect((await listPosts({ city: "Essen" })).some((p) => p.userId === spieler.id)).toBe(false);
    await expect(requestPlayer(captain.id, eintrag.id, team.id)).rejects.toThrow("Dieser Eintrag ist nicht mehr offen.");
    expect(await db.select().from(notifications).where(eq(notifications.userId, spieler.id))).toHaveLength(0);
  });
});

describe("Spielerliste", () => {
  it("zeigt eingerichtete Konten (private mit Namen, ohne Profil-Link), aber keine gesperrten, nicht eingerichteten oder aus den Ranglisten abgewählten", async () => {
    const [sichtbar, gesperrt, privat, offen, abgewaehlt] = [await makeUser("slls"), await makeUser("sllg"), await makeUser("sllp"), await makeUser("sllo"), await makeUser("slla")];
    await db.update(users).set({ rankingsVisible: false }).where(eq(users.id, abgewaehlt.id));
    const stadt = "Essen";
    await sperren(gesperrt.id);
    await db.update(users).set({ profilePublic: false }).where(eq(users.id, privat.id));
    await db.update(users).set({ onboardedAt: null }).where(eq(users.id, offen.id));
    const finde = async (u: { id: string; name: string }) => (await listPlayers({ city: stadt, q: u.name })).rows.some((r) => r.id === u.id);
    expect(await finde(sichtbar)).toBe(true);
    expect(await finde(privat)).toBe(false); // mit Stadtfilter treffen nur freigegebene Profile (Security C: der Filter verriete sonst die Stadt)
    expect((await listPlayers({ q: privat.name })).rows.find((r) => r.id === privat.id)?.profilOffen).toBe(false); // ohne Filter steht der private Name in der Liste
    expect((await listPlayers({ city: stadt, q: sichtbar.name })).rows.find((r) => r.id === sichtbar.id)?.profilOffen).toBe(true);
    for (const u of [gesperrt, offen, abgewaehlt]) expect(await finde(u)).toBe(false);
  });
});

describe("Torjäger der Teamseite", () => {
  it("gesperrte Konten zählen nicht mit", async () => {
    const { match, home, adminA, adminB } = await makeMatch();
    const gesperrt = await addPlayer(match.id, home.id, "slg");
    await db.update(matches).set({ status: "played", visibility: "public" }).where(eq(matches.id, match.id));
    await db.insert(matchEvents).values([adminA.id, gesperrt.id].map((userId) => ({ matchId: match.id, teamId: home.id, type: "goal" as const, userId })));
    const namen = async () => (await getTeamProfile(home.slug, null, adminB.id))!.topScorers.map((s) => s.id);
    expect(await namen()).toContain(gesperrt.id);
    await sperren(gesperrt.id);
    expect(await namen()).toContain(adminA.id);
    expect(await namen()).not.toContain(gesperrt.id);
  });
});

describe("Offene Suchen eines archivierten Teams", () => {
  it("Konto löschen (letztes Mitglied) zieht Spielsuche und Warteschlange zurück", async () => {
    const x = await suchen("Loeschen", 5);
    expect(await gelistet(x)).toEqual({ anfrage: true, suche: true, offen: true });
    await deleteAccount(x.a.id);
    const [r] = await db.select({ status: matchRequests.status }).from(matchRequests).where(eq(matchRequests.id, x.anfrage.id));
    const [q] = await db.select({ status: matchmakingQueue.status }).from(matchmakingQueue).where(eq(matchmakingQueue.id, x.eintrag.id));
    expect([r.status, q.status]).toEqual(["cancelled", "cancelled"]);
  });

  it("stehen gebliebene Einträge (Altbestand): nicht gelistet und nicht annehmbar", async () => {
    const x = await suchen("Altbestand", 9);
    const herausforderung = await challengeTeam(x.a.id, x.meins.id, x.anderes.id);
    const wartend = async () => (await queueOverview(null)).waiting.find((w) => w.city === "Essen")?.n ?? 0;
    const vorher = await wartend();
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, x.meins.id));
    expect(await wartend()).toBe(vorher - 1);
    expect(await gelistet(x)).toEqual({ anfrage: false, suche: false, offen: false });
    await expect(acceptRequest(x.b.id, x.anfrage.id, x.anderes.id)).rejects.toThrow(/nicht mehr offen/);
    await expect(acceptSearch(x.b.id, x.eintrag.id, x.anderes.id)).rejects.toThrow(/nicht mehr offen/);
    await expect(acceptChallenge(x.b.id, herausforderung)).rejects.toThrow(/nicht mehr offen/);
  });

  it("ein archiviertes Team kann selbst keine Spielsuche annehmen", async () => {
    const x = await suchen("Annehmer", 11);
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, x.anderes.id));
    await expect(acceptRequest(x.b.id, x.anfrage.id, x.anderes.id)).rejects.toThrow(/Team nicht gefunden/);
  });
});
