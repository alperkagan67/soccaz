import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import type { Role } from "@/lib/roles";
import { media } from "@/db/schema-content";
import { tournamentMatches, tournamentTeams, tournaments } from "@/db/schema-league";
import { getMedia } from "@/server/media";
import { canViewMatch, getMatchPage } from "@/server/results";
import { turnierspielSichtbar } from "@/server/turnier-sicht";
import { cleanup, grantVenueAccess, makeMatch, makeUser } from "./helpers";

// Anwaltspaket 4e: Spiele privater Turniere nur für Beteiligte, Spielfotos mit Sichtprüfung. Matrix: privat/öffentlich x Veranstalter, Mitglied, Token, Fremder, Gast, Admin, Halle.
afterAll(cleanup);
beforeAll(() => {
  vi.stubEnv("MATCH_PHOTOS_ENABLED", "1");
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const DAY = 86_400_000;

async function turnierspiel(isPrivate: boolean) {
  const token = `tok-${Math.random().toString(36).slice(2)}-geheim-123456`; // je Turnier eindeutig (Unique-Index)
  const m = await makeMatch({ hoursAhead: 48 });
  await db.update(matches).set({ kind: "tournament", visibility: "private" }).where(eq(matches.id, m.match.id));
  const org = await makeUser("ts-org");
  const [v] = await db.insert(venues).values({ name: `E2E Sicht-Halle ${Math.random().toString(36).slice(2, 8)}`, city: "Essen", source: "manual" }).returning({ id: venues.id });
  const [t] = await db
    .insert(tournaments)
    .values({
      organizerId: org.id,
      name: `Sicht ${Math.random().toString(36).slice(2, 6)}`,
      city: "Essen",
      startsOn: new Date(Date.now() + 12 * DAY).toISOString().slice(0, 10),
      format: "knockout",
      maxTeams: 4,
      status: "running",
      startsAt: new Date(Date.now() + 12 * DAY),
      isPrivate,
      inviteToken: token,
      venueId: v.id,
    } as typeof tournaments.$inferInsert)
    .returning();
  await db.insert(tournamentTeams).values({ tournamentId: t.id, teamId: m.home.id, captainId: m.adminA.id });
  await db.insert(tournamentMatches).values({ tournamentId: t.id, stage: "ko:2", round: 1, slot: 1, teamA: m.home.id, teamB: m.away.id, matchId: m.match.id });
  const betreiber = await makeUser("ts-halle");
  await grantVenueAccess(v.id, betreiber.id);
  const fremder = await makeUser("ts-fremd");
  const admin = await makeUser("ts-admin", "admin");
  return { ...m, token, org, t, betreiber, fremder, admin, matchId: m.match.id };
}
const v = (u: { id: string; role?: string }) => ({ id: u.id, role: (u.role ?? "player") as Role });

describe("turnierspielSichtbar", () => {
  it("öffentliches Turnier: jeder, auch Gäste und Fremde (Zuschauer-Modell wie bisher)", async () => {
    const s = await turnierspiel(false);
    expect(await turnierspielSichtbar(s.matchId, null)).toBe(true);
    expect(await turnierspielSichtbar(s.matchId, v(s.fremder))).toBe(true);
  });

  it("privates Turnier: Veranstalter, Admin, Mitglied eines angemeldeten Teams, Betreiber der Halle, gültiger Token ja", async () => {
    const s = await turnierspiel(true);
    expect(await turnierspielSichtbar(s.matchId, v(s.org))).toBe(true);
    expect(await turnierspielSichtbar(s.matchId, v({ id: s.admin.id, role: "admin" }))).toBe(true);
    expect(await turnierspielSichtbar(s.matchId, v(s.adminA))).toBe(true); // Captain des angemeldeten Heim-Teams
    expect(await turnierspielSichtbar(s.matchId, v(s.betreiber))).toBe(true);
    expect(await turnierspielSichtbar(s.matchId, null, s.token)).toBe(true); // Gast mit Einladungslink
    expect(await turnierspielSichtbar(s.matchId, v(s.fremder), s.token)).toBe(true);
  });

  it("privates Turnier: Gast, Fremder, falscher oder fehlender Token, Team ohne Anmeldung nein", async () => {
    const s = await turnierspiel(true);
    expect(await turnierspielSichtbar(s.matchId, null)).toBe(false);
    expect(await turnierspielSichtbar(s.matchId, v(s.fremder))).toBe(false);
    expect(await turnierspielSichtbar(s.matchId, v(s.fremder), "falsch")).toBe(false);
    expect(await turnierspielSichtbar(s.matchId, v(s.fremder), s.token.slice(0, -1))).toBe(false);
    expect(await turnierspielSichtbar(s.matchId, null, ["x"])).toBe(false);
    expect(await turnierspielSichtbar(s.matchId, v(s.adminB))).toBe(false); // Gast-Team des Spiels, aber nicht im Turnier angemeldet
  });

  it("unbekannte oder ungültige Spiel-ID: nein; Turnierspiel ohne Turnier: nein (fail closed)", async () => {
    const s = await turnierspiel(true);
    expect(await turnierspielSichtbar("00000000-0000-4000-8000-000000000000", v(s.org))).toBe(false);
    expect(await turnierspielSichtbar("kein-uuid", v(s.org))).toBe(false);
    const ohne = await makeMatch({});
    await db.update(matches).set({ kind: "tournament" }).where(eq(matches.id, ohne.match.id));
    expect(await turnierspielSichtbar(ohne.match.id, v(ohne.adminA))).toBe(false);
  });

  it("canViewMatch: Turnierspiel nur mit turnierSicht (fail closed ohne Angabe); Seite und Live-Kanal entscheiden damit", async () => {
    const s = await turnierspiel(true);
    const page = (await getMatchPage(s.matchId, v(s.fremder)))!;
    expect(canViewMatch(page)).toBe(false);
    expect(canViewMatch(page, await turnierspielSichtbar(s.matchId, v(s.fremder)))).toBe(false);
    expect(canViewMatch(page, await turnierspielSichtbar(s.matchId, v(s.fremder), s.token))).toBe(true);
  });
});

describe("getMedia: Spielfotos", () => {
  const foto = async (matchId: string, ownerId: string) => {
    const data = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#123456" } }).webp().toBuffer();
    const [r] = await db.insert(media).values({ ownerId, kind: "match_photo", refId: matchId, mime: "image/webp", data }).returning({ id: media.id });
    return r.id;
  };

  it("Foto eines privaten Turnierspiels: Beteiligte, Halle, Token ja; Fremder, Gast und Aufruf ohne Betrachter nein", async () => {
    const s = await turnierspiel(true);
    const id = await foto(s.matchId, s.adminA.id);
    expect(await getMedia(id, v(s.org))).not.toBeNull();
    expect(await getMedia(id, v(s.adminA))).not.toBeNull();
    expect(await getMedia(id, v(s.betreiber))).not.toBeNull();
    expect(await getMedia(id, v(s.fremder), s.token)).not.toBeNull();
    expect(await getMedia(id, v(s.fremder))).toBeNull();
    expect(await getMedia(id, v(s.fremder), "falsch")).toBeNull();
    expect(await getMedia(id)).toBeNull(); // kein Betrachter angegeben: nie
  });

  it("Foto eines öffentlichen Turniers: jeder Angemeldete", async () => {
    const s = await turnierspiel(false);
    const id = await foto(s.matchId, s.adminA.id);
    expect(await getMedia(id, v(s.fremder))).not.toBeNull();
  });

  it("Foto eines normalen privaten Spiels: nur Teilnehmer, Teammitglieder, Admin; ein öffentliches Spiel jeder Angemeldete", async () => {
    const m = await makeMatch({});
    await db.update(matches).set({ visibility: "private" }).where(eq(matches.id, m.match.id));
    const fremder = await makeUser("ts-f2");
    const admin = await makeUser("ts-a2", "admin");
    const id = await foto(m.match.id, m.adminA.id);
    expect(await getMedia(id, v(m.adminA))).not.toBeNull();
    expect(await getMedia(id, v(admin))).not.toBeNull();
    expect(await getMedia(id, v(fremder))).toBeNull();
    await db.update(matches).set({ visibility: "public" }).where(eq(matches.id, m.match.id));
    expect(await getMedia(id, v(fremder))).not.toBeNull();
  });

  it("Profilbild und Teamlogo bleiben für jeden Angemeldeten abrufbar (Entscheid 24.11.), ohne Betrachter ebenfalls (die Route verlangt die Anmeldung davor)", async () => {
    const u = await makeUser("ts-av");
    const data = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).webp().toBuffer();
    const [r] = await db.insert(media).values({ ownerId: u.id, kind: "avatar", refId: u.id, mime: "image/webp", data }).returning({ id: media.id });
    expect(await getMedia(r.id)).not.toBeNull();
    expect(await getMedia(r.id, v(await makeUser("ts-av2")))).not.toBeNull();
  });
});
