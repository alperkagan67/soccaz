import { describe, expect, it } from "vitest";
import { ABGLEICH_TEXT, zahlstandHinweis } from "@/lib/zahlstand";

const jetzt = new Date("2026-12-10T18:00:00Z");
const spaeter = new Date("2026-12-10T20:00:00Z");
const frueher = new Date("2026-12-10T16:00:00Z");

describe("Zahlstand ungeklärt: Hinweis je Eintrag", () => {
  it("vor dem Anstoß: der Job fragt weiter, es wird nichts abgesagt oder erstattet", () => {
    const t = zahlstandHinweis(spaeter, jetzt);
    expect(t).toContain("fragt weiter automatisch nach");
    expect(t).toContain("nichts abgesagt oder erstattet");
  });
  it("ab dem Anstoß: nichts läuft mehr von selbst, der Admin muss handeln", () => {
    for (const anstoss of [frueher, jetzt]) {
      const t = zahlstandHinweis(anstoss, jetzt);
      expect(t).toContain("Wird nicht mehr automatisch geprüft.");
      expect(t).toContain("erneut abfragen");
    }
  });
  it("ab dem Anstoß und geklärt 'nicht bezahlt': Kennzeichen, dass der Admin entscheidet; sonst nicht", () => {
    for (const e of ["go", "open"] as const) expect(zahlstandHinweis(frueher, jetzt, e)).toBe("Stand geklärt: nicht bezahlt – Admin entscheidet.");
    for (const e of ["unknown", "skip", "abweichung"] as const) expect(zahlstandHinweis(frueher, jetzt, e)).toContain("erneut abfragen");
    expect(zahlstandHinweis(spaeter, jetzt, "open")).toContain("fragt weiter automatisch nach");
  });
  it("jedes Abgleich-Ergebnis hat einen Satz; keiner verspricht Abbuchung oder Erstattung", () => {
    expect(Object.keys(ABGLEICH_TEXT).sort()).toEqual(["abweichung", "booked", "go", "open", "skip", "unknown"]);
    for (const t of Object.values(ABGLEICH_TEXT)) expect(t).not.toMatch(/wird (abgebucht|erstattet)/);
  });
});
