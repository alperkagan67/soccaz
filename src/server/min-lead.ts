import { hasMinLead } from "@/lib/deadlines";
import { DomainError } from "./teams";

/** Zentrale Prüfung des Mindestvorlaufs (Vertrag 008 AC-13): Ein Termin unter einer Stunde in der Zukunft wird abgewiesen, in jedem Modus. */
/** Halle MIT Zugang (Vertrag 011 AC-16): Die Halle braucht ein Antwortfenster, darum mindestens 2 Stunden Vorlauf (sonst bleibt es bei einer Stunde, assertMinLead). */
export const HALLE_MIN_LEAD_MS = 2 * 3_600_000;
export function assertMinLeadHalle(startsAt: Date, now: Date = new Date()): void {
  assertMinLead(startsAt, now);
  if (startsAt.getTime() - now.getTime() < HALLE_MIN_LEAD_MS) throw new DomainError(`Diese Halle muss zusagen. Der Anstoß muss dafür mindestens ${HALLE_MIN_LEAD_MS / 3_600_000} Stunden in der Zukunft liegen.`);
}

export function assertMinLead(startsAt: Date, now: Date = new Date()): void {
  if (Number.isNaN(startsAt.getTime()) || !hasMinLead(startsAt, now)) throw new DomainError("Der Termin muss mindestens eine Stunde in der Zukunft liegen.");
}
