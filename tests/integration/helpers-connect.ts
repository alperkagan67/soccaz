import { expect } from "vitest";
import type { FakeProvider } from "@/server/payments/fake";

// Nicht im Vorbau (kommen mit D1/D4/D5, weil sie Spalten, Hauptbuch oder Webhook-Code brauchen): E12 Hauptbuch-Test, E13 Startsperre-Test, die E10-Helfer
// disputeEvents/applicationFeeRefundedEvent sowie makeConnectVenue/connectGame; bis dahin genügt connectEvent.
// Connect (Vertrag 015), D-Vorbau: Hilfen für Tests auf Anbieter-Ebene. Bewusst NICHT in helpers.ts (das nutzen alle Zahlungstests) und ohne Datenbank:
// Hallen mit stripe_account_id und das Modell "connect" kommen mit D1 (sie brauchen die Spalten der Migration).

/** Legt beim Fake ein Hallenkonto an und schaltet es frei (Onboarding fertig). Gleicher venueId ergibt dasselbe Konto. */
export async function readyAccount(provider: FakeProvider, venueId: string, state: { chargesEnabled?: boolean; detailsSubmitted?: boolean } = {}) {
  const { id } = await provider.createConnectedAccount({ venueId, idempotencyKey: `venue:${venueId}` });
  provider.setAccountState(id, { chargesEnabled: state.chargesEnabled ?? true, detailsSubmitted: state.detailsSubmitted ?? true, requirementsDue: [] });
  return id;
}

/** Ein mit dem Connect-Schlüssel signiertes Ereignis eines verbundenen Kontos (roher Body und Header). Ereignis-IDs tragen das Präfix evt_cn_ zum Aufräumen. */
export function connectEvent(provider: FakeProvider, type: string, object: Record<string, unknown>, account: string, opts: { id?: string; created?: number; timestamp?: number } = {}) {
  const id = opts.id ?? `evt_cn_${Math.random().toString(36).slice(2, 12)}`;
  return { id, ...provider.signConnectEvent({ id, type, object, created: opts.created }, account, opts.timestamp) };
}

/** Prüft, dass ein Text (Protokoll, Audit, Fehlermeldung, Seitentext) keine Kartendaten oder Geheimnisse enthält: keine 13 bis 19 Ziffern am Stück, kein Klon, kein Secret. */
export function expectNoCardData(text: string) {
  expect(text).not.toMatch(/\b\d{13,19}\b/);
  expect(text).not.toMatch(/pm_fake_clone_/);
  expect(text).not.toMatch(/_secret_/);
}
