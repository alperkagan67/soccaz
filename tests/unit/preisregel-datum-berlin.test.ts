import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
const { priceFor } = await import("@/server/pricing");

/** Welchen Tag vergleicht priceFor mit price_rules.valid_from? Die Abfrage wird abgefangen, nichts geht an eine Datenbank. */
async function stichtag(on: Date): Promise<unknown> {
  let bedingung: SQL | undefined;
  const kette = {
    from: () => kette,
    where: (b: SQL) => ((bedingung = b), kette),
    orderBy: () => kette,
    limit: async () => [],
  };
  await priceFor({ select: () => kette } as unknown as Parameters<typeof priceFor>[0], null, 60, on);
  return new PgDialect().sqlToQuery(bedingung!).params.find((p) => typeof p === "string" && /^\d{4}-\d{2}-\d{2}/.test(p));
}

// [Zeitpunkt in UTC, Berliner Uhrzeit, Berliner Kalendertag]
const FAELLE: [string, string, string][] = [
  ["2026-12-07T22:30:00Z", "Winterzeit 23:30", "2026-12-07"],
  ["2026-12-07T23:30:00Z", "Winterzeit 00:30", "2026-12-08"],
  ["2026-12-08T00:30:00Z", "Winterzeit 01:30", "2026-12-08"],
  ["2026-07-14T21:30:00Z", "Sommerzeit 23:30", "2026-07-14"],
  ["2026-07-14T22:30:00Z", "Sommerzeit 00:30", "2026-07-15"],
  ["2026-07-14T23:30:00Z", "Sommerzeit 01:30", "2026-07-15"],
  ["2026-03-28T22:30:00Z", "vor der Umstellung auf Sommerzeit 23:30", "2026-03-28"],
  ["2026-03-28T23:30:00Z", "Nacht der Umstellung auf Sommerzeit 00:30", "2026-03-29"],
  ["2026-03-29T00:30:00Z", "Nacht der Umstellung auf Sommerzeit 01:30", "2026-03-29"],
  ["2026-03-29T21:30:00Z", "Abend nach der Umstellung 23:30", "2026-03-29"],
  ["2026-03-29T22:30:00Z", "Folgenacht 00:30", "2026-03-30"],
  ["2026-10-24T21:30:00Z", "vor der Umstellung auf Winterzeit 23:30", "2026-10-24"],
  ["2026-10-24T22:30:00Z", "Nacht der Umstellung auf Winterzeit 00:30", "2026-10-25"],
  ["2026-10-24T23:30:00Z", "Nacht der Umstellung auf Winterzeit 01:30", "2026-10-25"],
  ["2026-10-25T22:30:00Z", "Abend nach der Umstellung 23:30", "2026-10-25"],
  ["2026-10-25T23:30:00Z", "Folgenacht 00:30", "2026-10-26"],
  ["2026-12-31T23:30:00Z", "Jahreswechsel 00:30", "2027-01-01"],
];

const vorher = process.env.TZ;
afterAll(() => {
  if (vorher === undefined) delete process.env.TZ;
  else process.env.TZ = vorher;
});

describe.each([
  ["UTC", 0],
  ["Europe/Berlin", -60],
])("Preisregel-Datum = Berliner Kalendertag (Prozess-Zeitzone %s)", (zone, januarVersatz) => {
  it.each(FAELLE)("%s (%s) → %s", async (utc, _wann, tag) => {
    process.env.TZ = zone;
    expect(new Date("2026-01-15T12:00:00Z").getTimezoneOffset(), "Prozess-Zeitzone greift").toBe(januarVersatz);
    expect(await stichtag(new Date(utc))).toBe(tag);
  });
});
