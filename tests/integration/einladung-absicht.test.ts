import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { invites, teamMembers, teams } from "@/db/schema";
import { ABSICHT_COOKIE, absichtWert } from "@/lib/einladung-absicht";
import { anmeldenMitEinladungAction, beitretenMitAbsichtAction, einladungslinkEinfuegenAction } from "@/server/einladung-absicht-actions";
import { einladungAbsichtVorhanden } from "@/server/einladung-absicht";
import { createInvite, MAX_TEAM_MEMBERS } from "@/server/teams";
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

const SCHLUESSEL = "integrationstest-schluessel-0123456789";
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
    expect(jar.letzte).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/einladung", maxAge: 1800 });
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
