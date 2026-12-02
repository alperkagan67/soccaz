import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, matches, notifications, teamMembers, teams } from "@/db/schema";
import { EINSPRINGER_AKTIV, EINSPRINGER_PRO_TAG } from "@/lib/lobby-rules";
import { joinAsSubstitute, removeParticipant } from "@/server/lobby";
import { removeMember } from "@/server/team-admin";
import { createInvite, joinWithInvite, MAX_TEAM_MEMBERS } from "@/server/teams";
import { setSetting } from "@/server/settings";
import { cleanup, makeMatch, makeUser } from "./helpers";

// Team-Pflicht Teil 2 (Entscheid t2q): Einspringer tritt in Grenzen automatisch dem Team bei (dauerhaft normales Mitglied), sonst Warteliste wie bisher;
// der Captain entfernt ihn; Mitteilung "Team vollständig" genau beim Erreichen der 4.
beforeAll(async () => {
  await setSetting(null, "payments_enabled", false);
});
afterAll(cleanup);

type Spiel = Awaited<ReturnType<typeof makeMatch>>;
/** Ein Team-Mitglied mehr (Captain + 1 = 2): das Team der Lobby hat mindestens 2 Mitglieder, sonst gilt die Warteliste. */
async function mitglied(teamId: string) {
  const u = await makeUser("t2k");
  await db.insert(teamMembers).values({ teamId, userId: u.id, role: "player" });
  return u;
}
/** Ein Spiel, dessen beide Teams mindestens 2 Mitglieder haben (Auto-Beitritt möglich). */
async function spiel(): Promise<Spiel> {
  const m = await makeMatch({ hoursAhead: 100 });
  await mitglied(m.home.id);
  await mitglied(m.away.id);
  return m;
}
async function teilnehmer(m: Spiel, teamId: string, n: number) {
  for (let i = 0; i < n; i++) {
    const u = await makeUser("t2p");
    await db.insert(teamMembers).values({ teamId, userId: u.id, role: "player" });
    await db.insert(matchParticipants).values({ matchId: m.match.id, userId: u.id, teamId });
  }
}
const imTeam = async (teamId: string, userId: string) => (await db.select().from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId))))[0];
const teilnahme = async (matchId: string, userId: string) => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId))))[0];
const mitteilungen = async (userId: string, type: string) => (await db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, type)))).length;
const spielZeile = async (id: string) => (await db.select().from(matches).where(eq(matches.id, id)))[0];

describe("Einspringer: automatisch Mitglied des Teams mit freiem Platz", () => {
  it("das kleinere Team (nach Spielern in dieser Lobby) bekommt ihn; er ist danach normales Mitglied (role player) und Teilnehmer mit isSubstitute", async () => {
    const m = await spiel();
    await teilnehmer(m, m.home.id, 2);
    await teilnehmer(m, m.away.id, 1);
    const s = await makeUser("t2s1");
    await joinAsSubstitute(s.id, m.match.id);
    expect((await imTeam(m.away.id, s.id))?.role).toBe("player");
    expect(await imTeam(m.home.id, s.id)).toBeUndefined();
    expect(await teilnahme(m.match.id, s.id)).toMatchObject({ teamId: m.away.id, isSubstitute: true });
  });

  it("Gleichstand: das Heimteam; die Captains des gewählten Teams werden benachrichtigt, die des anderen nicht", async () => {
    const m = await spiel();
    const s = await makeUser("t2s2");
    await joinAsSubstitute(s.id, m.match.id);
    expect(await teilnahme(m.match.id, s.id)).toMatchObject({ teamId: m.home.id });
    const [n] = await db.select().from(notifications).where(and(eq(notifications.userId, m.adminA.id), eq(notifications.type, "lobby.substitute")));
    expect(n.title).toBe("Neuer Einspringer im Team");
    expect(n.url).toMatch(/^\/teams\//);
    expect(await mitteilungen(m.adminB.id, "lobby.substitute")).toBe(0);
  });

  it("Mitglied eines der beiden Teams, schon in der Lobby oder privat: abgelehnt, nichts angelegt (ein Beitritt je Person und Spiel)", async () => {
    const m = await spiel();
    await expect(joinAsSubstitute(m.adminA.id, m.match.id)).rejects.toThrow(/gehörst zu einem der Teams/);
    const s = await makeUser("t2s4");
    await joinAsSubstitute(s.id, m.match.id);
    await expect(joinAsSubstitute(s.id, m.match.id)).rejects.toThrow(/Du gehörst zu einem der Teams|schon in der Lobby/);
    expect(await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, s.id)))).toHaveLength(1);
    const p = await spiel();
    await db.update(matches).set({ visibility: "private" }).where(eq(matches.id, p.match.id));
    const t = await makeUser("t2s5");
    await expect(joinAsSubstitute(t.id, p.match.id)).rejects.toThrow(/privat/);
    expect(await imTeam(p.home.id, t.id)).toBeUndefined();
  });

  it("beide Teams voll (6 je Team): Meldung, keine Mitgliedschaft", async () => {
    const m = await spiel();
    await teilnehmer(m, m.home.id, 6);
    await teilnehmer(m, m.away.id, 6);
    const s = await makeUser("t2s6");
    await expect(joinAsSubstitute(s.id, m.match.id)).rejects.toThrow(/Beide Teams sind voll/);
    expect(await imTeam(m.home.id, s.id)).toBeUndefined();
  });

  it("Teamgröße 20: ein Team mit 20 Mitgliedern nimmt niemanden mehr auf, das andere springt ein; sind beide bei 20, kommt er auf die Warteliste", async () => {
    const m = await spiel();
    const fuell = async (teamId: string) => {
      const n = (await db.select().from(teamMembers).where(eq(teamMembers.teamId, teamId))).length;
      for (let i = n; i < MAX_TEAM_MEMBERS; i++) await db.insert(teamMembers).values({ teamId, userId: (await makeUser("t2f")).id, role: "player" });
    };
    await fuell(m.home.id);
    const s = await makeUser("t2s7");
    await joinAsSubstitute(s.id, m.match.id);
    expect(await imTeam(m.away.id, s.id)).toBeDefined();
    expect(await imTeam(m.home.id, s.id)).toBeUndefined();
    await fuell(m.away.id);
    const t = await makeUser("t2s8");
    await joinAsSubstitute(t.id, m.match.id);
    expect((await teilnahme(m.match.id, t.id)).teamId).toBeNull(); // Warteliste wie bisher
    expect(await imTeam(m.home.id, t.id)).toBeUndefined();
    expect(await imTeam(m.away.id, t.id)).toBeUndefined();
  });

  it("der Captain entfernt den Einspringer: erst aus der Lobby (removeParticipant, der Entfernte bekommt eine Mitteilung), dann aus dem Team (removeMember)", async () => {
    const m = await spiel();
    const s = await makeUser("t2s10");
    await joinAsSubstitute(s.id, m.match.id);
    await expect(removeMember(m.adminA.id, m.home.id, s.id)).rejects.toThrow(/kommenden Lobby/); // der bestehende Schutz
    await removeParticipant(m.adminA.id, m.match.id, s.id);
    expect(await mitteilungen(s.id, "system")).toBe(1);
    await removeMember(m.adminA.id, m.home.id, s.id);
    expect(await mitteilungen(s.id, "system")).toBe(2); // "Aus dem Team entfernt"
    expect(await imTeam(m.home.id, s.id)).toBeUndefined();
    expect(await teilnahme(m.match.id, s.id)).toBeUndefined();
  });
});

describe("Wann es KEINEN Auto-Beitritt gibt (Warteliste wie heute)", () => {
  const wartet = async (m: Spiel, userId: string) => {
    expect((await teilnahme(m.match.id, userId)).teamId).toBeNull();
    expect(await imTeam(m.home.id, userId)).toBeUndefined();
    expect(await imTeam(m.away.id, userId)).toBeUndefined();
  };

  it("das Team der Lobby hat nur 1 Mitglied (Mindest 2): Warteliste, die Captains beider Teams werden benachrichtigt", async () => {
    const m = await makeMatch({ hoursAhead: 100 }); // jedes Team nur der Captain
    const s = await makeUser("t2w1");
    await joinAsSubstitute(s.id, m.match.id);
    await wartet(m, s.id);
    expect(await mitteilungen(m.adminA.id, "lobby.substitute")).toBe(1);
    expect(await mitteilungen(m.adminB.id, "lobby.substitute")).toBe(1);
  });

  it("fixiertes Spiel (Preis steht fest): Warteliste, der Anteil und die Bestätigungen bleiben unverändert", async () => {
    const m = await spiel();
    await db.update(matches).set({ finalShareCents: 1500 }).where(eq(matches.id, m.match.id));
    const s = await makeUser("t2w2");
    await joinAsSubstitute(s.id, m.match.id);
    await wartet(m, s.id);
    expect((await spielZeile(m.match.id)).finalShareCents).toBe(1500);
  });

  it("abgerechnetes Spiel: Warteliste (kein Beitritt ändert die Abrechnung)", async () => {
    const m = await spiel();
    await db.update(matches).set({ settledAt: new Date() }).where(eq(matches.id, m.match.id));
    const s = await makeUser("t2w3");
    await joinAsSubstitute(s.id, m.match.id);
    await wartet(m, s.id);
  });

  it("ein Captain hat schon bestätigt: Warteliste, keine Neuberechnung (nichts wird stillschweigend zurückgesetzt); ohne Bestätigung und ohne feste Summe gibt es nichts zurückzusetzen", async () => {
    const m = await spiel();
    await db.update(matches).set({ homeFinalAt: new Date() }).where(eq(matches.id, m.match.id));
    const s = await makeUser("t2w4");
    await joinAsSubstitute(s.id, m.match.id);
    await wartet(m, s.id);
    // der Beitritt hat die Anteilsberechnung nicht angestoßen (die würde die Bestätigungen zurücksetzen): kein Protokolleintrag wallet.private_recalc
    expect((await db.select().from(auditLog).where(and(eq(auditLog.entityId, m.match.id), eq(auditLog.action, "wallet.private_recalc")))).length).toBe(0);
    // ohne Bestätigung (und ohne feste Summe): Auto-Beitritt, es gibt nichts zurückzusetzen
    const n = await spiel();
    const t = await makeUser("t2w5");
    await joinAsSubstitute(t.id, n.match.id);
    expect(await imTeam(n.home.id, t.id)).toBeDefined();
    const nachher = await spielZeile(n.match.id);
    expect(nachher.homeFinalAt).toBeNull();
    expect(nachher.finalShareCents).toBeNull();
  });
});

describe("Bereitschaft und Status bleiben nach dem Auto-Beitritt unverändert (Zahlungen AN)", () => {
  it("vier bereite Spieler je Team, Spiel angesetzt (confirmed): der Einspringer kommt hinein, readyAt der anderen und der Status bleiben unverändert", async () => {
    await setSetting(null, "payments_enabled", true);
    try {
      const m = await spiel();
      const bereit = new Date(Date.now() - 3_600_000);
      for (const teamId of [m.home.id, m.away.id]) {
        for (let i = 0; i < 4; i++) {
          const u = await makeUser("t2b");
          await db.insert(teamMembers).values({ teamId, userId: u.id, role: "player" });
          await db.insert(matchParticipants).values({ matchId: m.match.id, userId: u.id, teamId, readyAt: bereit });
        }
      }
      await db.update(matches).set({ status: "confirmed" }).where(eq(matches.id, m.match.id));
      const vorher = await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, m.match.id));
      const s = await makeUser("t2b9");
      await joinAsSubstitute(s.id, m.match.id);
      expect(await imTeam(m.home.id, s.id)).toBeDefined(); // Auto-Beitritt (Gleichstand: Heim)
      const nachher = await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, m.match.id));
      for (const v of vorher) expect(nachher.find((n) => n.userId === v.userId)?.readyAt?.getTime(), "readyAt bleibt").toBe(v.readyAt?.getTime());
      expect((await teilnahme(m.match.id, s.id)).readyAt).toBeNull(); // der Einspringer ist nicht bereit
      const z = await spielZeile(m.match.id);
      expect(z.status).toBe("confirmed");
      expect(z.finalShareCents).toBeNull();
      // die Anteilsberechnung läuft (ein Spieler mehr), setzt aber nichts zurück: Bestätigungen und feste Summe sind leer, bleiben leer; es entsteht nur der Protokolleintrag
      expect(z.homeFinalAt).toBeNull();
      expect(z.awayFinalAt).toBeNull();
    } finally {
      await setSetting(null, "payments_enabled", false);
    }
  });
});

describe("Grenzen je Konto (aus vorhandenen Daten gezählt)", () => {
  it(`höchstens ${EINSPRINGER_PRO_TAG} automatische Beitritte in 24 Stunden: der nächste kommt auf die Warteliste; verlassene und entfernte zählen mit`, async () => {
    const s = await makeUser("t2g1");
    const spiele: Spiel[] = [];
    for (let i = 0; i < EINSPRINGER_PRO_TAG; i++) {
      const m = await spiel();
      spiele.push(m);
      await joinAsSubstitute(s.id, m.match.id);
      expect(await imTeam(m.home.id, s.id)).toBeDefined();
    }
    // der Captain entfernt ihn aus dem ersten Spiel und Team: die Zählung der 24 Stunden bleibt
    await removeParticipant(spiele[0].adminA.id, spiele[0].match.id, s.id);
    await removeMember(spiele[0].adminA.id, spiele[0].home.id, s.id);
    const vierte = await spiel();
    await joinAsSubstitute(s.id, vierte.match.id);
    expect((await teilnahme(vierte.match.id, s.id)).teamId).toBeNull();
    expect(await imTeam(vierte.home.id, s.id)).toBeUndefined();
  });

  it("nach 24 Stunden zählt der Beitritt nicht mehr", async () => {
    const s = await makeUser("t2g2");
    for (let i = 0; i < EINSPRINGER_PRO_TAG; i++) await joinAsSubstitute(s.id, (await spiel()).match.id);
    await db.update(auditLog).set({ at: new Date(Date.now() - 25 * 3_600_000) }).where(and(eq(auditLog.actorId, s.id), eq(auditLog.action, "lobby.substitute.join")));
    const m = await spiel();
    await joinAsSubstitute(s.id, m.match.id);
    expect(await imTeam(m.home.id, s.id)).toBeDefined();
  });

  it(`höchstens ${EINSPRINGER_AKTIV} bestehende Einspringer-Mitgliedschaften: danach Warteliste; wer ein Team verlässt oder entfernt wird, hat wieder Platz`, async () => {
    const s = await makeUser("t2g3");
    const eigene: string[] = [];
    for (let i = 0; i < EINSPRINGER_AKTIV; i++) {
      const t = await makeMatch({ hoursAhead: 100 });
      eigene.push(t.home.id);
      await db.insert(teamMembers).values({ teamId: t.home.id, userId: s.id, role: "player" });
      await db.insert(auditLog).values({ actorId: s.id, action: "team.join", entity: "team", entityId: t.home.id, after: { via: "substitute" } });
    }
    const m = await spiel();
    await joinAsSubstitute(s.id, m.match.id);
    expect((await teilnahme(m.match.id, s.id)).teamId).toBeNull(); // 5 aktive: Warteliste
    await db.delete(matchParticipants).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, s.id)));
    await db.delete(teamMembers).where(and(eq(teamMembers.teamId, eigene[0]), eq(teamMembers.userId, s.id))); // verlassen
    await joinAsSubstitute(s.id, m.match.id);
    expect(await imTeam(m.home.id, s.id)).toBeDefined(); // nur noch 4 aktive: es geht wieder
  });

  it("ein Mitglied über Einladung (nicht als Einspringer) zählt bei den bestehenden Einspringer-Mitgliedschaften nicht", async () => {
    const s = await makeUser("t2g4");
    for (let i = 0; i < EINSPRINGER_AKTIV; i++) {
      const t = await makeMatch({ hoursAhead: 100 });
      await db.insert(teamMembers).values({ teamId: t.home.id, userId: s.id, role: "player" });
      await db.insert(auditLog).values({ actorId: s.id, action: "team.join", entity: "team", entityId: t.home.id, after: { via: "invite" } });
    }
    const m = await spiel();
    await joinAsSubstitute(s.id, m.match.id);
    expect(await imTeam(m.home.id, s.id)).toBeDefined();
  });

  it("mehrere Konten: jedes hat seine eigene Zählung", async () => {
    const m = await spiel();
    const a = await makeUser("t2g5a");
    const b = await makeUser("t2g5b");
    await joinAsSubstitute(a.id, m.match.id);
    await joinAsSubstitute(b.id, m.match.id);
    expect(await imTeam(m.home.id, a.id)).toBeDefined();
    expect(await imTeam(m.away.id, b.id)).toBeDefined(); // das nun kleinere Team
  });

  it("gleichzeitige Beitritte desselben Kontos in zwei Lobbys: die Zählung hält (Advisory-Lock je Konto), nie mehr als die Grenze automatisch", async () => {
    const s = await makeUser("t2g6");
    const lobbys = await Promise.all(Array.from({ length: EINSPRINGER_PRO_TAG + 3 }, () => spiel()));
    const ergebnis = await Promise.allSettled(lobbys.map((m) => joinAsSubstitute(s.id, m.match.id)));
    expect(ergebnis.every((r) => r.status === "fulfilled")).toBe(true);
    const autos = (await db.select().from(auditLog).where(and(eq(auditLog.actorId, s.id), eq(auditLog.action, "lobby.substitute.join")))).filter((a) => (a.after as { auto?: boolean } | null)?.auto === true);
    expect(autos.length).toBe(EINSPRINGER_PRO_TAG);
  });
});

describe("Wettlauf und besetzte Teamzeile", () => {
  it("zwei Fremde gleichzeitig: sie werden nacheinander verteilt (das Spiel ist gesperrt), jeder bekommt ein anderes Team, kein Fehler", async () => {
    const m = await spiel();
    const a = await makeUser("t2r1");
    const b = await makeUser("t2r2");
    const r = await Promise.allSettled([joinAsSubstitute(a.id, m.match.id), joinAsSubstitute(b.id, m.match.id)]);
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
    const ta = (await teilnahme(m.match.id, a.id)).teamId;
    const tb = (await teilnahme(m.match.id, b.id)).teamId;
    expect(new Set([ta, tb]).size).toBe(2); // je eines pro Team
    expect(ta).not.toBeNull();
    expect(tb).not.toBeNull();
  });

  /** Hält die Teamzeile wie removeMember/mergeTeams (Team FOR UPDATE), bis der Aufrufer freigibt. */
  async function teamHalten(teamIds: string[]) {
    let freigeben!: () => void;
    const tor = new Promise<void>((r) => (freigeben = r));
    let steht!: () => void;
    const bereit = new Promise<void>((r) => (steht = r));
    const halter = db.transaction(async (tx) => {
      for (const id of teamIds) await tx.select().from(teams).where(eq(teams.id, id)).for("update");
      steht();
      await tor;
    });
    halter.catch(() => undefined);
    await bereit;
    return async () => {
      freigeben();
      await halter;
    };
  }

  it("das erste Team ist besetzt: NOWAIT wechselt auf das zweite Team (kein Warten, kein Fehler)", async () => {
    const m = await spiel();
    const s = await makeUser("t2r3");
    const freigeben = await teamHalten([m.home.id]); // Gleichstand: das Heimteam wäre zuerst dran
    try {
      const t0 = Date.now();
      await joinAsSubstitute(s.id, m.match.id);
      expect(Date.now() - t0).toBeLessThan(5_000);
    } finally {
      await freigeben();
    }
    expect(await imTeam(m.away.id, s.id)).toBeDefined();
    expect(await imTeam(m.home.id, s.id)).toBeUndefined();
  });

  it("beide Teams besetzt: Meldung 'gleich noch einmal', nichts angelegt, kein Ausweichen auf die Warteliste; danach geht es", async () => {
    const m = await spiel();
    const s = await makeUser("t2r4");
    const freigeben = await teamHalten([m.home.id, m.away.id]);
    try {
      await expect(joinAsSubstitute(s.id, m.match.id)).rejects.toThrow(/gleich noch einmal versuchen/);
    } finally {
      await freigeben();
    }
    expect(await teilnahme(m.match.id, s.id)).toBeUndefined();
    await joinAsSubstitute(s.id, m.match.id);
    expect(await imTeam(m.home.id, s.id)).toBeDefined();
  });
});

describe("Mitteilung 'Dein Team ist vollständig' (genau beim Erreichen der 4)", () => {
  it("3 Mitglieder + Einspringer = 4: eine Mitteilung an den Captain; der nächste Beitritt (5) löst keine neue aus; davor (2 auf 3) keine", async () => {
    const m = await spiel(); // Heim: Captain + 1 = 2
    const s1 = await makeUser("t2m2");
    await joinAsSubstitute(s1.id, m.match.id); // Heim: 3
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(0);
    const s2 = await makeUser("t2m3");
    await joinAsSubstitute(s2.id, m.match.id); // das kleinere Spiel-Team: Gast (2 Mitglieder, danach 3)
    const s3 = await makeUser("t2m4");
    await joinAsSubstitute(s3.id, m.match.id); // Gleichstand: Heim, 4 Mitglieder
    expect(await imTeam(m.home.id, s3.id)).toBeDefined();
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(1);
    const [n] = await db.select().from(notifications).where(and(eq(notifications.userId, m.adminA.id), eq(notifications.type, "team.complete")));
    expect(n.title).toBe("Dein Team ist vollständig");
    expect(n.body).toContain("4 Mitglieder");
    expect(n.url).toMatch(/^\/teams\//);
    // weitere Beitritte lösen keine zweite Mitteilung aus
    const s4 = await makeUser("t2m5");
    await joinAsSubstitute(s4.id, m.match.id);
    const s5 = await makeUser("t2m6");
    await joinAsSubstitute(s5.id, m.match.id);
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(1);
  });

  it("auch beim Beitritt per Einladungslink: genau beim vierten Mitglied eine Mitteilung an den Captain, davor und danach keine", async () => {
    const m = await spiel(); // Heim: Captain + 1 = 2 Mitglieder
    const { token } = await createInvite(m.adminA.id, m.home.id);
    const u1 = await makeUser("t2i1");
    await joinWithInvite(u1.id, token); // 3
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(0);
    const u2 = await makeUser("t2i2");
    await joinWithInvite(u2.id, token); // 4
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(1);
    const u3 = await makeUser("t2i3");
    await joinWithInvite(u3.id, token); // 5
    await joinWithInvite(u2.id, token); // schon Mitglied: nichts
    expect(await mitteilungen(m.adminA.id, "team.complete")).toBe(1);
  });
});
