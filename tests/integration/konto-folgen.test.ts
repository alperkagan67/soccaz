import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, paymentCharges, paymentDisputes, teamMembers, teams, users } from "@/db/schema";
import { tournamentPlayers } from "@/db/schema-league";
import { deleteAccount } from "@/server/account";
import { kontoFolgen } from "@/server/konto-folgen";
import { createTournament, joinAsPlayer, registerTeam, setOrganizer } from "@/server/tournaments";
import { addPlayer, cleanup, makeMatch, makeTeam, makeUser, seedWalletBalance, tokenOf } from "./helpers";
import { fuelleTeam } from "./helpers-team";

// konto-folgen (T7, E3): die angezeigte Folge muss zu dem passen, was deleteAccount dann wirklich tut. Je Fall: erst lesen, dann löschen und vergleichen.
afterAll(cleanup);

const weg = async (id: string) => /^geloescht-/.test((await db.select({ email: users.email }).from(users).where(eq(users.id, id)))[0].email);
const aufgeloest = async (teamId: string) => (await db.select({ a: teams.archivedAt }).from(teams).where(eq(teams.id, teamId)))[0].a !== null;

/** Erst die Folgen lesen (ändert nichts), dann löschen: bei Hindernissen kommt genau die erste Meldung und nichts ändert sich, sonst läuft die Löschung durch. */
async function stimmtUeberein(userId: string) {
  const vorher = await db.select().from(teamMembers).where(eq(teamMembers.userId, userId));
  const f = await kontoFolgen(userId);
  expect(await db.select().from(teamMembers).where(eq(teamMembers.userId, userId))).toHaveLength(vorher.length);
  expect(await weg(userId)).toBe(false);
  const ergebnis = await deleteAccount(userId).then(() => null, (e: unknown) => (e as Error).message);
  expect(ergebnis, "Meldung der Löschung").toBe(f.hindernisse[0]?.text ?? null);
  expect(await weg(userId)).toBe(f.hindernisse.length === 0);
  return f;
}

describe("kontoFolgen stimmt mit deleteAccount überein", () => {
  it("ohne Team: keine Hindernisse, keine Teams", async () => {
    const u = await makeUser("kf1");
    expect(await stimmtUeberein(u.id)).toEqual({ hindernisse: [], teams: [] });
  });

  it("allein im eigenen Team: es wird aufgelöst", async () => {
    const u = await makeUser("kf2");
    const t = await makeTeam(u.id, "Folgen allein");
    const f = await stimmtUeberein(u.id);
    expect(f.teams).toEqual([{ name: t.name, slug: t.slug, folge: "aufgeloest" }]);
    expect(await aufgeloest(t.id)).toBe(true);
  });

  it("einfaches Mitglied und einer von zwei Admins: man verlässt das Team, es bleibt", async () => {
    const u = await makeUser("kf3");
    const a = await makeTeam((await makeUser("kf3c")).id, "Folgen Mitglied");
    const b = await makeTeam(u.id, "Folgen Zweitadmin");
    await db.insert(teamMembers).values({ teamId: a.id, userId: u.id, role: "player" });
    await db.insert(teamMembers).values({ teamId: b.id, userId: (await makeUser("kf3d")).id, role: "admin" });
    const f = await stimmtUeberein(u.id);
    expect(f.teams.map((x) => x.folge)).toEqual(["verlassen", "verlassen"]);
    expect([await aufgeloest(a.id), await aufgeloest(b.id)]).toEqual([false, false]);
  });

  it("einziges Mitglied ohne Admin-Rolle: man verlässt das Team, es wird nicht aufgelöst", async () => {
    const gruender = await makeUser("kf9g");
    const t = await makeTeam(gruender.id, "Folgen ohne Rolle");
    const u = await makeUser("kf9u");
    await db.delete(teamMembers).where(and(eq(teamMembers.teamId, t.id), eq(teamMembers.userId, gruender.id)));
    await db.insert(teamMembers).values({ teamId: t.id, userId: u.id, role: "player" });
    const f = await stimmtUeberein(u.id);
    expect(f.teams).toEqual([{ name: t.name, slug: t.slug, folge: "verlassen" }]);
    expect(await aufgeloest(t.id)).toBe(false);
  });

  it("einziger Admin mit Mitgliedern: erst übergeben; nennt keine anderen Personen", async () => {
    const u = await makeUser("kf4");
    const t = await makeTeam(u.id, "Folgen Captain");
    const mit = await makeUser("kf4m");
    await db.insert(teamMembers).values({ teamId: t.id, userId: mit.id, role: "player" });
    const f = await stimmtUeberein(u.id);
    expect(f.teams).toEqual([{ name: t.name, slug: t.slug, folge: "erst-uebergeben" }]);
    expect(f.hindernisse).toHaveLength(1);
    expect(f.hindernisse[0].weg).toEqual({ href: `/teams/${t.slug}`, label: "Zum Team" });
    expect(JSON.stringify(f)).not.toContain(mit.name);
    expect(JSON.stringify(f)).not.toContain(mit.id);
  });

  it("offenes Spiel: Hindernis", async () => {
    const m = await makeMatch({ hoursAhead: 72 });
    const u = await addPlayer(m.match.id, m.home.id, "kf5");
    expect((await stimmtUeberein(u.id)).hindernisse[0]).toMatchObject({ text: expect.stringMatching(/offenes Spiel/), weg: { href: "/app" } });
  });

  it("offenes Turnier: Hindernis", async () => {
    const orga = await makeUser("kf6o");
    await setOrganizer((await makeUser("kf6a", "admin")).id, orga.id, true);
    const t0 = Date.now();
    const t = await createTournament(orga.id, { name: "Folgen-Cup", city: "Essen", startsAt: new Date(t0 + 5 * 86_400_000), registrationDeadline: new Date(t0 + 3 * 86_400_000), maxTeams: 4, durationMin: 120, hourlyCents: 0 } as never);
    const captain = await makeUser("kf6c");
    const team = await makeTeam(captain.id, "Folgen Turnier");
    await fuelleTeam(team.id);
    await registerTeam(captain.id, t.id, team.id, await tokenOf(t.id));
    const u = await makeUser("kf6m");
    await db.insert(teamMembers).values({ teamId: team.id, userId: u.id, role: "player" });
    await joinAsPlayer(u.id, t.id, team.id).catch(() => null);
    expect(await db.select().from(tournamentPlayers).where(and(eq(tournamentPlayers.userId, u.id), eq(tournamentPlayers.tournamentId, t.id)))).toHaveLength(1);
    expect((await stimmtUeberein(u.id)).hindernisse[0]).toMatchObject({ text: expect.stringMatching(/Turnier/), weg: { href: "/app" } });
  });

  it("Admin-Rolle und Restguthaben: Hindernisse in der Reihenfolge der Löschung", async () => {
    const a = await makeUser("kf7", "admin");
    const rolle = (await stimmtUeberein(a.id)).hindernisse[0];
    expect(rolle.text).toMatch(/Admin-Rolle/);
    expect(rolle.weg).toBeUndefined();
    const g = await makeUser("kf8");
    await seedWalletBalance(g.id, 500);
    expect((await stimmtUeberein(g.id)).hindernisse[0]).toMatchObject({ text: expect.stringMatching(/Restbetrag/), weg: { href: "/kontakt" } });
  });

  it("laufende Zahlung und offener Zahlungsstreit (abgeschlossenes Spiel): Hindernisse; ein gewonnener Streit hält nicht auf", async () => {
    const lage = async (tag: string) => {
      const m = await makeMatch({ hoursAhead: 72 });
      const u = await makeUser(tag);
      await db.update(matches).set({ status: "cancelled" }).where(eq(matches.id, m.match.id));
      expect(await db.select().from(matchParticipants).where(eq(matchParticipants.userId, u.id))).toHaveLength(0);
      return { m, u };
    };
    const p = await lage("kf9");
    await db.insert(paymentCharges).values({ matchId: p.m.match.id, userId: p.u.id, amountCents: 800, status: "pending", attemptStartedAt: new Date(), idempotencyKey: `kf9:${p.u.id}` });
    expect((await stimmtUeberein(p.u.id)).hindernisse[0]).toMatchObject({ text: expect.stringMatching(/laufende Zahlung/), weg: { href: "/kontakt" } });
    for (const [status, blockiert] of [["needs_response", true], ["won", false]] as const) {
      const s = await lage(`kfs${status}`);
      const [c] = await db.insert(paymentCharges).values({ matchId: s.m.match.id, userId: s.u.id, amountCents: 800, status: "succeeded", idempotencyKey: `kfs:${s.u.id}`, paymentIntentId: `pi_kf_${s.u.id.slice(0, 8)}` }).returning();
      await db.insert(paymentDisputes).values({ disputeId: `dp_kf_${s.u.id.slice(0, 8)}`, chargeId: c.id, paymentIntentId: c.paymentIntentId, matchId: s.m.match.id, payerUserId: s.u.id, amountCents: 800, currency: "eur", status });
      const f = await stimmtUeberein(s.u.id);
      expect(f.hindernisse.length > 0, status).toBe(blockiert);
    }
  });
});
