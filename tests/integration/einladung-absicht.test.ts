import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { invites, teamMembers, teams } from "@/db/schema";
import { ABSICHT_COOKIE, absichtWert } from "@/lib/einladung-absicht";
import { joinTeamAction } from "@/server/actions";
import { acceptPrivateInviteAction } from "@/server/privategame-actions";
import { EINLADUNG_VERSUCHE_MAX } from "@/server/einladung-limit";
import { anmeldenMitEinladungAction, beitretenMitAbsichtAction, einladungslinkEinfuegenAction } from "@/server/einladung-absicht-actions";
import { einladungAbsichtVorhanden } from "@/server/einladung-absicht";
import { createInvite, joinWithInvite, MAX_TEAM_MEMBERS } from "@/server/teams";
import { cleanup, makeTeam, makeUser } from "./helpers";

// Absichts-Cookie und Beitritt per Server-Aktion (Anwaltspaket Team-Pflicht). Cookies und Sitzung sind simuliert; die Datenbank ist echt.
const jar = vi.hoisted(() => ({ werte: new Map<string, string>(), letzte: null as null | Record<string, unknown> }));
const sitzung = vi.hoisted(() => ({ user: null as null | { id: string } }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.werte.has(n) ? { name: n, value: jar.werte.get(n)! } : undefined),
    set: (n: string, v: string, o: Record<string, unknown>) => {
      jar.werte.set(n, v);
      jar.letzte = o;
    },
    delete: (a: string | { name: string }) => void jar.werte.delete(typeof a === "string" ? a : a.name),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (ziel: string) => {
    throw new Error(`NEXT_REDIRECT:${ziel}`);
  },
}));
// die Beitritts-Aktionen (actions.ts) laden die Anmeldung mit; hier zählt nur die gemockte Sitzung
vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
vi.mock("@/server/session", () => ({
  requireUser: async () => {
    if (!sitzung.user) throw new Error("NEXT_REDIRECT:/anmelden");
    return sitzung.user;
  },
  requireLoggedIn: async () => {
    if (!sitzung.user) throw new Error("NEXT_REDIRECT:/anmelden");
    return sitzung.user;
  },
}));

const SCHLUESSEL = "s".repeat(40); // Test-Schlüssel, zur Laufzeit gebildet
beforeAll(() => {
  process.env.AUTH_SECRET = SCHLUESSEL;
});
afterEach(() => {
  jar.werte.clear();
  jar.letzte = null;
  sitzung.user = null;
  process.env.AUTH_SECRET = SCHLUESSEL;
});
afterAll(cleanup);

async function einladung() {
  const cap = await makeUser("eacap");
  const team = await makeTeam(cap.id, "Einladung");
  const { token } = await createInvite(cap.id, team.id);
  return { cap, team, token };
}
/** Füllt das Team (unabhängig von anderen Test-Helfern) auf `n` Mitglieder auf. */
async function fuelleAuf(teamId: string, n: number) {
  const vorhanden = (await db.select().from(teamMembers).where(eq(teamMembers.teamId, teamId))).length;
  for (let i = vorhanden; i < n; i++) {
    const p = await makeUser("eafill");
    await db.insert(teamMembers).values({ teamId, userId: p.id, role: "player" });
  }
}
const absichtSetzen = (token: string) => void jar.werte.set(ABSICHT_COOKIE, absichtWert(token, Date.now(), SCHLUESSEL)!);
const mitglied = async (teamId: string, userId: string) => (await db.select().from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))).length === 1;

describe("anmeldenMitEinladungAction (Knopf Anmelden und beitreten)", () => {
  it("setzt das Cookie (httpOnly, lax, enger Pfad, 30 min) und leitet zur Anmeldung mit Rückkehr zur Einladung", async () => {
    const { token } = await einladung();
    await expect(anmeldenMitEinladungAction(token)).rejects.toThrow(`NEXT_REDIRECT:/anmelden?next=${encodeURIComponent(`/einladung/${token}`)}`);
    expect(jar.werte.get(ABSICHT_COOKIE)?.startsWith(`${token}.`)).toBe(true);
    expect(jar.letzte).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 1800 });
    expect(await einladungAbsichtVorhanden(token)).toBe(true);
  });
  it("kein Token-Format: Weiterleitung auf die Startseite, kein Cookie; ohne Schlüssel (fail closed) kein Cookie, aber der Weg zur Anmeldung bleibt", async () => {
    await expect(anmeldenMitEinladungAction("kurz")).rejects.toThrow("NEXT_REDIRECT:/");
    expect(jar.werte.size).toBe(0);
    const { token } = await einladung();
    delete process.env.AUTH_SECRET;
    await expect(anmeldenMitEinladungAction(token)).rejects.toThrow("NEXT_REDIRECT:/anmelden?next=");
    expect(jar.werte.size).toBe(0);
    expect(await einladungAbsichtVorhanden(token)).toBe(false);
  });
});

describe("einladungslinkEinfuegenAction (Willkommen: Ich wurde eingeladen)", () => {
  const form = (t: string) => {
    const f = new FormData();
    f.set("text", t);
    return f;
  };
  it("gültiger Link: Vorschau mit Teamname, Stadt, Mitgliedern und Cookie; es wird NICHT beigetreten", async () => {
    const { team, token } = await einladung();
    const neu = await makeUser("eanew");
    sitzung.user = neu;
    const r = await einladungslinkEinfuegenAction(null, form(`https://socaz.example/einladung/${token}`));
    expect(r).toMatchObject({ ok: true, token, city: "Essen", members: 1 });
    expect((r as { teamName: string }).teamName).toContain("Einladung");
    expect(await einladungAbsichtVorhanden(token)).toBe(true);
    expect(await mitglied(team.id, neu.id)).toBe(false);
  });
  it("ungültig, unbekannt, abgelaufen, Team aufgelöst: dieselbe Meldung, kein Cookie (kein Orakel)", async () => {
    sitzung.user = await makeUser("eanew2");
    const a = await einladung();
    await db.update(invites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invites.token, a.token));
    const b = await einladung();
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, b.team.id));
    const meldungen = new Set<string>();
    for (const t of ["Quatsch", "", "javascript:alert(1)", `https://x.example/einladung/${"A".repeat(22)}`, `/einladung/${a.token}`, b.token]) {
      const r = await einladungslinkEinfuegenAction(null, form(t));
      expect(r.ok, t).toBeUndefined();
      meldungen.add((r as { error: string }).error);
    }
    expect([...meldungen]).toHaveLength(1);
    expect(jar.werte.size).toBe(0);
  });
  it("ohne Anmeldung: Weiterleitung statt Vorschau", async () => {
    const { token } = await einladung();
    await expect(einladungslinkEinfuegenAction(null, form(token))).rejects.toThrow("NEXT_REDIRECT:/anmelden");
  });
});

describe("beitretenMitAbsichtAction (Auto-Beitritt)", () => {
  it("mit passender Absicht: Beitritt als normales Mitglied, Cookie verbraucht", async () => {
    const { team, token } = await einladung();
    const neu = await makeUser("eajoin");
    sitzung.user = neu;
    absichtSetzen(token);
    const r = await beitretenMitAbsichtAction(token);
    expect(r).toMatchObject({ ok: true, teamSlug: team.slug, schonMitglied: false });
    const [m] = await db.select().from(teamMembers).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, neu.id)));
    expect(m.role).toBe("player");
    expect(jar.werte.has(ABSICHT_COOKIE)).toBe(false);
  });
  it("Replay: nach dem Verbrauch gibt es keinen zweiten Beitritt ohne neue Absicht", async () => {
    const { team, token } = await einladung();
    const neu = await makeUser("eareplay");
    sitzung.user = neu;
    absichtSetzen(token);
    expect((await beitretenMitAbsichtAction(token)).ok).toBe(true);
    await db.delete(teamMembers).where(eq(teamMembers.userId, neu.id)); // der Captain entfernt ihn
    const zweiter = await beitretenMitAbsichtAction(token);
    expect(zweiter.ok).toBeUndefined();
    expect(await mitglied(team.id, neu.id)).toBe(false);
  });
  it("Cookie für einen anderen Token: kein Beitritt, das Cookie wird trotzdem verbraucht", async () => {
    const a = await einladung();
    const b = await einladung();
    const neu = await makeUser("eaother");
    sitzung.user = neu;
    absichtSetzen(a.token);
    const r = await beitretenMitAbsichtAction(b.token);
    expect(r.ok).toBeUndefined();
    expect(await mitglied(b.team.id, neu.id)).toBe(false);
    expect(await mitglied(a.team.id, neu.id)).toBe(false);
    expect(jar.werte.has(ABSICHT_COOKIE)).toBe(false);
  });
  it("ohne Cookie, abgelaufenes Cookie, gefälschtes Cookie oder ohne Schlüssel: kein Beitritt", async () => {
    const { team, token } = await einladung();
    const neu = await makeUser("eanone");
    sitzung.user = neu;
    expect((await beitretenMitAbsichtAction(token)).ok).toBeUndefined();
    jar.werte.set(ABSICHT_COOKIE, absichtWert(token, Date.now() - 31 * 60_000, SCHLUESSEL)!); // vor 31 Minuten gesetzt: abgelaufen
    expect((await beitretenMitAbsichtAction(token)).ok).toBeUndefined();
    jar.werte.set(ABSICHT_COOKIE, `${token}.${Date.now() + 60_000}.gefaelscht`);
    expect((await beitretenMitAbsichtAction(token)).ok).toBeUndefined();
    absichtSetzen(token);
    delete process.env.AUTH_SECRET;
    expect((await beitretenMitAbsichtAction(token)).ok).toBeUndefined();
    expect(await mitglied(team.id, neu.id)).toBe(false);
  });
  it("nicht angemeldet oder nicht eingerichtet: Weiterleitung (requireUser), kein Beitritt, das Cookie bleibt für den Rückweg", async () => {
    const { token } = await einladung();
    absichtSetzen(token);
    await expect(beitretenMitAbsichtAction(token)).rejects.toThrow("NEXT_REDIRECT:/anmelden");
    expect(jar.werte.has(ABSICHT_COOKIE)).toBe(true);
  });
  it("ungültige, abgelaufene und aufgelöste Einladung: identische Meldung, kein Beitritt", async () => {
    const a = await einladung();
    await db.update(invites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invites.token, a.token));
    const b = await einladung();
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, b.team.id));
    const neu = await makeUser("eainv");
    sitzung.user = neu;
    const meldungen = new Set<string>();
    for (const t of [a.token, b.token, "A".repeat(22)]) {
      absichtSetzen(t);
      const r = await beitretenMitAbsichtAction(t);
      expect(r.ok).toBeUndefined();
      meldungen.add((r as { error: string }).error);
    }
    expect([...meldungen]).toHaveLength(1);
    expect(await mitglied(a.team.id, neu.id)).toBe(false);
    expect(await mitglied(b.team.id, neu.id)).toBe(false);
  });
  it("schon Mitglied: ok mit schonMitglied; Team voll (20): Meldung statt Sackgasse, Cookie verbraucht", async () => {
    const { cap, team, token } = await einladung();
    sitzung.user = cap; // der Captain ist schon Mitglied
    absichtSetzen(token);
    expect(await beitretenMitAbsichtAction(token)).toMatchObject({ ok: true, schonMitglied: true });
    await fuelleAuf(team.id, MAX_TEAM_MEMBERS);
    const neu = await makeUser("eafull");
    sitzung.user = neu;
    absichtSetzen(token);
    const r = await beitretenMitAbsichtAction(token);
    expect(r).toMatchObject({ error: expect.stringMatching(/voll/) });
    expect(await mitglied(team.id, neu.id)).toBe(false);
    expect(jar.werte.has(ABSICHT_COOKIE)).toBe(false);
  });
});

describe("Teamgröße unter Last (joinWithInvite zählt und fügt unter der Teamsperre ein)", () => {
  /** Wartet, bis mindestens `anzahl` Verbindungen auf die Teamzeile warten (Sperrwarteschlange: der zweite Wartende steht hinter dem ersten, nicht hinter dem Halter), statt feste Zeiten zu raten. */
  async function wartenAuf(halterPid: number, anzahl: number, timeoutMs = 15_000) {
    const ende = Date.now() + timeoutMs;
    for (;;) {
      const r = await db.execute(sql`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and pid <> ${halterPid} and query ilike '%"teams"%'`);
      if ((r.rows[0] as { n: number }).n >= anzahl) return;
      if (Date.now() > ende) throw new Error("Es warten nicht alle Beitritte auf die Teamsperre (Zeitüberschreitung)");
      await new Promise((res) => setTimeout(res, 25));
    }
  }

  it("zwei gleichzeitige Beitritte bei 19 Mitgliedern: beide warten auf die Teamsperre, danach kommt genau einer hinein, das Team hat 20", async () => {
    const { team, token } = await einladung();
    await fuelleAuf(team.id, MAX_TEAM_MEMBERS - 1);
    const a = await makeUser("eapar1");
    const b = await makeUser("eapar2");
    let freigeben!: () => void;
    const tor = new Promise<void>((r) => (freigeben = r));
    let gesperrt!: (pid: number) => void;
    const sperreSteht = new Promise<number>((r) => (gesperrt = r));
    // Ein Wettbewerber hält die Teamzeile FOR UPDATE (wie lockTeam); beide Beitritte müssen dahinter warten
    const halter = db.transaction(async (tx) => {
      await tx.select().from(teams).where(eq(teams.id, team.id)).for("update");
      gesperrt(((await tx.execute(sql`select pg_backend_pid() as pid`)).rows[0] as { pid: number }).pid);
      await tor;
    });
    halter.catch(() => undefined);
    let beitritte: Promise<PromiseSettledResult<unknown>[]> | undefined;
    try {
      const pid = await sperreSteht;
      beitritte = Promise.allSettled([joinWithInvite(a.id, token), joinWithInvite(b.id, token)]);
      await wartenAuf(pid, 2); // ohne die Teamsperre im Beitritt würde nichts warten: Zeitüberschreitung, Test rot
    } finally {
      freigeben(); // immer freigeben, sonst hängt der Test bei einem Fehlschlag
    }
    await halter;
    const ergebnis = await beitritte!;
    expect(ergebnis.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const abgelehnt = ergebnis.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(abgelehnt).toHaveLength(1);
    expect(String(abgelehnt[0].reason)).toMatch(/voll/);
    expect((await db.select().from(teamMembers).where(eq(teamMembers.teamId, team.id))).length).toBe(MAX_TEAM_MEMBERS);
  });
  it("dieselbe Person zweimal gleichzeitig: genau eine Zeile, beide Aufrufe kommen ohne Fehler zurück", async () => {
    const { team, token } = await einladung();
    const p = await makeUser("eadouble");
    const r = await Promise.all([joinWithInvite(p.id, token), joinWithInvite(p.id, token)]);
    expect(r.map((x) => x.alreadyMember).sort()).toEqual([false, true]);
    expect(await mitglied(team.id, p.id)).toBe(true);
  });
  it("ein inzwischen aufgelöstes Team nimmt niemanden mehr auf (auch nach der Vorschau)", async () => {
    const { team, token } = await einladung();
    const p = await makeUser("eaarch");
    await db.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, team.id));
    await expect(joinWithInvite(p.id, token)).rejects.toThrow(/ungültig/);
    expect(await mitglied(team.id, p.id)).toBe(false);
  });
});

describe("Begrenzung je Konto (Backlog 420)", () => {
  const form = (t: string) => {
    const f = new FormData();
    f.set("text", t);
    return f;
  };
  const MELDUNG = "Zu viele Versuche. Bitte warte einen Moment.";

  it("nach 20 Versuchen dieselbe Meldung für gültige und ungültige Links, ohne Cookie und ohne Beitritt; gemeinsamer Zähler für alle Aktionen; ein anderes Konto ist nicht betroffen", async () => {
    const { team, token } = await einladung();
    const viel = await makeUser("ealimit");
    sitzung.user = viel;
    for (let i = 0; i < EINLADUNG_VERSUCHE_MAX; i++) expect((await einladungslinkEinfuegenAction(null, form("Quatsch")) as { error: string }).error).not.toBe(MELDUNG);
    jar.werte.clear();
    for (const eingabe of ["Quatsch", `/einladung/${token}`]) expect(await einladungslinkEinfuegenAction(null, form(eingabe))).toEqual({ error: MELDUNG });
    expect(jar.werte.size).toBe(0);
    expect(await joinTeamAction(token)).toEqual({ error: MELDUNG });
    expect(await joinTeamAction("x".repeat(22))).toEqual({ error: MELDUNG });
    expect(await mitglied(team.id, viel.id)).toBe(false);
    expect(await acceptPrivateInviteAction("x".repeat(22), {}, new FormData())).toEqual({ error: MELDUNG });

    // Beitritt mit Absicht: das Cookie lässt sich ohne Nachschlagen holen (Anmelden und beitreten), deshalb zählt auch dieser Weg; gültig und ungültig: dieselbe Meldung
    for (const t of [token, "x".repeat(22)]) {
      absichtSetzen(t);
      expect(await beitretenMitAbsichtAction(t)).toEqual({ error: MELDUNG });
    }
    expect(await mitglied(team.id, viel.id)).toBe(false);

    sitzung.user = await makeUser("ealimit2");
    expect(await einladungslinkEinfuegenAction(null, form(`/einladung/${token}`))).toMatchObject({ ok: true });
  });
});
