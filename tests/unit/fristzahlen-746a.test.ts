import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIX_DEADLINE_HOURS } from "@/lib/deadlines";
import { NO_SHOW_WINDOW_DAYS } from "@/lib/fristen";
import { CONFIRM_WINDOW_HOURS } from "@/lib/result-rules";
import { MANDATE_TEXT } from "@/server/payments/card-setup";
import { assertMinLeadHalle } from "@/server/min-lead";

// Backlog 746a: Fristzahlen in Texten kommen aus der Konstante; der sichtbare Wortlaut bleibt gleich.
const STELLEN: [datei: string, satz: string][] = [
  ["src/app/lobby/[id]/uebersicht/ScoreDialog.tsx", "Antwortet er {CONFIRM_WINDOW_HOURS} Stunden nicht"],
  ["src/app/spiele/[id]/MatchClient.tsx", "Antwortet es {CONFIRM_WINDOW_HOURS} Stunden nicht"],
  ["src/app/spiele/[id]/MatchClient.tsx", "innerhalb von {NO_SHOW_WINDOW_DAYS} Tagen"],
  ["src/app/admin/einstellungen/page.tsx", "Alarm nach {FROZEN_FIRST_HOURS} Stunden"],
  ["src/server/payments/card-setup.ts", "(${FIX_DEADLINE_HOURS} Stunden vor Anstoß"],
  ["src/server/privategame.ts", "(ab ${PRIVATE_LIST_LOCK_HOURS} Stunden vor Anstoß"],
  ["src/server/min-lead.ts", "mindestens ${HALLE_MIN_LEAD_MS / 3_600_000} Stunden in der Zukunft"],
];

describe("Fristzahlen aus den Konstanten", () => {
  it.each(STELLEN)("%s: %s", (datei, satz) => {
    const quelle = readFileSync(datei, "utf8");
    const fest = satz.replace(/\$?\{[^}]+\}/, "");
    const [vor, nach] = satz.split(/\$?\{[^}]+\}/);
    const sicher = (s: string) => s.replace(/[()]/g, (c) => String.fromCharCode(92) + c);
    const mitZahl = new RegExp(`${sicher(vor)}[0-9]+${sicher(nach)}`);
    expect(fest.length).toBeGreaterThan(5);
    expect(quelle).toContain(satz);
    expect(quelle).not.toMatch(mitZahl);
    // Gegenprobe: eine fest eingetragene Zahl schlägt an
    expect(quelle.replace(satz, `${vor}48${nach}`)).toMatch(mitZahl);
  });
  it("der sichtbare Wortlaut ist unverändert", () => {
    expect([FIX_DEADLINE_HOURS, CONFIRM_WINDOW_HOURS, NO_SHOW_WINDOW_DAYS]).toEqual([48, 48, 7]);
    expect(MANDATE_TEXT).toContain("(48 Stunden vor Anstoß, bei kürzerem Vorlauf sofort)");
    expect(() => assertMinLeadHalle(new Date(Date.now() + 90 * 60_000))).toThrow("mindestens 2 Stunden in der Zukunft liegen.");
  });
});
