// Backlog 430: EINE Wahrheit für die Phase einer Lobby. Kopf (Statuswort), „Dein Stand“ und das Flag `active` (wer darf noch beitreten, bereit machen, bestätigen) leiteten sich bisher
// getrennt ab: der Kopf aus dem Rohstatus, `active` zusätzlich aus dem Termin. Lag der Termin zurück und der Status stand noch auf lobby/confirmed, sagte „Dein Stand“ „vorbei“, der Kopf aber
// „Wartet auf Spieler“ oder „Bestätigt“. Jetzt entscheidet allein diese reine Funktion. Die Uhr kommt vom Aufrufer (Datenbankuhr, siehe getLobby), nie von hier.

export type LobbyPhase = "offen" | "bestaetigt" | "vorbei" | "gespielt" | "strittig" | "abgesagt";

export function lobbyPhase(status: string, startsAt: Date, jetzt: Date): LobbyPhase {
  if (status === "cancelled") return "abgesagt";
  if (status === "played") return "gespielt";
  if (status === "disputed") return "strittig";
  if (startsAt.getTime() <= jetzt.getTime()) return "vorbei"; // lobby/confirmed, Termin erreicht oder vorbei, noch kein Ergebnis
  return status === "confirmed" ? "bestaetigt" : "offen";
}

/** Das Spiel läuft noch: Beitreten, Bereit, Bestätigen und Planung sind möglich. */
export const phaseAktiv = (p: LobbyPhase): boolean => p === "offen" || p === "bestaetigt";

export const PHASE_LABEL: Record<LobbyPhase, { label: string; tone: string }> = {
  offen: { label: "Wartet auf Spieler", tone: "text-ink" },
  bestaetigt: { label: "Bestätigt", tone: "text-accent-fg" },
  vorbei: { label: "Termin vorbei", tone: "text-muted" },
  gespielt: { label: "Gespielt", tone: "text-muted" },
  strittig: { label: "Ergebnis strittig", tone: "text-ink" },
  abgesagt: { label: "Abgesagt", tone: "text-ink" },
};
