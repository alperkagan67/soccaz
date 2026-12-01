import { afterAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { matchHallRequests } from "@/db/schema-matchmaking";
import { revokeVenueAccess } from "@/server/venue-access";
import { cleanup, grantVenueAccess, makeMatch, makeUser } from "./helpers";

// Backlog 115: Beim Entzug werden nur die Anfragen der GESPERRTEN Spiele "unmanaged". Eine Anfrage, die zwischen der Auswahl und dem Ändern neu entsteht (gleichzeitige Hallenanfrage eines anderen Spiels),
// darf nie ohne Spielsperre geändert werden. Verschränkung: eine fremde Transaktion hält die Sperre des ersten Spiels, der Entzug wartet darauf, währenddessen entsteht die zweite Anfrage.
const name = `E2E Freigabehalle ${Math.random().toString(36).slice(2, 8)}`;

afterAll(async () => {
  await db.execute(sql`delete from venue_access where venue_id in (select id from venues where name like 'E2E Freigabehalle %')`);
  await db.delete(venues).where(sql`${venues.name} like 'E2E Freigabehalle %'`);
  await cleanup();
});

const status = async (matchId: string, venueId: string) => (await db.select().from(matchHallRequests).where(and(eq(matchHallRequests.matchId, matchId), eq(matchHallRequests.venueId, venueId))))[0]?.status;
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("Entzug eines Hallenzugangs (releasePendingRequests)", () => {
  it("ändert nur Anfragen gesperrter Spiele; eine währenddessen entstandene Anfrage bleibt offen", async () => {
    const owner = await makeUser("rel-own", "owner");
    const betreiber = await makeUser("rel-boss");
    const [v] = await db.insert(venues).values({ name, city: "Essen", isPartner: true }).returning();
    await grantVenueAccess(v.id, betreiber.id);
    const erstes = (await makeMatch({ hoursAhead: 72, priceCents: 0, costCents: 0 })).match;
    const zweites = (await makeMatch({ hoursAhead: 96, priceCents: 0, costCents: 0 })).match;
    await db.insert(matchHallRequests).values({ matchId: erstes.id, venueId: v.id, position: 0, status: "pending" });

    let frei!: () => void;
    let gesperrt!: () => void;
    const halten = new Promise<void>((r) => (frei = r));
    const sperreSteht = new Promise<void>((r) => (gesperrt = r));
    const fremde = db.transaction(async (tx) => {
      await tx.select({ id: matches.id }).from(matches).where(eq(matches.id, erstes.id)).for("update");
      gesperrt();
      await halten;
    });
    await sperreSteht;

    let fertig = false;
    const entzug = revokeVenueAccess(owner.id, v.id, "Test Entzug").then(() => (fertig = true));
    try {
      await warte(800); // der Entzug hat ausgewählt und wartet jetzt auf die Spielsperre
      expect(fertig).toBe(false);
      await db.insert(matchHallRequests).values({ matchId: zweites.id, venueId: v.id, position: 0, status: "pending" });
    } finally {
      frei();
      await fremde;
      await entzug;
    }
    expect(await status(erstes.id, v.id)).toBe("unmanaged");
    expect(await status(zweites.id, v.id)).toBe("pending");
  });
});
