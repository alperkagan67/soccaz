import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { priceRules, venues } from "@/db/schema-finance";
import { tournaments } from "@/db/schema-league";
import { priceFor } from "@/server/pricing";
import { setSetting } from "@/server/settings";
import { hallenFuerAssistent } from "@/server/turnier-assistent";
import { turnierAusAssistentAction } from "@/server/turnier-assistent-actions";
import { setOrganizer } from "@/server/tournaments";
import { cleanup, makeUser } from "./helpers";

// Die Anmeldung und Next-Funktionen außerhalb einer Anfrage werden ersetzt; alles andere (Aktion, Hallenabfrage, Anlegen, Datenbank) ist echt.
const sitzung = vi.hoisted(() => ({ user: null as null | { id: string } }));
vi.mock("@/server/session", () => ({ requireUser: async () => sitzung.user, requirePermission: async () => sitzung.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (ziel: string) => { throw new Error(`REDIRECT ${ziel}`); } }));

const lauf = Date.now().toString(36);
const stadt = "Herne";
const hallenIds: string[] = [];
let n = 0;

async function halle(over: Partial<typeof venues.$inferInsert> = {}, preise: [number, number][] = [[60, 8000], [90, 11000]]) {
  const [v] = await db.insert(venues).values({ name: `E2E Assistent ${lauf} ${++n}`, city: stadt, address: "Hallenweg 1", isPartner: true, active: true, courtCount: 2, ...over }).returning();
  hallenIds.push(v.id);
  for (const [durationMin, priceCents] of preise) await db.insert(priceRules).values({ venueId: v.id, durationMin, priceCents, costCents: priceCents, validFrom: "2020-01-01" });
  return v;
}

async function veranstalter() {
  const o = await makeUser("assorg");
  const admin = await makeUser("assadm", "admin");
  await setOrganizer(admin.id, o.id, true);
  sitzung.user = o;
  return o;
}

const tag = (tage: number) => new Date(Date.now() + tage * 86_400_000).toISOString().slice(0, 10);
function formular(over: Record<string, string> = {}) {
  const f = new FormData();
  const werte = { maxTeams: "8", matchMinutes: "15", gapMinutes: "5", city: stadt, venueText: "", dauer: "120", datum: tag(20), uhrzeit: "10:00", name: `Assistent-Cup ${lauf}`, registrationDeadline: "", public: "", venueId: "", ...over };
  for (const [k, v] of Object.entries(werte)) f.set(k, v);
  return f;
}
const anlegen = async (f: FormData) => {
  try {
    return { antwort: await turnierAusAssistentAction(undefined, f), ziel: null };
  } catch (e) {
    const ziel = /^REDIRECT (.+)$/.exec((e as Error).message)?.[1];
    if (!ziel) throw e;
    return { antwort: undefined, ziel };
  }
};
const turnier = async (ziel: string) => (await db.select().from(tournaments).where(eq(tournaments.id, ziel.split("/").pop()!)))[0];

beforeEach(async () => {
  await setSetting(null, "turnier_assistent_enabled", true);
  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", false);
});
afterEach(() => {
  sitzung.user = null;
});
afterAll(async () => {
  await setSetting(null, "turnier_assistent_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await setSetting(null, "card_payments_enabled", false);
  await cleanup(); // Turniere und Nutzer zuerst, dann die eigenen Hallen samt Preisregeln
  for (const id of hallenIds) {
    await db.delete(priceRules).where(eq(priceRules.venueId, id));
    await db.delete(venues).where(eq(venues.id, id));
  }
});

describe("Turnier-Assistent: Hallenliste", () => {
  it("liefert nur sichtbare Hallen mit eigenem Preis und zwei Plätzen, mit dem jüngsten gültigen Preis", async () => {
    const gut = await halle();
    await db.insert(priceRules).values({ venueId: gut.id, durationMin: 60, priceCents: 9000, costCents: 9000, validFrom: "2021-01-01" });
    await db.insert(priceRules).values({ venueId: gut.id, durationMin: 60, priceCents: 99000, costCents: 99000, validFrom: "2999-01-01" }); // gilt noch nicht
    const ohnePreis = await halle({}, []);
    const einPlatz = await halle({ courtCount: 1 });
    const inaktiv = await halle({ active: false });
    const wartet = await halle({ approvalStatus: "requested", active: false });
    const keinPartner = await halle({ isPartner: false });

    const { hallen, ausgeblendet } = await hallenFuerAssistent();
    const eigene = hallen.filter((h) => hallenIds.includes(h.id));
    expect(eigene.map((h) => h.id)).toEqual([gut.id]);
    expect(eigene[0]).toMatchObject({ price60Cents: 9000, price90Cents: 11000, courts: 2 });
    const namen = ausgeblendet.map((a) => a.name);
    expect(namen).toContain(ohnePreis.name);
    expect(namen).toContain(einPlatz.name);
    for (const v of [inaktiv, wartet, keinPartner]) expect(namen).not.toContain(v.name); // gar nicht erst Teil der Auswahl
  });
});

describe("Turnier-Assistent: Anlegen, der Preis kommt nur vom Server", () => {
  it("ein mitgeschickter Preis hat keine Wirkung", async () => {
    await veranstalter();
    const v = await halle();
    const f = formular({ venueId: v.id });
    f.set("hourlyRent", "1");
    f.set("hourlyCents", "1");
    f.set("totalCents", "1");
    f.set("durationHours", "0,5");
    const { ziel, antwort } = await anlegen(f);
    expect(antwort).toBeUndefined();
    const t = await turnier(ziel!);
    expect(t).toMatchObject({ venueId: v.id, city: stadt, hourlyCents: 8000, totalCents: 16000, durationMin: 120 });
  });

  it("lehnt eine nicht wählbare Halle ab und legt nichts an", async () => {
    const o = await veranstalter();
    for (const v of [await halle({ active: false }), await halle({ approvalStatus: "rejected", active: false }), await halle({ isPartner: false }), await halle({}, []), await halle({ courtCount: 1 })]) {
      const { antwort, ziel } = await anlegen(formular({ venueId: v.id }));
      expect(ziel).toBeNull();
      expect(antwort?.fieldErrors).toHaveProperty("venueId");
    }
    expect((await anlegen(formular({ venueId: "kein-uuid" }))).antwort?.fieldErrors).toHaveProperty("venueId");
    expect(await db.select().from(tournaments).where(eq(tournaments.organizerId, o.id))).toHaveLength(0);
  });

  it("Zahlungen AUS: kostenlos, auch mit Partnerhalle", async () => {
    await veranstalter();
    await setSetting(null, "payments_enabled", false);
    const v = await halle();
    const t = await turnier((await anlegen(formular({ venueId: v.id }))).ziel!);
    expect(t).toMatchObject({ venueId: v.id, hourlyCents: 0, totalCents: 0 });
  });

  it("eigene Halle bei Kartenzahlung: ohne Hallenkosten statt Ablehnung am Ende", async () => {
    await veranstalter();
    await setSetting(null, "card_payments_enabled", true);
    const f = formular({ venueId: "eigen", venueText: "Sporthalle, Weg 2" });
    f.set("hourlyRent", "500");
    const t = await turnier((await anlegen(f)).ziel!);
    expect(t).toMatchObject({ venueId: null, venueText: "Sporthalle, Weg 2", hourlyCents: 0, totalCents: 0 });
  });

  it("eigene Halle ohne Kartenzahlung: es gilt der Standardpreis, ein mitgeschickter Preis nicht", async () => {
    await veranstalter();
    const standard = await priceFor(db, null, 60);
    const f = formular({ venueId: "eigen", venueText: "Sporthalle, Weg 2" });
    f.set("hourlyRent", "1");
    const t = await turnier((await anlegen(f)).ziel!);
    expect(standard, "die Datenbank hat einen Standardpreis").toBeTruthy();
    expect(t).toMatchObject({ venueId: null, hourlyCents: standard!.priceCents, totalCents: standard!.priceCents * 2 });
  });

  it("ohne Veranstalter-Recht entsteht nichts, auch bei ausgeschalteter Seite", async () => {
    const v = await halle();
    sitzung.user = await makeUser("asspl");
    const { antwort, ziel } = await anlegen(formular({ venueId: v.id }));
    expect(ziel).toBeNull();
    expect(antwort?.error).toBeTruthy();
    await setSetting(null, "turnier_assistent_enabled", false);
    await veranstalter();
    expect((await anlegen(formular({ venueId: v.id }))).antwort?.error).toContain("ausgeschaltet");
  });
});
