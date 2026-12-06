import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { auditLog, matches, notifications } from "@/db/schema";
import { tournamentMatches, tournamentPlayers, tournamentTeams, tournaments } from "@/db/schema-league";
import { JOBS, runJob } from "@/server/jobs";
import { getSetting, setSetting } from "@/server/settings";
import { createTournament, registerTeam, setOrganizer, setRosterComplete } from "@/server/tournaments";
import { cleanup, makeTeam, makeUser } from "./helpers";
import { fuelleTeam } from "./helpers-team";

// Turnier 12.12. (t2q): Ein Gratis-Turnier mit Hallentext (ohne Partnerhalle, Zahlungen AUS) wird von KEINEM Hintergrundjob abgesagt, vom Anlegen bis nach dem Turnierende.
// Die Zeit wird an den Turnierdaten verstellt (Start, Anmeldeschluss, Anlage rücken in die Vergangenheit), damit App- und Datenbankuhr übereinstimmen.
let vorher: { payments: boolean; card: boolean };
beforeAll(async () => {
  vorher = { payments: (await getSetting<boolean>("payments_enabled", false)) === true, card: (await getSetting<boolean>("card_payments_enabled", false)) === true };
});
afterAll(async () => {
  await setSetting(null, "payments_enabled", vorher.payments);
  await setSetting(null, "card_payments_enabled", vorher.card);
  await cleanup();
});

const MIN = 60_000;
const H = 60 * MIN;
const D = 24 * H;
const DAUER_MIN = 180;

/** Zeitpunkte aus Sicht des Turniers: so viel Zeit bis zum Start (negativ = vorbei). */
const ZEITPUNKTE: [string, number][] = [
  ["lange vor dem Anmeldeschluss", 12 * D],
  ["Anmeldeschluss gerade vorbei", 3 * D],
  ["48-Stunden-Frist vorbei", 47 * H],
  ["24 Stunden vor dem Start", 23 * H],
  ["1-Stunden-Frist vorbei", 30 * MIN],
  ["Startzeit gerade vorbei", -MIN],
  ["Turnierende vorbei", -(DAUER_MIN * MIN + H)],
  ["Wochen danach", -30 * D],
];

let n = 0;
async function aufbau(opts: { teams: number; bereit: number; maxTeams: number }) {
  await setSetting(null, "payments_enabled", false);
  await setSetting(null, "card_payments_enabled", false);
  const org = await makeUser("ka-org");
  const admin = await makeUser("ka-adm", "admin");
  await setOrganizer(admin.id, org.id, true);
  const t = await createTournament(org.id, { name: `Bleibt-Cup ${++n}`, city: "Essen", venueText: "Sporthalle Am Beispielweg", startsAt: new Date(Date.now() + 12 * D), registrationDeadline: new Date(Date.now() + 8 * D), maxTeams: opts.maxTeams, durationMin: DAUER_MIN, isPrivate: false });
  const caps: { id: string; teamId: string }[] = [];
  for (let i = 0; i < opts.teams; i++) {
    const cap = await makeUser("ka-cap");
    const team = await makeTeam(cap.id, `Bleibt ${n}-${i}`);
    await fuelleTeam(team.id);
    await registerTeam(cap.id, t.id, team.id);
    for (let p = 1; p < 4; p++) await db.insert(tournamentPlayers).values({ tournamentId: t.id, teamId: team.id, userId: (await makeUser("ka-pl")).id });
    if (i < opts.bereit) await db.update(tournamentTeams).set({ readyAt: new Date() }).where(and(eq(tournamentTeams.tournamentId, t.id), eq(tournamentTeams.teamId, team.id)));
    caps.push({ id: cap.id, teamId: team.id });
  }
  return { org, t, caps };
}

/** Rückt das Turnier in der Zeit: Start in `bisStart` Millisekunden, Anlage `vorlauf` davor, Anmeldeschluss 4 Tage (kurzer Vorlauf: 2 Stunden) vor dem Start. */
async function versetze(tournamentId: string, bisStart: number, vorlauf: number) {
  const startsAt = new Date(Date.now() + bisStart);
  await db
    .update(tournaments)
    .set({ startsAt, startsOn: startsAt.toISOString().slice(0, 10), createdAt: new Date(startsAt.getTime() - vorlauf), registrationDeadline: new Date(startsAt.getTime() - (vorlauf > 2 * D ? 4 * D : 2 * H)) })
    .where(eq(tournaments.id, tournamentId));
  const spiele = (await db.select({ id: tournamentMatches.matchId }).from(tournamentMatches).where(eq(tournamentMatches.tournamentId, tournamentId))).flatMap((s) => (s.id ? [s.id] : []));
  if (spiele.length) await db.update(matches).set({ startsAt }).where(inArray(matches.id, spiele));
}

async function alleJobs() {
  for (const name of Object.keys(JOBS)) await runJob(name);
}

const zeile = async (id: string) => (await db.select().from(tournaments).where(eq(tournaments.id, id)))[0];
const absagen = (id: string) => db.select().from(auditLog).where(and(eq(auditLog.action, "tournament.cancel"), eq(auditLog.entityId, id)));
const mitteilungen = async (userId: string) => (await db.select({ title: notifications.title }).from(notifications).where(eq(notifications.userId, userId))).map((x) => x.title);

async function durchlauf(t: { id: string }, status: "registration" | "running", vorlauf: number, personen: string[]) {
  for (const [name, bisStart] of ZEITPUNKTE) {
    if (bisStart >= vorlauf) continue; // vor der Anlage gibt es das Turnier noch nicht
    await versetze(t.id, bisStart, vorlauf);
    await alleJobs();
    await alleJobs(); // zweiter Lauf: auch Nachholen und Wiederholen sagt nicht ab
    expect((await zeile(t.id)).status, name).toBe(status);
    expect(await absagen(t.id), name).toHaveLength(0);
    for (const p of personen) expect(await mitteilungen(p), name).not.toContain("Turnier abgesagt");
  }
}

describe("Gratis-Turnier mit Hallentext, Zahlungen AUS: kein Hintergrundjob sagt es ab", () => {
  it("die Jobliste ist die geprüfte (kommt ein Job dazu, läuft er hier mit; diese Zahl bewusst anpassen)", () => {
    expect(Object.keys(JOBS)).toHaveLength(21); // 012 M6b: der Abrechnungs-Job vom Guthaben (settle-matches) ist entfallen
  });

  it("angelegt ohne Partnerhalle, kostenlos", async () => {
    const { t } = await aufbau({ teams: 0, bereit: 0, maxTeams: 8 });
    expect([t.venueId, t.venueText, t.totalCents]).toEqual([null, "Sporthalle Am Beispielweg", 0]);
  });

  it("unvollständig (5 von 8 Teams, 2 bereit), lange im Voraus angelegt: bleibt in der Anmeldung bis Wochen nach dem Ende; die Jobs haben das Turnier gesehen", async () => {
    const { org, t, caps } = await aufbau({ teams: 5, bereit: 2, maxTeams: 8 });
    await durchlauf(t, "registration", 13 * D, [org.id, caps[0].id, caps[4].id]);
    expect(await mitteilungen(org.id)).toContain("Anmeldeschluss erreicht"); // der Frist-Job lief wirklich über dieses Turnier
    expect(await mitteilungen(org.id)).toContain("Das Turnier beginnt bald");
  });

  it("niemand angemeldet bzw. kurzfristig angelegt (unter 48 Stunden Vorlauf, 1-Stunden-Frist): bleibt", async () => {
    const leer = await aufbau({ teams: 0, bereit: 0, maxTeams: 8 });
    await durchlauf(leer.t, "registration", 13 * D, [leer.org.id]);
    const kurz = await aufbau({ teams: 4, bereit: 3, maxTeams: 8 });
    await durchlauf(kurz.t, "registration", 24 * H, [kurz.org.id, kurz.caps[0].id]);
  });

  it("voll und mit Spielplan (läuft), kein Ergebnis eingetragen: weder Turnier noch Spiele werden abgesagt", async () => {
    const { org, t, caps } = await aufbau({ teams: 4, bereit: 3, maxTeams: 4 });
    await setRosterComplete(caps[3].id, t.id, true);
    expect((await zeile(t.id)).status).toBe("running");
    await durchlauf(t, "running", 13 * D, [org.id, caps[0].id]);
    const spiele = await db.select({ status: matches.status }).from(matches).innerJoin(tournamentMatches, eq(tournamentMatches.matchId, matches.id)).where(eq(tournamentMatches.tournamentId, t.id));
    expect(spiele.length).toBeGreaterThan(0);
    expect(spiele.map((s) => s.status)).not.toContain("cancelled");
  });

  it("Gegenprobe: ein Turnier MIT Preis in derselben Lage sagen dieselben Jobs zur Frist ab (der Prüfaufbau kann also absagen)", async () => {
    const { t } = await aufbau({ teams: 5, bereit: 2, maxTeams: 8 });
    await db.update(tournaments).set({ totalCents: 16000, hourlyCents: 8000 }).where(eq(tournaments.id, t.id));
    await versetze(t.id, 30 * MIN, 24 * H);
    await alleJobs();
    expect((await zeile(t.id)).status).toBe("cancelled");
    expect(await absagen(t.id)).toHaveLength(1);
  });
});
