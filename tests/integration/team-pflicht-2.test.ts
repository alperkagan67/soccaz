import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, notifications, teamMembers, teams } from "@/db/schema";
import { joinAsSubstitute, removeParticipant } from "@/server/lobby";
import { removeMember } from "@/server/team-admin";
import { MAX_TEAM_MEMBERS } from "@/server/teams";
import { setSetting } from "@/server/settings";
import { cleanup, makeMatch, makeUser } from "./helpers";

// Team-Pflicht Teil 2: Einspringer tritt automatisch dem Team bei (dauerhaft normales Mitglied), der Captain entfernt ihn; Mitteilung "Team vollständig" genau beim Erreichen der 4.
beforeAll(async () => {
  await setSetting(null, "payments_enabled", false);
});
afterAll(cleanup);

type Spiel = Awaited<ReturnType<typeof makeMatch>>;
async function spieler(m: Spiel, teamId: string, n: number) {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const u = await makeUser("t2p");
    await db.insert(teamMembers).values({ teamId, userId: u.id, role: "player" });
    await db.insert(matchParticipants).values({ matchId: m.match.id, userId: u.id, teamId });
    ids.push(u.id);
  }
  return ids;
}
const mitgliedIn = async (teamId: string, userId: string) => (await db.select().from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId))))[0];
const teilnahme = async (matchId: string, userId: string) => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId))))[0];
const mitteilungen = async (userId: string, type: string) => (await db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, type)))).length;

describe("Einspringer: automatisch Mitglied des Teams mit freiem Platz", () => {
  it("das kleinere Team (nach Spielern in dieser Lobby) bekommt ihn; er ist danach normales Mitglied (role player) und Teilnehmer mit isSubstitute", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    await spieler(m, m.home.id, 2);
    await spieler(m, m.away.id, 1);
    const s = await makeUser("t2s1");
    await joinAsSubstitute(s.id, m.match.id);
    expect((await mitgliedIn(m.away.id, s.id))?.role).toBe("player");
    expect(await mitgliedIn(m.home.id, s.id)).toBeUndefined();
    expect(await teilnahme(m.match.id, s.id)).toMatchObject({ teamId: m.away.id, isSubstitute: true });
  });

  it("Gleichstand: das Heimteam; kein Wartender mehr (teamId nie null)", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    const s = await makeUser("t2s2");
    await joinAsSubstitute(s.id, m.match.id);
    expect(await teilnahme(m.match.id, s.id)).toMatchObject({ teamId: m.home.id });
    expect((await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, s.id))))[0].teamId).not.toBeNull();
  });

  it("die Captains des Teams werden benachrichtigt (lobby.substitute, Link auf die Teamseite)", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    const s = await makeUser("t2s3");
    await joinAsSubstitute(s.id, m.match.id);
    const [n] = await db.select().from(notifications).where(and(eq(notifications.userId, m.adminA.id), eq(notifications.type, "lobby.substitute")));
    expect(n.title).toBe("Neuer Einspringer im Team");
    expect(n.url).toMatch(/^\/teams\//);
    expect(await mitteilungen(m.adminB.id, "lobby.substitute")).toBe(0); // nur das gewählte Team
  });

  it("Mitglied eines der beiden Teams, schon in der Lobby oder privat: abgelehnt, nichts angelegt", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    await expect(joinAsSubstitute(m.adminA.id, m.match.id)).rejects.toThrow(/gehörst zu einem der Teams/);
    const s = await makeUser("t2s4");
    await joinAsSubstitute(s.id, m.match.id);
    await expect(joinAsSubstitute(s.id, m.match.id)).rejects.toThrow(/Du gehörst zu einem der Teams|schon in der Lobby/); // ein Beitritt je Person und Spiel
    expect((await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, s.id))))).toHaveLength(1);
    const p = await makeMatch({ hoursAhead: 100 });
    await db.update(matches).set({ visibility: "private" }).where(eq(matches.id, p.match.id));
    const t = await makeUser("t2s5");
    await expect(joinAsSubstitute(t.id, p.match.id)).rejects.toThrow(/privat/);
    expect(await mitgliedIn(p.home.id, t.id)).toBeUndefined();
  });

  it("beide Teams voll (6 je Team): Meldung, keine Mitgliedschaft", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    await spieler(m, m.home.id, 6);
    await spieler(m, m.away.id, 6);
    const s = await makeUser("t2s6");
    await expect(joinAsSubstitute(s.id, m.match.id)).rejects.toThrow(/Beide Teams sind voll/);
    expect(await mitgliedIn(m.home.id, s.id)).toBeUndefined();
    expect(await mitgliedIn(m.away.id, s.id)).toBeUndefined();
  });

  it("Teamgröße 20: ein Team mit 20 Mitgliedern nimmt niemanden mehr auf, das andere springt ein; sind beide bei 20, bleibt die Meldung", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    const fuell = async (teamId: string) => {
      const n = (await db.select().from(teamMembers).where(eq(teamMembers.teamId, teamId))).length;
      for (let i = n; i < MAX_TEAM_MEMBERS; i++) await db.insert(teamMembers).values({ teamId, userId: (await makeUser("t2f")).id, role: "player" });
    };
    await fuell(m.home.id);
    const s = await makeUser("t2s7");
    await joinAsSubstitute(s.id, m.match.id);
    expect(await mitgliedIn(m.away.id, s.id)).toBeDefined(); // das Heimteam ist bei 20 Mitgliedern
    expect(await mitgliedIn(m.home.id, s.id)).toBeUndefined();
    await fuell(m.away.id);
    const t = await makeUser("t2s8");
    await expect(joinAsSubstitute(t.id, m.match.id)).rejects.toThrow(/Beide Teams sind voll/);
  });

  it("besetzte Teamzeile (ein anderer ändert das Team gerade): Meldung 'gleich noch einmal', nichts angelegt, kein Warten auf die Teamsperre", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    const s = await makeUser("t2s9");
    let freigeben!: () => void;
    const tor = new Promise<void>((r) => (freigeben = r));
    let gesperrt!: () => void;
    const steht = new Promise<void>((r) => (gesperrt = r));
    const halter = db.transaction(async (tx) => {
      await tx.select().from(teams).where(eq(teams.id, m.home.id)).for("update"); // wie mergeTeams/removeMember: Team zuerst
      gesperrt();
      await tor;
    });
    halter.catch(() => undefined);
    try {
      await steht;
      const t0 = Date.now();
      await expect(joinAsSubstitute(s.id, m.match.id)).rejects.toThrow(/gleich noch einmal versuchen/);
      expect(Date.now() - t0, "kein langes Warten (NOWAIT mit drei kurzen Wiederholungen)").toBeLessThan(5_000);
    } finally {
      freigeben();
    }
    await halter;
    expect(await mitgliedIn(m.home.id, s.id)).toBeUndefined();
    expect(await teilnahme(m.match.id, s.id)).toBeUndefined();
    await joinAsSubstitute(s.id, m.match.id); // danach klappt es
    expect(await mitgliedIn(m.home.id, s.id)).toBeDefined();
  });

  it("der Captain entfernt den Einspringer: erst aus der Lobby (removeParticipant), dann aus dem Team (removeMember)", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    const s = await makeUser("t2s10");
    await joinAsSubstitute(s.id, m.match.id);
    await expect(removeMember(m.adminA.id, m.home.id, s.id)).rejects.toThrow(/kommenden Lobby/); // der bestehende Schutz
    await removeParticipant(m.adminA.id, m.match.id, s.id);
    await removeMember(m.adminA.id, m.home.id, s.id);
    expect(await mitgliedIn(m.home.id, s.id)).toBeUndefined();
    expect(await teilnahme(m.match.id, s.id)).toBeUndefined();
  });
});

describe("Mitteilung 'Euer Team ist vollständig' (genau beim Erreichen der 4)", () => {
  it("3 Mitglieder + Einspringer = 4: eine Mitteilung an den Captain; der nächste Beitritt (5) löst keine neue aus; davor (2 auf 3) keine", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    await db.insert(teamMembers).values({ teamId: m.home.id, userId: (await makeUser("t2m1")).id, role: "player" }); // Captain + 1 = 2
    const s1 = await makeUser("t2m2");
    await joinAsSubstitute(s1.id, m.match.id); // Heim: 3 Mitglieder
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(0);
    const s2 = await makeUser("t2m3");
    await joinAsSubstitute(s2.id, m.match.id); // zweites Spiel-Team ist kleiner: Gast
    const s3 = await makeUser("t2m4");
    await joinAsSubstitute(s3.id, m.match.id); // Heim: 4 Mitglieder (Gleichstand Heim)
    expect(await mitgliedIn(m.home.id, s3.id)).toBeDefined();
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(1);
    const [n] = await db.select().from(notifications).where(and(eq(notifications.userId, m.adminA.id), eq(notifications.type, "team.complete")));
    expect(n.title).toBe("Euer Team ist vollständig");
    expect(n.body).toContain("4 Mitglieder");
    expect(n.url).toMatch(/^\/teams\//);
    const s4 = await makeUser("t2m5");
    await joinAsSubstitute(s4.id, m.match.id); // Gast: kein Erreichen der 4 beim Heim
    const s5 = await makeUser("t2m6");
    await joinAsSubstitute(s5.id, m.match.id);
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(1); // genau einmal
  });
});
