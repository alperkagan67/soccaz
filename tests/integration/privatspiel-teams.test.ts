import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, matches, teamMembers, teams } from "@/db/schema";
import { gameInvites } from "@/db/schema-matchmaking";
import { createPrivateGame, PLATZHALTER_NAME, privatspielTeamWaehlen } from "@/server/privategame";
import { listBoard } from "@/server/board";
import { myCurrent } from "@/server/mygame";
import { createTeam, MAX_TEAMS_CREATED_PER_USER } from "@/server/teams";
import { setSetting } from "@/server/settings";
import { cleanup, makeTeam, makeUser } from "./helpers";
import { makeVollesTeam } from "./helpers-team";

// Privatspiel neu (Team-Pflicht, Entscheid t2q): Ein Captain legt das Spiel für sein echtes, VOLLSTÄNDIGES Team an; der Gegner ist bis zur Annahme ein Platzhalter-Team.
beforeAll(async () => {
  await setSetting(null, "payments_enabled", false);
});
afterAll(cleanup);

const days = (n: number) => new Date(Date.now() + n * 86_400_000);
const basis = { city: "Essen", venueText: "Soccerhalle Test", startsAt: days(4), durationMin: 60, rentCents: 8_000 };

describe("createPrivateGame mit Team", () => {
  // Erstnutzer B4 Lauf 2, Befund 4: das eigene Privatspiel steht in „Meine aktuellen Spiele“, aber nie in der öffentlichen Liste „Offene Spiele“ (/suche) und für Fremde nirgends
  it("Privatspiel mit echtem Team: nicht in der öffentlichen Liste (listBoard, auch nach Spielart), nur für Team und Teilnehmer in „Meine aktuellen Spiele“", async () => {
    const cap = await makeUser("ptv1");
    const { team } = await makeVollesTeam(cap.id, "Sichtbar", 4);
    const { match } = await createPrivateGame(cap.id, { ...basis, teamId: team.id });
    for (const filter of [{}, { kind: "match" as const }, { kind: "search" as const }, { city: "Essen" }]) {
      const board = await listBoard(filter);
      expect(board.some((e) => e.kind === "match" && e.id === match.id), JSON.stringify(filter)).toBe(false);
    }
    expect((await myCurrent(cap.id)).games.some((g) => g.id === match.id)).toBe(true); // der Veranstalter sieht es
    const fremd = await makeUser("ptv2");
    expect((await myCurrent(fremd.id)).games.some((g) => g.id === match.id)).toBe(false); // ein Fremder nicht
  });

  it("legt Spiel, Platzhalter-Team und Einladung an: Heim = das echte Team, Gast = Platzhalter ohne Mitglieder, der Captain spielt im echten Team mit", async () => {
    const cap = await makeUser("ptc1");
    const { team } = await makeVollesTeam(cap.id, "Heim", 4);
    const { match, token } = await createPrivateGame(cap.id, { ...basis, teamId: team.id });
    expect(match.kind).toBe("private");
    expect(match.visibility).toBe("private");
    expect(match.homeTeamId).toBe(team.id);
    expect(match.status).toBe("lobby");
    const [platzhalter] = await db.select().from(teams).where(eq(teams.id, match.awayTeamId));
    expect(platzhalter).toMatchObject({ name: PLATZHALTER_NAME, kind: "private" });
    expect(await db.select().from(teamMembers).where(eq(teamMembers.teamId, platzhalter.id))).toHaveLength(0);
    const [teilnahme] = await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, cap.id)));
    expect(teilnahme.teamId).toBe(team.id);
    const [einladung] = await db.select().from(gameInvites).where(eq(gameInvites.matchId, match.id));
    expect(einladung.token).toBe(token);
    const [protokoll] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, match.id), eq(auditLog.action, "private.create")));
    expect(protokoll.after).toMatchObject({ teamId: team.id });
  });

  it("Spielformat bestimmt die Mindestgröße: 4/6/8/10 Spieler brauchen 2/3/4/4 Mitglieder, eines weniger wird mit Ist und Soll abgelehnt", async () => {
    for (const [maxPlayers, mindest] of [[4, 2], [6, 3], [8, 4], [10, 4]] as const) {
      const cap = await makeUser("ptf");
      const { team: voll } = await makeVollesTeam(cap.id, `Voll${maxPlayers}`, mindest);
      await createPrivateGame(cap.id, { ...basis, teamId: voll.id, maxPlayers }); // gerade genug
      const { team: knapp } = await makeVollesTeam(cap.id, `Knapp${maxPlayers}`, mindest - 1);
      await expect(createPrivateGame(cap.id, { ...basis, teamId: knapp.id, maxPlayers }), `${maxPlayers} Spieler`).rejects.toThrow(new RegExp(`erst ${mindest - 1} von ${mindest} Mitgliedern`));
    }
  });

  it("nur der Captain des Teams: Mitglied, Fremder, fremdes Team, aufgelöstes Team, Spiel-Team und ungültige ID werden abgelehnt, nichts wird angelegt", async () => {
    const cap = await makeUser("ptc2");
    const { team, weitere } = await makeVollesTeam(cap.id, "Nur Captain", 4);
    await expect(createPrivateGame(weitere[0].id, { ...basis, teamId: team.id })).rejects.toThrow(/Nur Captains/);
    const fremder = await makeUser("ptc3");
    await expect(createPrivateGame(fremder.id, { ...basis, teamId: team.id })).rejects.toThrow(/Nur Captains/);
    const archiviert = await makeVollesTeam(cap.id, "Archiviert", 4);
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, archiviert.team.id));
    const spielTeam = await makeTeam(cap.id, "Spiel-Team");
    await db.update(teams).set({ kind: "private" }).where(eq(teams.id, spielTeam.id));
    const vorher = (await db.select().from(teams)).length; // nach dem Anlegen aller Testteams
    await expect(createPrivateGame(cap.id, { ...basis, teamId: archiviert.team.id })).rejects.toThrow(/Bitte wähle das Team/);
    await expect(createPrivateGame(cap.id, { ...basis, teamId: spielTeam.id })).rejects.toThrow(/Bitte wähle das Team/);
    await expect(createPrivateGame(cap.id, { ...basis, teamId: "kein-uuid" })).rejects.toThrow(/Bitte wähle das Team/);
    await expect(createPrivateGame(cap.id, { ...basis, teamId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(/Bitte wähle das Team/);
    expect((await db.select().from(teams)).length).toBe(vorher); // kein Platzhalter ist übrig geblieben
    expect(await db.select().from(matches).where(eq(matches.homeTeamId, team.id))).toHaveLength(0);
  });

  it("die bisherigen Prüfungen bleiben (Spielerzahl, Dauer, Miete, Vorlauf) und sie laufen vor dem Anlegen", async () => {
    const cap = await makeUser("ptc4");
    const { team } = await makeVollesTeam(cap.id, "Prüfungen", 4);
    await expect(createPrivateGame(cap.id, { ...basis, teamId: team.id, maxPlayers: 7 })).rejects.toThrow(/gerade/);
    await expect(createPrivateGame(cap.id, { ...basis, teamId: team.id, durationMin: 75 })).rejects.toThrow(/60 oder 90/);
    await expect(createPrivateGame(cap.id, { ...basis, teamId: team.id, rentCents: null })).rejects.toThrow(/Hallenmiete/);
    await expect(createPrivateGame(cap.id, { ...basis, teamId: team.id, startsAt: new Date(Date.now() + 60_000) })).rejects.toThrow();
  });

  it("Privatspiele verbrauchen das Kontingent 'höchstens 5 Teams gründen' nicht (Platzhalter zählen nicht als gegründete Teams)", async () => {
    const cap = await makeUser("ptc5");
    const { team } = await makeVollesTeam(cap.id, "Kontingent", 4);
    for (let i = 0; i < MAX_TEAMS_CREATED_PER_USER + 1; i++) await createPrivateGame(cap.id, { ...basis, teamId: team.id });
    // das Team aus makeVollesTeam (kind team, createdBy cap) zählt: noch MAX - 1 weitere dürfen gegründet werden
    for (let i = 0; i < MAX_TEAMS_CREATED_PER_USER - 1; i++) await createTeam(cap.id, { name: `Kontingent Neu ${i} ${Math.random().toString(36).slice(2, 8)}`, city: "Essen", strength: 3 });
    await expect(createTeam(cap.id, { name: `Kontingent Zu viel ${Math.random().toString(36).slice(2, 8)}`, city: "Essen", strength: 3 })).rejects.toThrow(/höchstens/);
  });
});

describe("privatspielTeamWaehlen (Form ohne Teamwahl)", () => {
  it("genau ein Captain-Team: das; kein Captain-Team: Meldung mit den zwei Wegen; mehrere: Aufforderung zu wählen; ein gewähltes Team wird durchgereicht", async () => {
    const solo = await makeUser("ptw1");
    await expect(privatspielTeamWaehlen(solo.id, null)).rejects.toThrow(/Gründe eins oder bitte deinen Captain/);
    const cap = await makeUser("ptw2");
    const a = await makeTeam(cap.id, "Wahl A");
    expect(await privatspielTeamWaehlen(cap.id, null)).toBe(a.id);
    const mitglied = await makeUser("ptw3");
    await db.insert(teamMembers).values({ teamId: a.id, userId: mitglied.id, role: "player" });
    await expect(privatspielTeamWaehlen(mitglied.id, null)).rejects.toThrow(/Gründe eins oder bitte deinen Captain/); // nur Mitglied, kein Captain
    await makeTeam(cap.id, "Wahl B");
    await expect(privatspielTeamWaehlen(cap.id, null)).rejects.toThrow(/Bitte wähle das Team/);
    expect(await privatspielTeamWaehlen(cap.id, a.id)).toBe(a.id);
  });
});
