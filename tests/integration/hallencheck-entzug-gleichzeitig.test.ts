import { afterAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { venueAccess, venues } from "@/db/schema-finance";
import { gameInvites } from "@/db/schema-matchmaking";
import { matchHallRequests } from "@/db/schema-matchmaking";
import { altesPrivatspiel as createPrivateGame } from "./helpers-privat-alt"; // Altspiel: neue Privatspiele brauchen ein Team (Team-Pflicht 3)
import { aenderePrivatspiel } from "@/server/privategame-aendern";
import { DomainError } from "@/server/teams";
import { revokeVenueAccess } from "@/server/venue-access";
import { cleanup, grantVenueAccess, makeUser } from "./helpers";

// Backlog 400 (Rest): Hallenanfrage neu starten (startHallCheck: hält das Spiel, sperrt dann die Halle) gegen den Entzug des Hallenzugangs (sperrt die Halle, dann die Spiele mit offener Anfrage).
// Weg im Betrieb: der Veranstalter ändert den Termin seines Privatspiels, während Admin 1 den Zugang der angefragten Halle entzieht. Vor dem Fix Verklemmung 40P01; seitdem sperrt aenderePrivatspiel die Halle vor dem Spiel.
const ROH = /deadlock|40P01|verklemm|could not serialize|violates|syntax|relation|column/i;
const meldung = (e: unknown): string => {
  const x = e as { message?: string; cause?: unknown };
  return `${x?.message ?? e} ${x?.cause ? meldung(x.cause) : ""}`;
};
const art = (r: PromiseSettledResult<unknown>) => (r.status === "fulfilled" ? "ok" : r.reason instanceof DomainError ? "fachlich" : `ROH ${meldung(r.reason).replace(/\s+/g, " ").slice(-160)}`);

afterAll(async () => {
  await db.delete(venueAccess).where(sql`${venueAccess.venueId} in (select id from venues where name like 'E2E Zyklus400 %')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E Zyklus400 %'`);
  await cleanup();
});

const ab = (stunden: number) => new Date(Date.now() + stunden * 3_600_000);
let seq = 0;

/** Privatspiel mit offener Anfrage an eine Halle mit Zugang, dazu Admin 1. */
async function lage() {
  seq += 1;
  await db.update(users).set({ isOwner: false }).where(eq(users.isOwner, true));
  const owner = await makeUser(`k400o${seq}`, "owner");
  const manager = await makeUser(`k400m${seq}`);
  const org = await makeUser(`k400v${seq}`);
  const [v] = await db.insert(venues).values({ name: `E2E Zyklus400 ${seq}-${org.id.slice(0, 6)}`, city: "Essen", source: "manual" }).returning();
  await grantVenueAccess(v.id, manager.id);
  const { match } = await createPrivateGame(org.id, { city: "Essen", venueText: "", venueId: v.id, startsAt: ab(120), durationMin: 60, rentCents: 12_000 });
  const offen = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, match.id));
  expect(offen.map((r) => r.status)).toEqual(["pending"]);
  return { owner, org, v, matchId: match.id };
}

describe("Backlog 400: neuer Hallen-Check gegen Entzug des Zugangs", () => {
  it("feste Verschränkung: Terminänderung hält das Spiel, Entzug hält die Halle: keine Verklemmung", async () => {
    const d = await lage();
    let halterPid = 0;
    const warten = async (n: number) => {
      for (let i = 0; i < 200; i++) {
        const r = await db.execute(sql`
          with recursive kette(pid) as (
            select pid from pg_stat_activity where ${halterPid} = any(pg_blocking_pids(pid))
            union
            select a.pid from pg_stat_activity a join kette k on k.pid = any(pg_blocking_pids(a.pid))
          ) select count(*)::int as n from kette`);
        if (((r.rows[0] as { n: number }).n ?? 0) >= n) return;
        await new Promise((res) => setTimeout(res, 25));
      }
      throw new Error(`es warten nicht ${n} Vorgänge`);
    };
    let freigeben!: () => void;
    const frei = new Promise<void>((res) => (freigeben = res));
    let gesperrt!: () => void;
    const istGesperrt = new Promise<void>((res) => (gesperrt = res));
    // Der Halter hält die Einladungszeile: die Änderung hat dann das Spiel gesperrt, die Halle aber noch nicht.
    const halter = db.transaction(async (tx) => {
      halterPid = ((await tx.execute(sql`select pg_backend_pid() as pid`)).rows[0] as { pid: number }).pid;
      await tx.select({ matchId: gameInvites.matchId }).from(gameInvites).where(eq(gameInvites.matchId, d.matchId)).for("update");
      gesperrt();
      await frei;
    });
    await istGesperrt;
    const aendern = Promise.allSettled([aenderePrivatspiel(d.org.id, d.matchId, { venueId: d.v.id, startsAt: ab(144) })]);
    await warten(1);
    const entzug = Promise.allSettled([revokeVenueAccess(d.owner.id, d.v.id, "Zugang beendet")]);
    await warten(2);
    freigeben();
    await halter;
    const res = [(await aendern)[0], (await entzug)[0]].map(art);
    expect(res, "Änderung / Entzug").not.toContainEqual(expect.stringMatching(/^ROH/));
  }, 60_000);

  it("Zufallsläufe: kein roher Fehler; nach dem Entzug bleibt keine offene Anfrage an die Halle ohne Zugang", async () => {
    const befund: string[] = [];
    for (let runde = 0; runde < 15; runde++) {
      const d = await lage();
      const res = await Promise.allSettled([aenderePrivatspiel(d.org.id, d.matchId, { venueId: d.v.id, startsAt: ab(144) }), revokeVenueAccess(d.owner.id, d.v.id, "Zugang beendet")]);
      for (const r of res.map(art)) if (ROH.test(r) || r.startsWith("ROH")) befund.push(`Runde ${runde}: ${r}`);
      if (res[1].status === "fulfilled") {
        const offen = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, d.matchId));
        if (offen.some((r) => r.status === "pending")) befund.push(`Runde ${runde}: offene Anfrage an eine Halle ohne Zugang (${res.map(art).join("/")})`);
      }
    }
    expect(befund, befund.join(" | ")).toEqual([]);
  }, 180_000);
});
