import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { teamMembers, users } from "@/db/schema";
import { getLobby } from "@/server/lobby";
import { teamRoster } from "@/server/roster";
import { addPlayer, cleanup, makeMatch, makeUser } from "./helpers";

// Review H1: Die Gäste-Freigabe zählt nur für Profile, die istGastSichtbar erfüllt (offen, freigegeben, nicht gesperrt, eingerichtet).
// Ein gesperrtes oder nicht eingerichtetes Mitglied mit Freigabe erscheint Gästen weiter nur mit Initialen (Kader, Spielsuche und Lobby).
afterAll(cleanup);

describe("Gäste-Freigabe: gesperrt und nicht eingerichtet", () => {
  it("Kader (Spielsuche, Teamseite): nur ein vollständiges, freigegebenes Profil ist für Gäste sichtbar", async () => {
    const { home } = await makeMatch();
    const gut = await makeUser("gast-gut");
    const gesperrt = await makeUser("gast-gesperrt");
    const neu = await makeUser("gast-neu");
    await db.insert(teamMembers).values([{ teamId: home.id, userId: gut.id, role: "player" }, { teamId: home.id, userId: gesperrt.id, role: "player" }, { teamId: home.id, userId: neu.id, role: "player" }]);
    await db.update(users).set({ profileGuestVisible: true }).where(eq(users.id, gut.id));
    await db.update(users).set({ profileGuestVisible: true, bannedAt: new Date() }).where(eq(users.id, gesperrt.id));
    await db.update(users).set({ profileGuestVisible: true, onboardedAt: null }).where(eq(users.id, neu.id));
    const roster = await teamRoster(home.id);
    const sicht = (id: string) => roster.find((m) => m.userId === id)?.gastSichtbar;
    expect(sicht(gut.id)).toBe(true);
    expect(sicht(gesperrt.id)).toBe(false);
    expect(sicht(neu.id)).toBe(false);
  });

  it("Lobby: dieselbe Regel für die Teilnehmer", async () => {
    const { match, home } = await makeMatch();
    const gut = await addPlayer(match.id, home.id, "lg");
    const gesperrt = await addPlayer(match.id, home.id, "ls");
    await db.update(users).set({ profileGuestVisible: true }).where(eq(users.id, gut.id));
    await db.update(users).set({ profileGuestVisible: true, bannedAt: new Date() }).where(eq(users.id, gesperrt.id));
    const lobby = await getLobby(match.id, null);
    const p = (id: string) => lobby?.participants.find((x) => x.userId === id)?.gastSichtbar;
    expect(p(gut.id)).toBe(true);
    expect(p(gesperrt.id)).toBe(false);
  });
});
