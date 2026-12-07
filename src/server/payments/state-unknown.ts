// Zahlstand unbekannt (Härtung 07.12.): Wirft die Abfrage beim Anbieter, wird fürs Geld nichts getan (kein Abbuchen, Absagen, Erstatten), aber es wird sichtbar:
// Log nur mit IDs und Fehlerklasse (nie Meldung oder Daten des Anbieters), einmal je Spiel ein Protokolleintrag und eine Mitteilung an Admin 1.
import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { auditLog, matches, paymentCharges, teams, users } from "@/db/schema";
import { effectiveGraceEnd } from "@/lib/grace";
import { type Abgleich, nichtBezahlt } from "@/lib/zahlstand";
import { isOwner } from "@/lib/roles";
import { formatDateTime } from "@/lib/time";
import { audit } from "../audit";
import { notifyUsers } from "../notifications";

export const STATE_UNKNOWN_ACTION = "charge.state_unknown";
export const STATE_RECHECK_ACTION = "charge.state_recheck";

/** "Heim gegen Gast" je Spiel (für Menschen statt der ID). */
export async function spielNamen(q: Pick<typeof db, "select">, matchIds: string[]): Promise<Map<string, string>> {
  const heim = alias(teams, "heim");
  const gast = alias(teams, "gast");
  const zeilen = await q.select({ id: matches.id, heim: heim.name, gast: gast.name }).from(matches).innerJoin(heim, eq(heim.id, matches.homeTeamId)).innerJoin(gast, eq(gast.id, matches.awayTeamId)).where(inArray(matches.id, matchIds));
  return new Map(zeilen.map((z) => [z.id, `${z.heim} gegen ${z.gast}`]));
}

export async function meldeZahlstandUnbekannt(matchId: string, chargeId: string, error: unknown): Promise<void> {
  console.error("Zahlstand unbekannt", matchId, chargeId, error instanceof Error ? error.name : "Fehler");
  try {
    await db.transaction(async (tx) => {
      const [spiel] = await tx.select({ startsAt: matches.startsAt }).from(matches).where(eq(matches.id, matchId)).for("update"); // Sperre: genau eine Meldung je Spiel
      if (!spiel) return;
      const [zuletzt] = await tx
        .select({ action: auditLog.action, after: auditLog.after })
        .from(auditLog)
        .where(and(inArray(auditLog.action, [STATE_UNKNOWN_ACTION, STATE_RECHECK_ACTION]), eq(auditLog.entity, "match"), eq(auditLog.entityId, matchId)))
        .orderBy(desc(auditLog.at))
        .limit(1);
      // schon gemeldet: nur nach einem Abgleich "nicht bezahlt" neu vermerken (Eintrag kommt zurück), ohne zweite Mitteilung
      const wieder = zuletzt?.action === STATE_RECHECK_ACTION && nichtBezahlt((zuletzt.after as { ergebnis?: Abgleich }).ergebnis);
      if (zuletzt && !wieder) return;
      const [zeile] = await tx.select({ graceUntil: paymentCharges.graceUntil }).from(paymentCharges).where(eq(paymentCharges.id, chargeId));
      const ende = zeile ? effectiveGraceEnd(zeile.graceUntil, spiel.startsAt) : null;
      await audit(null, STATE_UNKNOWN_ACTION, "match", matchId, { after: { chargeId, windowEnd: ende?.toISOString() ?? null } }, tx);
      if (wieder) return;
      const admins = await tx.select({ id: users.id, role: users.role, isOwner: users.isOwner, bannedAt: users.bannedAt }).from(users).where(eq(users.isOwner, true));
      await notifyUsers(
        admins.filter((u) => isOwner(u) && !u.bannedAt).map((u) => u.id),
        { type: "system.critical", title: "Zahlstand ungeklärt", body: `Der Zahlstand zum Spiel ${(await spielNamen(tx, [matchId])).get(matchId) ?? "(ohne Teams)"} am ${formatDateTime(spiel.startsAt)} ist beim Zahlungsdienst nicht abfragbar${ende ? ` (Nachzahlfrist bis ${formatDateTime(ende)})` : ""}. Es wird nichts abgesagt oder erstattet.`, url: "/admin/finanzen" },
        tx,
      );
    });
  } catch (fehler) {
    // Die Meldung darf den Job nicht abbrechen; beim nächsten Lauf wird sie nachgeholt (noch kein Protokolleintrag)
    console.error("Zahlstand unbekannt: Meldung gescheitert", matchId, fehler instanceof Error ? fehler.name : "Fehler");
  }
}
