import { describe, expect, it, vi } from "vitest";

// Backlog 267: Monate in Finanzen und Export sind Berliner Kalendermonate. Reine Funktionen, die Datenbank wird nicht gebraucht.
vi.mock("@/db", () => ({ db: {} }));

import { currentMonth, monthPeriod } from "@/server/finance";

const range = (month: string) => {
  const p = monthPeriod(month)!;
  return [p.from.toISOString(), p.to.toISOString()];
};

describe("Monatsgrenzen Europe/Berlin", () => {
  it("Winterzeit: der Monat beginnt um 23:00 UTC am Vortag", () => {
    expect(range("2026-11")).toEqual(["2026-10-31T23:00:00.000Z", "2026-11-30T23:00:00.000Z"]);
    expect(range("2026-12")).toEqual(["2026-11-30T23:00:00.000Z", "2026-12-31T23:00:00.000Z"]);
  });

  it("Monate mit Zeitumstellung: Anfang und Ende haben verschiedene Abstände zu UTC", () => {
    expect(range("2026-03")).toEqual(["2026-02-28T23:00:00.000Z", "2026-03-31T22:00:00.000Z"]);
    expect(range("2026-10")).toEqual(["2026-09-30T22:00:00.000Z", "2026-10-31T23:00:00.000Z"]);
  });

  it("der aktuelle Monat folgt der Berliner Uhr", () => {
    expect(currentMonth(new Date("2026-11-30T22:59:59Z"))).toBe("2026-11");
    expect(currentMonth(new Date("2026-11-30T23:00:00Z"))).toBe("2026-12");
    expect(currentMonth(new Date("2026-06-30T21:59:59Z"))).toBe("2026-06");
    expect(currentMonth(new Date("2026-06-30T22:00:00Z"))).toBe("2026-07");
    expect(currentMonth(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01");
  });

  it("ungültige oder nicht darstellbare Angaben ergeben null, kein halber Zeitraum", () => {
    for (const bad of ["2026-13", "2026-00", "abc", "", "0000-01", "9999-12"]) expect(monthPeriod(bad), bad).toBeNull();
  });
});
