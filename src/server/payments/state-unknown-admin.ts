// Admin-Sicht auf "Zahlstand ungeklärt": abgeleitete Liste und der Abgleich auf Knopfdruck. Der Abgleich bucht nie ab, erstattet nie und bricht keinen Versuch ab.
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matches, paymentCharges, users } from "@/db/schema";
import { effectiveGraceEnd } from "@/lib/grace";
import { isOwner } from "@/lib/roles";
import { type Abgleich, abgleichMeldung, nichtBezahlt } from "@/lib/zahlstand";
import { resumeUntil, windowEndAfterResume } from "../pause-resume";
import { audit } from "../audit";
import { DomainError } from "../teams";
import { reconcileKnownIntents } from "./charge-retry";
import { matchIdOf } from "./charge-context";
import { STATE_RECHECK_ACTION, STATE_UNKNOWN_ACTION, zielNamen, type ZahlstandZiel } from "./state-unknown";
import { offeneTurnierZeilen, turnierAbgleich } from "./tournament-charge";

export type ZahlstandEintrag = ZahlstandZiel & { titel: string; startsAt: Date | null; fensterEnde: Date | null; seit: Date; abgleich: { ergebnis: Abgleich; at: Date } | null };

/** Offene Zeilen: gescheitert, Platz nicht vergeben, Spiel weder abgesagt (auch nicht angefordert) noch abgerechnet. */
const offeneZeilen = (matchIds: string[]) =>
  db
    .select({ row: paymentCharges, startsAt: matches.startsAt })
    .from(paymentCharges)
    .innerJoin(matches, eq(matches.id, paymentCharges.matchId))
    .where(and(inArray(paymentCharges.matchId, matchIds), inArray(paymentCharges.status, ["failed", "requires_action"]), isNull(paymentCharges.slotOf), isNull(paymentCharges.resolution), ne(matches.status, "cancelled"), isNull(matches.cancelRequestedAt), isNull(matches.settledAt)));

export async function listZahlstandUnbekannt(): Promise<ZahlstandEintrag[]> {
  const meldungen = await db.select({ entity: auditLog.entity, id: auditLog.entityId, at: auditLog.at }).from(auditLog).where(and(eq(auditLog.action, STATE_UNKNOWN_ACTION), inArray(auditLog.entity, ["match", "tournament"]))).orderBy(desc(auditLog.at));
  const gemeldet = meldungen.filter((m, i) => meldungen.findIndex((x) => x.id === m.id) === i); // je Spiel bzw. Turnier die neueste
  if (gemeldet.length === 0) return [];
  const idsVon = (entity: string) => gemeldet.filter((g) => g.entity === entity).map((g) => g.id);
  const zeilen = [
    ...(idsVon("match").length ? (await offeneZeilen(idsVon("match"))).map((z) => ({ ...z, id: z.row.matchId })) : []),
    ...(idsVon("tournament").length ? await offeneTurnierZeilen(idsVon("tournament")) : []),
  ];
  const abgleiche = await db.select().from(auditLog).where(and(eq(auditLog.action, STATE_RECHECK_ACTION), inArray(auditLog.entityId, gemeldet.map((g) => g.id)))).orderBy(desc(auditLog.at));
  const [pause, jetzt] = [await resumeUntil(), Date.now()];
  const namen = new Map([...(await zielNamen(db, "match", idsVon("match"))), ...(await zielNamen(db, "tournament", idsVon("tournament")))]);
  return gemeldet.flatMap((g) => {
    const eigene = zeilen.filter((z) => z.id === g.id);
    if (eigene.length === 0) return [];
    const startsAt = eigene[0].startsAt;
    const enden = eigene.map((z) => (startsAt ? windowEndAfterResume(effectiveGraceEnd(z.row.graceUntil, startsAt), startsAt, pause) : null)).filter((d): d is Date => d !== null);
    const letzter = abgleiche.find((x) => x.entityId === g.id);
    const stand = letzter ? (letzter.after as { ergebnis: Abgleich }).ergebnis : undefined;
    // geklärt "nicht bezahlt" und noch vor dem Anstoß: der Job ist wieder zuständig
    if (letzter && letzter.at > g.at && nichtBezahlt(stand) && (!startsAt || startsAt.getTime() > jetzt)) return [];
    return [
      {
        entity: g.entity as ZahlstandZiel["entity"],
        id: g.id,
        titel: namen.get(g.id) ?? (g.entity === "match" ? "Spiel" : "Turnier"),
        startsAt,
        fensterEnde: enden.length ? new Date(Math.min(...enden.map((d) => d.getTime()))) : null,
        seit: g.at,
        abgleich: letzter ? { ergebnis: (letzter.after as { ergebnis: Abgleich }).ergebnis, at: letzter.at } : null,
      },
    ];
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// schlechtestes Ergebnis zuerst: eine einzige unklare Zeile hält den Eintrag unklar
const RANG: Abgleich[] = ["abweichung", "unknown", "skip", "open", "go", "booked"];

/** Meldung nach dem Knopf, aus dem Protokoll statt aus der Adresse: nur zur eigenen Abfrage der letzten zwei Minuten. */
export async function meldungNachAbfrage(actorId: string, matchId: string, now: Date = new Date()): Promise<string | null> {
  if (!UUID.test(matchId)) return null;
  const [letzte] = await db.select({ actorId: auditLog.actorId, after: auditLog.after, at: auditLog.at, entity: auditLog.entity }).from(auditLog).where(and(eq(auditLog.action, STATE_RECHECK_ACTION), inArray(auditLog.entity, ["match", "tournament"]), eq(auditLog.entityId, matchId))).orderBy(desc(auditLog.at)).limit(1);
  if (!letzte || letzte.actorId !== actorId || now.getTime() - letzte.at.getTime() > 2 * 60_000) return null;
  const offen = (await listZahlstandUnbekannt()).some((e) => e.id === matchId);
  const entity = letzte.entity === "tournament" ? "tournament" : "match";
  const name = (await zielNamen(db, entity, [matchId])).get(matchId) ?? (entity === "match" ? "Spiel" : "Turnier");
  return abgleichMeldung(name, (letzte.after as { ergebnis: Abgleich }).ergebnis, offen);
}

export async function zahlstandErneutAbfragen(actorId: string, id: string, entity: ZahlstandZiel["entity"] = "match"): Promise<Abgleich> {
  const [actor] = await db.select({ role: users.role, isOwner: users.isOwner, bannedAt: users.bannedAt }).from(users).where(eq(users.id, actorId));
  if (!actor || actor.bannedAt || !isOwner(actor)) throw new DomainError("Das darf nur Admin 1.");
  // nur gemeldete Einträge: sonst wäre der Knopf ein Abgleich für beliebige Spiele oder Turniere
  const [gemeldet] = UUID.test(id) ? await db.select({ id: auditLog.id }).from(auditLog).where(and(eq(auditLog.action, STATE_UNKNOWN_ACTION), eq(auditLog.entity, entity), eq(auditLog.entityId, id))).limit(1) : [];
  const zeilen = !gemeldet ? [] : entity === "match" ? await offeneZeilen([id]) : await offeneTurnierZeilen([id]);
  // abgesagt oder Absage angefordert: dort gehört der Zahlstand dem Erstattungs-Ablauf; ein hier verbuchter später Erfolg würde eine Erstattung auslösen
  if (zeilen.length === 0) throw new DomainError("Dieser Eintrag ist nicht mehr offen.");
  const ergebnisse: Abgleich[] = [];
  for (const { row } of zeilen) {
    ergebnisse.push(
      entity === "match"
        ? await reconcileKnownIntents({ id: row.id, matchId: matchIdOf(row), userId: row.userId, attempt: row.currentAttempt, amountCents: row.amountCents }, row.paymentIntentId, { abbrechen: false })
        : await turnierAbgleich(id, row),
    );
  }
  const ergebnis = RANG.find((r) => ergebnisse.includes(r))!;
  await audit(actorId, STATE_RECHECK_ACTION, entity, id, { after: { ergebnis, zeilen: ergebnisse.length } });
  return ergebnis;
}
