import { connection } from "next/server";

/**
 * Backlog 538: Die Meldung „Dein Turnier ist angelegt.“ steht nur kurz nach dem Anlegen (wie bei der Ausschreibung zehn Minuten).
 * Ein Signal aus der Weiterleitung wäre genauer, stieße aber mit einer offenen Änderung an der Anlege-Aktion zusammen.
 */
export async function turnierFrischAngelegt(createdAt: Date): Promise<boolean> {
  await connection(); // Cache Components: die aktuelle Zeit erst nach dem Anfrage-Zugriff lesen
  return Date.now() - createdAt.getTime() < 10 * 60_000;
}
