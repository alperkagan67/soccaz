import { formatDateTime } from "@/lib/time";

// Fristanzeige (Backlog 346, Entscheid Orchestrator): auf die Minute, mit Wochentag. Entsteht die Frist aus der Anstoßzeit (Anstoß minus 1 Stunde),
// steht die Anstoßzeit daneben, damit eine „krumme“ Uhrzeit erklärt ist.
const VOR_ANSTOSS_MS = 3_600_000;

export function fristText(frist: Date, anstoss: Date): string {
  const text = `${formatDateTime(frist)} Uhr`;
  return frist.getTime() === anstoss.getTime() - VOR_ANSTOSS_MS ? `${text} (eine Stunde vor Anstoß ${formatDateTime(anstoss)} Uhr)` : text;
}
