import { beforeEach, describe, expect, it, vi } from "vitest";
import { toBerlinInputValue } from "@/lib/time";

// Lese-Aktion für den Hinweis bei der Zeitwahl (Vertrag 011 AC-12, Option A): nur für angemeldete Konten, begrenzt, streng geprüft, ohne Personendaten. Die Hallenabfrage selbst ist Attrappe.
const stand = vi.hoisted(() => ({ user: null as null | { id: string; bannedAt: Date | null }, art: "frei" as string, naechste: null as Date | null, aufrufe: [] as unknown[][], gesperrt: false }));
vi.mock("@/server/turnier-only", () => ({
  assertBereichOffen: async () => {
    if (stand.gesperrt) throw new Error("Kommt bald");
  },
}));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => stand.user }));
vi.mock("@/server/venue-availability", () => ({
  MAX_KANDIDATEN: 200,
  zeitInStadt: async (...a: unknown[]) => {
    stand.aufrufe.push(a);
    return { art: stand.art, naechste: stand.naechste };
  },
}));

const { zeitHinweisAction } = await import("@/server/zeitwahl-actions");
const ZEIT = toBerlinInputValue(new Date(Date.now() + 10 * 86_400_000)); // in zehn Tagen
let konto = 0;
const neuesKonto = () => (stand.user = { id: `u${++konto}`, bannedAt: null });

beforeEach(() => Object.assign(stand, { user: null, art: "frei", naechste: null, aufrufe: [], gesperrt: false }));

describe("zeitHinweisAction", () => {
  it("Gast und gesperrtes Konto: nur die Aufforderung zur Anmeldung, keine Abfrage", async () => {
    expect(await zeitHinweisAction("Essen", ZEIT, 60)).toEqual({ fehler: "Bitte melde dich an." });
    stand.user = { id: "x", bannedAt: new Date() };
    expect(await zeitHinweisAction("Essen", ZEIT, 60)).toEqual({ fehler: "Bitte melde dich an." });
    expect(stand.aufrufe).toHaveLength(0);
  });

  it("TURNIER_ONLY (Spielsuche und Lobby gesperrt): die Aktion wirft vor jeder Abfrage", async () => {
    neuesKonto();
    stand.gesperrt = true;
    await expect(zeitHinweisAction("Essen", ZEIT, 60)).rejects.toThrow("Kommt bald");
    expect(stand.aufrufe).toHaveLength(0);
  });

  it("ungültige Eingaben: Fehler statt Wurf, keine Abfrage (Stadt außerhalb der Liste, Datum, Dauer)", async () => {
    neuesKonto();
    for (const [stadt, zeit, dauer] of [["Berlin", ZEIT, 60], ["Essen", "kein Datum", 60], ["Essen", ZEIT, 0], ["Essen", ZEIT, 99999], ["Essen", ZEIT, 1.5]] as const) {
      expect(await zeitHinweisAction(stadt, zeit, dauer), `${stadt} ${zeit} ${dauer}`).toHaveProperty("fehler");
    }
    expect(stand.aufrufe).toHaveLength(0);
  });

  it("Zeit in der Vergangenheit oder mehr als ein Jahr voraus: Fehler, keine Abfrage", async () => {
    neuesKonto();
    expect(await zeitHinweisAction("Essen", toBerlinInputValue(new Date(Date.now() - 2 * 86_400_000)), 60)).toEqual({ fehler: "Diese Zeit liegt in der Vergangenheit." });
    expect(await zeitHinweisAction("Essen", toBerlinInputValue(new Date(Date.now() + 400 * 86_400_000)), 60)).toEqual({ fehler: "Bitte wähle eine Zeit innerhalb des nächsten Jahres." });
    expect(await zeitHinweisAction("Essen", toBerlinInputValue(new Date(Date.now() + 360 * 86_400_000)), 60)).not.toHaveProperty("fehler");
    expect(stand.aufrufe).toHaveLength(1);
  });

  it("Auswahlfeld der Lobby: ohne Angabe keine Kandidaten; erlaubte Werte gehen als Kandidaten durch, Ungültiges fällt weg, höchstens 200 gelesen", async () => {
    neuesKonto();
    await zeitHinweisAction("Essen", ZEIT, 60);
    expect((stand.aufrufe[0][3] as { kandidaten?: Date[] }).kandidaten).toBeUndefined();
    const lokal = (tage: number, stunden = 0) => toBerlinInputValue(new Date(Date.now() + tage * 86_400_000 + stunden * 3_600_000));
    await zeitHinweisAction("Essen", ZEIT, 60, [lokal(10, 2), "kein Datum", lokal(10, 1), 5 as unknown as string]);
    const kand = (stand.aufrufe[1][3] as { kandidaten: Date[] }).kandidaten;
    expect(kand).toHaveLength(2);
    expect(kand[0].getTime()).toBeLessThan(kand[1].getTime()); // aufsteigend
    await zeitHinweisAction("Essen", ZEIT, 60, Array.from({ length: 500 }, () => lokal(10)));
    expect((stand.aufrufe[2][3] as { kandidaten: Date[] }).kandidaten).toHaveLength(200);
  });

  it("Kandidaten des Clients sind begrenzt: nichts in der Vergangenheit, nichts jenseits eines Jahres (Jahr 9999), nichts später als 30 Tage nach dem ersten", async () => {
    neuesKonto();
    const lokal = (tage: number) => toBerlinInputValue(new Date(Date.now() + tage * 86_400_000));
    await zeitHinweisAction("Essen", ZEIT, 60, [lokal(-3), lokal(5), lokal(34), lokal(36), lokal(300), lokal(400), "9999-12-31T23:59"]);
    const kand = (stand.aufrufe[0][3] as { kandidaten: Date[] }).kandidaten.map((d) => Math.round((d.getTime() - Date.now()) / 86_400_000));
    expect(kand).toEqual([5, 34]); // Vergangenheit, +36 (mehr als 30 Tage nach dem ersten), +300, +400 und Jahr 9999 fallen weg
    await zeitHinweisAction("Essen", ZEIT, 60, ["9999-12-31T23:59", lokal(-1)]);
    expect((stand.aufrufe[1][3] as { kandidaten: Date[] }).kandidaten).toEqual([]); // nur Ungültiges: leere Liste, keine Suche ins Unendliche
  });
  it("keine Halle frei: Text mit Stadt und nächster freier Zeit, die Zeit als Eingabewert für das Feld", async () => {
    neuesKonto();
    stand.art = "keine-halle-frei";
    stand.naechste = new Date("2030-01-12T18:00:00Z"); // 19:00 Berlin
    const r = await zeitHinweisAction("Essen", ZEIT, 60);
    expect(r).toMatchObject({ art: "keine-halle-frei", naechste: "2030-01-12T19:00" });
    expect("text" in r && r.text).toMatch(/Zu dieser Zeit ist in Essen keine Halle frei\. Nächste freie Zeit: .*19:00 Uhr\./);
  });

  it("keine freie Zeit in Sicht: Text ohne Vorschlag; auf Anfrage: Hinweis; frei und keine Hallen: kein Text", async () => {
    neuesKonto();
    stand.art = "keine-halle-frei";
    expect(await zeitHinweisAction("Essen", ZEIT, 60)).toMatchObject({ naechste: null, text: expect.stringContaining("Bitte wähle einen anderen Tag.") });
    stand.art = "auf-anfrage";
    expect(await zeitHinweisAction("Essen", ZEIT, 60)).toMatchObject({ art: "auf-anfrage", text: expect.stringContaining("bestätigt sie später") });
    for (const art of ["frei", "keine-hallen"]) {
      stand.art = art;
      expect(await zeitHinweisAction("Essen", ZEIT, 60)).toEqual({ art, text: null, naechste: null });
    }
  });

  it("Vorlauf: die nächste freie Zeit wird frühestens 24 Stunden voraus gesucht", async () => {
    neuesKonto();
    const vor = Date.now();
    await zeitHinweisAction("Essen", ZEIT, 60);
    const opts = stand.aufrufe[0][3] as { ab: Date };
    expect(opts.ab.getTime() - vor).toBeGreaterThanOrEqual(24 * 3_600_000 - 1000);
  });

  it("höchstens 30 Abfragen je Konto und Minute; ein anderes Konto ist nicht betroffen", async () => {
    const k1 = neuesKonto();
    for (let i = 0; i < 30; i++) expect(await zeitHinweisAction("Essen", ZEIT, 60), `Abfrage ${i + 1}`).not.toHaveProperty("fehler");
    expect(await zeitHinweisAction("Essen", ZEIT, 60)).toEqual({ fehler: "Zu viele Abfragen. Bitte warte einen Moment." });
    expect(stand.aufrufe).toHaveLength(30);
    stand.user = { id: `${k1.id}-anders`, bannedAt: null };
    expect(await zeitHinweisAction("Essen", ZEIT, 60)).not.toHaveProperty("fehler");
  });
});
