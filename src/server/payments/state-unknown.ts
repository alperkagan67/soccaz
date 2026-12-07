// Zahlstand unbekannt (Härtung 07.12.): Wirft die Abfrage beim Anbieter, wird fürs Geld nichts getan (kein Abbuchen, Absagen, Erstatten), aber es wird sichtbar:
// Log nur mit IDs und Fehlerklasse (nie Meldung oder Daten des Anbieters), einmal je Spiel ein Protokolleintrag und eine Mitteilung an Admin 1.
import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { auditLog, matches, paymentCharges, teams, users } from "@/db/schema";
import { tournaments } from "@/db/schema-league";
import { effectiveGraceEnd } from "@/lib/grace";
import { type Abgleich, nichtBezahlt } from "@/lib/zahlstand";
import { isOwner } from "@/lib/roles";
import { formatDateTime } from "@/lib/time";
import { audit } from "../audit";
import { notifyUsers } from "../notifications";

export const STATE_UNKNOWN_ACTION = "charge.state_unknown";
export const STATE_RECHECK_ACTION = "charge.state_recheck";

export type ZahlstandZiel = { entity: "match" | "tournament"; id: string };

/** Offen: zuletzt gemeldet, oder der letzte Abgleich blieb unklar. Wer offen ist, wird nicht automatisch abgesagt. */
export async function offeneMeldung(q: Pick<typeof db, "select">, { entity, id }: ZahlstandZiel): Promise<boolean> {
  const [zuletzt] = await q
    .select({ action: auditLog.action, after: auditLog.after })
    .from(auditLog)
    .where(and(inArray(auditLog.action, [STATE_UNKNOWN_ACTION, STATE_RECHECK_ACTION]), eq(auditLog.entity, entity), eq(auditLog.entityId, id)))
    .orderBy(desc(auditLog.at))
    .limit(1);
  if (!zuletzt) return false;
  if (zuletzt.action === STATE_UNKNOWN_ACTION) return true;
  const ergebnis = (zuletzt.after as { ergebnis?: Abgleich }).ergebnis;
  return ergebnis === "unknown" || ergebnis === "abweichung" || ergebnis === "skip";
}

/** Name je Spiel ("Heim gegen Gast") bzw. Turnier (für Menschen statt der ID). */
export async function zielNamen(q: Pick<typeof db, "select">, entity: ZahlstandZiel["entity"], ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  if (entity === "tournament") return new Map((await q.select({ id: tournaments.id, name: tournaments.name }).from(tournaments).where(inArray(tournaments.id, ids))).map((z) => [z.id, z.name]));
  const heim = alias(teams, "heim");
  const gast = alias(teams, "gast");
  const zeilen = await q.select({ id: matches.id, heim: heim.name, gast: gast.name }).from(matches).innerJoin(heim, eq(heim.id, matches.homeTeamId)).innerJoin(gast, eq(gast.id, matches.awayTeamId)).where(inArray(matches.id, ids));
  return new Map(zeilen.map((z) => [z.id, `${z.heim} gegen ${z.gast}`]));
}

export async function meldeZahlstandUnbekannt({ entity, id }: ZahlstandZiel, chargeId: string, error: unknown): Promise<void> {
  console.error("Zahlstand unbekannt", id, chargeId, error instanceof Error ? error.name : "Fehler");
  try {
    await db.transaction(async (tx) => {
      const tabelle = entity === "match" ? matches : tournaments;
      const [ziel] = await tx.select({ startsAt: tabelle.startsAt }).from(tabelle).where(eq(tabelle.id, id)).for("update"); // Sperre: genau eine Meldung je Spiel bzw. Turnier
      if (!ziel) return;
      const [zuletzt] = await tx
        .select({ action: auditLog.action, after: auditLog.after })
        .from(auditLog)
        .where(and(inArray(auditLog.action, [STATE_UNKNOWN_ACTION, STATE_RECHECK_ACTION]), eq(auditLog.entity, entity), eq(auditLog.entityId, id)))
        .orderBy(desc(auditLog.at))
        .limit(1);
      // schon gemeldet: nur nach einem Abgleich "nicht bezahlt" neu vermerken (Eintrag kommt zurück), ohne zweite Mitteilung
      const wieder = zuletzt?.action === STATE_RECHECK_ACTION && nichtBezahlt((zuletzt.after as { ergebnis?: Abgleich }).ergebnis);
      if (zuletzt && !wieder) return;
      const [zeile] = await tx.select({ graceUntil: paymentCharges.graceUntil }).from(paymentCharges).where(eq(paymentCharges.id, chargeId));
      const ende = zeile && ziel.startsAt ? effectiveGraceEnd(zeile.graceUntil, ziel.startsAt) : null;
      await audit(null, STATE_UNKNOWN_ACTION, entity, id, { after: { chargeId, windowEnd: ende?.toISOString() ?? null } }, tx);
      if (wieder) return;
      const admins = await tx.select({ id: users.id, role: users.role, isOwner: users.isOwner, bannedAt: users.bannedAt }).from(users).where(eq(users.isOwner, true));
      await notifyUsers(
        admins.filter((u) => isOwner(u) && !u.bannedAt).map((u) => u.id),
        { type: "system.critical", title: "Zahlstand ungeklärt", body: `Der Zahlstand zum ${entity === "match" ? "Spiel" : "Turnier"} ${(await zielNamen(tx, entity, [id])).get(id) ?? "(ohne Namen)"}${ziel.startsAt ? ` am ${formatDateTime(ziel.startsAt)}` : ""} ist beim Zahlungsdienst nicht abfragbar${ende ? ` (Nachzahlfrist bis ${formatDateTime(ende)})` : ""}. Es wird nichts abgesagt oder erstattet.`, url: "/admin/finanzen" },
        tx,
      );
    });
  } catch (fehler) {
    // Die Meldung darf den Job nicht abbrechen; beim nächsten Lauf wird sie nachgeholt (noch kein Protokolleintrag)
    console.error("Zahlstand unbekannt: Meldung gescheitert", id, fehler instanceof Error ? fehler.name : "Fehler");
  }
}
