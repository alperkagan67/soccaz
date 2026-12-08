import type { MessageKey } from "@/lib/i18n";

export type TurnierStatus = "registration" | "payment" | "running" | "finished" | "cancelled";

const SCHLUESSEL: Record<TurnierStatus, MessageKey> = {
  registration: "page.turniere.status.registration",
  payment: "page.turniere.status.payment",
  running: "page.turniere.status.running",
  finished: "page.turniere.status.finished",
  cancelled: "page.turniere.status.cancelled",
};

/** Schlüssel des Zustandsworts eines Turniers wie in der Turnierliste: ohne Zahlungen heißt die Phase „Bereit melden“. */
export function turnierStatusSchluessel(status: TurnierStatus, zahlungenAus: boolean): MessageKey {
  return zahlungenAus && status === "payment" ? "page.turniere.status.paymentOff" : SCHLUESSEL[status];
}
