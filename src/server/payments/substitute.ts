// Fensterende nach einer gescheiterten Abbuchung (Vertrag 012, AC-9; Warteliste-Umbau B, Entscheid 04.12.): KEIN Nachruecken von der Warteliste mehr.
// (Der Dateiname stammt aus der Zeit der Nachruecker; die Funktion heisst aus Rueckwaertsverträglichkeit weiter runSubstitutes.)
// Job-Schritt (alle 5 Minuten, auch sofort aufrufbar): Ist das Nachzahlfenster einer gescheiterten Abbuchung abgelaufen (Kartenfehler, Fenster nach grace.ts), wird das Spiel
// AUTOMATISCH abgesagt (System-Absage ohne Akteur) und alle bereits Abgebuchten bekommen ihren Anteil voll zurueck. Zuvor wird bei Stripe geklaert, dass kein bestaetigbarer
// PaymentIntent der Zeile mehr offen ist (prepareReleases): ein spaeter Erfolg wuerde sonst doppelt zahlen lassen.
import { RUECKBUCHUNG_ZUSATZ_DE } from "@/lib/rueckbuchung-zusatz";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { matches, paymentCharges } from "@/db/schema";
import { effectiveGraceEnd, isCardProblemCode } from "@/lib/grace";
import { resumeUntil, windowEndAfterResume, windowEndSql } from "../pause-resume";
import { cardModeActive, leaveClosed } from "../wallet";
import { reconcileKnownIntents } from "./charge-retry";
import { requestMatchCancel } from "./refund";
import { matchIdOf } from "./charge-context";

export const CANCEL_REASON = "Zur Frist ist die Zahlung nicht für alle Plätze zustande gekommen. Alle bekommen ihren Anteil zurück. " + RUECKBUCHUNG_ZUSATZ_DE;

/**
 * Offener Platz: eine Ursprungszeile ohne Ersatz (resolution null) ODER eine Altzeile aus der Nachruecker-Zeit (resolution 'replaced'), deren Nachruecker nichts bezahlt hat
 * (keine Folgezeile pending, requires_action oder succeeded). Solche Altzeilen werden beim Fensterende genauso abgesagt und erstattet (Warteliste-Umbau B, Altbestand).
 */
const platzOffen = sql`(${paymentCharges.resolution} is null or (${paymentCharges.resolution} = 'replaced' and not exists (select 1 from payment_charges k where k.slot_of = ${paymentCharges.id} and k.resolution is null and k.status in ('pending', 'requires_action', 'succeeded'))))`;

export type SubstituteResult = { released: number; filled: number; exhausted: string[] };

/**
 * Netz-Phase VOR der Absage (Review R-T158): Ein Spiel darf erst wegen einer Zeile abgesagt werden, wenn bei Stripe kein bestaetigbarer PaymentIntent seiner Zeile mehr offen ist, sonst
 * koennte ein spaeterer Erfolg doppelt zahlen lassen. Je abgelaufener Ursprungszeile werden die bekannten PaymentIntents per retrieve geprueft: succeeded => verbucht (die Zeile ist
 * dann bezahlt, keine Absage); processing => nicht absagen (Runde auslassen); offene werden abgebrochen. Liefert die Zeilen, deren Fenster
 * abgelaufen und geklaert ist. Netz, nie in einer Transaktion.
 */
async function prepareReleases(matchId: string, now: Date): Promise<Set<string>> {
  const allowed = new Set<string>();
  const until = await resumeUntil();
  const roots = await db
    .select({ row: paymentCharges, startsAt: matches.startsAt })
    .from(paymentCharges)
    .innerJoin(matches, eq(matches.id, paymentCharges.matchId))
    .where(and(eq(paymentCharges.matchId, matchId), isNull(paymentCharges.slotOf), platzOffen, inArray(paymentCharges.status, ["failed", "requires_action"]), sql`${paymentCharges.graceUntil} is not null`));
  for (const { row, startsAt } of roots) {
    if (!isCardProblemCode(row.failureCode)) continue;
    const end = windowEndAfterResume(effectiveGraceEnd(row.graceUntil, startsAt), startsAt, until);
    if (end === null || end.getTime() > now.getTime()) continue;
    const verdict = await reconcileKnownIntents({ id: row.id, matchId, userId: row.userId, attempt: row.currentAttempt, amountCents: row.amountCents }, row.paymentIntentId);
    if (verdict !== "go") continue;
    if (row.status === "requires_action") await db.update(paymentCharges).set({ status: "failed", updatedAt: now }).where(and(eq(paymentCharges.id, row.id), eq(paymentCharges.status, "requires_action"))); // der PaymentIntent ist abgebrochen
    allowed.add(row.id);
  }
  return allowed;
}

/** Darf sich ein Wartender gerade abmelden? Dieselbe Regel wie beim Abmelden selbst (leaveClosed). */
export async function waitingMayLeave(matchId: string, now: Date = new Date()): Promise<boolean> {
  const [game] = await db.select().from(matches).where(eq(matches.id, matchId));
  return Boolean(game) && !(await leaveClosed(db, game, now));
}

/** Hat das Spiel mindestens eine Zeile, deren Fenster abgelaufen ist und die geklaert (allowed) ist? Unter der Spielsperre, nur lesend. */
async function fensterAbgelaufen(matchId: string, now: Date, allowed: Set<string>): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(matches).where(eq(matches.id, matchId)).for("update");
    if (!game || !["lobby", "confirmed"].includes(game.status) || game.settledAt !== null || game.cancelRequestedAt !== null || game.startsAt.getTime() <= now.getTime()) return false;
    if (!(await cardModeActive(tx, game))) return false;
    const until = await resumeUntil(tx);
    const roots = await tx.select().from(paymentCharges).where(and(eq(paymentCharges.matchId, matchId), isNull(paymentCharges.slotOf), platzOffen));
    return roots.some((r) => {
      if (!["failed", "requires_action"].includes(r.status) || r.graceUntil === null || !isCardProblemCode(r.failureCode) || !allowed.has(r.id)) return false;
      const end = windowEndAfterResume(effectiveGraceEnd(r.graceUntil, game.startsAt), game.startsAt, until);
      return end !== null && end.getTime() <= now.getTime();
    });
  });
}

/**
 * Fuehrt den Schritt fuer ein Spiel oder alle betroffenen Spiele aus: abgelaufenes Fenster => automatische Absage mit Erstattung. Fehler bei einem Spiel stoppen die anderen nicht.
 * `exhausted` nennt die abgesagten Zeilen (Name aus der Nachruecker-Zeit); `released` und `filled` sind immer 0.
 */
export async function runSubstitutes(opts: { matchId?: string; now?: Date } = {}): Promise<SubstituteResult> {
  const now = opts.now ?? new Date();
  const total: SubstituteResult = { released: 0, filled: 0, exhausted: [] };
  let matchIds: string[];
  const until = await resumeUntil();
  if (opts.matchId) matchIds = [opts.matchId];
  else {
    const rows = await db
      .selectDistinct({ id: paymentCharges.matchId })
      .from(paymentCharges)
      .innerJoin(matches, eq(matches.id, paymentCharges.matchId))
      .where(
        and(
          isNull(paymentCharges.slotOf),
          inArray(matches.status, ["lobby", "confirmed"]),
          isNull(matches.cancelRequestedAt),
          isNull(matches.settledAt),
          sql`${matches.startsAt} > ${now}`,
          sql`(${platzOffen} and ${paymentCharges.status} in ('failed', 'requires_action') and ${paymentCharges.graceUntil} is not null and ${windowEndSql(paymentCharges.graceUntil, matches.startsAt, until)} <= ${now})`,
        ),
      );
    matchIds = rows.map((r) => matchIdOf({ matchId: r.id }));
  }
  for (const matchId of matchIds) {
    try {
      const allowed = await prepareReleases(matchId, now); // Netz, nie in einer Transaktion
      if (allowed.size === 0 || !(await fensterAbgelaufen(matchId, now, allowed))) continue;
      // AC-9: Fenster abgelaufen (keine Zahlung) => das Spiel wird AUTOMATISCH abgesagt: System-Absage ohne Akteur und ohne Rollenpruefung, alle bereits Abgebuchten werden ueber den
      // Ablauf aus M3a voll auf die Karte erstattet. Der Text nennt weder Namen noch den Fehlschlag einer einzelnen Abbuchung (AC-20).
      await requestMatchCancel(null, matchId, CANCEL_REASON, now);
      total.exhausted.push(...allowed);
    } catch (error) {
      console.error("runSubstitutes: Fehler bei Spiel", matchId, error instanceof Error ? error.name : "Fehler");
    }
  }
  return total;
}
