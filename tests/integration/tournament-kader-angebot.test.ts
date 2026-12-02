import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { teamMembers, teams } from "@/db/schema";
import { tournamentPlayers, tournaments } from "@/db/schema-league";
import { MAX_PER_TEAM } from "@/lib/lobby-rules";
import { getSetting, setSetting } from "@/server/settings";
import { createInvite, createTeam, joinWithInvite } from "@/server/teams";
import { createTournament, joinAsPlayer, kaderBeitrittAngebote, registerTeam, setOrganizer } from "@/server/tournaments";
import { cleanup, makeUser } from "./helpers";
import { fuelleTeam } from "./helpers-team";

// Nach dem Teambeitritt per Teamlink: direkter Weg in den Turnier-Kader. Jede Bedingung mit Positiv- und Negativfall.
let before: { payments: boolean; card: boolean };
beforeAll(async () => {
  before = { payments: (await getSetting<boolean>("payments_enabled", false)) === true, card: (await getSetting<boolean>("card_payments_enabled", false)) === true };
});
afterAll(async () => {
  await setSetting(null, "payments_enabled", before.payments);
  await setSetting(null, "card_payments_enabled", before.card);
  await cleanup();
});

let n = 0;
async function team() {
  const cap = await makeUser("ka-cap");
  const t = await createTeam(cap.id, { name: `Kader Angebot ${Date.now().toString(36)} ${++n}`, city: "Essen", strength: 3 });
  return { id: t.id, cap };
}
async function joinTeam(teamId: string, capId: string) {
  const user = await makeUser("ka-neu");
  const invite = await createInvite(capId, teamId);
  await joinWithInvite(user.id, invite.token);
  return user;
}
async function turnier({ isPrivate = false } = {}) {
  await setSetting(null, "payments_enabled", false);
  await setSetting(null, "card_payments_enabled", false);
  const org = await makeUser("ka-org");
  const admin = await makeUser("ka-adm", "admin");
  await setOrganizer(admin.id, org.id, true);
  return createTournament(org.id, { name: `Angebot-Cup ${++n}`, city: "Essen", startsAt: new Date(Date.now() + 12 * 86_400_000), registrationDeadline: new Date(Date.now() + 8 * 86_400_000), maxTeams: 8, durationMin: 180, isPrivate });
}
/** Turnier mit angemeldetem Team und einem per Teamlink beigetretenen Spieler. */
async function lage({ isPrivate = false } = {}) {
  const a = await team();
  const t = await turnier({ isPrivate });
  await fuelleTeam(a.id);
  await registerTeam(a.cap.id, t.id, a.id, t.inviteToken);
  const neu = await joinTeam(a.id, a.cap.id);
  return { a, t, neu };
}
const ids = async (userId: string, teamId: string) => (await kaderBeitrittAngebote(userId, teamId)).map((x) => x.id);

describe("Kader-Angebot nach dem Teambeitritt", () => {
  it("offenes Turnier mit diesem Team: Angebot nur mit id, Name und Termin (kein Einladungstoken)", async () => {
    const { a, t, neu } = await lage();
    const angebot = await kaderBeitrittAngebote(neu.id, a.id);
    expect(angebot).toEqual([{ id: t.id, name: t.name, startsAt: expect.any(Date) }]);
    expect(JSON.stringify(angebot)).not.toContain(t.inviteToken!);
  });

  it("nur Mitglieder dieses Teams: Fremde und Mitglieder eines anderen Teams bekommen nichts", async () => {
    const { a, t, neu } = await lage();
    const fremd = await makeUser("ka-fremd");
    const b = await team();
    expect(await ids(neu.id, a.id)).toEqual([t.id]);
    expect(await ids(fremd.id, a.id)).toEqual([]);
    expect(await ids(b.cap.id, a.id)).toEqual([]);
  });

  it("nur Turniere, in denen GENAU dieses Team angemeldet ist", async () => {
    const { a, t, neu } = await lage();
    const b = await team();
    const anderes = await turnier();
    await fuelleTeam(b.id);
    await registerTeam(b.cap.id, anderes.id, b.id);
    await db.insert(teamMembers).values({ teamId: b.id, userId: neu.id, role: "player" });
    expect(await ids(neu.id, a.id)).toEqual([t.id]);
    expect(await ids(neu.id, b.id)).toEqual([anderes.id]);
  });

  it("nicht, wenn die Person schon in einem Kader dieses Turniers steht (eigenes oder anderes Team)", async () => {
    const { a, t, neu } = await lage();
    expect(await ids(neu.id, a.id)).toEqual([t.id]);
    await joinAsPlayer(neu.id, t.id, a.id);
    expect(await ids(neu.id, a.id)).toEqual([]);

    const x = await lage();
    const b = await team();
    await fuelleTeam(b.id);
    await registerTeam(b.cap.id, x.t.id, b.id);
    await db.insert(teamMembers).values({ teamId: x.a.id, userId: b.cap.id, role: "player" });
    expect(await ids(b.cap.id, x.a.id)).toEqual([]); // steht als Captain schon im Kader des anderen Teams
  });

  it("privates Turnier: Mitglieder des angemeldeten Teams bekommen es und treten ohne Token bei; andere erfahren nichts davon", async () => {
    const { a, t, neu } = await lage({ isPrivate: true });
    const fremd = await makeUser("ka-fremd2");
    expect(await ids(fremd.id, a.id)).toEqual([]);
    expect(await ids(neu.id, a.id)).toEqual([t.id]);
    await joinAsPlayer(neu.id, t.id, a.id);
    const [row] = await db.select().from(tournamentPlayers).where(and(eq(tournamentPlayers.tournamentId, t.id), eq(tournamentPlayers.userId, neu.id)));
    expect(row.teamId).toBe(a.id);
  });

  it("nach dem Anmeldeschluss, bei Absage und nach dem Spielplan gibt es kein Angebot", async () => {
    const { a, t, neu } = await lage();
    const setze = (v: Partial<typeof tournaments.$inferInsert>) => db.update(tournaments).set(v).where(eq(tournaments.id, t.id));
    expect(await ids(neu.id, a.id)).toEqual([t.id]);
    await setze({ registrationDeadline: new Date(Date.now() - 1000) });
    expect(await ids(neu.id, a.id)).toEqual([]);
    await setze({ registrationDeadline: new Date(Date.now() + 86_400_000) });
    await setze({ status: "cancelled" });
    expect(await ids(neu.id, a.id)).toEqual([]);
    await setze({ status: "registration", bracketGeneratedAt: new Date() });
    expect(await ids(neu.id, a.id)).toEqual([]);
    await setze({ bracketGeneratedAt: null });
    expect(await ids(neu.id, a.id)).toEqual([t.id]);
  });

  it("voller Turnier-Kader: kein Angebot (der Beitritt würde scheitern); mit einem freien Platz schon", async () => {
    const { a, t, neu } = await lage();
    const spieler = [];
    for (let i = 1; i < MAX_PER_TEAM - 1; i++) spieler.push(await joinTeam(a.id, a.cap.id));
    for (const s of spieler) await joinAsPlayer(s.id, t.id, a.id);
    expect(await ids(neu.id, a.id)).toEqual([t.id]); // ein Platz frei (Captain zählt mit)
    await db.insert(tournamentPlayers).values({ tournamentId: t.id, teamId: a.id, userId: (await makeUser("ka-voll")).id });
    expect(await ids(neu.id, a.id)).toEqual([]);
  });

  it("archiviertes Team: kein Angebot", async () => {
    const { a, t, neu } = await lage();
    expect(await ids(neu.id, a.id)).toEqual([t.id]);
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, a.id));
    expect(await ids(neu.id, a.id)).toEqual([]);
  });
});
