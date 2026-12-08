import { listZahlstandUnbekannt } from "./payments/state-unknown-admin";
import { istGeklaert } from "@/lib/zahlstand";
import { randomUUID } from "node:crypto";
import { berlinMonthRange, toBerlinInputValue } from "@/lib/time";
import { UNMATCHED_THRESHOLD, unmatchedAlertData } from "./payments/unmatched";
import { frozenStage, frozenTournaments } from "./tournaments";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { auditLog, matches, paymentCharges, paymentRefunds, users } from "@/db/schema";
import { expenses, ledgerEntries } from "@/db/schema-finance";
import { euroForCsv, toCsv } from "@/lib/csv";
import { formatEuro } from "@/lib/money";
import { audit } from "./audit";
import { ensureRefundRow } from "./payments/charge";
import { UNKNOWN_OUTCOME } from "./payments/charge-run";
import { OPEN_DISPUTE_STATUSES, RANK as DISPUTE_RANK } from "./payments/dispute-parse";
import { REFUND_WRITTEN_OFF, sendPendingRefunds } from "./payments/refund";
import { creditWallet, totalWalletLiability, trialBalance } from "./ledger";
import { notifyUsers } from "./notifications";
import { cardPaymentsEnabled, paymentsEnabled, tournamentPaymentsActive } from "./settings";
import { formatDateTime } from "@/lib/time";
import { getCardSwitch } from "./payment-switch";
import { DomainError } from "./teams";

type Row = Record<string, unknown>;
const rowsOf = <T extends Row>(result: { rows: unknown[] }) => result.rows as T[];

/** Wie lange eine angeforderte Absage offen sein darf, bevor sie als Alarm gilt. */
export const CANCEL_ALARM_MS = 60 * 60_000;

/**
 * Alarmliste für Admin 1 (nur lesen, 012 M3a): fehlgeschlagene Erstattungen (manuell klären, z. B. charge_disputed), Erstattungen mit unbekanntem Ausgang,
 * Absagen, die seit mehr als CANCEL_ALARM_MS angefordert und nicht abgeschlossen sind, und Abbuchungen mit unbekanntem Ausgang / nach dem Anstoß.
 * Enthält nur IDs und Codes, keine Personendaten.
 */
/** Streitstatus, die als abgeschlossen gelten (alle bekannten ausser den offenen); alles andere, auch ein unbekannter Status, gilt als offen (wie isDisputeOpen). */
const GESCHLOSSENE_STREITSTATUS = Object.keys(DISPUTE_RANK).filter((s) => !(OPEN_DISPUTE_STATUSES as readonly string[]).includes(s));

export async function getRefundAlerts(now: Date = new Date()) {
  const failedRefunds = await db.select({ id: paymentRefunds.id, matchId: paymentRefunds.matchId, code: paymentRefunds.failureCode, amountCents: paymentRefunds.amountCents }).from(paymentRefunds).where(and(eq(paymentRefunds.status, "failed"), sql`${paymentRefunds.failureCode} is distinct from ${REFUND_WRITTEN_OFF}`)); // abgeschrieben (Backlog 192) = aufgelöst, kein Alarm mehr
  const unknownRefunds = await db.select({ id: paymentRefunds.id, matchId: paymentRefunds.matchId }).from(paymentRefunds).where(and(eq(paymentRefunds.status, "pending"), eq(paymentRefunds.failureCode, "unknown_outcome")));
  // Erstattung seit mehr als 24 Stunden ohne Ergebnis (pending): Beginn = Start des aktuellen Versuchs (attempt_started_at, nach einem Neuversuch zuerst der Zeitpunkt des Neuversuchs). Unbekannter Ausgang hat seinen eigenen Alarm.
  const refundsStuck = (
    await db.execute(sql`
      select r.id as id, r.match_id as "matchId" from payment_refunds r
      where r.status = 'pending' and r.failure_code is distinct from ${UNKNOWN_OUTCOME}
        and not (r.tournament_id is not null and r.refund_id is null) -- Turnier-Zeile ohne Stripe-id (nie gesendet): deckt tournamentRefundsOpen, keine Doppelmeldung
        and not exists (select 1 from payment_disputes d where d.charge_id = r.charge_id and d.status not in (${sql.join(GESCHLOSSENE_STREITSTATUS.map((x) => sql`${x}`), sql`, `)})) -- die Abbuchung hat einen OFFENEN Zahlungsstreit (unbekannter Status gilt wie dort als offen): deckt der Streit-Bereich; bei gewonnenem, verlorenem oder geschlossenem Streit zaehlt eine haengende Erstattung weiter
        and coalesce(r.attempt_started_at, (select max(a.at) from audit_log a where a.entity = 'match' and a.entity_id = r.match_id::text and a.action = 'refund.retry' and a.after ->> 'refundRowId' = r.id::text), r.created_at) < ${new Date(now.getTime() - 24 * 3_600_000)}`)
  ).rows as { id: string; matchId: string | null }[];
  // alter Versuch A nachtraeglich erfolgreich bzw. zweiter Erfolg (A und B): Stripe auf Doppelerstattung pruefen (letzte 30 Tage, nur Spiel-IDs)
  const refundLateSuccess = (
    await db.execute(sql`select a.entity_id as "matchId", a.at as at from audit_log a where a.action in ('refund.late_success_old_attempt', 'refund.duplicate_success') and a.at >= ${new Date(now.getTime() - 30 * 86_400_000)} order by a.at desc`)
  ).rows as { matchId: string; at: Date }[];
  // Ein ERFOLG (succeeded), den die Zuordnung ignoriert hat, obwohl die Erstattung zu uns zu gehören scheint (andere Stripe-id, Betrag, PaymentIntent oder Metadaten passen nicht): Geld ist bei Stripe bewegt, bei uns nicht gebucht (Backlog 250 Nachlauf 3).
  // NICHT dabei: unknown_refund und missing_refund_id (z. B. Erstattungen von Hand im Stripe-Dashboard: kein Alarm, sonst Rauschen). Letzte 30 Tage, nur die Stripe-Erstattungs-id, keine Personendaten.
  const refundIgnoredSuccess = (
    await db.execute(sql`select a.entity_id as "refundId", a.after ->> 'reason' as reason, a.at as at from audit_log a where a.action = 'refund.ignored' and a.after ->> 'outcome' = 'succeeded' and a.after ->> 'reason' in ('other_refund', 'amount_mismatch', 'payment_intent_mismatch', 'metadata_mismatch') and a.at >= ${new Date(now.getTime() - 30 * 86_400_000)} order by a.at desc`)
  ).rows as { refundId: string; reason: string; at: Date }[];
  const stuckCancels = await db
    .select({ matchId: matches.id, since: matches.cancelRequestedAt })
    .from(matches)
    .where(and(sql`${matches.cancelRequestedAt} is not null and ${matches.cancelRequestedAt} < ${new Date(now.getTime() - CANCEL_ALARM_MS)}`, sql`${matches.status} in ('lobby', 'confirmed')`));
  const unclearedCharges = await db
    .select({ id: paymentCharges.id, matchId: paymentCharges.matchId, code: paymentCharges.failureCode })
    .from(paymentCharges)
    .where(
      and(
        eq(paymentCharges.status, "pending"),
        // markiert (unknown_outcome, after_start) ODER bei angeforderter Absage gesendet, aber ohne PaymentIntent und ohne Ergebnis (Stripe-Suche ohne Treffer)
        sql`(${paymentCharges.failureCode} in ('unknown_outcome', 'after_start') or (${paymentCharges.paymentIntentId} is null and ${paymentCharges.attemptStartedAt} is not null and exists (select 1 from matches m where m.id = ${paymentCharges.matchId} and m.cancel_requested_at is not null)))`,
      ),
    );
  // M3c-1: technische Zustaende, die KEIN Nachzahlfenster haben und kein Automat anfasst (Admin entscheidet): Schluesselkonflikt bei Stripe, Altzeilen (vor
  // Migration 0039 fehlgeschlagen, ohne Fenster) und ein zweiter erfolgreicher PaymentIntent zur selben Zeile (Doppelabbuchung: manuell erstatten)
  const idempotencyMismatches = await db
    .select({ id: paymentCharges.id, matchId: paymentCharges.matchId })
    .from(paymentCharges)
    .where(and(eq(paymentCharges.status, "failed"), eq(paymentCharges.failureCode, "idempotency_mismatch")));
  const legacyFailed = await db
    .select({ id: paymentCharges.id, matchId: paymentCharges.matchId, code: paymentCharges.failureCode })
    .from(paymentCharges)
    .where(and(inArray(paymentCharges.status, ["failed", "requires_action"]), isNull(paymentCharges.graceUntil), isNull(paymentCharges.slotOf), isNull(paymentCharges.resolution), sql`(${paymentCharges.failureCode} is null or ${paymentCharges.failureCode} not in ('idempotency_mismatch', 'match_closed', 'tournament_closed', 'tournament_cancelled', 'match_cancelled', 'after_start', 'unknown_outcome'))`));
  const duplicateSuccesses = await db
    .select({ matchId: auditLog.entityId, at: auditLog.at })
    .from(auditLog)
    .where(and(eq(auditLog.action, "charge.duplicate_success"), sql`${auditLog.at} > ${new Date(now.getTime() - 30 * 24 * 3_600_000)}`));
  // Turnier auf Karte (012 M5-4): Erstattungen eines Turniers (match_id leer) werden vom Spiel-Ablauf nicht gesendet (kommt mit M5-5): offen = Alarm. Ausserdem haengt ein Turnier, wenn eine
  // Abbuchung gescheitert und das Nachzahlfenster abgelaufen ist, ohne dass jemand reagiert (Absage bei Fensterablauf: M5-5).
  const tournamentRefundsOpen = await db
    .select({ id: paymentRefunds.id })
    .from(paymentRefunds)
    .where(and(isNotNull(paymentRefunds.tournamentId), eq(paymentRefunds.status, "pending"), isNull(paymentRefunds.refundId), sql`${paymentRefunds.createdAt} <= ${new Date(now.getTime() - 30 * 60_000)}`)); // der Versand laeuft im Job (M5-5); Alarm erst, wenn eine Erstattung 30 Minuten unversendet liegt
  const tournamentChargeStuck = (
    await db.execute<{ id: string }>(sql`select distinct c.tournament_id as id from payment_charges c join tournaments t on t.id = c.tournament_id
      where c.tournament_id is not null and c.status in ('failed', 'requires_action') and t.status = 'payment' and coalesce(c.failure_code, '') not in ('tournament_closed', 'tournament_cancelled') and (c.grace_until is null or c.grace_until <= ${now})`)
  ).rows;
  // Zweite stille Haengerlage (Delta-Review): Zahlungsphase, ALLE Teams bereit, die Frist ist erreicht, aber es gibt keine Abbuchungszeilen (z. B. Karte nach "Bereit" entfernt, Zusage/Halle fehlt).
  // Nur im Kartenmodell (Schalter EIN, kein Guthaben im Turnier, nicht kostenlos): sonst waeren Guthabenturniere falsch positiv.
  // spaete Zahlung nach Absage (Plan T-9): eine Abbuchung eines abgesagten Turniers ist doch noch gelungen (sofort voll erstattet, Audit refund.auto): sichtbar machen
  const tournamentLatePayments = (
    await db.select({ id: auditLog.entityId }).from(auditLog).where(and(eq(auditLog.action, "refund.auto"), eq(auditLog.entity, "tournament"), sql`${auditLog.at} > ${new Date(now.getTime() - 30 * 24 * 3_600_000)}`))
  );
  // offene Zahlungsversuche eines ABGESAGTEN Turniers, die der Job seit ueber einer Stunde nicht beenden konnte (Stripe nicht erreichbar, Zahlung laeuft noch)
  const tournamentOpenIntents = (
    await db.execute<{ id: string }>(sql`select distinct c.tournament_id as id from payment_charges c join tournaments t on t.id = c.tournament_id
      where t.status = 'cancelled' and c.status in ('pending', 'requires_action') and c.payment_intent_id is not null and c.updated_at <= ${new Date(now.getTime() - 3_600_000)}`)
  ).rows;
  // eingefrorene Turniere bei Schalter AUS (Backlog 141): ab 6 h nach dem Zeitpunkt, an dem der Job sonst gehandelt haette; verschwindet bei Schalter AN oder Absage
  const tournamentFrozen = (await frozenTournaments(db, now)).filter((f) => frozenStage(now, f.since) !== undefined);
  const unmatched = await unmatchedAlertData(db, now); // Backlog 118: erfolgreiche Zahlung ohne Zuordnung sofort, andere unbekannte Ereignisse erst ab der Schwelle
  const tournamentWaitsForCards = (await tournamentPaymentsActive())
    ? (
        await db.execute<{ id: string }>(sql`select t.id from tournaments t
          where t.status = 'payment' and t.bracket_generated_at is null and t.settled_at is null and t.starts_at > ${now} and t.starts_at - interval '48 hours' <= ${now}
            and coalesce(t.total_cents, 1) > 0 and coalesce(t.final_share_cents, 1) > 0
            and not exists (select 1 from payment_charges c where c.tournament_id = t.id)
            and not exists (select 1 from tournament_players p where p.tournament_id = t.id and p.paid_cents > 0)
            and (select count(*) from tournament_teams x where x.tournament_id = t.id and x.paid_ready_at is not null) = t.max_teams
            and (select max(x.paid_ready_at) from tournament_teams x where x.tournament_id = t.id) <= ${new Date(now.getTime() - 10 * 60_000)}`)
      ).rows
    : [];
  return { failedRefunds, unknownRefunds, refundsStuck, refundLateSuccess, refundIgnoredSuccess, stuckCancels, unclearedCharges, idempotencyMismatches, legacyFailed, duplicateSuccesses, tournamentRefundsOpen, tournamentChargeStuck, tournamentWaitsForCards, tournamentLatePayments, tournamentOpenIntents, unmatched, tournamentFrozen };
}

export type Period = { from: Date; to: Date };

/** "2026-11" -> Anfang und Ende des Berliner Kalendermonats als UTC-Zeitpunkte (Backlog 267). Nicht darstellbare Jahre ergeben null. */
export function monthPeriod(month: string): Period | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null; // berlinMonthRange nähme sonst still den aktuellen Monat
  const { from, to } = berlinMonthRange(month);
  return from && to ? { from, to } : null;
}

export function currentMonth(now = new Date()): string {
  return berlinMonthRange(undefined, now).month;
}

export async function overview(period: Period) {
  await connection();
  const [r] = rowsOf<{
    revenue: number;
    venue_cost: number;
    fees: number;
    promo: number;
    topups: number;
    refunds: number;
    chargebacks: number;
  }>(
    await db.execute(sql`
      select
        (coalesce(sum(case when credit_account in ('revenue', 'commission') then amount_cents else 0 end), 0) - coalesce(sum(case when debit_account in ('revenue', 'commission') then amount_cents else 0 end), 0))::int as revenue,
        (coalesce(sum(case when debit_account = 'venue_cost' then amount_cents else 0 end), 0) - coalesce(sum(case when credit_account = 'venue_cost' then amount_cents else 0 end), 0))::int as venue_cost,
        (coalesce(sum(case when debit_account = 'fees' then amount_cents else 0 end), 0) - coalesce(sum(case when credit_account = 'fees' then amount_cents else 0 end), 0))::int as fees,
        (coalesce(sum(case when debit_account = 'promo' then amount_cents else 0 end), 0) - coalesce(sum(case when credit_account = 'promo' then amount_cents else 0 end), 0))::int as promo,
        coalesce(sum(case when kind = 'topup' then amount_cents else 0 end), 0)::int as topups,
        -- Erstattungen netto: eine spaet gescheiterte Erstattung wird per adjustment mit reverses_entry_id zurueckgenommen und zaehlt dann nicht mehr (im Monat der Ruecknahme abgezogen)
        coalesce(sum(case
          when kind = 'refund' then amount_cents
          when kind = 'adjustment' and exists (select 1 from ledger_entries o where o.id = ledger_entries.reverses_entry_id and o.kind = 'refund') then -amount_cents
          else 0 end), 0)::int as refunds,
        coalesce(sum(case when kind = 'chargeback' then amount_cents else 0 end), 0)::int as chargebacks
      from ledger_entries where at >= ${period.from} and at < ${period.to}`),
  );
  const [played] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int as n from matches where status = 'played' and starts_at >= ${period.from} and starts_at < ${period.to}`));
  const margin = r.revenue - r.venue_cost - r.fees - r.promo;
  return {
    revenueCents: r.revenue,
    venueCostCents: r.venue_cost,
    feesCents: r.fees,
    promoCents: r.promo,
    topupsCents: r.topups,
    refundsCents: r.refunds,
    chargebacksCents: r.chargebacks,
    marginCents: margin,
    playedMatches: played.n,
    liabilityCents: await totalWalletLiability(),
  };
}

/**
 * EINE Rechenstelle für Einnahmen, Hallenkosten und Marge je Spiel (012 M6b 1c-iii): Spieleliste und Detailseite lesen beide hier, die Übersicht summiert dieselben Konten.
 * Einnahmen = Konten revenue + commission netto (Provisionsmodell: nur die Provision, die Hallenmiete auf venue_payable ist durchlaufendes Geld und KEIN Ertrag).
 * Kontenzuordnung und Einnahmen-Ausweis des Kartenmodells sind VORLÄUFIG (Steuerberater-Liste docs/loop/FEHLT-NOCH.md, "Kontenzuordnung Kartenmodell: Einnahmen-Ausweis"); Beträge sind ganze Cent, keine Rundung hier.
 */
export type MatchMoney = { revenueCents: number; costCents: number; marginCents: number; passThroughCents: number };
export async function matchMoneyOf(matchIds: string[]): Promise<Map<string, MatchMoney>> {
  const out = new Map<string, MatchMoney>();
  if (matchIds.length === 0) return out;
  const rows = rowsOf<{ match_id: string; revenue: number; cost: number; pass: number }>(
    await db.execute(sql`
      select match_id,
        (coalesce(sum(case when credit_account in ('revenue', 'commission') then amount_cents else 0 end), 0) - coalesce(sum(case when debit_account in ('revenue', 'commission') then amount_cents else 0 end), 0))::int as revenue,
        (coalesce(sum(case when debit_account = 'venue_cost' then amount_cents else 0 end), 0) - coalesce(sum(case when credit_account = 'venue_cost' then amount_cents else 0 end), 0))::int as cost,
        (coalesce(sum(case when credit_account = 'venue_payable' then amount_cents else 0 end), 0) - coalesce(sum(case when debit_account = 'venue_payable' then amount_cents else 0 end), 0))::int as pass
      from ledger_entries where match_id in (${sql.join(matchIds.map((id) => sql`${id}::uuid`), sql`, `)}) group by match_id`),
  );
  for (const r of rows) out.set(r.match_id, { revenueCents: r.revenue, costCents: r.cost, marginCents: r.revenue - r.cost, passThroughCents: r.pass });
  for (const id of matchIds) if (!out.has(id)) out.set(id, { revenueCents: 0, costCents: 0, marginCents: 0, passThroughCents: 0 });
  return out;
}

export type MatchFinanceRow = {
  id: string;
  startsAt: Date;
  status: string;
  homeName: string;
  awayName: string;
  priceCents: number | null;
  finalShareCents: number | null;
  payers: number;
  revenueCents: number;
  costCents: number;
  marginCents: number;
};

/** Einnahmen, Hallenkosten und Marge je Spiel im Zeitraum (nur Spiele mit Buchungen). */
export async function listMatchFinance(period: Period): Promise<MatchFinanceRow[]> {
  await connection();
  const rows = rowsOf<{ id: string; starts_at: Date; status: string; home: string; away: string; price_cents: number | null; final_share_cents: number | null; payers: number }>(
    await db.execute(sql`
      select m.id, m.starts_at, m.status, h.name as home, a.name as away, m.price_cents, m.final_share_cents,
        (select count(*)::int from match_participants p where p.match_id = m.id and (p.paid_cents > 0 or p.card_status = 'charged')) as payers
      from matches m
      join teams h on h.id = m.home_team_id
      join teams a on a.id = m.away_team_id
      where m.starts_at >= ${period.from} and m.starts_at < ${period.to}
        and exists (select 1 from ledger_entries l where l.match_id = m.id)
      order by m.starts_at desc limit 200`),
  );
  const money = await matchMoneyOf(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    startsAt: new Date(r.starts_at),
    status: r.status,
    homeName: r.home,
    awayName: r.away,
    priceCents: r.price_cents,
    finalShareCents: r.final_share_cents,
    payers: r.payers,
    revenueCents: money.get(r.id)!.revenueCents,
    costCents: money.get(r.id)!.costCents,
    marginCents: money.get(r.id)!.marginCents,
  }));
}

export type VenueCommissionRow = { venueId: string; name: string; commissionCents: number; feesCents: number; restCents: number; minus: boolean };

/**
 * Provision, Zahlungsgebühren und Rest je Halle im Zeitraum (Vertrag 009 M2, AC-15), nur Spiele im Provisionsmodell. Provision = Konto commission netto (Stornos und Bonus eingerechnet),
 * Gebühren = Konto fees der Spiele dieser Halle. Eine Halle im Minus (Rest unter 0) wird markiert: der Admin warnt, statt zu begrenzen.
 */
export async function venueCommissionOverview(period: Period): Promise<VenueCommissionRow[]> {
  await connection();
  const rows = rowsOf<{ id: string; name: string; commission: number; fees: number }>(
    await db.execute(sql`
      select v.id, v.name,
        coalesce((select sum(case when l.credit_account = 'commission' then l.amount_cents else 0 end) - sum(case when l.debit_account = 'commission' then l.amount_cents else 0 end)
                  from ledger_entries l join matches m on m.id = l.match_id where m.venue_id = v.id and l.at >= ${period.from} and l.at < ${period.to}), 0)::int as commission,
        coalesce((select sum(case when l.debit_account = 'fees' then l.amount_cents else 0 end) - sum(case when l.credit_account = 'fees' then l.amount_cents else 0 end)
                  from ledger_entries l join matches m on m.id = l.match_id where m.venue_id = v.id and m.ledger_model = 'commission' and l.at >= ${period.from} and l.at < ${period.to}), 0)::int as fees
      from venues v
      where exists (select 1 from matches m join ledger_entries l on l.match_id = m.id where m.venue_id = v.id and m.ledger_model = 'commission')
      order by v.name`),
  );
  return rows.map((r) => ({ venueId: r.id, name: r.name, commissionCents: r.commission, feesCents: r.fees, restCents: r.commission - r.fees, minus: r.commission - r.fees < 0 }));
}

export type PlayerFinanceRow = { userId: string; name: string; email: string; paidCents: number; refundedCents: number; netCents: number; walletNetCents: number; cardNetCents: number; cardRefundableCents: number; pendingRefundCents: number; inLobby: boolean; hasPaidNow: boolean };

/**
 * Wer hat für dieses Spiel bezahlt, wie viel kam zurück, was ist offen. Zwei Quellen: das Guthaben-Hauptbuch (Altmodell, wallet-Konten) UND das Kartenmodell:
 * bezahlt = erfolgreiche Abbuchungen (payment_charges, Zahler = Übernehmer, sonst der Spieler), zurück = erfolgreiche Erstattungen (payment_refunds) dieser Abbuchungen, offen = Erstattung pending.
 */
export async function playerFinance(matchId: string): Promise<PlayerFinanceRow[]> {
  await connection();
  const rows = rowsOf<{ user_id: string; name: string; email: string; wallet_paid: number; wallet_refunded: number; card_paid: number; card_refunded: number; pending: number | null; card_pending: number; card_open: number; in_lobby: boolean; paid_now: number | null }>(
    await db.execute(sql`
      with wallet as (
        select coalesce(debit_user_id, credit_user_id) as user_id,
          sum(case when debit_account = 'wallet' then amount_cents else 0 end)::int as paid,
          sum(case when credit_account = 'wallet' then amount_cents else 0 end)::int as refunded
        from ledger_entries where match_id = ${matchId} and (debit_account = 'wallet' or credit_account = 'wallet')
        group by 1
      ), card as (
        select coalesce(c.payer_user_id, c.user_id) as user_id,
          sum(case when c.status = 'succeeded' then c.amount_cents else 0 end)::int as paid,
          coalesce(sum((select coalesce(sum(r.amount_cents), 0) from payment_refunds r where r.charge_id = c.id and r.status = 'succeeded')), 0)::int as refunded,
          coalesce(sum((select coalesce(sum(r.amount_cents), 0) from payment_refunds r where r.charge_id = c.id and r.status = 'pending')), 0)::int as pending,
          coalesce(sum(case when c.status = 'succeeded' and not exists (select 1 from payment_refunds r where r.charge_id = c.id) then c.amount_cents else 0 end), 0)::int as open
        from payment_charges c where c.match_id = ${matchId}
        group by 1
      )
      select u.id as user_id, u.name, u.email,
        coalesce(w.paid, 0) as wallet_paid, coalesce(w.refunded, 0) as wallet_refunded,
        coalesce(k.paid, 0) as card_paid, coalesce(k.refunded, 0) as card_refunded, coalesce(k.pending, 0) as card_pending, coalesce(k.open, 0) as card_open,
        pr.amount_cents as pending, (p.user_id is not null) as in_lobby, p.paid_cents as paid_now
      from users u
      left join wallet w on w.user_id = u.id
      left join card k on k.user_id = u.id
      left join pending_refunds pr on pr.match_id = ${matchId} and pr.user_id = u.id
      left join match_participants p on p.match_id = ${matchId} and p.user_id = u.id
      where w.user_id is not null or k.user_id is not null or p.user_id is not null or pr.user_id is not null
      order by u.name`),
  );
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    email: r.email,
    paidCents: r.wallet_paid + r.card_paid,
    refundedCents: r.wallet_refunded + r.card_refunded,
    netCents: r.wallet_paid - r.wallet_refunded + r.card_paid - r.card_refunded,
    walletNetCents: r.wallet_paid - r.wallet_refunded,
    cardNetCents: r.card_paid - r.card_refunded,
    cardRefundableCents: r.card_open,
    pendingRefundCents: (r.pending ?? 0) + r.card_pending,
    inLobby: r.in_lobby,
    hasPaidNow: (r.paid_now ?? 0) > 0 || r.card_paid - r.card_refunded > 0, // Guthaben-Anteil bezahlt ODER Kartenabbuchung netto offen (nach voller Erstattung nicht mehr)
  }));
}

export async function matchEntries(matchId: string) {
  await connection();
  return db
    .select({
      id: ledgerEntries.id,
      at: ledgerEntries.at,
      kind: ledgerEntries.kind,
      amountCents: ledgerEntries.amountCents,
      debit: ledgerEntries.debitAccount,
      credit: ledgerEntries.creditAccount,
      reason: ledgerEntries.reason,
      userName: sql<string | null>`(select name from users where id = coalesce(${ledgerEntries.debitUserId}, ${ledgerEntries.creditUserId}))`,
    })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.matchId, matchId))
    .orderBy(ledgerEntries.at);
}

export async function matchHeader(matchId: string) {
  await connection();
  if (!/^[0-9a-f-]{36}$/i.test(matchId)) return null;
  const rows = rowsOf<{ id: string; starts_at: Date; status: string; home: string; away: string; price_cents: number | null; cost_cents: number | null; final_share_cents: number | null; settled_at: Date | null }>(
    await db.execute(sql`
      select m.id, m.starts_at, m.status, h.name as home, a.name as away, m.price_cents, m.cost_cents, m.final_share_cents, m.settled_at
      from matches m join teams h on h.id = m.home_team_id join teams a on a.id = m.away_team_id where m.id = ${matchId}`),
  );
  const r = rows[0];
  return r ? { id: r.id, startsAt: new Date(r.starts_at), status: r.status, home: r.home, away: r.away, priceCents: r.price_cents, costCents: r.cost_cents, finalShareCents: r.final_share_cents, settledAt: r.settled_at ? new Date(r.settled_at) : null } : null;
}

/**
 * Ausnahme-Erstattung durch Finanz (z. B. kurzfristige Absage aus gutem Grund).
 * Kartenspiel (012 M6b 1c-iii): erstattet wird die GANZE Abbuchung des Zahlers auf die Karte (payment_refunds, Stripe-Refund über die bestehende Erstattungs-Pipeline; Rückbuchung im Hauptbuch erst
 * mit der Bestätigung). Teilbeträge gibt es noch nicht: der Index payment_refunds_charge_idx erlaubt je Abbuchung nur EINE Erstattung (Teilbeträge brauchen eine Schemaänderung, eigene Backlog-Zeile).
 * Eine zweite Erstattung derselben Abbuchung wird mit klarer Meldung abgelehnt; scheitert Stripe, bleibt die Zeile failed und erscheint als Alarm für Admin 1 (kein Guthaben-Fallback).
 * Altmodell (Guthaben, nur bis 1c-ii): höchstens der netto bezahlte Betrag, Gutschrift aufs Guthaben.
 */
export async function manualRefund(actorId: string, matchId: string, userId: string, cents: number, reason: string) {
  const text = reason.trim();
  if (text.length < 3) throw new DomainError("Bitte einen Grund angeben.");
  if (!Number.isInteger(cents) || cents <= 0) throw new DomainError("Bitte einen gültigen Betrag angeben.");
  let sentCharges: string[] = [];
  await db.transaction(async (tx) => {
    // Sperrreihenfolge Spiel -> Zahlungszeile -> Nutzer (wie die Absage in refund.ts, Backlog 144): sonst Deadlock-Zyklus mit Absage/Webhook (500 statt Meldung)
    const [game] = await tx.select({ id: matches.id }).from(matches).where(eq(matches.id, matchId)).for("update");
    if (!game) throw new DomainError("Spiel nicht gefunden.");
    // Kartenabbuchungen dieses Zahlers für dieses Spiel (Zahler = Übernehmer, sonst der Spieler)
    const charges = await tx
      .select()
      .from(paymentCharges)
      .where(and(eq(paymentCharges.matchId, matchId), eq(paymentCharges.status, "succeeded"), sql`coalesce(${paymentCharges.payerUserId}, ${paymentCharges.userId}) = ${userId}`))
      .for("update");
    if (charges.length > 0) {
      const existing = await tx.select({ chargeId: paymentRefunds.chargeId }).from(paymentRefunds).where(inArray(paymentRefunds.chargeId, charges.map((c) => c.id)));
      const done = new Set(existing.map((r) => r.chargeId));
      const open = charges.filter((c) => !done.has(c.id));
      if (open.length === 0) throw new DomainError("Für diese Abbuchung gibt es schon eine Erstattung (angefordert, erfolgreich oder fehlgeschlagen). Eine zweite Erstattung wird nicht angelegt; bei einer fehlgeschlagenen klärt Admin 1 sie manuell.");
      const total = open.reduce((sum, c) => sum + c.amountCents, 0);
      if (cents !== total) throw new DomainError(`Eine Ausnahme-Erstattung geht nur für die ganze Abbuchung: ${formatEuro(total)} (Teilbeträge sind noch nicht möglich).`);
      for (const c of open) await ensureRefundRow(tx, c, `Ausnahme-Erstattung: ${text}`);
      // Zahlungsstreit: ensureRefundRow legt bei offenem oder verlorenem Streit eine Zeile cancelled_dispute an, an Stripe geht nichts: klare Ablehnung, die Transaktion rollt zurück (kein Audit, keine Mitteilung)
      const rows = await tx.select({ status: paymentRefunds.status }).from(paymentRefunds).where(inArray(paymentRefunds.chargeId, open.map((c) => c.id)));
      if (rows.some((r) => r.status === "cancelled_dispute")) throw new DomainError("Zu dieser Abbuchung läuft oder lief ein Zahlungsstreit: eine Erstattung ist nicht möglich. Bitte den Streit im Bereich Zahlungsstreit klären.");
      await audit(actorId, "payment.manual_refund", "match", matchId, { after: { userId, cents, charges: open.length, reason: text } }, tx);
      await notifyUsers([userId], { type: "payment", title: "Erstattung", body: `Eine Erstattung von ${formatEuro(cents)} auf deine Karte wurde angefordert (${text}).`, url: "/app" }, tx);
      sentCharges = open.map((c) => c.id);
      return;
    }
    // Altmodell (Guthaben): Nutzer zuletzt und nur FOR NO KEY UPDATE (nach dem Spiel, Backlog 144)
    const [lock] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("no key update");
    if (!lock) throw new DomainError("Nutzer nicht gefunden.");
    // Sitzplatz einer Übernahme: bezahlt hat ein anderer, der Zahler bekommt die Erstattung
    const [covered] = await tx
      .select({ id: paymentCharges.id })
      .from(paymentCharges)
      .where(and(eq(paymentCharges.matchId, matchId), eq(paymentCharges.status, "succeeded"), eq(paymentCharges.userId, userId), isNotNull(paymentCharges.payerUserId), sql`${paymentCharges.payerUserId} <> ${userId}`))
      .limit(1);
    if (covered) throw new DomainError("Dieser Spieler hat nichts bezahlt: sein Platz wurde von einer anderen Person bezahlt (Übernahme). Bitte beim Zahler erstatten.");
    const [net] = rowsOf<{ net: number }>(
      await tx.execute(sql`
        select (coalesce(sum(case when debit_account = 'wallet' and debit_user_id = ${userId} then amount_cents else 0 end), 0)
              - coalesce(sum(case when credit_account = 'wallet' and credit_user_id = ${userId} then amount_cents else 0 end), 0))::int as net
        from ledger_entries where match_id = ${matchId}`),
    );
    if (cents > net.net) throw new DomainError(`Es können höchstens ${formatEuro(Math.max(net.net, 0))} erstattet werden (so viel hat die Person für dieses Spiel netto bezahlt).`);
    await creditWallet(tx, userId, { from: "revenue", amountCents: cents, kind: "refund", matchId, reason: `Ausnahme-Erstattung: ${text}`, idempotencyKey: `manual-refund:${randomUUID()}`, actorId });
    await audit(actorId, "wallet.manual_refund", "match", matchId, { after: { userId, cents, reason: text } }, tx);
    await notifyUsers([userId], { type: "payment", title: "Erstattung", body: `${formatEuro(cents)} wurden dir erstattet (${text}).`, url: "/app" }, tx);
  });
  if (sentCharges.length === 0) return;
  // Nach dem Commit senden (Stripe-Aufruf nie in der Datenbank-Transaktion). sendPendingRefunds versendet bewusst ALLE ausstehenden Erstattungen dieses Spiels (auch eine laufende Absage); scheitert der Versand,
  // holt der Job runRefunds es nach. Danach den Zustand der Zeile lesen: abgelehnt = klare Meldung (Alarm für Admin 1 besteht), sonst "angefordert" (die Bestätigung kommt von Stripe).
  await sendPendingRefunds(matchId).catch(() => undefined);
  const after = await db.select({ status: paymentRefunds.status, code: paymentRefunds.failureCode }).from(paymentRefunds).where(inArray(paymentRefunds.chargeId, sentCharges));
  if (after.some((r) => r.status === "failed")) throw new DomainError("Stripe hat die Erstattung abgelehnt (Code " + (after.find((r) => r.status === "failed")?.code ?? "unbekannt") + "). Admin 1 klärt sie manuell (Alarm angelegt).");
}

export async function listExpenses(period: Period) {
  await connection();
  return db
    .select({
      id: expenses.id,
      paidOn: expenses.paidOn,
      kind: expenses.kind,
      amountCents: expenses.amountCents,
      note: expenses.note,
      receiptUrl: expenses.receiptUrl,
      matchId: expenses.matchId,
      homeName: sql<string | null>`(select name from teams where id = (select home_team_id from matches where id = ${expenses.matchId}))`,
      awayName: sql<string | null>`(select name from teams where id = (select away_team_id from matches where id = ${expenses.matchId}))`,
    })
    .from(expenses)
    .where(and(gte(expenses.createdAt, period.from), lt(expenses.createdAt, period.to)))
    .orderBy(desc(expenses.createdAt))
    .limit(200);
}

/** Kontenbewegungen als CSV für den Steuerberater. */
export async function exportLedgerCsv(period: Period): Promise<string> {
  const rows = rowsOf<{ at: Date; id: string; kind: string; debit_account: string; credit_account: string; amount_cents: number; match: string | null; payment_id: string | null; email: string | null; reason: string | null }>(
    await db.execute(sql`
      select l.at, l.id, l.kind, l.debit_account, l.credit_account, l.amount_cents, concat(h.name, ' gegen ', a.name) as match, l.payment_id,
        (select email from users where id = coalesce(l.debit_user_id, l.credit_user_id)) as email, l.reason
      from ledger_entries l
      left join matches m on m.id = l.match_id
      left join teams h on h.id = m.home_team_id
      left join teams a on a.id = m.away_team_id
      where l.at >= ${period.from} and l.at < ${period.to}
      order by l.at, l.id`),
  );
  return toCsv([
    // "Datum" bleibt unveraendert UTC (Steuerberater); "Datum Berlin" steht am Ende und passt zur Monatsauswahl
    ["Datum", "Buchungs-ID", "Art", "Soll", "Haben", "Betrag EUR", "Spiel", "Zahlungs-ID", "Nutzer", "Grund", "Datum Berlin"],
    ...rows.map((r) => [new Date(r.at).toISOString(), r.id, r.kind, r.debit_account, r.credit_account, euroForCsv(r.amount_cents), r.match, r.payment_id, r.email, r.reason, toBerlinInputValue(new Date(r.at)).replace("T", " ")]),
  ]);
}

// ---------------------------------------------------------------------------------------------
// Alarme
// ---------------------------------------------------------------------------------------------

export type Alert = { code: string; severity: "high" | "medium"; title: string; detail: string; href?: string };

/**
 * Kartenzahlungen (Vertrag 012, Review PR #107): die Alarmliste getRefundAlerts war nirgends sichtbar. Hier wird sie in Alarme fuer die Finanzseite uebersetzt (nur Anzahl und Spiel-IDs,
 * keine Personendaten). Alles, was ein Automat NICHT loest und Geld oder einen haengenden Ablauf betrifft: Doppelabbuchung, fehlgeschlagene/ungeklaerte Erstattung, haengende Absage,
 * ungeklaerte Abbuchung, Schluesselkonflikt, Altzeile ohne Fenster.
 */
export function cardAlertsFrom(ra: Omit<Awaited<ReturnType<typeof getRefundAlerts>>, "tournamentRefundsOpen" | "tournamentChargeStuck" | "tournamentWaitsForCards" | "tournamentLatePayments" | "tournamentOpenIntents" | "unmatched" | "tournamentFrozen" | "refundsStuck" | "refundLateSuccess" | "refundIgnoredSuccess"> & Partial<Pick<Awaited<ReturnType<typeof getRefundAlerts>>, "tournamentRefundsOpen" | "tournamentChargeStuck" | "tournamentWaitsForCards" | "tournamentLatePayments" | "tournamentOpenIntents" | "unmatched" | "tournamentFrozen" | "refundsStuck" | "refundLateSuccess" | "refundIgnoredSuccess">>): Alert[] {
  const out: Alert[] = [];
  const add = (code: string, n: number, title: string, detail: string) => {
    if (n > 0) out.push({ code, severity: "high", title: `${title} (${n})`, detail });
  };
  add("card:duplicate-success", ra.duplicateSuccesses.length, "Doppelte Abbuchung", "Zu einer Zahlung ging ein zweiter erfolgreicher PaymentIntent ein (letzte 30 Tage). Bitte pruefen, ob die Erstattung durch ist (Stripe-Dashboard).");
  add("card:failed-refunds", ra.failedRefunds.length, "Erstattung fehlgeschlagen", "Eine Erstattung auf die Karte ist gescheitert und muss manuell geklaert werden.");
  add("card:unknown-refunds", ra.unknownRefunds.length, "Erstattung mit unbekanntem Ausgang", "Der Ausgang einer Erstattung ist bei Stripe unklar.");
  add("card:refund-stuck", ra.refundsStuck?.length ?? 0, "Erstattung ohne Ergebnis", "Eine Erstattung ist seit ueber 24 Stunden bei Stripe oder bei uns offen (pending ohne Ergebnis). Bitte im Stripe-Dashboard pruefen und ggf. neu versuchen oder abschreiben.");
  add("card:refund-late-success", ra.refundLateSuccess?.length ?? 0, "Erstattung nachtraeglich oder doppelt erfolgreich", "Ein frueherer Erstattungsversuch ist nachtraeglich erfolgreich gewesen, oder ein Neuversuch ebenfalls (letzte 30 Tage). Es wurde nur einmal gebucht; bitte im Stripe-Dashboard pruefen, ob doppelt erstattet wurde (Stripe begrenzt die Summe auf den Zahlungsbetrag). Der Alarm bleibt 30 Tage sichtbar und kann noch nicht quittiert werden (je Erstattung und zweiter Stripe-id nur ein Eintrag).");
  add("card:refund-ignored-success", ra.refundIgnoredSuccess?.length ?? 0, "Erfolgsmeldung zu einer Erstattung nicht zugeordnet", "Stripe hat eine Erstattung als erfolgreich gemeldet, die wir keiner offenen Erstattung zuordnen konnten (andere Stripe-id, Betrag oder Zahlung; letzte 30 Tage). Bei Stripe ist Geld bewegt, bei uns nicht gebucht: bitte im Stripe-Dashboard pruefen. Der Alarm bleibt 30 Tage sichtbar.");
  add("card:stuck-cancels", ra.stuckCancels.length, "Absage haengt", "Eine angeforderte Absage ist seit Stunden nicht abgeschlossen.");
  add("card:uncleared-charges", ra.unclearedCharges.length, "Abbuchung ungeklaert", "Eine Abbuchung hat keinen bekannten Ausgang (unknown_outcome, nach dem Anstoss, Stripe-Suche ohne Treffer).");
  add("card:idempotency-mismatch", ra.idempotencyMismatches.length, "Abbuchung mit Schluesselkonflikt", "Ein Versuch ist am Idempotenzschluessel gescheitert und wird von keinem Automaten angefasst.");
  add("card:tournament-refund-open", ra.tournamentRefundsOpen?.length ?? 0, "Turnier-Erstattung offen", "Eine Erstattung zu einem Turnier liegt seit ueber 30 Minuten unversendet (Job, Stripe oder Konto pruefen). Bitte klaeren oder manuell erstatten.");
  add("card:tournament-charge-stuck", ra.tournamentChargeStuck?.length ?? 0, "Turnier haengt nach gescheiterter Abbuchung", "Bei einem Turnier ist eine Abbuchung gescheitert und das Nachzahlfenster abgelaufen. Das Turnier ist weder gebucht noch abgesagt. Bitte entscheiden (Absage mit Erstattung).");
  add("card:tournament-waits-for-cards", ra.tournamentWaitsForCards?.length ?? 0, "Turnier wartet auf Karten", "Alle Teams sind bereit und die Frist ist erreicht, aber es gibt keine Abbuchung (Karte fehlt, Halle oder Zusage fehlt). Das Turnier haengt in der Zahlungsphase.");
  add("card:unmatched-success", ra.unmatched?.succeeded.length ?? 0, "Zahlung ohne Buchung", "Eine erfolgreiche Stripe-Zahlung konnte keiner Abbuchung zugeordnet werden (echtes Geld ohne Buchung, letzte 30 Tage). Bitte im Stripe-Dashboard pruefen und gegebenenfalls erstatten.");
  add("card:unmatched-events", (ra.unmatched?.others24h ?? 0) > UNMATCHED_THRESHOLD ? ra.unmatched!.others24h : 0, "Viele unbekannte Zahlungsereignisse", "In den letzten 24 Stunden gab es mehr als " + UNMATCHED_THRESHOLD + " Zahlungsereignisse ohne Zuordnung. Bitte Webhook und Stripe-Konto pruefen.");
  add("card:tournament-frozen", ra.tournamentFrozen?.length ?? 0, "Turnier eingefroren (Kartenmodell aus)", "Ein Turnier waere bei eingeschaltetem Kartenmodell abgebucht oder abgesagt worden und bleibt seit ueber 6 Stunden stehen. Bitte entscheiden: Schalter einschalten oder das Turnier absagen (keine automatische Absage).");
  add("card:tournament-open-intent", ra.tournamentOpenIntents?.length ?? 0, "Offene Zahlung bei abgesagtem Turnier", "Bei einem abgesagten Turnier ist ein Zahlungsversuch seit ueber einer Stunde offen und konnte nicht abgebrochen werden (Stripe pruefen, ggf. manuell abbrechen oder erstatten).");
  add("card:tournament-late-payment", ra.tournamentLatePayments?.length ?? 0, "Spaete Zahlung nach Turnier-Absage", "Eine Abbuchung eines abgesagten Turniers ist doch noch gelungen und wurde sofort voll erstattet (letzte 30 Tage). Bitte pruefen, ob die Erstattung durch ist.");
  add("card:legacy-failed", ra.legacyFailed.length, "Altzeile ohne Nachzahlfenster", "Eine fehlgeschlagene Abbuchung aus der Zeit vor dem Nachzahlfenster wird nicht automatisch bearbeitet.");
  return out;
}

export async function getAlerts(): Promise<Alert[]> {
  await connection();
  const alerts: Alert[] = [];
  const now = new Date();

  const ungeklaert = (await listZahlstandUnbekannt()).filter((e) => !istGeklaert(e.startsAt, now, e.abgleich?.ergebnis));
  if (ungeklaert.length > 0) alerts.push({ code: "card:state-unknown", severity: "high", title: `Zahlstand ungeklärt (${ungeklaert.length})`, detail: "Beim Anbieter war der Stand einer Abbuchung nicht abfragbar. Es wird nichts abgesagt oder erstattet.", href: "/admin/finanzen#zahlstand-ungeklaert" });

  const tb = await trialBalance();
  if (!tb.balanced) alerts.push({ code: "unbalanced", severity: "high", title: "Saldenprobe stimmt nicht", detail: `Soll ${formatEuro(tb.totalDebit)} und Haben ${formatEuro(tb.totalCredit)} sind verschieden.`, href: "/admin/finanzen" });

  const losses = await listMatchFinance({ from: new Date(now.getTime() - 60 * 86_400_000), to: new Date(now.getTime() + 86_400_000) });
  for (const m of losses.filter((x) => x.status === "played" && x.marginCents < 0)) {
    alerts.push({ code: `loss:${m.id}`, severity: "medium", title: `Verlustspiel: ${m.homeName} gegen ${m.awayName}`, detail: `Marge ${formatEuro(m.marginCents)} (Einnahmen ${formatEuro(m.revenueCents)}, Hallenkosten ${formatEuro(m.costCents)}).`, href: `/admin/finanzen/spiel/${m.id}` });
  }

  const frequent = rowsOf<{ name: string; n: number; user_id: string }>(
    await db.execute(sql`
      select u.id as user_id, u.name, count(*)::int as n from ledger_entries l join users u on u.id = l.credit_user_id
      where l.credit_account = 'wallet' and l.kind = 'refund' and l.at > now() - interval '30 days'
      group by u.id, u.name having count(*) >= 3 order by n desc limit 10`),
  );
  for (const f of frequent) alerts.push({ code: `refunds:${f.user_id}`, severity: "medium", title: `Viele Erstattungen: ${f.name}`, detail: `${f.n} Erstattungen in 30 Tagen.`, href: "/admin/nutzer" });

  for (const h of await venueCommissionOverview({ from: new Date(now.getTime() - 60 * 86_400_000), to: new Date(now.getTime() + 86_400_000) })) {
    if (h.minus) alerts.push({ code: `venue-minus:${h.venueId}`, severity: "medium", title: `Halle im Minus: ${h.name}`, detail: `Provision ${formatEuro(h.commissionCents)} reicht nicht für die Zahlungsgebühren ${formatEuro(h.feesCents)} (Rest ${formatEuro(h.restCents)}).` });
  }

  // Partnerhallen mit Satz 0, der nie bewusst gesetzt wurde (kein Protokolleintrag venue.commission): keine stille Provision auf Altbestand (Entscheid t9), aber sichtbar
  const unset = rowsOf<{ id: string; name: string }>(
    await db.execute(sql`
      select v.id, v.name from venues v
      where v.is_partner and v.active and v.commission_percent = 0
        and not exists (select 1 from audit_log a where a.action = 'venue.commission' and a.entity = 'venue' and a.entity_id = v.id::text)
      order by v.name limit 20`),
  );
  for (const h of unset) alerts.push({ code: `commission-unset:${h.id}`, severity: "medium", title: `Provision nicht gesetzt: ${h.name}`, detail: "Partnerhalle mit Satz 0 %, der nie eingestellt wurde. Satz unter Hallen eintragen (nur Admin 1).", href: "/admin/hallen" });

  const negative = rowsOf<{ name: string; balance: number; user_id: string }>(
    await db.execute(sql`
      select u.id as user_id, u.name,
        (coalesce(sum(case when l.credit_account = 'wallet' and l.credit_user_id = u.id then l.amount_cents else 0 end), 0) - coalesce(sum(case when l.debit_account = 'wallet' and l.debit_user_id = u.id then l.amount_cents else 0 end), 0))::int as balance
      from users u join ledger_entries l on l.credit_user_id = u.id or l.debit_user_id = u.id
      group by u.id, u.name having
        (coalesce(sum(case when l.credit_account = 'wallet' and l.credit_user_id = u.id then l.amount_cents else 0 end), 0) - coalesce(sum(case when l.debit_account = 'wallet' and l.debit_user_id = u.id then l.amount_cents else 0 end), 0)) < 0
      limit 10`),
  );
  for (const n of negative) alerts.push({ code: `negative:${n.user_id}`, severity: "high", title: `Negatives Guthaben: ${n.name}`, detail: `Kontostand ${formatEuro(n.balance)}.`, href: "/admin/nutzer" });

  const unbooked = rowsOf<{ id: string; amount_cents: number }>(
    await db.execute(sql`
      select p.id, p.amount_cents from payments p
      where p.status = 'succeeded' and not exists (select 1 from ledger_entries l where l.payment_id = p.id and l.kind = 'topup') limit 10`),
  );
  for (const u of unbooked) alerts.push({ code: `unbooked:${u.id}`, severity: "high", title: "Zahlung ohne Buchung", detail: `Zahlung ${u.id.slice(0, 8)} über ${formatEuro(u.amount_cents)} ist erfolgreich, aber nicht im Ledger.`, href: "/admin/finanzen" });

  const stuck = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int as n from payments where status = 'pending' and created_at < now() - interval '6 hours'`));
  if (stuck[0].n > 0) alerts.push({ code: "stuck-payments", severity: "medium", title: "Hängende Zahlungen", detail: `${stuck[0].n} Zahlung(en) seit über 6 Stunden offen.` });

  if (await paymentsEnabled()) {
    const unsettled = rowsOf<{ id: string; home: string; away: string }>(
      await db.execute(sql`
        select m.id, h.name as home, a.name as away from matches m join teams h on h.id = m.home_team_id join teams a on a.id = m.away_team_id
        where m.status = 'confirmed' and m.settled_at is null and m.starts_at < now() and exists (select 1 from match_participants p where p.match_id = m.id and p.paid_cents > 0) limit 10`),
    );
    for (const m of unsettled) alerts.push({ code: `unsettled:${m.id}`, severity: "high", title: `Nicht abgerechnet: ${m.home} gegen ${m.away}`, detail: "Das Spiel hat begonnen, aber die Anteile wurden noch nicht abgerechnet.", href: `/admin/finanzen/spiel/${m.id}` });
  }

  // Halle noch nicht gebucht (< 48 h): Reservierung, unabhaengig von Zahlungen (Entscheid t2q, 1c-ii); nur der Geldteil (nicht abgerechnet) haengt an payments_enabled
  const noJob = rowsOf<{ id: string; home: string; away: string }>(
    await db.execute(sql`
      select m.id, h.name as home, a.name as away from matches m join teams h on h.id = m.home_team_id join teams a on a.id = m.away_team_id
      where m.status = 'confirmed' and m.starts_at > now() and m.starts_at < now() + interval '48 hours'
        and not exists (select 1 from booking_jobs j where j.match_id = m.id and j.status in ('booked','confirmed','done')) limit 10`),
  );
  for (const m of noJob) alerts.push({ code: `unbooked-hall:${m.id}`, severity: "high", title: `Halle noch nicht gebucht: ${m.home} gegen ${m.away}`, detail: "Das Spiel findet in weniger als 48 Stunden statt.", href: "/admin/buchungen" });
  // Turnier haengt in der Zahlungsphase, obwohl der Start vorbei ist (z. B. in der Pause bepreist/eingefroren und danach nie wieder angefasst): der Frist-Job nimmt nur Turniere vor dem Start, frozenTournaments ist
  // nach dem Wiedereinschalten leer. Keine automatische Absage: Admin 1 sagt ab (Erstattung automatisch).
  const stuckTournaments = await db.execute<{ id: string; name: string }>(sql`select t.id, t.name from tournaments t where t.status = 'payment' and t.bracket_generated_at is null and t.settled_at is null and t.starts_at is not null and t.starts_at <= ${now}
    and coalesce(t.total_cents, 1) > 0 and coalesce(t.final_share_cents, 1) > 0`);
  for (const t of stuckTournaments.rows) alerts.push({ code: `card:tournament-stuck:${t.id}`, severity: "high", title: `Turnier haengt in der Zahlungsphase: ${t.name}`, detail: "Der Start ist vorbei, das Turnier ist weder gebucht noch abgesagt (z. B. nach einer Pause). Bitte pruefen; Absage nur durch Admin 1, die Erstattung laeuft automatisch.", href: `/turniere/${t.id}` });
  // Notabschaltung (Entscheid D): Zahlungen AN, Kartenschalter AUS = pausiert. Der Alarm steht, solange der Zustand besteht (bei Zahlungen AUS ist das Gratis, kein Alarm).
  if ((await paymentsEnabled()) && !(await cardPaymentsEnabled())) {
    const sw = await getCardSwitch();
    alerts.push({ code: "card:switch-off", severity: "high", title: "Kartenzahlung ausgeschaltet (Zahlungen pausiert)", detail: `Neue Bezahlungen sind pausiert, Turniere frieren ein${sw.since ? `, seit ${formatDateTime(sw.since)}` : ""}.`, href: "/admin/einstellungen" });
  }
  alerts.push(...cardAlertsFrom(await getRefundAlerts()));
  return alerts;
}

