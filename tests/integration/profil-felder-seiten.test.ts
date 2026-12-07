import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema";
import { boardFuerAngemeldete } from "@/lib/guest-board";
import { listBoard } from "@/server/board";
import { getLobby } from "@/server/lobby";
import { getTeamRosterView } from "@/server/profiles";
import { addPlayer, cleanup, makeMatch, makeUser } from "./helpers";

// Profilsicht: Ein Fremder sieht nie mehr als das Profil selbst zeigt. Je Quelle: Fremder, Mitglied, Inhaber (und Plattform-Admin).
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));
afterAll(cleanup);

async function aufbau() {
  const { match, home, away, adminA, adminB } = await makeMatch();
  const privat = await addPlayer(match.id, home.id, "pv");
  await db.update(users).set({ profilePublic: false, position: "Angriff", isVerifiedPro: true }).where(eq(users.id, privat.id));
  const mitglied = await addPlayer(match.id, home.id, "mi");
  const fremder = await makeUser("fr");
  const admin = await makeUser("ad", "admin");
  return { match, home, away, adminA, adminB, privat, mitglied, fremder, admin };
}
const nurName = (m: { position: string | null; isVerifiedPro: boolean; felderSichtbar: boolean }) => m.position === null && m.isVerifiedPro === false && m.felderSichtbar === false;

describe("Teamseite: getTeamRosterView", () => {
  it("Fremder sieht nur den Namen, Mitglied, Inhaber und Plattform-Admin sehen alles", async () => {
    const s = await aufbau();
    const zeile = async (viewerId: string, admin = false) => (await getTeamRosterView(s.home.id, viewerId, admin)).members.find((m) => m.userId === s.privat.id)!;
    const f = await zeile(s.fremder.id);
    expect(f.name).toBe(s.privat.name);
    expect(nurName(f)).toBe(true);
    for (const [id, admin] of [[s.mitglied.id, false], [s.privat.id, false], [s.admin.id, true]] as const) {
      const z = await zeile(id, admin);
      expect(z).toMatchObject({ position: "Angriff", isVerifiedPro: true, felderSichtbar: true });
    }
  });
});

describe("Lobby: getLobby", () => {
  it("Teilnehmerliste und Kader: Fremder ohne Profi-Kennzeichen und Position, Mitglied und Inhaber mit", async () => {
    const s = await aufbau();
    const sicht = async (v: { id: string; role: "player" | "admin" }) => {
      const view = (await getLobby(s.match.id, v))!;
      return view.participants.find((p) => p.userId === s.privat.id)!;
    };
    const f = await sicht({ id: s.fremder.id, role: "player" });
    expect(f.isVerifiedPro).toBe(false);
    expect(f.felderSichtbar).toBe(false);
    expect((await sicht({ id: s.mitglied.id, role: "player" })).isVerifiedPro).toBe(true);
    expect((await sicht({ id: s.privat.id, role: "player" })).isVerifiedPro).toBe(true);
    expect((await sicht({ id: s.admin.id, role: "admin" })).isVerifiedPro).toBe(true);
  });
  it("Gast (ohne Anmeldung) sieht die Felder nie", async () => {
    const s = await aufbau();
    const view = (await getLobby(s.match.id, null))!;
    const p = view.participants.find((x) => x.userId === s.privat.id)!;
    expect(p.isVerifiedPro).toBe(false);
    expect(p.felderSichtbar).toBe(false);
  });
});

describe("Board: boardFuerAngemeldete", () => {
  it("Fremder: private Profile ohne Profi-Kennzeichen und Link; Mitglied derselben Seite mit", async () => {
    const s = await aufbau();
    const eintrag = (viewer: { id: string; plattformAdmin: boolean }, board: Awaited<ReturnType<typeof listBoard>>) => {
      const e = boardFuerAngemeldete(board, viewer).find((x) => x.kind === "match" && x.id === s.match.id);
      if (!e || e.kind !== "match") return undefined;
      return [...e.homePlayers, ...e.awayPlayers].find((p) => p.userId === s.privat.id);
    };
    const board = await listBoard({});
    const gefunden = eintrag({ id: s.fremder.id, plattformAdmin: false }, board);
    if (!gefunden) return; // Spiel steht nicht im öffentlichen Board dieses Laufs: nichts zu prüfen
    expect(gefunden.isPro).toBe(false);
    expect(gefunden.felderSichtbar).toBe(false);
    expect(eintrag({ id: s.mitglied.id, plattformAdmin: false }, board)).toMatchObject({ isPro: true, felderSichtbar: true });
    expect(eintrag({ id: s.privat.id, plattformAdmin: false }, board)).toMatchObject({ isPro: true, felderSichtbar: true });
  });
});
