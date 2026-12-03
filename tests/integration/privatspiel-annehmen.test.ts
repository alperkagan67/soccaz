import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, matches, notifications, teamMembers, teams } from "@/db/schema";
import { gameInvites } from "@/db/schema-matchmaking";
import { assignSubstitute, cancelMatch, joinLobby, randomSplit, unassignParticipant } from "@/server/lobby";
import { acceptPrivateInvite, createPrivateGame, getGameInvitePreview, istAltPrivatspiel, joinPrivateGame } from "@/server/privategame";
import { setSetting } from "@/server/settings";
import { cleanup, makeUser } from "./helpers";
import { altesPrivatspiel } from "./helpers-privat-alt";
import { makeVollesTeam } from "./helpers-team";

// Privatspiel annehmen (Team-Pflicht, Entscheid t2q): Der Captain des Gegners nimmt mit seinem vollständigen Team an; Platzhalter weg, Link verbraucht, Bestandsspiele laufen weiter.
beforeAll(async () => {
  await setSetting(null, "payments_enabled", false);
});
afterAll(cleanup);

const days = (n: number) => new Date(Date.now() + n * 86_400_000);
const basis = { city: "Essen", venueText: "Soccerhalle Test", startsAt: days(4), durationMin: 60, rentCents: 0 };

async function neuesSpiel(maxPlayers = 10) {
  const capA = await makeUser("pacapa");
  const { team: teamA, weitere: mitgliederA } = await makeVollesTeam(capA.id, "Heim", 4);
  const { match, token } = await createPrivateGame(capA.id, { ...basis, teamId: teamA.id, maxPlayers });
  return { capA, teamA, mitgliederA, match, token, platzhalterId: match.awayTeamId };
}
async function gegner(mitglieder = 4, tag = "Gast") {
  const capB = await makeUser("pacapb");
  const { team: teamB, weitere } = await makeVollesTeam(capB.id, tag, mitglieder);
  return { capB, teamB, weitere };
}
const spielZeile = async (id: string) => (await db.select().from(matches).where(eq(matches.id, id)))[0];
const teamZeile = async (id: string) => (await db.select().from(teams).where(eq(teams.id, id)))[0];

describe("acceptPrivateInvite: der Gegner-Captain nimmt an", () => {
  it("setzt das echte Gegner-Team ein, löscht den Platzhalter, verbraucht den Link, benachrichtigt den Veranstalter; beide Teams treten über die Lobby bei", async () => {
    const s = await neuesSpiel();
    const g = await gegner();
    const vorschau = await getGameInvitePreview(s.token);
    expect(vorschau).toMatchObject({ status: "valid", art: "gegnerOffen" });
    const r = await acceptPrivateInvite(g.capB.id, s.token, g.teamB.id);
    expect(r.matchId).toBe(s.match.id);
    const m = await spielZeile(s.match.id);
    expect(m.awayTeamId).toBe(g.teamB.id);
    expect(m.homeTeamId).toBe(s.teamA.id);
    expect(m.status).toBe("lobby");
    expect(await teamZeile(s.platzhalterId)).toBeUndefined(); // Platzhalter gelöscht
    expect(await db.select().from(gameInvites).where(eq(gameInvites.matchId, s.match.id))).toHaveLength(0);
    expect((await getGameInvitePreview(s.token)).status).toBe("invalid");
    const [n] = await db.select().from(notifications).where(and(eq(notifications.userId, s.capA.id), eq(notifications.type, "match.found")));
    expect(n.title).toBe("Ein Gegner hat dein Spiel angenommen");
    expect(n.url).toBe(`/lobby/${s.match.id}`);
    expect((await db.select().from(auditLog).where(and(eq(auditLog.entityId, s.match.id), eq(auditLog.action, "private.accept")))).length).toBe(1);
    // normale Team-Lobby: Mitglieder beider Teams treten bei, Fremde nicht
    await joinLobby(s.mitgliederA[0].id, s.match.id);
    await joinLobby(g.weitere[0].id, s.match.id);
    await expect(joinLobby((await makeUser("pafremd")).id, s.match.id)).rejects.toThrow(/Nur Mitglieder der beiden Teams/);
  });

  it("Spielformat: ein Spiel mit 4 Spielern braucht je Team nur 2 Mitglieder, auch beim Annehmen", async () => {
    const s = await neuesSpiel(4); // Heim-Team hat 4, Mindest 2
    const g = await gegner(2);
    await acceptPrivateInvite(g.capB.id, s.token, g.teamB.id);
    expect((await spielZeile(s.match.id)).awayTeamId).toBe(g.teamB.id);
    const s2 = await neuesSpiel(4);
    const knapp = await gegner(1);
    await expect(acceptPrivateInvite(knapp.capB.id, s2.token, knapp.teamB.id)).rejects.toThrow(/erst 1 von 2 Spielern/);
  });

  it("nur Captains mit vollständigem, anderem, echtem Team: Mitglied, Fremder, Heim-Team, zu kleines Team, Spiel-Team, aufgelöstes Team, ungültige ID: abgelehnt, nichts verändert", async () => {
    const s = await neuesSpiel();
    const g = await gegner(4);
    await expect(acceptPrivateInvite(g.weitere[0].id, s.token, g.teamB.id)).rejects.toThrow(/Nur Captains/);
    await expect(acceptPrivateInvite((await makeUser("paf1")).id, s.token, g.teamB.id)).rejects.toThrow(/Nur Captains/);
    await expect(acceptPrivateInvite(s.capA.id, s.token, s.teamA.id)).rejects.toThrow(/Das ist das Team, das das Spiel angelegt hat/);
    const klein = await gegner(3, "Klein");
    await expect(acceptPrivateInvite(klein.capB.id, s.token, klein.teamB.id)).rejects.toThrow(/erst 3 von 4 Spielern/);
    const spielTeam = await gegner(4, "Spielteam");
    await db.update(teams).set({ kind: "private" }).where(eq(teams.id, spielTeam.teamB.id));
    await expect(acceptPrivateInvite(spielTeam.capB.id, s.token, spielTeam.teamB.id)).rejects.toThrow(/Bitte wähle das Team|Nur Captains/);
    const archiviert = await gegner(4, "Archiv");
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, archiviert.teamB.id));
    await expect(acceptPrivateInvite(archiviert.capB.id, s.token, archiviert.teamB.id)).rejects.toThrow(/Bitte wähle das Team/);
    await expect(acceptPrivateInvite(g.capB.id, s.token, "kein-uuid")).rejects.toThrow(/Bitte wähle das Team/);
    const m = await spielZeile(s.match.id);
    expect(m.awayTeamId).toBe(s.platzhalterId); // unverändert
    expect(await teamZeile(s.platzhalterId)).toBeDefined();
    expect(await db.select().from(gameInvites).where(eq(gameInvites.matchId, s.match.id))).toHaveLength(1); // der Link bleibt gültig
  });

  it("Team-Kennung in Großschreibung und mit Leerzeichen wirkt wie die aus der Datenbank", async () => {
    const ROH = (id: string) => `  ${id.toUpperCase()} `;
    const s = await neuesSpiel();
    await expect(acceptPrivateInvite(s.capA.id, s.token, ROH(s.teamA.id))).rejects.toThrow(/Das ist das Team, das das Spiel angelegt hat/);
    const g = await gegner();
    await acceptPrivateInvite(g.capB.id, s.token, ROH(g.teamB.id));
    expect((await spielZeile(s.match.id)).awayTeamId).toBe(g.teamB.id);
    const [eintrag] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, s.match.id), eq(auditLog.action, "private.accept")));
    expect(eintrag.after).toMatchObject({ teamId: g.teamB.id });
  });

  it("ungültig, unbekannt, abgelaufen, abgesagt, schon angenommen, begonnen, Altspiel: EINE Meldung (kein Orakel)", async () => {
    const meldungen = new Set<string>();
    const versuch = async (token: string, userId: string, teamId: string) => {
      try {
        await acceptPrivateInvite(userId, token, teamId);
        throw new Error("hätte abgelehnt werden müssen");
      } catch (e) {
        meldungen.add((e as Error).message);
      }
    };
    const g = await gegner();
    await versuch("A".repeat(22), g.capB.id, g.teamB.id); // unbekannt
    const abgelaufen = await neuesSpiel();
    await db.update(gameInvites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(gameInvites.matchId, abgelaufen.match.id));
    await versuch(abgelaufen.token, g.capB.id, g.teamB.id);
    const abgesagt = await neuesSpiel();
    await cancelMatch(abgesagt.capA.id, abgesagt.match.id, "Doch nicht");
    await versuch(abgesagt.token, g.capB.id, g.teamB.id);
    const angenommen = await neuesSpiel();
    const g2 = await gegner();
    await acceptPrivateInvite(g2.capB.id, angenommen.token, g2.teamB.id);
    await versuch(angenommen.token, g.capB.id, g.teamB.id);
    const begonnen = await neuesSpiel();
    await db.update(matches).set({ startsAt: new Date(Date.now() - 60_000) }).where(eq(matches.id, begonnen.match.id));
    await versuch(begonnen.token, g.capB.id, g.teamB.id);
    const alt = await altesPrivatspiel((await makeUser("paalt")).id, basis);
    await versuch(alt.token, g.capB.id, g.teamB.id);
    expect([...meldungen]).toEqual(["Dieser Einladungslink ist ungültig oder abgelaufen. Bitte frag den Captain nach einem neuen."]);
  });

  it("der Anlegende kann zurücknehmen, solange kein Gegner da ist: das Spiel ist abgesagt, der Link nimmt niemanden mehr an", async () => {
    const s = await neuesSpiel();
    await cancelMatch(s.capA.id, s.match.id, "Termin passt nicht");
    expect((await spielZeile(s.match.id)).status).toBe("cancelled");
    const g = await gegner();
    await expect(acceptPrivateInvite(g.capB.id, s.token, g.teamB.id)).rejects.toThrow(/ungültig oder abgelaufen/);
  });
});

describe("Wettlauf und besetzte Teamzeile", () => {
  it("zwei Captains nehmen gleichzeitig an: genau einer gewinnt, der andere bekommt die Link-Meldung, nur ein Gegner, Platzhalter genau einmal gelöscht", async () => {
    const s = await neuesSpiel();
    const g1 = await gegner(4, "Eins");
    const g2 = await gegner(4, "Zwei");
    const r = await Promise.allSettled([acceptPrivateInvite(g1.capB.id, s.token, g1.teamB.id), acceptPrivateInvite(g2.capB.id, s.token, g2.teamB.id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const verloren = r.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(String(verloren.reason)).toMatch(/ungültig oder abgelaufen/);
    const m = await spielZeile(s.match.id);
    expect([g1.teamB.id, g2.teamB.id]).toContain(m.awayTeamId);
    expect(await teamZeile(s.platzhalterId)).toBeUndefined();
    expect((await db.select().from(auditLog).where(and(eq(auditLog.entityId, s.match.id), eq(auditLog.action, "private.accept")))).length).toBe(1);
  });

  it("ein anderer ändert das Gegner-Team gerade (Teamzeile gesperrt): Meldung 'gleich noch einmal', nichts verändert, danach geht es", async () => {
    const s = await neuesSpiel();
    const g = await gegner();
    let freigeben!: () => void;
    const tor = new Promise<void>((r) => (freigeben = r));
    let steht!: () => void;
    const bereit = new Promise<void>((r) => (steht = r));
    const halter = db.transaction(async (tx) => {
      await tx.select().from(teams).where(eq(teams.id, g.teamB.id)).for("update");
      steht();
      await tor;
    });
    halter.catch(() => undefined);
    try {
      await bereit;
      await expect(acceptPrivateInvite(g.capB.id, s.token, g.teamB.id)).rejects.toThrow(/gleich noch einmal versuchen/);
    } finally {
      freigeben();
      await halter;
    }
    expect((await spielZeile(s.match.id)).awayTeamId).toBe(s.platzhalterId);
    expect(await db.select().from(gameInvites).where(eq(gameInvites.matchId, s.match.id))).toHaveLength(1);
    await acceptPrivateInvite(g.capB.id, s.token, g.teamB.id);
    expect((await spielZeile(s.match.id)).awayTeamId).toBe(g.teamB.id);
  });
});

describe("Bestandsspiele (Altspiele) laufen weiter", () => {
  it("istAltPrivatspiel: Altspiel mit Wegwerf-Teams ja, neues Spiel und Teamspiel nein; Einzelspieler treten nur Altspielen per Link bei", async () => {
    const alt = await altesPrivatspiel((await makeUser("paalt2")).id, basis);
    expect(await istAltPrivatspiel(db, alt.match)).toBe(true);
    const neu = await neuesSpiel();
    expect(await istAltPrivatspiel(db, neu.match)).toBe(false);
    expect(await istAltPrivatspiel(db, { kind: "team", homeTeamId: neu.teamA.id })).toBe(false);
    const spieler = await makeUser("pajoin");
    await joinPrivateGame(spieler.id, alt.token); // Altspiel: Einzelspieler per Link, wie bisher
    await expect(joinPrivateGame(spieler.id, neu.token)).rejects.toThrow(/zwischen zwei Teams/);
    expect(await db.select().from(teamMembers).where(eq(teamMembers.userId, spieler.id))).toHaveLength(0); // nie als Mitglied irgendwo
  });

  it("Vorschau: Altspiel (art alt), neues Spiel mit Gegner (gegnerDa)", async () => {
    const alt = await altesPrivatspiel((await makeUser("paalt3")).id, basis);
    expect(await getGameInvitePreview(alt.token)).toMatchObject({ status: "valid", art: "alt", heimTeam: null });
    const s = await neuesSpiel();
    const v = await getGameInvitePreview(s.token);
    expect(v).toMatchObject({ status: "valid", art: "gegnerOffen" });
    expect((v as { heimTeam: string }).heimTeam).toContain("Heim");
  });
});

describe("Review: Platzhalter-Team nie mit Spielern belegt, aufgeräumt, nie ein Spiel gegen sich selbst", () => {
  it("Heim-Captain: randomSplit, unassignParticipant und assignSubstitute sind bei neuen Spielen gesperrt; kein Spieler landet im Platzhalter, die Annahme klappt danach", async () => {
    const s = await neuesSpiel();
    // Wartender ohne Team (so käme ein Spieler in den Pool): randomSplit würde ihn sonst dem leeren Platzhalter zuteilen
    const wartend = await makeUser("pawait");
    await db.insert(matchParticipants).values({ matchId: s.match.id, userId: wartend.id, teamId: null, isSubstitute: true });
    await expect(randomSplit(s.capA.id, s.match.id)).rejects.toThrow(/nur bei alten Privatspielen/);
    await expect(randomSplit(s.capA.id, s.match.id, true)).rejects.toThrow(/nur bei alten Privatspielen/);
    await expect(unassignParticipant(s.capA.id, s.match.id, s.capA.id)).rejects.toThrow(/nur bei alten Privatspielen/);
    await expect(assignSubstitute(s.capA.id, s.match.id, wartend.id, s.platzhalterId)).rejects.toThrow(/nur bei alten Privatspielen/);
    expect(await db.select().from(matchParticipants).where(eq(matchParticipants.teamId, s.platzhalterId))).toHaveLength(0);
    await db.delete(matchParticipants).where(eq(matchParticipants.userId, wartend.id)); // der Wartende war nur der Köder
    const g = await gegner();
    await acceptPrivateInvite(g.capB.id, s.token, g.teamB.id);
    expect((await spielZeile(s.match.id)).awayTeamId).toBe(g.teamB.id);
    expect(await teamZeile(s.platzhalterId)).toBeUndefined();
  });

  it("verweist doch noch etwas auf den Platzhalter (Teilnehmer), bricht die Annahme mit einer Meldung ab (kein 500), alles bleibt wie vorher", async () => {
    const s = await neuesSpiel();
    const u = await makeUser("paref");
    await db.insert(matchParticipants).values({ matchId: s.match.id, userId: u.id, teamId: s.platzhalterId });
    const g = await gegner();
    await expect(acceptPrivateInvite(g.capB.id, s.token, g.teamB.id)).rejects.toThrow(/kann gerade nicht angenommen werden/);
    expect((await spielZeile(s.match.id)).awayTeamId).toBe(s.platzhalterId);
    expect(await db.select().from(gameInvites).where(eq(gameInvites.matchId, s.match.id))).toHaveLength(1);
  });

  it("Absage ohne Gegner: das Platzhalter-Team wird stillgelegt (archiviert, nirgends sichtbar); nach Annahme gibt es keinen Platzhalter mehr; Altspiele unberührt", async () => {
    const s = await neuesSpiel();
    await cancelMatch(s.capA.id, s.match.id, "Doch nicht");
    const [p] = await db.select().from(teams).where(eq(teams.id, s.platzhalterId));
    expect(p.archivedAt).not.toBeNull();
    expect(p.kind).toBe("private");
    const alt = await altesPrivatspiel((await makeUser("paalt4")).id, basis);
    await cancelMatch(alt.match.homeTeamId ? (await db.select().from(teamMembers).where(eq(teamMembers.teamId, alt.match.homeTeamId)))[0].userId : "", alt.match.id, "Alt abgesagt");
    expect((await teamZeile(alt.match.awayTeamId)).archivedAt).toBeNull(); // Wegwerf-Teams des Altspiels bleiben wie bisher
  });

  it("der Veranstalter und jeder Captain des Heim-Teams nimmt das eigene Spiel nicht an, auch nicht mit einem zweiten eigenen Team", async () => {
    const s = await neuesSpiel();
    const { team: zweites } = await makeVollesTeam(s.capA.id, "Zweites Team", 4); // derselbe Captain, anderes Team
    await expect(acceptPrivateInvite(s.capA.id, s.token, zweites.id)).rejects.toThrow(/nicht selbst annehmen/);
    // ein zweiter Captain des Heim-Teams
    const mit = s.mitgliederA[0];
    await db.update(teamMembers).set({ role: "admin" }).where(and(eq(teamMembers.teamId, s.teamA.id), eq(teamMembers.userId, mit.id)));
    const { team: anderes } = await makeVollesTeam(mit.id, "Anderes Team", 4);
    await expect(acceptPrivateInvite(mit.id, s.token, anderes.id)).rejects.toThrow(/nicht selbst annehmen/);
    expect((await spielZeile(s.match.id)).awayTeamId).toBe(s.platzhalterId);
    // ein echter Gegner nimmt danach an
    const g = await gegner();
    await acceptPrivateInvite(g.capB.id, s.token, g.teamB.id);
  });
});
