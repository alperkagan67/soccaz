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

describe("Erstattungssatz und Betrag je Rolle", () => {
  const ohneUmbruch = (s: string) => s.split(String.fromCharCode(160)).join(" "); // formatEuro nutzt ein geschütztes Leerzeichen
  it("Zahler: bisheriger Grund unverändert, dazu Betrag und 'dieselbe Karte'", () => {
    const t = ohneUmbruch(absagegrundFuer(CANCEL_REASON, true, { cents: 546, uebernommen: false }));
    expect(t).toBe(`${CANCEL_REASON.replace(` ${RUECKBUCHUNG_ZUSATZ_DE}`, "")} Du hast 5,46 € gezahlt. Das Geld geht auf dieselbe Karte zurück. ${RUECKBUCHUNG_ZUSATZ_DE}`);
    expect(t.split(RUECKBUCHUNG_ZUSATZ_DE), "Zusatz genau einmal").toHaveLength(2);
  });
  it("Zahler bei einem Grund ohne Zusatz (Absage durch Menschen): der Zusatz steht trotzdem beim Erstattungssatz", () => {
    expect(absagegrundFuer("Die Halle ist nicht verfügbar.", true, { cents: 600, uebernommen: false }).endsWith(`Das Geld geht auf dieselbe Karte zurück. ${RUECKBUCHUNG_ZUSATZ_DE}`)).toBe(true);
  });
  it("Platzinhaber nach Übernahme (nichts selbst gezahlt): eigener Satz ohne Namen, nichts von 'Alle bekommen' und kein Zusatz", () => {
    const t = absagegrundFuer(CANCEL_REASON, true, { cents: 0, uebernommen: true });
    expect(t).toContain("Dein Anteil wurde übernommen. Der Betrag geht an die Person zurück, die ihn bezahlt hat.");
    expect(t).not.toContain(SATZ_ANTEIL_ZURUECK);
    expect(t).not.toContain(RUECKBUCHUNG_ZUSATZ_DE);
    expect(t).not.toContain("dieselbe Karte");
  });
  it("Platzinhaber nach Übernahme bei einem Grund ohne den Anteil-Satz: Satz wird angehängt", () => {
    expect(absagegrundFuer("Die Halle ist nicht verfügbar.", true, { cents: 0, uebernommen: true })).toBe("Die Halle ist nicht verfügbar. Dein Anteil wurde übernommen. Der Betrag geht an die Person zurück, die ihn bezahlt hat.");
  });
  it("wer auch selbst gezahlt hat (z. B. Übernehmer eines anderen Platzes), ist Zahler", () => {
    expect(ohneUmbruch(absagegrundFuer(CANCEL_REASON, true, { cents: 1092, uebernommen: true }))).toContain("Du hast 10,92 € gezahlt.");
  });
  it("Nicht-Zahler: wie bisher, kein Betrag und keine Karte", () => {
    const t = absagegrundFuer(CANCEL_REASON, false, { cents: 0, uebernommen: false });
    expect(t).toContain(SATZ_NICHTS_ABGEBUCHT);
    expect(t).not.toMatch(/dieselbe Karte|gezahlt\./);
  });
});

describe("Satzgrenze nach einem frei eingegebenen Grund", () => {
  it.each([
    ["Zahler", true, { cents: 600, uebernommen: false }, "Du hast"],
    ["Platzinhaber nach Übernahme", true, { cents: 0, uebernommen: true }, "Dein Anteil wurde übernommen."],
  ] as const)("%s: ohne Satzzeichen wird ein Punkt ergänzt, vorhandene bleiben", (_rolle, gezahlt, lage, beginn) => {
    expect(absagegrundFuer("Halle gesperrt", gezahlt, lage).startsWith(`Halle gesperrt. ${beginn}`)).toBe(true);
    expect(absagegrundFuer("Halle gesperrt  ", gezahlt, lage).startsWith(`Halle gesperrt. ${beginn}`)).toBe(true);
    for (const zeichen of [".", "!", "?"]) expect(absagegrundFuer(`Halle gesperrt${zeichen}`, gezahlt, lage).startsWith(`Halle gesperrt${zeichen} ${beginn}`)).toBe(true);
  });
});
