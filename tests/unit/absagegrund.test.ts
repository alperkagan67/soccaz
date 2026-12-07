import { describe, expect, it } from "vitest";
import { absagegrundFuer, SATZ_ANTEIL_ZURUECK, SATZ_NICHTS_ABGEBUCHT } from "@/lib/absagegrund";
import { CANCEL_REASON } from "@/server/payments/substitute";
import { RUECKBUCHUNG_ZUSATZ_DE } from "@/lib/rueckbuchung-zusatz";
import { schreibweisen } from "@/server/payments/charge-notify";
import { graceText } from "@/lib/grace";

describe("absagegrundFuer: der Absagesatz je Betrachter", () => {
  it("wer gezahlt hat, liest den Grund unverändert (auch mit Rückbuchungs-Zusatz)", () => {
    expect(absagegrundFuer(CANCEL_REASON, true)).toBe(CANCEL_REASON);
    expect(CANCEL_REASON).toContain(SATZ_ANTEIL_ZURUECK);
  });
  it("wer nie gezahlt hat (Wartende, Nicht-Zahler, Gäste), liest 'Bei dir wurde nichts abgebucht.' und nichts über Erstattung", () => {
    const t = absagegrundFuer(CANCEL_REASON, false);
    expect(t).toContain(SATZ_NICHTS_ABGEBUCHT);
    expect(t).not.toContain("Anteil zurück");
    expect(t).not.toContain(RUECKBUCHUNG_ZUSATZ_DE);
    expect(t.startsWith("Zur Frist ist die Zahlung nicht für alle Plätze zustande gekommen.")).toBe(true);
  });
  it("ein Grund ohne diesen Satz bleibt für alle gleich", () => {
    expect(absagegrundFuer("Die Halle ist nicht verfügbar.", false)).toBe("Die Halle ist nicht verfügbar.");
  });
});

describe("schreibweisen: Frist heute oder an einem anderen Tag", () => {
  it("liefert beide Schreibweisen der Frist", () => {
    const frist = new Date("2026-12-12T17:00:00Z");
    const heute = graceText(frist, frist);
    const spaeter = graceText(frist, new Date("2026-12-01T00:00:00Z"));
    expect(heute).not.toBe(spaeter);
    const a = schreibweisen(`Du hast ${spaeter} Zeit.`, frist);
    expect(a).toContain(`Du hast ${heute} Zeit.`);
    expect(a).toContain(`Du hast ${spaeter} Zeit.`);
  });
});
