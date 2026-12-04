import { and, eq, gt, isNotNull } from "drizzle-orm";
import { matches, matchParticipants } from "@/db/schema";
import { formatEuro } from "@/lib/money";
import { audit } from "./audit";
import { matchAdminIds, matchParticipantIds, notifyUsers } from "./notifications";
import type { Tx } from "./tx";
import { displayPriceCents, hasChargeRows } from "./wallet";

/**
 * Härtung Backlog 590: Ändert sich die Halle eines Spiels ohne gespeicherten Preis, kann der angezeigte Preis steigen.
 * `aendern` (der Hallenwechsel) läuft unter der Zeilensperre des Spiels; steigt der Preis dadurch (auch von „keiner“ oder 0), gelten „Bereit“ und die
 * Bestätigungen nicht mehr und alle werden benachrichtigt. Ist schon ein Preis gespeichert, ein Anteil fixiert oder Geld geflossen, wird nichts zurückgesetzt (nur Logzeile).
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

  const bezahlt = await tx.select({ userId: matchParticipants.userId }).from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), gt(matchParticipants.paidCents, 0))).limit(1);
  if (vorher.priceCents !== null || vorher.finalShareCents !== null || vorher.settledAt !== null || bezahlt.length > 0 || (await hasChargeRows(tx, matchId))) {
    console.warn("preiswechsel: Preis gestiegen, nicht zurückgesetzt (Preis gespeichert, Anteil fixiert oder Geld im Spiel)", matchId);
    return;
  }

  await tx.update(matchParticipants).set({ readyAt: null }).where(eq(matchParticipants.matchId, matchId));
  await tx.update(matches).set({ homeFinalAt: null, awayFinalAt: null, status: "lobby" }).where(eq(matches.id, matchId));
  await audit(actorId, "match.status", "match", matchId, { before: { status: vorher.status, priceCents: alt }, after: { status: "lobby", priceCents: neu } }, tx);
  // ENTWURF, Rechtsprüfung (Rechtsliste): Wortlaut der Mitteilung
  await notifyUsers(
    [...new Set([...(await matchParticipantIds(tx, matchId)), ...(await matchAdminIds(tx, matchId))])],
    { type: "match.found", title: "Preis geändert", body: `Der Preis hat sich geändert, bitte erneut bestätigen. Neuer Preis für das Spiel: ${formatEuro(neu)}.`, url: `/lobby/${matchId}` },
    tx,
  );
}
