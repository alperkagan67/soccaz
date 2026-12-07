import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fristText } from "@/lib/frist-text";
import { hallReplyDeadline } from "@/lib/hall-deadline";
import { formatDateTime } from "@/lib/time";

// Backlog 346: Fristen auf die Minute mit Wochentag; aus der Anstoßzeit abgeleitete Fristen nennen den Anstoß.
const anstoss = new Date("2026-12-10T02:17:00Z"); // krumme Anstoßzeit

describe("fristText", () => {
  it("Frist = Anstoß minus 1 Stunde: der Anstoß steht daneben", () => {
    const frist = new Date(anstoss.getTime() - 3_600_000);
    expect(fristText(frist, anstoss)).toBe(`${formatDateTime(frist)} Uhr (eine Stunde vor Anstoß ${formatDateTime(anstoss)} Uhr)`);
    expect(hallReplyDeadline(anstoss, new Date(anstoss.getTime() - 5 * 3_600_000))!.getTime()).toBe(frist.getTime()); // so entsteht sie in der Hallenanfrage
  });
  it("jede andere Frist bleibt ohne Zusatz", () => {
    const frist = new Date(anstoss.getTime() - 48 * 3_600_000);
    expect(fristText(frist, anstoss)).toBe(`${formatDateTime(frist)} Uhr`);
    expect(fristText(new Date(anstoss.getTime() - 3_600_000 + 60_000), anstoss)).not.toContain("Anstoß");
  });
  it("Wochentag und Minute, keine Sekunden", () => {
    expect(formatDateTime(anstoss)).toMatch(/^(Mo|Di|Mi|Do|Fr|Sa|So)\.?, \d{2}\.\d{2}\., \d{2}:\d{2}$/);
  });
  it("die Lobby nutzt fristText an allen Fristanzeigen (Termin, Veto, Hallen, Lobby-Frist, Austritt)", () => {
    const s = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(s.match(/fristText\(/g)).toHaveLength(7);
    expect(s).not.toMatch(/formatDateTime\(frist\./); // auch die Kurzzeile (598) erklärt die „krumme“ Uhrzeit
    expect(s).not.toMatch(/formatDateTime\((match\.schedulingDeadline|veto\.deadline|match\.vetoTurnDeadline)\)/);
  });
});
