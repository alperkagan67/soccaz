// Pause der Kartenzahlung in der Lobby (Backlog 348, Rest von 209): Zahlungen sind AN, der Kartenschalter ist AUS (Notabschaltung), das Spiel gehört dem Fristmodell an und kostet (oder der Preis ist noch unbekannt).
// Dann weist der Server "Bereit" und die letzte Bestätigung mit LOBBY_PAUSE_TEXT ab (src/server/lobby.ts, bezahlSperrText); der Beitritt bleibt möglich.
// Diese reine Funktion spiegelt die Bedingung für die Anzeige, der Server bleibt maßgeblich. Ausdrücklich KEIN Hinweis (hier steht etwas anderes oder nichts):
// - Altspiele (`legacyShareModel`) und Turnierspiele (kein Fristmodell, src/server/wallet.ts isDeadlineModel),
// - Spiele mit Altgeld (ein Platz mit paid_cents > 0): dort darf "Bereit" laut setReady weiter gehen,
// - Kartenschalter AN (auch wenn das Spiel selbst gerade nicht im Kartenmodell ist),
// - kostenlose Spiele. Preis `null` (unbekannt) zählt wie der Server als nicht kostenlos (`!== 0`).

export const LOBBY_PAUSE_TEXT =
  "Bezahlung ist gerade nicht möglich. Beitreten kannst du weiter. „Bereit“ und die Bestätigung des Captains gehen wieder, sobald die Bezahlung läuft.";

export function lobbyPause(p: {
  paymentsOn: boolean; // Schalter „Zahlungen“
  cardSwitchOn: boolean; // Schalter „Kartenzahlung“ (cardPaymentsEnabled), NICHT das Kartenmodell des einzelnen Spiels
  deadlineModel: boolean; // Privat- oder Teamspiel des neuen Modells (isDeadlineModel)
  hasLegacyMoney: boolean; // mindestens ein Platz mit paid_cents > 0
  priceCents: number | null;
  active: boolean;
}): boolean {
  return p.active && p.paymentsOn && !p.cardSwitchOn && p.deadlineModel && !p.hasLegacyMoney && p.priceCents !== 0;
}

/** Fehlermeldung des Servers (Backlog 361): bei pausierter Kartenzahlung derselbe Text wie der Hinweis in der Lobby, sonst `neutral` (Altgeld, Altspiel: dort kommt nichts „wieder“). */
export const pauseOderNeutral = (p: Parameters<typeof lobbyPause>[0], neutral: string): string => (lobbyPause(p) ? LOBBY_PAUSE_TEXT : neutral);

/** Grund unter dem gesperrten Knopf: Bei Pause steht der ganze Hinweis schon oben in der Lobby, darum dort nur der Verweis. */
export const LOBBY_PAUSE_KURZ = "Bezahlung pausiert, siehe Hinweis oben.";
export const grundUnterKnopf = (pausiert: boolean, code: string, text: string): string => (pausiert && code === "bezahlung" ? LOBBY_PAUSE_KURZ : text);
