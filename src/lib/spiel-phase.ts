import type { MessageKey } from "./i18n";

/** Eingabe für die Phase eines eigenen Spiels (rein, ohne Datenbank; `src/server/mygame.ts` füllt sie aus der Abfrage). */
export type SpielPhaseEingabe = {
  challengeStatus: string | null;
  awayAdmin: boolean; // der Betrachter ist Captain des herausgeforderten (Auswärts-)Teams
  kind: string;
  schedulingOpen: boolean;
  vetoStatus: string | null;
  status: string;
  captain: boolean; // der Betrachter ist Captain eines der Teams
};

/** Kurzer Satz „Was ist gerade dran?“ als Schlüssel (Backlog 689b1); der deutsche Wortlaut steht unverändert in i18n.ts. Zahlungen AUS: kein Bezahl-Text. */
export function spielPhaseKey(m: SpielPhaseEingabe, zahlungenAus: boolean): MessageKey {
  if (m.challengeStatus === "pending") return m.awayAdmin ? "phase.challengedAway" : "phase.challengedWait";
  if (m.kind === "private" && m.schedulingOpen) return m.captain ? "phase.hallNotFreeCaptain" : "phase.hallDeclined";
  if (m.kind === "private" && m.vetoStatus === "halls") return "phase.hallMustConfirm";
  if (m.schedulingOpen) return m.captain ? "phase.timeCaptain" : "phase.timeCaptains";
  if (m.vetoStatus === "halls") return "phase.hallsAsked";
  if (m.vetoStatus === "running") return m.captain ? "phase.vetoCaptain" : "phase.veto";
  if (m.status === "confirmed") return "phase.confirmed";
  return zahlungenAus ? "phase.ready" : "phase.readyPay";
}
