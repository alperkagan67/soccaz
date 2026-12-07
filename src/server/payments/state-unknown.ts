// Zahlstand unbekannt (Härtung 07.12.): Wirft die Abfrage beim Anbieter, wird fürs Geld nichts getan (kein Abbuchen, Absagen, Erstatten), aber es wird sichtbar:
// Log nur mit IDs und Fehlerklasse (nie Meldung oder Daten des Anbieters), einmal je Spiel ein Protokolleintrag und eine Mitteilung an Admin 1.
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matches, paymentCharges, users } from "@/db/schema";
import { effectiveGraceEnd } from "@/lib/grace";
import { isOwner } from "@/lib/roles";
import { formatDateTime } from "@/lib/time";
import { audit } from "../audit";
import { notifyUsers } from "../notifications";

export const STATE_UNKNOWN_ACTION = "charge.state_unknown";

export async function meldeZahlstandUnbekannt(matchId: string, chargeId: string, error: unknown): Promise<void> {
  console.error("Zahlstand unbekannt", matchId, chargeId, error instanceof Error ? error.name : "Fehler");
  try {
    await db.transaction(async (tx) => {
      const [spiel] = await tx.select({ startsAt: matches.startsAt }).from(matches).where(eq(matches.id, matchId)).for("update"); // Sperre: genau eine Meldung je Spiel
      if (!spiel) return;
      const [schon] = await tx.select({ id: auditLog.id }).from(auditLog).where(and(eq(auditLog.action, STATE_UNKNOWN_ACTION), eq(auditLog.entity, "match"), eq(auditLog.entityId, matchId))).limit(1);
      if (schon) return;
      const [zeile] = await tx.select({ graceUntil: paymentCharges.graceUntil }).from(paymentCharges).where(eq(paymentCharges.id, chargeId));
      const ende = zeile ? effectiveGraceEnd(zeile.graceUntil, spiel.startsAt) : null;
      await audit(null, STATE_UNKNOWN_ACTION, "match", matchId, { after: { chargeId, windowEnd: ende?.toISOString() ?? null } }, tx);
      const admins = await tx.select({ id: users.id, role: users.role, isOwner: users.isOwner, bannedAt: users.bannedAt }).from(users).where(eq(users.isOwner, true));
      await notifyUsers(
        admins.filter((u) => isOwner(u) && !u.bannedAt).map((u) => u.id),
        { type: "system.critical", title: "Zahlstand ungeklärt", body: `Der Zahlstand zum Spiel ${matchId} ist beim Anbieter nicht abfragbar${ende ? ` (Fensterende ${formatDateTime(ende)})` : ""}. Es wird nichts abgesagt oder erstattet.`, url: "/admin/finanzen" },
        tx,
      );
    });
  } catch (fehler) {
    // Die Meldung darf den Job nicht abbrechen; beim nächsten Lauf wird sie nachgeholt (noch kein Protokolleintrag)
    console.error("Zahlstand unbekannt: Meldung gescheitert", matchId, fehler instanceof Error ? fehler.name : "Fehler");
  }
}
