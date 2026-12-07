import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, users } from "@/db/schema";
import { playerStats } from "@/db/schema-community";
import { boardFuerAngemeldete } from "@/lib/guest-board";
import { listBoard } from "@/server/board";
import { getLobby } from "@/server/lobby";
import { getTeamRosterView } from "@/server/profiles";
import { teamRosterFuer } from "@/server/roster";
import { addPlayer, cleanup, makeMatch, makeUser } from "./helpers";

// Profilsicht: Ein Fremder sieht nie mehr als das Profil selbst zeigt. Je Quelle: Fremder, Wartender ohne Team, Mitglied, Inhaber, Plattform-Admin, Gast.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));
afterAll(cleanup);

async function aufbau() {
  const { match, home, away, adminA, adminB } = await makeMatch();
  const privat = await addPlayer(match.id, home.id, "pv");
  await db.update(users).set({ profilePublic: false, position: "Angriff", isVerifiedPro: true }).where(eq(users.id, privat.id));
  await db.insert(playerStats).values({ userId: privat.id, matches: 5, wins: 3, goals: 2, elo: 1300 }).onConflictDoUpdate({ target: playerStats.userId, set: { matches: 5, elo: 1300 } });
  await db.update(matches).set({ startsAt: new Date(Date.now() + 90_000) }).where(eq(matches.id, match.id)); // vorn im Board (Liste ist auf 60 begrenzt)
  const mitglied = await addPlayer(match.id, home.id, "mi");
  const fremder = await makeUser("fr");
  const wartender = await makeUser("wa");
  await db.insert(matchParticipants).values({ matchId: match.id, userId: wartender.id, teamId: null, isSubstitute: true }); // Selbstanmeldung ohne Team (Ersatzspieler-Weg)
  const admin = await makeUser("ad", "admin");
  return { match, home, away, adminA, adminB, privat, mitglied, fremder, wartender, admin };
}
type S = Awaited<ReturnType<typeof aufbau>>;
const zugriffe = (s: S) => [
  ["Fremder", { id: s.fremder.id, plattformAdmin: false }, false],
  ["Wartender ohne Team", { id: s.wartender.id, plattformAdmin: false }, false],
  ["Gast", { id: null, plattformAdmin: false }, false],
  ["Gegnerseite (Teilnehmer des Auswärtsteams)", { id: s.adminB.id, plattformAdmin: false }, false],
  ["Teammitglied", { id: s.mitglied.id, plattformAdmin: false }, true],
  ["Inhaber", { id: s.privat.id, plattformAdmin: false }, true],
  ["Plattform-Admin", { id: s.admin.id, plattformAdmin: true }, true],
] as const;
const rolle = (v: { id: string | null; plattformAdmin: boolean }) => (v.id === null ? null : { id: v.id, role: v.plattformAdmin ? ("admin" as const) : ("player" as const) });

describe("Teamseite: getTeamRosterView (Position, Profi, Wertung)", () => {
  it.each([0, 1, 3, 4, 5, 6])("Zugriff %i", async (i) => {
    const s = await aufbau();
    const [name, v, sieht] = zugriffe(s)[i];
    if (v.id === null) return; // Gäste bekommen von dieser Funktion nie einen Kader (eigener Test unten)
    const z = (await getTeamRosterView(s.home.id, v.id, v.plattformAdmin)).members.find((m) => m.userId === s.privat.id)!;
    expect(z.name, name).toBe(s.privat.name);
    expect(z.felderSichtbar, name).toBe(sieht);
    expect(z.position, name).toBe(sieht ? "Angriff" : null);
    expect(z.isVerifiedPro, name).toBe(sieht);
    expect(z.elo, name).toBe(sieht ? 1300 : null);
  });
  it("Gast: gar kein Kader", async () => {
    const s = await aufbau();
    expect((await getTeamRosterView(s.home.id, null)).members).toEqual([]);
  });
});

describe("Lobby: getLobby (Teilnehmer und Kader)", () => {
  it.each([0, 1, 2, 3, 4, 5, 6])("Zugriff %i", async (i) => {
    const s = await aufbau();
    const [name, v, sieht] = zugriffe(s)[i];
    const view = (await getLobby(s.match.id, rolle(v)))!;
    const p = view.participants.find((x) => x.userId === s.privat.id)!;
    expect(p.isVerifiedPro, `Teilnehmer ${name}`).toBe(sieht);
    expect(p.felderSichtbar, `Teilnehmer ${name}`).toBe(sieht);
    const k = view.roster[s.home.id].find((x) => x.userId === s.privat.id)!;
    expect(k.felderSichtbar, `Kader ${name}`).toBe(sieht);
    expect(k.position, `Kader ${name}`).toBe(sieht ? "Angriff" : null);
    expect(k.elo, `Kader ${name}`).toBe(sieht ? 1300 : null);
    expect(k.isVerifiedPro, `Kader ${name}`).toBe(sieht);
  });
});

describe("Suche-Detail: teamRosterFuer", () => {
  it.each([0, 1, 2, 3, 4, 5, 6])("Zugriff %i", async (i) => {
    const s = await aufbau();
    const [name, v, sieht] = zugriffe(s)[i];
    const k = (await teamRosterFuer(s.home.id, v)).find((x) => x.userId === s.privat.id)!;
    expect(k.felderSichtbar, name).toBe(sieht);
    expect(k.position, name).toBe(sieht ? "Angriff" : null);
    expect(k.elo, name).toBe(sieht ? 1300 : null);
    expect(k.isVerifiedPro, name).toBe(sieht);
  });
});

describe("Board: boardFuerAngemeldete", () => {
  it.each([0, 1, 3, 4, 5, 6])("Zugriff %i", async (i) => {
    const s = await aufbau();
    const [name, v, sieht] = zugriffe(s)[i];
    const board = boardFuerAngemeldete(await listBoard({}), v);
    const e = board.find((x) => x.kind === "match" && x.id === s.match.id);
    expect(e, "Spiel steht im Board").toBeDefined();
    if (!e || e.kind !== "match") return;
    const p = [...e.homePlayers, ...e.awayPlayers].find((x) => x.userId === s.privat.id)!;
    expect(p.isPro, name).toBe(sieht);
    expect(p.felderSichtbar, name).toBe(sieht);
  });
});

describe("Teammitglied, das nicht in der Lobby steht", () => {
  it("sieht die Felder des privaten Teilnehmers (Kader derselben Seite)", async () => {
    const s = await aufbau();
    const kader = await makeUser("ka");
    await db.insert(teamMembers).values({ teamId: s.home.id, userId: kader.id, role: "player" });
    const view = (await getLobby(s.match.id, { id: kader.id, role: "player" }))!;
    expect(view.participants.find((x) => x.userId === s.privat.id)).toMatchObject({ isVerifiedPro: true, felderSichtbar: true });
  });
});
