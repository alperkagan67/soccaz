import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ABORT_BEFORE_START_HOURS } from "@/lib/deadlines";
import { HILFE_DE, HILFE_EN, type HilfeTexte } from "@/lib/hilfe-texte";
import { CONFIRM_WINDOW_HOURS, REMINDER_AFTER_HOURS } from "@/lib/result-rules";

// Rest aus dem Review zu 746: Fristzahlen aus der Konstante, die im Code auch wirklich gilt; sichtbarer Wortlaut bei heutigen Werten gleich.
const hilfe = readFileSync("src/lib/hilfe-texte.ts", "utf8");
const jobs = readFileSync("src/server/scheduled.ts", "utf8");
const antwort = (t: HilfeTexte) => JSON.stringify(t.gruppen.flatMap((g) => g.fragen).find((f) => f.id === "ergebnis"));

describe("Hilfe: bis ein Ergebnis gilt (CONFIRM_WINDOW_HOURS)", () => {
  it("die Zahl kommt aus der Konstante, nicht aus dem Text", () => {
    expect(hilfe).toContain("gilt das Ergebnis nach ${CONFIRM_WINDOW_HOURS} Stunden.");
    expect(hilfe).toContain("the result stands after ${CONFIRM_WINDOW_HOURS} hours.");
    expect(hilfe).not.toMatch(/Ergebnis nach [0-9]+ Stunden|stands after [0-9]+ hours/);
  });
  it("Wortlaut unverändert", () => {
    expect(CONFIRM_WINDOW_HOURS).toBe(48);
    expect(antwort(HILFE_DE)).toContain("Kommt keine Antwort, gilt das Ergebnis nach 48 Stunden.");
    expect(antwort(HILFE_EN)).toContain("If there is no answer, the result stands after 48 hours.");
  });
});

describe("Jobs: Absagegrund und verfallene Zahlung", () => {
  it("Absage bei kurzem Vorlauf nennt ABORT_BEFORE_START_HOURS", () => {
    expect(ABORT_BEFORE_START_HOURS).toBe(1);
    expect(jobs).toContain('${ABORT_BEFORE_START_HOURS === 1 ? "Eine Stunde" : `${ABORT_BEFORE_START_HOURS} Stunden`} vor Anstoß war das Spiel nicht vollständig');
    expect(jobs).not.toContain('"Eine Stunde vor Anstoß war');
  });
  it("verfallene Zahlung: Grenze und Grund aus derselben Konstante (24)", () => {
    expect(jobs).toContain("const STALE_PAYMENT_HOURS = 24;");
    expect(jobs).toContain("now.getTime() - STALE_PAYMENT_HOURS * 3_600_000");
    expect(jobs).toContain("`Nicht abgeschlossen (${STALE_PAYMENT_HOURS} Stunden)`");
    expect(jobs).not.toMatch(/Nicht abgeschlossen \([0-9]+ Stunden\)/);
  });
});

describe("Erinnerung an die Ergebnis-Bestätigung (REMINDER_AFTER_HOURS)", () => {
  it("die Grenze kommt aus der Konstante (24); der gespeicherte Marker bleibt", () => {
    expect(REMINDER_AFTER_HOURS).toBe(24);
    const job = jobs.slice(jobs.indexOf("export async function sendResultReminders"));
    expect(job).toContain("const cutoff = new Date(now.getTime() - REMINDER_AFTER_HOURS * 3_600_000);");
    expect(job).toContain('kind: "result-24h"');
    // nur dieser Job: an anderen Stellen der Datei sind 24 Stunden eine andere Frist
    const rumpf = job.slice(0, job.indexOf("export async function", 10));
    expect(rumpf).not.toContain("24 * 3_600_000");
  });
});

describe("Nachtrag: Ergebnis-Mitteilung und Absage ohne Hallenzusage", () => {
  const ergebnis = readFileSync("src/server/results.ts", "utf8");
  it("Ergebnis-Mitteilung nennt CONFIRM_WINDOW_HOURS (48)", () => {
    expect(ergebnis).toContain("Ohne Antwort gilt es nach ${CONFIRM_WINDOW_HOURS} Stunden automatisch.");
    expect(ergebnis).not.toMatch(/gilt es nach [0-9]+ Stunden/);
  });
  it("Absage ohne Hallenzusage: Einzahl und Mehrzahl nach ABORT_BEFORE_START_HOURS", () => {
    expect(jobs).toContain('`Bis ${ABORT_BEFORE_START_HOURS} ${ABORT_BEFORE_START_HOURS === 1 ? "Stunde" : "Stunden"} vor Anstoß hat keine Halle zugesagt.');
    const festeZahl = /Bis [0-9]+ Stunden? vor Anstoß hat keine Halle/;
    expect(jobs).not.toMatch(festeZahl);
    // Gegenprobe: eine fest eingetragene Zahl schlägt an
    expect("`Bis 1 Stunde vor Anstoß hat keine Halle zugesagt.`").toMatch(festeZahl);
    expect("`Bis 2 Stunden vor Anstoß hat keine Halle zugesagt.`").toMatch(festeZahl);
  });
});
