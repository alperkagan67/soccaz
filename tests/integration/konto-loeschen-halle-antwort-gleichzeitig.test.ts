import { afterAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, teams, users } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { matchOptions } from "@/db/schema-matchmaking";
import { deleteAccount } from "@/server/account";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { currentRoundOf } from "@/server/evidence";
import { proposeOption, voteOption } from "@/server/scheduling";
import { answerHallRequest } from "@/server/veto";
import { joinLobby } from "@/server/lobby";
import { DomainError } from "@/server/teams";
import { sql } from "drizzle-orm";
import { cleanup, grantVenueAccess, makeTeam, makeUser } from "./helpers";

// Backlog 413: Pfade, die ein SPIEL halten und danach auf eine Team-Zeile angewiesen sind (Fremdschlüssel, z. B. beim Beweiseintrag der Hallenantwort), gegen deleteAccount (Team -> Nutzer, seit Backlog 405).
// Nur ein Beleg-Test: Zufallsläufe mit Promise.allSettled; kein Fix ohne Beleg. Erwartet: kein roher Datenbankfehler, nie ein gelöschtes Konto als Mitglied. Eine Verklemmung (40P01) würde als freundliche Meldung (DomainError) erscheinen.
const ROH = /deadlock|40P01|verklemm|could not serialize|violates|syntax|relation|column/i;
const meldung = (e: unknown) => (e instanceof Error ? `${e.message} ${(e as { cause?: Error }).cause?.message ?? ""}` : String(e));

afterAll(async () => {
  await db.execute(sql`delete from venue_access where venue_id in (select id from venues where name like 'E2E Hallenort413 %')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E Hallenort413 %'`);
  await cleanup();
});

async function duel() {
  const city = `Hallenort413-${Math.random().toString(36).slice(2, 8)}`;
  const a = await makeUser("k413a");
  const b = await makeUser("k413b");
  const manager = await makeUser("k413m");
  const mitglied = await makeUser("k413x"); // Mitglied von Team A, nicht im Spiel
  const ta = await makeTeam(a.id, "K413 A");
  const tb = await makeTeam(b.id, "K413 B");
  await db.insert(teamMembers).values({ teamId: ta.id, userId: mitglied.id, role: "player" });
  await db.update(teams).set({ city }).where(inArray(teams.id, [ta.id, tb.id]));
  const vs = await db.insert(venues).values([1, 2].map((i) => ({ name: `E2E Hallenort413 ${i} ${manager.id.slice(0, 6)}`, city, isPartner: true }))).returning();
  await grantVenueAccess(vs[0].id, manager.id);
  const id = await challengeTeam(a.id, ta.id, tb.id);
  await acceptChallenge(b.id, id);
  await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
  const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
  await voteOption(b.id, id, opt.id);
  return { manager, mitglied, id, venueId: vs[0].id };
}

describe("Backlog 413: Hallenantwort (Spiel -> Beweiseintrag) gegen Konto löschen (Team -> Nutzer)", () => {
  it("Promise.allSettled: keine Verklemmung, kein roher Fehler, kein gelöschtes Konto als Mitglied", async () => {
    const roh: string[] = [];
    const reste: string[] = [];
    for (let runde = 0; runde < 12; runde++) {
      const d = await duel();
      const round = await currentRoundOf(db, d.id);
      const res = await Promise.allSettled([answerHallRequest(d.manager.id, d.id, d.venueId, true, { round }), deleteAccount(d.mitglied.id)]);
      for (const r of res) if (r.status === "rejected" && (ROH.test(meldung(r.reason)) || !(r.reason instanceof DomainError))) roh.push(`Runde ${runde}: ${meldung(r.reason).replace(/\s+/g, " ").slice(-170)}`);
      const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, d.mitglied.id));
      if (/^geloescht-/.test(u.email) && (await db.select().from(teamMembers).where(and(eq(teamMembers.userId, d.mitglied.id)))).length > 0) reste.push(`Runde ${runde}`);
    }
    expect(roh, `rohe Fehler: ${roh.join(" | ")}`).toEqual([]);
    expect(reste).toEqual([]);
  }, 180_000);
  it("Sonde: hält jemand die Team-Zeile FOR UPDATE (wie deleteAccount seit 405), wartet die Hallenantwort NICHT darauf (kein Fremdschlüssel auf teams im Antwortpfad)", async () => {
    const d = await duel();
    const [m] = await db.select({ home: matches.homeTeamId }).from(matches).where(eq(matches.id, d.id));
    const round = await currentRoundOf(db, d.id);
    let freigeben!: () => void;
    const frei = new Promise<void>((res) => (freigeben = res));
    let gesperrt!: () => void;
    const istGesperrt = new Promise<void>((res) => (gesperrt = res));
    const halter = db.transaction(async (tx) => {
      await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, m.home)).for("update");
      gesperrt();
      await frei;
    });
    await istGesperrt;
    const lauf = answerHallRequest(d.manager.id, d.id, d.venueId, true, { round }).then(() => "ok", (e) => e);
    const ergebnis = await Promise.race([lauf, new Promise((res) => setTimeout(() => res("wartet"), 8000))]);
    freigeben();
    await halter;
    await lauf; // der Vorgang läuft nach der Freigabe zu Ende (kein Rest in afterAll/cleanup)
    expect(ergebnis, "die Hallenantwort wartet auf die Team-Zeile: Spiel -> Team gegen Team -> Spiel möglich (Backlog 413 belegt)").not.toBe("wartet");
  }, 60_000);
  /** Hält die Team-Zeile in der angegebenen Stärke, führt `tun` aus (Grenze `ms`) und lässt den Vorgang nach der Freigabe zu Ende laufen. */
  async function mitGehaltenerTeamzeile(teamId: string, staerke: "update" | "no key update", tun: () => Promise<unknown>, ms: number) {
    let freigeben!: () => void;
    const frei = new Promise<void>((res) => (freigeben = res));
    let gesperrt!: () => void;
    const istGesperrt = new Promise<void>((res) => (gesperrt = res));
    const halter = db.transaction(async (tx) => {
      await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).for(staerke);
      gesperrt();
      await frei;
    });
    await istGesperrt;
    const lauf = tun().then(() => "ok", (e: unknown) => e);
    const ergebnis = await Promise.race([lauf, new Promise((res) => setTimeout(() => res("wartet"), ms))]);
    freigeben();
    await halter;
    await lauf; // der Vorgang läuft nach der Freigabe zu Ende (kein Rest in afterAll/cleanup)
    return ergebnis;
  }
  const imSpiel = async (matchId: string, userId: string) => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId)))).length;

  // Seit Backlog 413 sperrt joinLobby die Team-Zeile selbst (FOR SHARE NOWAIT): unter der Spielsperre wird nie auf ein Team gewartet, also kann kein Kreis Spiel -> Team gegen Team -> Spiel entstehen.
  for (const staerke of ["update", "no key update"] as const) {
    it(`Sonde 2: hält jemand die Team-Zeile (FOR ${staerke.toUpperCase()}), wartet joinLobby NICHT, sondern meldet "gleich noch einmal" und schreibt nichts`, async () => {
      const d = await duel();
      const [m] = await db.select({ home: matches.homeTeamId }).from(matches).where(eq(matches.id, d.id));
      const ergebnis = await mitGehaltenerTeamzeile(m.home, staerke, () => joinLobby(d.mitglied.id, d.id), 20_000);
      expect(ergebnis, "joinLobby darf auf die Team-Zeile nicht warten").not.toBe("wartet");
      expect(ergebnis).toBeInstanceOf(DomainError);
      expect((ergebnis as Error).message).toMatch(/gleich noch einmal/);
      expect(await imSpiel(d.id, d.mitglied.id)).toBe(0); // nichts geschrieben
      await joinLobby(d.mitglied.id, d.id); // Team wieder frei: der Beitritt geht
      expect(await imSpiel(d.id, d.mitglied.id)).toBe(1);
    }, 60_000);
  }

  // Die Wahl NO KEY UPDATE in deleteAccount (Backlog 405) bleibt nötig: andere Pfade fügen unter der Spielsperre mit Team-Fremdschlüssel ein, ohne die Team-Zeile selbst zu sperren.
  it("Sonde 3: ein Einfügen mit Team-Fremdschlüssel wartet auf FOR UPDATE, aber nicht auf FOR NO KEY UPDATE", async () => {
    const einfuegen = async (staerke: "update" | "no key update", ms: number) => {
      const d = await duel();
      const [m] = await db.select({ home: matches.homeTeamId }).from(matches).where(eq(matches.id, d.id));
      return mitGehaltenerTeamzeile(m.home, staerke, () => db.insert(matchParticipants).values({ matchId: d.id, userId: d.mitglied.id, teamId: m.home }), ms);
    };
    expect(await einfuegen("no key update", 20_000)).toBe("ok");
    expect(await einfuegen("update", 3_000)).toBe("wartet");
  }, 60_000);

  it("deleteAccount eines Teammitglieds mit offenem Spiel gegen joinLobby eines anderen Mitglieds desselben Teams (Team -> Spiel gegen Spiel -> Team; vor der Umstellung auf NO KEY UPDATE: Verklemmung 40P01)", async () => {
    const roh: string[] = [];
    for (let runde = 0; runde < 20; runde++) {
      const d = await duel();
      const [m] = await db.select({ home: matches.homeTeamId, away: matches.awayTeamId }).from(matches).where(eq(matches.id, d.id));
      const andere = await makeUser("k413e");
      const teamId = (await db.select({ t: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, d.mitglied.id)))[0].t;
      await db.insert(teamMembers).values({ teamId, userId: andere.id, role: "player" });
      await joinLobby(d.mitglied.id, d.id).catch(() => null); // der Löschende steht im Spiel (offenes Spiel: die Löschung wird fachlich abgewiesen)
      expect([m.home, m.away]).toContain(teamId);
      const res = await Promise.allSettled([deleteAccount(d.mitglied.id), joinLobby(andere.id, d.id)]);
      for (const r of res) if (r.status === "rejected" && (ROH.test(meldung(r.reason)) || !(r.reason instanceof DomainError))) roh.push(`Runde ${runde}: ${meldung(r.reason).replace(/\s+/g, " ").slice(-170)}`);
    }
    expect(roh, `rohe Fehler / Verklemmungen: ${roh.join(" | ")}`).toEqual([]);
  }, 180_000);
});
