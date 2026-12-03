import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { matchRequests, teamMembers, users } from "@/db/schema";
import { matchmakingQueue } from "@/db/schema-matchmaking";
import { setBanned, setRole } from "@/server/admin";
import { acceptSearch, joinQueue } from "@/server/matchmaking";
import { acceptRequest, createRequest } from "@/server/requests";
import { removeMember } from "@/server/team-admin";
import { cleanup, makeTeam, makeUser } from "./helpers";

// Kennungen aus der Eingabe in Großschreibung: dieselbe Wirkung wie klein geschrieben (die Datenbank unterscheidet nicht), auch bei den Vergleichen im Code.
afterAll(cleanup);

const GROSS = (id: string) => id.toUpperCase();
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
    await expect(acceptRequest(cap.id, "kaputt", "kaputt")).rejects.toThrow("Nur Captains");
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
    await expect(setRole(owner.id, GROSS(owner.id), "player")).rejects.toThrow(/Admin 1|eigene Rolle/);
    expect((await db.select({ b: users.bannedAt }).from(users).where(eq(users.id, owner.id)))[0].b).toBeNull();
  });

  it("großgeschriebene Kennung eines anderen Nutzers wirkt wie klein geschrieben", async () => {
    const admin = await makeUser("kv7", "admin"); // es gibt nur ein Konto Admin 1; sperren darf jeder Plattform-Admin
    const spieler = await makeUser("kv8");
    await setBanned(admin.id, GROSS(spieler.id), true, "Test Grund");
    expect((await db.select({ b: users.bannedAt }).from(users).where(eq(users.id, spieler.id)))[0].b).not.toBeNull();
  });
});
