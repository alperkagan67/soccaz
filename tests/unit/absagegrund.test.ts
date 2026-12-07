import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { absagegrundFuer, SATZ_ANTEIL_ZURUECK, SATZ_NICHTS_ABGEBUCHT } from "@/lib/absagegrund";
import { CANCEL_REASON } from "@/server/payments/substitute";
import { RUECKBUCHUNG_ZUSATZ_DE } from "@/lib/rueckbuchung-zusatz";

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

describe("Mitteilung bei Abbuchungsfehler: neuer Versuch", () => {
  const q = readFileSync("src/server/payments/charge-notify.ts", "utf8").replace(/\r\n/g, "\n");
  it("kein Dedupe mehr: ein neuer Versuch (currentAttempt > 1) bekommt einen eigenen Text für Spieler und Captain", () => {
    expect(q).not.toContain("schonGemeldet");
    expect(q).toContain("(row.currentAttempt ?? 1) > 1");
    expect(q).toContain("Auch der neue Versuch hat nicht geklappt:");
    expect(q).toContain("Du hast weiter ${graceText(grace)} Zeit.");
    expect(q).toContain("body: neuerVersuch ? victimNeu :");
    expect(q).toContain("body: neuerVersuch ? captainNeu :");
  });
});
