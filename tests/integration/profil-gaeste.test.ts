import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { db } from "@/db";
import { auditLog, matchEvents, matchResults, matches, teamMembers, users } from "@/db/schema";
import { playerStats } from "@/db/schema-community";
import { media } from "@/db/schema-content";
import { deleteAccount, exportMyData, setzeGastProfil, updateProfile } from "@/server/account";
import { getMedia, getMediaFuerGast } from "@/server/media";
import { gastSichtbarWhere, profilIndexierungAn } from "@/server/profil-sicht";
import { getPlayerProfile, getTeamRosterView, leaderboards, listPlayers, playerSchedule } from "@/server/profiles";
import { setSetting } from "@/server/settings";
import sitemap from "@/app/sitemap";
import { cleanup, makeMatch, makeTeam, makeUser } from "./helpers";

// Profil für Gäste sichtbar (Entscheid t2q, Variante B): eigene Wahl, Standard AUS. Test an jeder Stelle: Profil, Listen, Ranglisten, Teamseite, Export, Medien, Sitemap, Einstellungen, Anonymisierung.
afterAll(async () => {
  await db.delete(media).where(eq(media.kind, "avatar")).catch(() => null);
  await cleanup();
});

const png = () => sharp({ create: { width: 40, height: 40, channels: 3, background: "#2ecc71" } }).png().toBuffer();
const profil = (_u: { id: string }, extra: Record<string, unknown> = {}) => ({ name: "Gast Test", city: "Essen", position: "Angriff", profilePublic: true, ...extra });

async function mitGastSichtbar(tag: string, over: Partial<typeof users.$inferInsert> = {}) {
  const u = await makeUser(tag);
  await db.update(users).set({ profileGuestVisible: true, profileGuestDecidedAt: new Date(), bio: "Mein Steckbrief", nickname: "Blitz", position: "Angriff", shirtNumber: 9, ...over }).where(eq(users.id, u.id));
  return u;
}

describe("Profilseite für Gäste (getPlayerProfile ohne Betrachter)", () => {
  it("gast-sichtbar: ja, mit Name, Bild, Stadt, Position, Zahlen, Stärke, Abzeichen, Teams; ohne Steckbrief, Spitzname, Nummer (Nutzerentscheid K11)", async () => {
    const u = await mitGastSichtbar("g1");
    const p = await getPlayerProfile(u.id, null);
    expect(p && !p.hidden).toBe(true);
    if (!p || p.hidden) return;
    expect(p.gast).toBe(true);
    expect(p.user.name).toBe(u.name);
    expect(p.bio).toBeNull();
    expect(p.user.position).toBe("Angriff");
    expect(p.results).toEqual([]);
    expect(p.form).toEqual([]);
    expect(p.gamer).toMatchObject({ nickname: null, shirtNumber: null, favoriteClub: null, strongFoot: null });
    expect(p.reliability).toBeUndefined(); // Zuverlässigkeit nie für Gäste
    // ein angemeldeter Fremder sieht weiter alles wie bisher
    const fremd = await makeUser("g1f");
    const m = await getPlayerProfile(u.id, { id: fremd.id, role: "player" });
    expect(m && !m.hidden && m.bio).toBe("Mein Steckbrief");
  });

  it("nur für Mitglieder sichtbar, privat, gesperrt oder nicht eingerichtet: für Gäste null (kein Name, kein Orakel); Mitglieder wie bisher", async () => {
    const mitglied = await makeUser("g2");
    const privat = await makeUser("g3");
    await db.update(users).set({ profilePublic: false }).where(eq(users.id, privat.id));
    const gesperrt = await mitGastSichtbar("g4", { bannedAt: new Date() });
    const roh = await mitGastSichtbar("g5", { onboardedAt: null });
    for (const u of [mitglied, privat, gesperrt, roh]) expect(await getPlayerProfile(u.id, null), u.id).toBeNull();
    expect(await getPlayerProfile("00000000-0000-4000-8000-000000000000", null)).toBeNull(); // unbekannt: gleiche Antwort
    const fremd = await makeUser("g2f");
    expect((await getPlayerProfile(mitglied.id, { id: fremd.id, role: "player" }))?.hidden).toBe(false); // Mitglieder sehen das Profil
    expect((await getPlayerProfile(privat.id, { id: fremd.id, role: "player" }))?.hidden).toBe(true); // privat: nur Name
  });
});

describe("Listen, Ranglisten, Teamseite", () => {
  it("Spielerliste und Ranglisten tragen das Flag je Person (Name für Gäste nur bei gast-sichtbar)", async () => {
    const offen = await mitGastSichtbar("l1");
    const zu = await makeUser("l2");
    const { rows } = await listPlayers({ q: undefined, city: undefined, page: 1 });
    const alle = await listPlayers({ page: 1 });
    expect(alle.rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(typeof r.gastSichtbar).toBe("boolean");
    const flags = new Map(rows.map((r) => [r.id, r.gastSichtbar]));
    if (flags.has(offen.id)) expect(flags.get(offen.id)).toBe(true);
    if (flags.has(zu.id)) expect(flags.get(zu.id)).toBe(false);
    const lb = await leaderboards({ monthStart: new Date(0), monthEnd: new Date() });
    for (const p of [...lb.scorers, ...lb.playerElo]) expect(typeof p.gastSichtbar).toBe("boolean");
  });

  it("Teamseite für Gäste: nur Mitglieder mit gast-sichtbarem Profil, nur Name und Kennung (keine Position, keine Wertung); Angemeldete bekommen das volle Kader", async () => {
    const captain = await mitGastSichtbar("t1");
    const team = await makeTeam(captain.id, "Gastliste");
    const still = await makeUser("t2");
    await db.insert(teamMembers).values({ teamId: team.id, userId: still.id, role: "player" });
    const g = await getTeamRosterView(team.id, null);
    expect(g.count).toBe(2);
    expect(g.members).toEqual([]);
    expect(g.offeneMitglieder).toEqual([{ userId: captain.id, name: captain.name }]);
    expect(JSON.stringify(g)).not.toContain(still.name);
    const m = await getTeamRosterView(team.id, still.id);
    expect(m.members).toHaveLength(2);
    expect(m.offeneMitglieder).toEqual([]);
  });
});

describe("Medien: Profilbild für Gäste", () => {
  const avatar = async (owner: { id: string }) => {
    const [r] = await db.insert(media).values({ ownerId: owner.id, kind: "avatar", refId: owner.id, mime: "image/webp", data: await png() }).returning({ id: media.id });
    await db.update(users).set({ avatarUrl: `/api/media/${r.id}` }).where(eq(users.id, owner.id));
    return r.id;
  };

  it("Gast bekommt NUR das aktuelle Profilbild einer gast-sichtbaren Person; Fremde, Teamlogo, Spielfoto, ersetztes Bild und ausgeschaltete Sichtbarkeit: nicht gefunden", async () => {
    const offen = await mitGastSichtbar("m1");
    const zu = await makeUser("m2");
    const idOffen = await avatar(offen);
    const idZu = await avatar(zu);
    expect(await getMediaFuerGast(idOffen)).not.toBeNull();
    expect(await getMediaFuerGast(idZu)).toBeNull(); // nur für Mitglieder sichtbar
    // ein ersetztes, noch vorhandenes altes Bild wird nicht ausgeliefert
    const alt = await avatar(offen);
    await db.update(users).set({ avatarUrl: `/api/media/${idOffen}` }).where(eq(users.id, offen.id));
    expect(await getMediaFuerGast(alt)).toBeNull();
    expect(await getMediaFuerGast(idOffen)).not.toBeNull();
    // Teamlogo und Spielfoto: nie für Gäste
    const [logo] = await db.insert(media).values({ ownerId: offen.id, kind: "team_logo", refId: offen.id, mime: "image/webp", data: await png() }).returning({ id: media.id });
    const [foto] = await db.insert(media).values({ ownerId: offen.id, kind: "match_photo", refId: offen.id, mime: "image/webp", data: await png() }).returning({ id: media.id });
    expect(await getMediaFuerGast(logo.id)).toBeNull();
    expect(await getMediaFuerGast(foto.id)).toBeNull();
    expect(await getMediaFuerGast("kein-uuid")).toBeNull();
    // Sichtbarkeit ausgeschaltet oder Konto gesperrt: sofort weg
    await db.update(users).set({ profileGuestVisible: false }).where(eq(users.id, offen.id));
    expect(await getMediaFuerGast(idOffen)).toBeNull();
    await db.update(users).set({ profileGuestVisible: true, bannedAt: new Date() }).where(eq(users.id, offen.id));
    expect(await getMediaFuerGast(idOffen)).toBeNull();
    // Angemeldete: unverändert
    expect(await getMedia(idZu)).not.toBeNull();
  });
});

describe("Einstellungen: Wahl, Selbstauskunft 18+, Folgen", () => {
  const gast = (id: string) => db.select({ g: users.profileGuestVisible, d: users.profileGuestDecidedAt }).from(users).where(eq(users.id, id)).then((r) => r[0]);

  it("Einschalten nur mit der Selbstauskunft und nur zusammen mit Mitglieder-Sichtbarkeit; die Auskunft wird nicht gespeichert; erste Wahl setzt den Zeitpunkt", async () => {
    const u = await makeUser("e1");
    expect(await gast(u.id)).toEqual({ g: false, d: null }); // Bestandskonto: aus, nie gefragt
    await expect(updateProfile(u.id, profil(u, { gastProfil: "ja" }))).rejects.toThrow(/mindestens 18/);
    await expect(updateProfile(u.id, profil(u, { gastProfil: "ja", ueber18: true, profilePublic: false }))).rejects.toThrow(/auch für angemeldete Mitglieder/);
    expect(await gast(u.id)).toEqual({ g: false, d: null }); // nichts passiert
    await updateProfile(u.id, profil(u, { gastProfil: "ja", ueber18: true }));
    const a = await gast(u.id);
    expect(a.g).toBe(true);
    expect(a.d).toBeInstanceOf(Date);
    const log = await db.select().from(auditLog).where(eq(auditLog.actorId, u.id));
    expect(JSON.stringify(log.map((l) => l.after))).not.toMatch(/18|Alter|age/i); // kein Alter im Protokoll
    // ohne Angabe bleibt die Wahl, wie sie ist; "nein" schaltet aus, der Zeitpunkt der ersten Wahl bleibt
    await updateProfile(u.id, profil(u));
    expect((await gast(u.id)).g).toBe(true);
    await updateProfile(u.id, profil(u, { gastProfil: "nein" }));
    const b = await gast(u.id);
    expect(b.g).toBe(false);
    expect(b.d?.getTime()).toBe(a.d?.getTime());
    // Wiedereinschalten braucht die Auskunft erneut
    await expect(updateProfile(u.id, profil(u, { gastProfil: "ja" }))).rejects.toThrow(/mindestens 18/);
  });

  it("'Nein' bei einem Bestandskonto zählt als Wahl (Hinweis verschwindet); Mitglieder-Sichtbarkeit aus schaltet die Gäste-Sichtbarkeit mit aus (CHECK bleibt erfüllt)", async () => {
    const u = await makeUser("e2");
    await updateProfile(u.id, profil(u, { gastProfil: "nein" }));
    expect((await gast(u.id)).d).toBeInstanceOf(Date);
    const v = await mitGastSichtbar("e3");
    await updateProfile(v.id, profil(v, { profilePublic: false }));
    expect(await gast(v.id)).toMatchObject({ g: false });
  });

  it("Export nennt beide Angaben; Konto-Löschung schaltet die Gäste-Sichtbarkeit aus; die Datenbank erlaubt 'für Gäste' nie ohne 'für Mitglieder'", async () => {
    const u = await mitGastSichtbar("x1");
    const ex = await exportMyData(u.id);
    expect(ex.user).toMatchObject({ profilePublic: true, profileGuestVisible: true });
    await expect(db.update(users).set({ profilePublic: false }).where(eq(users.id, u.id))).rejects.toThrow();
    await deleteAccount(u.id);
    expect(await gast(u.id)).toMatchObject({ g: false });
    expect(await getPlayerProfile(u.id, null)).toBeNull();
  });
});

describe("Sitemap und Indexierung", () => {
  it("Spielerseiten stehen nur mit eingeschalteter Indexierung in der Sitemap und nur gast-sichtbare; Standard AUS", async () => {
    const offen = await mitGastSichtbar("s1");
    const zu = await makeUser("s2");
    expect(await profilIndexierungAn()).toBe(false);
    let urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.includes(`/spieler/${offen.id}`))).toBe(false);
    await setSetting(null, "profile_index_enabled", true);
    try {
      expect(await profilIndexierungAn()).toBe(true);
      urls = (await sitemap()).map((e) => e.url);
      expect(urls.some((u) => u.endsWith(`/spieler/${offen.id}`))).toBe(true);
      expect(urls.some((u) => u.includes(`/spieler/${zu.id}`))).toBe(false);
    } finally {
      await setSetting(null, "profile_index_enabled", false);
    }
    expect(await db.select({ id: users.id }).from(users).where(gastSichtbarWhere()).then((r) => r.some((x) => x.id === offen.id))).toBe(true);
  });
});

describe("Hinweis auf dem eigenen Profil (setzeGastProfil)", () => {
  it("'Ja' nur mit dem Häkchen 18+, 'Nein' ohne; Zeitpunkt der ersten Wahl; ohne Wahl Fehler; privates Profil kann nicht für Gäste", async () => {
    const u = await makeUser("h1");
    await expect(setzeGastProfil(u.id, "", true)).rejects.toThrow(/Ja oder Nein/);
    await expect(setzeGastProfil(u.id, "ja", false)).rejects.toThrow(/mindestens 18/);
    const [vorher] = await db.select({ g: users.profileGuestVisible, d: users.profileGuestDecidedAt }).from(users).where(eq(users.id, u.id));
    expect(vorher).toEqual({ g: false, d: null });
    await setzeGastProfil(u.id, "ja", true);
    const [nach] = await db.select({ g: users.profileGuestVisible, d: users.profileGuestDecidedAt }).from(users).where(eq(users.id, u.id));
    expect(nach.g).toBe(true);
    expect(nach.d).toBeInstanceOf(Date);
    const v = await makeUser("h2");
    await setzeGastProfil(v.id, "nein", false);
    expect((await db.select({ d: users.profileGuestDecidedAt }).from(users).where(eq(users.id, v.id)))[0].d).toBeInstanceOf(Date);
    const p = await makeUser("h3");
    await db.update(users).set({ profilePublic: false }).where(eq(users.id, p.id));
    await expect(setzeGastProfil(p.id, "ja", true)).rejects.toThrow(/auch für angemeldete Mitglieder/);
  });
});

describe("Spieleliste für Gäste: der Server liefert nichts darüber hinaus", () => {
  it("Gast: gar keine Spiele (weder kommende noch vergangene, K11); das Profil liefert ihm weder Ergebniszeilen noch Form. Angemeldet: alles wie bisher", async () => {
    const m = await makeMatch({ hoursAhead: -48 });
    const spieler = m.adminA;
    await db.update(users).set({ profileGuestVisible: true, profileGuestDecidedAt: new Date() }).where(eq(users.id, spieler.id));
    await db.update(matches).set({ status: "played", venueText: "Halle Geheim", visibility: "public", mvpUserId: spieler.id }).where(eq(matches.id, m.match.id));
    await db.insert(matchResults).values({ matchId: m.match.id, homeScore: 3, awayScore: 1, confirmedHome: true, confirmedAway: true } as never);
    for (const type of ["goal", "goal", "yellow_card", "red_card"] as const) await db.insert(matchEvents).values({ matchId: m.match.id, type, teamId: m.home.id, userId: spieler.id, minute: 5 } as never);

    expect(await playerSchedule(spieler.id, false, 1, true)).toEqual({ upcoming: [], past: [], hasMorePast: false, page: 1 });
    const mitglied = await playerSchedule(spieler.id, false, 1, false);
    expect(mitglied.past[0]).toMatchObject({ venue: "Halle Geheim", goals: 2, yellow: 1, red: 1, mvp: true, goalsFor: 3, goalsAgainst: 1, outcome: "W" });

    const gast = await getPlayerProfile(spieler.id, null);
    expect(gast && !gast.hidden && [gast.results, gast.form]).toEqual([[], []]);
    expect(JSON.stringify(gast)).not.toContain("Halle Geheim");
    const fremd = await makeUser("k11f");
    const voll = await getPlayerProfile(spieler.id, { id: fremd.id, role: "player" });
    expect(voll && !voll.hidden && voll.results).toHaveLength(1);
  });

  it("Profil für Gäste: Spiele, Siege, Unentschieden, Niederlagen, Tore und Elo ja; Karten, Spieler des Spiels, Serien, Elo-Verlauf, Quoten und Beitrittsdatum nein; Mitglieder wie bisher", async () => {
    const u = await mitGastSichtbar("sp1");
    await db.insert(playerStats).values({ userId: u.id, matches: 12, wins: 7, draws: 1, losses: 4, goals: 9, yellowCards: 2, redCards: 1, mvps: 3, elo: 1111, winStreak: 4, cleanStreak: 2 });
    const g = await getPlayerProfile(u.id, null);
    expect(g && !g.hidden).toBe(true);
    if (!g || g.hidden) return;
    expect(g.eloHistory).toEqual([]);
    expect(g.user.createdAt).toBeNull();
    expect(g.winRate).toBeNull();
    expect(g.goalsPerGame).toBeNull();
    expect(g.stats).toMatchObject({ matches: 12, wins: 7, draws: 1, losses: 4, goals: 9, elo: 1111, yellowCards: 0, redCards: 0, mvps: 0, winStreak: 0, cleanStreak: 0 });
    expect(g.results).toEqual([]);
    const fremd = await makeUser("sp1f");
    const m = await getPlayerProfile(u.id, { id: fremd.id, role: "player" });
    expect(m && !m.hidden && m.user.createdAt).toBeInstanceOf(Date);
  });
});
