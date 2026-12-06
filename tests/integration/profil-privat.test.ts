import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { matchEvents, matches, users } from "@/db/schema";
import { playerStats } from "@/db/schema-community";
import { gibProfilFuerMitgliederFrei, updateProfile } from "@/server/account";
import { RANG_ALTER_FEHLER } from "@/lib/profil-gast";
import { getPlayerProfile, getTeamProfile, leaderboards } from "@/server/profiles";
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
  });
});

describe("Ranglisten der Plattform", () => {
  it("private Profile mit Namen ohne Link; wer 'In Ranglisten anzeigen' abgewählt hat, fehlt (Tore und Spielstärke)", async () => {
    const [offen, privat, weg] = [await makeUser("rgo"), await makeUser("rgp"), await makeUser("rgw")];
    await db.update(users).set({ profilePublic: false }).where(eq(users.id, privat.id));
    await db.update(users).set({ rankingsVisible: false }).where(eq(users.id, weg.id));
    for (const u of [offen, privat, weg]) await db.insert(playerStats).values({ userId: u.id, matches: 9, goals: 3, elo: 1500 });
    const jetzt = new Date();
    const r = await leaderboards({ city: "Essen", monthStart: new Date(jetzt.getFullYear(), jetzt.getMonth(), 1), monthEnd: new Date(jetzt.getFullYear(), jetzt.getMonth() + 1, 1) });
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
