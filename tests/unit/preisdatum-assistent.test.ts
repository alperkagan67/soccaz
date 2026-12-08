import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

// Der Turnier-Assistent zeigt Hallenpreise: er muss denselben Stichtag nehmen wie priceFor (Kalendertag in Europe/Berlin).
const abfragen = vi.hoisted(() => ({ bedingungen: [] as unknown[] }));
vi.mock("@/db", () => ({
  db: {
    select: () => {
      const kette = {
        from: () => kette,
        where: (b: unknown) => (abfragen.bedingungen.push(b), kette),
        // 1. Abfrage: Hallen (eine genügt, damit die Preisabfrage läuft); 2. Abfrage: Preisregeln
        orderBy: async () => (abfragen.bedingungen.length === 1 ? [{ id: "00000000-0000-4000-8000-000000000001", name: "H", city: "Essen", address: "A", courts: 1 }] : []),
      };
      return kette;
    },
  },
}));
const { hallenFuerAssistent } = await import("@/server/turnier-assistent");

async function stichtag(jetzt: string): Promise<unknown> {
  abfragen.bedingungen.length = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(jetzt));
  await hallenFuerAssistent();
  return new PgDialect().sqlToQuery(abfragen.bedingungen[1] as SQL).params.find((p) => typeof p === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p));
}

const vorher = process.env.TZ;
afterAll(() => {
  vi.useRealTimers();
  if (vorher === undefined) delete process.env.TZ;
  else process.env.TZ = vorher;
});

describe.each([
  ["UTC", 0],
  ["Europe/Berlin", -60],
])("Assistent: Preis-Stichtag = Berliner Kalendertag (Prozess-Zeitzone %s)", (zone, januarVersatz) => {
  it.each([
    ["2026-12-07T22:30:00Z", "2026-12-07"], // 23:30 Winterzeit
    ["2026-12-07T23:30:00Z", "2026-12-08"], // 00:30 Winterzeit
    ["2026-07-14T23:30:00Z", "2026-07-15"], // 01:30 Sommerzeit
    ["2026-03-28T23:30:00Z", "2026-03-29"], // Nacht der Umstellung auf Sommerzeit
    ["2026-10-24T22:30:00Z", "2026-10-25"], // Nacht der Umstellung auf Winterzeit
  ])("%s → %s", async (jetzt, tag) => {
    process.env.TZ = zone;
    expect(new Date("2026-01-15T12:00:00Z").getTimezoneOffset(), "Prozess-Zeitzone greift").toBe(januarVersatz);
    expect(await stichtag(jetzt)).toBe(tag);
  });
});
