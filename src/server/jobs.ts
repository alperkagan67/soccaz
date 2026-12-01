import { deliverPending } from "./notifications";
import { deliverInvoices, runInvoiceMonth } from "./invoices";
import { autoConfirmOverdueResults } from "./results";
import { runBookingAgent } from "./booking";
import { closeMvpVoting } from "./stats";
import { closeCityChallenge } from "./city-challenge";
import { runMatchmaker } from "./matchmaking";
import { expireScheduling } from "./scheduling";
import { advanceVetos } from "./veto";
import { expireVenueInvites } from "./venue-access";
import { runEvidenceHead } from "./evidence-head";
import { runCardCharges } from "./payments/charge-trigger";
import { runRefunds } from "./payments/refund";
import { cancelUnderfilledLobbies, cleanup, expireOldRequests, expireStalePayments, notifyFinanceAlerts, sendMatchReminders, sendResultReminders } from "./scheduled";

/** Alle Hintergrundjobs als einfache Funktionen. Zeitplaner und Test-Schnittstelle rufen sie über den Namen auf. */
export const JOBS: Record<string, () => Promise<unknown>> = {
  "auto-confirm-results": () => autoConfirmOverdueResults(),
  "deliver-notifications": () => deliverPending(),
  "send-reminders": () => sendMatchReminders(),
  "lobby-deadlines": () => cancelUnderfilledLobbies(),
  "card-charges": () => runCardCharges(),
  "card-refunds": () => runRefunds(),
  "expire-requests": () => expireOldRequests(),
  "result-reminders": () => sendResultReminders(),
  cleanup: () => cleanup(),
  "expire-payments": () => expireStalePayments(),
  "booking-agent": () => runBookingAgent(),
  "finance-alerts": () => notifyFinanceAlerts(),
  "close-mvp": () => closeMvpVoting(),
  "close-city-challenge": () => closeCityChallenge(),
  "invoice-month": () => runInvoiceMonth(),
  "deliver-invoices": () => deliverInvoices(),
  "run-matchmaker": () => runMatchmaker(),
  "expire-scheduling": () => expireScheduling(),
  "advance-vetos": () => advanceVetos(),
  "expire-venue-invites": () => expireVenueInvites(),
  "evidence-head": () => runEvidenceHead(),
};

/** Zeitplan (Cron, UTC). Läuft über pg-boss, siehe instrumentation.ts. */
export const SCHEDULE: Record<string, string> = {
  "deliver-notifications": "* * * * *",
  "send-reminders": "* * * * *",
  "lobby-deadlines": "*/5 * * * *",
  "card-charges": "*/5 * * * *",
  "card-refunds": "*/5 * * * *",
  "auto-confirm-results": "*/5 * * * *",
  "result-reminders": "*/15 * * * *",
  "expire-requests": "*/10 * * * *",
  cleanup: "17 3 * * *",
  "expire-payments": "*/30 * * * *",
  "booking-agent": "*/5 * * * *",
  "finance-alerts": "5 6 * * *",
  "close-mvp": "10 * * * *",
  "run-matchmaker": "* * * * *",
  "expire-scheduling": "*/5 * * * *",
  "advance-vetos": "* * * * *",
  "expire-venue-invites": "23 3 * * *", // Adresse abgelaufener Hallen-Einladungen 30 Tage nach Ablauf leeren (R1)
  "close-city-challenge": "30 5 1 * *", // am 1. jedes Monats den Vormonat festschreiben
  "invoice-month": "0 3 1 * *", // am 1. jedes Monats die Rechnungen über die Provision des Vormonats (Vertrag 009 M2)
  "deliver-invoices": "*/10 * * * *",
  "evidence-head": "40 3 * * *", // taeglich: Kopf-Hash und Anzahl der Beweiskette ausgeben, Kette/Verwaiste/fehlende Eintraege pruefen (Vertrag 009 M3)
};

/** Abgeschaffte Jobs: der Zeitplaner nimmt ihren Eintrag aus der Datenbank (012 M6b: Abrechnung vom Guthaben). */
export const ENTFERNTE_JOBS: readonly string[] = ["settle-matches"];

export async function runJob(name: string): Promise<unknown> {
  const job = JOBS[name];
  if (!job) throw new Error(`Unbekannter Job: ${name}`);
  return job();
}
