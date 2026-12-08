import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { matchEvents, matchParticipants, matches, teamMembers, users } from "@/db/schema";
import { playerStats } from "@/db/schema-community";
import { gibProfilFuerMitgliederFrei, updateProfile } from "@/server/account";
import { RANG_ALTER_FEHLER } from "@/lib/profil-gast";
import { getPlayerProfile, getTeamProfile, getTeamRosterView, leaderboards, listPlayers } from "@/server/profiles";
import { listBoard } from "@/server/board";
import { getLobby } from "@/server/lobby";
import { teamRoster, teamRosterFuer } from "@/server/roster";
import { boardFuerAngemeldete, guestBoardEntries } from "@/lib/guest-board";
import { addPlayer, cleanup, makeMatch, makeUser } from "./helpers";

// Nutzerentscheid 2026-12-04: Name bleibt in Teams und Listen sichtbar, auch bei privatem Profil (ohne Link); "In Ranglisten anzeigen" gilt nur für die plattformweiten Listen; Wieder-Einschalten nur mit "mindestens 18".
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

afterAll(cleanup);

const stand = async (id: string) => (await db.select({ pub: users.profilePublic, rang: users.rankingsVisible, gast: users.profileGuestVisible }).from(users).where(eq(users.id, id)))[0];
const basis = { name: "Test Person", city: "Essen", position: "Angriff" };

describe("Torjäger der Teamseite bei privaten Profilen", () => {
  it("private Profile stehen mit Namen und ohne Profil-Link (profilOffen false), auch bei abgewähltem 'In Ranglisten anzeigen'", async () => {
    const { match, home, adminA, adminB } = await makeMatch();
    const privat = await addPlayer(match.id, home.id, "pvt");
    await db.update(matches).set({ status: "played", visibility: "public" }).where(eq(matches.id, match.id));
    await db.update(users).set({ profilePublic: false, rankingsVisible: false }).where(eq(users.id, privat.id));
    await db.insert(matchEvents).values([adminA.id, privat.id].map((userId) => ({ matchId: match.id, teamId: home.id, type: "goal" as const, userId })));
    const liste = (await getTeamProfile(home.slug, null, adminB.id))!.topScorers;
    expect(liste.find((s) => s.id === adminA.id)?.profilOffen).toBe(true);
    const p = liste.find((s) => s.id === privat.id);
    expect(p?.name).toBe(privat.name);
    expect(p?.profilOffen).toBe(false);
    // nur Kennung, Name, Offen-Flag und Tore: keine Stadt, Position, Wertung, kein Profi-Kennzeichen (Orchestrator 07.12.)
    for (const e of liste) expect(Object.keys(e).sort()).toEqual(["goals", "id", "name", "profilOffen"]);
  });
});

describe("Ranglisten der Plattform", () => {
  it("private Profile mit Namen ohne Link; wer 'In Ranglisten anzeigen' abgewählt hat, fehlt (Tore und Spielstärke)", async () => {
    const [offen, privat, weg] = [await makeUser("rgo"), await makeUser("rgp"), await makeUser("rgw")];
    await db.update(users).set({ profilePublic: false }).where(eq(users.id, privat.id));
    await db.update(users).set({ rankingsVisible: false }).where(eq(users.id, weg.id));
    for (const u of [offen, privat, weg]) await db.insert(playerStats).values({ userId: u.id, matches: 9, goals: 3, elo: 9500 });
    const jetzt = new Date();
    const r = await leaderboards({ monthStart: new Date(jetzt.getFullYear(), jetzt.getMonth(), 1), monthEnd: new Date(jetzt.getFullYear(), jetzt.getMonth() + 1, 1) });
    for (const liste of [r.scorers, r.playerElo]) {
      expect(liste.find((p) => p.id === offen.id)?.profilOffen).toBe(true);
      expect(liste.find((p) => p.id === privat.id)).toMatchObject({ name: privat.name, profilOffen: false });
      expect(liste.some((p) => p.id === weg.id)).toBe(false);
    }
  });

  it("wer sich abgewählt hat, bekommt auf dem eigenen Profil keinen Stadtrang", async () => {
    const u = await makeUser("rgr");
    await db.insert(playerStats).values({ userId: u.id, matches: 9, goals: 1, elo: 1400 });
    const mit = await getPlayerProfile(u.id, { id: u.id, role: "player" } as never);
    expect(mit && "cityRank" in mit && mit.cityRank).toBeTruthy();
    await db.update(users).set({ rankingsVisible: false }).where(eq(users.id, u.id));
    const ohne = await getPlayerProfile(u.id, { id: u.id, role: "player" } as never);
    expect(ohne && "cityRank" in ohne && ohne.cityRank).toBeNull();
  });
});

describe("Einstellungen: In Ranglisten anzeigen", () => {
  it("Ausschalten braucht nichts; Wieder-Einschalten nur mit 'mindestens 18' (nicht gespeichert); ohne Angabe bleibt der Wert", async () => {
    const u = await makeUser("rge");
    expect((await stand(u.id)).rang).toBe(true);
    await updateProfile(u.id, { ...basis, profilePublic: true, rankingsVisible: false });
    expect((await stand(u.id)).rang).toBe(false);
    await updateProfile(u.id, { ...basis, profilePublic: true }); // ohne Angabe: unverändert, kein Fehler
    expect((await stand(u.id)).rang).toBe(false);
    await expect(updateProfile(u.id, { ...basis, profilePublic: true, rankingsVisible: true })).rejects.toThrow(RANG_ALTER_FEHLER);
    expect((await stand(u.id)).rang).toBe(false);
    await updateProfile(u.id, { ...basis, profilePublic: true, rankingsVisible: true, ueber18: true });
    expect((await stand(u.id)).rang).toBe(true);
    await updateProfile(u.id, { ...basis, profilePublic: true, rankingsVisible: true }); // bleibt an: kein Häkchen nötig
    expect((await stand(u.id)).rang).toBe(true);
  });

  it("'Profil für Mitglieder freigeben' schaltet nur die Mitglieder-Sichtbarkeit ein, nie die für Gäste", async () => {
    const u = await makeUser("rgf");
    await db.update(users).set({ profilePublic: false }).where(eq(users.id, u.id));
    await gibProfilFuerMitgliederFrei(u.id);
    expect(await stand(u.id)).toMatchObject({ pub: true, gast: false });
    await gibProfilFuerMitgliederFrei(u.id); // zweimal: nichts ändert sich
    expect(await stand(u.id)).toMatchObject({ pub: true, gast: false });
  });
});

// Nutzerentscheid F1/F2 (2026-12-06): bei privatem Profil verlassen Stadt, Position, Profi-Kennzeichen (und in der Spielerliste auch die Werte) die Datenbank gar nicht erst; Gegenprobe mit offenem Profil.
describe("F1: Listen bei privatem Profil", () => {
  it("Spielerliste: privat nur Name (Rest null), offen mit allen Feldern", async () => {
    const [offen, privat] = [await makeUser("f1o"), await makeUser("f1p")];
    await db.update(users).set({ position: "Angriff", isVerifiedPro: true }).where(eq(users.id, offen.id));
    await db.update(users).set({ profilePublic: false, position: "Abwehr", isVerifiedPro: true }).where(eq(users.id, privat.id));
    for (const u of [offen, privat]) await db.insert(playerStats).values({ userId: u.id, matches: 8, goals: 2, elo: 1300 });
    const list = [...(await listPlayers({ q: offen.name })).rows, ...(await listPlayers({ q: privat.name })).rows] as unknown as Array<Record<string, unknown>>;
    const o = list.find((p) => p.id === offen.id)!;
    const p = list.find((x) => x.id === privat.id)!;
    expect(o).toMatchObject({ city: "Essen", position: "Angriff", isVerifiedPro: true, matches: 8, goals: 2, elo: 1300 });
    expect(p).toMatchObject({ name: privat.name, city: null, position: null, isVerifiedPro: false, matches: null, goals: null, elo: null });
  });

  it("Rangliste: privat mit Elo, Spielen und Toren, aber ohne Stadt und Profi-Kennzeichen; offen vollständig", async () => {
    const [offen, privat] = [await makeUser("f1ro"), await makeUser("f1rp")];
    await db.update(users).set({ isVerifiedPro: true }).where(eq(users.id, offen.id));
    await db.update(users).set({ profilePublic: false, isVerifiedPro: true }).where(eq(users.id, privat.id));
    for (const u of [offen, privat]) await db.insert(playerStats).values({ userId: u.id, matches: 9, goals: 4, elo: 9600 });
    const jetzt = new Date();
    const r = await leaderboards({ monthStart: new Date(jetzt.getFullYear(), jetzt.getMonth(), 1), monthEnd: new Date(jetzt.getFullYear(), jetzt.getMonth() + 1, 1) });
    const o = r.playerElo.find((x) => x.id === offen.id)!;
    const p = r.playerElo.find((x) => x.id === privat.id)!;
    expect(o).toMatchObject({ city: "Essen", isVerifiedPro: true, elo: 9600, matches: 9 });
    expect(p).toMatchObject({ city: null, isVerifiedPro: false, elo: 9600, matches: 9 });
  });
});

describe("F2: Kader in Suche und Board", () => {
  it("ohne Betrachter-Bezug (Lobby) vollständig; mit Bezug: Fremde sehen bei privat nur den Namen, das eigene Team alles, Offene bleiben vollständig", async () => {
    const { home, adminA, adminB } = await makeMatch();
    const u = await makeUser("f2p");
    await db.insert(teamMembers).values({ teamId: home.id, userId: u.id, role: "player" });
    await db.update(users).set({ profilePublic: false, position: "Abwehr", isVerifiedPro: true }).where(eq(users.id, u.id));
    await db.insert(playerStats).values({ userId: u.id, matches: 5, goals: 0, elo: 1450 });
    const voll = (await teamRoster(home.id)).find((m) => m.userId === u.id)!;
    expect(voll).toMatchObject({ position: "Abwehr", isVerifiedPro: true, elo: 1450, matches: 5 });
    const fremd = await teamRosterFuer(home.id, { id: adminB.id, plattformAdmin: false });
    expect(fremd.find((m) => m.userId === u.id)).toMatchObject({ name: u.name, position: null, isVerifiedPro: false, elo: null, matches: 0 });
    expect(fremd.find((m) => m.userId === adminA.id)?.name).toBe(adminA.name); // offene Profile bleiben
    const gast = await teamRosterFuer(home.id, { id: null, plattformAdmin: false });
    expect(gast.find((m) => m.userId === u.id)?.position).toBeNull();
    const eigen = await teamRosterFuer(home.id, { id: adminA.id, plattformAdmin: false }); // Mitglied des eigenen Teams
    expect(eigen.find((m) => m.userId === u.id)).toMatchObject({ position: "Abwehr", elo: 1450 });
  });
});

// Security C (2026-12-06): Stadtfilter, Sortierung, Teamseite, Lobby und Board verraten bei privatem Profil nichts über den Namen hinaus.
describe("Stadtfilter und Sortierung", () => {
  it("mit Stadtfilter treffen nur freigegebene Profile; ohne Filter steht der private Name weiter in der Liste", async () => {
    const [offen, privat] = [await makeUser("sf1"), await makeUser("sf2")];
    await db.update(users).set({ city: "Dortmund" }).where(eq(users.id, offen.id));
    await db.update(users).set({ city: "Dortmund", profilePublic: false }).where(eq(users.id, privat.id));
    for (const u of [offen, privat]) await db.insert(playerStats).values({ userId: u.id, matches: 4, goals: 1, elo: 1200 });
    const mit = (await listPlayers({ city: "Dortmund" })).rows.map((p) => p.id);
    expect(mit).toContain(offen.id);
    expect(mit).not.toContain(privat.id); // die Stadt privater Profile ist über den Filter nicht abfragbar
    const ohne = (await listPlayers({ q: privat.name })).rows.map((p) => p.id);
    expect(ohne).toContain(privat.id);
    const jetzt = new Date();
    const r = await leaderboards({ city: "Dortmund", monthStart: new Date(jetzt.getFullYear(), jetzt.getMonth(), 1), monthEnd: new Date(jetzt.getFullYear(), jetzt.getMonth() + 1, 1) });
    expect(r.playerElo.some((p) => p.id === privat.id)).toBe(false);
    expect(r.playerElo.some((p) => p.id === offen.id)).toBe(true);
  });

  it("Sortierung: private Profile zuletzt und alphabetisch, unabhängig von ihren verborgenen Zahlen; Freigegebene nach Spielzahl", async () => {
    const tag = `srt${Date.now() % 100000}`;
    const mk = async (name: string, pub: boolean, spiele: number) => {
      const u = await makeUser("srt");
      await db.update(users).set({ name, profilePublic: pub, city: "Bochum" }).where(eq(users.id, u.id));
      await db.insert(playerStats).values({ userId: u.id, matches: spiele, goals: 0, elo: 1000 });
      return u.id;
    };
    const [pubWenig, pubViel] = [await mk(`B ${tag}`, true, 2), await mk(`A ${tag}`, true, 9)];
    const [privZ, privA] = [await mk(`Zeta ${tag}`, false, 99), await mk(`Alfa ${tag}`, false, 1)];
    const ids = (await listPlayers({ q: tag })).rows.map((p) => p.id);
    expect(ids).toEqual([pubViel, pubWenig, privA, privZ]); // erst freigegeben (viele Spiele zuerst), dann privat A-Z: 99 Spiele schiebt Zeta nicht nach vorn
    const priv = (await listPlayers({ q: tag })).rows.filter((p) => !p.profilOffen);
    for (const p of priv) expect(p).toMatchObject({ city: null, matches: null, goals: null });
  });
});

describe("Teamseite, Lobby und Board: volle Sicht nur eigenes Team und Teilnehmer", () => {
  it("Teamseite: Mitglieder sehen alles, Fremde bei privatem Profil nur den Namen, Plattform-Admin alles", async () => {
    const { home, adminA, adminB } = await makeMatch();
    const u = await makeUser("tsp");
    await db.insert(teamMembers).values({ teamId: home.id, userId: u.id, role: "player" });
    await db.update(users).set({ profilePublic: false, position: "Abwehr", isVerifiedPro: true }).where(eq(users.id, u.id));
    const von = async (viewer: string | null, admin = false) => (await getTeamRosterView(home.id, viewer, admin)).members.find((m) => m.userId === u.id);
    expect(await von(adminA.id)).toMatchObject({ position: "Abwehr", isVerifiedPro: true, felderSichtbar: true }); // eigenes Team
    expect(await von(adminB.id)).toMatchObject({ name: u.name, position: null, isVerifiedPro: false, felderSichtbar: false }); // Fremder
    expect(await von(adminB.id, true)).toMatchObject({ position: "Abwehr", felderSichtbar: true }); // Plattform-Admin
    await db.update(users).set({ profilePublic: true }).where(eq(users.id, u.id));
    expect(await von(adminB.id)).toMatchObject({ position: "Abwehr", felderSichtbar: true }); // Gegenprobe: freigegeben
  });

  it("Lobby: Teilnehmer sehen Profi und Kader, Fremde bei privatem Profil nur den Namen ohne Profi-Kennzeichen", async () => {
    const { match, home, adminA } = await makeMatch();
    const teil = await addPlayer(match.id, home.id, "lbt"); // Teilnehmer (privat, Profi)
    const nur = await makeUser("lbn");
    await db.insert(teamMembers).values({ teamId: home.id, userId: nur.id, role: "player" }); // Kader, nicht in der Lobby
    for (const u of [teil, nur]) await db.update(users).set({ profilePublic: false, position: "Angriff", isVerifiedPro: true }).where(eq(users.id, u.id));
    const fremd = await makeUser("lbf");
    const sicht = async (id: string) => (await getLobby(match.id, { id, role: "player" }))!;
    const proVon = (l: Awaited<ReturnType<typeof sicht>>) => l.participants.find((p) => p.userId === teil.id)!.isVerifiedPro;
    const kaderVon = (l: Awaited<ReturnType<typeof sicht>>) => l.roster[home.id].find((m) => m.userId === nur.id)!;
    const t = await sicht(adminA.id); // Teilnehmer desselben Spiels
    expect(proVon(t)).toBe(true);
    expect(kaderVon(t)).toMatchObject({ position: "Angriff", isVerifiedPro: true });
    const f = await sicht(fremd.id); // Fremder
    expect(proVon(f)).toBe(false);
    expect(kaderVon(f)).toMatchObject({ name: nur.name, position: null, isVerifiedPro: false, felderSichtbar: false });
  });

  it("Board: Profi-Kennzeichen privater Teilnehmer nur für Beteiligte sichtbar; Kader fremder Teams ohne Position und mit Kennzeichen privat", async () => {
    const { match, home, adminA } = await makeMatch();
    const teil = await addPlayer(match.id, home.id, "bdt");
    await db.update(users).set({ profilePublic: false, isVerifiedPro: true }).where(eq(users.id, teil.id));
    const fremd = await makeUser("bdf");
    const proIn = async (viewer: string | null) => {
      const alle = await listBoard({});
      const sichtbar = viewer ? boardFuerAngemeldete(alle, { id: viewer, plattformAdmin: false }) : guestBoardEntries(alle);
      const e = sichtbar.find((x) => x.kind === "match" && x.id === match.id);
      expect(e).toBeTruthy();
      const p = (e as { homePlayers: { userId: string; isPro: boolean; felderSichtbar: boolean }[] }).homePlayers.find((x) => x.userId === teil.id)!;
      return p;
    };
    expect(await proIn(adminA.id)).toMatchObject({ isPro: true, felderSichtbar: true });
    expect(await proIn(fremd.id)).toMatchObject({ isPro: false, felderSichtbar: false });
    expect(await proIn(null)).toBeUndefined(); // Gäste: nur Initialen, die Kennung der Person kommt gar nicht erst an
  });
});

describe("H1/H2: volle Sicht nur für Eingeteilte, Mitglieder und Admins", () => {
  const privatMit = async (matchId: string, teamId: string) => {
    const teil = await addPlayer(matchId, teamId, "h1t");
    await db.update(users).set({ profilePublic: false, isVerifiedPro: true }).where(eq(users.id, teil.id));
    return teil;
  };

  it("Wartelisten-Einspringer ohne Team-Zuteilung bekommen keine volle Sicht (Lobby und Board); Eingeteilte schon", async () => {
    const { match, home } = await makeMatch();
    const teil = await privatMit(match.id, home.id);
    const fremd = await makeUser("h1f");
    await db.insert(matchParticipants).values({ matchId: match.id, userId: fremd.id, teamId: null }); // beigetreten ohne Team
    const l = (await getLobby(match.id, { id: fremd.id, role: "player" }))!;
    expect(l.participants.find((p) => p.userId === teil.id)!.isVerifiedPro).toBe(false);
    const e = boardFuerAngemeldete(await listBoard({}), { id: fremd.id, plattformAdmin: false }).find((x) => x.kind === "match" && x.id === match.id) as { homePlayers: { userId: string; isPro: boolean }[] };
    expect(e.homePlayers.find((x) => x.userId === teil.id)!.isPro).toBe(false);
    await db.delete(matchParticipants).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, fremd.id))); // Verlassen ändert nichts
    const eingeteilt = await addPlayer(match.id, home.id, "h1e");
    const l2 = (await getLobby(match.id, { id: eingeteilt.id, role: "player" }))!;
    expect(l2.participants.find((p) => p.userId === teil.id)!.isVerifiedPro).toBe(true); // Gegenprobe
  });

  it("volle Sicht bleibt nach Absage des Spiels und für Teammitglieder ohne Teilnahme", async () => {
    const { match, home } = await makeMatch();
    const teil = await privatMit(match.id, home.id);
    const mitglied = await makeUser("h2m");
    await db.insert(teamMembers).values({ teamId: home.id, userId: mitglied.id, role: "player" }); // Kader, nicht in der Lobby
    await db.update(matches).set({ status: "cancelled" }).where(eq(matches.id, match.id));
    const l = (await getLobby(match.id, { id: teil.id, role: "player" }))!; // Teilnehmer eines abgesagten Spiels
    expect(l.participants.find((p) => p.userId === teil.id)!.isVerifiedPro).toBe(true);
    const lm = (await getLobby(match.id, { id: mitglied.id, role: "player" }))!; // Teammitglied ohne Teilnahme
    expect(lm.participants.find((p) => p.userId === teil.id)!.isVerifiedPro).toBe(true);
    const fremd = await makeUser("h2f");
    const lf = (await getLobby(match.id, { id: fremd.id, role: "player" }))!;
    expect(lf.participants.find((p) => p.userId === teil.id)!.isVerifiedPro).toBe(false); // Gegenprobe
  });
});
