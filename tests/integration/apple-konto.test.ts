import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { APPLE_NAME_PLATZHALTER } from "@/lib/apple-login";
import { anmeldenMitApple } from "@/server/apple-account";
import { deleteAccount, exportMyData } from "@/server/account";
import { cleanup, makeUser } from "./helpers";

vi.mock("@/auth", () => ({ auth: async () => null, signOut: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const run = randomUUID().slice(0, 8);
const sub = (n: string) => `001234.${run}${n}.0001`;
const mail = (n: string) => `apple-${n}-${run}@test.local`;
afterAll(cleanup);

const byApple = async (s: string) => (await db.select().from(users).where(eq(users.appleId, s)))[0];

describe("Anmeldung mit Apple: Zuordnung NUR über den Apple-sub", () => {
  it("neuer Nutzer: Konto mit apple_id, E-Mail klein geschrieben, Name aus dem ersten Login", async () => {
    const r = await anmeldenMitApple({ emailVerified: true, sub: sub("a"), email: mail("A").toUpperCase(), name: "Ali Kaya" });
    expect(r.ok).toBe(true);
    const u = await byApple(sub("a"));
    expect(u.email).toBe(mail("A").toLowerCase());
    expect(u.name).toBe("Ali Kaya");
    expect(u.googleId).toBeNull();
    expect(r.ok && r.user.id).toBe(u.id);
  });

  it("zweiter Login: gleiches Konto (kein zweites), auch wenn Apple die E-Mail ändert oder den Namen nicht mehr liefert", async () => {
    const first = await anmeldenMitApple({ emailVerified: true, sub: sub("b"), email: mail("b"), name: "Bea" });
    const again = await anmeldenMitApple({ emailVerified: true, sub: sub("b"), email: `neu-${mail("b")}`, name: APPLE_NAME_PLATZHALTER });
    expect(first.ok && again.ok && first.user.id === again.user.id).toBe(true);
    expect(await db.select().from(users).where(eq(users.appleId, sub("b")))).toHaveLength(1);
    expect((await byApple(sub("b"))).name).toBe("Bea"); // der gespeicherte Name wird nie überschrieben
    expect(again.ok && again.user.email).toBe(mail("b")); // kanonische Konto-E-Mail (die jwt-Callback-Suche braucht sie)
  });

  it("Takeover-Schutz: gleiche E-Mail wie ein bestehendes Konto: Abweisung, KEIN zweites Konto, das Konto bleibt unberührt", async () => {
    const g = await makeUser("g");
    const r = await anmeldenMitApple({ emailVerified: true, sub: sub("c"), email: g.email.toUpperCase(), name: "Angreifer" });
    expect(r).toEqual({ ok: false, reason: "email_vergeben" });
    expect(await byApple(sub("c"))).toBeUndefined();
    const [after] = await db.select().from(users).where(eq(users.id, g.id));
    expect(after.appleId).toBeNull();
    expect(after.name).toBe(g.name);
  });

  it("derselbe Mensch mit Google und Apple (gleiche E-Mail): klare Abweisung, nicht zwei Konten", async () => {
    const g = await makeUser("gg");
    const r = await anmeldenMitApple({ emailVerified: true, sub: sub("d"), email: g.email, name: "Doppelt" });
    expect(r.ok).toBe(false);
    expect(await db.select().from(users).where(eq(users.email, g.email))).toHaveLength(1);
  });

  it("Privat-Relay-Adresse ist kein Fehler", async () => {
    const r = await anmeldenMitApple({ emailVerified: true, sub: sub("e"), email: `${run}e@privaterelay.appleid.com`, name: APPLE_NAME_PLATZHALTER });
    expect(r.ok).toBe(true);
  });

  it("ohne E-Mail oder ohne gültigen sub: Abweisung, nichts angelegt", async () => {
    expect(await anmeldenMitApple({ emailVerified: true, sub: sub("f"), email: null, name: "X" })).toEqual({ ok: false, reason: "keine_email" });
    expect(await anmeldenMitApple({ emailVerified: true, sub: sub("f"), email: "   ", name: "X" })).toEqual({ ok: false, reason: "keine_email" });
    expect(await anmeldenMitApple({ emailVerified: true, sub: "", email: mail("f"), name: "X" })).toEqual({ ok: false, reason: "ungueltig" });
    expect(await anmeldenMitApple({ emailVerified: true, sub: 5, email: mail("f"), name: "X" })).toEqual({ ok: false, reason: "ungueltig" });
    expect(await byApple(sub("f"))).toBeUndefined();
  });

  it("gleichzeitige erste Anmeldungen derselben Kennung: genau ein Konto", async () => {
    const rs = await Promise.all([1, 2, 3].map(() => anmeldenMitApple({ emailVerified: true, sub: sub("g"), email: mail("g"), name: "Gleich" })));
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(await db.select().from(users).where(eq(users.appleId, sub("g")))).toHaveLength(1);
  });

  /** Erzwingt die Verzahnung: Zwischen der Suche nach der Kennung und der Suche nach der E-Mail legt eine zweite Anmeldung das Konto an. */
  async function mitKontoDazwischen<T>(anlegen: () => Promise<unknown>, lauf: () => Promise<T>): Promise<T> {
    const echt = db.select.bind(db);
    let n = 0;
    const spion = vi.spyOn(db, "select").mockImplementation(((...args: Parameters<typeof db.select>) => {
      n += 1;
      if (n !== 2) return echt(...args);
      return { from: (t: typeof users) => ({ where: async (w: Parameters<ReturnType<ReturnType<typeof echt>["from"]>["where"]>[0]) => (await anlegen(), echt(...args).from(t).where(w)) }) };
    }) as never);
    try {
      return await lauf();
    } finally {
      spion.mockRestore();
    }
  }

  it("zweite Anmeldung wird zwischen Kennungs- und E-Mail-Suche fertig: dasselbe Konto, keine Abweisung", async () => {
    const r = await mitKontoDazwischen(
      () => db.insert(users).values({ email: mail("r1"), name: "Schneller", appleId: sub("r1") }),
      () => anmeldenMitApple({ emailVerified: true, sub: sub("r1"), email: mail("r1"), name: "Langsamer" }),
    );
    expect(r.ok && r.user.appleId).toBe(sub("r1"));
    expect(r.ok && r.created).toBe(false);
    expect(await db.select().from(users).where(eq(users.appleId, sub("r1")))).toHaveLength(1);
  });

  it("dazwischen entsteht ein FREMDES Konto mit derselben E-Mail (andere Kennung oder keine): weiter Abweisung", async () => {
    for (const [n, fremd] of [["r2", sub("fremd")], ["r3", null]] as const) {
      const r = await mitKontoDazwischen(
        () => db.insert(users).values({ email: mail(n), name: "Andere Person", appleId: fremd }),
        () => anmeldenMitApple({ emailVerified: true, sub: sub(n), email: mail(n), name: "X" }),
      );
      expect(r, n).toEqual({ ok: false, reason: "email_vergeben" });
      expect(await byApple(sub(n)), n).toBeUndefined();
    }
  });

  it("gesperrtes Konto: Anmeldung liefert das Konto (die Sperre wirkt wie bei Google im jwt-Callback), kein neues Konto", async () => {
    await anmeldenMitApple({ emailVerified: true, sub: sub("h"), email: mail("h"), name: "Hans" });
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.appleId, sub("h")));
    const r = await anmeldenMitApple({ emailVerified: true, sub: sub("h"), email: mail("h"), name: "Hans" });
    expect(r.ok && r.user.bannedAt).toBeTruthy();
    expect(await db.select().from(users).where(eq(users.appleId, sub("h")))).toHaveLength(1);
  });
});

describe("DSGVO: Löschung und Export berücksichtigen apple_id", () => {
  it("Export nennt den Anmeldeweg (Apple verknüpft: ja/nein), nie die Kennung selbst", async () => {
    await anmeldenMitApple({ emailVerified: true, sub: sub("i"), email: mail("i"), name: "Ida" });
    const u = await byApple(sub("i"));
    const ex = await exportMyData(u.id);
    expect(ex.user).toMatchObject({ mitAppleAngemeldet: true });
    expect(JSON.stringify(ex)).not.toContain(sub("i"));
    const g = await makeUser("ex");
    expect((await exportMyData(g.id)).user).toMatchObject({ mitAppleAngemeldet: false });
  });

  it("Konto löschen: apple_id wird geleert; dieselbe Apple-Kennung belebt das gelöschte Konto NICHT wieder (neues, leeres Konto)", async () => {
    await anmeldenMitApple({ emailVerified: true, sub: sub("j"), email: mail("j"), name: "Jo" });
    const alt = await byApple(sub("j"));
    await deleteAccount(alt.id);
    const [nachLoeschen] = await db.select().from(users).where(eq(users.id, alt.id));
    expect(nachLoeschen.appleId).toBeNull();
    expect(nachLoeschen.name).toBe("Gelöschter Nutzer");
    const neu = await anmeldenMitApple({ emailVerified: true, sub: sub("j"), email: mail("j"), name: "Jo" });
    expect(neu.ok && neu.user.id !== alt.id).toBe(true);
    const [altNachher] = await db.select().from(users).where(eq(users.id, alt.id));
    expect(altNachher.bannedAt).toBeTruthy();
    expect(altNachher.name).toBe("Gelöschter Nutzer");
  });
});

describe("email_verified: ein Konto entsteht nur mit von Apple bestätigter E-Mail (Vorab-Registrierung)", () => {
  it("nicht bestätigt (fehlt, false, \"false\", anderer Wert): Abweisung, KEIN Konto, auch nicht für eine freie Adresse", async () => {
    let i = 0;
    for (const v of [undefined, null, false, "false", "yes", 1, "", "TRUE"]) {
      i += 1;
      const r = await anmeldenMitApple({ sub: sub(`v${i}`), email: mail(`v${i}`), emailVerified: v, name: "X" });
      expect(r, String(v)).toEqual({ ok: false, reason: "email_unbestaetigt" });
      expect(await byApple(sub(`v${i}`)), String(v)).toBeUndefined();
      expect(await db.select().from(users).where(eq(users.email, mail(`v${i}`)))).toHaveLength(0);
    }
  });
  it("bestätigt als Boolean oder als Text \"true\": Konto entsteht; Relay-Adresse (von Apple vergeben, bestätigt) ebenso", async () => {
    expect((await anmeldenMitApple({ sub: sub("w1"), email: mail("w1"), emailVerified: true, name: "A" })).ok).toBe(true);
    expect((await anmeldenMitApple({ sub: sub("w2"), email: mail("w2"), emailVerified: "true", name: "A" })).ok).toBe(true);
    expect((await anmeldenMitApple({ sub: sub("w3"), email: `${run}w3@privaterelay.appleid.com`, emailVerified: "true", name: "A" })).ok).toBe(true);
  });
  it("Vorab-Registrierung mit der E-Mail des Opfers scheitert: danach legt der Google-Weg ein EIGENES Konto an, nicht das des Angreifers", async () => {
    const opfer = mail("opfer");
    const angriff = await anmeldenMitApple({ sub: sub("x"), email: opfer, emailVerified: false, name: "Angreifer" });
    expect(angriff.ok).toBe(false);
    expect(await db.select().from(users).where(eq(users.email, opfer))).toHaveLength(0); // nichts vorbelegt, das upsertUser später liefern könnte
  });
  it("bekannte Kennung: Anmeldung bleibt möglich, auch wenn email_verified diesmal fehlt (das Konto besteht schon)", async () => {
    await anmeldenMitApple({ sub: sub("y"), email: mail("y"), emailVerified: true, name: "Y" });
    const r = await anmeldenMitApple({ sub: sub("y"), email: mail("y"), emailVerified: undefined, name: "Y" });
    expect(r.ok).toBe(true);
  });
});
