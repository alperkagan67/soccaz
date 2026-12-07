import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANMELDESCHLUSS_VORLAUF_TAGE } from "@/lib/anmeldeschluss";
import { ABORT_BEFORE_START_HOURS, FIX_DEADLINE_HOURS } from "@/lib/deadlines";
import { MIN_LEAD_MS } from "@/lib/matchmaking";
import { CONFIRM_WINDOW_HOURS } from "@/lib/result-rules";
import { INVITE_VALID_DAYS } from "@/server/venue-access-rules";

// Backlog 746d: wie 746a; Fristzahlen aus der Konstante, sichtbarer Wortlaut gleich.
const STELLEN: [datei: string, satz: string][] = [
  ["src/server/scheduled.ts", "Zur Frist ${FIX_DEADLINE_HOURS} Stunden vor Anstoß hat keine Halle"],
  ["src/server/scheduled.ts", "Bis ${ABORT_BEFORE_START_HOURS} Stunde vor Anstoß hat keine Halle"],
  ["src/server/scheduled.ts", "Zur Frist ${FIX_DEADLINE_HOURS} Stunden vor Anstoß war das Spiel"],
  ["src/server/scheduled.ts", "Nach ${CONFIRM_WINDOW_HOURS} Stunden gilt es automatisch"],
  ["src/server/scheduling.ts", "mindestens ${MIN_LEAD_MS / 3_600_000} Stunden in der Zukunft"],
  ["src/lib/suche-assistent.ts", "mindestens ${MIN_LEAD_MS / 3_600_000} Stunden im Voraus liegen"],
  ["src/app/admin/hallen/page.tsx", "(gilt ${INVITE_VALID_DAYS} Tage)"],
  ["src/app/app/turniere/neu/TurnierAssistent.tsx", "Vorschlag: ${ANMELDESCHLUSS_VORLAUF_TAGE} Tage vor Beginn"],
  ["src/app/app/turniere/neu/TurnierAssistent.tsx", "Vorschlag von ${ANMELDESCHLUSS_VORLAUF_TAGE} Tagen davor"],
];

describe("Fristzahlen aus den Konstanten (746d)", () => {
  it.each(STELLEN)("%s: %s", (datei, satz) => {
    const quelle = readFileSync(datei, "utf8");
    const [vor, nach] = satz.split(/\$\{[^}]+\}/);
    const sicher = (s: string) => s.replace(/[()]/g, (c) => String.fromCharCode(92) + c);
    const mitZahl = new RegExp(`${sicher(vor)}[0-9]+${sicher(nach)}`);
    expect(quelle).toContain(satz);
    expect(quelle).not.toMatch(mitZahl);
    // Gegenprobe: eine fest eingetragene Zahl schlägt an
    expect(quelle.replace(satz, `${vor}48${nach}`)).toMatch(mitZahl);
  });
  it("die Zahlen im sichtbaren Wortlaut sind unverändert", () => {
    expect([FIX_DEADLINE_HOURS, ABORT_BEFORE_START_HOURS, CONFIRM_WINDOW_HOURS, MIN_LEAD_MS / 3_600_000, INVITE_VALID_DAYS, ANMELDESCHLUSS_VORLAUF_TAGE]).toEqual([48, 1, 48, 24, 14, 4]);
  });
});
