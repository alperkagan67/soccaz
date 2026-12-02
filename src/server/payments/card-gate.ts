import { db } from "@/db";
import { DomainError } from "../teams";
import { cardPaymentsEnabled, paymentsEnabled } from "../settings";
import { isChargeBound } from "../wallet";

/** Meldung, wenn eine NEUE Karte nicht hinterlegt werden kann, weil die Zahlungen insgesamt aus sind. Mit Ausweg: nichts bezahlen, normal beitreten. */
export const KARTE_ZAHLUNGEN_AUS =
  "Karten lassen sich bei Soccaz noch nicht hinterlegen, weil die Bezahlung noch nicht freigeschaltet ist. Du musst auch nichts bezahlen: Spiele sind im Moment kostenlos, tritt einfach ganz normal bei.";

/** Notabschaltung (Zahlungen AN, Karte AUS): unverändert die bisherige Meldung. */
export const KARTE_NICHT_VERFUEGBAR = "Die Kartenzahlung ist gerade nicht verfügbar.";

/**
 * Darf JETZT eine neue Karte hinterlegt oder eine gespeicherte Karte für einen Platz übernommen werden? (Backlog 257, Entscheid Orchestrator)
 * - Kartenschalter AUS (Notabschaltung, Pause): immer gesperrt, wie bisher.
 * - Ohne Spiel: nur wenn auch Zahlungen AN sind.
 * - Mit Spiel: wenn Zahlungen AN sind ODER die Abrechnung des Spiels schon begonnen hat (abrechnungsgebunden): dann laufen die gebundenen Abbuchungen weiter.
 * Gesperrt wird nur die NEUE Hinterlegung; bestehende Abbuchungen, Erstattungen und Nachforderungen berührt das nicht (sie laufen über die Frist-Jobs, nicht hierüber).
 */
export async function assertCardRegistrationAllowed(matchId?: string): Promise<void> {
  if (!(await cardPaymentsEnabled())) throw new DomainError(KARTE_NICHT_VERFUEGBAR);
  if (await paymentsEnabled()) return;
  if (matchId !== undefined && (await isChargeBound(db, matchId))) return;
  throw new DomainError(KARTE_ZAHLUNGEN_AUS);
}
