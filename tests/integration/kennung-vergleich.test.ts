import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { matchParticipants, matchRequests, matches, teamMembers, teams, users } from "@/db/schema";
import { matchmakingQueue } from "@/db/schema-matchmaking";
import { mergeTeams, setBanned, setRole } from "@/server/admin";
import { challengeTeam } from "@/server/challenges";
import { assignSubstitute, removeParticipant, unassignParticipant } from "@/server/lobby";
import { applyToProEvent, createProEvent } from "@/server/pro-events";
import { acceptSearch, joinQueue } from "@/server/matchmaking";
import { acceptRequest, createRequest } from "@/server/requests";
import { removeMember, setMemberRole } from "@/server/team-admin";
import { addPlayer, cleanup, makeMatch, makeTeam, makeUser } from "./helpers";

// Kennungen aus der Eingabe in Großschreibung: dieselbe Wirkung wie klein geschrieben (die Datenbank unterscheidet nicht), auch bei den Vergleichen im Code.
afterAll(cleanup);

const GROSS = (id: string) => id.toUpperCase();
const ROH = (id: string) => `  ${id.toUpperCase()} `; // Großschreibung und Leerzeichen
const inTagen = (n: number) => new Date(Date.now() + n * 86_400_000);
const abend = (n: number) => {
  const d = inTagen(n);
  d.setUTCHours(17, 0, 0, 0);
  return [{ from: d, to: new Date(d.getTime() + 4 * 3_600_000) }];
};

describe("Spielsuche und Herausforderung", () => {
  it("eigenes Team in Großschreibung herausfordern: abgewiesen", async () => {
    const cap = await makeUser("kv1");
    const team = await makeTeam(cap.id, "KV Eins");
    await expect(createRequest(cap.id, { teamId: team.id, targetTeamId: GROSS(team.id), city: "Essen", startsAt: inTagen(5), durationMin: 60, strength: 3, visibility: "public" })).rejects.toThrow("eigenes Team nicht herausfordern");
    expect(await db.select().from(matchRequests).where(eq(matchRequests.teamId, team.id))).toHaveLength(0);
  });

  it("eigene Spielsuche mit großgeschriebener Teamkennung annehmen: abgewiesen", async () => {
    const cap = await makeUser("kv2");
    const team = await makeTeam(cap.id, "KV Zwei");
    const req = await createRequest(cap.id, { teamId: team.id, city: "Essen", startsAt: inTagen(5), durationMin: 60, strength: 3, visibility: "public" });
    await expect(acceptRequest(cap.id, req.id, GROSS(team.id))).rejects.toThrow("eigene Spielsuche nicht annehmen");
    expect((await db.select({ s: matchRequests.status }).from(matchRequests).where(eq(matchRequests.id, req.id)))[0].s).toBe("open");
  });

  it("eigene Suche in der Warteschlange mit großgeschriebener Kennung annehmen: abgewiesen", async () => {
    const cap = await makeUser("kv3");
    const team = await makeTeam(cap.id, "KV Drei");
    await joinQueue(cap.id, { teamId: team.id, city: "Essen", durationMin: 60, windows: abend(3) });
    const [entry] = await db.select().from(matchmakingQueue).where(eq(matchmakingQueue.teamId, team.id));
    await expect(acceptSearch(cap.id, entry.id, GROSS(team.id))).rejects.toThrow("eigene Suche nicht annehmen");
    await expect(acceptSearch(cap.id, GROSS(entry.id), GROSS(team.id))).rejects.toThrow("eigene Suche nicht annehmen");
  });

  it("keine Kennung: verständliche Ablehnung statt Datenbankfehler", async () => {
    const cap = await makeUser("kv4");
    await expect(acceptRequest(cap.id, "kaputt", "kaputt")).rejects.toThrow("Spielsuche nicht gefunden");
    await expect(removeMember(cap.id, "kaputt", cap.id)).rejects.toThrow("nicht im Team");
    await expect(acceptSearch(cap.id, "kaputt", "kaputt")).rejects.toThrow("nicht mehr offen");
  });
});

describe("Team und Verwaltung", () => {
  it("sich selbst in Großschreibung aus dem Team entfernen: der Hinweis auf „Team verlassen“", async () => {
    const cap = await makeUser("kv5");
    const team = await makeTeam(cap.id, "KV Fuenf");
    await expect(removeMember(cap.id, team.id, GROSS(cap.id))).rejects.toThrow("Team verlassen");
    expect(await db.select().from(teamMembers).where(eq(teamMembers.teamId, team.id))).toHaveLength(1);
  });

  it("Admin sperrt oder ändert sich selbst in Großschreibung: abgewiesen wie klein geschrieben", async () => {
    const owner = await makeUser("kv6", "owner");
    await expect(setBanned(owner.id, GROSS(owner.id), true, "Test Grund")).rejects.toThrow("nicht selbst sperren");
    // nur Absicherung: Rollen vergibt allein Admin 1, und dessen eigene Rolle sperrt schon die Admin-1-Prüfung; die Prüfung „eigene Rolle“ ist hier nicht erreichbar
    await expect(setRole(owner.id, ` ${GROSS(owner.id)} `, "player")).rejects.toThrow("Rolle von Admin 1");
    expect((await db.select({ b: users.bannedAt }).from(users).where(eq(users.id, owner.id)))[0].b).toBeNull();
  });

  it("großgeschriebene Kennung eines anderen Nutzers wirkt wie klein geschrieben", async () => {
    const admin = await makeUser("kv7", "admin"); // es gibt nur ein Konto Admin 1; sperren darf jeder Plattform-Admin
    const spieler = await makeUser("kv8");
    await setBanned(admin.id, GROSS(spieler.id), true, "Test Grund");
    expect((await db.select({ b: users.bannedAt }).from(users).where(eq(users.id, spieler.id)))[0].b).not.toBeNull();
  });
});

describe("Lobby", () => {
  it("sich selbst entfernen zählt nie als Entfernen durch die Leitung", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    await expect(removeParticipant(m.adminA.id, m.match.id, ROH(m.adminA.id))).rejects.toThrow("Abmelden");
    expect(await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, m.match.id))).toHaveLength(2);
    const p = await addPlayer(m.match.id, m.home.id, "kvl");
    await removeParticipant(m.adminA.id, m.match.id, ROH(p.id));
    expect(await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, m.match.id))).toHaveLength(2);
  });

  it("Ersatzspieler zuweisen und wieder in den Pool", async () => {
    const m = await makeMatch({ hoursAhead: 100 });
    const p = await addPlayer(m.match.id, m.home.id, "kvs");
    const platz = async () => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, p.id))))[0];
    await db.update(matchParticipants).set({ teamId: null }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, p.id)));
    await assignSubstitute(m.adminA.id, m.match.id, ROH(p.id), ROH(m.home.id));
    expect((await platz()).teamId).toBe(m.home.id);
    await db.update(matches).set({ kind: "private" }).where(eq(matches.id, m.match.id));
    await db.update(teams).set({ kind: "private" }).where(eq(teams.id, m.home.id));
    await unassignParticipant(m.adminA.id, m.match.id, ROH(p.id));
    expect((await platz()).teamId).toBeNull();
  });
});

describe("Teams, Herausforderung, Profi-Tag", () => {
  it("eigenes Team herausfordern und doppelte Herausforderung", async () => {
    const a = await makeUser("kvc1");
    const b = await makeUser("kvc2");
    const ta = await makeTeam(a.id, "KV C1");
    const tb = await makeTeam(b.id, "KV C2");
    await expect(challengeTeam(a.id, ta.id, ROH(ta.id))).rejects.toThrow("eigenes Team nicht herausfordern");
    await challengeTeam(a.id, ta.id, tb.id);
    await expect(challengeTeam(a.id, ROH(ta.id), ROH(tb.id))).rejects.toThrow("schon eine Herausforderung");
  });

  it("Spielsuche mit großgeschriebener Suchkennung annehmen; Rolle ändern; Teams zusammenlegen", async () => {
    const a = await makeUser("kvt1");
    const b = await makeUser("kvt2");
    const ta = await makeTeam(a.id, "KV T1");
    const tb = await makeTeam(b.id, "KV T2");
    const req = await createRequest(a.id, { teamId: ta.id, city: "Essen", startsAt: inTagen(6), durationMin: 60, strength: 3, visibility: "public" });
    await expect(acceptRequest(a.id, ROH(req.id), ROH(ta.id))).rejects.toThrow("eigene Spielsuche nicht annehmen");
    await expect(setMemberRole(a.id, ROH(ta.id), ROH(a.id), "player")).rejects.toThrow("mindestens einen Admin");
    await expect(removeMember(a.id, ROH(ta.id), ROH(a.id))).rejects.toThrow("Team verlassen");
    const admin = await makeUser("kvt3", "admin");
    await expect(mergeTeams(admin.id, tb.id, ROH(tb.id))).rejects.toThrow("verschiedene Teams");
  });

  it("Profi-Team kann sich auch mit großgeschriebener Kennung nicht bewerben", async () => {
    const admin = await makeUser("kvp1", "admin");
    const cap = await makeUser("kvp2");
    const pro = await makeTeam(cap.id, "KV Profis");
    await db.update(teams).set({ isVerified: true }).where(eq(teams.id, pro.id));
    const event = await createProEvent(admin.id, { title: "E2E KV Profi-Tag", proTeamId: pro.id, city: "Essen", startsAt: inTagen(5), slots: 2, slotMinutes: 60, applyUntil: inTagen(3) });
    await expect(applyToProEvent(cap.id, event.id, ROH(pro.id))).rejects.toThrow("Profi-Team kann sich nicht bewerben");
  });
});
