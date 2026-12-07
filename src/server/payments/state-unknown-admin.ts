// Admin-Sicht auf "Zahlstand ungeklärt": abgeleitete Liste und der Abgleich auf Knopfdruck. Der Abgleich bucht nie ab, erstattet nie und bricht keinen Versuch ab.
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matches, paymentCharges, users } from "@/db/schema";
import { effectiveGraceEnd } from "@/lib/grace";
import { isOwner } from "@/lib/roles";
import type { Abgleich } from "@/lib/zahlstand";
import { audit } from "../audit";
import { DomainError } from "../teams";
import { reconcileKnownIntents } from "./charge-retry";
import { matchIdOf } from "./charge-context";
import { STATE_UNKNOWN_ACTION } from "./state-unknown";

export const STATE_RECHECK_ACTION = "charge.state_recheck";

export type ZahlstandEintrag = { matchId: string; startsAt: Date; fensterEnde: Date | null; seit: Date; abgleich: { ergebnis: Abgleich; at: Date } | null };

/** Offene Zeilen: gescheitert, Platz nicht vergeben, Spiel weder abgesagt (auch nicht angefordert) noch abgerechnet. */
const offeneZeilen = (matchIds: string[]) =>
  db
    .select({ row: paymentCharges, startsAt: matches.startsAt })
    .from(paymentCharges)
    .innerJoin(matches, eq(matches.id, paymentCharges.matchId))
    .where(and(inArray(paymentCharges.matchId, matchIds), inArray(paymentCharges.status, ["failed", "requires_action"]), isNull(paymentCharges.slotOf), isNull(paymentCharges.resolution), ne(matches.status, "cancelled"), isNull(matches.cancelRequestedAt), isNull(matches.settledAt)));

export async function listZahlstandUnbekannt(): Promise<ZahlstandEintrag[]> {
  const gemeldet = await db.select({ matchId: auditLog.entityId, at: auditLog.at }).from(auditLog).where(and(eq(auditLog.action, STATE_UNKNOWN_ACTION), eq(auditLog.entity, "match")));
  if (gemeldet.length === 0) return [];
  const ids = gemeldet.map((g) => g.matchId);
  const zeilen = await offeneZeilen(ids);
  const abgleiche = await db.select().from(auditLog).where(and(eq(auditLog.action, STATE_RECHECK_ACTION), eq(auditLog.entity, "match"), inArray(auditLog.entityId, ids))).orderBy(desc(auditLog.at));
  return gemeldet.flatMap((g) => {
    const eigene = zeilen.filter((z) => z.row.matchId === g.matchId);
    if (eigene.length === 0) return [];
    const enden = eigene.map((z) => effectiveGraceEnd(z.row.graceUntil, z.startsAt)).filter((d): d is Date => d !== null);
    const letzter = abgleiche.find((a) => a.entityId === g.matchId);
    return [
      {
        matchId: g.matchId,
        startsAt: eigene[0].startsAt,
        fensterEnde: enden.length ? new Date(Math.min(...enden.map((d) => d.getTime()))) : null,
        seit: g.at,
        abgleich: letzter ? { ergebnis: (letzter.after as { ergebnis: Abgleich }).ergebnis, at: letzter.at } : null,
      },
    ];
  });
}

// schlechtestes Ergebnis zuerst: eine einzige unklare Zeile hält das Spiel unklar
const RANG: Abgleich[] = ["abweichung", "unknown", "skip", "open", "go", "booked"];

export async function zahlstandErneutAbfragen(actorId: string, matchId: string): Promise<Abgleich> {
  const [actor] = await db.select({ role: users.role, isOwner: users.isOwner, bannedAt: users.bannedAt }).from(users).where(eq(users.id, actorId));
  if (!actor || actor.bannedAt || !isOwner(actor)) throw new DomainError("Das darf nur Admin 1.");
  const zeilen = await offeneZeilen([matchId]);
  // abgesagt oder Absage angefordert: dort gehört der Zahlstand dem Erstattungs-Ablauf; ein hier verbuchter später Erfolg würde eine Erstattung auslösen
  if (zeilen.length === 0) throw new DomainError("Dieser Eintrag ist nicht mehr offen.");
  const ergebnisse: Abgleich[] = [];
  for (const { row } of zeilen) {
    let stand = await reconcileKnownIntents({ id: row.id, matchId: matchIdOf(row), userId: row.userId, attempt: row.currentAttempt, amountCents: row.amountCents }, row.paymentIntentId, { abbrechen: false });
    if (stand === "booked") {
      // "booked" heißt nur: der Anbieter meldet Erfolg. Passt er nicht zur Zeile (Kunde, Betrag), bleibt sie stehen: das darf hier nicht als verbucht erscheinen
      const [jetzt] = await db.select({ status: paymentCharges.status }).from(paymentCharges).where(eq(paymentCharges.id, row.id));
      if (jetzt?.status !== "succeeded") stand = "abweichung";
    }
    ergebnisse.push(stand);
  }
  const ergebnis = RANG.find((r) => ergebnisse.includes(r))!;
  await audit(actorId, STATE_RECHECK_ACTION, "match", matchId, { after: { ergebnis, zeilen: ergebnisse.length } });
  return ergebnis;
}
