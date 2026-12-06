import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, matches, paymentCharges, teamMembers, teams } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { matchHallRequests, matchOptions, matchVetoHalls } from "@/db/schema-matchmaking";
import { ledgerEntries } from "@/db/schema-finance";
import { abortDeadline, fixDeadline, hasLongLead } from "@/lib/deadlines";
import { audit } from "@/server/audit";
import { acceptChallenge, challengeTeam } from "@/server/challenges";
import { finalConfirm, joinLobby, leaveLobby, removeParticipant, setReady } from "@/server/lobby";
import { assertMinLead } from "@/server/min-lead";
import { joinPrivateGame } from "@/server/privategame";
import { altesPrivatspiel as createPrivateGame } from "./helpers-privat-alt";
import { cancelUnderfilledLobbies, closeLobbiesAtDeadline } from "@/server/scheduled";
import { proposeOption, voteOption } from "@/server/scheduling";
import { setSetting } from "@/server/settings";
import { banHall } from "@/server/veto";
import { leaveClosed } from "@/server/wallet";
import { addPlayer, cleanup, grantVenueAccess, makeMatch, makeTeam, makeUser, reloadMatch, answerHall } from "./helpers";

beforeAll(async () => {
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", true); // Kartenmodell: Zahlungen AN + Karte AUS ist die PAUSE (kein Absagen, payments-pause.test.ts); die Fristzeiten gelten im Kartenmodell
});
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await db.execute(sql`delete from venue_access where venue_id in (select id from venues where name like 'E2E Echtort%')`); // 011 M1: Zugang vor der Halle (Fremdschlüssel restrict)
  await db.delete(venues).where(like(venues.name, "E2E Echtort%"));
  await cleanup();
});

const H = 3_600_000;
const statusOf = async (id: string) => (await reloadMatch(id)).status;
const entriesOf = (matchId: string) => db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, matchId));

/** Teamspiel (neues Modell), Preis 8000, `startsInH` Stunden bis Anstoß, bei der Anlage `createdAgoH` Stunden her: n Spieler (ohne Geld: im Kartenmodell fließt es erst bei der Abbuchung; die Geld-Aussagen stehen im Block "Frist-Regel im Kartenmodell"). */
async function teamGame(startsInH: number, createdAgoH = 0, n = 10) {
  const m = await makeMatch({ hoursAhead: startsInH, priceCents: 8000, costCents: 8000 });
  if (createdAgoH > 0) await db.update(matches).set({ createdAt: new Date(Date.now() - createdAgoH * H) }).where(eq(matches.id, m.match.id));
  const all = [m.adminA, m.adminB];
  while (all.length < n) all.push(await addPlayer(m.match.id, all.length % 2 === 0 ? m.home.id : m.away.id));
  return { ...m, all };
}
const readyAll = async (g: Awaited<ReturnType<typeof teamGame>>) => {
  for (const p of g.all) await setReady(p.id, g.match.id, true);
};
const bothCaptains = async (g: Awaited<ReturnType<typeof teamGame>>) => {
  await finalConfirm(g.adminA.id, g.match.id);
  await finalConfirm(g.adminB.id, g.match.id);
};
const startOf = async (id: string) => (await reloadMatch(id)).startsAt;

describe("Frist-Regel: Sperre der Teilnehmerliste", () => {
  it("ab 48 Stunden vor Anstoß (Anlage mit langem Vorlauf): Austritt, Rauswurf und Beitritt abgelehnt, keine Buchung (Kartenaufbau statt Guthaben)", async () => {
    const g = await teamGame(47, 50); // 97 Stunden Vorlauf bei der Anlage, jetzt noch 47
    const newcomer = await makeUser("nc");
    await db.insert(teamMembers).values({ teamId: g.home.id, userId: newcomer.id, role: "player" });
    const before = (await entriesOf(g.match.id)).length;
    await expect(leaveLobby(g.all[9].id, g.match.id)).rejects.toThrow(/gesperrt/);
    await expect(removeParticipant(g.adminB.id, g.match.id, g.all[9].id)).rejects.toThrow(/gesperrt/);
    await expect(joinLobby(newcomer.id, g.match.id)).rejects.toThrow(/gesperrt/);
    expect((await entriesOf(g.match.id)).length).toBe(before);
    expect(await entriesOf(g.match.id)).toHaveLength(0); // es fließt kein Geld
    expect((await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, g.match.id), eq(matchParticipants.userId, g.all[9].id)))).length).toBe(1); // der Platz bleibt
  });

  it("vor der Frist bleibt die Liste offen: Austritt geht sofort (nichts war abgebucht), Beitritt geht", async () => {
    const g = await teamGame(60, 20); // 80 Stunden Vorlauf, jetzt noch 60
    await leaveLobby(g.all[9].id, g.match.id);
    expect((await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, g.match.id), eq(matchParticipants.userId, g.all[9].id)))).length).toBe(0);
    expect(await entriesOf(g.match.id)).toHaveLength(0); // im Kartenmodell ist vor der Abbuchung nichts zu erstatten
    const newcomer = await makeUser("nc");
    await db.insert(teamMembers).values({ teamId: g.away.id, userId: newcomer.id, role: "player" });
    await joinLobby(newcomer.id, g.match.id);
  });

  it("Anlage unter 48 Stunden Vorlauf: Austritt und Rauswurf von Anfang an gesperrt, Beitritt offen", async () => {
    const g = await teamGame(30, 0, 8);
    const newcomer = await makeUser("nc");
    await db.insert(teamMembers).values({ teamId: g.home.id, userId: newcomer.id, role: "player" });
    await joinLobby(newcomer.id, g.match.id); // offen
    await expect(leaveLobby(newcomer.id, g.match.id)).rejects.toThrow(/gesperrt/);
    await expect(removeParticipant(g.adminA.id, g.match.id, newcomer.id)).rejects.toThrow(/gesperrt/);
    expect(await entriesOf(g.match.id)).toHaveLength(0);
  });

  it("ohne eingeschaltete Zahlungen läuft die Lobby wie bisher: Austritt unter 48 Stunden bleibt möglich, die Jobs rühren nichts an", async () => {
    await setSetting(null, "payments_enabled", false);
    try {
      const g = await teamGame(10, 0, 4);
      await leaveLobby(g.all[3].id, g.match.id);
      expect(await closeLobbiesAtDeadline(new Date(Date.now() + 9.5 * H))).toBe(0);
      expect(await statusOf(g.match.id)).not.toBe("cancelled");
    } finally {
      await setSetting(null, "payments_enabled", true);
    }
  });
});

describe("Frist-Regel: Rückgabewert der Buchung, nachträglicher Termin, Ränder", () => {
  it("Termin noch offen (Terminwahl läuft): kein Job, Beitritt und Austritt möglich", async () => {
    const g = await teamGame(24 * 14, 0, 4);
    await db.update(matches).set({ schedulingOpen: true }).where(eq(matches.id, g.match.id));
    expect(await closeLobbiesAtDeadline(new Date(Date.now() + 24 * 14 * H))).toBe(0);
    await leaveLobby(g.all[3].id, g.match.id);
  });

  it("Ränder: genau zur 48-h-Frist und genau 1 Stunde vor Anstoß wird gehandelt, eine Millisekunde vorher nicht", async () => {
    const long = await teamGame(72, 0, 4);
    const lstart = await startOf(long.match.id);
    await closeLobbiesAtDeadline(new Date(fixDeadline(lstart).getTime() - 1));
    expect(await statusOf(long.match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(fixDeadline(lstart));
    expect(await statusOf(long.match.id)).toBe("cancelled");
    const short = await teamGame(30, 0, 4);
    const sstart = await startOf(short.match.id);
    await closeLobbiesAtDeadline(new Date(abortDeadline(sstart).getTime() - 1));
    expect(await statusOf(short.match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(abortDeadline(sstart));
    expect(await statusOf(short.match.id)).toBe("cancelled");
  });
});

describe("Frist-Regel: Veto, Karenz, gebuchte Spiele, Ränder, Mindestvorlauf", () => {
  const vetoDone = (matchId: string, at: Date) => db.insert(auditLog).values({ action: "veto.done", entity: "match", entityId: matchId, at });

  it("Termin spät vereinbart, Hallen-Veto läuft: niemand kann zahlen, also wird nicht abgesagt (Repro: vor 240 Stunden angelegt, Anstoß in 30 Stunden)", async () => {
    const g = await teamGame(30, 240, 8);
    await db.update(matches).set({ vetoStatus: "halls" }).where(eq(matches.id, g.match.id));
    const start = await startOf(g.match.id);
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() + 60_000)); // sogar nach dem 1-h-Abbruch
    await closeLobbiesAtDeadline(new Date(start.getTime() - 30 * 60_000));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await db.update(matches).set({ vetoStatus: "running" }).where(eq(matches.id, g.match.id));
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() + 60_000));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await leaveLobby(g.all[7].id, g.match.id); // die Listensperre gilt dann auch nicht
  });

  it("Veto fertig: die Frist zählt ab dem Ende des Vetos mit 12 Stunden Karenz, aber nie näher als 15 Minuten vor Anstoß", async () => {
    const g = await teamGame(30, 240, 8);
    await db.update(matches).set({ vetoStatus: "done" }).where(eq(matches.id, g.match.id));
    const start = await startOf(g.match.id);
    await vetoDone(g.match.id, new Date(start.getTime() - 5 * H)); // Zahlen ab 5 Stunden vor Anstoß möglich: Karenz reicht bis Anstoß, also gilt 15 Minuten vor Anstoß
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() + 60_000));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(new Date(start.getTime() - 16 * 60_000));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(new Date(start.getTime() - 15 * 60_000));
    expect(await statusOf(g.match.id)).toBe("cancelled");
  });

  it("Rand des langen Vorlaufs: genau 48 Stunden bei der Anlage gelten als lang, eine Millisekunde weniger als kurz", async () => {
    const exact = await teamGame(72, 0, 4);
    const estart = await startOf(exact.match.id);
    await db.update(matches).set({ createdAt: new Date(estart.getTime() - 48 * H) }).where(eq(matches.id, exact.match.id));
    const shortOne = await teamGame(72, 0, 4);
    const sstart = await startOf(shortOne.match.id);
    await db.update(matches).set({ createdAt: new Date(sstart.getTime() - 48 * H + 1) }).where(eq(matches.id, shortOne.match.id));
    expect(hasLongLead(estart, new Date(estart.getTime() - 48 * H))).toBe(true);
    expect(hasLongLead(sstart, new Date(sstart.getTime() - 48 * H + 1))).toBe(false);
    await closeLobbiesAtDeadline(new Date(fixDeadline(estart).getTime() + 1000)); // 48-h-Frist, ohne Karenz (Zahlen ging ab der Anlage)
    expect(await statusOf(exact.match.id)).toBe("cancelled"); // lang: die 48-h-Frist gilt
    expect(await statusOf(shortOne.match.id)).not.toBe("cancelled"); // kurz: erst 1 h vor Anstoß
  });

  it("zentraler Mindestvorlauf: ein Termin unter einer Stunde wird abgewiesen, genau eine Stunde geht", () => {
    const now = new Date("2026-05-01T10:00:00Z");
    expect(() => assertMinLead(new Date("2026-05-01T11:00:00Z"), now)).not.toThrow();
    expect(() => assertMinLead(new Date("2026-05-01T10:59:59.999Z"), now)).toThrow(/Stunde/);
    expect(() => assertMinLead(new Date("invalid"), now)).toThrow(/Stunde/);
  });
});

describe("Frist-Regel: Karenz nur bei nachträglichem Termin, echter Audit-Pfad, Rand beim Austritt", () => {
  it("Privatspiel mit 5 Stunden Vorlauf: Abbruch exakt 1 Stunde vor Anstoß (nicht 15 Minuten), ohne Karenz (006 AC-19)", async () => {
    const organizer = await makeUser("dlk");
    const { match } = await createPrivateGame(organizer.id, { city: "Berlin", venueText: "Halle", startsAt: new Date(Date.now() + 5 * H), durationMin: 60, maxPlayers: 10, rentCents: 12_000 });
    const abort = abortDeadline(match.startsAt);
    await closeLobbiesAtDeadline(new Date(abort.getTime() - 1));
    expect(await statusOf(match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(abort);
    expect(await statusOf(match.id)).toBe("cancelled");
  });

  it("Teamspiel mit 5 Stunden Vorlauf ohne nachträglichen Termin: ebenfalls exakt 1 Stunde vor Anstoß (008 AC-15)", async () => {
    const g = await teamGame(5, 0, 4);
    const abort = abortDeadline(await startOf(g.match.id));
    await closeLobbiesAtDeadline(new Date(abort.getTime() - 1));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(abort);
    expect(await statusOf(g.match.id)).toBe("cancelled");
  });

  it("echter Pfad: Herausforderung, Terminwahl (scheduling.locked), Hallenanfrage und Veto (veto.done): das vor Tagen angelegte Spiel wird nicht abgesagt, solange der Vorlauf ab der Terminfestlegung kurz ist", async () => {
    const a = await makeUser("ra");
    const b = await makeUser("rb");
    const manager = await makeUser("rm");
    const ta = await makeTeam(a.id, "Echt A");
    const tb = await makeTeam(b.id, "Echt B");
    await db.update(teams).set({ city: "Echtort" }).where(inArray(teams.id, [ta.id, tb.id]));
    const rows = await db
      .insert(venues)
      .values([1, 2, 3].map((i) => ({ name: `E2E Echtort ${i} ${manager.id.slice(0, 6)}`, city: "Echtort", isPartner: i < 3 })))
      .returning();
    await grantVenueAccess(rows[0].id, manager.id);
    await grantVenueAccess(rows[1].id, manager.id);
    const id = await challengeTeam(a.id, ta.id, tb.id);
    await acceptChallenge(b.id, id);
    const start = new Date(Date.now() + 30 * H);
    await proposeOption(a.id, id, { startsAt: start });
    const [opt] = await db.select().from(matchOptions).where(eq(matchOptions.matchId, id));
    await voteOption(b.id, id, opt.id); // beide Teams stimmen gleich: lockIfAgreed legt den Termin fest und schreibt scheduling.locked
    expect((await reloadMatch(id)).vetoStatus).toBe("halls");
    await answerHall(manager.id, id, rows[0].id, true);
    await answerHall(manager.id, id, rows[1].id, true);
    for (let i = 0; i < 6 && (await reloadMatch(id)).vetoStatus === "running"; i++) {
      const cur = await reloadMatch(id);
      const pool = await db.select().from(matchVetoHalls).where(eq(matchVetoHalls.matchId, id));
      const free = pool.find((h) => !h.bannedByTeam)!;
      await banHall(cur.vetoTurnTeamId === ta.id ? a.id : b.id, id, free.venueId); // veto.done wird vom Veto selbst geschrieben
    }
    expect((await reloadMatch(id)).vetoStatus).toBe("done");
    const actions = (await db.select().from(auditLog).where(and(eq(auditLog.entity, "match"), eq(auditLog.entityId, id)))).map((r) => r.action);
    expect(actions).toContain("scheduling.locked");
    expect(actions).toContain("veto.done");

    // das Spiel wurde vor zehn Tagen angelegt; ab der Anlage gerechnet läge die 48-h-Frist längst hinter uns
    await db.update(matches).set({ createdAt: new Date(Date.now() - 240 * H) }).where(eq(matches.id, id));
    await closeLobbiesAtDeadline(new Date());
    expect(await statusOf(id)).not.toBe("cancelled");
    // Vorlauf ab dem Veto-Ende ist kurz: Abbruch 1 Stunde vor Anstoß (Karenz ist bei 30 Stunden längst vorbei)
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() - 1));
    expect(await statusOf(id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(abortDeadline(start));
    expect(await statusOf(id)).toBe("cancelled");
  });

  it("Rand beim Austritt: genau 48 Stunden vor Anstoß ist die Liste zu, eine Millisekunde früher noch offen", async () => {
    const g = await teamGame(72, 0, 4);
    const m = await reloadMatch(g.match.id);
    const at = new Date(m.startsAt.getTime() - 48 * H);
    expect(await leaveClosed(db, m, at)).toBe(true);
    expect(await leaveClosed(db, m, new Date(at.getTime() - 1))).toBe(false);
  });
});

describe("Frist-Regel: Privatspiel und Altspiele", () => {
  const priv = async (startsInH: number) => {
    const organizer = await makeUser("dlorg");
    const { match, token } = await createPrivateGame(organizer.id, { city: "Berlin", venueText: "Halle", startsAt: new Date(Date.now() + startsInH * H), durationMin: 60, maxPlayers: 10, rentCents: 12_000 });
    return { organizer, match, token };
  };

  it("AC-17: ein Privatspiel mit 30 Stunden Vorlauf wird angelegt, ein Anstoß in unter einer Stunde abgelehnt; Beitritt offen, Austritt gesperrt", async () => {
    await expect(createPrivateGame((await makeUser("dlx")).id, { city: "Berlin", venueText: "Halle", startsAt: new Date(Date.now() + 30 * 60_000), durationMin: 60, rentCents: 0 })).rejects.toThrow(/Stunde/);
    const g = await priv(30);
    const p = await makeUser("dlp");
    await joinPrivateGame(p.id, g.token);
    await expect(leaveLobby(p.id, g.match.id)).rejects.toThrow(/gesperrt/);
  });

  it("Privatspiel mit langem Vorlauf: Beitritt nach der 48-h-Frist abgelehnt, davor offen", async () => {
    const open = await priv(72);
    await joinPrivateGame((await makeUser("dlp")).id, open.token);
    const closed = await priv(72);
    await db.update(matches).set({ startsAt: new Date(Date.now() + 40 * H), createdAt: new Date(Date.now() - 40 * H) }).where(eq(matches.id, closed.match.id));
    await expect(joinPrivateGame((await makeUser("dlp")).id, closed.token)).rejects.toThrow(/gesperrt/);
  });


  it("neue Privatspiele werden zur Frist abgesagt, wenn nicht alles bezahlt ist; Altspiel-Teamspiele bleiben bei ihrem Pfad", async () => {
    const g = await priv(72);
    await closeLobbiesAtDeadline(new Date(fixDeadline(g.match.startsAt).getTime() + 60_000));
    expect(await statusOf(g.match.id)).toBe("cancelled");
    const legacy = await teamGame(72, 0, 4);
    await db.update(matches).set({ legacyShareModel: true }).where(eq(matches.id, legacy.match.id));
    await closeLobbiesAtDeadline(new Date(fixDeadline(await startOf(legacy.match.id)).getTime() + 60_000));
    expect(await statusOf(legacy.match.id)).not.toBe("cancelled");
    expect(await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, legacy.match.id)))).toHaveLength(4);
  });
});

// 012 M6b (Ersatz für die Guthaben-Fassungen, AC-5; 1c-i: Gegenstück liegt VOR dem Löschen der Altfassungen): dieselben Fristregeln im Kartenmodell. Gebucht wird nicht mehr in der Lobby; zur Frist gilt: abbuchungsbereit = nicht abgesagt
// (die Abbuchung selbst prüfen card-trigger/card-charge), sonst abgesagt, genau einmal, ohne Hauptbuch-Zeilen (es wurde nichts abgebucht, also gibt es nichts zu erstatten).
describe("Frist-Regel im Kartenmodell (Ersatz der Guthaben-Fristtests)", () => {
  beforeAll(async () => {
    await setSetting(null, "card_payments_enabled", true);
  });
  afterAll(async () => {
    await setSetting(null, "card_payments_enabled", false);
  });
  const giveCards = (g: Awaited<ReturnType<typeof teamGame>>, who = g.all) =>
    db.update(matchParticipants).set({ cardStatus: "card_ready" }).where(and(eq(matchParticipants.matchId, g.match.id), inArray(matchParticipants.userId, who.map((p) => p.id))));
  const cancelAudits = (matchId: string) => db.select().from(auditLog).where(and(eq(auditLog.entity, "match"), eq(auditLog.entityId, matchId), eq(auditLog.action, "match.cancel")));
  const noLedger = async (matchId: string) => expect(await entriesOf(matchId)).toHaveLength(0);

  it("alle mit Karte und beide Captains bereit: zur 48-h-Frist wird nicht abgesagt (auch bei parallelen Läufen), vorher sowieso nicht", async () => {
    const g = await teamGame(72);
    await giveCards(g);
    await readyAll(g);
    await bothCaptains(g);
    const start = await startOf(g.match.id);
    expect((await reloadMatch(g.match.id)).finalShareCents).toBe(800); // das zweite Bereit fixiert den Preis
    await closeLobbiesAtDeadline(new Date(fixDeadline(start).getTime() - 60_000));
    const at = new Date(fixDeadline(start).getTime() + 60_000);
    await Promise.all([closeLobbiesAtDeadline(at), closeLobbiesAtDeadline(at), closeLobbiesAtDeadline(at)]);
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    expect(await cancelAudits(g.match.id)).toHaveLength(0);
    await noLedger(g.match.id);
  });

  it("nicht alle haben eine Karte: zur Frist wird genau einmal abgesagt (auch parallel), vorher nicht, ohne Hauptbuch-Zeilen", async () => {
    const g = await teamGame(72);
    await giveCards(g, g.all.slice(0, 9)); // einer ohne Karte (kann nicht bereit sein)
    for (const p of g.all.slice(0, 9)) await setReady(p.id, g.match.id, true);
    const at = new Date(fixDeadline(await startOf(g.match.id)).getTime() + 60_000);
    await closeLobbiesAtDeadline(new Date(at.getTime() - 120_000));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await Promise.all([closeLobbiesAtDeadline(at), closeLobbiesAtDeadline(at), closeLobbiesAtDeadline(at)]);
    expect(await statusOf(g.match.id)).toBe("cancelled");
    expect(await cancelAudits(g.match.id)).toHaveLength(1);
    await noLedger(g.match.id);
  });

  it("alle mit Karte, aber nur ein Captain bereit: zur Frist abgesagt", async () => {
    const g = await teamGame(72);
    await giveCards(g);
    await readyAll(g);
    await finalConfirm(g.adminA.id, g.match.id); // das Gast-Team bestätigt nicht
    await closeLobbiesAtDeadline(new Date(fixDeadline(await startOf(g.match.id)).getTime() + 60_000));
    expect(await statusOf(g.match.id)).toBe("cancelled");
    await noLedger(g.match.id);
  });

  it("Anlage unter 48 Stunden: 1 Stunde vor Anstoß nicht alles bereit -> genau einmal abgesagt (parallel), davor offen", async () => {
    const g = await teamGame(30);
    await giveCards(g, g.all.slice(0, 7));
    const start = await startOf(g.match.id);
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() - 120_000));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    const at = new Date(abortDeadline(start).getTime() + 60_000);
    await Promise.all([closeLobbiesAtDeadline(at), closeLobbiesAtDeadline(at), closeLobbiesAtDeadline(at)]);
    expect(await statusOf(g.match.id)).toBe("cancelled");
    expect(await cancelAudits(g.match.id)).toHaveLength(1);
    await noLedger(g.match.id);
  });

  it("keine 24-h-Prüfung und keine frühe Absage: die alte Abrechnung gibt es nicht mehr, ein abbuchungsbereites Spiel bleibt offen", async () => {
    const g = await teamGame(72);
    await giveCards(g);
    await readyAll(g);
    await bothCaptains(g);
    const start = await startOf(g.match.id);
    await cancelUnderfilledLobbies(new Date(start.getTime() - 23 * H));
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() + 60_000));
    const m = await reloadMatch(g.match.id);
    expect(m.status).not.toBe("cancelled");
    expect(m.settledAt).toBeNull(); // in der Lobby wird nichts mehr gebucht
  });

  // R-T328 A (w2/w4): Gegenstück zu "die alte 24-h-Prüfung sagt neue Spiele nicht mehr ab" mit einer NICHT bereiten Lobby
  // bzw. einem bestätigten, nicht abgerechneten Kartenspiel (die Ersatztests oben nutzten ein abbuchungsbereites Spiel und fingen die Zeilen "isDeadlineModel -> continue" in scheduled.ts nicht).
  it("die alte 24-h-Prüfung sagt neue Spiele nicht mehr ab: eine Lobby mit Karten, aber ohne Bereit wird von der Frist-Regel (48 h) abgesagt, nicht von der 24-h-Prüfung; vorher nicht, genau einmal", async () => {
    const g = await teamGame(72);
    await giveCards(g); // Karten da, aber niemand bereit
    const start = await startOf(g.match.id);
    await cancelUnderfilledLobbies(new Date(start.getTime() - 60 * H)); // vor jeder Frist: nichts
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    // 23 h vor Anstoß: die alte 24-h-Frist ist erreicht UND die 48-h-Frist längst vorbei. Abgesagt wird mit dem Grund der NEUEN Regel (die alte Prüfung schreibt "Zu wenige bereite Spieler bis zur Frist")
    await cancelUnderfilledLobbies(new Date(start.getTime() - 23 * H));
    const m = await reloadMatch(g.match.id);
    expect(m.status).toBe("cancelled");
    expect(m.cancelReason).toMatch(/48 Stunden/);
    expect(m.cancelReason).not.toMatch(/Zu wenige bereite Spieler/);
    await cancelUnderfilledLobbies(new Date(start.getTime() - 22 * H)); // zweiter Lauf: keine zweite Absage
    expect(await cancelAudits(g.match.id)).toHaveLength(1);
    await noLedger(g.match.id);
  });

  it("Termin erst nachträglich festgelegt (Terminwahl): der Vorlauf zählt ab der Terminfestlegung, nicht ab der Anlage", async () => {
    // vor fünf Tagen angelegt, Termin gerade auf morgen vereinbart: kurzer Vorlauf, die 48-h-Frist gilt nicht
    const g = await teamGame(20, 120);
    await audit(null, "scheduling.locked", "match", g.match.id, { after: { startsAt: (await startOf(g.match.id)).toISOString() } });
    const newcomer = await makeUser("nc");
    await db.insert(teamMembers).values({ teamId: g.home.id, userId: newcomer.id, role: "player" });
    await joinLobby(newcomer.id, g.match.id); // Beitritt offen
    const start = await startOf(g.match.id);
    await closeLobbiesAtDeadline(new Date(fixDeadline(start).getTime() + 60_000)); // wäre bei Vorlauf ab Anlage längst nach der Frist
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() + 60_000)); // 1 h vor Anstoß: nicht bereit -> abgesagt
    expect(await statusOf(g.match.id)).toBe("cancelled");
  });

  it("Abbuchung läuft schon (Abbuchungszeilen): das Spiel wird vom Job nie abgesagt, auch wenn sich Bereit oder Preis danach ändern", async () => {
    const g = await teamGame(30);
    await giveCards(g);
    await db.insert(paymentCharges).values({ matchId: g.match.id, userId: g.adminA.id, amountCents: 800, status: "pending", idempotencyKey: `dl-charge:${g.match.id}` });
    await db.update(matches).set({ homeFinalAt: null, finalShareCents: null }).where(eq(matches.id, g.match.id)); // nicht mehr abbuchungsbereit
    const at = new Date(abortDeadline(await startOf(g.match.id)).getTime() + 60_000);
    await Promise.all([closeLobbiesAtDeadline(at), closeLobbiesAtDeadline(at)]);
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await noLedger(g.match.id);
  });
});

describe("Vertrag 011 AC-10, Frist-Job: Halle mit Zugang hat bis zur Frist nicht zugesagt", () => {
  beforeAll(async () => {
    await setSetting(null, "card_payments_enabled", true); // Kartenmodell (Zahlungen AN + Karte AUS wäre die Pause: dann sagt der Job nie ab)
  });
  afterAll(async () => {
    await setSetting(null, "card_payments_enabled", false);
  });
  let nr = 0;
  /** Hallenanfrage läuft (Veto "halls"): je Eintrag eine Halle; "unmanaged" = ohne Zugang, die anderen mit Zugang. */
  async function hallenanfrage(matchId: string, stati: ("pending" | "confirmed" | "unmanaged" | "declined")[]) {
    await db.update(matches).set({ vetoStatus: "halls", vetoTurnDeadline: new Date(Date.now() + 6 * H) }).where(eq(matches.id, matchId));
    for (const [position, status] of stati.entries()) {
      const [v] = await db.insert(venues).values({ name: `E2E Echtort AC10 ${++nr} ${Math.random().toString(36).slice(2, 6)}`, city: "Essen" }).returning();
      if (status !== "unmanaged") await grantVenueAccess(v.id, (await makeUser("hz")).id);
      await db.insert(matchHallRequests).values({ matchId, venueId: v.id, position, status });
    }
  }
  const keineBuchung = async (id: string) => {
    expect(await db.select().from(paymentCharges).where(eq(paymentCharges.matchId, id))).toHaveLength(0); // Karte bleibt unbelastet
    expect(await entriesOf(id)).toHaveLength(0); // kein Hauptbuch-Eintrag
  };

  it("langer Vorlauf: genau zur 48-h-Frist fällt das Spiel aus (eine Millisekunde vorher nicht), nichts abgebucht", async () => {
    const g = await teamGame(80, 10, 8); // 90 Stunden Vorlauf bei der Anlage, jetzt noch 80
    await hallenanfrage(g.match.id, ["pending", "pending"]);
    const start = await startOf(g.match.id);
    await closeLobbiesAtDeadline(new Date(fixDeadline(start).getTime() - 1));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(fixDeadline(start));
    expect(await statusOf(g.match.id)).toBe("cancelled");
    await keineBuchung(g.match.id);
  });

  it("kurzer Vorlauf: genau 1 Stunde vor Anstoß fällt das Spiel aus, nichts abgebucht", async () => {
    const g = await teamGame(5, 0, 8);
    await hallenanfrage(g.match.id, ["pending"]);
    const start = await startOf(g.match.id);
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() - 1));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
    await closeLobbiesAtDeadline(abortDeadline(start));
    expect(await statusOf(g.match.id)).toBe("cancelled");
    await keineBuchung(g.match.id);
  });

  it("nur additiv: mit einer Zusage, mit einer Halle ohne Zugang im Rennen, ohne offene Anfrage und ohne Anfragezeilen bleibt es bei der bisherigen Regel (keine Absage, solange das Veto läuft)", async () => {
    for (const stati of [
      ["confirmed", "pending"],
      ["unmanaged", "pending"],
      ["declined", "declined"],
      [],
    ] as const) {
      const g = await teamGame(30, 100, 8);
      await hallenanfrage(g.match.id, [...stati]);
      const start = await startOf(g.match.id);
      await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() + 60_000));
      await closeLobbiesAtDeadline(new Date(start.getTime() - 30 * 60_000));
      expect(await statusOf(g.match.id), JSON.stringify(stati)).not.toBe("cancelled");
    }
  });

  it("das Veto läuft schon (Zusage liegt vor): keine Absage; Hallenwahl abgeschlossen: wie bisher", async () => {
    const g = await teamGame(30, 100, 8);
    await hallenanfrage(g.match.id, ["confirmed"]);
    await db.update(matches).set({ vetoStatus: "running" }).where(eq(matches.id, g.match.id));
    const start = await startOf(g.match.id);
    await closeLobbiesAtDeadline(new Date(abortDeadline(start).getTime() + 60_000));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
  });

  it("Abbuchung angelaufen (Abbuchungszeilen): der Job sagt auch ohne Hallen-Zusage nie ab (Erstattung läuft über den Karten-Weg)", async () => {
    const g = await teamGame(80, 10, 8);
    await hallenanfrage(g.match.id, ["pending"]);
    await db.insert(paymentCharges).values({ matchId: g.match.id, userId: g.adminA.id, amountCents: 800, idempotencyKey: `h5-ac10-${g.match.id}` });
    const start = await startOf(g.match.id);
    await closeLobbiesAtDeadline(fixDeadline(start));
    expect(await statusOf(g.match.id)).not.toBe("cancelled");
  });

  it("zweiter Lauf und parallele Läufe: genau eine Absage", async () => {
    const g = await teamGame(80, 10, 8);
    await hallenanfrage(g.match.id, ["pending"]);
    const start = await startOf(g.match.id);
    const zahlen = await Promise.all([closeLobbiesAtDeadline(fixDeadline(start)), closeLobbiesAtDeadline(fixDeadline(start)), closeLobbiesAtDeadline(fixDeadline(start))]);
    expect(zahlen.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1);
    expect(await statusOf(g.match.id)).toBe("cancelled");
    expect(await closeLobbiesAtDeadline(fixDeadline(start))).toBe(0);
    await keineBuchung(g.match.id);
  });
});
