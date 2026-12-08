// Backlog 728: EINE Regel dafür, wann ein Spiel als bestätigt gezeigt wird (grüne Ampel, Abzeichen "Bestätigt").
// Der Status "confirmed" heißt nur "genug Spieler bereit"; fest ist das Spiel erst, wenn beide Captains bestätigt haben. Abgesagt ist nie fest.
export function spielFest(m: { status: string; homeFinalAt: Date | null; awayFinalAt: Date | null }): boolean {
  return m.status !== "cancelled" && Boolean(m.homeFinalAt && m.awayFinalAt);
}
