// Pause der Kartenzahlung in der Lobby (Backlog 348, Rest von 209): Zahlungen sind AN, der Kartenfluss ist AUS (Notschalter), das Spiel kostet etwas.
// Dann weist der Server "Bereit" und die letzte Bestätigung mit BEZAHLUNG_NICHT_MOEGLICH ab (src/server/lobby.ts), der Beitritt bleibt möglich.
// Diese reine Funktion spiegelt die Bedingung der Server-Prüfung für die Anzeige; der Server bleibt maßgeblich.

export const LOBBY_PAUSE_TEXT =
  "Bezahlung ist gerade nicht möglich. Beitreten kannst du weiter. „Bereit“ und die Bestätigung des Captains gehen wieder, sobald die Bezahlung läuft.";

export function lobbyPause(p: { paymentsOn: boolean; cardOn: boolean; priceCents: number | null; active: boolean }): boolean {
  return p.active && p.paymentsOn && !p.cardOn && Boolean(p.priceCents);
}
