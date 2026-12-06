import { and, eq, isNotNull } from "drizzle-orm";
import { matches, matchParticipants } from "@/db/schema";
import { audit } from "./audit";
import { geldGebunden } from "./geld-gebunden";
import { matchAdminIds, matchParticipantIds, notifyUsers } from "./notifications";
import type { Tx } from "./tx";
import { paymentsEnabled } from "./settings";
import { displayPriceCents, isDeadlineModel } from "./wallet";

// Ohne Betrag und ohne Aufforderung (Regel 31): abgebucht wird hier nichts, und in der Kartenpause ist eine neue Bestätigung noch nicht möglich
export const PREIS_MITTEILUNG = {
  title: "Preis geändert",
  body: "Der Preis für dieses Spiel hat sich geändert. „Bereit“ und die Bestätigungen gelten deshalb nicht mehr. Den neuen Preis und den nächsten Schritt siehst du in der Lobby.",
};

/**
 * Härtung Backlog 590: Ändert sich die Halle eines Spiels ohne gespeicherten Preis, kann der angezeigte Preis steigen.
 * `aendern` (der Hallenwechsel) läuft unter der Zeilensperre des Spiels; steigt der Preis dadurch (auch von „keiner“ oder 0), gelten „Bereit“ und die
 * Bestätigungen nicht mehr und alle werden benachrichtigt (nur bei Zahlungen AN im Fristmodell, die Kartenpause eingeschlossen). Ist schon ein Preis gespeichert, ein Anteil fixiert oder Geld gebunden, wird nichts zurückgesetzt (nur Logzeile).
 */
export async function mitPreisPruefung(tx: Tx, matchId: string, actorId: string | null, aendern: () => Promise<unknown>): Promise<void> {
  const [vorher] = await tx.select().from(matches).where(eq(matches.id, matchId)).for("update");
  const alt = vorher ? await displayPriceCents(tx, vorher) : null;
  await aendern();
  if (!vorher || (vorher.status !== "lobby" && vorher.status !== "confirmed")) return;
  const [nachher] = await tx.select().from(matches).where(eq(matches.id, matchId));
  const neu = await displayPriceCents(tx, nachher);
  if (neu === null || neu <= (alt ?? 0)) return;

  const bereit = await tx.select({ userId: matchParticipants.userId }).from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), isNotNull(matchParticipants.readyAt)));
  if (bereit.length === 0 && !nachher.homeFinalAt && !nachher.awayFinalAt) return; // nichts zugesagt, nichts zurückzunehmen

  if (vorher.priceCents !== null || vorher.settledAt !== null || (await geldGebunden(tx, vorher))) {
    console.warn("preiswechsel: Preis gestiegen, nicht zurückgesetzt (Preis gespeichert, Anteil fixiert oder Geld im Spiel)", matchId);
    return;
  }
  // Nur bei Zahlungen AN im Fristmodell, auch während der Kartenpause (nach ihr wird abgebucht). Bei Zahlungen AUS und im Altmodell wird nichts abgebucht,
  // und der Rückfall auf „lobby“ könnte dort kurz vor dem Anstoß zur Absage führen.
  if (!isDeadlineModel(nachher) || !(await paymentsEnabled(tx))) return;

  await tx.update(matchParticipants).set({ readyAt: null }).where(eq(matchParticipants.matchId, matchId));
  await tx.update(matches).set({ homeFinalAt: null, awayFinalAt: null, status: "lobby" }).where(eq(matches.id, matchId));
  await audit(actorId, "match.status", "match", matchId, { before: { status: vorher.status, priceCents: alt }, after: { status: "lobby", priceCents: neu } }, tx);
  // ENTWURF, Rechtsprüfung (Rechtsliste): Wortlaut der Mitteilung
  await notifyUsers(
    [...new Set([...(await matchParticipantIds(tx, matchId)), ...(await matchAdminIds(tx, matchId))])],
    { type: "match.found", title: PREIS_MITTEILUNG.title, body: PREIS_MITTEILUNG.body, url: `/lobby/${matchId}` },
    tx,
  );
}
