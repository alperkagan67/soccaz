import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { matchRequests, matches, teams } from "@/db/schema";
import { venueClosures, venueOpeningHours, venues } from "@/db/schema-finance";
import { matchHallRequests, matchOptions } from "@/db/schema-matchmaking";
import { windowSlots } from "@/lib/matchmaking";
import { formatDateTime, parseBerlinLocal } from "@/lib/time";
import { CITIES } from "@/lib/validation";
import { matchmakingQueue } from "@/db/schema-matchmaking";
import { acceptSearch, joinQueue } from "@/server/matchmaking";
import { createRequest } from "@/server/requests";
import { proposeOption } from "@/server/scheduling";
import { zeitInStadt } from "@/server/venue-availability";
import { cleanup, makeMatch, makeTeam, makeUser } from "./helpers";

// Vertrag 011 AC-12, Option A: Zeit bei Spielsuche und Terminvorschlag nicht wählbar, wenn in der Stadt keine Halle frei ist; Auswege: nächste freie Zeit; Hallen ohne Öffnungszeiten = auf Anfrage.
// Die Teststadt ist eine Stadt ohne aktive Halle in der Datenbank, damit andere Suiten die Zählung nicht stören.

let stadt = "";
let n = 0;
const MO = 1;
const SA = 6;
const wd = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", weekday: "short" }).format(d);
const NAMEN = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Der erste passende Wochentag (1 = Montag) ab `ab` Tagen voraus, um `hhmm` Berliner Ortszeit; `woche` verschiebt um volle Wochen. */
function tag(wochentag: number, hhmm: string, woche = 0, ab = 4): Date {
  for (let i = ab; i < ab + 8; i++) {
    const d = new Date(Date.now() + (i + 7 * woche) * 86_400_000);
    if (wd(d) === NAMEN[wochentag]) {
      const t = parseBerlinLocal(`${new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(d)}T${hhmm}`);
      if (t) return t;
    }
  }
  throw new Error("kein Tag");
}

async function halle(mitZeiten: { weekday: number; von: number; bis: number }[] | null, over: Partial<typeof venues.$inferInsert> = {}) {
  const [v] = await db.insert(venues).values({ name: `E2E Zeitwahl Halle ${++n}-${Math.random().toString(36).slice(2, 6)}`, city: stadt, source: "manual", ...over }).returning();
  if (mitZeiten) await db.insert(venueOpeningHours).values(mitZeiten.map((z) => ({ venueId: v.id, weekday: z.weekday, opensMin: z.von, closesMin: z.bis })));
  return v;
}
const entferneHallen = () => db.execute(sql`delete from venue_closures where venue_id in (select id from venues where name like 'E2E Zeitwahl Halle%')`).then(() => db.execute(sql`delete from venue_opening_hours where venue_id in (select id from venues where name like 'E2E Zeitwahl Halle%')`)).then(() => db.execute(sql`delete from venues where name like 'E2E Zeitwahl Halle%'`));

async function sucher() {
  const u = await makeUser("zw");
  const t = await makeTeam(u.id, "Zeitwahl");
  return { u, t };
}
const eingabe = (teamId: string, startsAt: Date, extra: Record<string, unknown> = {}) => ({ teamId, city: stadt, startsAt, durationMin: 60 as const, strength: 3, visibility: "public" as const, ...extra });
const meldung = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);

beforeAll(async () => {
  for (const c of CITIES) {
    const [{ k }] = (await db.execute(sql`select count(*)::int as k from venues where city = ${c} and name not like 'E2E Zeitwahl Halle%'`)).rows as { k: number }[];
    if (c !== "Andere (NRW)" && k === 0) {
      stadt = c;
      break;
    }
  }
  if (!stadt) throw new Error("Keine Stadt ohne Halle in der Testdatenbank");
  await entferneHallen();
});
afterAll(async () => {
  await entferneHallen();
  await cleanup();
});

describe("zeitInStadt", () => {
  it("Stadt ohne Hallen: keine Aussage (wie bisher), nichts wird blockiert", async () => {
    await entferneHallen();
    expect(await zeitInStadt(stadt, tag(SA, "19:00"), 60)).toEqual({ art: "keine-hallen", naechste: null });
  });

  it("Halle mit Zeiten (nur Montag 17 bis 21): Samstag = keine Halle frei mit nächster freier Zeit (Montag), Montag 18 Uhr frei", async () => {
    await entferneHallen();
    await halle([{ weekday: MO, von: 1020, bis: 1260 }]);
    const sa = await zeitInStadt(stadt, tag(SA, "19:00"), 60, { ab: new Date(Date.now() + 24 * 3_600_000) });
    expect(sa.art).toBe("keine-halle-frei");
    expect(sa.naechste).not.toBeNull();
    expect(wd(sa.naechste!)).toBe("Mon");
    expect((await zeitInStadt(stadt, tag(MO, "18:00"), 60)).art).toBe("frei");
  });

  it("die nächste freie Zeit liegt nach der verlangten und nicht vor `ab`", async () => {
    await entferneHallen();
    await halle([{ weekday: MO, von: 1020, bis: 1260 }]);
    const erste = tag(MO, "18:00", 0, 3);
    const spaeter = new Date(erste.getTime() + 10 * 86_400_000);
    const r = await zeitInStadt(stadt, tag(SA, "19:00", 0, 3), 60, { ab: spaeter });
    expect(r.art).toBe("keine-halle-frei");
    expect(r.naechste!.getTime()).toBeGreaterThanOrEqual(spaeter.getTime());
  });

  it("zusätzlich eine Halle OHNE Öffnungszeiten: auf Anfrage (wählbar, nicht zugesichert)", async () => {
    await entferneHallen();
    await halle([{ weekday: MO, von: 1020, bis: 1260 }]);
    await halle(null);
    expect(await zeitInStadt(stadt, tag(SA, "19:00"), 60)).toEqual({ art: "auf-anfrage", naechste: null });
  });

  it("nicht freigeschaltete oder inaktive Hallen zählen nicht; Hallen anderer Städte zählen nicht", async () => {
    await entferneHallen();
    await halle([{ weekday: SA, von: 0, bis: 1440 }], { active: false });
    await halle([{ weekday: SA, von: 0, bis: 1440 }], { approvalStatus: "requested", active: false });
    const andere = CITIES.find((c) => c !== stadt && c !== "Andere (NRW)")!;
    await halle([{ weekday: SA, von: 0, bis: 1440 }], { city: andere });
    expect(await zeitInStadt(stadt, tag(SA, "19:00"), 60)).toEqual({ art: "keine-hallen", naechste: null });
  });

  it("Sperrzeit und Belegung machen eine Halle unfrei; ist eine zweite frei, ist die Zeit frei", async () => {
    await entferneHallen();
    const a = await halle([{ weekday: SA, von: 600, bis: 1320 }]);
    const zeit = tag(SA, "19:00");
    await db.insert(venueClosures).values({ venueId: a.id, startsAt: new Date(zeit.getTime() - 3_600_000), endsAt: new Date(zeit.getTime() + 2 * 3_600_000) });
    expect((await zeitInStadt(stadt, zeit, 60)).art).toBe("keine-halle-frei");
    await halle([{ weekday: SA, von: 600, bis: 1320 }]);
    expect((await zeitInStadt(stadt, zeit, 60)).art).toBe("frei");
  });
});

describe("zeitInStadt mit Kandidaten (Auswahl im vereinbarten Zeitfenster)", () => {
  it("die nächste freie Zeit stammt nur aus den Kandidaten, die NACH der verlangten Zeit und NACH dem Vorlauf liegen; ohne Kandidaten: keine", async () => {
    await entferneHallen();
    const h = await halle([1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, von: 1020, bis: 1260 }))); // jeden Tag 17 bis 21 Uhr
    const anfrage = tag(SA, "19:00");
    await db.insert(venueClosures).values({ venueId: h.id, startsAt: new Date(anfrage.getTime() - 4 * 3_600_000), endsAt: new Date(anfrage.getTime() + 4 * 3_600_000) });
    const tage = (n: number) => new Date(anfrage.getTime() + n * 86_400_000);
    const [freitag, sonntag, montag] = [tage(-1), tage(1), tage(2)];
    // Freitag liegt VOR der Anfrage und ist frei, zählt aber nicht; der Sonntag ist die erste Zeit danach
    expect((await zeitInStadt(stadt, anfrage, 60, { kandidaten: [freitag, sonntag, montag] })).naechste).toEqual(sonntag);
    // Vorlauf: liegt `ab` hinter dem Sonntag, ist der Montag die Antwort
    expect((await zeitInStadt(stadt, anfrage, 60, { ab: new Date(sonntag.getTime() + 3_600_000), kandidaten: [freitag, sonntag, montag] })).naechste).toEqual(montag);
    // die Anfrage selbst ist kein Kandidat (sie ist ja nicht frei)
    expect((await zeitInStadt(stadt, anfrage, 60, { kandidaten: [anfrage] }))).toEqual({ art: "keine-halle-frei", naechste: null });
    expect(await zeitInStadt(stadt, anfrage, 60, { kandidaten: [] })).toEqual({ art: "keine-halle-frei", naechste: null });
  });
  it("ohne.spielId: die eigene Hallenanfrage des Spiels zählt nicht als Belegung der nächsten freien Zeit", async () => {
    await entferneHallen();
    const h = await halle([{ weekday: MO, von: 1080, bis: 1140 }]); // nur Montag 18:00 bis 19:00: genau ein Beginn je Woche
    const g = await makeMatch({ ledgerModel: "legacy", hoursAhead: 24 * 8 });
    const mo = tag(MO, "18:00", 1, 4);
    await db.update(matches).set({ startsAt: mo, durationMin: 60, vetoStatus: "halls", vetoTurnDeadline: new Date(Date.now() + 3_600_000), status: "lobby", venueId: null }).where(eq(matches.id, g.match.id));
    await db.insert(matchHallRequests).values({ matchId: g.match.id, venueId: h.id, position: 0, status: "pending" });
    const ab = new Date(mo.getTime() - 3_600_000);
    const fremd = await zeitInStadt(stadt, tag(SA, "19:00", 0, 4), 60, { ab });
    const eigen = await zeitInStadt(stadt, tag(SA, "19:00", 0, 4), 60, { ab, ohne: { spielId: g.match.id } });
    expect(fremd.naechste?.getTime()).toBeGreaterThan(mo.getTime()); // fremde Anfrage belegt den einen Beginn: erst die Woche danach
    expect(eigen.naechste).toEqual(mo); // die eigene Anfrage zählt nicht
  });
});

describe("Spielsuche anlegen", () => {
  it("blockierte Zeit: abgelehnt mit Stadt und nächster freier Zeit, nichts angelegt; freie Zeit: angelegt", async () => {
    await entferneHallen();
    await halle([{ weekday: MO, von: 1020, bis: 1260 }]);
    const { u, t } = await sucher();
    const msg = await meldung(createRequest(u.id, eingabe(t.id, tag(SA, "19:00"))));
    expect(msg).toContain(`in ${stadt} keine Halle frei`);
    expect(msg).toMatch(/Nächste freie Zeit: .*Uhr\./);
    expect(await db.select().from(matchRequests).where(eq(matchRequests.teamId, t.id))).toHaveLength(0);
    expect(await meldung(createRequest(u.id, eingabe(t.id, tag(MO, "18:00"))))).toBe("ok");
    expect(await db.select().from(matchRequests).where(eq(matchRequests.teamId, t.id))).toHaveLength(1);
  });

  it("Stadt ohne Hallen und Stadt mit Halle ohne Zeiten: keine Sperre (kein Sackgassen-Effekt)", async () => {
    await entferneHallen();
    const { u, t } = await sucher();
    expect(await meldung(createRequest(u.id, eingabe(t.id, tag(SA, "19:00"))))).toBe("ok");
    await halle(null);
    expect(await meldung(createRequest(u.id, eingabe(t.id, tag(SA, "19:00", 1))))).toBe("ok");
  });

  it("Wochen-Serie: ist EINE Woche blockiert, wird die ganze Serie abgelehnt (Meldung nennt den Tag), nichts angelegt", async () => {
    await entferneHallen();
    const h = await halle([{ weekday: MO, von: 600, bis: 1320 }]);
    const { u, t } = await sucher();
    const zweite = tag(MO, "18:00", 1);
    await db.insert(venueClosures).values({ venueId: h.id, startsAt: new Date(zweite.getTime() - 3_600_000), endsAt: new Date(zweite.getTime() + 3_600_000) });
    const msg = await meldung(createRequest(u.id, eingabe(t.id, tag(MO, "18:00"), { repeatWeeks: 2 })));
    expect(msg).toMatch(/^Am .* Uhr ist in .* keine Halle frei\./);
    expect(await db.select().from(matchRequests).where(eq(matchRequests.teamId, t.id))).toHaveLength(0);
  });
});

describe("Automatische Zeitvorschläge aus den Zeitfenstern", () => {
  async function gepaart(von: Date, bis: Date) {
    const a = await makeUser("zqa");
    const b = await makeUser("zqb");
    const [ta, tb] = [await makeTeam(a.id, "ZQ A"), await makeTeam(b.id, "ZQ B")];
    await joinQueue(a.id, { teamId: ta.id, city: stadt, durationMin: 60, windows: [{ from: von, to: bis }] });
    const [entry] = await db.select().from(matchmakingQueue).where(eq(matchmakingQueue.teamId, ta.id));
    const matchId = await acceptSearch(b.id, entry.id, tb.id);
    return db.select().from(matchOptions).where(eq(matchOptions.matchId, matchId));
  }
  it("Fenster auf einen Tag, an dem die Halle der Stadt geschlossen ist: keine Vorschläge; am geöffneten Tag: Vorschläge, alle in der Öffnungszeit", async () => {
    await entferneHallen();
    await halle([{ weekday: MO, von: 1020, bis: 1260 }]);
    expect(await gepaart(tag(SA, "17:00", 0, 4), tag(SA, "21:00", 0, 4))).toHaveLength(0);
    const montag = await gepaart(tag(MO, "16:00", 0, 4), tag(MO, "22:00", 0, 4));
    expect(montag.length).toBeGreaterThan(0);
    for (const o of montag) expect((await zeitInStadt(stadt, o.startsAt, 60)).art, o.startsAt.toISOString()).toBe("frei");
  });
});

describe("Terminvorschlag in der Lobby", () => {
  it("mit vereinbartem Zeitfenster: die genannte nächste freie Zeit liegt IM Fenster (nie ein Vorschlag, den das Fenster ablehnt)", async () => {
    await entferneHallen();
    await halle([{ weekday: MO, von: 1020, bis: 1260 }]);
    const g = await makeMatch({ ledgerModel: "legacy", hoursAhead: 24 * 12 });
    await db.update(teams).set({ city: stadt }).where(eq(teams.id, g.home.id));
    const fenster = [{ from: tag(SA, "17:00", 0, 5).toISOString(), to: tag(SA, "21:00", 0, 5).toISOString() }, { from: tag(MO, "17:15", 1, 5).toISOString(), to: tag(MO, "22:00", 1, 5).toISOString() }];
    await db.update(matches).set({ schedulingOpen: true, schedulingDeadline: new Date(Date.now() + 48 * 3_600_000), durationMin: 60, timeWindows: fenster }).where(eq(matches.id, g.match.id));
    const msg = await meldung(proposeOption(g.adminA.id, g.match.id, { startsAt: tag(SA, "19:00", 0, 5) }));
    expect(msg).toMatch(/Nächste freie Zeit: Mo\./);
    const erste = tag(MO, "17:15", 1, 5); // das Fenster beginnt Montag 17:15 (die Halle öffnet 17:00): ohne die Fensterliste käme 17:00, außerhalb des Fensters
    expect(windowSlots(fenster, 60, new Date()).map((d) => d.getTime())).toContain(erste.getTime());
    expect(msg).toContain(formatDateTime(erste));
    // Und genau diese Zeit nimmt der Server an
    expect(await meldung(proposeOption(g.adminA.id, g.match.id, { startsAt: erste }))).toBe("ok");
  });

  it("blockierte Zeit wird abgelehnt (Stadt des Heimteams, nächste freie Zeit), freie Zeit wird Option", async () => {
    await entferneHallen();
    await halle([{ weekday: MO, von: 1020, bis: 1260 }]);
    const g = await makeMatch({ ledgerModel: "legacy", hoursAhead: 24 * 8 });
    await db.update(teams).set({ city: stadt }).where(eq(teams.id, g.home.id));
    await db.update(matches).set({ schedulingOpen: true, schedulingDeadline: new Date(Date.now() + 48 * 3_600_000), durationMin: 60 }).where(eq(matches.id, g.match.id));
    const msg = await meldung(proposeOption(g.adminA.id, g.match.id, { startsAt: tag(SA, "19:00", 0, 5) }));
    expect(msg).toContain(`in ${stadt} keine Halle frei`);
    expect(msg).toContain("Nächste freie Zeit");
    expect(await db.select().from(matchOptions).where(eq(matchOptions.matchId, g.match.id))).toHaveLength(0);
    expect(await meldung(proposeOption(g.adminA.id, g.match.id, { startsAt: tag(MO, "18:00", 0, 5) }))).toBe("ok");
    expect(await db.select().from(matchOptions).where(eq(matchOptions.matchId, g.match.id))).toHaveLength(1);
  });
});
