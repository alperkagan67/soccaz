import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { matches, teams, users } from "@/db/schema";
import { venueAccess, venues } from "@/db/schema-finance";
import { matchHallRequests, matchOptions } from "@/db/schema-matchmaking";
import { deleteAccount } from "@/server/account";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { proposeOption, voteOption } from "@/server/scheduling";
import { DomainError } from "@/server/teams";
import { advanceVetos } from "@/server/veto";
import { answerHall, cleanup, grantVenueAccess, makeTeam, makeUser } from "./helpers";

// Backlog 291: Sperr-Zyklus "Konto löschen" gegen die Hallen-Antwort DERSELBEN Person (deleteAccount sperrt erst das Konto, dann Hallen und Spiele; answerHallRequest sperrt erst das Spiel).
// Backlog 298: Ablauf der Antwortfrist: offene Anfragen von Hallen OHNE aktiven Zugang bleiben im Rennen (unmanaged), nur Hallen mit Zugang gelten als abgelehnt (Vertrag 011).
// Gleichzeitigkeit ohne feste Zeiten: Promise.all in mehreren Runden; erlaubt sind fachliche Meldungen (DomainError), nie eine Verklemmung oder ein roher Datenbankfehler.

afterAll(async () => {
  await db.delete(venueAccess).where(sql`${venueAccess.venueId} in (select id from venues where name like 'E2E Sperr%')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E Sperr%'`);
  await cleanup();
});

let seq = 0;
async function venue(tag: string) {
  seq += 1;
  const [v] = await db.insert(venues).values({ name: `E2E Sperr ${tag}${seq}`, city: "Sperrort", source: "manual" }).returning();
  return v;
}

/** Offene Hallenanfrage an genau diese Halle(n): andere aktive Hallen im Ort sind ausgeblendet; `restore` stellt sie wieder her. */
async function anfrage(nurHallen: { id: string }[]) {
  const a = await makeUser("sa");
  const b = await makeUser("sb");
  const ta = await makeTeam(a.id, "Sperr A");
  const tb = await makeTeam(b.id, "Sperr B");
  await db.update(teams).set({ city: "Sperrort" }).where(inArray(teams.id, [ta.id, tb.id]));
  const ids = nurHallen.map((h) => h.id);
  const others = (await db.select({ id: venues.id }).from(venues).where(eq(venues.active, true))).map((x) => x.id).filter((id) => !ids.includes(id));
  await db.update(venues).set({ active: false }).where(inArray(venues.id, others));
  const id = await challengeTeam(a.id, ta.id, tb.id);
  await acceptChallenge(b.id, id);
  await proposeOption(a.id, id, { startsAt: new Date(Date.now() + 5 * 86_400_000) });
  const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
  await voteOption(b.id, id, opt.id);
  return { id, restore: () => db.update(venues).set({ active: true }).where(inArray(venues.id, others)) };
}

const ROH = /deadlock|40P01|verklemm|could not serialize|violates|syntax|relation|column/i;
/** Meldung samt Ursache (die Datenbank-Ausnahme steckt bei drizzle in `cause`). */
const meldung = (e: unknown): string => { const x = e as { message?: string; cause?: unknown }; return `${x?.message ?? e} ${x?.cause ? meldung(x.cause) : ""}`; };
const fachlich = (r: PromiseSettledResult<unknown>) => r.status === "fulfilled" || (r.reason instanceof DomainError);

describe("Backlog 291: Konto löschen gegen die Hallen-Antwort derselben Person", () => {
  it("gleichzeitig, mehrere Runden: keine Verklemmung, kein roher Fehler; danach ist das Konto anonymisiert, der Zugang entzogen und die Anfrage nie offen", async () => {
    for (let runde = 0; runde < 6; runde++) {
      const v = await venue(`z${runde}`);
      const p = await makeUser(`sp${runde}`);
      await grantVenueAccess(v.id, p.id);
      const { id, restore } = await anfrage([v]);
      try {
        const res = await Promise.allSettled([deleteAccount(p.id), answerHall(p.id, id, v.id, true)]);
        for (const r of res) {
          if (r.status === "rejected") expect(meldung(r.reason).replace(/Failed query:[\s\S]*params:[^ ]* /, "").slice(-300), `Runde ${runde}`).not.toMatch(ROH);
          expect(fachlich(r), `Runde ${runde}: ${r.status === "rejected" ? String(r.reason) : ""}`).toBe(true);
        }
        const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, p.id));
        expect(u.email, `Runde ${runde}`).toMatch(/^geloescht-/); // die Löschung ist durchgelaufen (die Antwort darf davor oder danach kommen)
        expect(await db.select().from(venueAccess).where(and(eq(venueAccess.userId, p.id), sql`${venueAccess.status} <> 'revoked'`))).toHaveLength(0);
        const reqs = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id));
        for (const r of reqs) expect(r.status, `Runde ${runde}: Anfrage darf nicht offen bleiben`).not.toBe("pending");
      } finally {
        await restore();
      }
    }
  }, 120_000);
});

describe("Backlog 298: Fristablauf lässt Hallen ohne aktiven Zugang im Rennen", () => {
  it("Zugang entzogen, Anfrage läuft ab: die Halle bleibt im Rennen (unmanaged), nicht abgelehnt; die Halle mit Zugang gilt bei Ablauf als abgelehnt", async () => {
    const ohne = await venue("ohne");
    const mit = await venue("mit");
    const pOhne = await makeUser("so");
    const pMit = await makeUser("sm");
    await grantVenueAccess(ohne.id, pOhne.id);
    await grantVenueAccess(mit.id, pMit.id);
    const { id, restore } = await anfrage([ohne, mit]);
    try {
      expect((await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id))).map((r) => r.status)).toEqual(["pending", "pending"]);
      // Zugang der einen Halle fällt weg, ohne dass die Anfrage dabei freigegeben wurde (enges Zeitfenster aus dem H4-Review: Entzug schreibt nur venue_access)
      await db.update(venueAccess).set({ status: "revoked", revokedAt: new Date(), invitedEmail: null }).where(eq(venueAccess.venueId, ohne.id));
      await db.update(matches).set({ vetoTurnDeadline: sql`now() - interval '1 minute'` }).where(eq(matches.id, id));
      await advanceVetos(new Date());
      const reqs = await db.select().from(matchHallRequests).where(eq(matchHallRequests.matchId, id));
      const status = (venueId: string) => reqs.find((r) => r.venueId === venueId)?.status;
      expect(status(ohne.id)).toBe("unmanaged"); // im Rennen, keine stille Ablehnung (Vertrag 011)
      expect(status(mit.id)).toBe("declined"); // mit Zugang: keine Antwort = abgelehnt
      const [m] = await db.select().from(matches).where(eq(matches.id, id));
      expect(m.vetoStatus, "die unmanaged-Halle ist frei: das Spiel geht weiter statt 'keine Halle frei'").not.toBe("halls");
      expect(m.schedulingOpen).toBe(false);
    } finally {
      await restore();
    }
  });
});
